"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import BackToListLink from "@/components/BackToListLink";
import Footer from "@/components/Footer";
import NumberStepper from "@/components/NumberStepper";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import {
  calculateIcmResults,
  type IcmPlayer,
  type IcmPlayerResult,
  MAX_ICM_PLAYERS,
} from "@/lib/icmCalculator";
import { calculateTournamentPrizePool } from "@/lib/tournamentModel";
import { calculatePayoutAmounts } from "@/lib/tournamentPayouts";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { TournamentSession } from "@/types/tournament";
import getThemeClass from "@/utils/getThemeClass";

const inputClass =
  "min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15 disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)]";
const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm font-semibold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100";
const panelClass =
  "rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 md:p-5";
const initialPlayers: IcmPlayer[] = [
  { id: "player-1", name: "Игрок 1", stack: 0 },
  { id: "player-2", name: "Игрок 2", stack: 0 },
];

function formatNumberWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatMoneyWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function readNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getIcmCalculation(
  players: IcmPlayer[],
  payouts: number[],
): { results: IcmPlayerResult[]; error: string | null } {
  try {
    return {
      results: calculateIcmResults(players, payouts),
      error: null,
    };
  } catch (error) {
    return {
      results: [],
      error:
        error instanceof Error
          ? error.message
          : "Не удалось выполнить расчёт ICM.",
    };
  }
}

function getSessionImportPreview(session: TournamentSession | undefined) {
  if (!session) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error: "Выберите сохранённый турнир.",
    };
  }

  const activeParticipants = session.participants.filter(
    (participant) => participant.status === "active",
  );

  if (activeParticipants.length < 2) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error: "В турнире должно оставаться не менее двух игроков.",
    };
  }

  if (activeParticipants.length > MAX_ICM_PLAYERS) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error: `Точный расчёт ICM поддерживает не более ${MAX_ICM_PLAYERS} игроков.`,
    };
  }

  const missingStack = activeParticipants.find(
    (participant) =>
      !Number.isSafeInteger(participant.currentStack) ||
      (participant.currentStack ?? 0) <= 0,
  );

  if (missingStack) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error:
        "Не заполнен текущий стек игрока «" +
        missingStack.name +
        "». Укажите стеки на экране турнира и повторите импорт.",
    };
  }

  const prizePool = calculateTournamentPrizePool(session.participants);
  if (!Number.isSafeInteger(prizePool) || prizePool <= 0) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error: "В турнире нет положительного призового фонда.",
    };
  }
  const payoutAmounts = calculatePayoutAmounts(
    prizePool,
    session.settings.payouts.rows,
  );
  const alreadyAssignedPlaces = new Set(
    session.participants.flatMap((participant) =>
      participant.status === "eliminated" && participant.finishPlace !== null
        ? [participant.finishPlace]
        : [],
    ),
  );
  const payouts = session.settings.payouts.rows.flatMap((row, index) =>
    alreadyAssignedPlaces.has(row.place) ? [] : [payoutAmounts[index] ?? 0],
  );

  if (payouts.length === 0 || payouts.every((payout) => payout <= 0)) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error: "В настройках турнира нет положительных призовых выплат.",
    };
  }

  if (payouts.length > activeParticipants.length) {
    return {
      players: [] as IcmPlayer[],
      payouts: [] as number[],
      error:
        "Оставшихся призовых мест больше, чем игроков. Проверьте уже назначенные места.",
    };
  }

  return {
    players: activeParticipants.map((participant) => ({
      id: participant.id,
      name: participant.name,
      stack: participant.currentStack as number,
    })),
    payouts,
    error: null,
  };
}

export default function CalculatorPage() {
  const { t, language } = useLanguage();
  const formatNumber = (value: number) =>
    formatNumberWithLocale(value, language);
  const formatMoney = (value: number) => formatMoneyWithLocale(value, language);
  const router = useRouter();
  const theme = usePokerStore((state) => state.theme);
  const settleTournamentByIcm = useTournamentStore(
    (state) => state.settleTournamentByIcm,
  );
  const sessions = useTournamentStore((state) => state.sessions);
  const activeSessionId = useTournamentStore((state) => state.activeSessionId);
  const hasHydrated = useTournamentStore((state) => state._hasHydrated);
  const [selectedSessionId, setSelectedSessionId] = useState("");

  const [players, setPlayers] = useState<IcmPlayer[]>(() =>
    initialPlayers.map((player, index) => ({
      ...player,
      name: t(`Игрок ${index + 1}`),
    })),
  );
  const [payouts, setPayouts] = useState<number[]>([0, 0]);
  const [reserveForWinner, setReserveForWinner] = useState(0);
  const [requestedTournamentId, setRequestedTournamentId] = useState<
    string | null
  >(null);
  const [importedTournamentId, setImportedTournamentId] = useState<
    string | null
  >(null);
  const [entryImportError, setEntryImportError] = useState("");
  const autoImportAttempted = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setRequestedTournamentId(params.get("tournamentId"));
  }, []);

  const availableSessions = useMemo(
    () =>
      sessions
        .filter((session) => session.status === "running")
        .sort((left, right) => right.updatedAt - left.updatedAt),
    [sessions],
  );

  const preferredSessionId = availableSessions.some(
    (session) => session.id === activeSessionId,
  )
    ? activeSessionId
    : availableSessions[0]?.id;
  const effectiveSessionId = selectedSessionId || preferredSessionId || "";

  const selectedSession = availableSessions.find(
    (session) => session.id === effectiveSessionId,
  );

  const importPreview = useMemo(
    () => getSessionImportPreview(selectedSession),
    [selectedSession],
  );
  const importedSession = useMemo(
    () => sessions.find((session) => session.id === importedTournamentId),
    [sessions, importedTournamentId],
  );
  const importedPreview = useMemo(
    () => getSessionImportPreview(importedSession),
    [importedSession],
  );

  useEffect(() => {
    if (!hasHydrated || !requestedTournamentId || autoImportAttempted.current)
      return;
    autoImportAttempted.current = true;
    const session = sessions.find((item) => item.id === requestedTournamentId);
    if (!session) {
      setEntryImportError(
        "Не удалось найти сохранённый турнир. Вернитесь к списку турниров и откройте его снова.",
      );
      return;
    }
    if (session.status !== "running") {
      setEntryImportError(
        "Этот турнир уже завершён и не может быть рассчитан повторно.",
      );
      return;
    }
    if (!session.timer.isPaused) {
      setEntryImportError(
        "Сначала поставьте турнир на паузу, затем откройте ICM-калькулятор.",
      );
      return;
    }
    const preview = getSessionImportPreview(session);
    if (preview.error) {
      setEntryImportError(preview.error);
      return;
    }
    setSelectedSessionId(session.id);
    setPlayers(preview.players);
    setPayouts(preview.payouts);
    setReserveForWinner(0);
    setImportedTournamentId(session.id);
    setEntryImportError("");
  }, [hasHydrated, requestedTournamentId, sessions]);

  const totalPrizePool = useMemo(
    () => payouts.reduce((total, payout) => total + payout, 0),
    [payouts],
  );

  const totalStack = useMemo(
    () => players.reduce((total, player) => total + player.stack, 0),
    [players],
  );

  const calculation = useMemo(
    () => getIcmCalculation(players, payouts),
    [players, payouts],
  );

  const reserveIsValid =
    Number.isFinite(reserveForWinner) &&
    reserveForWinner >= 0 &&
    reserveForWinner <= totalPrizePool;

  const canCalculate =
    calculation.error === null && reserveIsValid && totalPrizePool > 0;
  const importedTotalStack = importedPreview.players.reduce(
    (total, player) => total + player.stack,
    0,
  );
  const importedRosterIsUnchanged = Boolean(
    importedSession &&
      importedPreview.error === null &&
      players.length === importedPreview.players.length &&
      players.every(
        (player, index) =>
          player.id === importedPreview.players[index]?.id &&
          player.name === importedPreview.players[index]?.name,
      ),
  );
  const importedPayoutsAreUnchanged = Boolean(
    importedSession &&
      importedPreview.error === null &&
      JSON.stringify(payouts) === JSON.stringify(importedPreview.payouts),
  );
  const importedStacksAreBalanced = Boolean(
    importedSession &&
      importedPreview.error === null &&
      Number.isSafeInteger(importedTotalStack) &&
      totalStack === importedTotalStack,
  );
  const canSettleImportedTournament = Boolean(
    importedSession &&
      importedSession.status === "running" &&
      importedSession.timer.isPaused &&
      importedRosterIsUnchanged &&
      importedPayoutsAreUnchanged &&
      importedStacksAreBalanced &&
      reserveForWinner === 0 &&
      canCalculate,
  );
  const confirmImportedTournamentSettlement = () => {
    if (!importedTournamentId || !canSettleImportedTournament) return;
    if (
      !settleTournamentByIcm(
        importedTournamentId,
        Date.now(),
        players.map((player) => ({
          participantId: player.id,
          stack: player.stack,
        })),
      )
    ) {
      setEntryImportError(
        "Не удалось сохранить ICM-сделку. Проверьте стеки и призовые выплаты турнира.",
      );
      return;
    }
    router.push(
      `/tournaments/session?id=${encodeURIComponent(importedTournamentId)}`,
    );
  };

  const restoreImportedStacks = () => {
    if (importedPreview.error) return;
    setPlayers(importedPreview.players.map((player) => ({ ...player })));
  };

  const importTournament = () => {
    if (importPreview.error || importPreview.players.length < 2) return;
    setPlayers(importPreview.players);
    setPayouts(importPreview.payouts);
    setReserveForWinner(0);
    setImportedTournamentId(null);
    setEntryImportError("");
  };

  const updatePlayer = (id: string, updates: Partial<IcmPlayer>) => {
    setPlayers((current) =>
      current.map((player) =>
        player.id === id ? { ...player, ...updates } : player,
      ),
    );
  };

  const addPlayer = () => {
    if (players.length >= MAX_ICM_PLAYERS) return;
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `player-${String(Date.now())}`;
    setPlayers((current) => [
      ...current,
      {
        id,
        name: t(`Игрок ${String(current.length + 1)}`),
        stack: 0,
      },
    ]);
  };

  const removePlayer = (id: string) => {
    if (players.length <= 2) return;
    setPlayers((current) => current.filter((player) => player.id !== id));
    setPayouts((current) => current.slice(0, players.length - 1));
  };

  const updatePayout = (index: number, value: string) => {
    const amount = readNumber(value);
    setPayouts((current) =>
      current.map((payout, payoutIndex) =>
        payoutIndex === index ? amount : payout,
      ),
    );
  };

  const addPayout = () => {
    if (payouts.length >= players.length) return;
    setPayouts((current) => [...current, 0]);
  };

  const removePayout = (index: number) => {
    if (payouts.length <= 1) return;
    setPayouts((current) =>
      current.filter((_, payoutIndex) => payoutIndex !== index),
    );
  };

  const finalError = calculation.error
    ? calculation.error
    : !reserveIsValid
      ? "Резерв для победителя не может превышать общий призовой фонд."
      : null;
  const importedSettlementBlockReason = importedSession
    ? importedSession.status !== "running"
      ? "Этот турнир уже завершён."
      : !importedSession.timer.isPaused
        ? "Поставьте таймер на паузу перед завершением турнира по ICM."
        : !importedRosterIsUnchanged
          ? "В сделке ICM можно корректировать стеки, но состав и имена игроков должны совпадать с турниром."
          : !importedPayoutsAreUnchanged
            ? "Для завершения турнира используйте исходную сетку призовых выплат."
            : !importedStacksAreBalanced
              ? `Сумма стеков должна оставаться равной ${formatNumber(importedTotalStack)}. Сейчас: ${formatNumber(totalStack)}.`
              : reserveForWinner !== 0
                ? "Для завершения турнира установите резерв победителю равным нулю."
                : !canCalculate
                  ? (finalError ?? "Проверьте стеки и призовые выплаты.")
                  : null
    : null;

  return (
    <div
      data-testid="calculator-page"
      className={`min-h-[calc(100dvh-4rem)] w-full px-3 py-6 md:px-5 md:py-8 ${getThemeClass(theme)}`}
    >
      <main
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col gap-6"
      >
        <header className="flex flex-col gap-3 border-b border-[var(--ru-color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
              {t("Инструменты турнира")}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
              {t("ICM-калькулятор")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {importedSession
                ? t(
                    `Данные турнира «${importedSession.name}» загружены автоматически. Таймер приостановлен. После расчёта можно сохранить ICM-сделку или вернуться к турниру.`,
                  )
                : t(
                    "Рассчитайте денежную долю каждого участника по текущим стекам и распределению призовых мест. Данные можно ввести вручную или загрузить из активного турнира.",
                  )}
            </p>
          </div>
          {importedTournamentId ? (
            <Link
              href={`/tournaments/session?id=${encodeURIComponent(importedTournamentId)}`}
              className={`${secondaryButtonClass} shrink-0`}
            >
              {t("Вернуться к турниру")}
            </Link>
          ) : null}
        </header>

        <section className={panelClass}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[var(--ru-color-text)]">
                {t("Загрузить данные из турнира")}
              </h2>
              <p className="mt-1 text-sm text-[var(--ru-color-text-muted)]">
                {t(
                  "Будут импортированы оставшиеся игроки, их текущие стеки и рассчитанные выплаты.",
                )}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:min-w-72 sm:flex-row">
              <select
                aria-label={t("Активный турнир")}
                className={inputClass}
                value={effectiveSessionId}
                disabled={!hasHydrated || availableSessions.length === 0}
                onChange={(event) => {
                  setSelectedSessionId(event.target.value);
                  setImportedTournamentId(null);
                  setEntryImportError("");
                }}
              >
                {availableSessions.length === 0 ? (
                  <option value="">{t("Нет активных турниров")}</option>
                ) : (
                  availableSessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.name}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                className={`${secondaryButtonClass} shrink-0`}
                disabled={!hasHydrated || Boolean(importPreview.error)}
                onClick={importTournament}
              >
                {t("Загрузить")}
              </button>
            </div>
          </div>
          {entryImportError ? (
            <p
              role="alert"
              className="mt-3 rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-warning)]"
            >
              {t(entryImportError)}
            </p>
          ) : !hasHydrated ? (
            <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
              {t("Загружаем сохранённые турниры…")}
            </p>
          ) : availableSessions.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
              {t("Активных турниров пока нет. Можно заполнить данные вручную.")}
            </p>
          ) : importPreview.error ? (
            <p className="mt-3 rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-warning)]">
              {t(importPreview.error)}
            </p>
          ) : (
            <p className="mt-3 text-xs text-[var(--ru-color-success)]">
              {importedSession
                ? t(
                    `Загружено: ${importPreview.players.length} игроков. Данные можно проверить и при необходимости изменить.`,
                  )
                : t(
                    `${importPreview.players.length} игроков готовы к импорту.`,
                  )}
            </p>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
          <section className={panelClass}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--ru-color-text)]">
                  {t("Игроки и стеки")}
                </h2>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {players.length} / {MAX_ICM_PLAYERS} {t("игроков")} ·{" "}
                  {t("всего фишек:")} {formatNumber(totalStack)}
                </p>
                {importedTournamentId && importedSession ? (
                  <p
                    className="mt-1 text-xs leading-5 text-[var(--ru-color-text-muted)]"
                    data-testid="icm-imported-stacks-hint"
                  >
                    {t(
                      "Стек каждого игрока можно изменить вручную. Результаты ICM пересчитываются автоматически; общая сумма фишек должна сохраняться.",
                    )}{" "}
                    ({formatNumber(importedTotalStack)}).
                  </p>
                ) : null}
              </div>
              {importedTournamentId && importedSession ? (
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={restoreImportedStacks}
                  data-testid="icm-restore-imported-stacks"
                >
                  {t("Восстановить стеки из турнира")}
                </button>
              ) : null}
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={addPlayer}
                disabled={
                  Boolean(importedTournamentId) ||
                  players.length >= MAX_ICM_PLAYERS
                }
              >
                {t("+ Добавить игрока")}
              </button>
            </div>

            <div className="grid max-w-[40rem] gap-3">
              <div className="hidden max-w-[40rem] grid-cols-[minmax(0,1fr)_14rem_2.5rem] gap-2 px-1 text-xs font-semibold text-[var(--ru-color-text-subtle)] sm:grid">
                <span>{t("Имя игрока")}</span>
                <span>{t("Текущий стек")}</span>
                <span />
              </div>
              {players.map((player, index) => (
                <div
                  key={player.id}
                  className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_2.5rem]"
                >
                  <input
                    aria-label={t(`Имя игрока ${String(index + 1)}`)}
                    className={`${inputClass} col-start-1 row-start-1 min-w-0 sm:col-auto sm:row-auto`}
                    value={player.name}
                    disabled={Boolean(importedTournamentId)}
                    onChange={(event) =>
                      updatePlayer(player.id, { name: event.target.value })
                    }
                    placeholder={t(`Игрок ${String(index + 1)}`)}
                  />
                  <NumberStepper
                    id={`icm-stack-${String(index + 1)}`}
                    label={t(`Стек игрока ${String(index + 1)}`)}
                    className={`${inputClass} w-full rounded-none border-x-0 text-right tabular-nums`}
                    value={player.stack}
                    min={0}
                    displayEmptyWhenZero
                    onChange={(value) =>
                      updatePlayer(player.id, { stack: readNumber(value) })
                    }
                    wrapperClassName="col-start-1 row-start-2 w-full sm:col-start-2 sm:row-start-1 sm:w-56"
                  />
                  <button
                    type="button"
                    className="col-start-2 row-start-1 row-span-2 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] text-lg font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-subtle)] disabled:border-[var(--ru-color-border)] disabled:opacity-100 sm:col-start-3 sm:row-start-1 sm:row-span-1"
                    aria-label={t(`Удалить игрока ${String(index + 1)}`)}
                    disabled={
                      Boolean(importedTournamentId) || players.length <= 2
                    }
                    onClick={() => removePlayer(player.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className={panelClass}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--ru-color-text)]">
                  {t("Призовые выплаты")}
                </h2>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {t("Введите сумму за каждое оплачиваемое место.")}
                </p>
              </div>
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={addPayout}
                disabled={
                  Boolean(importedTournamentId) ||
                  payouts.length >= players.length
                }
              >
                {t("+ Добавить место")}
              </button>
            </div>

            <div className="grid max-w-[40rem] gap-3">
              {payouts.map((payout, index) => (
                <div
                  key={`payout-${String(index)}`}
                  className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_2.5rem]"
                >
                  <label
                    htmlFor={`payout-${String(index)}`}
                    className="col-start-1 row-start-1 min-w-0 text-sm font-medium text-[var(--ru-color-text-muted)]"
                  >
                    {t(`${index + 1}-е место`)}
                  </label>
                  <NumberStepper
                    id={`payout-${String(index)}`}
                    label={t(`Приз за ${String(index + 1)}-е место`)}
                    testId={`payout-input-${String(index + 1)}`}
                    className={`${inputClass} w-full rounded-none border-x-0 text-right tabular-nums`}
                    value={payout}
                    min={0}
                    step={0.01}
                    allowDecimal
                    displayEmptyWhenZero
                    onChange={(value) => updatePayout(index, value)}
                    disabled={Boolean(importedTournamentId)}
                    wrapperClassName="col-start-1 row-start-2 w-full sm:col-start-2 sm:row-start-1 sm:w-56"
                  />
                  <button
                    type="button"
                    className="col-start-2 row-start-1 row-span-2 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] text-lg font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-subtle)] disabled:border-[var(--ru-color-border)] disabled:opacity-100 sm:col-start-3 sm:row-start-1 sm:row-span-1"
                    aria-label={t(
                      `Удалить призовое место ${String(index + 1)}`,
                    )}
                    disabled={
                      Boolean(importedTournamentId) || payouts.length <= 1
                    }
                    onClick={() => removePayout(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[var(--ru-color-border)] pt-4 text-sm">
              <span className="font-semibold text-[var(--ru-color-text-muted)]">
                {t("Общий призовой фонд")}
              </span>
              <strong
                className="text-lg tabular-nums text-[var(--ru-color-text)]"
                data-testid="icm-total-prize-pool"
              >
                {formatMoney(totalPrizePool)}
              </strong>
            </div>
          </section>
        </div>

        <section className={panelClass}>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-base font-bold text-[var(--ru-color-text)]">
                {t("Условия сделки")}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-[var(--ru-color-text-muted)]">
                {t(
                  "Можно оставить часть фонда за первое место. Остаток будет распределён между игроками пропорционально их ICM-эквити.",
                )}
              </p>
            </div>
            <label
              htmlFor="reserve-for-winner"
              className="block w-full md:max-w-xs"
            >
              <span className="mb-1.5 block text-xs font-semibold text-[var(--ru-color-text-muted)]">
                {t("Резерв победителю")}
              </span>
              <NumberStepper
                id="reserve-for-winner"
                label={t("Резерв победителю")}
                className={`${inputClass} w-full rounded-none border-x-0 text-right tabular-nums`}
                value={reserveForWinner}
                min={0}
                max={totalPrizePool}
                step={0.01}
                allowDecimal
                displayEmptyWhenZero
                onChange={(value) => setReserveForWinner(readNumber(value))}
              />
            </label>
          </div>
          {reserveForWinner > 0 && reserveIsValid ? (
            <p className="mt-3 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs leading-5 text-[var(--ru-color-text-muted)]">
              {t(
                "Эта сумма не распределяется сейчас и дополнительно достанется победителю. Выплаты по сделке в таблице рассчитаны из оставшейся части фонда.",
              )}
            </p>
          ) : null}
        </section>

        <section className={panelClass}>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--ru-color-text)]">
                {t("Результаты расчёта")}
              </h2>
              <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                {t(
                  "ICM учитывает вероятности занять каждое оплачиваемое место, а не только долю фишек.",
                )}
              </p>
            </div>
            <span className="rounded-md bg-[var(--ru-color-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--ru-color-text-muted)]">
              {t(`Точный расчёт · до ${MAX_ICM_PLAYERS} игроков`)}
            </span>
          </div>

          {finalError ? (
            <p
              className="rounded-xl border border-[var(--ru-color-warning)]/40 bg-[var(--ru-color-surface-muted)] px-4 py-3 text-sm text-[var(--ru-color-warning)]"
              role="alert"
              data-testid="icm-error"
            >
              {t(finalError)}
            </p>
          ) : (
            <>
              <div data-testid="icm-results-scroll" className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--ru-color-border)] text-xs text-[var(--ru-color-text-subtle)]">
                      <th className="sticky left-0 z-20 min-w-36 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-3 font-semibold">
                        {t("Игрок")}
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        {t("Стек")}
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        {t("Шанс 1-го места")}
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        ICM
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        Chip chop
                      </th>
                      <th className="px-3 py-3 text-right font-semibold">
                        {t("После сделки")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {canCalculate
                      ? calculation.results.map((result) => {
                          const dealAmount =
                            result.icmEquity *
                            ((totalPrizePool - reserveForWinner) /
                              totalPrizePool);
                          return (
                            <tr
                              key={result.id}
                              className="group border-b border-[var(--ru-color-border)] last:border-0 transition-colors hover:bg-[var(--ru-color-surface-muted)]/40"
                            >
                              <th className="sticky left-0 z-10 min-w-36 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-3 font-semibold text-[var(--ru-color-text)] group-hover:bg-[var(--ru-color-surface-muted)]/40">
                                {result.name.trim() || t("Без имени")}
                              </th>
                              <td className="px-3 py-3 text-right tabular-nums text-[var(--ru-color-text-muted)]">
                                {formatNumber(result.stack)}
                              </td>
                              <td className="px-3 py-3 text-right tabular-nums text-[var(--ru-color-text-muted)]">
                                {(result.firstPlaceProbability * 100)
                                  .toFixed(1)
                                  .replace(".", language === "en" ? "." : ",")}
                                %
                              </td>
                              <td
                                className="px-3 py-3 text-right font-semibold tabular-nums text-[var(--ru-color-text)]"
                                data-testid={`icm-result-${result.id}`}
                              >
                                {formatMoney(result.icmEquity)}
                              </td>
                              <td className="px-3 py-3 text-right tabular-nums text-[var(--ru-color-text-muted)]">
                                {formatMoney(
                                  totalPrizePool * result.stackShare,
                                )}
                              </td>
                              <td className="px-3 py-3 text-right font-semibold tabular-nums text-[var(--ru-color-success)]">
                                {formatMoney(dealAmount)}
                              </td>
                            </tr>
                          );
                        })
                      : null}
                  </tbody>
                  {canCalculate ? (
                    <tfoot>
                      <tr className="border-t border-[var(--ru-color-border)]">
                        <th className="sticky left-0 z-10 min-w-36 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-3 font-bold text-[var(--ru-color-text)]">
                          {t("Всего")}
                        </th>
                        <td className="px-3 py-3" />
                        <td className="px-3 py-3" />
                        <td className="px-3 py-3 text-right font-bold tabular-nums text-[var(--ru-color-text)]">
                          {formatMoney(totalPrizePool)}
                        </td>
                        <td className="px-3 py-3 text-right font-bold tabular-nums text-[var(--ru-color-text)]">
                          {formatMoney(totalPrizePool)}
                        </td>
                        <td className="px-3 py-3 text-right font-bold tabular-nums text-[var(--ru-color-success)]">
                          {formatMoney(totalPrizePool - reserveForWinner)}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
              <p className="mt-4 text-xs leading-5 text-[var(--ru-color-text-muted)]">
                {t(
                  "ICM — математическая оценка доли призового фонда при равной стоимости фишек. Chip chop делит фонд строго пропорционально стекам и не учитывает структуру выплат.",
                )}
              </p>
            </>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--ru-color-text-subtle)]">
            {t("Расчёт справочный; условия сделки согласуют сами участники.")}
          </span>
          <BackToListLink href="/tournaments" label={t("К списку турниров")} />
        </div>
        {importedTournamentId && importedSession && (
          <section
            className={panelClass}
            data-testid="icm-tournament-settlement"
          >
            <h2 className="text-base font-bold text-[var(--ru-color-text)]">
              {t("Завершение турнира по ICM")}
            </h2>
            <p className="mt-1 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "После подтверждения турнир будет завершён, а рассчитанные выплаты и использованные стеки появятся в его итогах. Перед завершением можно вручную скорректировать стек каждого игрока: расчёт ICM обновляется автоматически. Общая сумма фишек должна сохраняться. Кнопка восстановления вернёт исходные стеки турнира.",
              )}
            </p>
            <button
              type="button"
              data-testid="icm-settle-tournament"
              onClick={confirmImportedTournamentSettlement}
              disabled={!canSettleImportedTournament}
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg border border-transparent bg-[var(--ru-color-danger)] px-4 py-2.5 text-sm font-semibold text-[var(--ru-color-on-danger)] transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("Завершить турнир и сохранить ICM-выплаты")}
            </button>
            {importedSettlementBlockReason ? (
              <p
                className="mt-3 rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs leading-5 text-[var(--ru-color-warning)]"
                data-testid="icm-settlement-block-reason"
              >
                {t(importedSettlementBlockReason)}
              </p>
            ) : null}
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
