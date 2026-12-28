export type HorseGameMode = "cash" | "tournament";

export type HorseDiscipline =
  "holdem" | "omahaHiLo" | "razz" | "stud" | "studHiLo";

export interface HorseConfig {
  /** Fixed Small Bet used only in cash-game mode. */
  cashSmallBet: number;
  /** Number of players. Applied when the next discipline begins. */
  playersCount: number;
  /** Bring-in as a percentage of Small Bet in Razz and Stud disciplines. */
  bringInPercent: number;
  /** Number of complete H.O.R.S.E. rotations at one Small Bet level. */
  cyclesPerBlindLevel: number;
  /** Insert a manual break after this many completed blind levels; 0 disables breaks. */
  breakEveryLevels: number;
  /** Duration of each break in minutes. */
  breakDurationMinutes: number;
  /** Ordered Small Bet values. Each value represents one blind level. */
  smallBetLevels: number[];
}

export interface HorsePreset {
  id: string;
  name: string;
  description: string;
  config: HorseConfig;
}

export interface HorseDisciplineStat {
  hands: number;
  completedRuns: number;
}

export type HorseDisciplineStats = Record<HorseDiscipline, HorseDisciplineStat>;

export interface HorseTournamentHistoryEntry {
  id: string;
  /** HORSE tournament session that produced this history entry. */
  sessionId?: string;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  presetId: string;
  presetName: string;
  playersCountAtStart: number;
  cyclesPerBlindLevel: number;
  smallBetLevels: number[];
  totalHands: number;
  disciplineStats: HorseDisciplineStats;
}

export interface HorseStore {
  mode: HorseGameMode;
  tournamentSessionId: string | null;
  config: HorseConfig;
  activePresetId: string;
  currentDisciplineIndex: number;
  currentBlindLevelIndex: number;
  completedCyclesAtBlindLevel: number;
  handsCompleted: number;
  /** Snapshot of playersCount taken when the current discipline begins. */
  handsTarget: number;
  /** The current discipline is complete and awaits an explicit advance. */
  isAwaitingNextDiscipline: boolean;
  isStarted: boolean;
  isOnBreak: boolean;
  /** Absolute timestamp when the current break should end. */
  breakEndsAt: number | null;
  /** Timestamp when the current tournament session began. */
  tournamentStartedAt: number | null;
  /** Player count at the start of the current tournament. */
  tournamentPlayersCount: number | null;
  /** Per-discipline counters for the current tournament. */
  disciplineStats: HorseDisciplineStats;
  /** Most recently completed tournament records, newest first. */
  tournamentHistory: HorseTournamentHistoryEntry[];
  isFinished: boolean;
  _hasHydrated: boolean;

  setMode: (mode: HorseGameMode) => void;
  setTournamentSessionId: (sessionId: string | null) => void;
  setCashSmallBet: (value: number) => void;
  selectPreset: (presetId: string) => void;
  setPlayersCount: (count: number) => void;
  setBringInPercent: (percent: number) => void;
  setCyclesPerBlindLevel: (count: number) => void;
  setBreakEveryLevels: (count: number) => void;
  setBreakDurationMinutes: (minutes: number) => void;
  applySmallBetLevels: (levels: number[]) => void;
  startTournament: () => void;
  completeHand: () => void;
  advanceDiscipline: () => void;
  continueFromBreak: () => void;
  finishTournament: () => void;
  resumeTournament: () => void;
  resetTournament: () => void;
  setHasHydrated: (value: boolean) => void;
}
