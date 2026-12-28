import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultHorsePresets } from "@/db/horsePresets";
import type {
  HorseConfig,
  HorseDisciplineStats,
  HorseTournamentHistoryEntry,
} from "@/types/horse";
import { useHorseStore } from "./useHorseStore";

const persistStorageMock = vi.hoisted(() => ({
  getItem: vi.fn(() => null),
  setItem: vi.fn(),
  removeItem: vi.fn(),
}));

vi.mock("@/utils/createSafeJSONStorage", () => ({
  default: () => persistStorageMock,
}));

const NOW = new Date("2026-12-11T12:00:00.000Z");

function createDisciplineStats(): HorseDisciplineStats {
  return {
    holdem: { hands: 0, completedRuns: 0 },
    omahaHiLo: { hands: 0, completedRuns: 0 },
    razz: { hands: 0, completedRuns: 0 },
    stud: { hands: 0, completedRuns: 0 },
    studHiLo: { hands: 0, completedRuns: 0 },
  };
}

function createConfig(overrides: Partial<HorseConfig> = {}): HorseConfig {
  return {
    ...defaultHorsePresets[0].config,
    playersCount: 2,
    cyclesPerBlindLevel: 1,
    breakEveryLevels: 0,
    breakDurationMinutes: 3,
    smallBetLevels: [2, 4],
    ...overrides,
  };
}

function createHistoryEntry(index = 0): HorseTournamentHistoryEntry {
  return {
    id: `history-${index}`,
    startedAt: 1_000 + index,
    completedAt: 2_000 + index,
    durationMs: 1_000,
    presetId: "regular",
    presetName: "Регулярный",
    playersCountAtStart: 2,
    cyclesPerBlindLevel: 1,
    smallBetLevels: [2, 4],
    totalHands: 10,
    disciplineStats: createDisciplineStats(),
  };
}

function resetStore() {
  const initial = useHorseStore.getInitialState();

  useHorseStore.setState(
    {
      ...initial,
      mode: "tournament",
      tournamentSessionId: null,
      config: {
        ...defaultHorsePresets[0].config,
        smallBetLevels: [...defaultHorsePresets[0].config.smallBetLevels],
      },
      activePresetId: defaultHorsePresets[0].id,
      currentDisciplineIndex: 0,
      currentBlindLevelIndex: 0,
      completedCyclesAtBlindLevel: 0,
      handsCompleted: 0,
      handsTarget: defaultHorsePresets[0].config.playersCount,
      isAwaitingNextDiscipline: false,
      isStarted: false,
      isOnBreak: false,
      breakEndsAt: null,
      tournamentStartedAt: null,
      tournamentPlayersCount: null,
      disciplineStats: createDisciplineStats(),
      tournamentHistory: [],
      isFinished: false,
      _hasHydrated: false,
    },
    true,
  );

  persistStorageMock.getItem.mockClear();
  persistStorageMock.setItem.mockClear();
  persistStorageMock.removeItem.mockClear();
}

function configureTournament(overrides: Partial<HorseConfig> = {}) {
  const config = createConfig(overrides);
  useHorseStore.setState({
    config,
    activePresetId: "custom",
    handsTarget: config.playersCount,
  });
  return config;
}

function completeCurrentDiscipline() {
  const handsTarget = useHorseStore.getState().handsTarget;

  for (let hand = 0; hand < handsTarget; hand += 1) {
    useHorseStore.getState().completeHand();
  }

  useHorseStore.getState().advanceDiscipline();
}

function completeCycle() {
  for (let discipline = 0; discipline < 5; discipline += 1) {
    completeCurrentDiscipline();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useHorseStore — initial state and presets", () => {
  it("starts from the regular preset with an empty tournament", () => {
    const state = useHorseStore.getState();

    expect(state.mode).toBe("tournament");
    expect(state.tournamentSessionId).toBeNull();
    expect(state.config).toEqual(defaultHorsePresets[0].config);
    expect(state.activePresetId).toBe("regular");
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(4);
    expect(state.isStarted).toBe(false);
    expect(state.isOnBreak).toBe(false);
    expect(state.breakEndsAt).toBeNull();
    expect(state.tournamentStartedAt).toBeNull();
    expect(state.tournamentHistory).toEqual([]);
    expect(state.isFinished).toBe(false);
    expect(state._hasHydrated).toBe(false);
  });

  it("selects a built-in preset, copies its levels and resets progress", () => {
    const history = [createHistoryEntry()];
    useHorseStore.setState({
      currentDisciplineIndex: 3,
      currentBlindLevelIndex: 2,
      handsCompleted: 2,
      handsTarget: 4,
      isStarted: true,
      tournamentHistory: history,
    });

    useHorseStore.getState().selectPreset("turbo");

    const state = useHorseStore.getState();
    const preset = defaultHorsePresets.find((item) => item.id === "turbo");
    expect(state.config).toEqual(preset?.config);
    expect(state.config.smallBetLevels).not.toBe(preset?.config.smallBetLevels);
    expect(state.activePresetId).toBe("turbo");
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(preset?.config.playersCount);
    expect(state.isStarted).toBe(false);
    expect(state.isOnBreak).toBe(false);
    expect(state.breakEndsAt).toBeNull();
    expect(state.tournamentStartedAt).toBeNull();
    expect(state.tournamentPlayersCount).toBeNull();
    expect(state.isFinished).toBe(false);
    expect(state.tournamentHistory).toBe(history);
  });

  it("does not change state when an unknown preset is selected", () => {
    const before = useHorseStore.getState();

    useHorseStore.getState().selectPreset("missing-preset");

    expect(useHorseStore.getState()).toBe(before);
  });
});

describe("useHorseStore — configuration validation", () => {
  it.each([2, 10])("accepts a player count of %i", (count) => {
    useHorseStore.getState().setPlayersCount(count);

    expect(useHorseStore.getState().config.playersCount).toBe(count);
    expect(useHorseStore.getState().handsTarget).toBe(count);
    expect(useHorseStore.getState().activePresetId).toBe("custom");
  });

  it.each([1, 11, 1.5, Number.NaN])(
    "ignores an invalid player count (%s)",
    (count) => {
      const before = useHorseStore.getState();

      useHorseStore.getState().setPlayersCount(count);

      expect(useHorseStore.getState()).toBe(before);
    },
  );

  it("keeps the active discipline hand target when player count changes mid-session", () => {
    configureTournament({ playersCount: 4 });
    useHorseStore.getState().startTournament();
    useHorseStore.getState().completeHand();

    useHorseStore.getState().setPlayersCount(3);

    expect(useHorseStore.getState().config.playersCount).toBe(3);
    expect(useHorseStore.getState().handsCompleted).toBe(1);
    expect(useHorseStore.getState().handsTarget).toBe(4);

    for (let hand = 0; hand < 3; hand += 1) {
      useHorseStore.getState().completeHand();
    }
    useHorseStore.getState().advanceDiscipline();

    expect(useHorseStore.getState().currentDisciplineIndex).toBe(1);
    expect(useHorseStore.getState().handsCompleted).toBe(0);
    expect(useHorseStore.getState().handsTarget).toBe(3);
  });

  it("applies a player count changed during a break when the next level starts", () => {
    configureTournament({
      playersCount: 2,
      breakEveryLevels: 1,
      smallBetLevels: [2, 4],
    });
    useHorseStore.getState().startTournament();
    completeCycle();

    expect(useHorseStore.getState().isOnBreak).toBe(true);
    useHorseStore.getState().setPlayersCount(5);
    expect(useHorseStore.getState().handsTarget).toBe(2);

    useHorseStore.getState().continueFromBreak();

    expect(useHorseStore.getState().config.playersCount).toBe(5);
    expect(useHorseStore.getState().handsTarget).toBe(5);
  });

  it.each([1, 99])("accepts Bring-in percentage %i", (percent) => {
    useHorseStore.getState().setBringInPercent(percent);

    expect(useHorseStore.getState().config.bringInPercent).toBe(percent);
    expect(useHorseStore.getState().activePresetId).toBe("custom");
  });

  it.each([0, 100, -1, 1.5, Number.NaN])(
    "ignores an invalid Bring-in percentage (%s)",
    (percent) => {
      const before = useHorseStore.getState();
      useHorseStore.getState().setBringInPercent(percent);
      expect(useHorseStore.getState()).toBe(before);
    },
  );

  it.each([1, 10])("accepts %i cycles per blind level", (count) => {
    useHorseStore.getState().setCyclesPerBlindLevel(count);

    expect(useHorseStore.getState().config.cyclesPerBlindLevel).toBe(count);
    expect(useHorseStore.getState().activePresetId).toBe("custom");
  });

  it.each([0, 11, -1, 1.5, Number.NaN])(
    "ignores invalid cycles per blind level (%s)",
    (count) => {
      const before = useHorseStore.getState();
      useHorseStore.getState().setCyclesPerBlindLevel(count);
      expect(useHorseStore.getState()).toBe(before);
    },
  );

  it.each([0, 50])("accepts a break frequency of %i levels", (count) => {
    useHorseStore.getState().setBreakEveryLevels(count);

    expect(useHorseStore.getState().config.breakEveryLevels).toBe(count);
    expect(useHorseStore.getState().activePresetId).toBe("custom");
  });

  it.each([-1, 51, 1.5, Number.NaN])(
    "ignores an invalid break frequency (%s)",
    (count) => {
      const before = useHorseStore.getState();
      useHorseStore.getState().setBreakEveryLevels(count);
      expect(useHorseStore.getState()).toBe(before);
    },
  );

  it.each([1, 60])("accepts a break duration of %i minutes", (minutes) => {
    useHorseStore.getState().setBreakDurationMinutes(minutes);

    expect(useHorseStore.getState().config.breakDurationMinutes).toBe(minutes);
    expect(useHorseStore.getState().activePresetId).toBe("custom");
  });

  it.each([0, 61, -1, 1.5, Number.NaN])(
    "ignores an invalid break duration (%s)",
    (minutes) => {
      const before = useHorseStore.getState();
      useHorseStore.getState().setBreakDurationMinutes(minutes);
      expect(useHorseStore.getState()).toBe(before);
    },
  );

  it("applies a valid Small Bet ladder and resets progress while keeping history", () => {
    const history = [createHistoryEntry()];
    configureTournament({ playersCount: 3 });
    useHorseStore.setState({
      currentDisciplineIndex: 3,
      currentBlindLevelIndex: 1,
      completedCyclesAtBlindLevel: 1,
      handsCompleted: 2,
      handsTarget: 3,
      isStarted: true,
      tournamentHistory: history,
    });

    const levels = [7, 10, 20];
    useHorseStore.getState().applySmallBetLevels(levels);
    levels[0] = 999;

    const state = useHorseStore.getState();
    expect(state.config.smallBetLevels).toEqual([7, 10, 20]);
    expect(state.config.smallBetLevels).not.toBe(levels);
    expect(state.activePresetId).toBe("custom");
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(3);
    expect(state.isStarted).toBe(false);
    expect(state.isOnBreak).toBe(false);
    expect(state.breakEndsAt).toBeNull();
    expect(state.tournamentStartedAt).toBeNull();
    expect(state.tournamentPlayersCount).toBeNull();
    expect(state.disciplineStats).toEqual(createDisciplineStats());
    expect(state.isFinished).toBe(false);
    expect(state.tournamentHistory).toBe(history);
  });

  it.each([
    ["empty", []],
    ["zero", [2, 0]],
    ["negative", [2, -1]],
    ["fractional", [2, 3.5]],
    ["duplicate", [2, 2]],
    ["descending", [5, 2]],
    ["unsafe value", [Number.MAX_SAFE_INTEGER]],
    ["unsafe Big Bet", [4_503_599_627_370_496]],
  ])("rejects a %s Small Bet ladder", (_description, levels) => {
    const before = useHorseStore.getState();
    useHorseStore.getState().applySmallBetLevels(levels);
    expect(useHorseStore.getState()).toBe(before);
  });
});

describe("useHorseStore — start and hand progression", () => {
  it("starts a tournament and snapshots the start time and player count", () => {
    configureTournament({ playersCount: 6 });
    useHorseStore.getState().startTournament();

    const state = useHorseStore.getState();
    expect(state.isStarted).toBe(true);
    expect(state.tournamentStartedAt).toBe(NOW.getTime());
    expect(state.tournamentPlayersCount).toBe(6);
    expect(state.handsTarget).toBe(6);
  });

  it("does not replace the original tournament start time when started again", () => {
    configureTournament();
    useHorseStore.getState().startTournament();
    vi.setSystemTime(new Date(NOW.getTime() + 30_000));

    useHorseStore.getState().startTournament();

    expect(useHorseStore.getState().tournamentStartedAt).toBe(NOW.getTime());
  });

  it.each([
    ["break", { isOnBreak: true }],
    ["discipline advance", { isAwaitingNextDiscipline: true }],
  ])("does not start while waiting for %s", (_description, state) => {
    useHorseStore.setState({
      isStarted: false,
      ...state,
    });
    const before = useHorseStore.getState();

    useHorseStore.getState().startTournament();

    expect(useHorseStore.getState()).toBe(before);
  });

  it("restarts a finished tournament with fresh progress and preserves history", () => {
    const history = [createHistoryEntry()];
    configureTournament({ playersCount: 3 });
    useHorseStore.setState({
      isFinished: true,
      isStarted: false,
      currentDisciplineIndex: 4,
      currentBlindLevelIndex: 2,
      handsCompleted: 3,
      handsTarget: 3,
      disciplineStats: {
        ...createDisciplineStats(),
        holdem: { hands: 3, completedRuns: 1 },
      },
      tournamentHistory: history,
    });

    useHorseStore.getState().startTournament();

    const state = useHorseStore.getState();
    expect(state.isFinished).toBe(false);
    expect(state.isStarted).toBe(true);
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(3);
    expect(state.disciplineStats).toEqual(createDisciplineStats());
    expect(state.tournamentStartedAt).toBe(NOW.getTime());
    expect(state.tournamentPlayersCount).toBe(3);
    expect(state.tournamentHistory).toBe(history);
  });

  it("counts hands for the active discipline and waits at the hand target", () => {
    configureTournament({ playersCount: 2 });
    useHorseStore.getState().startTournament();

    useHorseStore.getState().completeHand();
    expect(useHorseStore.getState().handsCompleted).toBe(1);
    expect(useHorseStore.getState().disciplineStats.holdem.hands).toBe(1);
    expect(useHorseStore.getState().isAwaitingNextDiscipline).toBe(false);

    useHorseStore.getState().completeHand();
    expect(useHorseStore.getState().handsCompleted).toBe(2);
    expect(useHorseStore.getState().disciplineStats.holdem.hands).toBe(2);
    expect(useHorseStore.getState().isAwaitingNextDiscipline).toBe(true);

    useHorseStore.getState().completeHand();
    expect(useHorseStore.getState().handsCompleted).toBe(2);
    expect(useHorseStore.getState().disciplineStats.holdem.hands).toBe(2);
  });

  it.each([
    ["not started", { isStarted: false }],
    ["on a break", { isStarted: false, isOnBreak: true }],
    ["finished", { isStarted: false, isFinished: true }],
    [
      "waiting for the next discipline",
      { isStarted: true, isAwaitingNextDiscipline: true },
    ],
  ])("does not complete a hand when %s", (_description, state) => {
    useHorseStore.setState(state);
    const before = useHorseStore.getState();

    useHorseStore.getState().completeHand();

    expect(useHorseStore.getState()).toBe(before);
  });

  it.each([
    ["not awaiting", { isStarted: true, isAwaitingNextDiscipline: false }],
    ["not started", { isStarted: false, isAwaitingNextDiscipline: true }],
    [
      "on a break",
      { isStarted: true, isAwaitingNextDiscipline: true, isOnBreak: true },
    ],
    [
      "finished",
      { isStarted: true, isAwaitingNextDiscipline: true, isFinished: true },
    ],
  ])("does not advance a discipline when %s", (_description, state) => {
    useHorseStore.setState(state);
    const before = useHorseStore.getState();

    useHorseStore.getState().advanceDiscipline();

    expect(useHorseStore.getState()).toBe(before);
  });

  it("advances from Hold'em to Omaha and applies the latest player count", () => {
    configureTournament({ playersCount: 3 });
    useHorseStore.setState({ handsTarget: 2, isStarted: true });
    useHorseStore.getState().completeHand();
    useHorseStore.getState().completeHand();

    useHorseStore.getState().setPlayersCount(5);
    useHorseStore.getState().advanceDiscipline();

    const state = useHorseStore.getState();
    expect(state.currentDisciplineIndex).toBe(1);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(5);
    expect(state.isAwaitingNextDiscipline).toBe(false);
    expect(state.disciplineStats.holdem).toEqual({
      hands: 2,
      completedRuns: 1,
    });
  });
});

describe("useHorseStore — cycles and blind levels", () => {
  it("keeps the fixed cash-game limit and rotates H.O.R.S.E. disciplines indefinitely", () => {
    const initialSmallBetLevels = [
      ...useHorseStore.getState().config.smallBetLevels,
    ];
    useHorseStore.getState().setMode("cash");
    useHorseStore.getState().setPlayersCount(2);
    useHorseStore.getState().setCyclesPerBlindLevel(3);
    useHorseStore.getState().setCashSmallBet(10);
    useHorseStore.getState().startTournament();

    for (let cycle = 0; cycle < 3; cycle += 1) {
      completeCycle();
      const state = useHorseStore.getState();
      expect(state.mode).toBe("cash");
      expect(state.currentDisciplineIndex).toBe(0);
      expect(state.currentBlindLevelIndex).toBe(0);
      expect(state.config.cashSmallBet).toBe(10);
      expect(state.config.smallBetLevels).toEqual(initialSmallBetLevels);
      expect(state.isStarted).toBe(true);
      expect(state.isFinished).toBe(false);
      expect(state.isOnBreak).toBe(false);
    }
  });

  it("starts a new H.O.R.S.E. cycle at the same blind level when more cycles are required", () => {
    configureTournament({ cyclesPerBlindLevel: 2, smallBetLevels: [2] });
    useHorseStore.getState().startTournament();

    completeCycle();

    const state = useHorseStore.getState();
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(1);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(2);
    expect(state.isStarted).toBe(true);
    expect(state.isFinished).toBe(false);
    expect(state.disciplineStats.studHiLo).toEqual({
      hands: 2,
      completedRuns: 1,
    });
  });

  it("moves to the next Small Bet level after all required cycles without a break", () => {
    configureTournament({
      cyclesPerBlindLevel: 1,
      breakEveryLevels: 0,
      smallBetLevels: [2, 4],
    });
    useHorseStore.getState().startTournament();

    completeCycle();

    const state = useHorseStore.getState();
    expect(state.currentBlindLevelIndex).toBe(1);
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(0);
    expect(state.isStarted).toBe(true);
    expect(state.isOnBreak).toBe(false);
    expect(state.isFinished).toBe(false);
  });

  it("continues on the final Small Bet level until the participant ledger finishes the tournament", () => {
    configureTournament({
      playersCount: 2,
      cyclesPerBlindLevel: 2,
      smallBetLevels: [2],
    });
    useHorseStore.getState().startTournament();
    completeCycle();

    let state = useHorseStore.getState();
    expect(state.isFinished).toBe(false);
    expect(state.isStarted).toBe(true);
    expect(state.isAwaitingNextDiscipline).toBe(false);
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(1);

    completeCycle();
    state = useHorseStore.getState();
    expect(state.isFinished).toBe(false);
    expect(state.isStarted).toBe(true);
    expect(state.isAwaitingNextDiscipline).toBe(false);
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(2);
    expect(state.disciplineStats.holdem).toEqual({
      hands: 4,
      completedRuns: 2,
    });
    expect(state.disciplineStats.studHiLo).toEqual({
      hands: 4,
      completedRuns: 2,
    });
  });
});

describe("useHorseStore — breaks", () => {
  it("starts a timed break after the configured completed blind level", () => {
    configureTournament({
      breakEveryLevels: 1,
      breakDurationMinutes: 7,
      smallBetLevels: [2, 4],
    });
    useHorseStore.getState().startTournament();

    completeCycle();

    const state = useHorseStore.getState();
    expect(state.isOnBreak).toBe(true);
    expect(state.isStarted).toBe(false);
    expect(state.breakEndsAt).toBe(NOW.getTime() + 7 * 60_000);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(2);
    expect(state.isAwaitingNextDiscipline).toBe(false);
  });

  it("does nothing when continue is requested outside a break", () => {
    const before = useHorseStore.getState();

    useHorseStore.getState().continueFromBreak();

    expect(useHorseStore.getState()).toBe(before);
  });

  it("continues from a break at the next blind level and clears its deadline", () => {
    configureTournament({
      breakEveryLevels: 1,
      smallBetLevels: [2, 4],
    });
    useHorseStore.getState().startTournament();
    completeCycle();

    useHorseStore.getState().continueFromBreak();

    const state = useHorseStore.getState();
    expect(state.currentBlindLevelIndex).toBe(1);
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(2);
    expect(state.isOnBreak).toBe(false);
    expect(state.breakEndsAt).toBeNull();
    expect(state.isStarted).toBe(true);
    expect(state.isAwaitingNextDiscipline).toBe(false);
  });
});

describe("useHorseStore — history, reset and persistence", () => {
  it("records the completed tournament with duration, player snapshot and discipline statistics", () => {
    configureTournament({
      playersCount: 2,
      cyclesPerBlindLevel: 1,
      smallBetLevels: [2],
    });
    useHorseStore.getState().startTournament();
    vi.setSystemTime(new Date(NOW.getTime() + 125_000));

    completeCycle();
    useHorseStore.getState().setTournamentSessionId("horse-session-1");
    useHorseStore.getState().finishTournament();

    const state = useHorseStore.getState();
    const entry = state.tournamentHistory[0];
    expect(state.isFinished).toBe(true);
    expect(state.isStarted).toBe(false);
    expect(state.tournamentHistory).toHaveLength(1);
    expect(entry).toMatchObject({
      id: `${NOW.getTime() + 125_000}-${NOW.getTime()}`,
      sessionId: "horse-session-1",
      startedAt: NOW.getTime(),
      completedAt: NOW.getTime() + 125_000,
      durationMs: 125_000,
      presetId: "tournament",
      presetName: "Турнирная структура",
      playersCountAtStart: 2,
      cyclesPerBlindLevel: 1,
      smallBetLevels: [2],
      totalHands: 10,
      disciplineStats: {
        holdem: { hands: 2, completedRuns: 1 },
        omahaHiLo: { hands: 2, completedRuns: 1 },
        razz: { hands: 2, completedRuns: 1 },
        stud: { hands: 2, completedRuns: 1 },
        studHiLo: { hands: 2, completedRuns: 1 },
      },
    });
  });

  it("does not duplicate history when a completed linked session is restored", () => {
    configureTournament({ playersCount: 2, smallBetLevels: [2] });
    useHorseStore.getState().setTournamentSessionId("horse-session-1");
    useHorseStore.getState().startTournament();
    useHorseStore.getState().finishTournament();

    useHorseStore.getState().setMode("cash");
    useHorseStore.getState().setMode("tournament");
    useHorseStore.getState().finishTournament();

    const state = useHorseStore.getState();
    expect(state.isFinished).toBe(true);
    expect(state.tournamentHistory).toHaveLength(1);
    expect(state.tournamentHistory[0].sessionId).toBe("horse-session-1");
  });

  it("caps tournament history at the 20 most recent entries", () => {
    const oldHistory = Array.from({ length: 20 }, (_, index) =>
      createHistoryEntry(index),
    );
    configureTournament({ smallBetLevels: [2] });
    useHorseStore.setState({ tournamentHistory: oldHistory });
    useHorseStore.getState().startTournament();

    completeCycle();
    useHorseStore.getState().finishTournament();

    const history = useHorseStore.getState().tournamentHistory;
    expect(history).toHaveLength(20);
    expect(history[0].id).not.toBe("history-0");
    expect(history[1]).toEqual(oldHistory[0]);
    expect(history[19]).toEqual(oldHistory[18]);
  });

  it("resets tournament progress while preserving settings and history", () => {
    const history = [createHistoryEntry()];
    const config = configureTournament({ playersCount: 5 });
    useHorseStore.setState({
      currentDisciplineIndex: 3,
      currentBlindLevelIndex: 1,
      completedCyclesAtBlindLevel: 1,
      handsCompleted: 2,
      handsTarget: 5,
      isStarted: true,
      isOnBreak: true,
      breakEndsAt: NOW.getTime() + 60_000,
      tournamentStartedAt: NOW.getTime() - 10_000,
      tournamentPlayersCount: 5,
      isAwaitingNextDiscipline: true,
      isFinished: false,
      tournamentHistory: history,
    });

    useHorseStore.getState().resetTournament();

    const state = useHorseStore.getState();
    expect(state.config).toEqual(config);
    expect(state.activePresetId).toBe("custom");
    expect(state.currentDisciplineIndex).toBe(0);
    expect(state.currentBlindLevelIndex).toBe(0);
    expect(state.completedCyclesAtBlindLevel).toBe(0);
    expect(state.handsCompleted).toBe(0);
    expect(state.handsTarget).toBe(5);
    expect(state.isAwaitingNextDiscipline).toBe(false);
    expect(state.isStarted).toBe(false);
    expect(state.isOnBreak).toBe(false);
    expect(state.breakEndsAt).toBeNull();
    expect(state.tournamentStartedAt).toBeNull();
    expect(state.tournamentPlayersCount).toBeNull();
    expect(state.disciplineStats).toEqual(createDisciplineStats());
    expect(state.isFinished).toBe(false);
    expect(state.tournamentHistory).toBe(history);
  });

  it("updates the hydration flag", () => {
    useHorseStore.getState().setHasHydrated(true);
    expect(useHorseStore.getState()._hasHydrated).toBe(true);

    useHorseStore.getState().setHasHydrated(false);
    expect(useHorseStore.getState()._hasHydrated).toBe(false);
  });

  it("persists tournament progress and history but not hydration state or actions", () => {
    configureTournament({ playersCount: 6 });
    useHorseStore.getState().startTournament();

    expect(persistStorageMock.setItem).toHaveBeenLastCalledWith(
      "horse-mode",
      expect.objectContaining({
        version: 6,
        state: expect.objectContaining({
          mode: "tournament",
          tournamentSessionId: null,
          config: expect.objectContaining({ playersCount: 6 }),
          activePresetId: "custom",
          currentDisciplineIndex: 0,
          currentBlindLevelIndex: 0,
          completedCyclesAtBlindLevel: 0,
          handsCompleted: 0,
          handsTarget: 6,
          isAwaitingNextDiscipline: false,
          isStarted: true,
          isOnBreak: false,
          breakEndsAt: null,
          tournamentStartedAt: NOW.getTime(),
          tournamentPlayersCount: 6,
          disciplineStats: createDisciplineStats(),
          tournamentHistory: [],
          isFinished: false,
        }),
      }),
    );

    const saved = persistStorageMock.setItem.mock.calls.at(-1)?.[1] as {
      state: Record<string, unknown>;
    };
    expect(saved.state._hasHydrated).toBeUndefined();
    expect(saved.state.startTournament).toBeUndefined();
    expect(persistStorageMock.getItem).not.toHaveBeenCalled();
  });

  it("preserves the history when a new preset is selected after a completion", () => {
    const history = [createHistoryEntry()];
    useHorseStore.setState({ tournamentHistory: history });

    useHorseStore.getState().selectPreset("hyper");

    expect(useHorseStore.getState().tournamentHistory).toBe(history);
    expect(useHorseStore.getState().activePresetId).toBe("hyper");
    expect(useHorseStore.getState().isStarted).toBe(false);
  });
});
