"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import DraftNumberInput from "@/components/DraftNumberInput";
import LocalServerDeviceManager from "@/components/LocalServerDeviceManager";
import TournamentHistoryPanel from "@/components/TournamentHistoryPanel";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  getLocalServerSession,
  LocalServerApiError,
  type LocalServerSessionRecord,
  submitLocalServerCommand,
} from "@/lib/localServerClient";
import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";
import {
  calculateTournamentPrizePool,
  canParticipantPurchaseAddon,
  canParticipantRebuy,
  getTournamentActionAvailability,
} from "@/lib/tournamentModel";
import { getTournamentRemainingSeconds } from "@/lib/tournamentTimer";
import type { TournamentRow } from "@/types/poker";

interface LocalServerRunningSessionProps {
  record: LocalServerSessionRecord;
  onClose: () => void;
  onUpdated: (record: LocalServerSessionRecord) => void;
  onAuthenticationRequired?: () => void;
}

type ParticipantDialogAction = {
  type: "rebuy" | "addon" | "eliminate" | "reinstate";
  participantId: string;
} | null;

function createCommandId(): string {
  return `cmd_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remaining = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatBlindValue(value: number | string, language: "ru" | "en") {
  return typeof value === "number" ? formatNumber(value, language) : value;
}

function getRowTitle(row: TournamentRow, t: (source: string) => string) {
  return row.isBreak ? t("Перерыв") : t(`Уровень ${row.levelNum}`);
}

function getRowBlinds(
  row: TournamentRow,
  language: "ru" | "en",
  t: (source: string) => string,
) {
  const smallBlind = formatBlindValue(row.sb, language);
  const bigBlind = formatBlindValue(row.bb, language);
  const ante = formatBlindValue(row.ante, language);
  if (row.isBreak) return t("Плановый перерыв");
  return ante === "—" || ante === "0"
    ? `${smallBlind} / ${bigBlind}`
    : `${smallBlind} / ${bigBlind} · ${language === "en" ? "Ante" : "Анте"} ${ante}`;
}

function getCommandSuccessMessage(
  command: TournamentApplicationCommand,
  t: (source: string) => string,
): string {
  switch (command.type) {
    case "participant.register-late":
      return t("Участник зарегистрирован.");
    case "participant.rebuy":
      return t("Ребай записан.");
    case "participant.addon":
      return t("Аддон записан.");
    case "participant.set-stack":
      return t("Стек игрока обновлён.");
    case "participant.eliminate":
      return t("Игрок отмечен как выбывший.");
    case "participant.reinstate":
      return t("Игрок возвращён в игру.");
    case "timer.pause":
    case "timer.resume":
    case "timer.set-level":
    case "timer.sync":
      return t("Изменения таймера сохранены.");
    default:
      return t("Изменения турнира сохранены.");
  }
}

export default function LocalServerRunningSession({
  record,
  onClose,
  onUpdated,
  onAuthenticationRequired = () => {},
}: LocalServerRunningSessionProps) {
  const { t, language } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  const [isBusy, setIsBusy] = useState(false);
  const [isServerUnavailable, setIsServerUnavailable] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [lateRegistrationName, setLateRegistrationName] = useState("");
  const [editingStackParticipantId, setEditingStackParticipantId] = useState<
    string | null
  >(null);
  const [stackDraft, setStackDraft] = useState("0");
  const [participantDialog, setParticipantDialog] =
    useState<ParticipantDialogAction>(null);
  const busyRef = useRef(false);
  const lastSyncAttemptRef = useRef<{
    revision: number;
    attemptedAt: number;
  } | null>(null);
  const recordRevisionRef = useRef(record.revision);
  const pendingRemoteRevisionRef = useRef<number | null>(null);
  const refreshSessionRef = useRef<(quiet?: boolean) => Promise<void>>(
    async () => {},
  );
  const onAuthenticationRequiredRef = useRef(onAuthenticationRequired);

  const session = record.session;
  const rows = session.settings.blindStructure.rows;
  const timer = session.timer;
  const currentRow = rows[timer.currentRowIndex] ?? null;
  const nextRow = rows[timer.currentRowIndex + 1] ?? null;
  const remainingSeconds =
    session.status === "running" && !timer.isPaused
      ? getTournamentRemainingSeconds(
          timer.secondsRemaining,
          timer.updatedAt,
          now,
        )
      : timer.secondsRemaining;
  const prizePool = useMemo(
    () => calculateTournamentPrizePool(session.participants),
    [session.participants],
  );
  const activeParticipants = useMemo(
    () =>
      session.participants
        .filter((participant) => participant.status === "active")
        .sort((a, b) => {
          const stackDifference =
            (b.currentStack ?? -1) - (a.currentStack ?? -1);
          return (
            stackDifference ||
            a.name.localeCompare(b.name, language === "en" ? "en" : "ru")
          );
        }),
    [language, session.participants],
  );
  const finishedParticipants = useMemo(
    () =>
      session.participants
        .filter((participant) => participant.status === "eliminated")
        .sort((a, b) => (a.finishPlace ?? 0) - (b.finishPlace ?? 0)),
    [session.participants],
  );
  const actionAvailability = getTournamentActionAvailability(
    session.settings,
    timer.currentRowIndex,
  );
  const canEliminateParticipant =
    activeParticipants.length > 1 &&
    activeParticipants.every(
      (participant) =>
        Number.isSafeInteger(participant.currentStack) &&
        (participant.currentStack ?? -1) >= 0,
    );
  const pendingParticipant = participantDialog
    ? (session.participants.find(
        (participant) => participant.id === participantDialog.participantId,
      ) ?? null)
    : null;

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(intervalId);
  }, []);

  const executeCommand = useCallback(
    async (command: TournamentApplicationCommand, quiet = false) => {
      if (isServerUnavailable) {
        if (!quiet) {
          setErrorMessage(
            t(
              "Сначала восстановите связь с локальным сервером. Операции временно заблокированы.",
            ),
          );
        }
        return false;
      }
      if (busyRef.current) return false;
      busyRef.current = true;
      setIsBusy(true);
      if (!quiet) {
        setErrorMessage("");
        setSuccessMessage("");
      }

      try {
        const response = await submitLocalServerCommand(session.id, {
          commandId: createCommandId(),
          expectedRevision: record.revision,
          command,
        });

        setIsServerUnavailable(false);
        if (response.current) onUpdated(response.current);

        switch (response.status) {
          case "applied":
          case "duplicate":
            if (!quiet) {
              setSuccessMessage(getCommandSuccessMessage(command, t));
            }
            return true;
          case "rejected":
            if (!quiet) {
              setErrorMessage(
                t(response.message ?? "Не удалось выполнить операцию таймера."),
              );
            }
            return false;
          case "conflict":
          case "idempotency-key-reuse":
            if (!quiet) setErrorMessage(t(response.message));
            return false;
        }
      } catch (error) {
        if (error instanceof LocalServerApiError && error.status === 401) {
          onAuthenticationRequired();
          return false;
        }

        const isNetworkError =
          error instanceof LocalServerApiError &&
          error.code === "network_error";
        const isServerUnavailable =
          isNetworkError ||
          (error instanceof LocalServerApiError && error.status === 503);

        if (isNetworkError) {
          try {
            // The command may have committed even if its response was lost.
            // Read the persisted aggregate; never replay a mutation with a new ID.
            onUpdated(await getLocalServerSession(session.id));
            setIsServerUnavailable(false);
            if (!quiet) {
              setErrorMessage(
                t(
                  "Ответ сервера на операцию не получен. Актуальное состояние загружено; проверьте историю перед повтором действия.",
                ),
              );
            }
          } catch (refreshError) {
            if (
              refreshError instanceof LocalServerApiError &&
              refreshError.status === 401
            ) {
              onAuthenticationRequired();
              return false;
            }
            setIsServerUnavailable(
              refreshError instanceof LocalServerApiError &&
                (refreshError.code === "network_error" ||
                  refreshError.status === 503),
            );
            if (!quiet) {
              setErrorMessage(
                t(
                  "Связь с локальным сервером потеряна. Результат операции неизвестен. Обновите состояние перед повтором.",
                ),
              );
            }
          }
        } else {
          if (isServerUnavailable) setIsServerUnavailable(true);
          if (!quiet) {
            setErrorMessage(
              isServerUnavailable
                ? t("Не удалось связаться с локальным сервером.")
                : t("Не удалось сохранить состояние турнира."),
            );
          }
        }
        return false;
      } finally {
        busyRef.current = false;
        setIsBusy(false);
      }
    },
    [
      isServerUnavailable,
      onAuthenticationRequired,
      onUpdated,
      record.revision,
      session.id,
      t,
    ],
  );

  useEffect(() => {
    if (
      session.status !== "running" ||
      timer.isPaused ||
      remainingSeconds > 0 ||
      isBusy
    ) {
      return;
    }

    const lastAttempt = lastSyncAttemptRef.current;
    if (
      lastAttempt?.revision === record.revision &&
      now - lastAttempt.attemptedAt < 1_000
    ) {
      return;
    }

    lastSyncAttemptRef.current = {
      revision: record.revision,
      attemptedAt: now,
    };
    void executeCommand({ type: "timer.sync" }, true);
  }, [
    executeCommand,
    isBusy,
    now,
    record.revision,
    remainingSeconds,
    session.status,
    timer.isPaused,
  ]);

  const refreshSession = useCallback(
    async (quiet = false) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setIsBusy(true);
      if (!quiet) {
        setErrorMessage("");
        setSuccessMessage("");
      }

      try {
        onUpdated(await getLocalServerSession(session.id));
        setIsServerUnavailable(false);
      } catch (error) {
        if (error instanceof LocalServerApiError && error.status === 401) {
          onAuthenticationRequired();
        } else {
          const unavailable =
            error instanceof LocalServerApiError &&
            (error.code === "network_error" || error.status === 503);
          setIsServerUnavailable(unavailable);
          if (!quiet) {
            setErrorMessage(
              unavailable
                ? t("Не удалось связаться с локальным сервером.")
                : t("Не удалось обновить состояние турнира."),
            );
          }
        }
      } finally {
        busyRef.current = false;
        setIsBusy(false);
      }
    },
    [onAuthenticationRequired, onUpdated, session.id, t],
  );

  useEffect(() => {
    refreshSessionRef.current = refreshSession;
    onAuthenticationRequiredRef.current = onAuthenticationRequired;
  }, [onAuthenticationRequired, refreshSession]);

  useEffect(() => {
    recordRevisionRef.current = record.revision;
    const pendingRevision = pendingRemoteRevisionRef.current;
    if (pendingRevision !== null && pendingRevision <= record.revision) {
      pendingRemoteRevisionRef.current = null;
    }
  }, [record.revision]);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;

    let disposed = false;
    const source = new EventSource(
      `/api/local/sessions/${encodeURIComponent(session.id)}/stream`,
    );

    const handleRevision = (event: Event) => {
      if (disposed) return;

      let payload: unknown;
      try {
        payload = JSON.parse((event as MessageEvent<string>).data);
      } catch {
        return;
      }

      if (typeof payload !== "object" || payload === null) return;
      const message = payload as Record<string, unknown>;
      if (
        message.sessionId !== session.id ||
        typeof message.revision !== "number" ||
        !Number.isSafeInteger(message.revision) ||
        message.revision <= recordRevisionRef.current
      ) {
        return;
      }

      const previousRevision = pendingRemoteRevisionRef.current;
      pendingRemoteRevisionRef.current =
        previousRevision === null
          ? message.revision
          : Math.max(previousRevision, message.revision);

      if (!busyRef.current) {
        pendingRemoteRevisionRef.current = null;
        void refreshSessionRef.current(true);
      }
    };

    const handleAccessRevoked = () => {
      source.close();
      onAuthenticationRequiredRef.current();
    };

    source.addEventListener("revision", handleRevision);
    source.addEventListener("access-revoked", handleAccessRevoked);

    return () => {
      disposed = true;
      source.removeEventListener("revision", handleRevision);
      source.removeEventListener("access-revoked", handleAccessRevoked);
      source.close();
    };
  }, [session.id]);

  useEffect(() => {
    const pendingRevision = pendingRemoteRevisionRef.current;
    if (pendingRevision === null) return;

    if (pendingRevision <= record.revision) {
      pendingRemoteRevisionRef.current = null;
      return;
    }

    if (isBusy || busyRef.current) return;

    pendingRemoteRevisionRef.current = null;
    void refreshSession(true);
  }, [isBusy, record.revision, refreshSession]);

  useEffect(() => {
    const refreshWhenActive = () => {
      void refreshSession(true);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        refreshWhenActive();
      }
    };

    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshSession]);

  const handleLateRegistration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = lateRegistrationName.trim();
    if (!name || !actionAvailability.canRegisterLate || isBusy) return;

    const applied = await executeCommand({
      type: "participant.register-late",
      name,
    });
    if (applied) setLateRegistrationName("");
  };

  const startEditingStack = (participantId: string) => {
    const participant = session.participants.find(
      (item) => item.id === participantId,
    );
    if (!participant) return;
    const ledgerStack = participant.entries.reduce(
      (total, entry) => total + entry.chips,
      0,
    );
    setEditingStackParticipantId(participantId);
    setStackDraft(String(participant.currentStack ?? ledgerStack));
  };

  const saveParticipantStack = async (participantId: string) => {
    const stack = Number(stackDraft);
    if (!Number.isSafeInteger(stack) || stack < 0) {
      setErrorMessage(
        t("Размер стека должен быть целым неотрицательным числом."),
      );
      return;
    }

    const applied = await executeCommand({
      type: "participant.set-stack",
      participantId,
      stack,
    });
    if (applied) setEditingStackParticipantId(null);
  };

  const confirmParticipantAction = async () => {
    if (!participantDialog) return;
    let command: TournamentApplicationCommand;
    switch (participantDialog.type) {
      case "rebuy":
        command = {
          type: "participant.rebuy",
          participantId: participantDialog.participantId,
        };
        break;
      case "addon":
        command = {
          type: "participant.addon",
          participantId: participantDialog.participantId,
        };
        break;
      case "eliminate":
        command = {
          type: "participant.eliminate",
          participantId: participantDialog.participantId,
        };
        break;
      case "reinstate":
        command = {
          type: "participant.reinstate",
          participantId: participantDialog.participantId,
        };
        break;
    }

    const applied = await executeCommand(command);
    if (applied) setParticipantDialog(null);
  };

  const dialogTitle = participantDialog
    ? {
        rebuy: "Подтвердить ребай",
        addon: "Подтвердить аддон",
        eliminate: "Выбытие игрока",
        reinstate: "Восстановление игрока",
      }[participantDialog.type]
    : "";
  const dialogDescription = participantDialog
    ? {
        rebuy:
          "Ребай будет добавлен в финансовый журнал игрока и призовой фонд.",
        addon:
          "Аддон будет добавлен в финансовый журнал игрока и призовой фонд.",
        eliminate:
          "Оставшиеся фишки игрока будут поровну распределены между остальными активными участниками.",
        reinstate:
          "Игрок вернётся в игру, а места ранее выбывших участников будут пересчитаны.",
      }[participantDialog.type]
    : "";
  const dialogConfirmLabel = participantDialog
    ? {
        rebuy: "Записать ребай",
        addon: "Записать аддон",
        eliminate: "Подтвердить выбытие",
        reinstate: "Вернуть игрока",
      }[participantDialog.type]
    : "";

  const setLevel = (rowIndex: number) => {
    void executeCommand({ type: "timer.set-level", rowIndex });
  };

  const canControlTimer = session.status === "running" && !isBusy;
  const isTimerFinished = timer.isPaused && timer.secondsRemaining === 0;
  const timerLabel =
    session.status === "completed"
      ? t("Турнир завершён")
      : timer.isPaused
        ? t("На паузе")
        : t("Идёт");

  return (
    <section
      aria-labelledby="local-running-session-title"
      className="mt-6 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
            {t("Локальный турнир")} · r{record.revision}
          </p>
          <h2
            id="local-running-session-title"
            className="mt-1 break-words text-lg font-semibold text-[var(--ru-color-text)]"
          >
            {session.name}
          </h2>
          <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
            {t("Состояние и таймер сохраняются на локальном сервере.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AppButton
            variant="secondary"
            disabled={isBusy}
            onClick={() => void refreshSession()}
          >
            {isServerUnavailable ? t("Повторить подключение") : t("Обновить")}
          </AppButton>
          <AppButton variant="secondary" disabled={isBusy} onClick={onClose}>
            {t("Закрыть")}
          </AppButton>
        </div>
      </div>

      <LocalServerDeviceManager
        sessionId={session.id}
        canCreatePairings={session.status === "running"}
        onAuthenticationRequired={onAuthenticationRequired}
      />

      {isServerUnavailable && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
        >
          {t(
            "Связь с локальным сервером отсутствует. На экране показано последнее подтверждённое состояние; операции заблокированы до восстановления соединения.",
          )}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
        >
          {errorMessage}
        </p>
      )}
      {successMessage && (
        <p
          role="status"
          className="mt-3 text-sm text-[var(--ru-color-success)]"
        >
          {successMessage}
        </p>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(240px,0.7fr)]">
        <section
          aria-label={t("Таймер турнира")}
          className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ru-color-text-muted)]">
              <span data-testid="local-tournament-current-level">
                {currentRow
                  ? getRowTitle(currentRow, t)
                  : t("Структура завершена")}
              </span>
            </span>
            <span
              className={`rounded-md border px-2 py-1 text-xs font-semibold ${session.status === "completed" ? "border-[var(--ru-color-success)]/40 text-[var(--ru-color-success)]" : timer.isPaused ? "border-[var(--ru-color-warning)]/40 text-[var(--ru-color-warning)]" : "border-[var(--ru-color-success)]/40 text-[var(--ru-color-success)]"}`}
            >
              {timerLabel}
            </span>
          </div>

          {currentRow && (
            <>
              <p className="mt-4 text-3xl font-semibold tracking-tight text-[var(--ru-color-text)] sm:text-4xl">
                {getRowBlinds(currentRow, language, t)}
              </p>
              <p
                data-testid="local-tournament-countdown"
                className="mt-5 text-5xl font-black tabular-nums tracking-tight text-[var(--ru-color-text)] sm:text-6xl"
              >
                {formatTime(remainingSeconds)}
              </p>
              {nextRow && (
                <div className="mt-5 border-t border-[var(--ru-color-border)] pt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ru-color-text-subtle)]">
                    {t("Следующий уровень")}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--ru-color-text)]">
                    {getRowTitle(nextRow, t)} ·{" "}
                    {getRowBlinds(nextRow, language, t)}
                  </p>
                </div>
              )}
              {isTimerFinished && (
                <p className="mt-4 text-sm font-semibold text-[var(--ru-color-warning)]">
                  {t("Время структуры завершено.")}
                </p>
              )}
            </>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            {timer.isPaused ? (
              <AppButton
                disabled={
                  !canControlTimer || isTimerFinished || isServerUnavailable
                }
                onClick={() => void executeCommand({ type: "timer.resume" })}
              >
                {t("Продолжить")}
              </AppButton>
            ) : (
              <AppButton
                disabled={!canControlTimer || isServerUnavailable}
                onClick={() => void executeCommand({ type: "timer.pause" })}
              >
                {t("Пауза")}
              </AppButton>
            )}
            <AppButton
              variant="secondary"
              disabled={
                !canControlTimer ||
                isServerUnavailable ||
                timer.currentRowIndex <= 0
              }
              onClick={() => setLevel(timer.currentRowIndex - 1)}
            >
              {t("Предыдущий уровень")}
            </AppButton>
            <AppButton
              variant="secondary"
              disabled={
                !canControlTimer ||
                isServerUnavailable ||
                timer.currentRowIndex >= rows.length - 1
              }
              onClick={() => setLevel(timer.currentRowIndex + 1)}
            >
              {t("Следующий уровень")}
            </AppButton>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
            {t("Финансы и участники")}
          </h3>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-[var(--ru-color-text-muted)]">
                {t("Призовой фонд")}
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--ru-color-text)]">
                {formatNumber(prizePool, language)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ru-color-text-muted)]">
                {t("В игре")}
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--ru-color-text)]">
                {activeParticipants.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ru-color-text-muted)]">
                {t("Всего зарегистрировано:")}
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--ru-color-text)]">
                {session.participants.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ru-color-text-muted)]">
                {t("Бай-ин")}
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--ru-color-text)]">
                {formatNumber(session.settings.buyIn.price, language)}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {session.status === "running" && (
        <section
          aria-label={t("Поздняя регистрация")}
          className="mt-5 border-t border-[var(--ru-color-border)] pt-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
                {t("Поздняя регистрация")}
              </h3>
              <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                {actionAvailability.canRegisterLate
                  ? t("Добавьте игрока с обычным бай-ином и стартовым стеком.")
                  : t("Поздняя регистрация сейчас закрыта.")}
              </p>
            </div>
            <form
              className="flex w-full min-w-0 flex-col gap-2 sm:max-w-xl sm:flex-row"
              onSubmit={(event) => void handleLateRegistration(event)}
            >
              <input
                aria-label={t("Имя нового игрока")}
                value={lateRegistrationName}
                maxLength={80}
                disabled={
                  isBusy ||
                  isServerUnavailable ||
                  !actionAvailability.canRegisterLate
                }
                onChange={(event) =>
                  setLateRegistrationName(event.target.value)
                }
                placeholder={t("Имя нового игрока")}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)] disabled:opacity-50"
              />
              <AppButton
                type="submit"
                disabled={
                  isBusy ||
                  isServerUnavailable ||
                  !actionAvailability.canRegisterLate ||
                  !lateRegistrationName.trim()
                }
                className="w-full shrink-0 sm:w-auto"
              >
                {t("Зарегистрировать")}
              </AppButton>
            </form>
          </div>
        </section>
      )}

      <section
        aria-label={t("Участники")}
        className="mt-5 border-t border-[var(--ru-color-border)] pt-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
              {t("Участники")}
            </h3>
            <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
              {t("Активные игроки отсортированы по размеру стека.")}
            </p>
            {session.status === "running" &&
              activeParticipants.length > 1 &&
              !canEliminateParticipant && (
                <p className="mt-1 text-xs text-[var(--ru-color-warning)]">
                  {t(
                    "Перед выбытием укажите текущие стеки всех активных игроков.",
                  )}
                </p>
              )}
          </div>
          <span className="text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
            {session.participants.length}
          </span>
        </div>
        {session.participants.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--ru-color-text-muted)]">
            {t("Участники не добавлены.")}
          </p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {activeParticipants.map((participant) => {
              const rebuyCount = participant.entries.filter(
                (entry) => entry.kind === "rebuy",
              ).length;
              const hasAddon = participant.entries.some(
                (entry) => entry.kind === "addon",
              );
              const isEditingStack =
                editingStackParticipantId === participant.id;

              return (
                <li
                  key={participant.id}
                  className="min-w-0 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3"
                >
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--ru-color-text)]">
                        {participant.name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Ребаи")}: {rebuyCount} · {t("Аддон")}:{" "}
                        {hasAddon ? t("Да") : t("Нет")}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <span className="text-lg font-semibold tabular-nums text-[var(--ru-color-text)]">
                        {participant.currentStack === undefined
                          ? t("Стек не указан")
                          : formatNumber(participant.currentStack, language)}
                      </span>
                      {session.status === "running" && (
                        <>
                          <AppButton
                            type="button"
                            variant="secondary"
                            disabled={
                              isBusy ||
                              isServerUnavailable ||
                              !canParticipantRebuy(
                                session.settings,
                                participant,
                                timer.currentRowIndex,
                              )
                            }
                            aria-label={t("Ребай")}
                            onClick={() =>
                              setParticipantDialog({
                                type: "rebuy",
                                participantId: participant.id,
                              })
                            }
                            className="min-h-9 px-3 py-1 text-xs"
                          >
                            {t("Ребай")}
                          </AppButton>
                          <AppButton
                            type="button"
                            variant="secondary"
                            disabled={
                              isBusy ||
                              isServerUnavailable ||
                              !canParticipantPurchaseAddon(
                                session.settings,
                                participant,
                                timer.currentRowIndex,
                              )
                            }
                            aria-label={t("Аддон")}
                            onClick={() =>
                              setParticipantDialog({
                                type: "addon",
                                participantId: participant.id,
                              })
                            }
                            className="min-h-9 px-3 py-1 text-xs"
                          >
                            {t("Аддон")}
                          </AppButton>
                          <AppButton
                            type="button"
                            variant="secondary"
                            disabled={isBusy || isServerUnavailable}
                            onClick={() =>
                              isEditingStack
                                ? setEditingStackParticipantId(null)
                                : startEditingStack(participant.id)
                            }
                            className="min-h-9 px-3 py-1 text-xs"
                          >
                            {isEditingStack
                              ? t("Свернуть")
                              : t("Изменить стек")}
                          </AppButton>
                          <AppButton
                            type="button"
                            variant="danger"
                            disabled={
                              isBusy ||
                              isServerUnavailable ||
                              !canEliminateParticipant
                            }
                            onClick={() =>
                              setParticipantDialog({
                                type: "eliminate",
                                participantId: participant.id,
                              })
                            }
                            className="min-h-9 px-3 py-1 text-xs"
                          >
                            {t("Выбытие")}
                          </AppButton>
                        </>
                      )}
                    </div>
                  </div>
                  {isEditingStack && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-[var(--ru-color-border)] pt-3 sm:flex-row sm:items-end">
                      <div className="block min-w-0 flex-1">
                        <label
                          htmlFor={`local-stack-${participant.id}`}
                          className="mb-1.5 block text-xs font-semibold text-[var(--ru-color-text-muted)]"
                        >
                          {t("Новый стек")}
                        </label>
                        <DraftNumberInput
                          id={`local-stack-${participant.id}`}
                          ariaLabel={`Стек игрока ${participant.name}`}
                          value={stackDraft}
                          min={0}
                          step={100}
                          disabled={isBusy || isServerUnavailable}
                          onChange={setStackDraft}
                          className="mt-1"
                        />
                      </div>
                      <div className="flex gap-2">
                        <AppButton
                          type="button"
                          disabled={
                            isBusy ||
                            isServerUnavailable ||
                            !stackDraft.trim() ||
                            !Number.isSafeInteger(Number(stackDraft)) ||
                            Number(stackDraft) < 0
                          }
                          onClick={() =>
                            void saveParticipantStack(participant.id)
                          }
                          className="min-h-10 flex-1 sm:flex-none"
                        >
                          {t("Сохранить стек")}
                        </AppButton>
                        <AppButton
                          type="button"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => setEditingStackParticipantId(null)}
                          className="min-h-10 flex-1 sm:flex-none"
                        >
                          {t("Отмена")}
                        </AppButton>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {finishedParticipants.length > 0 && (
          <div className="mt-4 border-t border-[var(--ru-color-border)] pt-4">
            <h4 className="text-xs font-semibold text-[var(--ru-color-text-muted)]">
              {t("Выбывшие")}
            </h4>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {finishedParticipants.map((participant) => (
                <li
                  key={participant.id}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate text-[var(--ru-color-text)]">
                    {participant.finishPlace ?? "—"}. {participant.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs tabular-nums text-[var(--ru-color-text-muted)]">
                      {participant.currentStack === undefined
                        ? t("Стек не указан")
                        : formatNumber(participant.currentStack, language)}
                    </span>
                    {session.status === "running" && (
                      <AppButton
                        type="button"
                        variant="secondary"
                        disabled={isBusy || isServerUnavailable}
                        onClick={() =>
                          setParticipantDialog({
                            type: "reinstate",
                            participantId: participant.id,
                          })
                        }
                        className="min-h-9 px-3 py-1 text-xs"
                      >
                        {t("Вернуть в игру")}
                      </AppButton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <TournamentHistoryPanel
        session={session}
        disableUndoActions={isServerUnavailable}
        onUndo={(eventId) =>
          void executeCommand({ type: "tournament.event.undo", eventId })
        }
      />

      {participantDialog && pendingParticipant && (
        <AppDialog
          title={dialogTitle}
          description={dialogDescription}
          confirmLabel={dialogConfirmLabel}
          cancelLabel="Отмена"
          danger={participantDialog.type === "eliminate"}
          onConfirm={() => void confirmParticipantAction()}
          onCancel={() => setParticipantDialog(null)}
          actions={[
            {
              label: "Отмена",
              variant: "secondary",
              onClick: () => setParticipantDialog(null),
              disabled: isBusy,
            },
            {
              label: dialogConfirmLabel,
              variant:
                participantDialog.type === "eliminate" ? "danger" : "primary",
              onClick: () => void confirmParticipantAction(),
              disabled: isBusy || isServerUnavailable,
            },
          ]}
        >
          <div className="mt-3 rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2">
            <p className="text-sm font-semibold text-[var(--ru-color-text)]">
              {pendingParticipant.name}
            </p>
            {participantDialog.type === "rebuy" && (
              <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                {t("Стоимость")}:{" "}
                {formatNumber(session.settings.rebuy.price, language)} ·{" "}
                {t("Фишки")}:{" "}
                {formatNumber(session.settings.rebuy.chips, language)}
              </p>
            )}
            {participantDialog.type === "addon" && (
              <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                {t("Стоимость")}:{" "}
                {formatNumber(session.settings.addon.price, language)} ·{" "}
                {t("Фишки")}:{" "}
                {formatNumber(session.settings.addon.chips, language)}
              </p>
            )}
            {participantDialog.type === "eliminate" &&
              activeParticipants.length === 2 && (
                <p className="mt-2 text-xs font-semibold text-[var(--ru-color-warning)]">
                  {t("Это последнее выбытие. Турнир завершится автоматически.")}
                </p>
              )}
          </div>
        </AppDialog>
      )}
    </section>
  );
}
