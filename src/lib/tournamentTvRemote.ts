import { z } from "zod";

export const TOURNAMENT_TV_OFFLINE_PAUSE_QUEUE_TTL_MS = 30_000;
export const TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS = 30_000;

export const tournamentTvRemoteCommandIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,64}$/);

export const tournamentTvRemoteActorIdentitySchema = z
  .object({
    actorName: z.string().trim().min(1).max(80),
    deviceId: z.string().trim().min(1).max(128).optional(),
    deviceLabel: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
const participantIdSchema = z.string().trim().min(1).max(128);

export const tournamentTvRemoteCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("timer.pause") }).strict(),
  z.object({ type: z.literal("timer.resume") }).strict(),
  z
    .object({
      type: z.literal("timer.set-level"),
      rowIndex: z.number().int().min(0).max(1_000),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.register-late"),
      name: z.string().trim().min(1).max(80),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.rebuy"),
      participantId: participantIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.addon"),
      participantId: participantIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.set-stack"),
      participantId: participantIdSchema,
      stack: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.eliminate"),
      participantId: participantIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.reinstate"),
      participantId: participantIdSchema,
    })
    .strict(),
]);

export const tournamentTvRemoteCommandEnvelopeSchema = z
  .object({
    commandId: tournamentTvRemoteCommandIdSchema,
    createdAt: z.number().int().positive(),
    command: tournamentTvRemoteCommandSchema,
    actor: tournamentTvRemoteActorIdentitySchema.optional(),
  })
  .strict();

export const tournamentTvRemoteCommandSubmissionSchema = z
  .object({
    commandId: tournamentTvRemoteCommandIdSchema,
    command: tournamentTvRemoteCommandSchema,
    createdAt: z.number().int().positive(),
    actor: tournamentTvRemoteActorIdentitySchema.optional(),
  })
  .strict();

export const tournamentTvRemoteCommandAckSchema = z
  .object({
    status: z.enum(["applied", "rejected"]),
    message: z.string().trim().max(180).optional(),
  })
  .strict();

export const tournamentTvRemoteCommandStatusSchema = z
  .object({
    commandId: tournamentTvRemoteCommandIdSchema,
    status: z.enum(["pending", "applied", "rejected"]),
    createdAt: z.number().int().positive(),
    completedAt: z.number().int().positive().nullable(),
    message: z.string().trim().max(180).nullable(),
  })
  .strict();

export type TournamentTvRemoteActorIdentity = z.infer<
  typeof tournamentTvRemoteActorIdentitySchema
>;
export type TournamentTvRemoteCommand = z.infer<
  typeof tournamentTvRemoteCommandSchema
>;
export type TournamentTvRemoteCommandEnvelope = z.infer<
  typeof tournamentTvRemoteCommandEnvelopeSchema
>;
export type TournamentTvRemoteCommandStatus = z.infer<
  typeof tournamentTvRemoteCommandStatusSchema
>;

/** Only pausing is safe to retain as a short-lived offline intent. */
export function isTournamentTvRemoteCommandOfflineQueueSafe(
  command: TournamentTvRemoteCommand,
): boolean {
  return command.type === "timer.pause";
}

/**
 * Reject delayed commands that depend on the manager's current tournament
 * state. A pause remains safe when delayed; every other command must be fresh.
 */
export function getTournamentTvRemoteCommandStaleMessage(
  command: TournamentTvRemoteCommand,
  createdAt: number,
  now = Date.now(),
): string | null {
  const age = now - createdAt;
  const maxAge = isTournamentTvRemoteCommandOfflineQueueSafe(command)
    ? TOURNAMENT_TV_OFFLINE_PAUSE_QUEUE_TTL_MS
    : TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS;
  if (age >= 0 && age <= maxAge) return null;
  return isTournamentTvRemoteCommandOfflineQueueSafe(command)
    ? "Срок локальной паузы истёк. Проверьте текущее состояние таймера и отправьте паузу заново."
    : "Команда устарела, пока компьютер организатора был недоступен. Обновите состояние турнира и отправьте действие повторно.";
}
