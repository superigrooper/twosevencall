import { z } from "zod";

export const tournamentTvRemoteCommandIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,64}$/);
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
  })
  .strict();

export const tournamentTvRemoteCommandSubmissionSchema = z
  .object({
    commandId: tournamentTvRemoteCommandIdSchema,
    command: tournamentTvRemoteCommandSchema,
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

export type TournamentTvRemoteCommand = z.infer<
  typeof tournamentTvRemoteCommandSchema
>;
export type TournamentTvRemoteCommandEnvelope = z.infer<
  typeof tournamentTvRemoteCommandEnvelopeSchema
>;
export type TournamentTvRemoteCommandStatus = z.infer<
  typeof tournamentTvRemoteCommandStatusSchema
>;
