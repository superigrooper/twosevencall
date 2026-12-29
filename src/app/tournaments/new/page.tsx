"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppDialog from "@/components/AppDialog";
import BackToListLink from "@/components/BackToListLink";
import Footer from "@/components/Footer";
import NumberStepper from "@/components/NumberStepper";
import TournamentStructureEditor from "@/components/TournamentStructureEditor";
import { defaultPresets } from "@/db/presets";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  createSavedPlayerEntries,
  createSavedPlayerId,
  parseSavedPlayerListsWithStatus,
  SAVED_PLAYER_LISTS_STORAGE_KEY,
  type SavedPlayerList,
} from "@/lib/savedPlayerLists";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { canRestoreDraftParticipantRemoval } from "@/lib/tournamentEventPresentation";
import {
  ensureBreakAfterLevel,
  validateTournamentForStart,
} from "@/lib/tournamentModel";
import {
  calculatePayoutAmounts,
  getPayoutRows,
  normalizePayoutRows,
  payoutProfiles,
  rebalancePayoutRows,
} from "@/lib/tournamentPayouts";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { TournamentConfig, TournamentRow } from "@/types/poker";
import { DEFAULT_BLIND_GENERATION_RULE } from "@/types/poker";
import type { PayoutProfileId, TournamentSettings } from "@/types/tournament";
import {
  notifyStorageAccessFailure,
  preserveCorruptStorageValue,
} from "@/utils/createSafeJSONStorage";

import generateBlindsGrid from "@/utils/generateBlindsGrid";
import getThemeClass from "@/utils/getThemeClass";
import {
  cloneStructureSpec,
  createStructureSpecFromLegacy,
  generateRowsFromStructureSpec,
  updateStructureSpecFromConfig,
} from "@/utils/structureSpec";

const steps = [
  { title: "Игроки", subtitle: "Основная информация и регистрация" },
  { title: "Блайнды", subtitle: "Выбор и настройка структуры" },
  { title: "Ребаи и аддоны", subtitle: "Правила дополнительных покупок" },
  { title: "Выплаты", subtitle: "Призовой фонд и призовые места" },
  { title: "Проверка", subtitle: "Сводка и запуск турнира" },
] as const;

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatMoney(value: number, language: "ru" | "en"): string {
  return formatNumber(value, language);
}

function formatTournamentPlayerCount(
  count: number,
  language: "ru" | "en",
): string {
  const formattedCount = new Intl.NumberFormat(
    language === "en" ? "en-US" : "ru-RU",
  ).format(count);
  if (language === "en")
    return `${formattedCount} ${count === 1 ? "player" : "players"}`;
  const mod10 = count % 10;
  const mod100 = count % 100;
  const noun =
    mod10 === 1 && mod100 !== 11
      ? "игрок"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "игрока"
        : "игроков";
  return `${formattedCount} ${noun}`;
}

function cloneSettings(settings: TournamentSettings): TournamentSettings {
  return {
    ...settings,
    buyIn: { ...settings.buyIn },
    rebuy: { ...settings.rebuy },
    addon: { ...settings.addon },
    lateRegistration: { ...settings.lateRegistration },
    blindStructure: {
      config: { ...settings.blindStructure.config },
      customBlindValues: settings.blindStructure.customBlindValues,
      generationRule: { ...settings.blindStructure.generationRule },
      spec: cloneStructureSpec(settings.blindStructure.spec),
      rows: settings.blindStructure.rows.map((row) => ({ ...row })),
    },
    payouts: {
      ...settings.payouts,
      rows: settings.payouts.rows.map((row) => ({ ...row })),
    },
  };
}

function getGameLevels(rows: TournamentRow[]): number[] {
  return rows.flatMap((row) =>
    !row.isBreak && typeof row.levelNum === "number" ? [row.levelNum] : [],
  );
}

function updateBlindConfig(
  settings: TournamentSettings,
  config: TournamentConfig,
): TournamentSettings {
  const spec = updateStructureSpecFromConfig(
    settings.blindStructure.spec,
    settings.blindStructure.config,
    config,
  );
  return {
    ...settings,
    blindStructure: {
      ...settings.blindStructure,
      config: { ...config },
      spec,
      rows: generateRowsFromStructureSpec(spec),
    },
  };
}

export default function NewTournamentPage() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const theme = usePokerStore((state) => state.theme);
  const legacyCustomPresets = usePokerStore((state) => state.customPresets);
  const hasHydrated = useTournamentStore((state) => state._hasHydrated);
  const createDraft = useTournamentStore((state) => state.createDraft);
  const updateDraft = useTournamentStore((state) => state.updateDraft);
  const addDraftParticipant = useTournamentStore(
    (state) => state.addDraftParticipant,
  );
  const updateDraftParticipant = useTournamentStore(
    (state) => state.updateDraftParticipant,
  );
  const removeDraftParticipant = useTournamentStore(
    (state) => state.removeDraftParticipant,
  );
  const restoreDraftParticipantRemoval = useTournamentStore(
    (state) => state.restoreDraftParticipantRemoval,
  );
  const saveTemplate = useTournamentStore((state) => state.saveTemplate);
  const startTournament = useTournamentStore((state) => state.startTournament);
  const draftInitializedRef = useRef(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [selectedBlindPresetId, setSelectedBlindPresetId] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");
  const [draftParticipantNameEdits, setDraftParticipantNameEdits] = useState<
    Record<string, string>
  >({});
  const [draftTournamentNameEdit, setDraftTournamentNameEdit] = useState<
    string | null
  >(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const [isStructureEditorOpen, setIsStructureEditorOpen] = useState(false);
  const [savedPlayerLists, setSavedPlayerLists] = useState<SavedPlayerList[]>(
    [],
  );
  const [hasLoadedSavedPlayerLists, setHasLoadedSavedPlayerLists] =
    useState(false);
  const [canPersistSavedPlayerLists, setCanPersistSavedPlayerLists] =
    useState(false);
  const savedPlayerListsLoadedRef = useRef(false);
  const [isSavingPlayerList, setIsSavingPlayerList] = useState(false);
  const [newPlayerListName, setNewPlayerListName] = useState("");
  const [activeSavedListId, setActiveSavedListId] = useState<string | null>(
    null,
  );
  const [editingSavedPlayerList, setEditingSavedPlayerList] =
    useState<SavedPlayerList | null>(null);
  const [savedPlayerListToDelete, setSavedPlayerListToDelete] =
    useState<SavedPlayerList | null>(null);
  const [savedPlayerListToUpdate, setSavedPlayerListToUpdate] =
    useState<SavedPlayerList | null>(null);
  const [savedPlayerListToReplaceByName, setSavedPlayerListToReplaceByName] =
    useState<SavedPlayerList | null>(null);
  const [savedPlayerListToLoad, setSavedPlayerListToLoad] =
    useState<SavedPlayerList | null>(null);
  const [draftParticipantToRemove, setDraftParticipantToRemove] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [playerListFeedback, setPlayerListFeedback] = useState("");
  const session = useTournamentStore((state) =>
    draftId ? state.sessions.find((item) => item.id === draftId) : undefined,
  );
  const settings = session?.settings;
  const players = session?.participants ?? [];
  const restorableDraftRemoval = useMemo(() => {
    if (!session) return null;
    for (const event of [...session.events].reverse()) {
      if (
        event.type === "participant-removed" &&
        canRestoreDraftParticipantRemoval(session, event)
      ) {
        return event;
      }
    }
    return null;
  }, [session]);

  useEffect(() => {
    if (!hasHydrated || draftInitializedRef.current) return;
    draftInitializedRef.current = true;

    const requestedDraftId = new URLSearchParams(window.location.search).get(
      "draft",
    );
    const requestedDraft = requestedDraftId
      ? useTournamentStore
          .getState()
          .sessions.find(
            (item) => item.id === requestedDraftId && item.status === "draft",
          )
      : undefined;

    if (requestedDraft) {
      setDraftId(requestedDraft.id);
      return;
    }

    const initialSettings = createDefaultTournamentSettings();
    const id = createDraft(
      { name: t("Новый турнир"), settings: initialSettings },
      Date.now(),
    );
    setDraftId(id);
  }, [createDraft, hasHydrated, t]);

  useEffect(() => {
    if (savedPlayerListsLoadedRef.current) return;
    savedPlayerListsLoadedRef.current = true;

    let saved: string | null;

    try {
      saved = window.localStorage.getItem(SAVED_PLAYER_LISTS_STORAGE_KEY);
    } catch {
      notifyStorageAccessFailure(SAVED_PLAYER_LISTS_STORAGE_KEY, "read-failed");
      setCanPersistSavedPlayerLists(false);
      setPlayerListFeedback(
        "Браузер не разрешил прочитать сохранённые списки. Сохранение и изменение списков отключено, чтобы не затереть существующие данные.",
      );
      setHasLoadedSavedPlayerLists(true);
      return;
    }

    if (saved === null) {
      setSavedPlayerLists([]);
      setCanPersistSavedPlayerLists(true);
      setHasLoadedSavedPlayerLists(true);
      return;
    }

    let parsedLists: SavedPlayerList[] = [];
    let hasInvalidEntries = false;

    try {
      const parsed = parseSavedPlayerListsWithStatus(saved);
      parsedLists = parsed.lists;
      hasInvalidEntries = parsed.hasInvalidEntries;
    } catch {
      hasInvalidEntries = true;
    }

    setSavedPlayerLists(parsedLists);

    if (hasInvalidEntries) {
      const recovery = preserveCorruptStorageValue(
        SAVED_PLAYER_LISTS_STORAGE_KEY,
        saved,
      );
      setCanPersistSavedPlayerLists(recovery.sourceRemoved);
      if (!recovery.sourceRemoved) {
        setPlayerListFeedback(
          "Исходные данные сохранены без изменений, но их нельзя безопасно перезаписать. Сохранение и изменение списков временно отключено.",
        );
      }
    } else {
      setCanPersistSavedPlayerLists(true);
    }

    setHasLoadedSavedPlayerLists(true);
  }, []);

  useEffect(() => {
    if (!hasLoadedSavedPlayerLists || !canPersistSavedPlayerLists) return;
    const serialized = JSON.stringify(savedPlayerLists);
    try {
      window.localStorage.setItem(SAVED_PLAYER_LISTS_STORAGE_KEY, serialized);
    } catch {
      notifyStorageAccessFailure(
        SAVED_PLAYER_LISTS_STORAGE_KEY,
        "write-failed",
        serialized,
      );
      setPlayerListFeedback(
        "Не удалось сохранить список игроков. Последние изменения остались только в этой вкладке.",
      );
    }
  }, [canPersistSavedPlayerLists, hasLoadedSavedPlayerLists, savedPlayerLists]);

  useEffect(() => {
    if (!feedback) return;
    const timeoutId = window.setTimeout(() => setFeedback(""), 3500);
    return () => window.clearTimeout(timeoutId);
  }, [feedback]);

  const updateSettings = useCallback(
    (updater: (current: TournamentSettings) => TournamentSettings) => {
      if (!draftId) return;
      const current = useTournamentStore
        .getState()
        .sessions.find((item) => item.id === draftId);
      if (!current || current.status !== "draft") return;
      const nextSettings = updater(cloneSettings(current.settings));
      const addonLevel = nextSettings.addon.enabled
        ? nextSettings.addon.availableDuringBreakAfterLevel
        : null;
      const rows =
        addonLevel === null
          ? nextSettings.blindStructure.rows
          : ensureBreakAfterLevel(
              nextSettings.blindStructure.rows,
              addonLevel,
              nextSettings.blindStructure.config.breakDuration,
            );
      const spec =
        rows === nextSettings.blindStructure.rows
          ? nextSettings.blindStructure.spec
          : createStructureSpecFromLegacy({
              config: nextSettings.blindStructure.config,
              customBlindValues: nextSettings.blindStructure.customBlindValues,
              generationRule: nextSettings.blindStructure.generationRule,
              rows,
              existingSpec: nextSettings.blindStructure.spec,
            });
      updateDraft(draftId, {
        settings: {
          ...nextSettings,
          blindStructure: { ...nextSettings.blindStructure, rows, spec },
        },
      });
    },
    [draftId, updateDraft],
  );

  useEffect(() => {
    if (!draftId || !settings?.payouts.auto) return;
    const nextRows = getPayoutRows(
      players.length,
      settings.payouts.profile as Exclude<PayoutProfileId, "custom">,
    );
    const currentRows = settings.payouts.rows;
    if (JSON.stringify(nextRows) === JSON.stringify(currentRows)) return;
    updateSettings((current) => ({
      ...current,
      payouts: { ...current.payouts, rows: nextRows },
    }));
  }, [
    draftId,
    players.length,
    settings?.payouts.auto,
    settings?.payouts.profile,
    settings?.payouts.rows,
    updateSettings,
  ]);

  const prizePool = useMemo(
    () =>
      players.reduce(
        (total, player) =>
          total +
          player.entries.reduce(
            (sum, entry) => sum + Math.max(0, entry.amount),
            0,
          ),
        0,
      ),
    [players],
  );
  const payoutAmounts = useMemo(
    () =>
      settings ? calculatePayoutAmounts(prizePool, settings.payouts.rows) : [],
    [prizePool, settings],
  );
  const gameLevels = useMemo(
    () => getGameLevels(settings?.blindStructure.rows ?? []),
    [settings?.blindStructure.rows],
  );
  const validationErrors = useMemo(
    () =>
      settings
        ? validateTournamentForStart(session?.name ?? "", settings, players)
        : [],
    [players, session?.name, settings],
  );

  const updateName = (name: string) => {
    if (draftId) updateDraft(draftId, { name });
  };

  const addPlayer = () => {
    const name = newPlayerName.trim();
    if (!name || !draftId) return;
    addDraftParticipant(draftId, name);
    setNewPlayerName("");
  };

  const saveCurrentPlayerList = () => {
    if (!canPersistSavedPlayerLists) return;
    const name = newPlayerListName.trim();
    const entries = createSavedPlayerEntries(
      players.map((player) => player.name),
    );
    if (!name || entries.length === 0) return;

    const existing = savedPlayerLists.find(
      (list) =>
        list.name.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru"),
    );
    if (existing) {
      setSavedPlayerListToReplaceByName({
        ...existing,
        name,
        players: entries,
        updatedAt: Date.now(),
      });
      return;
    } else {
      const id = createSavedPlayerId("player-list");
      setSavedPlayerLists((current) => [
        ...current,
        { id, name, players: entries, updatedAt: Date.now() },
      ]);
      setActiveSavedListId(id);
      setPlayerListFeedback(`Список «${name}» сохранён.`);
    }

    setIsSavingPlayerList(false);
    setNewPlayerListName("");
  };

  const updateActivePlayerList = () => {
    if (!canPersistSavedPlayerLists) return;
    if (!activeSavedListId) return;
    const entries = createSavedPlayerEntries(
      players.map((player) => player.name),
    );
    if (entries.length === 0) return;

    setSavedPlayerLists((current) =>
      current.map((list) =>
        list.id === activeSavedListId
          ? { ...list, players: entries, updatedAt: Date.now() }
          : list,
      ),
    );
    const activeList = savedPlayerLists.find(
      (list) => list.id === activeSavedListId,
    );
    setPlayerListFeedback(
      activeList
        ? `Список «${activeList.name}» обновлён текущим составом.`
        : "Список игроков обновлён.",
    );
  };

  const loadSavedPlayerList = (list: SavedPlayerList) => {
    if (!draftId) return;
    players.forEach((player) => {
      removeDraftParticipant(draftId, player.id);
    });
    list.players.forEach((player) => {
      addDraftParticipant(draftId, player.name);
    });
    setActiveSavedListId(list.id);
    setEditingSavedPlayerList(null);
    setPlayerListFeedback(
      `Загружен список «${list.name}». Текущий состав заменён.`,
    );
  };

  const requestSavedPlayerListLoad = (list: SavedPlayerList) => {
    const currentNames = players.map((player) => player.name.trim());
    const savedNames = list.players.map((player) => player.name.trim());
    const hasDifferentRoster =
      currentNames.length !== savedNames.length ||
      currentNames.some((name, index) => name !== savedNames[index]);

    if (players.length > 0 && hasDifferentRoster) {
      setSavedPlayerListToLoad(list);
      return;
    }

    loadSavedPlayerList(list);
  };

  const confirmDraftParticipantRemoval = () => {
    if (!draftId || !draftParticipantToRemove) return;
    removeDraftParticipant(draftId, draftParticipantToRemove.id);
    setDraftParticipantToRemove(null);
  };

  const startEditingSavedPlayerList = (list: SavedPlayerList) => {
    if (!canPersistSavedPlayerLists) return;
    setEditingSavedPlayerList({
      ...list,
      players: list.players.map((player) => ({ ...player })),
    });
  };

  const addPlayerToEditedList = () => {
    setEditingSavedPlayerList((current) =>
      current
        ? {
            ...current,
            players: [
              ...current.players,
              { id: createSavedPlayerId(), name: "" },
            ],
          }
        : current,
    );
  };

  const saveEditedPlayerList = () => {
    if (!canPersistSavedPlayerLists) return;
    if (!editingSavedPlayerList) return;
    const name = editingSavedPlayerList.name.trim();
    const entries = editingSavedPlayerList.players
      .map((player) => ({ ...player, name: player.name.trim() }))
      .filter((player) => player.name);
    if (!name || entries.length === 0) return;

    setSavedPlayerLists((current) =>
      current.map((list) =>
        list.id === editingSavedPlayerList.id
          ? { ...list, name, players: entries, updatedAt: Date.now() }
          : list,
      ),
    );
    setPlayerListFeedback(`Сохранённый список «${name}» изменён.`);
    setEditingSavedPlayerList(null);
  };

  const deleteSavedPlayerList = (list: SavedPlayerList) => {
    if (!canPersistSavedPlayerLists) return;
    setSavedPlayerLists((current) =>
      current.filter((item) => item.id !== list.id),
    );
    if (activeSavedListId === list.id) setActiveSavedListId(null);
    if (editingSavedPlayerList?.id === list.id) {
      setEditingSavedPlayerList(null);
    }
    setPlayerListFeedback(`Список «${list.name}» удалён.`);
    setSavedPlayerListToDelete(null);
  };

  const chooseStandardStructure = (presetId: string) => {
    const preset = defaultPresets.find((item) => item.id === presetId);
    if (!preset) return;
    const generationRule = { ...DEFAULT_BLIND_GENERATION_RULE };
    const rows = generateBlindsGrid(
      preset.config,
      false,
      generationRule,
    ).tempGrid;
    const spec = createStructureSpecFromLegacy({
      config: preset.config,
      customBlindValues: false,
      generationRule,
      rows,
    });
    updateSettings((current) => ({
      ...current,
      blindStructure: {
        config: { ...preset.config },
        customBlindValues: false,
        generationRule,
        spec,
        rows,
      },
    }));
  };

  const chooseCustomStructure = (presetId: string) => {
    const preset = legacyCustomPresets.find((item) => item.id === presetId);
    if (!preset) return;
    const rows = preset.grid.map((row) => ({ ...row }));
    const spec =
      preset.structureSpec ??
      createStructureSpecFromLegacy({
        config: preset.config,
        customBlindValues: preset.customBlindValues,
        generationRule: preset.generationRule,
        rows,
      });
    updateSettings((current) => ({
      ...current,
      blindStructure: {
        config: { ...preset.config },
        customBlindValues: preset.customBlindValues,
        generationRule: { ...preset.generationRule },
        spec: cloneStructureSpec(spec),
        rows,
      },
    }));
  };

  const changeBlindConfig = <K extends keyof TournamentConfig>(
    key: K,
    value: TournamentConfig[K],
  ) => {
    updateSettings((current) => {
      const config = { ...current.blindStructure.config, [key]: value };
      return updateBlindConfig(current, config);
    });
  };

  const changeProfile = (profile: Exclude<PayoutProfileId, "custom">) => {
    updateSettings((current) => ({
      ...current,
      payouts: {
        profile,
        auto: true,
        rows: getPayoutRows(players.length, profile),
      },
    }));
  };

  const changePercentage = (index: number, percentage: number) => {
    updateSettings((current) => ({
      ...current,
      payouts: {
        profile: "custom",
        auto: false,
        rows: rebalancePayoutRows(current.payouts.rows, index, percentage),
      },
    }));
  };

  const addPayoutPlace = () => {
    if (
      !settings ||
      settings.payouts.rows.length >= Math.min(10, players.length)
    )
      return;
    const nextRows = [
      ...settings.payouts.rows,
      { place: settings.payouts.rows.length + 1, percentage: 0 },
    ];
    updateSettings((current) => ({
      ...current,
      payouts: {
        profile: "custom",
        auto: false,
        rows: normalizePayoutRows(nextRows),
      },
    }));
  };

  const removePayoutPlace = (index: number) => {
    if (!settings || settings.payouts.rows.length <= 1) return;
    const nextRows = settings.payouts.rows.filter(
      (_, rowIndex) => rowIndex !== index,
    );
    updateSettings((current) => ({
      ...current,
      payouts: {
        profile: "custom",
        auto: false,
        rows: normalizePayoutRows(nextRows),
      },
    }));
  };

  const goNext = () => {
    setErrors([]);
    if (activeStep === 0 && !session?.name.trim()) {
      setErrors(["Укажите название турнира."]);
      return;
    }
    if (activeStep === 1 && gameLevels.length === 0) {
      setErrors(["В структуре должен быть хотя бы один игровой уровень."]);
      return;
    }
    setActiveStep((current) => Math.min(steps.length - 1, current + 1));
  };

  const handleStart = () => {
    if (!draftId) return;
    const result = startTournament(draftId);
    if (result.length > 0) {
      setErrors(result);
      setActiveStep(4);
      return;
    }
    router.push(`/tournaments/session?id=${encodeURIComponent(draftId)}`);
  };

  const currentStepTitle = steps[activeStep]?.title ?? "Настройка";

  if (!hasHydrated || !session || !settings) {
    return (
      <main className={`min-h-[70vh] p-5 md:p-8 ${getThemeClass(theme)}`}>
        <p className="mx-auto max-w-5xl text-sm text-[var(--ru-color-text-muted)]">
          {t("Подготавливаем турнир…")}
        </p>
      </main>
    );
  }

  const fieldClass =
    "w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-accent)] focus:ring-2 focus:ring-[var(--ru-color-accent)]/15";
  const labelClass =
    "mb-1.5 block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]";
  const panelClass =
    "rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 md:p-5";
  const remainingPercent = settings.payouts.rows.reduce(
    (total, row) => total + row.percentage,
    0,
  );

  return (
    <div
      className={`min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7 ${getThemeClass(theme)}`}
    >
      <main
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col gap-5"
      >
        <header
          data-testid="tournament-setup-header"
          className="flex flex-col gap-4 border-b border-[var(--ru-color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
              {t("Турнирный менеджер")}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
              {t("Создание турнира")}
            </h1>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <span className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-xs font-medium text-[var(--ru-color-text-muted)]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[var(--ru-color-success)]"
              />
              {t("Черновик сохраняется автоматически")}
            </span>
            <BackToListLink
              href="/tournaments"
              label={t("К списку турниров")}
            />
          </div>
        </header>

        <nav
          aria-label={t("Этапы создания турнира")}
          data-testid="tournament-setup-progress"
          className="grid grid-cols-5 gap-1.5 sm:gap-2"
        >
          {steps.map((step, index) => (
            <button
              type="button"
              key={step.title}
              onClick={() => {
                setErrors([]);
                setActiveStep(index);
              }}
              title={t(`Перейти к этапу «${step.title}»`)}
              aria-current={index === activeStep ? "step" : undefined}
              className={`flex min-h-11 min-w-0 cursor-pointer flex-col items-center justify-center rounded-lg border px-1.5 py-2 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:items-start sm:px-3 sm:text-left ${index === activeStep ? "border-[var(--ru-color-accent)] bg-[var(--ru-color-accent)]/10 text-[var(--ru-color-accent)]" : index < activeStep ? "border-[var(--ru-color-success)]/40 bg-[var(--ru-color-success)]/10 text-[var(--ru-color-success)]" : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] text-[var(--ru-color-text-subtle)] hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]"}`}
            >
              <span className="block text-xs font-black sm:text-xs">
                {index + 1}
              </span>
              <span className="sr-only sm:not-sr-only sm:mt-0.5 sm:block sm:truncate sm:text-[9px] sm:font-bold sm:text-xs">
                {t(step.title)}
              </span>
            </button>
          ))}
        </nav>

        <div className="flex flex-col justify-between gap-3 border-b border-[var(--ru-color-border)] pb-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-accent)]">
              {t("Этап")} {activeStep + 1} {t("из")} {steps.length}
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-[var(--ru-color-text)]">
              {t(currentStepTitle)}
            </h2>
            <p className="mt-1 text-sm text-[var(--ru-color-text-muted)]">
              {t(steps[activeStep]?.subtitle ?? "")}
            </p>
          </div>
          <span className="inline-flex min-h-9 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-xs font-medium text-[var(--ru-color-text-muted)] sm:shrink-0">
            {formatTournamentPlayerCount(players.length, language)}
          </span>
        </div>

        {activeStep === 0 && (
          <section className={panelClass}>
            <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
              <label className="block min-w-0">
                <span className={labelClass}>{t("Название турнира")}</span>
                <input
                  className={fieldClass}
                  value={draftTournamentNameEdit ?? session.name}
                  maxLength={80}
                  onChange={(event) =>
                    setDraftTournamentNameEdit(event.target.value)
                  }
                  onBlur={(event) => {
                    updateName(event.currentTarget.value.trim());
                    setDraftTournamentNameEdit(null);
                  }}
                  placeholder={t("Например, Friday Poker")}
                />
              </label>
              <div className="min-w-0">
                <span className={labelClass}>{t("Бай-ин")}</span>
                <NumberStepper
                  id="tournament-buy-in"
                  label={t("Бай-ин")}
                  value={settings.buyIn.price}
                  min={0}
                  step={100}
                  onChange={(value) =>
                    updateSettings((current) => ({
                      ...current,
                      buyIn: {
                        ...current.buyIn,
                        price: Math.max(0, Number(value) || 0),
                      },
                    }))
                  }
                />
              </div>
              <div className="min-w-0">
                <span className={labelClass}>{t("Стартовый стек")}</span>
                <NumberStepper
                  id="tournament-starting-stack"
                  label={t("Стартовый стек")}
                  value={settings.buyIn.startingStack}
                  min={1}
                  step={1000}
                  onChange={(value) =>
                    updateSettings((current) => ({
                      ...current,
                      buyIn: {
                        ...current.buyIn,
                        startingStack: Math.max(
                          1,
                          Math.floor(Number(value) || 1),
                        ),
                      },
                    }))
                  }
                />
              </div>
            </div>
            <div className="mt-6 min-w-0 border-t border-[var(--ru-color-border)] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[var(--ru-color-text)]">
                    {t("Участники турнира")}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                    {t(
                      "Каждый добавленный игрок получает один стартовый бай-ин.",
                    )}
                  </p>
                </div>
                <span className="rounded-lg bg-[var(--ru-color-surface-muted)] px-2.5 py-1.5 text-xs font-bold text-[var(--ru-color-text-muted)]">
                  {formatTournamentPlayerCount(players.length, language)}
                </span>
              </div>
              <form
                className="mt-4 flex w-full min-w-0 flex-col gap-2 sm:flex-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  addPlayer();
                }}
              >
                <input
                  className={`${fieldClass} min-w-0 flex-1`}
                  value={newPlayerName}
                  onChange={(event) => setNewPlayerName(event.target.value)}
                  placeholder={t("Имя игрока")}
                  aria-label={t("Имя нового игрока")}
                />
                <button
                  type="submit"
                  disabled={!newPlayerName.trim()}
                  className="min-h-11 w-full shrink-0 rounded-xl bg-[var(--ru-color-accent)] px-4 py-2.5 text-sm font-bold text-[var(--ru-color-on-accent)] hover:bg-[var(--ru-color-accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100 sm:w-auto"
                >
                  {t("+ Добавить игрока")}
                </button>
              </form>
              {players.length > 0 ? (
                <div className="mt-4 divide-y divide-[var(--ru-color-border)]">
                  {players.map((player, index) => (
                    <div
                      key={player.id}
                      className="flex items-center gap-2 py-2.5"
                    >
                      <span className="w-7 shrink-0 text-xs font-bold text-[var(--ru-color-text-subtle)]">
                        {index + 1}.
                      </span>
                      <input
                        className={`${fieldClass} flex-1`}
                        value={
                          draftParticipantNameEdits[player.id] ?? player.name
                        }
                        aria-label={t(`Имя игрока ${index + 1}`)}
                        onChange={(event) =>
                          setDraftParticipantNameEdits((current) => ({
                            ...current,
                            [player.id]: event.target.value,
                          }))
                        }
                        onBlur={(event) => {
                          updateDraftParticipant(
                            session.id,
                            player.id,
                            event.currentTarget.value.trim(),
                          );
                          setDraftParticipantNameEdits((current) => {
                            const next = { ...current };
                            delete next[player.id];
                            return next;
                          });
                        }}
                      />
                      <span className="hidden shrink-0 text-xs text-[var(--ru-color-text-subtle)] sm:inline">
                        {formatMoney(settings.buyIn.price, language)}
                      </span>
                      <button
                        type="button"
                        aria-label={t(`Удалить игрока ${player.name}`)}
                        onClick={() =>
                          setDraftParticipantToRemove({
                            id: player.id,
                            name: player.name,
                          })
                        }
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--ru-color-border)] text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-danger)]/40 hover:text-[var(--ru-color-danger)]"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-4 text-center text-sm text-[var(--ru-color-text-muted)]">
                  {t(
                    "Список пока пуст. Добавьте участников или продолжите настройку и вернитесь к регистрации позже.",
                  )}
                </p>
              )}
            </div>
            {restorableDraftRemoval && (
              <div
                data-testid="draft-removed-participant"
                className="mt-4 flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--ru-color-text)]">
                    {t("Последний удалённый игрок:")}{" "}
                    {restorableDraftRemoval.participantName}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                    {t(
                      "Можно вернуть исходную регистрацию и стартовый бай-ин, пока турнир не запущен.",
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t(
                    `Восстановить игрока ${restorableDraftRemoval.participantName}`,
                  )}
                  onClick={() => {
                    if (!session) return;
                    restoreDraftParticipantRemoval(
                      session.id,
                      restorableDraftRemoval.id,
                    );
                  }}
                  className="min-h-10 w-full shrink-0 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] sm:w-auto"
                >
                  {t("Восстановить игрока")}
                </button>
              </div>
            )}
            <section
              aria-label={t("Сохранённые списки игроков")}
              data-testid="saved-player-lists"
              className="mt-6 border-t border-[var(--ru-color-border)] pt-5"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-bold text-[var(--ru-color-text)]">
                    {t("Сохранённые списки игроков")}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                    {t(
                      "Сохраняются только имена. Список можно загрузить в новый турнир и изменить.",
                    )}
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  <button
                    type="button"
                    disabled={
                      !hasLoadedSavedPlayerLists ||
                      !canPersistSavedPlayerLists ||
                      players.every((player) => !player.name.trim())
                    }
                    onClick={() => {
                      setIsSavingPlayerList((current) => !current);
                      setNewPlayerListName("");
                      setPlayerListFeedback("");
                    }}
                    className="min-h-10 w-full rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed sm:w-auto disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
                  >
                    {t("Сохранить список игроков")}
                  </button>
                  {activeSavedListId && (
                    <button
                      type="button"
                      disabled={
                        !hasLoadedSavedPlayerLists ||
                        !canPersistSavedPlayerLists ||
                        players.every((player) => !player.name.trim())
                      }
                      onClick={() => {
                        const activeList = savedPlayerLists.find(
                          (list) => list.id === activeSavedListId,
                        );
                        if (!activeList) return;
                        const currentNames = players.map((player) =>
                          player.name.trim(),
                        );
                        const savedNames = activeList.players.map((player) =>
                          player.name.trim(),
                        );
                        const hasDifferentRoster =
                          currentNames.length !== savedNames.length ||
                          currentNames.some(
                            (name, index) => name !== savedNames[index],
                          );
                        if (hasDifferentRoster) {
                          setSavedPlayerListToUpdate(activeList);
                        } else {
                          setPlayerListFeedback(
                            `Список «${activeList.name}» уже соответствует текущему составу.`,
                          );
                        }
                      }}
                      className="min-h-10 w-full rounded-lg border border-[var(--ru-color-accent)]/40 bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs font-bold text-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] disabled:cursor-not-allowed sm:w-auto disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
                    >
                      {t("Обновить список")}
                    </button>
                  )}
                </div>
              </div>

              {isSavingPlayerList && (
                <form
                  className="mt-3 flex flex-col gap-2 rounded-xl bg-[var(--ru-color-surface-muted)] p-3 sm:flex-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    saveCurrentPlayerList();
                  }}
                >
                  <input
                    className={fieldClass}
                    value={newPlayerListName}
                    onChange={(event) =>
                      setNewPlayerListName(event.target.value)
                    }
                    aria-label={t("Название списка игроков")}
                    placeholder={t("Например, Пятничная игра")}
                    maxLength={60}
                  />
                  <button
                    type="submit"
                    disabled={
                      !canPersistSavedPlayerLists ||
                      !newPlayerListName.trim() ||
                      players.every((player) => !player.name.trim())
                    }
                    className="min-h-10 rounded-lg bg-[var(--ru-color-accent)] px-4 py-2 text-xs font-bold text-[var(--ru-color-on-accent)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
                  >
                    {t("Сохранить список")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSavingPlayerList(false)}
                    className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-4 py-2 text-xs font-bold text-[var(--ru-color-text-muted)]"
                  >
                    {t("Отмена")}
                  </button>
                </form>
              )}

              {hasLoadedSavedPlayerLists && !canPersistSavedPlayerLists && (
                <output
                  data-testid="saved-player-lists-readonly"
                  className="mt-3 block rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-warning)]"
                >
                  {t(
                    "Сохранённые списки доступны только для чтения. Их исходные данные не будут перезаписаны в этой вкладке.",
                  )}
                </output>
              )}
              {playerListFeedback && (
                <output className="mt-3 text-xs font-semibold text-[var(--ru-color-success)]">
                  {t(playerListFeedback)}
                </output>
              )}

              {savedPlayerLists.length > 0 ? (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {savedPlayerLists.map((list) => (
                    <article
                      key={list.id}
                      data-testid="saved-player-list-card"
                      className="min-w-0 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)]/70 p-3"
                    >
                      <div className="min-w-0">
                        <h4 className="truncate text-sm font-bold text-[var(--ru-color-text)]">
                          {list.name}
                        </h4>
                        <p className="mt-1 break-words text-xs text-[var(--ru-color-text-muted)]">
                          {list.players
                            .map((player) => player.name)
                            .join(" · ")}
                        </p>
                        {activeSavedListId === list.id && (
                          <p className="mt-1 text-[10px] font-bold text-[var(--ru-color-success)]">
                            {t("Текущий список")}
                          </p>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          aria-label={t(`Загрузить «${list.name}»`)}
                          onClick={() => requestSavedPlayerListLoad(list)}
                          className="min-h-9 rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-[11px] font-bold text-[var(--ru-color-on-accent)] hover:bg-[var(--ru-color-accent-hover)]"
                        >
                          {t("Загрузить")}
                        </button>
                        <button
                          type="button"
                          aria-label={t(`Редактировать «${list.name}»`)}
                          disabled={!canPersistSavedPlayerLists}
                          onClick={() => startEditingSavedPlayerList(list)}
                          className="min-h-9 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-[11px] font-bold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {t("Изменить")}
                        </button>
                        <button
                          type="button"
                          aria-label={t(`Удалить «${list.name}»`)}
                          disabled={!canPersistSavedPlayerLists}
                          onClick={() => setSavedPlayerListToDelete(list)}
                          className="min-h-9 rounded-lg border border-[var(--ru-color-danger)]/40 px-3 py-2 text-[11px] font-bold text-[var(--ru-color-danger)] hover:bg-[var(--ru-color-surface-muted)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {t("Удалить")}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-4 text-center text-xs text-[var(--ru-color-text-muted)]">
                  {t("Пока нет сохранённых списков игроков.")}
                </p>
              )}

              {editingSavedPlayerList && (
                <section
                  data-testid="saved-player-list-editor"
                  className="mt-4 rounded-xl border border-[var(--ru-color-accent)]/40 bg-[var(--ru-color-accent)]/5 p-3"
                >
                  <h4 className="text-sm font-bold text-[var(--ru-color-text)]">
                    {t("Редактирование списка")}
                  </h4>
                  <label className="mt-3 block">
                    <span className={labelClass}>{t("Название списка")}</span>
                    <input
                      className={fieldClass}
                      value={editingSavedPlayerList.name}
                      onChange={(event) =>
                        setEditingSavedPlayerList((current) =>
                          current
                            ? { ...current, name: event.target.value }
                            : current,
                        )
                      }
                      aria-label={t(
                        "Название списка игроков для редактирования",
                      )}
                      maxLength={60}
                    />
                  </label>
                  <div className="mt-3 divide-y divide-[var(--ru-color-border)]">
                    {editingSavedPlayerList.players.map((player, index) => (
                      <div
                        key={player.id}
                        className="flex items-center gap-2 py-2"
                      >
                        <input
                          className={fieldClass}
                          value={player.name}
                          onChange={(event) =>
                            setEditingSavedPlayerList((current) =>
                              current
                                ? {
                                    ...current,
                                    players: current.players.map((entry) =>
                                      entry.id === player.id
                                        ? { ...entry, name: event.target.value }
                                        : entry,
                                    ),
                                  }
                                : current,
                            )
                          }
                          aria-label={t(`Имя игрока в списке ${index + 1}`)}
                        />
                        <button
                          type="button"
                          disabled={editingSavedPlayerList.players.length <= 1}
                          aria-label={t(
                            `Удалить игрока ${index + 1} из редактируемого списка`,
                          )}
                          onClick={() =>
                            setEditingSavedPlayerList((current) =>
                              current
                                ? {
                                    ...current,
                                    players: current.players.filter(
                                      (entry) => entry.id !== player.id,
                                    ),
                                  }
                                : current,
                            )
                          }
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--ru-color-border)] text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-danger)]/40 hover:text-[var(--ru-color-danger)] disabled:opacity-30"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between gap-2">
                    <button
                      type="button"
                      onClick={addPlayerToEditedList}
                      className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
                    >
                      {t("+ Добавить игрока в список")}
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSavedPlayerList(null)}
                        className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)]"
                      >
                        {t("Отмена")}
                      </button>
                      <button
                        type="button"
                        disabled={
                          !canPersistSavedPlayerLists ||
                          !editingSavedPlayerList.name.trim() ||
                          editingSavedPlayerList.players.every(
                            (player) => !player.name.trim(),
                          )
                        }
                        onClick={saveEditedPlayerList}
                        className="min-h-10 rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-xs font-bold text-[var(--ru-color-on-accent)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
                      >
                        {t("Сохранить изменения")}
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </section>
          </section>
        )}

        {activeStep === 1 && (
          <section className={panelClass}>
            <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
              <label>
                <span className={labelClass}>{t("Готовая структура")}</span>
                <select
                  className={fieldClass}
                  value={selectedBlindPresetId}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSelectedBlindPresetId(value);
                    if (value.startsWith("custom:")) {
                      chooseCustomStructure(value.slice(7));
                    } else if (value) {
                      chooseStandardStructure(value);
                    }
                  }}
                >
                  <option value="">{t("Выбрать пресет…")}</option>
                  <optgroup label={t("Стандартные")}>
                    {defaultPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {t(preset.name.trim())}
                      </option>
                    ))}
                  </optgroup>
                  {legacyCustomPresets.length > 0 && (
                    <optgroup label={t("Мои структуры")}>
                      {legacyCustomPresets.map((preset) => (
                        <option key={preset.id} value={`custom:${preset.id}`}>
                          {preset.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <div className="flex items-end">
                <p className="rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-2.5 text-xs leading-relaxed text-[var(--ru-color-text-muted)]">
                  {t(
                    "Здесь доступны ранее сохранённые пользовательские структуры; новые можно сохранить в редакторе ниже.",
                  )}
                </p>
              </div>
            </div>
            <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <span className={labelClass}>
                  {t("Начальный большой блайнд")}
                </span>
                <NumberStepper
                  id="tournament-start-bb"
                  label={t("Начальный большой блайнд")}
                  value={settings.blindStructure.config.startBB}
                  min={1}
                  step={1}
                  onChange={(value) =>
                    changeBlindConfig(
                      "startBB",
                      Math.max(1, Math.floor(Number(value) || 1)),
                    )
                  }
                />
              </div>
              <div>
                <span className={labelClass}>
                  {t("Длительность уровня, мин.")}
                </span>
                <NumberStepper
                  id="tournament-level-duration"
                  label={t("Длительность уровня")}
                  value={settings.blindStructure.config.levelDuration}
                  min={1}
                  max={180}
                  onChange={(value) =>
                    changeBlindConfig(
                      "levelDuration",
                      Math.max(
                        1,
                        Math.min(180, Math.floor(Number(value) || 1)),
                      ),
                    )
                  }
                />
              </div>
              <div>
                <span className={labelClass}>
                  {t("Перерыв каждые N уровней")}
                </span>
                <NumberStepper
                  id="tournament-break-every"
                  label={t("Перерыв каждые уровни")}
                  value={settings.blindStructure.config.breakEvery}
                  min={0}
                  max={20}
                  onChange={(value) =>
                    changeBlindConfig(
                      "breakEvery",
                      Math.max(0, Math.min(20, Math.floor(Number(value) || 0))),
                    )
                  }
                />
              </div>
              <div>
                <span className={labelClass}>
                  {t("Длительность перерыва, мин.")}
                </span>
                <NumberStepper
                  id="tournament-break-duration"
                  label={t("Длительность перерыва")}
                  value={settings.blindStructure.config.breakDuration}
                  min={1}
                  max={60}
                  onChange={(value) =>
                    changeBlindConfig(
                      "breakDuration",
                      Math.max(1, Math.min(60, Math.floor(Number(value) || 1))),
                    )
                  }
                />
              </div>
              <div>
                <span className={labelClass}>{t("Начало анте с BB")}</span>
                <NumberStepper
                  id="tournament-ante-start"
                  label={t("Начало анте с BB")}
                  value={settings.blindStructure.config.anteStartBB}
                  min={1}
                  onChange={(value) =>
                    changeBlindConfig(
                      "anteStartBB",
                      Math.max(1, Math.floor(Number(value) || 1)),
                    )
                  }
                />
              </div>
              <div>
                <span className={labelClass}>{t("Тип анте")}</span>
                <select
                  className={fieldClass}
                  value={settings.blindStructure.config.anteMode}
                  onChange={(event) =>
                    changeBlindConfig(
                      "anteMode",
                      event.target.value as TournamentConfig["anteMode"],
                    )
                  }
                >
                  <option value="standard">{t("Стандартное")}</option>
                  <option value="bb">{t("Большой блайнд")}</option>
                </select>
              </div>
            </div>
            <label className="mt-4 flex items-center gap-3 rounded-xl border border-[var(--ru-color-border)] px-3 py-3">
              <input
                type="checkbox"
                checked={settings.blindStructure.config.useAnte}
                onChange={(event) =>
                  changeBlindConfig("useAnte", event.target.checked)
                }
                className="h-4 w-4 accent-[var(--ru-color-accent)]"
              />
              <span className="text-sm font-semibold text-[var(--ru-color-text)]">
                {t("Использовать анте")}
              </span>
            </label>
            <div className="mt-5 min-w-0 max-w-full overflow-hidden rounded-xl border border-[var(--ru-color-border)]">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--ru-color-surface-muted)] px-3 py-3">
                <h3 className="text-sm font-bold text-[var(--ru-color-text)]">
                  {t("Предварительный просмотр структуры")}
                </h3>
                <span className="text-xs text-[var(--ru-color-text-muted)]">
                  {gameLevels.length} {t("игровых уровней")} ·{" "}
                  {settings.blindStructure.rows.length} {t("строк")}
                </span>
              </div>
              <div
                data-testid="tournament-structure-preview-scroll"
                className="max-h-80 min-w-0 max-w-full overflow-y-auto"
              >
                <table
                  data-testid="tournament-structure-preview-table"
                  className="w-full min-w-0 table-fixed text-left text-[11px] sm:text-xs"
                >
                  <colgroup>
                    <col className="w-[33%]" />
                    <col className="w-[17%]" />
                    <col className="w-[17%]" />
                    <col className="w-[17%]" />
                    <col className="w-[16%]" />
                  </colgroup>
                  <thead className="sticky top-0 bg-[var(--ru-color-surface)] text-[var(--ru-color-text-muted)]">
                    <tr>
                      <th className="whitespace-nowrap px-1.5 py-2 sm:px-3">
                        {t("Уровень")}
                      </th>
                      <th className="whitespace-nowrap px-1 py-2 sm:px-3">
                        SB
                      </th>
                      <th className="whitespace-nowrap px-1 py-2 sm:px-3">
                        BB
                      </th>
                      <th className="whitespace-nowrap px-1 py-2 sm:px-3">
                        {t("Анте")}
                      </th>
                      <th className="whitespace-nowrap px-1 py-2 text-right sm:px-3">
                        {t("Мин.")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ru-color-border)]">
                    {settings.blindStructure.rows
                      .slice(0, 14)
                      .map((row, index, rows) => (
                        <tr
                          key={
                            row.isBreak
                              ? `break-${
                                  rows
                                    .slice(0, index + 1)
                                    .filter((entry) => entry.isBreak).length
                                }`
                              : `level-${row.levelNum}`
                          }
                          className={
                            row.isBreak
                              ? "bg-[var(--ru-color-surface-muted)] "
                              : ""
                          }
                        >
                          <td className="overflow-hidden text-ellipsis whitespace-nowrap px-1.5 py-2 font-semibold text-[var(--ru-color-text)] sm:px-3">
                            {t(row.labelText)}
                          </td>
                          <td className="overflow-hidden text-ellipsis whitespace-nowrap px-1 py-2 tabular-nums sm:px-3">
                            {row.sb}
                          </td>
                          <td className="overflow-hidden text-ellipsis whitespace-nowrap px-1 py-2 tabular-nums sm:px-3">
                            {row.bb}
                          </td>
                          <td className="overflow-hidden text-ellipsis whitespace-nowrap px-1 py-2 tabular-nums sm:px-3">
                            {row.ante}
                          </td>
                          <td className="overflow-hidden text-ellipsis whitespace-nowrap px-1 py-2 text-right tabular-nums sm:px-3">
                            {row.duration}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {settings.blindStructure.rows.length > 14 && (
                <p className="bg-[var(--ru-color-surface-muted)] px-3 py-2 text-center text-[11px] text-[var(--ru-color-text-muted)]">
                  {t(
                    "Показаны первые 14 строк. Полная сетка сохранена в турнире.",
                  )}
                </p>
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--ru-color-text)]">
                  {t("Собственная сетка турнира")}
                </h3>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {t(
                    "Добавляй уровни и перерывы вручную или загружай готовую структуру JSON.",
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-expanded={isStructureEditorOpen}
                aria-controls="tournament-blind-structure-editor"
                onClick={() => setIsStructureEditorOpen((open) => !open)}
                className="rounded-xl border border-[var(--ru-color-accent)] px-4 py-2.5 text-xs font-bold text-[var(--ru-color-accent)] transition-colors hover:bg-[var(--ru-color-accent)] hover:text-[var(--ru-color-on-accent)]"
              >
                {isStructureEditorOpen
                  ? t("Скрыть редактор сетки")
                  : t("Настроить сетку вручную")}
              </button>
            </div>
            {isStructureEditorOpen && (
              <div id="tournament-blind-structure-editor">
                <TournamentStructureEditor
                  rows={settings.blindStructure.rows}
                  config={settings.blindStructure.config}
                  customBlindValues={settings.blindStructure.customBlindValues}
                  generationRule={settings.blindStructure.generationRule}
                  structureSpec={settings.blindStructure.spec}
                  onSave={(
                    rows,
                    config,
                    customBlindValues,
                    generationRule,
                    spec,
                  ) => {
                    updateSettings((current) => ({
                      ...current,
                      blindStructure: {
                        config: { ...config },
                        customBlindValues,
                        generationRule: { ...generationRule },
                        spec: cloneStructureSpec(spec),
                        rows: rows.map((row) => ({ ...row })),
                      },
                    }));
                    setIsStructureEditorOpen(false);
                  }}
                />
              </div>
            )}
          </section>
        )}

        {activeStep === 2 && (
          <section className="grid min-w-0 grid-cols-1 gap-4">
            <div className={panelClass}>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={settings.rebuy.enabled}
                  onChange={(event) =>
                    updateSettings((current) => ({
                      ...current,
                      rebuy: {
                        ...current.rebuy,
                        enabled: event.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--ru-color-accent)]"
                />
                <span className="font-bold text-[var(--ru-color-text)]">
                  {t("Разрешить ребаи")}
                </span>
              </label>
              <div
                className={`mt-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${settings.rebuy.enabled ? "" : "opacity-45"}`}
              >
                <div className="min-w-0">
                  <span className={labelClass}>{t("Стоимость")}</span>
                  <NumberStepper
                    id="rebuy-price"
                    label={t("Стоимость ребая")}
                    value={settings.rebuy.price}
                    min={0}
                    step={100}
                    disabled={!settings.rebuy.enabled}
                    onChange={(value) =>
                      updateSettings((current) => ({
                        ...current,
                        rebuy: {
                          ...current.rebuy,
                          price: Math.max(0, Number(value) || 0),
                        },
                      }))
                    }
                  />
                </div>
                <div className="min-w-0">
                  <span className={labelClass}>{t("Фишки за ребай")}</span>
                  <NumberStepper
                    id="rebuy-chips"
                    label={t("Фишки за ребай")}
                    value={settings.rebuy.chips}
                    min={1}
                    step={1000}
                    disabled={!settings.rebuy.enabled}
                    onChange={(value) =>
                      updateSettings((current) => ({
                        ...current,
                        rebuy: {
                          ...current.rebuy,
                          chips: Math.max(1, Math.floor(Number(value) || 1)),
                        },
                      }))
                    }
                  />
                </div>
                <label className="block min-w-0">
                  <span className={labelClass}>
                    {t("Ребаи доступны до уровня")}
                  </span>
                  <select
                    className={fieldClass}
                    disabled={!settings.rebuy.enabled}
                    value={settings.rebuy.availableThroughLevel ?? ""}
                    onChange={(event) =>
                      updateSettings((current) => ({
                        ...current,
                        rebuy: {
                          ...current.rebuy,
                          availableThroughLevel: event.target.value
                            ? Number(event.target.value)
                            : null,
                        },
                      }))
                    }
                  >
                    {gameLevels.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block min-w-0">
                  <span className={labelClass}>{t("Максимум на игрока")}</span>
                  <select
                    className={fieldClass}
                    disabled={!settings.rebuy.enabled}
                    value={settings.rebuy.maxPerPlayer ?? "unlimited"}
                    onChange={(event) =>
                      updateSettings((current) => ({
                        ...current,
                        rebuy: {
                          ...current.rebuy,
                          maxPerPlayer:
                            event.target.value === "unlimited"
                              ? null
                              : Number(event.target.value),
                        },
                      }))
                    }
                  >
                    <option value="unlimited">{t("Без ограничений")}</option>
                    {[1, 2, 3, 4, 5, 10].map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {settings.rebuy.enabled && (
                <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
                  {t("Ребаи разрешены до завершения уровня")}{" "}
                  {settings.rebuy.availableThroughLevel}.{" "}
                  {t("Они будут закрыты при начале следующего уровня.")}
                </p>
              )}
            </div>

            <div className={panelClass}>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={settings.addon.enabled}
                  onChange={(event) =>
                    updateSettings((current) => ({
                      ...current,
                      addon: {
                        ...current.addon,
                        enabled: event.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--ru-color-accent)]"
                />
                <span className="font-bold text-[var(--ru-color-text)]">
                  {t("Разрешить аддон")}
                </span>
              </label>
              <div
                className={`mt-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${settings.addon.enabled ? "" : "opacity-45"}`}
              >
                <div className="min-w-0">
                  <span className={labelClass}>{t("Стоимость")}</span>
                  <NumberStepper
                    id="addon-price"
                    label={t("Стоимость аддона")}
                    value={settings.addon.price}
                    min={0}
                    step={100}
                    disabled={!settings.addon.enabled}
                    onChange={(value) =>
                      updateSettings((current) => ({
                        ...current,
                        addon: {
                          ...current.addon,
                          price: Math.max(0, Number(value) || 0),
                        },
                      }))
                    }
                  />
                </div>
                <div className="min-w-0">
                  <span className={labelClass}>{t("Фишки за аддон")}</span>
                  <NumberStepper
                    id="addon-chips"
                    label={t("Фишки за аддон")}
                    value={settings.addon.chips}
                    min={1}
                    step={1000}
                    disabled={!settings.addon.enabled}
                    onChange={(value) =>
                      updateSettings((current) => ({
                        ...current,
                        addon: {
                          ...current.addon,
                          chips: Math.max(1, Math.floor(Number(value) || 1)),
                        },
                      }))
                    }
                  />
                </div>
                <label className="block min-w-0">
                  <span className={labelClass}>
                    {t("Аддон в перерыве после уровня")}
                  </span>
                  <select
                    className={fieldClass}
                    disabled={
                      !settings.addon.enabled || gameLevels.length === 0
                    }
                    value={settings.addon.availableDuringBreakAfterLevel ?? ""}
                    onChange={(event) =>
                      updateSettings((current) => ({
                        ...current,
                        addon: {
                          ...current.addon,
                          availableDuringBreakAfterLevel: event.target.value
                            ? Number(event.target.value)
                            : null,
                        },
                      }))
                    }
                  >
                    {gameLevels.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {settings.addon.enabled && (
                <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
                  {t(
                    "Аддон можно будет приобрести только в перерыве сразу после выбранного уровня. Один аддон на игрока.",
                  )}
                </p>
              )}
            </div>

            <div className={panelClass}>
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={settings.lateRegistration.enabled}
                  onChange={(event) =>
                    updateSettings((current) => ({
                      ...current,
                      lateRegistration: {
                        ...current.lateRegistration,
                        enabled: event.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--ru-color-accent)]"
                />
                <span className="font-bold text-[var(--ru-color-text)]">
                  {t("Разрешить позднюю регистрацию")}
                </span>
              </label>
              <label
                className={`mt-4 block min-w-0 max-w-sm ${settings.lateRegistration.enabled ? "" : "opacity-45"}`}
              >
                <span className={labelClass}>
                  {t("Регистрация открыта до уровня")}
                </span>
                <select
                  className={fieldClass}
                  disabled={!settings.lateRegistration.enabled}
                  value={settings.lateRegistration.availableThroughLevel ?? ""}
                  onChange={(event) =>
                    updateSettings((current) => ({
                      ...current,
                      lateRegistration: {
                        ...current.lateRegistration,
                        availableThroughLevel: event.target.value
                          ? Number(event.target.value)
                          : null,
                      },
                    }))
                  }
                >
                  {gameLevels.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
                {t(
                  "Поздняя регистрация позволяет добавить нового участника. Это не то же самое, что ребай.",
                )}
              </p>
            </div>
          </section>
        )}

        {activeStep === 3 && (
          <section className={panelClass}>
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.8fr)]">
              <label>
                <span className={labelClass}>{t("Схема выплат")}</span>
                <select
                  className={fieldClass}
                  value={settings.payouts.profile}
                  onChange={(event) => {
                    if (event.target.value !== "custom") {
                      changeProfile(
                        event.target.value as Exclude<
                          PayoutProfileId,
                          "custom"
                        >,
                      );
                    }
                  }}
                >
                  {payoutProfiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.label}
                    </option>
                  ))}
                  {settings.payouts.profile === "custom" && (
                    <option value="custom">{t("Пользовательская")}</option>
                  )}
                </select>
                <span className="mt-1 block text-[11px] text-[var(--ru-color-text-muted)]">
                  {settings.payouts.auto
                    ? t("Проценты рассчитываются по числу игроков.")
                    : t("Распределение можно изменить вручную.")}
                </span>
              </label>
              <div className="rounded-xl bg-[var(--ru-color-surface-muted)] px-4 py-3">
                <p className="text-xs text-[var(--ru-color-text-muted)]">
                  {t("Текущий призовой фонд")}
                </p>
                <p className="mt-1 text-2xl font-black text-[var(--ru-color-text)]">
                  {formatMoney(prizePool, language)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ru-color-text-muted)]">
                  {t(
                    "Бай-ины участников. Ребаи и аддоны будут добавляться по ходу турнира.",
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[var(--ru-color-border)] pt-4">
              <h3 className="font-bold text-[var(--ru-color-text)]">
                {t("Призовые места")}
              </h3>
              <span
                className={`text-xs font-bold ${Math.abs(remainingPercent - 100) < 0.001 ? "text-[var(--ru-color-success)]" : "text-[var(--ru-color-warning)]"}`}
              >
                {t("Распределено:")} {remainingPercent}%
              </span>
            </div>

            <div className="mt-3 grid gap-2">
              {settings.payouts.rows.map((row, index) => (
                <div
                  key={row.place}
                  className="grid grid-cols-[minmax(0,1fr)_auto_36px] items-center gap-2 rounded-xl bg-[var(--ru-color-surface-muted)] p-2 sm:grid-cols-[minmax(0,1fr)_10rem_minmax(0,1fr)_40px]"
                >
                  <span className="min-w-0 text-sm font-bold text-[var(--ru-color-text)]">
                    {row.place} {t("место")}
                  </span>
                  <NumberStepper
                    id={`payout-${row.place}`}
                    label={t(`Процент ${row.place} места`)}
                    value={row.percentage}
                    min={0}
                    max={100}
                    onChange={(value) =>
                      changePercentage(
                        index,
                        Math.min(
                          100,
                          Math.max(0, Math.floor(Number(value) || 0)),
                        ),
                      )
                    }
                    wrapperClassName="col-span-2 col-start-1 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1"
                  />
                  <span className="col-start-2 row-start-1 whitespace-nowrap text-right text-sm font-semibold text-[var(--ru-color-text)] sm:col-start-3">
                    {formatMoney(payoutAmounts[index] ?? 0, language)}
                  </span>
                  <button
                    type="button"
                    disabled={settings.payouts.rows.length <= 1}
                    onClick={() => removePayoutPlace(index)}
                    aria-label={t(`Удалить призовое место ${row.place}`)}
                    className="col-start-3 row-span-2 h-10 w-9 rounded-lg border border-[var(--ru-color-border)] text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-danger)] disabled:opacity-30 sm:col-start-4 sm:row-span-1"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={
                  settings.payouts.rows.length >= Math.min(10, players.length)
                }
                onClick={addPayoutPlace}
                className="rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
              >
                {t("+ Добавить призовое место")}
              </button>
              <button
                type="button"
                onClick={() => changeProfile("home")}
                className="text-xs font-bold text-[var(--ru-color-accent)] hover:underline"
              >
                {t("Вернуть автоматическое распределение")}
              </button>
            </div>
          </section>
        )}

        {activeStep === 4 && (
          <section className="grid gap-4">
            <div className={panelClass}>
              <h3 className="font-bold text-[var(--ru-color-text)]">
                {t("Основные параметры")}
              </h3>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Название")}
                  </dt>
                  <dd className="font-semibold">{session.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Игроки")}
                  </dt>
                  <dd className="font-semibold">{players.length}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Бай-ин / стартовый стек")}
                  </dt>
                  <dd className="font-semibold">
                    {formatMoney(settings.buyIn.price, language)} /{" "}
                    {formatNumber(settings.buyIn.startingStack, language)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Призовой фонд сейчас")}
                  </dt>
                  <dd className="font-semibold">
                    {formatMoney(prizePool, language)}
                  </dd>
                </div>
              </dl>
            </div>
            <div className={panelClass}>
              <h3 className="font-bold text-[var(--ru-color-text)]">
                {t("Структура блайндов")}
              </h3>
              <p className="mt-2 text-sm text-[var(--ru-color-text-muted)]">
                {gameLevels.length} {t("уровней")},{" "}
                {
                  settings.blindStructure.rows.filter((row) => row.isBreak)
                    .length
                }{" "}
                {
                  settings.blindStructure.rows.filter((row) => row.isBreak)
                    .length
                }{" "}
                {t("перерывов")}. {t("Первый уровень:")}{" "}
                {settings.blindStructure.rows[0]?.sb}/
                {settings.blindStructure.rows[0]?.bb}.
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg bg-[var(--ru-color-surface-muted)] px-2 py-1">
                  {t("Длительность")}{" "}
                  {settings.blindStructure.config.levelDuration} {t("мин.")}
                </span>
                <span className="rounded-lg bg-[var(--ru-color-surface-muted)] px-2 py-1">
                  {t("Анте")}{" "}
                  {settings.blindStructure.config.useAnte
                    ? t("включено")
                    : t("выключено")}
                </span>
              </div>
            </div>
            <div className={panelClass}>
              <h3 className="font-bold text-[var(--ru-color-text)]">
                {t("Дополнительные покупки")}
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Ребаи")}
                  </p>
                  <p className="font-semibold">
                    {settings.rebuy.enabled
                      ? t(`До уровня ${settings.rebuy.availableThroughLevel}`)
                      : t("Не разрешены")}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Аддон")}
                  </p>
                  <p className="font-semibold">
                    {settings.addon.enabled
                      ? t(
                          `В перерыве после ${settings.addon.availableDuringBreakAfterLevel}`,
                        )
                      : t("Не разрешён")}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--ru-color-text-muted)]">
                    {t("Поздняя регистрация")}
                  </p>
                  <p className="font-semibold">
                    {settings.lateRegistration.enabled
                      ? t(
                          `До уровня ${settings.lateRegistration.availableThroughLevel}`,
                        )
                      : t("Закрыта")}
                  </p>
                </div>
              </div>
            </div>
            <div className={panelClass}>
              <h3 className="font-bold text-[var(--ru-color-text)]">
                {t("Распределение призовых")}
              </h3>
              <div className="mt-3 divide-y divide-[var(--ru-color-border)]">
                {settings.payouts.rows.map((row, index) => (
                  <div
                    key={row.place}
                    className="flex items-center justify-between py-2 text-sm"
                  >
                    <span>
                      {row.place} {t("место")} · {row.percentage}%
                    </span>
                    <strong>
                      {formatMoney(payoutAmounts[index] ?? 0, language)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
            <div className={panelClass}>
              <h3 className="font-bold text-[var(--ru-color-text)]">
                {t("Состав участников")}
              </h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {players.map((player, index) => (
                  <div
                    key={player.id}
                    className="rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm"
                  >
                    {index + 1}. {player.name || "Имя не указано"}
                  </div>
                ))}
                {players.length === 0 && (
                  <p className="text-sm text-[var(--ru-color-text-muted)]">
                    {t("Игроки ещё не добавлены.")}
                  </p>
                )}
              </div>
            </div>
            {validationErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--ru-color-warning)]/40 bg-[var(--ru-color-surface-muted)] p-4"
              >
                <h3 className="font-bold text-[var(--ru-color-warning)]">
                  {t("Перед запуском нужно исправить")}
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--ru-color-warning)]">
                  {validationErrors.map((error) => (
                    <li key={error}>{t(error)}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() =>
                    setActiveStep(
                      validationErrors.some((error) =>
                        /игрок|бай-ин|название/i.test(error),
                      )
                        ? 0
                        : validationErrors.some((error) =>
                              /блайнд|уровень/i.test(error),
                            )
                          ? 1
                          : validationErrors.some((error) =>
                                /реба|аддон|регистрац/i.test(error),
                              )
                            ? 2
                            : 3,
                    )
                  }
                  className="mt-3 text-xs font-bold text-[var(--ru-color-accent)] underline"
                >
                  {t("Вернуться к настройкам")}
                </button>
              </div>
            )}
          </section>
        )}

        {errors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--ru-color-danger)]/40 bg-[var(--ru-color-surface-muted)] p-3 text-sm text-[var(--ru-color-danger)]"
          >
            <ul className="list-disc space-y-1 pl-5">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </div>
        )}

        <footer className="flex flex-col-reverse justify-between gap-3 border-t border-[var(--ru-color-border)] pt-4 sm:flex-row sm:items-center">
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            {activeStep > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setErrors([]);
                  setActiveStep((current) => Math.max(0, current - 1));
                }}
                className="min-h-11 w-full rounded-xl border border-[var(--ru-color-border)] px-4 py-2.5 text-sm font-bold text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-accent)] sm:w-auto"
              >
                {t("← Назад")}
              </button>
            ) : null}
            <div className="flex w-full flex-col gap-1 sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  const templateId = saveTemplate(session.id, session.name);
                  setFeedback(
                    templateId
                      ? t("Шаблон сохранён.")
                      : t("Не удалось сохранить шаблон."),
                  );
                  setErrors([]);
                }}
                className="min-h-11 w-full rounded-xl border border-[var(--ru-color-border)] px-4 py-2.5 text-sm font-bold text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] sm:w-auto"
              >
                {t("Сохранить как шаблон")}
              </button>
              {feedback && (
                <output
                  data-testid="template-save-feedback"
                  aria-live="polite"
                  className={`text-xs font-medium ${feedback.startsWith("Не удалось") ? "text-[var(--ru-color-danger)]" : "text-[var(--ru-color-success)]"}`}
                >
                  {t(feedback)}
                </output>
              )}
            </div>
            <p className="max-w-xs px-1 text-[11px] leading-relaxed text-[var(--ru-color-text-subtle)] sm:self-center">
              {t("Шаблон сохраняет настройки турнира, но не список игроков.")}
            </p>
          </div>
          {activeStep < steps.length - 1 ? (
            <button
              type="button"
              onClick={goNext}
              className="min-h-11 w-full rounded-lg bg-[var(--ru-color-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)] sm:w-auto"
            >
              {t("Далее:")} {t(steps[activeStep + 1]?.title ?? "")} →
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              disabled={validationErrors.length > 0}
              className="min-h-11 w-full rounded-xl bg-[var(--ru-color-accent)] px-6 py-2.5 text-sm font-bold text-white hover:bg-[var(--ru-color-accent-hover)] disabled:cursor-not-allowed sm:w-auto disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
            >
              {t("Начать турнир")}
            </button>
          )}
        </footer>
        <Footer />
      </main>
      {savedPlayerListToDelete && (
        <AppDialog
          title={t(`Удалить список «${savedPlayerListToDelete.name}»?`)}
          description={t(
            "Список будет удалён из локального хранилища браузера. Это не повлияет на уже созданные турниры.",
          )}
          confirmLabel={t("Удалить")}
          danger
          onCancel={() => setSavedPlayerListToDelete(null)}
          onConfirm={() => deleteSavedPlayerList(savedPlayerListToDelete)}
        />
      )}
      {draftParticipantToRemove && (
        <AppDialog
          dialogRole="alertdialog"
          title={t(
            `Удалить игрока «${draftParticipantToRemove.name}» из турнира?`,
          )}
          description={t(
            "Участник будет удалён из текущего черновика. До запуска турнира можно восстановить его исходную регистрацию и стартовый бай-ин.",
          )}
          confirmLabel={t("Удалить игрока")}
          danger
          onCancel={() => setDraftParticipantToRemove(null)}
          onConfirm={confirmDraftParticipantRemoval}
        />
      )}
      {savedPlayerListToUpdate && (
        <AppDialog
          dialogRole="alertdialog"
          title={t(
            `Заменить сохранённый список «${savedPlayerListToUpdate.name}»?`,
          )}
          description={`Сохранённый состав из ${savedPlayerListToUpdate.players.length} игроков будет заменён текущими ${players.length} игроками. Прежняя версия списка будет потеряна.`}
          confirmLabel={t("Обновить список")}
          danger
          onCancel={() => setSavedPlayerListToUpdate(null)}
          onConfirm={() => {
            updateActivePlayerList();
            setSavedPlayerListToUpdate(null);
          }}
        />
      )}
      {savedPlayerListToReplaceByName && (
        <AppDialog
          dialogRole="alertdialog"
          title={t(
            `Перезаписать сохранённый список «${savedPlayerListToReplaceByName.name}»?`,
          )}
          description={`Список с таким названием уже существует. Его прежний состав из ${savedPlayerLists.find((list) => list.id === savedPlayerListToReplaceByName.id)?.players.length ?? 0} игроков будет заменён текущими ${savedPlayerListToReplaceByName.players.length} игроками.`}
          confirmLabel={t("Перезаписать список")}
          danger
          onCancel={() => setSavedPlayerListToReplaceByName(null)}
          onConfirm={() => {
            const replacement = savedPlayerListToReplaceByName;
            setSavedPlayerLists((current) =>
              current.map((list) =>
                list.id === replacement.id ? replacement : list,
              ),
            );
            setActiveSavedListId(replacement.id);
            setPlayerListFeedback(`Список «${replacement.name}» обновлён.`);
            setIsSavingPlayerList(false);
            setNewPlayerListName("");
            setSavedPlayerListToReplaceByName(null);
          }}
        />
      )}
      {savedPlayerListToLoad && (
        <AppDialog
          dialogRole="alertdialog"
          title={t(
            `Заменить текущий состав списком «${savedPlayerListToLoad.name}»?`,
          )}
          description={`Текущий состав из ${players.length} игроков будет заменён списком из ${savedPlayerListToLoad.players.length} игроков. Это удалит текущие имена из черновика.`}
          confirmLabel={t("Заменить состав")}
          danger
          onCancel={() => setSavedPlayerListToLoad(null)}
          onConfirm={() => {
            loadSavedPlayerList(savedPlayerListToLoad);
            setSavedPlayerListToLoad(null);
          }}
        />
      )}
    </div>
  );
}
