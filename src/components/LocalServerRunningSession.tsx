"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  getLocalServerSession,
  LocalServerApiError,
  type LocalServerSessionRecord,
  submitLocalServerCommand,
} from "@/lib/localServerClient";
import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";
import { calculateTournamentPrizePool } from "@/lib/tournamentModel";
import { getTournamentRemainingSeconds } from "@/lib/tournamentTimer";
import type { TournamentRow } from "@/types/poker";

interface LocalServerRunningSessionProps {
  record: LocalServerSessionRecord;
  onClose: () => void;
  onUpdated: (record: LocalServerSessionRecord) => void;
}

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

export default function LocalServerRunningSession({
  record,
  onClose,
  onUpdated,
}: LocalServerRunningSessionProps) {
  const { t, language } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const busyRef = useRef(false);
  const lastSyncAttemptRef = useRef<{
    revision: number;
    attemptedAt: number;
  } | null>(null);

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
        .sort((a, b) =>
          a.name.localeCompare(b.name, language === "en" ? "en" : "ru"),
        ),
    [language, session.participants],
  );
  const finishedParticipants = useMemo(
    () =>
      session.participants
        .filter((participant) => participant.status === "eliminated")
        .sort((a, b) => (a.finishPlace ?? 0) - (b.finishPlace ?? 0)),
    [session.participants],
  );

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(intervalId);
  }, []);

  const executeCommand = useCallback(
    async (command: TournamentApplicationCommand, quiet = false) => {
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

        if (response.current) onUpdated(response.current);

        switch (response.status) {
          case "applied":
          case "duplicate":
            if (!quiet) {
              setSuccessMessage(t("Изменения таймера сохранены."));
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
        if (!quiet) {
          setErrorMessage(
            error instanceof LocalServerApiError &&
              error.code === "network_error"
              ? t("Не удалось связаться с локальным сервером.")
              : t("Не удалось сохранить состояние таймера."),
          );
        }
        return false;
      } finally {
        busyRef.current = false;
        setIsBusy(false);
      }
    },
    [onUpdated, record.revision, session.id, t],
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

  const refreshSession = async () => {
    if (busyRef.current) return;
    setErrorMessage("");
    setSuccessMessage("");
    try {
      onUpdated(await getLocalServerSession(session.id));
    } catch (error) {
      setErrorMessage(
        error instanceof LocalServerApiError && error.code === "network_error"
          ? t("Не удалось связаться с локальным сервером.")
          : t("Не удалось обновить состояние турнира."),
      );
    }
  };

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
            {t("Обновить")}
          </AppButton>
          <AppButton variant="secondary" disabled={isBusy} onClick={onClose}>
            {t("Закрыть")}
          </AppButton>
        </div>
      </div>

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
                disabled={!canControlTimer || isTimerFinished}
                onClick={() => void executeCommand({ type: "timer.resume" })}
              >
                {t("Продолжить")}
              </AppButton>
            ) : (
              <AppButton
                disabled={!canControlTimer}
                onClick={() => void executeCommand({ type: "timer.pause" })}
              >
                {t("Пауза")}
              </AppButton>
            )}
            <AppButton
              variant="secondary"
              disabled={!canControlTimer || timer.currentRowIndex <= 0}
              onClick={() => setLevel(timer.currentRowIndex - 1)}
            >
              {t("Предыдущий уровень")}
            </AppButton>
            <AppButton
              variant="secondary"
              disabled={
                !canControlTimer || timer.currentRowIndex >= rows.length - 1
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

      <section className="mt-5 border-t border-[var(--ru-color-border)] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
            {t("Участники")}
          </h3>
          <span className="text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
            {session.participants.length}
          </span>
        </div>
        {session.participants.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--ru-color-text-muted)]">
            {t("Участники не добавлены.")}
          </p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {activeParticipants.map((participant) => (
              <li
                key={participant.id}
                className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2.5"
              >
                <span className="truncate text-sm font-medium text-[var(--ru-color-text)]">
                  {participant.name}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--ru-color-text-muted)]">
                  {participant.currentStack === undefined
                    ? t("Стек не указан")
                    : formatNumber(participant.currentStack, language)}
                </span>
              </li>
            ))}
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
                  className="flex items-center justify-between gap-3 rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate text-[var(--ru-color-text)]">
                    {participant.finishPlace ?? "—"}. {participant.name}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--ru-color-text-muted)]">
                    {t("Выбыл")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </section>
  );
}
