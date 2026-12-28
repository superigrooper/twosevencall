import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import type {
  BlindGenerationRule,
  StructureSpec,
  TournamentConfig,
  TournamentRow,
} from "@/types/poker";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export type PayoutProfileId =
  "home" | "standard" | "flat" | "top-heavy" | "custom";

export interface PayoutRow {
  place: number;
  percentage: number;
}

export type TournamentStatus = "draft" | "running" | "completed";
export type TournamentGameType = "standard" | "horse";
export type TournamentParticipantStatus = "active" | "eliminated";
export type TournamentEntryKind = "buy-in" | "rebuy" | "addon";

export interface TournamentEntry {
  id: string;
  kind: TournamentEntryKind;
  /** Amount added to the prize pool. */
  amount: number;
  /** Chips added to the participant's stack by this entry. */
  chips: number;
  /** Level number when the entry was purchased; null before the tournament starts. */
  levelNumber: number | null;
  createdAt: number;
}

export interface TournamentParticipant {
  id: string;
  name: string;
  status: TournamentParticipantStatus;
  entries: TournamentEntry[];
  /** Last known live stack; absent on older sessions until entered manually. */
  currentStack?: number;
  registeredAt: number;
  eliminatedAtLevel: number | null;
  finishPlace: number | null;
}

/** Immutable before/after snapshot for one player's part in a chip transfer. */
export interface TournamentParticipantStackSnapshot {
  participantId: string;
  participantName: string;
  previousStack: number;
  stack: number;
}

export interface TournamentBuyInRules {
  price: number;
  startingStack: number;
}

export interface TournamentEntryRules {
  price: number;
  chips: number;
}

export interface TournamentRebuyRules extends TournamentEntryRules {
  enabled: boolean;
  /** Last level at which a rebuy is allowed; null means no level limit. */
  availableThroughLevel: number | null;
  /** Maximum number of rebuys per participant; null means unlimited. */
  maxPerPlayer: number | null;
}

export interface TournamentAddonRules extends TournamentEntryRules {
  enabled: boolean;
  /** Add-on is available only in the break immediately after this level. */
  availableDuringBreakAfterLevel: number | null;
}

export interface TournamentLateRegistrationRules {
  enabled: boolean;
  /** Last level at which a new participant may register; null means no level limit. */
  availableThroughLevel: number | null;
}

export interface TournamentBlindStructure {
  config: TournamentConfig;
  customBlindValues: boolean;
  generationRule: BlindGenerationRule;
  /** Canonical structure description; rows remain a runtime snapshot. */
  spec: StructureSpec;
  rows: TournamentRow[];
}

export interface TournamentPayoutSettings {
  profile: PayoutProfileId;
  auto: boolean;
  rows: PayoutRow[];
}

/** All rules that define how a tournament is intended to run. */
export interface TournamentSettings {
  buyIn: TournamentBuyInRules;
  rebuy: TournamentRebuyRules;
  addon: TournamentAddonRules;
  lateRegistration: TournamentLateRegistrationRules;
  blindStructure: TournamentBlindStructure;
  payouts: TournamentPayoutSettings;
}

export interface TournamentTimerState {
  currentRowIndex: number;
  secondsRemaining: number;
  isPaused: boolean;
  /** Epoch timestamp used to recover the timer after a reload. */
  updatedAt: number;
}

export interface TournamentIcmPayout {
  participantId: string;
  amount: number;
}

export interface TournamentIcmStackOverride {
  participantId: string;
  stack: number;
}

export interface TournamentIcmSettlement {
  type: "icm";
  settledAt: number;
  totalPayout: number;
  payouts: TournamentIcmPayout[];
  /** Exact stacks used for the deal; absent on legacy settlements. */
  stacks?: TournamentIcmStackOverride[];
}

export interface TournamentParticipantPlacementSnapshot {
  participantId: string;
  finishPlace: number;
}

/** Full state required to safely reverse a manual or ICM completion. */
export interface TournamentCompletionSnapshot {
  timer: TournamentTimerState;
  participants: TournamentParticipant[];
  /** Previous settlement, or null when the tournament had no ICM deal. */
  icmSettlement: TournamentIcmSettlement | null;
}

export type TournamentEvent =
  | {
      id: string;
      type: "participant-registered";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      /** Name snapshot keeps the event readable if the participant is later removed. */
      participantName?: string;
      entryId?: string;
      registrationSource?: "draft" | "late";
      amount?: number;
      chips?: number;
    }
  | {
      id: string;
      type: "participant-registration-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName: string;
      entryId: string;
      amount: number;
      chips: number;
      undoesEventId: string;
    }
  | {
      id: string;
      type: "participant-removed";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName: string;
      /** Full draft-only snapshot; absent on legacy removal events. */
      participantSnapshot?: TournamentParticipant;
      /** Position in the draft roster before the removal. */
      participantIndex?: number;
    }
  | {
      id: string;
      type: "participant-removal-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName: string;
      undoesEventId: string;
    }
  | {
      id: string;
      type: "participant-renamed";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      previousName: string;
      name: string;
    }
  | {
      id: string;
      type: "participant-rename-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      previousName: string;
      name: string;
      undoesEventId: string;
    }
  | {
      id: string;
      type: "rebuy-purchased" | "addon-purchased";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      entryId: string;
      levelNumber: number | null;
      /** Immutable financial snapshot; optional on legacy records. */
      amount?: number;
      chips?: number;
      participantName?: string;
    }
  | {
      id: string;
      type: "entry-purchase-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName: string;
      entryId: string;
      kind: "rebuy" | "addon";
      levelNumber: number | null;
      amount: number;
      chips: number;
      undoesEventId: string;
    }
  | {
      id: string;
      type: "participant-eliminated";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      levelNumber: number;
      finishPlace: number | null;
      participantName?: string;
      /** Full chip-balance snapshot for the elimination and its redistribution. */
      stackChanges?: TournamentParticipantStackSnapshot[];
    }
  | {
      id: string;
      type: "participant-elimination-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName: string;
      levelNumber: number;
      finishPlace: number;
      undoesEventId: string;
      /** Reverses the stack redistribution recorded by the elimination. */
      stackChanges?: TournamentParticipantStackSnapshot[];
    }
  | {
      id: string;
      type: "participant-reinstated";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName?: string;
      previousEliminatedAtLevel?: number | null;
      previousFinishPlace?: number | null;
      shiftedPlacements?: TournamentParticipantPlacementSnapshot[];
    }
  | {
      id: string;
      type: "participant-reinstatement-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      participantName: string;
      previousEliminatedAtLevel: number | null;
      previousFinishPlace: number | null;
      shiftedPlacements: TournamentParticipantPlacementSnapshot[];
      undoesEventId: string;
    }
  | {
      id: string;
      type: "participant-stack-updated";
      occurredAt: number;
      actor?: TournamentEventActor;
      participantId: string;
      previousStack: number | null;
      stack: number;
      participantName: string;
      /** Full before/after snapshots for every player affected by redistribution. */
      stackChanges?: TournamentParticipantStackSnapshot[];
      /** Links a compensating stack correction to the original immutable event. */
      undoesEventId?: string;
    }
  | {
      id: string;
      type: "timer-paused" | "timer-resumed";
      occurredAt: number;
      actor?: TournamentEventActor;
      rowIndex: number;
      secondsRemaining: number;
      /** Legacy entries omit source and are intentionally not undoable. */
      source?: "manual" | "remote";
      undoesEventId?: string;
    }
  | {
      id: string;
      type: "timer-level-changed";
      occurredAt: number;
      actor?: TournamentEventActor;
      previousRowIndex: number;
      rowIndex: number;
      previousSecondsRemaining: number;
      secondsRemaining: number;
      source: "automatic" | "manual" | "next" | "previous" | "remote";
      /** Links a manual timer rollback to the original immutable event. */
      undoesEventId?: string;
    }
  | {
      id: string;
      type: "timer-adjusted";
      occurredAt: number;
      actor?: TournamentEventActor;
      rowIndex: number;
      previousSecondsRemaining: number;
      secondsRemaining: number;
      /** Links a manual timer rollback to the original immutable event. */
      undoesEventId?: string;
    }
  | {
      id: string;
      type: "timer-finished";
      occurredAt: number;
      actor?: TournamentEventActor;
      rowIndex: number;
    }
  | {
      id: string;
      type: "tournament-renamed";
      occurredAt: number;
      actor?: TournamentEventActor;
      previousName: string;
      name: string;
    }
  | {
      id: string;
      type: "tournament-rename-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      previousName: string;
      name: string;
      undoesEventId: string;
    }
  | {
      id: string;
      type: "tournament-started";
      occurredAt: number;
      actor?: TournamentEventActor;
    }
  | {
      id: string;
      type: "tournament-start-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      undoesEventId: string;
    }
  | {
      id: string;
      type: "tournament-completed";
      occurredAt: number;
      actor?: TournamentEventActor;
      method?: "manual" | "last-player" | "icm";
      /** Before/after stack snapshots when values were corrected for an ICM deal. */
      stackChanges?: TournamentParticipantStackSnapshot[];
      /** Absent on legacy completion events created before snapshots were added. */
      completionSnapshot?: TournamentCompletionSnapshot;
    }
  | {
      id: string;
      type: "tournament-completion-undone";
      occurredAt: number;
      actor?: TournamentEventActor;
      method: "manual" | "icm" | "last-player";
      undoesEventId: string;
    };

/** Reusable setup. It deliberately contains no live player or timer state. */
export interface TournamentTemplate {
  format: "raise-up-tournament-template";
  schemaVersion: 1;
  id: string;
  name: string;
  settings: TournamentSettings;
  createdAt: number;
  updatedAt: number;
}

/** A concrete tournament, including its players, ledger, timer and event history. */
export interface ProcessedTournamentRemoteCommand {
  commandId: string;
  status: "applied" | "rejected";
  message: string | null;
  processedAt: number;
}

export interface TournamentRemoteCommandApplicationResult {
  status: "applied" | "rejected";
  message: string | null;
  duplicate: boolean;
}

export interface TournamentSession {
  format: "raise-up-tournament-session";
  /** HORSE sessions share the participant ledger but stay outside the regular tournament list. */
  gameType?: TournamentGameType;
  schemaVersion: 1;
  id: string;
  templateId: string | null;
  name: string;
  status: TournamentStatus;
  settings: TournamentSettings;
  participants: TournamentParticipant[];
  timer: TournamentTimerState;
  events: TournamentEvent[];
  /** Durable idempotency ledger for commands received from the mobile remote. */
  processedRemoteCommands?: ProcessedTournamentRemoteCommand[];
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  completedAt: number | null;
  /** Present when the remaining players agreed to settle the tournament by ICM. */
  icmSettlement?: TournamentIcmSettlement;
}

export interface TournamentActionAvailability {
  canRegisterLate: boolean;
  canRebuy: boolean;
  canPurchaseAddon: boolean;
}

type WithoutEventMetadata<Event> = Event extends TournamentEvent
  ? Omit<Event, "id" | "occurredAt">
  : never;

export type NewTournamentEvent = WithoutEventMetadata<TournamentEvent>;

export interface CreateTournamentDraftInput {
  name: string;
  gameType?: TournamentGameType;
  settings: TournamentSettings;
  /** Initial roster. Each non-empty name receives one buy-in ledger entry. */
  players?: string[];
  templateId?: string | null;
}

export interface UpdateTournamentDraftInput {
  name?: string;
  settings?: TournamentSettings;
}

/** Central persisted state for reusable templates and concrete tournaments. */
export interface TournamentStore {
  templates: TournamentTemplate[];
  sessions: TournamentSession[];
  activeSessionId: string | null;
  _hasHydrated: boolean;

  createDraft: (input: CreateTournamentDraftInput, now?: number) => string;
  createDraftFromTemplate: (
    templateId: string,
    name?: string,
    now?: number,
  ) => string | null;
  updateDraft: (sessionId: string, updates: UpdateTournamentDraftInput) => void;
  addDraftParticipant: (
    sessionId: string,
    name: string,
    now?: number,
  ) => string | null;
  updateDraftParticipant: (
    sessionId: string,
    participantId: string,
    name: string,
  ) => void;
  removeDraftParticipant: (sessionId: string, participantId: string) => void;
  restoreDraftParticipantRemoval: (
    sessionId: string,
    eventId: string,
    now?: number,
  ) => boolean;
  saveTemplate: (
    sessionId: string,
    name?: string,
    now?: number,
  ) => string | null;
  renameTemplate: (templateId: string, name: string) => void;
  deleteTemplate: (templateId: string) => void;
  deleteSession: (sessionId: string) => void;
  setActiveSession: (sessionId: string | null) => void;

  startTournament: (sessionId: string, now?: number) => string[];
  applyRemoteCommand: (
    sessionId: string,
    commandId: string,
    command: TournamentTvRemoteCommand,
    now?: number,
    actor?: import("@/types/tournamentEventActor").TournamentEventActorIdentity,
  ) => TournamentRemoteCommandApplicationResult;
  registerLateParticipant: (
    sessionId: string,
    name: string,
    now?: number,
  ) => string | null;
  purchaseRebuy: (
    sessionId: string,
    participantId: string,
    now?: number,
  ) => string | null;
  purchaseAddon: (
    sessionId: string,
    participantId: string,
    now?: number,
  ) => string | null;
  setParticipantStack: (
    sessionId: string,
    participantId: string,
    stack: number,
    now?: number,
  ) => boolean;
  undoTournamentEvent: (
    sessionId: string,
    eventId: string,
    now?: number,
  ) => boolean;
  eliminateParticipant: (
    sessionId: string,
    participantId: string,
    now?: number,
  ) => boolean;
  reinstateParticipant: (
    sessionId: string,
    participantId: string,
    now?: number,
  ) => void;
  pauseTournament: (sessionId: string, now?: number) => void;
  resumeTournament: (sessionId: string, now?: number) => void;
  setTournamentTimer: (
    sessionId: string,
    updates: Partial<
      Pick<TournamentTimerState, "secondsRemaining" | "currentRowIndex">
    >,
    now?: number,
  ) => void;
  advanceTournamentRow: (sessionId: string, now?: number) => void;
  previousTournamentRow: (sessionId: string, now?: number) => void;
  completeTournament: (sessionId: string, now?: number) => boolean;
  settleTournamentByIcm: (
    sessionId: string,
    now?: number,
    stackOverrides?: TournamentIcmStackOverride[],
  ) => boolean;

  restoreRunningSessions: (now?: number) => void;
  setHasHydrated: (hydrated: boolean) => void;
}
