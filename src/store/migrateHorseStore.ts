import { defaultHorsePresets } from "@/db/horsePresets";
import type {
  HorseConfig,
  HorseDisciplineStat,
  HorseDisciplineStats,
  HorseStore,
  HorseTournamentHistoryEntry,
} from "@/types/horse";

const DEFAULT_PRESET = defaultHorsePresets[0];
const MAX_HISTORY_ENTRIES = 20;
const DISCIPLINE_IDS = [
  "holdem",
  "omahaHiLo",
  "razz",
  "stud",
  "studHiLo",
] as const;

type MigratedHorseState = Pick<
  HorseStore,
  | "mode"
  | "tournamentSessionId"
  | "config"
  | "activePresetId"
  | "currentDisciplineIndex"
  | "currentBlindLevelIndex"
  | "completedCyclesAtBlindLevel"
  | "handsCompleted"
  | "handsTarget"
  | "isAwaitingNextDiscipline"
  | "isStarted"
  | "isOnBreak"
  | "breakEndsAt"
  | "tournamentStartedAt"
  | "tournamentPlayersCount"
  | "disciplineStats"
  | "tournamentHistory"
  | "isFinished"
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonNegativeInteger(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : fallback;
}

function boundedInteger(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : fallback;
}

function isValidSmallBetLevels(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (level, index) =>
        typeof level === "number" &&
        Number.isSafeInteger(level) &&
        level > 0 &&
        Number.isSafeInteger(level * 2) &&
        (index === 0 || level > value[index - 1]),
    )
  );
}

function normalizeHorseConfig(value: unknown): HorseConfig {
  const persisted = isRecord(value) ? value : {};
  const defaults = DEFAULT_PRESET.config;

  return {
    cashSmallBet: boundedInteger(
      persisted.cashSmallBet,
      1,
      1_000_000_000,
      2,
    ),
    playersCount: boundedInteger(
      persisted.playersCount,
      2,
      10,
      defaults.playersCount,
    ),
    bringInPercent: boundedInteger(
      persisted.bringInPercent,
      1,
      99,
      defaults.bringInPercent,
    ),
    cyclesPerBlindLevel: boundedInteger(
      persisted.cyclesPerBlindLevel,
      1,
      10,
      defaults.cyclesPerBlindLevel,
    ),
    breakEveryLevels: boundedInteger(
      persisted.breakEveryLevels,
      0,
      50,
      defaults.breakEveryLevels,
    ),
    breakDurationMinutes: boundedInteger(
      persisted.breakDurationMinutes,
      1,
      60,
      defaults.breakDurationMinutes,
    ),
    smallBetLevels: isValidSmallBetLevels(persisted.smallBetLevels)
      ? [...persisted.smallBetLevels]
      : [...defaults.smallBetLevels],
  };
}

function normalizeDisciplineStat(value: unknown): HorseDisciplineStat {
  const persisted = isRecord(value) ? value : {};
  return {
    hands: nonNegativeInteger(persisted.hands),
    completedRuns: nonNegativeInteger(persisted.completedRuns),
  };
}

function normalizeDisciplineStats(value: unknown): HorseDisciplineStats {
  const persisted = isRecord(value) ? value : {};
  return {
    holdem: normalizeDisciplineStat(persisted.holdem),
    omahaHiLo: normalizeDisciplineStat(persisted.omahaHiLo),
    razz: normalizeDisciplineStat(persisted.razz),
    stud: normalizeDisciplineStat(persisted.stud),
    studHiLo: normalizeDisciplineStat(persisted.studHiLo),
  };
}

function normalizeHistoryEntry(
  value: unknown,
): HorseTournamentHistoryEntry | null {
  if (!isRecord(value)) return null;

  const levels = value.smallBetLevels;
  if (
    typeof value.id !== "string" ||
    typeof value.presetId !== "string" ||
    typeof value.presetName !== "string" ||
    (value.sessionId !== undefined && typeof value.sessionId !== "string") ||
    !isFiniteNumber(value.startedAt) ||
    !isFiniteNumber(value.completedAt) ||
    !isFiniteNumber(value.durationMs) ||
    value.durationMs < 0 ||
    !Number.isSafeInteger(value.playersCountAtStart) ||
    (value.playersCountAtStart as number) < 2 ||
    (value.playersCountAtStart as number) > 10 ||
    !Number.isSafeInteger(value.cyclesPerBlindLevel) ||
    (value.cyclesPerBlindLevel as number) < 1 ||
    !isValidSmallBetLevels(levels) ||
    !Number.isSafeInteger(value.totalHands) ||
    (value.totalHands as number) < 0
  ) {
    return null;
  }

  return {
    id: value.id,
    ...(typeof value.sessionId === "string" && value.sessionId.trim()
      ? { sessionId: value.sessionId.trim() }
      : {}),
    startedAt: value.startedAt,
    completedAt: value.completedAt,
    durationMs: value.durationMs,
    presetId: value.presetId,
    presetName: value.presetName,
    playersCountAtStart: value.playersCountAtStart as number,
    cyclesPerBlindLevel: value.cyclesPerBlindLevel as number,
    smallBetLevels: [...levels],
    totalHands: value.totalHands as number,
    disciplineStats: normalizeDisciplineStats(value.disciplineStats),
  };
}

function normalizeTournamentHistory(
  value: unknown,
): HorseTournamentHistoryEntry[] {
  if (!Array.isArray(value)) return [];

  return value
    .map(normalizeHistoryEntry)
    .filter((entry): entry is HorseTournamentHistoryEntry => entry !== null)
    .slice(0, MAX_HISTORY_ENTRIES);
}

export default function migrateHorseStore(
  persistedState: unknown,
  now = Date.now(),
): MigratedHorseState {
  const persisted = isRecord(persistedState) ? persistedState : {};
  const config = normalizeHorseConfig(persisted.config);

  const isStarted =
    typeof persisted.isStarted === "boolean" ? persisted.isStarted : false;
  const isOnBreak =
    typeof persisted.isOnBreak === "boolean" ? persisted.isOnBreak : false;
  const isFinished =
    typeof persisted.isFinished === "boolean" ? persisted.isFinished : false;

  const handsTarget = boundedInteger(
    persisted.handsTarget,
    2,
    10,
    config.playersCount,
  );
  const handsCompleted = Math.min(
    handsTarget,
    nonNegativeInteger(persisted.handsCompleted),
  );
  const currentDisciplineIndex = boundedInteger(
    persisted.currentDisciplineIndex,
    0,
    DISCIPLINE_IDS.length - 1,
    0,
  );
  const currentBlindLevelIndex = boundedInteger(
    persisted.currentBlindLevelIndex,
    0,
    config.smallBetLevels.length - 1,
    0,
  );
  const hasTournamentProgress = isStarted || isOnBreak || handsCompleted > 0;

  return {
    mode: persisted.mode === "cash" ? "cash" : "tournament",
    tournamentSessionId:
      typeof persisted.tournamentSessionId === "string" && persisted.tournamentSessionId.trim()
        ? persisted.tournamentSessionId.trim()
        : null,
    config,
    activePresetId:
      typeof persisted.activePresetId === "string"
        ? persisted.activePresetId
        : DEFAULT_PRESET.id,
    currentDisciplineIndex,
    currentBlindLevelIndex,
    completedCyclesAtBlindLevel: Math.min(
      config.cyclesPerBlindLevel - 1,
      nonNegativeInteger(persisted.completedCyclesAtBlindLevel),
    ),
    handsCompleted,
    handsTarget,
    isAwaitingNextDiscipline:
      typeof persisted.isAwaitingNextDiscipline === "boolean"
        ? persisted.isAwaitingNextDiscipline
        : handsCompleted >= handsTarget && handsTarget > 0,
    isStarted,
    isOnBreak,
    breakEndsAt: isFiniteNumber(persisted.breakEndsAt)
      ? persisted.breakEndsAt
      : isOnBreak
        ? now + config.breakDurationMinutes * 60_000
        : null,
    tournamentStartedAt: isFiniteNumber(persisted.tournamentStartedAt)
      ? persisted.tournamentStartedAt
      : hasTournamentProgress
        ? now
        : null,
    tournamentPlayersCount:
      boundedInteger(
        persisted.tournamentPlayersCount,
        2,
        10,
        hasTournamentProgress ? config.playersCount : 0,
      ) || null,
    disciplineStats: normalizeDisciplineStats(persisted.disciplineStats),
    tournamentHistory: normalizeTournamentHistory(persisted.tournamentHistory),
    isFinished,
  };
}
