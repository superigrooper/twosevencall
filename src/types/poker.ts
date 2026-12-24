export type Theme = "navy" | "light";
export type Tab = "combinations" | "charts" | "dictionary";

export type AnteMode = "standard" | "bb";

export type BlindProgressionMode =
  "standard" | "increment" | "percentage" | "multiplier";

export interface BlindLadderContinuation {
  multiplier: number;
  roundTo: number;
}

/** Шаги хранятся как коэффициенты относительно referenceBB. */
export interface BlindLadder {
  id: string;
  name: string;
  referenceBB: number;
  steps: number[];
  continuation?: BlindLadderContinuation;
}

export type SmallBlindRule =
  | { mode: "half"; specialCases?: Record<number, number> }
  | { mode: "ratio"; value: number; specialCases?: Record<number, number> };

export type AnteRule =
  { mode: "none" } | { mode: "bb" } | { mode: "percent"; value: number };

export interface BlindRules {
  sb: SmallBlindRule;
  ante: AnteRule;
  anteStartBB: number;
}

export interface StructureLevelOverride {
  sb?: number;
  bb?: number;
  ante?: number;
  duration?: number;
  labelText?: string;
}

export interface StructureBreakSpec {
  id: string;
  afterLevelId: string | null;
  duration: number;
  labelText: string;
}

/**
 * Persisted description of a blind structure. TournamentRow[] is a rendered
 * snapshot; this specification keeps the generation inputs and manual edits.
 */
export interface StructureSpec {
  schemaVersion: 1;
  ladderId: string;
  startBB: number;
  allowCustomStart: boolean;
  levelDuration: number;
  progression: BlindGenerationRule;
  levelIds: string[];
  breaks: StructureBreakSpec[];
  rules: BlindRules;
  overrides: Record<string, StructureLevelOverride>;
}

export interface BlindGenerationRule {
  mode: BlindProgressionMode;
  levelCount: number;
  value: number;
  roundTo: number;
}

export const DEFAULT_BLIND_GENERATION_RULE: BlindGenerationRule = {
  mode: "standard",
  levelCount: 45,
  value: 50,
  roundTo: 1,
};

export interface TournamentConfig {
  startBB: number;
  levelDuration: number;
  useAnte: boolean;
  anteMode: AnteMode;
  anteStartBB: number;
  breakEvery: number;
  breakDuration: number;
  warningTime: number;
}

export interface TournamentRow {
  isBreak: boolean;
  levelNum: number | "—";
  labelText: string;
  sb: number | "—";
  bb: number | "—";
  ante: number | "—";
  duration: number;
}

export interface Preset {
  id: string;
  name: string;
  config: TournamentConfig;
}

export interface SavedTournamentPreset {
  id: string;
  name: string;
  config: TournamentConfig;
  grid: TournamentRow[];
  customBlindValues: boolean;
  generationRule: BlindGenerationRule;
  structureSpec?: StructureSpec;
}

export interface UseTimerOptions {
  secondsLeft: number;
  isPaused: boolean;
  /** Changes whenever the active tournament row changes. */
  timerKey: number;
  /** Timestamp of the latest persisted secondsLeft update. */
  timerUpdatedAt: number;
  onTick: (seconds: number) => void;
  onComplete: () => void;
}

export interface PokerState {
  config: TournamentConfig;
  presets: Preset[];
  customPresets: SavedTournamentPreset[];
  customBlindValues: boolean;
  activePresetId: string;
  grid: TournamentRow[];
  isCustomGrid: boolean;
  currentIndex: number;
  secondsLeft: number;
  isPaused: boolean;
  timerUpdatedAt: number;
  theme: Theme;
  _hasHydrated: boolean;
  /** User selected a theme before persisted state finished hydrating. */
  _themeSelectedManually: boolean;

  setConfigValue: <K extends keyof TournamentConfig>(
    key: K,
    value: TournamentConfig[K],
  ) => void;
  setEditorSettings: (
    config: TournamentConfig,
    customBlindValues: boolean,
  ) => void;
  selectPreset: (presetId: string) => void;
  saveUserPreset: (
    name: string,
    grid: TournamentRow[],
    config?: TournamentConfig,
    customBlindValues?: boolean,
    generationRule?: BlindGenerationRule,
    structureSpec?: StructureSpec,
  ) => void;
  selectUserPreset: (presetId: string) => void;
  renameUserPreset: (presetId: string, name: string) => void;
  deleteUserPreset: (presetId: string) => void;
  setCustomBlindValues: (enabled: boolean) => void;
  buildTournament: () => void;
  setIsPaused: (paused: boolean) => void;
  restoreTimerState: () => void;
  setSecondsLeft: (seconds: number | ((prev: number) => number)) => void;
  nextLevel: (auto?: boolean) => void;
  previousLevel: () => void;
  saveCustomGrid: (grid: TournamentRow[]) => void;
  insertCustomRow: (index: number, isBreak: boolean) => void;
  removeCustomRow: (index: number) => void;
  updateCustomRow: (index: number, fields: Partial<TournamentRow>) => void;
  resetCustomGrid: () => void;
  setTheme: (theme: Theme) => void;
  setHasHydrated: (state: boolean) => void;
}

export interface Navigation {
  title: string;
  desc: string;
  path: string;
  color: string;
}

export interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  blindScale?: boolean;
  customValues?: boolean;
  onChange: (value: number) => void;
}
