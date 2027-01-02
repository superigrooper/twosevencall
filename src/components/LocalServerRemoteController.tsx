"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import LanguageSelector from "@/components/LanguageSelector";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  createLocalServerDevicePairingRequest,
  LocalServerApiError,
  type LocalServerRemoteCommandInput,
  submitLocalServerRemoteCommand,
  waitForLocalServerDevicePairingApproval,
} from "@/lib/localServerClient";
import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import type { TournamentTvServerSnapshot } from "@/lib/tournamentTvRepository";
import {
  type TournamentTvSnapshotPayload,
  tournamentTvSnapshotPayloadSchema,
} from "@/lib/tournamentTvSnapshot";

type RemoteStatus =
  "connecting" | "active" | "offline" | "invalid" | "unavailable";

type RemoteNotice = {
  label: string;
  tone: "success" | "warning" | "error";
  message: string;
};

type PendingCommand = LocalServerRemoteCommandInput & {
  label: string;
};

type Confirmation = {
  command: TournamentTvRemoteCommand;
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
};

const DEVICE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAIRING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
function adaptSnapshot(
  payload: TournamentTvSnapshotPayload,
  revision: number,
): TournamentTvServerSnapshot {
  return {
    ...payload,
    revision,
    publishedAt: payload.capturedAt,
    serverDeadlineAt: payload.timer.isPaused
      ? null
      : payload.capturedAt + payload.timer.remainingSecondsAtCapture * 1_000,
  };
}

function createCommandId(): string {
  const bytes = new Uint8Array(24);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function formatNumber(value: number | null, language: "ru" | "en"): string {
  if (value === null) return "—";
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remaining = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

function getBlindLabel(
  level: TournamentTvSnapshotPayload["currentLevel"],
  language: "ru" | "en",
): string {
  if (!level) return "—";
  if (level.isBreak) return language === "en" ? "Break" : "Перерыв";
  const values = [
    formatNumber(level.smallBlind, language),
    formatNumber(level.bigBlind, language),
  ];
  if (level.ante !== null && level.ante > 0) {
    values.push(
      (language === "en" ? "Ante " : "Анте ") +
        formatNumber(level.ante, language),
    );
  }
  return values.join(" / ");
}

export default function LocalServerRemoteController({
  deviceId: initialDeviceId,
}: {
  deviceId: string;
}) {
  const { t, language } = useLanguage();
  const [deviceId, setDeviceId] = useState(initialDeviceId);
  const [status, setStatus] = useState<RemoteStatus>("connecting");
  const [pairingConfirmationCode, setPairingConfirmationCode] = useState<
    string | null
  >(null);
  const [snapshot, setSnapshot] = useState<TournamentTvServerSnapshot | null>(
    null,
  );
  const [now, setNow] = useState(() => Date.now());
  const [isSending, setIsSending] = useState(false);
  const [pendingCommand, setPendingCommand] = useState<PendingCommand | null>(
    null,
  );
  const [notice, setNotice] = useState<RemoteNotice | null>(null);
  const [lateName, setLateName] = useState("");
  const [stackValue, setStackValue] = useState("");
  const [selectedParticipantId, setSelectedParticipantId] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let disposed = false;
    let terminal = false;
    let eventSource: EventSource | null = null;
    const pairingAbortController = new AbortController();
    let activeDeviceId = initialDeviceId;
    setStatus("connecting");
    setSnapshot(null);
    setNotice(null);
    setPairingConfirmationCode(null);

    const invalidate = () => {
      if (disposed) return;
      terminal = true;
      eventSource?.close();
      setStatus("invalid");
      setSnapshot(null);
      setPairingConfirmationCode(null);
    };

    const finishSession = () => {
      if (disposed) return;
      terminal = true;
      eventSource?.close();
      setStatus("unavailable");
      setSnapshot(null);
      setPairingConfirmationCode(null);
    };

    const connectStream = (nextDeviceId: string) => {
      if (disposed || terminal) return;
      eventSource = new EventSource(
        `/api/local/devices/${encodeURIComponent(nextDeviceId)}/stream`,
      );

      eventSource.addEventListener("snapshot", (event) => {
        if (disposed || terminal) return;
        try {
          const message = JSON.parse(
            (event as MessageEvent<string>).data,
          ) as unknown;
          if (!isRecord(message) || !isRecord(message.snapshot)) {
            throw new Error("Invalid local TV snapshot envelope.");
          }
          const revision = message.revision;
          if (
            !Number.isSafeInteger(revision) ||
            typeof revision !== "number" ||
            revision < 0
          ) {
            throw new Error("Invalid local TV snapshot revision.");
          }
          const parsed = tournamentTvSnapshotPayloadSchema.safeParse(
            message.snapshot,
          );
          if (!parsed.success) throw new Error("Invalid local TV snapshot.");
          setSnapshot(adaptSnapshot(parsed.data, revision));
          setStatus("active");
          setNotice(null);
        } catch {
          setStatus("offline");
          setNotice({
            label: t("Мобильный пульт"),
            tone: "warning",
            message: t(
              "Не удалось прочитать состояние турнира. Ожидаем следующий снимок.",
            ),
          });
        }
      });

      eventSource.addEventListener("heartbeat", () => {
        if (disposed || terminal) return;
        setStatus("active");
      });

      eventSource.addEventListener("access-revoked", () => invalidate());
      eventSource.addEventListener("session-ended", () => finishSession());

      eventSource.addEventListener("stream-error", () => {
        if (disposed || terminal) return;
        setStatus("offline");
      });

      eventSource.onerror = () => {
        if (disposed || terminal) return;
        setStatus("offline");
      };
    };

    const connect = async () => {
      try {
        if (activeDeviceId) {
          if (!DEVICE_ID_PATTERN.test(activeDeviceId)) {
            invalidate();
            return;
          }
        } else {
          let token: string;
          try {
            token = decodeURIComponent(window.location.hash.slice(1));
          } catch {
            invalidate();
            return;
          }

          if (!PAIRING_TOKEN_PATTERN.test(token)) {
            invalidate();
            return;
          }

          const pairingRequest = await createLocalServerDevicePairingRequest(
            token,
            "remote",
          );
          if (disposed || terminal) return;

          const pairingUrl = new URL(window.location.href);
          pairingUrl.hash = "";
          window.history.replaceState(
            window.history.state,
            "",
            pairingUrl.pathname + pairingUrl.search,
          );
          setPairingConfirmationCode(pairingRequest.confirmationCode);

          const approvedDevice = await waitForLocalServerDevicePairingApproval(
            pairingRequest,
            pairingAbortController.signal,
          );
          if (disposed || terminal) return;

          activeDeviceId = approvedDevice.deviceId;
          setPairingConfirmationCode(null);

          const url = new URL(window.location.href);
          url.pathname = "/tournaments/remote";
          url.searchParams.set("mode", "local");
          url.searchParams.set("deviceId", activeDeviceId);
          url.hash = "";
          window.history.replaceState(
            window.history.state,
            "",
            url.pathname + url.search,
          );
          setDeviceId(activeDeviceId);
        }

        const metadataResponse = await fetch(
          `/api/local/devices/${encodeURIComponent(activeDeviceId)}`,
          {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
            headers: { Accept: "application/json" },
          },
        );
        if (disposed || terminal) return;
        if (
          metadataResponse.status === 401 ||
          metadataResponse.status === 404
        ) {
          invalidate();
          return;
        }
        if (!metadataResponse.ok) {
          setStatus("offline");
          return;
        }

        const metadata = await parseResponse(metadataResponse);
        if (!isRecord(metadata.device) || metadata.device.role !== "remote") {
          invalidate();
          return;
        }

        connectStream(activeDeviceId);
      } catch (error) {
        if (disposed || terminal) return;
        if (pairingAbortController.signal.aborted) return;
        if (error instanceof LocalServerApiError) {
          if (
            error.status === 400 ||
            error.status === 401 ||
            error.status === 403
          ) {
            invalidate();
          } else if (
            error.status === 410 &&
            error.code === "pairing_rejected"
          ) {
            invalidate();
          } else if (error.status === 410) {
            finishSession();
          } else {
            setStatus("offline");
          }
        } else {
          setStatus("offline");
        }
      }
    };

    void connect();

    return () => {
      disposed = true;
      pairingAbortController.abort();
      eventSource?.close();
    };
  }, [initialDeviceId, t]);

  const participants = snapshot?.participants ?? [];
  const selectedParticipant = useMemo(
    () =>
      participants.find(
        (participant) => participant.id === selectedParticipantId,
      ) ??
      participants.find((participant) => participant.status === "active") ??
      participants[0] ??
      null,
    [participants, selectedParticipantId],
  );
  const remainingSeconds = snapshot
    ? snapshot.serverDeadlineAt === null
      ? snapshot.timer.remainingSecondsAtCapture
      : Math.max(0, Math.ceil((snapshot.serverDeadlineAt - now) / 1_000))
    : 0;
  const canControl =
    status === "active" && Boolean(snapshot) && !isSending && !pendingCommand;
  const currentRowIndex = snapshot?.currentRowIndex ?? 0;
  const levelCount = snapshot?.levelCount ?? 0;
  const canMovePrevious = currentRowIndex > 0;
  const canMoveNext = currentRowIndex + 1 < levelCount;

  const updateSnapshotFromResponse = useCallback(
    (
      current: {
        revision: number;
        snapshot: TournamentTvSnapshotPayload | null;
      } | null,
    ) => {
      if (!current?.snapshot) return;
      setSnapshot(adaptSnapshot(current.snapshot, current.revision));
      setStatus("active");
    },
    [],
  );

  const sendPendingCommand = useCallback(
    async (pending: PendingCommand) => {
      if (!deviceId || busyRef.current) return;
      busyRef.current = true;
      setIsSending(true);
      try {
        const response = await submitLocalServerRemoteCommand(deviceId, {
          commandId: pending.commandId,
          expectedRevision: pending.expectedRevision,
          command: pending.command,
        });

        if (response.status === "applied" || response.status === "duplicate") {
          updateSnapshotFromResponse(response.current);
          setPendingCommand(null);
          setNotice({
            label: pending.label,
            tone: "success",
            message: t("Изменение принято компьютером организатора."),
          });
          return;
        }

        if (response.status === "rejected") {
          updateSnapshotFromResponse(response.current);
          setPendingCommand(null);
          setNotice({
            label: pending.label,
            tone: "error",
            message:
              response.message ??
              t("Компьютер организатора отклонил изменение."),
          });
          return;
        }

        updateSnapshotFromResponse(response.current);
        setPendingCommand(null);
        setNotice({
          label: pending.label,
          tone: "warning",
          message: t(
            "Турнир уже изменился. Состояние обновлено. Проверьте его и повторите действие.",
          ),
        });
      } catch (error) {
        if (error instanceof LocalServerApiError && error.status === 401) {
          setStatus("invalid");
          setSnapshot(null);
          setPendingCommand(null);
          setNotice({
            label: pending.label,
            tone: "error",
            message: t(
              "Срок действия подключения мобильного пульта истёк или доступ был отозван.",
            ),
          });
        } else {
          setPendingCommand(pending);
          setNotice({
            label: pending.label,
            tone: "warning",
            message: t(
              "Ответ сервера не получен. Повторите отправку: будет использован тот же идентификатор команды.",
            ),
          });
        }
      } finally {
        busyRef.current = false;
        setIsSending(false);
      }
    },
    [deviceId, t, updateSnapshotFromResponse],
  );

  const submitCommand = (command: TournamentTvRemoteCommand, label: string) => {
    if (!snapshot || !canControl || busyRef.current) return;
    const pending: PendingCommand = {
      commandId: createCommandId(),
      expectedRevision: snapshot.revision,
      command,
      label,
    };
    setPendingCommand(pending);
    void sendPendingCommand(pending);
  };

  const requestConfirmation = (
    command: TournamentTvRemoteCommand,
    label: string,
    title: string,
    description: string,
    confirmLabel: string,
    danger = false,
  ) => {
    setConfirmation({
      command,
      label,
      title,
      description,
      confirmLabel,
      danger,
    });
  };

  const confirmAction = () => {
    if (!confirmation) return;
    submitCommand(confirmation.command, confirmation.label);
    setConfirmation(null);
  };

  const handleLateRegistration = () => {
    const name = lateName.trim();
    if (!name) return;
    submitCommand(
      { type: "participant.register-late", name },
      t("Поздняя регистрация"),
    );
    setLateName("");
  };

  const handleStackUpdate = () => {
    const stack = Number(stackValue);
    if (!selectedParticipant || !Number.isSafeInteger(stack) || stack < 0) {
      setNotice({
        label: t("Изменение стека"),
        tone: "error",
        message: t("Введите целое неотрицательное количество фишек."),
      });
      return;
    }
    submitCommand(
      {
        type: "participant.set-stack",
        participantId: selectedParticipant.id,
        stack,
      },
      t("Изменение стека"),
    );
    setStackValue("");
  };

  const releaseRemote = async () => {
    if (!deviceId || status !== "active" || isSending || pendingCommand) return;
    setIsSending(true);
    try {
      const response = await fetch(
        `/api/local/devices/${encodeURIComponent(deviceId)}`,
        {
          method: "DELETE",
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      if (!response.ok && response.status !== 401) {
        throw new Error("Local device disconnect failed.");
      }
      setStatus("invalid");
      setSnapshot(null);
      setPendingCommand(null);
      setNotice({
        label: t("Мобильный пульт"),
        tone: "success",
        message: t("Мобильный пульт отключён от турнира."),
      });
    } catch {
      setNotice({
        label: t("Мобильный пульт"),
        tone: "error",
        message: t("Не удалось отключить мобильный пульт."),
      });
    } finally {
      setIsSending(false);
    }
  };

  const statusLabel = pairingConfirmationCode
    ? "Ожидаем подтверждения"
    : status === "active"
      ? "Пульт подключён"
      : status === "connecting"
        ? "Подключаем пульт"
        : status === "offline"
          ? "Нет соединения"
          : status === "unavailable"
            ? "Турнир завершён"
            : "Нет доступа";

  return (
    <main className="min-h-dvh bg-[var(--ru-color-app-bg)] px-3 py-5 text-[var(--ru-color-text)] sm:px-5 sm:py-7">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[0.2em] text-[var(--ru-color-text-muted)]">
              TWOSEVENCALL / LOCAL
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">
              {t("Мобильный пульт")}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSelector />
            <span
              role="status"
              className="rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2.5 py-2 text-xs font-semibold"
            >
              {t(statusLabel)}
            </span>
          </div>
        </header>

        {pairingConfirmationCode && (
          <section
            role="status"
            aria-live="polite"
            className="rounded-xl border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface)] p-5 text-center"
          >
            <h2 className="text-base font-semibold">
              {t("Подтвердите мобильный пульт")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "Сверьте этот код с кодом на компьютере организатора. Пульт станет доступен только после подтверждения.",
              )}
            </p>
            <p className="mt-5 text-4xl font-bold tracking-[0.2em] tabular-nums">
              {pairingConfirmationCode}
            </p>
            <p className="mt-3 text-xs text-[var(--ru-color-text-subtle)]">
              {t("Не закрывайте эту страницу до подтверждения.")}
            </p>
          </section>
        )}

        {notice && (
          <section
            role="status"
            aria-live="polite"
            className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-3 text-sm"
          >
            <p className="font-semibold">{notice.label}</p>
            <p className="mt-1 text-[var(--ru-color-text-muted)]">
              {notice.message}
            </p>
          </section>
        )}

        {pendingCommand && (
          <section className="rounded-xl border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface)] p-3">
            <p className="text-sm font-medium">
              {t("Команда ожидает подтверждения.")}
            </p>
            <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
              {t("При повторе будет использован тот же ID команды.")}
            </p>
            <AppButton
              className="mt-3 w-full"
              variant="secondary"
              disabled={isSending || status !== "active"}
              onClick={() => void sendPendingCommand(pendingCommand)}
            >
              {isSending ? t("Отправляем…") : t("Повторить отправку")}
            </AppButton>
          </section>
        )}

        {snapshot && (
          <>
            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ru-color-text-muted)]">
                    {t("Текущий турнир")}
                  </p>
                  <h2 className="mt-1 break-words text-base font-semibold">
                    {snapshot.tournament.name}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ru-color-text-muted)]">
                    {getBlindLabel(snapshot.currentLevel, language)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                    {t(snapshot.timer.isPaused ? "Пауза" : "До конца уровня")}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                    {formatTime(remainingSeconds)}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--ru-color-border)] pt-3">
                <p className="text-xs text-[var(--ru-color-text-muted)]">
                  {t("Игроки в игре")}:{" "}
                  <span className="font-semibold text-[var(--ru-color-text)]">
                    {snapshot.stats.activePlayers} /{" "}
                    {snapshot.stats.registeredPlayers}
                  </span>
                </p>
                <p className="text-right text-xs text-[var(--ru-color-text-muted)]">
                  {t("Средний стек")}:{" "}
                  <span className="font-semibold text-[var(--ru-color-text)]">
                    {formatNumber(snapshot.stats.averageStack, language)}
                  </span>
                </p>
              </div>
            </section>

            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <h2 className="text-sm font-semibold">{t("Таймер")}</h2>
              <AppButton
                className="mt-3 min-h-12 w-full"
                disabled={!canControl}
                onClick={() =>
                  submitCommand(
                    {
                      type: snapshot.timer.isPaused
                        ? "timer.resume"
                        : "timer.pause",
                    },
                    snapshot.timer.isPaused
                      ? t("Продолжение таймера")
                      : t("Пауза"),
                  )
                }
              >
                {t(
                  snapshot.timer.isPaused
                    ? "Продолжить таймер"
                    : "Поставить на паузу",
                )}
              </AppButton>
            </section>

            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">
                  {t("Уровень блайндов")}
                </h2>
                <span className="text-xs tabular-nums text-[var(--ru-color-text-muted)]">
                  {levelCount > 0
                    ? `${currentRowIndex + 1} / ${levelCount}`
                    : "—"}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <AppButton
                  variant="secondary"
                  className="w-full"
                  disabled={!canControl || !canMovePrevious}
                  onClick={() =>
                    submitCommand(
                      {
                        type: "timer.set-level",
                        rowIndex: currentRowIndex - 1,
                      },
                      t("Предыдущий уровень"),
                    )
                  }
                >
                  {t("Предыдущий уровень")}
                </AppButton>
                <AppButton
                  variant="secondary"
                  className="w-full"
                  disabled={!canControl || !canMoveNext}
                  onClick={() =>
                    submitCommand(
                      {
                        type: "timer.set-level",
                        rowIndex: currentRowIndex + 1,
                      },
                      t("Следующий уровень"),
                    )
                  }
                >
                  {t("Следующий уровень")}
                </AppButton>
              </div>
            </section>

            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <h2 className="text-sm font-semibold">{t("Участники")}</h2>
              {participants.length > 0 ? (
                <>
                  <label
                    htmlFor="local-remote-player"
                    className="mt-3 block text-xs font-medium text-[var(--ru-color-text-muted)]"
                  >
                    {t("Выберите игрока")}
                  </label>
                  <select
                    id="local-remote-player"
                    value={selectedParticipant?.id ?? ""}
                    onChange={(event) =>
                      setSelectedParticipantId(event.target.value)
                    }
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)]"
                  >
                    {participants.map((participant) => (
                      <option key={participant.id} value={participant.id}>
                        {participant.displayName} ·{" "}
                        {participant.status === "active"
                          ? `${formatNumber(participant.stack, language)} ${t("фишек")}`
                          : t("выбыл")}
                      </option>
                    ))}
                  </select>

                  {selectedParticipant && (
                    <div className="mt-3 rounded-lg bg-[var(--ru-color-surface-muted)] p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-sm font-semibold">
                          {selectedParticipant.displayName}
                        </span>
                        <span className="text-xs text-[var(--ru-color-text-muted)]">
                          {t(
                            selectedParticipant.status === "active"
                              ? "В игре"
                              : "Выбыл",
                          )}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Стек:")}{" "}
                        {formatNumber(selectedParticipant.stack, language)}
                      </p>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <AppButton
                      variant="secondary"
                      disabled={
                        !canControl || selectedParticipant?.status !== "active"
                      }
                      onClick={() =>
                        selectedParticipant &&
                        requestConfirmation(
                          {
                            type: "participant.rebuy",
                            participantId: selectedParticipant.id,
                          },
                          t("Ребай"),
                          t("Подтвердить ребай?"),
                          t(
                            "Ребай будет записан в журнал турнира организатором.",
                          ),
                          t("Подтвердить ребай"),
                        )
                      }
                    >
                      {t("Ребай")}
                    </AppButton>
                    <AppButton
                      variant="secondary"
                      disabled={
                        !canControl || selectedParticipant?.status !== "active"
                      }
                      onClick={() =>
                        selectedParticipant &&
                        requestConfirmation(
                          {
                            type: "participant.addon",
                            participantId: selectedParticipant.id,
                          },
                          t("Аддон"),
                          t("Подтвердить аддон?"),
                          t(
                            "Аддон будет записан в журнал турнира организатором.",
                          ),
                          t("Подтвердить аддон"),
                        )
                      }
                    >
                      {t("Аддон")}
                    </AppButton>
                  </div>

                  <div className="mt-4 border-t border-[var(--ru-color-border)] pt-3">
                    <label
                      htmlFor="local-remote-stack"
                      className="block text-xs font-medium text-[var(--ru-color-text-muted)]"
                    >
                      {t("Изменить стек")}
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="local-remote-stack"
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={stackValue}
                        onChange={(event) => setStackValue(event.target.value)}
                        placeholder={t("Количество фишек")}
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)]"
                      />
                      <AppButton
                        variant="secondary"
                        disabled={
                          !canControl ||
                          selectedParticipant?.status !== "active" ||
                          !stackValue
                        }
                        onClick={handleStackUpdate}
                      >
                        {t("Сохранить")}
                      </AppButton>
                    </div>
                  </div>

                  {selectedParticipant && (
                    <div className="mt-3">
                      {selectedParticipant.status === "active" ? (
                        <AppButton
                          className="w-full"
                          variant="danger"
                          disabled={!canControl}
                          onClick={() =>
                            requestConfirmation(
                              {
                                type: "participant.eliminate",
                                participantId: selectedParticipant.id,
                              },
                              t("Выбытие игрока"),
                              t("Отметить выбытие?"),
                              t(
                                "Игрок будет отмечен как выбывший на компьютере организатора.",
                              ),
                              t("Подтвердить выбытие"),
                              true,
                            )
                          }
                        >
                          {t("Отметить выбытие")}
                        </AppButton>
                      ) : (
                        <AppButton
                          className="w-full"
                          variant="secondary"
                          disabled={!canControl}
                          onClick={() =>
                            requestConfirmation(
                              {
                                type: "participant.reinstate",
                                participantId: selectedParticipant.id,
                              },
                              t("Восстановление игрока"),
                              t("Вернуть игрока в игру?"),
                              t(
                                "Игрок будет возвращён в турнир компьютером организатора.",
                              ),
                              t("Вернуть в игру"),
                            )
                          }
                        >
                          {t("Вернуть в игру")}
                        </AppButton>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-3 text-sm text-[var(--ru-color-text-muted)]">
                  {t("В турнире пока нет участников.")}
                </p>
              )}

              <div className="mt-4 border-t border-[var(--ru-color-border)] pt-3">
                <label
                  htmlFor="local-remote-late-name"
                  className="block text-xs font-medium text-[var(--ru-color-text-muted)]"
                >
                  {t("Поздняя регистрация")}
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="local-remote-late-name"
                    value={lateName}
                    onChange={(event) => setLateName(event.target.value)}
                    maxLength={80}
                    placeholder={t("Имя игрока")}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)]"
                  />
                  <AppButton
                    variant="secondary"
                    disabled={!canControl || !lateName.trim()}
                    onClick={handleLateRegistration}
                  >
                    {t("Добавить")}
                  </AppButton>
                </div>
              </div>
            </section>
          </>
        )}

        {snapshot && (
          <AppButton
            variant="secondary"
            disabled={isSending || Boolean(pendingCommand)}
            onClick={() => void releaseRemote()}
          >
            {t("Освободить пульт")}
          </AppButton>
        )}

        <p className="text-center text-[11px] leading-5 text-[var(--ru-color-text-muted)]">
          {t(
            "Компьютер организатора остаётся источником данных. Управление выполняется локально в сети.",
          )}
        </p>
      </div>

      {confirmation && (
        <AppDialog
          dialogRole="alertdialog"
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          cancelLabel={t("Отмена")}
          danger={confirmation.danger}
          onCancel={() => setConfirmation(null)}
          onConfirm={confirmAction}
        />
      )}
    </main>
  );
}
