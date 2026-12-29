import type {
  BlindGenerationRule,
  TournamentConfig,
  TournamentRow,
} from "@/types/poker";
import { DEFAULT_BLIND_GENERATION_RULE } from "@/types/poker";
import type {
  PayoutProfileId,
  ProcessedTournamentRemoteCommand,
  TournamentCompletionSnapshot,
  TournamentEntry,
  TournamentEvent,
  TournamentParticipant,
  TournamentParticipantPlacementSnapshot,
  TournamentParticipantStackSnapshot,
  TournamentSession,
  TournamentSettings,
  TournamentStore,
  TournamentTemplate,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";
import reindexGrid from "@/utils/reindexGrid";
import {
  createStructureSpecFromLegacy,
  normalizeStructureSpec,
} from "@/utils/structureSpec";

type PersistedTournamentState = Pick<
  TournamentStore,
  "templates" | "sessions" | "activeSessionId"
>;

type JsonRecord = Record<string, unknown>;

const MAX_TEMPLATES = 100;
const MAX_SESSIONS = 100;
const MAX_PARTICIPANTS = 500;
const MAX_ENTRIES_PER_PARTICIPANT = 500;
const MAX_EVENTS_PER_SESSION = 20_000;
const MAX_PROCESSED_REMOTE_COMMANDS = 10_000;
const MAX_BLIND_ROWS = 200;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeTournamentEventActor(
  value: unknown,
): TournamentEventActor | undefined {
  if (
    !isRecord(value) ||
    (value.source !== "app" &&
      value.source !== "remote" &&
      value.source !== "system") ||
    typeof value.actorName !== "string"
  ) {
    return undefined;
  }

  const actorName = value.actorName.trim().slice(0, 80);
  if (!actorName) return undefined;

  const deviceId =
    typeof value.deviceId === "string" && value.deviceId.trim()
      ? value.deviceId.trim().slice(0, 128)
      : undefined;
  const deviceLabel =
    typeof value.deviceLabel === "string" && value.deviceLabel.trim()
      ? value.deviceLabel.trim().slice(0, 100)
      : undefined;

  return {
    source: value.source,
    actorName,
    ...(deviceId ? { deviceId } : {}),
    ...(deviceLabel ? { deviceLabel } : {}),
  };
}

function isIntegerInRange(
  value: unknown,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isNullablePositiveInteger(value: unknown): value is number | null {
  return value === null || isIntegerInRange(value, 1);
}

function isNullableTimestamp(value: unknown): value is number | null {
  return value === null || (isFiniteNumber(value) && value >= 0);
}

function normalizePlacementSnapshots(
  value: unknown,
): TournamentParticipantPlacementSnapshot[] | null {
  if (!Array.isArray(value) || value.length > MAX_PARTICIPANTS) return null;

  const seenParticipantIds = new Set<string>();
  const snapshots: TournamentParticipantPlacementSnapshot[] = [];

  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.participantId !== "string" ||
      item.participantId.trim().length === 0 ||
      !isIntegerInRange(item.finishPlace, 1) ||
      seenParticipantIds.has(item.participantId)
    ) {
      return null;
    }

    seenParticipantIds.add(item.participantId);
    snapshots.push({
      participantId: item.participantId,
      finishPlace: item.finishPlace,
    });
  }

  return snapshots;
}

function normalizeStackSnapshots(
  value: unknown,
): TournamentParticipantStackSnapshot[] | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_PARTICIPANTS
  ) {
    return null;
  }

  const seenParticipantIds = new Set<string>();
  const snapshots: TournamentParticipantStackSnapshot[] = [];

  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.participantId !== "string" ||
      item.participantId.trim().length === 0 ||
      typeof item.participantName !== "string" ||
      item.participantName.trim().length === 0 ||
      !isIntegerInRange(item.previousStack, 0) ||
      !isIntegerInRange(item.stack, 0) ||
      seenParticipantIds.has(item.participantId)
    ) {
      return null;
    }

    seenParticipantIds.add(item.participantId);
    snapshots.push({
      participantId: item.participantId,
      participantName: item.participantName.trim().slice(0, 80),
      previousStack: item.previousStack,
      stack: item.stack,
    });
  }

  return snapshots;
}

function isPayoutProfile(value: unknown): value is PayoutProfileId {
  return (
    value === "home" ||
    value === "standard" ||
    value === "flat" ||
    value === "top-heavy" ||
    value === "custom"
  );
}

function normalizeConfig(value: unknown): TournamentConfig | null {
  if (
    !isRecord(value) ||
    !isIntegerInRange(value.startBB, 1) ||
    !isIntegerInRange(value.levelDuration, 1) ||
    typeof value.useAnte !== "boolean" ||
    (value.anteMode !== "standard" && value.anteMode !== "bb") ||
    !isIntegerInRange(value.anteStartBB, 1) ||
    !isIntegerInRange(value.breakEvery, 0) ||
    !isIntegerInRange(value.breakDuration, 1) ||
    !isIntegerInRange(value.warningTime, 0)
  ) {
    return null;
  }

  return {
    startBB: value.startBB,
    levelDuration: value.levelDuration,
    useAnte: value.useAnte,
    anteMode: value.anteMode,
    anteStartBB: value.anteStartBB,
    breakEvery: value.breakEvery,
    breakDuration: value.breakDuration,
    warningTime: value.warningTime,
  };
}

function normalizeGenerationRule(value: unknown): BlindGenerationRule {
  if (!isRecord(value)) return { ...DEFAULT_BLIND_GENERATION_RULE };
  const mode = value.mode;
  if (
    mode !== "standard" &&
    mode !== "increment" &&
    mode !== "percentage" &&
    mode !== "multiplier"
  ) {
    return { ...DEFAULT_BLIND_GENERATION_RULE };
  }
  if (
    !isIntegerInRange(value.levelCount, 1, 100) ||
    !isFiniteNumber(value.value) ||
    value.value <= 0 ||
    !isIntegerInRange(value.roundTo, 1)
  ) {
    return { ...DEFAULT_BLIND_GENERATION_RULE };
  }
  return {
    mode,
    levelCount: value.levelCount,
    value: value.value,
    roundTo: value.roundTo,
  };
}

function normalizeRows(value: unknown): TournamentRow[] | null {
  if (!Array.isArray(value) || value.length > MAX_BLIND_ROWS) return null;

  const rows: TournamentRow[] = [];
  for (const rawRow of value) {
    if (
      !isRecord(rawRow) ||
      typeof rawRow.isBreak !== "boolean" ||
      !isIntegerInRange(rawRow.duration, 1)
    ) {
      return null;
    }

    if (rawRow.isBreak) {
      rows.push({
        isBreak: true,
        levelNum: "—",
        labelText: "Перерыв",
        sb: "—",
        bb: "—",
        ante: "—",
        duration: rawRow.duration,
      });
      continue;
    }

    if (
      !isFiniteNumber(rawRow.sb) ||
      rawRow.sb <= 0 ||
      !isFiniteNumber(rawRow.bb) ||
      rawRow.bb <= 0 ||
      !isFiniteNumber(rawRow.ante) ||
      rawRow.ante < 0
    ) {
      return null;
    }

    rows.push({
      isBreak: false,
      levelNum: 1,
      labelText: "Уровень 1",
      sb: rawRow.sb,
      bb: rawRow.bb,
      ante: rawRow.ante,
      duration: rawRow.duration,
    });
  }

  return reindexGrid(rows);
}

function normalizeSettings(value: unknown): TournamentSettings | null {
  if (!isRecord(value)) return null;

  const buyIn = value.buyIn;
  const rebuy = value.rebuy;
  const addon = value.addon;
  const lateRegistration = value.lateRegistration;
  const blindStructure = value.blindStructure;
  const payouts = value.payouts;

  if (
    !isRecord(buyIn) ||
    !isFiniteNumber(buyIn.price) ||
    buyIn.price < 0 ||
    !isIntegerInRange(buyIn.startingStack, 1) ||
    !isRecord(rebuy) ||
    typeof rebuy.enabled !== "boolean" ||
    !isFiniteNumber(rebuy.price) ||
    rebuy.price < 0 ||
    !isIntegerInRange(rebuy.chips, 1) ||
    !isNullablePositiveInteger(rebuy.availableThroughLevel) ||
    !isNullablePositiveInteger(rebuy.maxPerPlayer) ||
    !isRecord(addon) ||
    typeof addon.enabled !== "boolean" ||
    !isFiniteNumber(addon.price) ||
    addon.price < 0 ||
    !isIntegerInRange(addon.chips, 1) ||
    !isNullablePositiveInteger(addon.availableDuringBreakAfterLevel) ||
    !isRecord(lateRegistration) ||
    typeof lateRegistration.enabled !== "boolean" ||
    !isNullablePositiveInteger(lateRegistration.availableThroughLevel) ||
    !isRecord(blindStructure) ||
    typeof blindStructure.customBlindValues !== "boolean" ||
    !isRecord(payouts) ||
    !isPayoutProfile(payouts.profile) ||
    typeof payouts.auto !== "boolean" ||
    !Array.isArray(payouts.rows)
  ) {
    return null;
  }

  const config = normalizeConfig(blindStructure.config);
  const rows = normalizeRows(blindStructure.rows);
  const generationRule = normalizeGenerationRule(blindStructure.generationRule);
  if (
    !config ||
    !rows ||
    rows.filter((row) => !row.isBreak).length === 0 ||
    payouts.rows.length > 10
  ) {
    return null;
  }

  const spec =
    normalizeStructureSpec(blindStructure.spec) ??
    createStructureSpecFromLegacy({
      config,
      customBlindValues: blindStructure.customBlindValues,
      generationRule,
      rows,
    });

  const payoutRows = payouts.rows.flatMap((row, index) => {
    if (
      !isRecord(row) ||
      !isFiniteNumber(row.percentage) ||
      row.percentage < 0 ||
      row.percentage > 100
    ) {
      return [];
    }

    return [{ place: index + 1, percentage: row.percentage }];
  });
  if (payoutRows.length !== payouts.rows.length) return null;

  return {
    buyIn: {
      price: buyIn.price,
      startingStack: buyIn.startingStack,
    },
    rebuy: {
      enabled: rebuy.enabled,
      price: rebuy.price,
      chips: rebuy.chips,
      availableThroughLevel: rebuy.availableThroughLevel,
      maxPerPlayer: rebuy.maxPerPlayer,
    },
    addon: {
      enabled: addon.enabled,
      price: addon.price,
      chips: addon.chips,
      availableDuringBreakAfterLevel: addon.availableDuringBreakAfterLevel,
    },
    lateRegistration: {
      enabled: lateRegistration.enabled,
      availableThroughLevel: lateRegistration.availableThroughLevel,
    },
    blindStructure: {
      config,
      customBlindValues: blindStructure.customBlindValues,
      generationRule,
      spec,
      rows,
    },
    payouts: {
      profile: payouts.profile,
      auto: payouts.auto,
      rows: payoutRows,
    },
  };
}

/**
 * Validates and normalizes tournament setup data before it is used to create
 * a session. Kept shared with persistence migration so both profiles interpret
 * legacy-compatible settings in exactly the same way.
 */
export function normalizeTournamentSettings(
  value: unknown,
): TournamentSettings | null {
  return normalizeSettings(value);
}

function normalizeEntry(value: unknown): TournamentEntry | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    (value.kind !== "buy-in" &&
      value.kind !== "rebuy" &&
      value.kind !== "addon") ||
    !isFiniteNumber(value.amount) ||
    value.amount < 0 ||
    !isIntegerInRange(value.chips, 1) ||
    !isNullablePositiveInteger(value.levelNumber) ||
    !isFiniteNumber(value.createdAt) ||
    value.createdAt < 0
  ) {
    return null;
  }

  return {
    id: value.id,
    kind: value.kind,
    amount: value.amount,
    chips: value.chips,
    levelNumber: value.levelNumber,
    createdAt: value.createdAt,
  };
}

function normalizeParticipant(value: unknown): TournamentParticipant | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    (value.status !== "active" && value.status !== "eliminated") ||
    !Array.isArray(value.entries) ||
    value.entries.length > MAX_ENTRIES_PER_PARTICIPANT ||
    !isFiniteNumber(value.registeredAt) ||
    value.registeredAt < 0 ||
    !isNullablePositiveInteger(value.eliminatedAtLevel) ||
    !isNullablePositiveInteger(value.finishPlace) ||
    (value.currentStack !== undefined &&
      !isIntegerInRange(value.currentStack, 0))
  ) {
    return null;
  }

  const entries = value.entries.flatMap((entry) => {
    const normalized = normalizeEntry(entry);
    return normalized ? [normalized] : [];
  });
  if (entries.length !== value.entries.length) return null;

  return {
    id: value.id,
    name: value.name.trim(),
    status: value.status,
    entries,
    ...(isIntegerInRange(value.currentStack, 0)
      ? { currentStack: value.currentStack }
      : {}),
    registeredAt: value.registeredAt,
    eliminatedAtLevel: value.eliminatedAtLevel,
    finishPlace: value.finishPlace,
  };
}

function normalizeEvent(
  value: unknown,
  settings: TournamentSettings,
): TournamentEvent | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    !isFiniteNumber(value.occurredAt) ||
    value.occurredAt < 0 ||
    typeof value.type !== "string"
  ) {
    return null;
  }

  const participantName =
    typeof value.participantName === "string"
      ? { participantName: value.participantName }
      : {};

  if (value.type === "tournament-started") {
    return { id: value.id, type: value.type, occurredAt: value.occurredAt };
  }

  if (
    value.type === "tournament-start-undone" &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.length > 0
  ) {
    return {
      id: value.id,
      type: "tournament-start-undone",
      occurredAt: value.occurredAt,
      undoesEventId: value.undoesEventId,
    };
  }

  if (
    value.type === "tournament-completion-undone" &&
    (value.method === "manual" ||
      value.method === "icm" ||
      value.method === "last-player") &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.trim().length > 0
  ) {
    return {
      id: value.id,
      type: "tournament-completion-undone",
      occurredAt: value.occurredAt,
      method: value.method,
      undoesEventId: value.undoesEventId,
    };
  }

  if (value.type === "tournament-completed") {
    let method: "manual" | "last-player" | "icm" | undefined;
    if (value.method === "manual") {
      method = "manual";
    } else if (value.method === "last-player") {
      method = "last-player";
    } else if (value.method === "icm") {
      method = "icm";
    }

    const completionSnapshot = normalizeCompletionSnapshot(
      value.completionSnapshot,
      settings,
    );
    const stackChanges = normalizeStackSnapshots(value.stackChanges);

    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      ...(method ? { method } : {}),
      ...(stackChanges ? { stackChanges } : {}),
      ...(completionSnapshot ? { completionSnapshot } : {}),
    };
  }

  if (
    value.type === "participant-registered" &&
    typeof value.participantId === "string"
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      ...(typeof value.participantName === "string"
        ? { participantName: value.participantName.trim().slice(0, 80) }
        : {}),
      ...(typeof value.entryId === "string" && value.entryId.trim().length > 0
        ? { entryId: value.entryId }
        : {}),
      ...(value.registrationSource === "draft" ||
      value.registrationSource === "late"
        ? { registrationSource: value.registrationSource }
        : {}),
      ...(isFiniteNumber(value.amount) && value.amount >= 0
        ? { amount: value.amount }
        : {}),
      ...(isIntegerInRange(value.chips, 1) ? { chips: value.chips } : {}),
    };
  }

  if (
    value.type === "participant-registration-undone" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0 &&
    typeof value.entryId === "string" &&
    value.entryId.trim().length > 0 &&
    isFiniteNumber(value.amount) &&
    value.amount >= 0 &&
    isIntegerInRange(value.chips, 1) &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.trim().length > 0
  ) {
    return {
      id: value.id,
      type: "participant-registration-undone",
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName.trim().slice(0, 80),
      entryId: value.entryId,
      amount: value.amount,
      chips: value.chips,
      undoesEventId: value.undoesEventId,
    };
  }

  if (
    value.type === "participant-removed" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0
  ) {
    const participantSnapshot = normalizeParticipant(value.participantSnapshot);
    const participantIndex = isIntegerInRange(value.participantIndex, 0)
      ? value.participantIndex
      : undefined;
    const hasUndoSnapshot =
      participantSnapshot?.id === value.participantId &&
      participantSnapshot.name === value.participantName &&
      participantIndex !== undefined;

    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName,
      ...(hasUndoSnapshot ? { participantSnapshot, participantIndex } : {}),
    };
  }

  if (
    value.type === "participant-removal-undone" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0 &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.length > 0
  ) {
    return {
      id: value.id,
      type: "participant-removal-undone",
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName,
      undoesEventId: value.undoesEventId,
    };
  }

  if (
    value.type === "participant-renamed" &&
    typeof value.participantId === "string" &&
    typeof value.previousName === "string" &&
    value.previousName.trim().length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      previousName: value.previousName,
      name: value.name,
    };
  }

  if (
    value.type === "participant-rename-undone" &&
    typeof value.participantId === "string" &&
    typeof value.previousName === "string" &&
    value.previousName.trim().length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.length > 0
  ) {
    return {
      id: value.id,
      type: "participant-rename-undone",
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      previousName: value.previousName,
      name: value.name,
      undoesEventId: value.undoesEventId,
    };
  }
  if (
    (value.type === "rebuy-purchased" || value.type === "addon-purchased") &&
    typeof value.participantId === "string" &&
    typeof value.entryId === "string" &&
    isNullablePositiveInteger(value.levelNumber) &&
    (value.amount === undefined ||
      (isFiniteNumber(value.amount) && value.amount >= 0)) &&
    (value.chips === undefined || isIntegerInRange(value.chips, 1))
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      entryId: value.entryId,
      levelNumber: value.levelNumber,
      ...(value.amount !== undefined ? { amount: value.amount } : {}),
      ...(value.chips !== undefined ? { chips: value.chips } : {}),
      ...participantName,
    };
  }

  if (
    value.type === "entry-purchase-undone" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0 &&
    typeof value.entryId === "string" &&
    value.entryId.trim().length > 0 &&
    (value.kind === "rebuy" || value.kind === "addon") &&
    isNullablePositiveInteger(value.levelNumber) &&
    isFiniteNumber(value.amount) &&
    value.amount >= 0 &&
    isIntegerInRange(value.chips, 1) &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.trim().length > 0
  ) {
    return {
      id: value.id,
      type: "entry-purchase-undone",
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName.trim().slice(0, 80),
      entryId: value.entryId,
      kind: value.kind,
      levelNumber: value.levelNumber,
      amount: value.amount,
      chips: value.chips,
      undoesEventId: value.undoesEventId,
    };
  }

  if (
    value.type === "participant-eliminated" &&
    typeof value.participantId === "string" &&
    isIntegerInRange(value.levelNumber, 1) &&
    isNullablePositiveInteger(value.finishPlace)
  ) {
    const stackChanges = normalizeStackSnapshots(value.stackChanges);
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      levelNumber: value.levelNumber,
      finishPlace: value.finishPlace,
      ...participantName,
      ...(stackChanges ? { stackChanges } : {}),
    };
  }

  if (
    value.type === "participant-elimination-undone" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0 &&
    isIntegerInRange(value.levelNumber, 1) &&
    isIntegerInRange(value.finishPlace, 1) &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.length > 0
  ) {
    const stackChanges = normalizeStackSnapshots(value.stackChanges);
    return {
      id: value.id,
      type: "participant-elimination-undone",
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName,
      levelNumber: value.levelNumber,
      finishPlace: value.finishPlace,
      ...(stackChanges ? { stackChanges } : {}),
      undoesEventId: value.undoesEventId,
    };
  }

  if (
    value.type === "participant-reinstated" &&
    typeof value.participantId === "string"
  ) {
    const shiftedPlacements = normalizePlacementSnapshots(
      value.shiftedPlacements,
    );
    const previousEliminatedAtLevel =
      value.previousEliminatedAtLevel === null
        ? null
        : isIntegerInRange(value.previousEliminatedAtLevel, 1)
          ? value.previousEliminatedAtLevel
          : undefined;
    const previousFinishPlace = isNullablePositiveInteger(
      value.previousFinishPlace,
    )
      ? value.previousFinishPlace
      : undefined;
    const hasUndoSnapshot =
      previousEliminatedAtLevel !== undefined &&
      previousFinishPlace !== undefined &&
      shiftedPlacements !== null;

    const reinstatedEvent: Extract<
      TournamentEvent,
      { type: "participant-reinstated" }
    > = {
      id: value.id,
      type: "participant-reinstated",
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      ...participantName,
      ...(hasUndoSnapshot
        ? {
            previousEliminatedAtLevel,
            previousFinishPlace,
            shiftedPlacements,
          }
        : {}),
    };
    return reinstatedEvent;
  }

  if (
    value.type === "participant-reinstatement-undone" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0 &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.length > 0 &&
    (value.previousEliminatedAtLevel === null ||
      isIntegerInRange(value.previousEliminatedAtLevel, 1)) &&
    isNullablePositiveInteger(value.previousFinishPlace)
  ) {
    const shiftedPlacements = normalizePlacementSnapshots(
      value.shiftedPlacements,
    );
    if (!shiftedPlacements) return null;

    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName,
      previousEliminatedAtLevel: value.previousEliminatedAtLevel,
      previousFinishPlace: value.previousFinishPlace,
      shiftedPlacements,
      undoesEventId: value.undoesEventId,
    };
  }

  if (
    value.type === "participant-stack-updated" &&
    typeof value.participantId === "string" &&
    typeof value.participantName === "string" &&
    value.participantName.trim().length > 0 &&
    (value.previousStack === null ||
      isIntegerInRange(value.previousStack, 0)) &&
    isIntegerInRange(value.stack, 0)
  ) {
    const stackChanges = normalizeStackSnapshots(value.stackChanges);
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      participantId: value.participantId,
      participantName: value.participantName,
      previousStack: value.previousStack,
      stack: value.stack,
      ...(stackChanges ? { stackChanges } : {}),
      ...(typeof value.undoesEventId === "string" &&
      value.undoesEventId.length > 0
        ? { undoesEventId: value.undoesEventId }
        : {}),
    };
  }

  if (
    (value.type === "timer-paused" || value.type === "timer-resumed") &&
    isIntegerInRange(value.rowIndex, 0) &&
    isIntegerInRange(value.secondsRemaining, 0)
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      rowIndex: value.rowIndex,
      secondsRemaining: value.secondsRemaining,
      ...(value.source === "manual" || value.source === "remote"
        ? { source: value.source }
        : {}),
      ...(typeof value.undoesEventId === "string" &&
      value.undoesEventId.length > 0
        ? { undoesEventId: value.undoesEventId }
        : {}),
    };
  }

  if (
    value.type === "timer-level-changed" &&
    isIntegerInRange(value.previousRowIndex, 0) &&
    isIntegerInRange(value.rowIndex, 0) &&
    isIntegerInRange(value.previousSecondsRemaining, 0) &&
    isIntegerInRange(value.secondsRemaining, 0) &&
    (value.source === "automatic" ||
      value.source === "manual" ||
      value.source === "next" ||
      value.source === "previous" ||
      value.source === "remote")
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      previousRowIndex: value.previousRowIndex,
      rowIndex: value.rowIndex,
      previousSecondsRemaining: value.previousSecondsRemaining,
      secondsRemaining: value.secondsRemaining,
      source: value.source,
      ...(typeof value.undoesEventId === "string" &&
      value.undoesEventId.length > 0
        ? { undoesEventId: value.undoesEventId }
        : {}),
    };
  }

  if (
    value.type === "timer-adjusted" &&
    isIntegerInRange(value.rowIndex, 0) &&
    isIntegerInRange(value.previousSecondsRemaining, 0) &&
    isIntegerInRange(value.secondsRemaining, 0)
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      rowIndex: value.rowIndex,
      previousSecondsRemaining: value.previousSecondsRemaining,
      secondsRemaining: value.secondsRemaining,
      ...(typeof value.undoesEventId === "string" &&
      value.undoesEventId.length > 0
        ? { undoesEventId: value.undoesEventId }
        : {}),
    };
  }

  if (value.type === "timer-finished" && isIntegerInRange(value.rowIndex, 0)) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      rowIndex: value.rowIndex,
    };
  }

  if (
    value.type === "tournament-rename-undone" &&
    typeof value.previousName === "string" &&
    typeof value.name === "string" &&
    typeof value.undoesEventId === "string" &&
    value.undoesEventId.length > 0
  ) {
    return {
      id: value.id,
      type: "tournament-rename-undone",
      occurredAt: value.occurredAt,
      previousName: value.previousName,
      name: value.name,
      undoesEventId: value.undoesEventId,
    };
  }
  if (
    value.type === "tournament-renamed" &&
    typeof value.previousName === "string" &&
    value.previousName.trim().length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0
  ) {
    return {
      id: value.id,
      type: value.type,
      occurredAt: value.occurredAt,
      previousName: value.previousName,
      name: value.name,
    };
  }

  return null;
}
function normalizeTimer(
  value: unknown,
  settings: TournamentSettings,
): TournamentSession["timer"] | null {
  if (
    !isRecord(value) ||
    !isIntegerInRange(value.currentRowIndex, 0) ||
    !isIntegerInRange(value.secondsRemaining, 0) ||
    typeof value.isPaused !== "boolean" ||
    !isFiniteNumber(value.updatedAt) ||
    value.updatedAt < 0
  ) {
    return null;
  }

  const maxIndex = Math.max(0, settings.blindStructure.rows.length - 1);
  return {
    currentRowIndex: Math.min(value.currentRowIndex, maxIndex),
    secondsRemaining: value.secondsRemaining,
    isPaused: value.isPaused,
    updatedAt: value.updatedAt,
  };
}

function normalizeTemplate(value: unknown): TournamentTemplate | null {
  if (
    !isRecord(value) ||
    value.format !== "raise-up-tournament-template" ||
    value.schemaVersion !== 1 ||
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    !isFiniteNumber(value.createdAt) ||
    !isFiniteNumber(value.updatedAt)
  ) {
    return null;
  }

  const settings = normalizeSettings(value.settings);
  if (!settings) return null;

  return {
    format: "raise-up-tournament-template",
    schemaVersion: 1,
    id: value.id,
    name: value.name.trim().slice(0, 80),
    settings,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function normalizeIcmSettlement(
  value: unknown,
  participants: TournamentParticipant[],
): TournamentSession["icmSettlement"] | undefined {
  if (
    !isRecord(value) ||
    value.type !== "icm" ||
    !isFiniteNumber(value.settledAt) ||
    value.settledAt < 0 ||
    !isIntegerInRange(value.totalPayout, 1) ||
    !Array.isArray(value.payouts) ||
    value.payouts.length < 2 ||
    value.payouts.length > participants.length
  ) {
    return undefined;
  }

  const participantIds = new Set(
    participants.map((participant) => participant.id),
  );
  const settledIds = new Set<string>();
  const payouts = value.payouts.flatMap((payout) => {
    if (
      !isRecord(payout) ||
      typeof payout.participantId !== "string" ||
      !participantIds.has(payout.participantId) ||
      settledIds.has(payout.participantId) ||
      !isIntegerInRange(payout.amount, 0)
    ) {
      return [];
    }

    settledIds.add(payout.participantId);
    return [{ participantId: payout.participantId, amount: payout.amount }];
  });

  if (
    payouts.length !== value.payouts.length ||
    payouts.reduce((total, payout) => total + payout.amount, 0) !==
      value.totalPayout
  ) {
    return undefined;
  }

  let stacks: Array<{ participantId: string; stack: number }> | undefined;
  if (value.stacks !== undefined) {
    if (
      !Array.isArray(value.stacks) ||
      value.stacks.length > participants.length
    ) {
      return undefined;
    }

    const stackParticipantIds = new Set<string>();
    const normalizedStacks = value.stacks.flatMap((item) => {
      if (
        !isRecord(item) ||
        typeof item.participantId !== "string" ||
        !participantIds.has(item.participantId) ||
        stackParticipantIds.has(item.participantId) ||
        !isIntegerInRange(item.stack, 0)
      ) {
        return [];
      }

      stackParticipantIds.add(item.participantId);
      return [{ participantId: item.participantId, stack: item.stack }];
    });

    if (normalizedStacks.length !== value.stacks.length) return undefined;
    stacks = normalizedStacks;
  }

  return {
    type: "icm",
    settledAt: value.settledAt,
    totalPayout: value.totalPayout,
    payouts,
    ...(stacks ? { stacks } : {}),
  };
}

function normalizeCompletionSnapshot(
  value: unknown,
  settings: TournamentSettings,
): TournamentCompletionSnapshot | undefined {
  if (
    !isRecord(value) ||
    !Array.isArray(value.participants) ||
    value.participants.length === 0 ||
    value.participants.length > MAX_PARTICIPANTS
  ) {
    return undefined;
  }

  const participants = value.participants.flatMap((participant) => {
    const normalized = normalizeParticipant(participant);
    return normalized ? [normalized] : [];
  });
  const participantIds = participants.map((participant) => participant.id);
  if (
    participants.length !== value.participants.length ||
    new Set(participantIds).size !== participantIds.length ||
    !isRecord(value.timer) ||
    !isIntegerInRange(
      value.timer.currentRowIndex,
      0,
      Math.max(0, settings.blindStructure.rows.length - 1),
    )
  ) {
    return undefined;
  }

  const timer = normalizeTimer(value.timer, settings);
  if (!timer) return undefined;

  let icmSettlement: TournamentCompletionSnapshot["icmSettlement"];
  if (value.icmSettlement === null) {
    icmSettlement = null;
  } else {
    const normalizedSettlement = normalizeIcmSettlement(
      value.icmSettlement,
      participants,
    );
    if (!normalizedSettlement) return undefined;
    icmSettlement = normalizedSettlement;
  }

  return { timer, participants, icmSettlement };
}

function normalizeProcessedRemoteCommands(
  value: unknown,
): ProcessedTournamentRemoteCommand[] {
  if (!Array.isArray(value)) return [];

  return value
    .flatMap((item): ProcessedTournamentRemoteCommand[] => {
      if (!isRecord(item)) return [];

      const { commandId, status, message: rawMessage, processedAt } = item;
      if (
        typeof commandId !== "string" ||
        !/^[A-Za-z0-9_-]{16,64}$/.test(commandId) ||
        (status !== "applied" && status !== "rejected") ||
        !isFiniteNumber(processedAt) ||
        processedAt < 0
      ) {
        return [];
      }

      const message =
        rawMessage === null ||
        (typeof rawMessage === "string" && rawMessage.length <= 180)
          ? rawMessage
          : null;

      const normalizedStatus: ProcessedTournamentRemoteCommand["status"] =
        status === "applied" ? "applied" : "rejected";

      return [
        {
          commandId,
          status: normalizedStatus,
          message,
          processedAt,
        },
      ];
    })
    .slice(-MAX_PROCESSED_REMOTE_COMMANDS);
}

function normalizeSession(value: unknown): TournamentSession | null {
  if (
    !isRecord(value) ||
    value.format !== "raise-up-tournament-session" ||
    value.schemaVersion !== 1 ||
    typeof value.id !== "string" ||
    !value.id ||
    (value.templateId !== null && typeof value.templateId !== "string") ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    (value.status !== "draft" &&
      value.status !== "running" &&
      value.status !== "completed") ||
    !Array.isArray(value.participants) ||
    value.participants.length > MAX_PARTICIPANTS ||
    !Array.isArray(value.events) ||
    value.events.length > MAX_EVENTS_PER_SESSION ||
    !isFiniteNumber(value.createdAt) ||
    !isFiniteNumber(value.updatedAt) ||
    !isNullableTimestamp(value.startedAt) ||
    !isNullableTimestamp(value.completedAt)
  ) {
    return null;
  }

  const settings = normalizeSettings(value.settings);
  if (!settings) return null;

  const participants = value.participants.flatMap((participant) => {
    const normalized = normalizeParticipant(participant);
    return normalized ? [normalized] : [];
  });
  const events = value.events.flatMap((event) => {
    const normalized = normalizeEvent(event, settings);
    if (!normalized) return [];

    const actor = isRecord(event)
      ? normalizeTournamentEventActor(event.actor)
      : undefined;
    return [actor ? { ...normalized, actor } : normalized];
  });
  const timer = normalizeTimer(value.timer, settings);
  if (
    participants.length !== value.participants.length ||
    events.length !== value.events.length ||
    !timer
  ) {
    return null;
  }
  const icmSettlement =
    value.icmSettlement === undefined
      ? undefined
      : normalizeIcmSettlement(value.icmSettlement, participants);
  const processedRemoteCommands = normalizeProcessedRemoteCommands(
    value.processedRemoteCommands,
  );

  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    ...(value.gameType === "horse" ? { gameType: "horse" as const } : {}),
    id: value.id,
    templateId: value.templateId,
    name: value.name.trim().slice(0, 80),
    status: value.status,
    settings,
    participants,
    timer: value.status === "completed" ? { ...timer, isPaused: true } : timer,
    events,
    processedRemoteCommands,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    startedAt: value.startedAt,
    completedAt: value.completedAt,
    ...(icmSettlement ? { icmSettlement } : {}),
  };
}

export default function migrateTournamentStore(
  persistedState: unknown,
  version: number,
): PersistedTournamentState {
  if (
    (version !== 1 && version !== 2 && version !== 3 && version !== 4) ||
    !isRecord(persistedState)
  ) {
    return { templates: [], sessions: [], activeSessionId: null };
  }

  const templates = Array.isArray(persistedState.templates)
    ? persistedState.templates
        .map(normalizeTemplate)
        .filter((item): item is TournamentTemplate => item !== null)
        .slice(0, MAX_TEMPLATES)
    : [];
  const sessions = Array.isArray(persistedState.sessions)
    ? persistedState.sessions
        .map(normalizeSession)
        .filter((item): item is TournamentSession => item !== null)
        .slice(0, MAX_SESSIONS)
    : [];
  const requestedActiveId =
    typeof persistedState.activeSessionId === "string"
      ? persistedState.activeSessionId
      : null;
  const activeSessionId = sessions.some(
    (session) => session.id === requestedActiveId,
  )
    ? requestedActiveId
    : (sessions[0]?.id ?? null);

  return { templates, sessions, activeSessionId };
}
