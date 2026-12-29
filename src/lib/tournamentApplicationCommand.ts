import { z } from "zod";
import type { TournamentDraftCommand } from "@/domain/tournament/tournamentDraftCommands";
import {
  type TournamentTvRemoteCommand,
  tournamentTvRemoteCommandSchema,
} from "@/lib/tournamentTvRemote";

export const tournamentHostCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tournament.start") }).strict(),
  z
    .object({
      type: z.literal("tournament.event.undo"),
      eventId: z.string().min(1).max(128),
    })
    .strict(),
  z.object({ type: z.literal("timer.sync") }).strict(),
  z
    .object({
      type: z.literal("tournament.draft.update"),
      name: z.string().max(80).optional(),
      settings: z.unknown().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.draft.add"),
      name: z.string().max(80),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.draft.rename"),
      participantId: z.string().min(1).max(128),
      name: z.string().max(80),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.draft.remove"),
      participantId: z.string().min(1).max(128),
    })
    .strict(),
  z
    .object({
      type: z.literal("participant.draft.restore-removal"),
      eventId: z.string().min(1).max(128),
    })
    .strict(),
]);

export type TournamentHostCommand = z.infer<typeof tournamentHostCommandSchema>;

export type TournamentApplicationCommand =
  TournamentTvRemoteCommand | TournamentHostCommand;

export const tournamentApplicationCommandSchema = z.union([
  tournamentTvRemoteCommandSchema,
  tournamentHostCommandSchema,
]);

export function isTournamentHostCommand(
  command: TournamentApplicationCommand,
): command is TournamentHostCommand {
  return (
    command.type === "tournament.start" ||
    command.type === "tournament.event.undo" ||
    command.type === "timer.sync" ||
    command.type === "tournament.draft.update" ||
    command.type.startsWith("participant.draft.")
  );
}

export function isTournamentDraftCommand(
  command: TournamentApplicationCommand,
): command is TournamentDraftCommand {
  return (
    command.type === "tournament.draft.update" ||
    command.type === "participant.draft.add" ||
    command.type === "participant.draft.rename" ||
    command.type === "participant.draft.remove" ||
    command.type === "participant.draft.restore-removal"
  );
}

export function isTournamentStartCommand(
  command: TournamentApplicationCommand,
): command is Extract<TournamentHostCommand, { type: "tournament.start" }> {
  return command.type === "tournament.start";
}
