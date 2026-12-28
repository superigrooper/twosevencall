import { describe, expect, it } from "vitest";
import { defaultHorsePresets } from "@/db/horsePresets";
import type {
  HorseConfig,
  HorseDisciplineStats,
  HorseTournamentHistoryEntry,
} from "@/types/horse";
import migrateHorseStore from "./migrateHorseStore";

function createConfig(): HorseConfig {
  return {
    cashSmallBet: 10,
    playersCount: 3,
    bringInPercent: 40,
    cyclesPerBlindLevel: 2,
    breakEveryLevels: 3,
    breakDurationMinutes: 7,
    smallBetLevels: [4, 8, 16],
  };
}

function createStats(): HorseDisciplineStats {
  return {
    holdem: { hands: 2, completedRuns: 1 },
    omahaHiLo: { hands: 2, completedRuns: 1 },
    razz: { hands: 2, completedRuns: 1 },
    stud: { hands: 2, completedRuns: 1 },
    studHiLo: { hands: 2, completedRuns: 1 },
  };
}

function createHistoryEntry(): HorseTournamentHistoryEntry {
  return {
    id: "history-1",
    startedAt: 100_000,
    completedAt: 700_000,
    durationMs: 600_000,
    presetId: "custom",
    presetName: "Пользовательская структура",
    playersCountAtStart: 3,
    cyclesPerBlindLevel: 2,
    smallBetLevels: [4, 8, 16],
    totalHands: 10,
    disciplineStats: createStats(),
  };
}

describe("migrateHorseStore", () => {
  it("preserves settings, active tournament progress, statistics and history", () => {
    const config = createConfig();
    const disciplineStats = createStats();
    const historyEntry = createHistoryEntry();

    const migrated = migrateHorseStore(
      {
        config,
        activePresetId: "custom",
        currentDisciplineIndex: 2,
        currentBlindLevelIndex: 1,
        completedCyclesAtBlindLevel: 1,
        handsCompleted: 1,
        handsTarget: 3,
        isAwaitingNextDiscipline: false,
        isStarted: true,
        isOnBreak: false,
        breakEndsAt: null,
        tournamentStartedAt: 50_000,
        tournamentPlayersCount: 3,
        disciplineStats,
        tournamentHistory: [historyEntry],
        isFinished: false,
      },
      999_999,
    );

    expect(migrated).toEqual({
      mode: "tournament",
      tournamentSessionId: null,
      config,
      activePresetId: "custom",
      currentDisciplineIndex: 2,
      currentBlindLevelIndex: 1,
      completedCyclesAtBlindLevel: 1,
      handsCompleted: 1,
      handsTarget: 3,
      isAwaitingNextDiscipline: false,
      isStarted: true,
      isOnBreak: false,
      breakEndsAt: null,
      tournamentStartedAt: 50_000,
      tournamentPlayersCount: 3,
      disciplineStats,
      tournamentHistory: [historyEntry],
      isFinished: false,
    });
  });

  it("fills partial settings and statistics and creates a missing break deadline", () => {
    const migrated = migrateHorseStore(
      {
        config: {
          playersCount: 3,
          breakDurationMinutes: 7,
          smallBetLevels: [4, 8],
        },
        isOnBreak: true,
        isStarted: false,
        disciplineStats: {
          holdem: { hands: 5, completedRuns: 2 },
        },
      },
      100_000,
    );

    expect(migrated.config).toEqual({
      ...defaultHorsePresets[0].config,
      playersCount: 3,
      breakDurationMinutes: 7,
      smallBetLevels: [4, 8],
    });
    expect(migrated.breakEndsAt).toBe(520_000);
    expect(migrated.tournamentStartedAt).toBe(100_000);
    expect(migrated.tournamentPlayersCount).toBe(3);
    expect(migrated.disciplineStats).toEqual({
      holdem: { hands: 5, completedRuns: 2 },
      omahaHiLo: { hands: 0, completedRuns: 0 },
      razz: { hands: 0, completedRuns: 0 },
      stud: { hands: 0, completedRuns: 0 },
      studHiLo: { hands: 0, completedRuns: 0 },
    });
    expect(migrated.tournamentHistory).toEqual([]);
  });

  it("keeps valid history entries and skips malformed entries", () => {
    const historyEntry = createHistoryEntry();
    const migrated = migrateHorseStore({
      tournamentHistory: [
        historyEntry,
        null,
        { id: "broken", totalHands: "many" },
      ],
    });

    expect(migrated.tournamentHistory).toEqual([historyEntry]);
  });

  it("recovers safely from null and malformed persisted data", () => {
    expect(() => migrateHorseStore(null, 123)).not.toThrow();
    const migrated = migrateHorseStore(
      {
        config: {
          playersCount: "three",
          bringInPercent: 150,
          smallBetLevels: "not-an-array",
        },
        isStarted: "yes",
        isOnBreak: "yes",
        handsCompleted: -1,
        disciplineStats: {
          holdem: { hands: "many", completedRuns: -2 },
        },
        tournamentHistory: "not-an-array",
      },
      123,
    );

    expect(migrated.mode).toBe("tournament");
    expect(migrated.config).toEqual(defaultHorsePresets[0].config);
    expect(migrated.isStarted).toBe(false);
    expect(migrated.isOnBreak).toBe(false);
    expect(migrated.handsCompleted).toBe(0);
    expect(migrated.disciplineStats).toEqual({
      holdem: { hands: 0, completedRuns: 0 },
      omahaHiLo: { hands: 0, completedRuns: 0 },
      razz: { hands: 0, completedRuns: 0 },
      stud: { hands: 0, completedRuns: 0 },
      studHiLo: { hands: 0, completedRuns: 0 },
    });
    expect(migrated.tournamentHistory).toEqual([]);
  });
});
