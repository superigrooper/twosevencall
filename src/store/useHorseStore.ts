import { create } from "zustand";
import { persist } from "zustand/middleware";
import { HORSE_DISCIPLINES } from "@/db/horseMode";
import { defaultHorsePresets, getHorsePreset } from "@/db/horsePresets";
import migrateHorseStore from "@/store/migrateHorseStore";
import type {
  HorseDisciplineStats,
  HorseStore,
  HorseTournamentHistoryEntry,
} from "@/types/horse";
import createSafeJSONStorage from "@/utils/createSafeJSONStorage";

const STORE_NAME = "horse-mode";
const STORE_VERSION = 6;
const DEFAULT_PRESET = defaultHorsePresets[0];
const MAX_HISTORY_ENTRIES = 20;

function createEmptyDisciplineStats(): HorseDisciplineStats {
  return {
    holdem: { hands: 0, completedRuns: 0 },
    omahaHiLo: { hands: 0, completedRuns: 0 },
    razz: { hands: 0, completedRuns: 0 },
    stud: { hands: 0, completedRuns: 0 },
    studHiLo: { hands: 0, completedRuns: 0 },
  };
}

function initialProgress(playersCount: number) {
  return {
    currentDisciplineIndex: 0,
    currentBlindLevelIndex: 0,
    completedCyclesAtBlindLevel: 0,
    handsCompleted: 0,
    handsTarget: playersCount,
    isAwaitingNextDiscipline: false,
    isStarted: false,
    isOnBreak: false,
    breakEndsAt: null,
    tournamentStartedAt: null,
    tournamentPlayersCount: null,
    disciplineStats: createEmptyDisciplineStats(),
    isFinished: false,
  };
}

function isValidSmallBetLevels(levels: number[]): boolean {
  return (
    levels.length > 0 &&
    levels.every(
      (level, index) =>
        Number.isSafeInteger(level) &&
        level > 0 &&
        Number.isSafeInteger(level * 2) &&
        (index === 0 || level > levels[index - 1]),
    )
  );
}

export const useHorseStore = create<HorseStore>()(
  persist(
    (set, get) => ({
      mode: "tournament",
      tournamentSessionId: null,
      config: { ...DEFAULT_PRESET.config, cashSmallBet: 2 },
      activePresetId: DEFAULT_PRESET.id,
      ...initialProgress(DEFAULT_PRESET.config.playersCount),
      tournamentHistory: [],
      _hasHydrated: false,

      setTournamentSessionId: (sessionId) => {
        set({
          tournamentSessionId:
            typeof sessionId === "string" && sessionId.trim()
              ? sessionId.trim()
              : null,
        });
      },

      setMode: (mode) => {
        if (mode !== "cash" && mode !== "tournament") return;
        set((state) =>
          state.mode === mode
            ? state
            : { mode, ...initialProgress(state.config.playersCount) },
        );
      },

      setCashSmallBet: (value) => {
        if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000_000)
          return;
        set((state) => ({
          config: { ...state.config, cashSmallBet: value },
        }));
      },

      selectPreset: (presetId) => {
        const preset = getHorsePreset(presetId);
        if (!preset) return;

        set({
          config: {
            ...preset.config,
            smallBetLevels: [...preset.config.smallBetLevels],
          },
          activePresetId: preset.id,
          ...initialProgress(preset.config.playersCount),
        });
      },

      setPlayersCount: (count) => {
        if (!Number.isInteger(count) || count < 2 || count > 10) return;

        set((state) => ({
          config: { ...state.config, playersCount: count },
          activePresetId: "custom",
          // Before the session starts, the first discipline uses the latest
          // player count. Once started, the current target remains a snapshot.
          ...(!state.isStarted && state.handsCompleted === 0 && !state.isOnBreak
            ? { handsTarget: count }
            : {}),
        }));
      },

      setBringInPercent: (percent) => {
        if (!Number.isInteger(percent) || percent < 1 || percent > 99) return;
        set((state) => ({
          config: { ...state.config, bringInPercent: percent },
          activePresetId: "custom",
        }));
      },

      setCyclesPerBlindLevel: (count) => {
        if (!Number.isInteger(count) || count < 1 || count > 10) return;
        set((state) => ({
          config: { ...state.config, cyclesPerBlindLevel: count },
          activePresetId: "custom",
        }));
      },

      setBreakEveryLevels: (count) => {
        if (!Number.isInteger(count) || count < 0 || count > 50) return;
        set((state) => ({
          config: { ...state.config, breakEveryLevels: count },
          activePresetId: "custom",
        }));
      },

      setBreakDurationMinutes: (minutes) => {
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) return;
        set((state) => ({
          config: { ...state.config, breakDurationMinutes: minutes },
          activePresetId: "custom",
        }));
      },

      applySmallBetLevels: (levels) => {
        if (!isValidSmallBetLevels(levels)) return;
        set((state) => ({
          config: { ...state.config, smallBetLevels: [...levels] },
          activePresetId: "custom",
          ...initialProgress(state.config.playersCount),
        }));
      },

      startTournament: () => {
        const state = get();
        if (state.isOnBreak || state.isAwaitingNextDiscipline) return;

        if (state.isFinished) {
          const startedAt = Date.now();
          set({
            ...initialProgress(state.config.playersCount),
            tournamentStartedAt: startedAt,
            tournamentPlayersCount: state.config.playersCount,
            isStarted: true,
          });
          return;
        }

        set((current) => ({
          isStarted: true,
          ...(current.tournamentStartedAt === null
            ? {
                tournamentStartedAt: Date.now(),
                tournamentPlayersCount: current.config.playersCount,
              }
            : {}),
          // A player-count change made before the first hand takes effect now.
          ...(current.handsCompleted === 0 &&
          current.currentDisciplineIndex === 0 &&
          current.completedCyclesAtBlindLevel === 0
            ? { handsTarget: current.config.playersCount }
            : {}),
        }));
      },

      completeHand: () => {
        const state = get();
        if (
          !state.isStarted ||
          state.isOnBreak ||
          state.isFinished ||
          state.isAwaitingNextDiscipline
        ) {
          return;
        }

        const nextHandsCompleted = Math.min(
          state.handsTarget,
          state.handsCompleted + 1,
        );
        const discipline = HORSE_DISCIPLINES[state.currentDisciplineIndex]?.id;
        const disciplineStats = discipline
          ? {
              ...state.disciplineStats,
              [discipline]: {
                ...state.disciplineStats[discipline],
                hands: state.disciplineStats[discipline].hands + 1,
              },
            }
          : state.disciplineStats;
        set({
          handsCompleted: nextHandsCompleted,
          disciplineStats,
          isAwaitingNextDiscipline: nextHandsCompleted >= state.handsTarget,
        });
      },

      advanceDiscipline: () => {
        const state = get();
        if (
          !state.isAwaitingNextDiscipline ||
          !state.isStarted ||
          state.isOnBreak ||
          state.isFinished
        ) {
          return;
        }

        const completedDiscipline =
          HORSE_DISCIPLINES[state.currentDisciplineIndex]?.id;
        if (!completedDiscipline) return;

        const updatedDisciplineStats: HorseDisciplineStats = {
          ...state.disciplineStats,
          [completedDiscipline]: {
            ...state.disciplineStats[completedDiscipline],
            completedRuns:
              state.disciplineStats[completedDiscipline].completedRuns + 1,
          },
        };
        const nextDisciplineIndex = state.currentDisciplineIndex + 1;
        if (nextDisciplineIndex < HORSE_DISCIPLINES.length) {
          set({
            disciplineStats: updatedDisciplineStats,
            currentDisciplineIndex: nextDisciplineIndex,
            handsCompleted: 0,
            handsTarget: state.config.playersCount,
            isAwaitingNextDiscipline: false,
          });
          return;
        }

        if (state.mode === "cash") {
          set({
            disciplineStats: updatedDisciplineStats,
            currentDisciplineIndex: 0,
            completedCyclesAtBlindLevel: state.completedCyclesAtBlindLevel + 1,
            handsCompleted: 0,
            handsTarget: state.config.playersCount,
            isAwaitingNextDiscipline: false,
          });
          return;
        }

        const nextCompletedCycles = state.completedCyclesAtBlindLevel + 1;
        if (nextCompletedCycles < state.config.cyclesPerBlindLevel) {
          set({
            disciplineStats: updatedDisciplineStats,
            currentDisciplineIndex: 0,
            completedCyclesAtBlindLevel: nextCompletedCycles,
            handsCompleted: 0,
            handsTarget: state.config.playersCount,
            isAwaitingNextDiscipline: false,
          });
          return;
        }

        const isLastBlindLevel =
          state.currentBlindLevelIndex >=
          state.config.smallBetLevels.length - 1;

        if (isLastBlindLevel) {
          // A tournament does not end when the ladder ends. Play continues
          // at the final fixed limit until the shared player ledger records
          // the final elimination.
          set({
            disciplineStats: updatedDisciplineStats,
            currentDisciplineIndex: 0,
            completedCyclesAtBlindLevel: nextCompletedCycles,
            handsCompleted: 0,
            handsTarget: state.config.playersCount,
            isAwaitingNextDiscipline: false,
          });
          return;
        }

        const completedBlindLevelNumber = state.currentBlindLevelIndex + 1;
        const shouldBreak =
          state.config.breakEveryLevels > 0 &&
          completedBlindLevelNumber % state.config.breakEveryLevels === 0;

        if (shouldBreak) {
          set({
            disciplineStats: updatedDisciplineStats,
            currentDisciplineIndex: 0,
            completedCyclesAtBlindLevel: 0,
            handsCompleted: 0,
            handsTarget: state.config.playersCount,
            isStarted: false,
            isOnBreak: true,
            breakEndsAt:
              Date.now() + state.config.breakDurationMinutes * 60_000,
            isAwaitingNextDiscipline: false,
          });
          return;
        }

        set({
          disciplineStats: updatedDisciplineStats,
          currentDisciplineIndex: 0,
          currentBlindLevelIndex: state.currentBlindLevelIndex + 1,
          completedCyclesAtBlindLevel: 0,
          handsCompleted: 0,
          handsTarget: state.config.playersCount,
          isAwaitingNextDiscipline: false,
        });
      },

      continueFromBreak: () => {
        const state = get();
        if (!state.isOnBreak) return;

        set({
          currentBlindLevelIndex: state.currentBlindLevelIndex + 1,
          currentDisciplineIndex: 0,
          completedCyclesAtBlindLevel: 0,
          handsCompleted: 0,
          handsTarget: state.config.playersCount,
          isOnBreak: false,
          breakEndsAt: null,
          isStarted: true,
          isAwaitingNextDiscipline: false,
        });
      },

      finishTournament: () => {
        const state = get();
        if (state.isFinished) return;

        const hasRecordedSession =
          state.tournamentSessionId !== null &&
          state.tournamentHistory.some(
            (entry) => entry.sessionId === state.tournamentSessionId,
          );
        if (hasRecordedSession) {
          set({
            isStarted: false,
            isFinished: true,
            isOnBreak: false,
            breakEndsAt: null,
            isAwaitingNextDiscipline: false,
          });
          return;
        }

        const completedAt = Date.now();
        const startedAt = state.tournamentStartedAt ?? completedAt;
        const totalHands = HORSE_DISCIPLINES.reduce(
          (total, discipline) =>
            total + state.disciplineStats[discipline.id].hands,
          0,
        );
        const historyEntry: HorseTournamentHistoryEntry = {
          id: `${completedAt}-${startedAt}`,
          ...(state.tournamentSessionId
            ? { sessionId: state.tournamentSessionId }
            : {}),
          startedAt,
          completedAt,
          durationMs: Math.max(0, completedAt - startedAt),
          presetId: state.mode === "cash" ? "cash" : "tournament",
          presetName:
            state.mode === "cash" ? "Кеш-игра" : "Турнирная структура",
          playersCountAtStart:
            state.tournamentPlayersCount ?? state.config.playersCount,
          cyclesPerBlindLevel: state.config.cyclesPerBlindLevel,
          smallBetLevels: [...state.config.smallBetLevels],
          totalHands,
          disciplineStats: state.disciplineStats,
        };
        set({
          tournamentHistory: [historyEntry, ...state.tournamentHistory].slice(
            0,
            MAX_HISTORY_ENTRIES,
          ),
          isStarted: false,
          isFinished: true,
          isOnBreak: false,
          breakEndsAt: null,
          isAwaitingNextDiscipline: false,
        });
      },

      resumeTournament: () => {
        const state = get();
        if (!state.isFinished) return;
        set({
          isStarted: true,
          isFinished: false,
          tournamentHistory: state.tournamentHistory.filter(
            (entry) =>
              entry.sessionId !== state.tournamentSessionId &&
              entry.startedAt !== state.tournamentStartedAt,
          ),
        });
      },

      resetTournament: () => {
        set((state) => ({
          ...initialProgress(state.config.playersCount),
        }));
      },

      setHasHydrated: (value) => set({ _hasHydrated: value }),
    }),
    {
      name: STORE_NAME,
      version: STORE_VERSION,
      storage: createSafeJSONStorage<ReturnType<typeof migrateHorseStore>>(),
      skipHydration: true,
      partialize: (state) => ({
        mode: state.mode,
        tournamentSessionId: state.tournamentSessionId,
        config: state.config,
        activePresetId: state.activePresetId,
        currentDisciplineIndex: state.currentDisciplineIndex,
        currentBlindLevelIndex: state.currentBlindLevelIndex,
        completedCyclesAtBlindLevel: state.completedCyclesAtBlindLevel,
        handsCompleted: state.handsCompleted,
        handsTarget: state.handsTarget,
        isAwaitingNextDiscipline: state.isAwaitingNextDiscipline,
        isStarted: state.isStarted,
        isOnBreak: state.isOnBreak,
        breakEndsAt: state.breakEndsAt,
        tournamentStartedAt: state.tournamentStartedAt,
        tournamentPlayersCount: state.tournamentPlayersCount,
        disciplineStats: state.disciplineStats,
        tournamentHistory: state.tournamentHistory,
        isFinished: state.isFinished,
      }),
      migrate: (persistedState) => migrateHorseStore(persistedState),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...migrateHorseStore(persistedState),
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
