"use client";

import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import AppDialog from "@/components/AppDialog";
import NumberStepper from "@/components/NumberStepper";
import TournamentHistoryPanel from "@/components/TournamentHistoryPanel";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  createHorseTournamentSettings,
  getHorseTournamentLevelRowIndex,
} from "@/lib/horseTournament";
import {
  calculateTournamentPrizePool,
  canParticipantPurchaseAddon,
  canParticipantRebuy,
  getTournamentActionAvailability,
} from "@/lib/tournamentModel";
import { getPayoutRows } from "@/lib/tournamentPayouts";
import { useHorseStore } from "@/store/useHorseStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { HorseConfig } from "@/types/horse";
import type {
  TournamentParticipant,
  TournamentSession,
} from "@/types/tournament";

interface HorseTournamentPanelProps {
  sessionId: string | null;
  config: HorseConfig;
  currentBlindLevelIndex: number;
  isOnBreak: boolean;
  onSessionIdChange: (sessionId: string | null) => void;
  onActivePlayersChange: (count: number) => void;
}

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function getBreakLevels(session: TournamentSession): number[] {
  return session.settings.blindStructure.rows.flatMap((row, index, rows) => {
    if (!row.isBreak) return [];
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      const previousLevel = rows[cursor].levelNum;
      if (!rows[cursor].isBreak && typeof previousLevel === "number") {
        return [previousLevel];
      }
    }
    return [];
  });
}

export default function HorseTournamentPanel({
  sessionId,
  config,
  currentBlindLevelIndex,
  isOnBreak,
  onSessionIdChange,
  onActivePlayersChange,
}: HorseTournamentPanelProps) {
  const { t, language } = useLanguage();
  const hasHydrated = useTournamentStore((state) => state._hasHydrated);
  const session = useTournamentStore(
    (state) =>
      state.sessions.find(
        (item) => item.id === sessionId && item.gameType === "horse",
      ) ?? null,
  );
  const createDraft = useTournamentStore((state) => state.createDraft);
  const updateDraft = useTournamentStore((state) => state.updateDraft);
  const addDraftParticipant = useTournamentStore(
    (state) => state.addDraftParticipant,
  );
  const removeDraftParticipant = useTournamentStore(
    (state) => state.removeDraftParticipant,
  );
  const registerLateParticipant = useTournamentStore(
    (state) => state.registerLateParticipant,
  );
  const purchaseRebuy = useTournamentStore((state) => state.purchaseRebuy);
  const purchaseAddon = useTournamentStore((state) => state.purchaseAddon);
  const eliminateParticipant = useTournamentStore(
    (state) => state.eliminateParticipant,
  );
  const reinstateParticipant = useTournamentStore(
    (state) => state.reinstateParticipant,
  );
  const setParticipantStack = useTournamentStore(
    (state) => state.setParticipantStack,
  );
  const undoTournamentEvent = useTournamentStore(
    (state) => state.undoTournamentEvent,
  );
  const setTournamentTimer = useTournamentStore(
    (state) => state.setTournamentTimer,
  );
  const isHorseFinished = useHorseStore((state) => state.isFinished);
  const activePlayers = useMemo(
    () =>
      session?.status === "completed"
        ? []
        : (session?.participants.filter(
            (player) => player.status === "active",
          ) ?? []),
    [session?.participants, session?.status],
  );
  const breakLevels = useMemo(
    () => (session ? getBreakLevels(session) : []),
    [session],
  );
  const availability = session
    ? getTournamentActionAvailability(
        session.settings,
        session.timer.currentRowIndex,
      )
    : { canRegisterLate: false, canRebuy: false, canPurchaseAddon: false };
  const [playerName, setPlayerName] = useState("");
  const [latePlayerName, setLatePlayerName] = useState("");
  const [message, setMessage] = useState("");
  const [stackDrafts, setStackDrafts] = useState<Record<string, string>>({});
  const [dirtyStackIds, setDirtyStackIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [eliminationTarget, setEliminationTarget] =
    useState<TournamentParticipant | null>(null);
  const creationRequestedRef = useRef(false);

  useEffect(() => {
    if (!hasHydrated || session) return;

    if (sessionId) {
      creationRequestedRef.current = false;
      onSessionIdChange(null);
      return;
    }
    if (creationRequestedRef.current) return;

    creationRequestedRef.current = true;
    const id = createDraft({
      name: "H.O.R.S.E.",
      gameType: "horse",
      settings: createHorseTournamentSettings(config),
    });
    onSessionIdChange(id);
  }, [config, createDraft, hasHydrated, onSessionIdChange, session, sessionId]);

  useEffect(() => {
    if (!session || session.status !== "draft") return;
    const updatedSettings = createHorseTournamentSettings(
      config,
      session.settings,
    );
    const previousRows = session.settings.blindStructure.rows;
    const nextRows = updatedSettings.blindStructure.rows;
    const hasSameStructure =
      session.settings.blindStructure.config.breakEvery ===
        updatedSettings.blindStructure.config.breakEvery &&
      session.settings.blindStructure.config.breakDuration ===
        updatedSettings.blindStructure.config.breakDuration &&
      previousRows.length === nextRows.length &&
      previousRows.every((row, index) => {
        const next = nextRows[index];
        return (
          row.isBreak === next.isBreak &&
          row.levelNum === next.levelNum &&
          row.sb === next.sb &&
          row.bb === next.bb &&
          row.duration === next.duration
        );
      });
    if (!hasSameStructure)
      updateDraft(session.id, { settings: updatedSettings });
  }, [config, session, updateDraft]);

  useEffect(() => {
    if (!session) return;
    onActivePlayersChange(Math.max(2, activePlayers.length));
  }, [activePlayers.length, onActivePlayersChange, session]);

  useEffect(() => {
    if (!session || session.status !== "running") return;
    const rowIndex = getHorseTournamentLevelRowIndex(
      session.settings.blindStructure.rows,
      currentBlindLevelIndex,
      isOnBreak,
    );
    if (rowIndex < 0 || rowIndex === session.timer.currentRowIndex) return;
    setTournamentTimer(session.id, { currentRowIndex: rowIndex });
  }, [currentBlindLevelIndex, isOnBreak, session, setTournamentTimer]);

  useEffect(() => {
    if (!session) return;
    if (session.status === "completed" && !isHorseFinished) {
      useHorseStore.getState().finishTournament();
    } else if (session.status === "running" && isHorseFinished) {
      useHorseStore.getState().resumeTournament();
    }
  }, [isHorseFinished, session]);

  useEffect(() => {
    if (!session) return;
    setStackDrafts((previous) => {
      const next = { ...previous };
      for (const participant of session.participants) {
        if (dirtyStackIds.has(participant.id)) continue;
        next[participant.id] = String(participant.currentStack ?? 0);
      }
      return next;
    });
  }, [dirtyStackIds, session]);

  const updateSettings = (updates: Partial<TournamentSession["settings"]>) => {
    if (!session || session.status !== "draft") return;
    updateDraft(session.id, {
      settings: { ...session.settings, ...updates },
    });
  };

  const addPlayer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || session.status !== "draft" || !playerName.trim()) return;
    const id = addDraftParticipant(session.id, playerName.trim());
    if (!id) {
      setMessage("Не удалось добавить игрока. Проверьте имя и лимит списка.");
      return;
    }
    setPlayerName("");
    setMessage(`Игрок «${playerName.trim()}» добавлен.`);
  };

  const registerLate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !latePlayerName.trim()) return;
    const id = registerLateParticipant(session.id, latePlayerName.trim());
    if (!id) {
      setMessage("Поздняя регистрация сейчас недоступна.");
      return;
    }
    setLatePlayerName("");
    setMessage(`Игрок «${latePlayerName.trim()}» зарегистрирован.`);
  };

  const saveStack = (participant: TournamentParticipant) => {
    if (!session || session.status !== "running") return;
    const value = stackDrafts[participant.id] ?? "";
    const stack = Number(value);
    if (!value.trim() || !Number.isSafeInteger(stack) || stack < 0) {
      setMessage("Стек должен быть целым неотрицательным числом.");
      return;
    }
    if (!setParticipantStack(session.id, participant.id, stack)) {
      setMessage(
        "Не удалось обновить стек. Проверьте доступность фишек у остальных игроков.",
      );
      return;
    }
    setDirtyStackIds(new Set());
    setStackDrafts((previous) => ({
      ...previous,
      [participant.id]: String(stack),
    }));
    setMessage(`Стек игрока «${participant.name}» обновлён.`);
  };

  const startTournamentSession = () => {
    if (!session || session.status !== "draft") return;
    useHorseStore.getState().setPlayersCount(Math.max(2, activePlayers.length));
    const payoutRows = session.settings.payouts.auto
      ? getPayoutRows(session.participants.length, "home")
      : session.settings.payouts.rows;
    updateDraft(session.id, {
      settings: {
        ...session.settings,
        payouts: { ...session.settings.payouts, rows: payoutRows },
      },
    });
    const errors = useTournamentStore.getState().startTournament(session.id);
    if (errors.length > 0) {
      setMessage(errors.map(t).join(" "));
      return;
    }
    useTournamentStore.getState().pauseTournament(session.id);
    useHorseStore.getState().startTournament();
    setMessage("Турнир H.O.R.S.E. запущен.");
  };

  if (!hasHydrated) return null;

  if (!session) {
    return (
      <section className="horse-panel horse-tournament-panel">
        <h2 className="horse-section-title">{t("Турнир H.O.R.S.E.")}</h2>
        <p className="horse-footnote">
          {t("Подготавливаем турнирную сетку и список игроков…")}
        </p>
      </section>
    );
  }

  const isDraft = session.status === "draft";
  const isRunning = session.status === "running";
  const prizePool = calculateTournamentPrizePool(session.participants);
  const sortedParticipants = [...session.participants].sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    if (a.status === "active")
      return (b.currentStack ?? -1) - (a.currentStack ?? -1);
    return (a.finishPlace ?? 999) - (b.finishPlace ?? 999);
  });
  const rebuyThrough = session.settings.rebuy.availableThroughLevel;
  const lateRegistrationThrough =
    session.settings.lateRegistration.availableThroughLevel;

  return (
    <section
      className="horse-panel horse-tournament-panel"
      data-testid="horse-tournament-panel"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="horse-overline">{t("Управление участниками")}</p>
          <h2 className="horse-section-title">{t("Турнир H.O.R.S.E.")}</h2>
          <p className="horse-footnote">
            {isDraft
              ? t("Черновик · регистрация открыта")
              : isRunning
                ? t("Турнир идёт")
                : t("Турнир завершён")}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--horse-border)] bg-[var(--horse-raised)] px-3 py-2 text-right">
          <p className="horse-overline">{t("Призовой фонд")}</p>
          <p className="text-lg font-bold tabular-nums">
            {formatNumber(prizePool, language)}
          </p>
        </div>
      </div>

      {isDraft && (
        <div className="mb-5 grid gap-4 rounded-xl border border-[var(--horse-border)] p-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h3 className="text-sm font-bold">{t("Правила регистрации")}</h3>
            <p className="horse-footnote">
              {t(
                "Все изменения настроек применяются только к этому черновику.",
              )}
            </p>
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-buy-in-price">
              {t("Бай-ин")}
            </label>
            <NumberStepper
              id="horse-buy-in-price"
              label={t("Бай-ин")}
              value={session.settings.buyIn.price}
              min={0}
              max={1_000_000_000}
              onChange={(value) =>
                updateSettings({
                  buyIn: { ...session.settings.buyIn, price: Number(value) },
                })
              }
            />
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-buy-in-stack">
              {t("Стартовый стек")}
            </label>
            <NumberStepper
              id="horse-buy-in-stack"
              label={t("Стартовый стек")}
              value={session.settings.buyIn.startingStack}
              min={1}
              max={1_000_000_000}
              onChange={(value) =>
                updateSettings({
                  buyIn: {
                    ...session.settings.buyIn,
                    startingStack: Number(value),
                  },
                })
              }
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={session.settings.lateRegistration.enabled}
              onChange={(event) =>
                updateSettings({
                  lateRegistration: {
                    ...session.settings.lateRegistration,
                    enabled: event.target.checked,
                  },
                })
              }
            />
            {t("Поздняя регистрация")}
          </label>
          <div>
            <label className="horse-field-label" htmlFor="horse-late-reg-level">
              {t("Закрыть регистрацию после уровня")}
            </label>
            <select
              id="horse-late-reg-level"
              className="horse-field w-full rounded-lg border px-3 py-2"
              value={
                lateRegistrationThrough === null
                  ? "unlimited"
                  : String(lateRegistrationThrough)
              }
              onChange={(event) =>
                updateSettings({
                  lateRegistration: {
                    ...session.settings.lateRegistration,
                    availableThroughLevel:
                      event.target.value === "unlimited"
                        ? null
                        : Number(event.target.value),
                  },
                })
              }
            >
              <option value="unlimited">{t("Без ограничения")}</option>
              {session.settings.blindStructure.rows
                .filter((row) => !row.isBreak)
                .map((row) => (
                  <option
                    key={String(row.levelNum)}
                    value={String(row.levelNum)}
                  >
                    {t(`Уровень ${row.levelNum}`)}
                  </option>
                ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={session.settings.rebuy.enabled}
              onChange={(event) =>
                updateSettings({
                  rebuy: {
                    ...session.settings.rebuy,
                    enabled: event.target.checked,
                  },
                })
              }
            />
            {t("Разрешить ребаи")}
          </label>
          <div>
            <label className="horse-field-label" htmlFor="horse-rebuy-price">
              {t("Стоимость ребая")}
            </label>
            <NumberStepper
              id="horse-rebuy-price"
              label={t("Стоимость ребая")}
              value={session.settings.rebuy.price}
              min={0}
              max={1_000_000_000}
              onChange={(value) =>
                updateSettings({
                  rebuy: { ...session.settings.rebuy, price: Number(value) },
                })
              }
            />
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-rebuy-chips">
              {t("Фишки за ребай")}
            </label>
            <NumberStepper
              id="horse-rebuy-chips"
              label={t("Фишки за ребай")}
              value={session.settings.rebuy.chips}
              min={1}
              max={1_000_000_000}
              onChange={(value) =>
                updateSettings({
                  rebuy: { ...session.settings.rebuy, chips: Number(value) },
                })
              }
            />
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-rebuy-limit">
              {t("Максимум ребаев на игрока")}
            </label>
            <NumberStepper
              id="horse-rebuy-limit"
              label={t("Максимум ребаев на игрока")}
              value={session.settings.rebuy.maxPerPlayer ?? 0}
              min={0}
              max={100}
              onChange={(value) =>
                updateSettings({
                  rebuy: {
                    ...session.settings.rebuy,
                    maxPerPlayer: Number(value) || null,
                  },
                })
              }
            />
            <p className="horse-field-help">{t("0 — без ограничения.")}</p>
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-rebuy-level">
              {t("Ребаи до уровня")}
            </label>
            <select
              id="horse-rebuy-level"
              className="horse-field w-full rounded-lg border px-3 py-2"
              value={rebuyThrough === null ? "unlimited" : String(rebuyThrough)}
              onChange={(event) =>
                updateSettings({
                  rebuy: {
                    ...session.settings.rebuy,
                    availableThroughLevel:
                      event.target.value === "unlimited"
                        ? null
                        : Number(event.target.value),
                  },
                })
              }
            >
              <option value="unlimited">{t("Без ограничения")}</option>
              {session.settings.blindStructure.rows
                .filter((row) => !row.isBreak)
                .map((row) => (
                  <option
                    key={String(row.levelNum)}
                    value={String(row.levelNum)}
                  >
                    {t(`Уровень ${row.levelNum}`)}
                  </option>
                ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={session.settings.addon.enabled}
              onChange={(event) =>
                updateSettings({
                  addon: {
                    ...session.settings.addon,
                    enabled: event.target.checked,
                  },
                })
              }
            />
            {t("Разрешить аддон")}
          </label>
          <div>
            <label className="horse-field-label" htmlFor="horse-addon-price">
              {t("Стоимость аддона")}
            </label>
            <NumberStepper
              id="horse-addon-price"
              label={t("Стоимость аддона")}
              value={session.settings.addon.price}
              min={0}
              max={1_000_000_000}
              onChange={(value) =>
                updateSettings({
                  addon: { ...session.settings.addon, price: Number(value) },
                })
              }
            />
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-addon-chips">
              {t("Фишки за аддон")}
            </label>
            <NumberStepper
              id="horse-addon-chips"
              label={t("Фишки за аддон")}
              value={session.settings.addon.chips}
              min={1}
              max={1_000_000_000}
              onChange={(value) =>
                updateSettings({
                  addon: { ...session.settings.addon, chips: Number(value) },
                })
              }
            />
          </div>
          <div>
            <label className="horse-field-label" htmlFor="horse-addon-level">
              {t("Аддон в перерыве после")}
            </label>
            <select
              id="horse-addon-level"
              className="horse-field w-full rounded-lg border px-3 py-2"
              value={
                session.settings.addon.availableDuringBreakAfterLevel ?? ""
              }
              onChange={(event) =>
                updateSettings({
                  addon: {
                    ...session.settings.addon,
                    availableDuringBreakAfterLevel: event.target.value
                      ? Number(event.target.value)
                      : null,
                  },
                })
              }
            >
              <option value="">{t("Не настроен")}</option>
              {breakLevels.map((level) => (
                <option key={level} value={level}>
                  {t(`Уровень ${level}`)}
                </option>
              ))}
            </select>
          </div>
          <p className="horse-field-help sm:col-span-2">
            {t(
              t(
                "Настройки становятся недоступны после запуска. Для поздней регистрации и ребаев можно выбрать последний доступный уровень; аддон привязан к конкретному перерыву.",
              ),
            )}
          </p>
        </div>
      )}

      {isDraft && (
        <form
          className="mb-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={addPlayer}
        >
          <label className="sr-only" htmlFor="horse-player-name">
            {t("Имя игрока")}
          </label>
          <input
            id="horse-player-name"
            value={playerName}
            onChange={(event) => setPlayerName(event.target.value)}
            placeholder={t("Имя игрока")}
            maxLength={60}
            className="horse-field min-w-0 flex-1 rounded-lg border px-3 py-2.5"
          />
          <button
            type="submit"
            disabled={!playerName.trim()}
            className="horse-button horse-button-primary"
          >
            {t("Добавить игрока")}
          </button>
        </form>
      )}

      {isRunning && availability.canRegisterLate && (
        <form
          className="mb-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={registerLate}
        >
          <label className="sr-only" htmlFor="horse-late-player-name">
            {t("Имя нового игрока")}
          </label>
          <input
            id="horse-late-player-name"
            value={latePlayerName}
            onChange={(event) => setLatePlayerName(event.target.value)}
            placeholder={t("Имя для поздней регистрации")}
            maxLength={60}
            className="horse-field min-w-0 flex-1 rounded-lg border px-3 py-2.5"
          />
          <button
            type="submit"
            disabled={!latePlayerName.trim()}
            className="horse-button horse-button-primary"
          >
            {t("Поздняя регистрация")}
          </button>
        </form>
      )}
      {isRunning && !availability.canRegisterLate && (
        <p className="horse-field-help mb-4">
          {t("Поздняя регистрация закрыта.")}
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-3 text-xs text-[var(--horse-muted)]">
        <span>
          {t("Всего зарегистрировано:")} {session.participants.length}
        </span>
        <span>
          {t("В игре:")} {activePlayers.length}
        </span>
        <span>
          {t("Выбыло:")}{" "}
          {
            session.participants.filter(
              (participant) => participant.status === "eliminated",
            ).length
          }
        </span>
      </div>

      <div className="divide-y divide-[var(--horse-border)]">
        {sortedParticipants.map((participant) => {
          const canRebuy =
            isRunning &&
            participant.status === "active" &&
            canParticipantRebuy(
              session.settings,
              participant,
              session.timer.currentRowIndex,
            );
          const canAddon =
            isRunning &&
            participant.status === "active" &&
            canParticipantPurchaseAddon(
              session.settings,
              participant,
              session.timer.currentRowIndex,
            );
          return (
            <article
              key={participant.id}
              data-testid="horse-tournament-player"
              className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="truncate text-sm">
                    {participant.name}
                  </strong>
                  <span className="rounded-md border border-[var(--horse-border)] px-2 py-0.5 text-[10px] font-semibold">
                    {session.status === "completed" &&
                    participant.finishPlace === 1
                      ? t("Победитель · 1 место")
                      : participant.status === "active"
                        ? t("В игре")
                        : t(`Выбыл · ${participant.finishPlace ?? "—"} место`)}
                  </span>
                </div>
                <p className="horse-field-help mt-1">
                  {t("Бай-ины:")}{" "}
                  {
                    participant.entries.filter(
                      (entry) => entry.kind === "buy-in",
                    ).length
                  }{" "}
                  · {t("Ребаи:")}{" "}
                  {
                    participant.entries.filter(
                      (entry) => entry.kind === "rebuy",
                    ).length
                  }{" "}
                  · {t("Аддоны:")}{" "}
                  {
                    participant.entries.filter(
                      (entry) => entry.kind === "addon",
                    ).length
                  }{" "}
                  · {t("Взносы:")}{" "}
                  {formatNumber(
                    participant.entries.reduce(
                      (total, entry) => total + entry.amount,
                      0,
                    ),
                    language,
                  )}
                </p>
                {isRunning && participant.status === "active" && (
                  <div className="mt-2 flex max-w-sm items-center gap-2">
                    <span className="shrink-0 text-xs font-semibold">
                      {t("Стек")}
                    </span>
                    <NumberStepper
                      id={`horse-stack-${participant.id}`}
                      label={`${t("Стек игрока")} ${participant.name}`}
                      value={
                        stackDrafts[participant.id] ??
                        String(participant.currentStack ?? 0)
                      }
                      min={0}
                      max={1_000_000_000}
                      disabled={
                        dirtyStackIds.size > 0 &&
                        !dirtyStackIds.has(participant.id)
                      }
                      onChange={(value) => {
                        setStackDrafts((previous) => ({
                          ...previous,
                          [participant.id]: value,
                        }));
                        setDirtyStackIds(new Set([participant.id]));
                      }}
                    />
                    <button
                      type="button"
                      className="horse-button horse-button-secondary"
                      disabled={!dirtyStackIds.has(participant.id)}
                      onClick={() => saveStack(participant)}
                    >
                      {t("Сохранить")}
                    </button>
                  </div>
                )}
                {!isDraft && typeof participant.currentStack === "number" && (
                  <p className="horse-field-help mt-1">
                    {t("Текущий стек:")}{" "}
                    {formatNumber(participant.currentStack, language)}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {isDraft ? (
                  <button
                    type="button"
                    className="horse-button horse-button-secondary"
                    onClick={() =>
                      removeDraftParticipant(session.id, participant.id)
                    }
                  >
                    {t("Удалить")}
                  </button>
                ) : isRunning && participant.status === "active" ? (
                  <>
                    {canRebuy && (
                      <button
                        type="button"
                        className="horse-button horse-button-secondary"
                        disabled={dirtyStackIds.size > 0}
                        onClick={() => {
                          const entryId = purchaseRebuy(
                            session.id,
                            participant.id,
                          );
                          setMessage(
                            entryId
                              ? t(`Ребай игрока «${participant.name}» записан.`)
                              : t("Не удалось записать ребай."),
                          );
                        }}
                      >
                        {t("Ребай")}
                      </button>
                    )}
                    {canAddon && (
                      <button
                        type="button"
                        className="horse-button horse-button-secondary"
                        disabled={dirtyStackIds.size > 0}
                        onClick={() => {
                          const entryId = purchaseAddon(
                            session.id,
                            participant.id,
                          );
                          setMessage(
                            entryId
                              ? t(`Аддон игрока «${participant.name}» записан.`)
                              : t("Не удалось записать аддон."),
                          );
                        }}
                      >
                        {t("Аддон")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="horse-button horse-button-secondary"
                      disabled={
                        activePlayers.length <= 1 || dirtyStackIds.size > 0
                      }
                      onClick={() => setEliminationTarget(participant)}
                    >
                      {t("Выбыл")}
                    </button>
                  </>
                ) : isRunning && participant.status === "eliminated" ? (
                  <button
                    type="button"
                    className="horse-button horse-button-secondary"
                    disabled={dirtyStackIds.size > 0}
                    onClick={() =>
                      reinstateParticipant(session.id, participant.id)
                    }
                  >
                    {t("Вернуть в игру")}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>

      {session.participants.length === 0 && (
        <p className="horse-footnote py-4">
          {t("Добавьте не менее двух игроков, чтобы запустить турнир.")}
        </p>
      )}
      {isDraft && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--horse-border)] pt-4">
          <p className="horse-field-help">
            {t("Для запуска требуется минимум два игрока.")}
          </p>
          <button
            type="button"
            className="horse-button horse-button-primary"
            disabled={session.participants.length < 2}
            onClick={startTournamentSession}
          >
            {t("Начать турнир")}
          </button>
        </div>
      )}
      {session.status === "completed" && (
        <div className="mt-4 border-t border-[var(--horse-border)] pt-4">
          <button
            type="button"
            className="horse-button horse-button-primary"
            onClick={() => {
              const id = createDraft({
                name: "H.O.R.S.E.",
                gameType: "horse",
                settings: createHorseTournamentSettings(
                  config,
                  session.settings,
                ),
              });
              useHorseStore.getState().resetTournament();
              onSessionIdChange(id);
              setMessage("Создан новый черновик турнира H.O.R.S.E.");
            }}
          >
            {t("Новый турнир H.O.R.S.E.")}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="horse-field-help mt-3">
          {t(message)}
        </p>
      )}
      <TournamentHistoryPanel
        session={session}
        onUndo={(eventId) => undoTournamentEvent(session.id, eventId)}
      />

      {eliminationTarget && (
        <AppDialog
          dialogRole="alertdialog"
          title={t("Отметить выбытие игрока?")}
          description={`Игрок «${eliminationTarget.name}» будет исключён из активного списка, а его стек распределится между оставшимися участниками. Операцию можно отменить через историю.`}
          confirmLabel={t("Подтвердить выбытие")}
          cancelLabel={t("Отмена")}
          onCancel={() => setEliminationTarget(null)}
          onConfirm={() => {
            const success = eliminateParticipant(
              session.id,
              eliminationTarget.id,
            );
            setMessage(
              success
                ? t(`Выбытие игрока «${eliminationTarget.name}» записано.`)
                : t(
                    "Не удалось записать выбытие. Проверьте стеки активных участников.",
                  ),
            );
            setEliminationTarget(null);
          }}
        />
      )}
    </section>
  );
}
