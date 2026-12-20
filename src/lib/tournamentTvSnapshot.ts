import { z } from "zod";
import {
  calculateTournamentAverageStack,
  calculateTournamentAverageStackInBigBlinds,
  getTournamentStatsBlindRow,
} from "@/lib/tournamentModel";
import { getTournamentRemainingSeconds } from "@/lib/tournamentTimer";
import type { TournamentRow } from "@/types/poker";
import type {
  TournamentParticipant,
  TournamentSession,
} from "@/types/tournament";

const MAX_TV_PARTICIPANTS = 1_000;
const MAX_TV_TIMER_SECONDS = 24 * 60 * 60;
const MAX_DISPLAY_NAME_LENGTH = 80;

const nonNegativeIntegerSchema = z.number().int().nonnegative();

export const tournamentTvLevelSchema = z
  .object({
    label: z.string().trim().min(1).max(64),
    levelNumber: z.number().int().positive().nullable(),
    isBreak: z.boolean(),
    smallBlind: nonNegativeIntegerSchema.nullable(),
    bigBlind: nonNegativeIntegerSchema.nullable(),
    ante: nonNegativeIntegerSchema.nullable(),
    durationMinutes: z
      .number()
      .int()
      .positive()
      .max(24 * 60),
  })
  .superRefine((level, context) => {
    const blindValues = [level.smallBlind, level.bigBlind, level.ante];

    if (level.isBreak) {
      if (
        level.levelNumber !== null ||
        blindValues.some((value) => value !== null)
      ) {
        context.addIssue({
          code: "custom",
          message: "Перерыв не должен содержать номер уровня или блайнды.",
        });
      }
      return;
    }

    if (
      level.levelNumber === null ||
      level.smallBlind === null ||
      level.bigBlind === null ||
      level.bigBlind < 1 ||
      level.ante === null
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Для игрового уровня нужны номер и числовые значения блайндов.",
      });
    }
  });

export const tournamentTvParticipantSchema = z.object({
  id: z.string().trim().min(1).max(128),
  displayName: z.string().trim().min(1).max(MAX_DISPLAY_NAME_LENGTH),
  status: z.enum(["active", "eliminated"]),
  stack: nonNegativeIntegerSchema.nullable(),
  finishPlace: z.number().int().positive().nullable(),
});

export const tournamentTvSnapshotPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    capturedAt: z.number().int().positive(),
    currentRowIndex: z.number().int().min(0).max(1_000).optional(),
    levelCount: z.number().int().positive().max(1_001).optional(),
    tournament: z.object({
      name: z.string().trim().min(1).max(MAX_DISPLAY_NAME_LENGTH),
      status: z.literal("running"),
    }),
    timer: z.object({
      isPaused: z.boolean(),
      remainingSecondsAtCapture:
        nonNegativeIntegerSchema.max(MAX_TV_TIMER_SECONDS),
    }),
    currentLevel: tournamentTvLevelSchema.nullable(),
    nextLevel: tournamentTvLevelSchema.nullable(),
    participants: z
      .array(tournamentTvParticipantSchema)
      .max(MAX_TV_PARTICIPANTS),
    stats: z.object({
      activePlayers: nonNegativeIntegerSchema,
      registeredPlayers: nonNegativeIntegerSchema,
      averageStack: nonNegativeIntegerSchema.nullable(),
      averageStackInBigBlinds: z.number().finite().nonnegative().nullable(),
    }),
  })
  .superRefine((snapshot, context) => {
    const actualActivePlayers = snapshot.participants.filter(
      (participant) => participant.status === "active",
    ).length;

    if (snapshot.stats.registeredPlayers !== snapshot.participants.length) {
      context.addIssue({
        code: "custom",
        path: ["stats", "registeredPlayers"],
        message:
          "Количество зарегистрированных игроков не совпадает со списком.",
      });
    }

    if (snapshot.stats.activePlayers !== actualActivePlayers) {
      context.addIssue({
        code: "custom",
        path: ["stats", "activePlayers"],
        message: "Количество активных игроков не совпадает со списком.",
      });
    }
  });

export type TournamentTvLevel = z.infer<typeof tournamentTvLevelSchema>;
export type TournamentTvParticipant = z.infer<
  typeof tournamentTvParticipantSchema
>;
export type TournamentTvSnapshotPayload = z.infer<
  typeof tournamentTvSnapshotPayloadSchema
>;

function toNonNegativeInteger(value: number | "—"): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function projectLevel(
  row: TournamentRow | undefined,
): TournamentTvLevel | null {
  if (!row) return null;

  if (row.isBreak) {
    return {
      label: "Перерыв",
      levelNumber: null,
      isBreak: true,
      smallBlind: null,
      bigBlind: null,
      ante: null,
      durationMinutes: row.duration,
    };
  }

  const levelNumber =
    typeof row.levelNum === "number" &&
    Number.isSafeInteger(row.levelNum) &&
    row.levelNum > 0
      ? row.levelNum
      : null;

  return {
    label: levelNumber === null ? row.labelText : `Уровень ${levelNumber}`,
    levelNumber,
    isBreak: false,
    smallBlind: toNonNegativeInteger(row.sb),
    bigBlind: toNonNegativeInteger(row.bb),
    ante: toNonNegativeInteger(row.ante),
    durationMinutes: row.duration,
  };
}

function getParticipantStack(
  participant: TournamentParticipant,
): number | null {
  const stack = participant.currentStack;

  return typeof stack === "number" && Number.isSafeInteger(stack) && stack >= 0
    ? stack
    : null;
}

function compareParticipants(
  left: {
    participant: TournamentParticipant;
    stack: number | null;
    index: number;
  },
  right: {
    participant: TournamentParticipant;
    stack: number | null;
    index: number;
  },
): number {
  const leftIsActive = left.participant.status === "active";
  const rightIsActive = right.participant.status === "active";

  if (leftIsActive !== rightIsActive) return leftIsActive ? -1 : 1;
  if (!leftIsActive) return left.index - right.index;

  if (left.stack === null && right.stack !== null) return 1;
  if (left.stack !== null && right.stack === null) return -1;

  if (
    left.stack !== null &&
    right.stack !== null &&
    left.stack !== right.stack
  ) {
    return right.stack - left.stack;
  }

  return left.index - right.index;
}

function projectParticipant(
  participant: TournamentParticipant,
): TournamentTvParticipant {
  return {
    id: participant.id,
    displayName: participant.name.trim().slice(0, MAX_DISPLAY_NAME_LENGTH),
    status: participant.status,
    stack: getParticipantStack(participant),
    finishPlace:
      typeof participant.finishPlace === "number" &&
      Number.isSafeInteger(participant.finishPlace) &&
      participant.finishPlace > 0
        ? participant.finishPlace
        : null,
  };
}

/**
 * Builds the minimal, read-only payload sent by the tournament manager.
 * Server-assigned revision and publication timestamps are intentionally omitted.
 */
export function projectTournamentTvSnapshot(
  session: TournamentSession,
  capturedAt = Date.now(),
): TournamentTvSnapshotPayload | null {
  if (session.status !== "running") return null;

  const rows = session.settings.blindStructure.rows;
  const currentRowIndex = session.timer.currentRowIndex;
  const activePlayers = session.participants.filter(
    (participant) => participant.status === "active",
  );
  const averageStack = calculateTournamentAverageStack(session.participants);
  const statsBlindRow = getTournamentStatsBlindRow(rows, currentRowIndex);
  const statsBigBlind =
    statsBlindRow && typeof statsBlindRow.bb === "number"
      ? statsBlindRow.bb
      : 0;
  const averageStackInBigBlinds = calculateTournamentAverageStackInBigBlinds(
    averageStack,
    statsBigBlind,
  );

  const participants = session.participants
    .map((participant, index) => ({
      participant,
      stack: getParticipantStack(participant),
      index,
    }))
    .sort(compareParticipants)
    .map(({ participant }) => projectParticipant(participant));

  const remainingSecondsAtCapture = session.timer.isPaused
    ? session.timer.secondsRemaining
    : getTournamentRemainingSeconds(
        session.timer.secondsRemaining,
        session.timer.updatedAt,
        capturedAt,
      );

  return tournamentTvSnapshotPayloadSchema.parse({
    schemaVersion: 1,
    capturedAt,
    currentRowIndex,
    levelCount: rows.length,
    tournament: {
      name: session.name.trim().slice(0, MAX_DISPLAY_NAME_LENGTH),
      status: "running",
    },
    timer: {
      isPaused: session.timer.isPaused,
      remainingSecondsAtCapture,
    },
    currentLevel: projectLevel(rows[currentRowIndex]),
    nextLevel: projectLevel(rows[currentRowIndex + 1]),
    participants,
    stats: {
      activePlayers: activePlayers.length,
      registeredPlayers: session.participants.length,
      averageStack,
      averageStackInBigBlinds,
    },
  });
}
