import { z } from "zod";
import {
  tournamentTvRemoteCommandSchema,
  type TournamentTvRemoteCommand,
} from "@/lib/tournamentTvRemote";

export const tournamentHostCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tournament.start") }).strict(),
]);

export type TournamentHostCommand = z.infer<
  typeof tournamentHostCommandSchema
>;

export type TournamentApplicationCommand =
  | TournamentTvRemoteCommand
  | TournamentHostCommand;

export const tournamentApplicationCommandSchema = z.union([
  tournamentTvRemoteCommandSchema,
  tournamentHostCommandSchema,
]);

export function isTournamentHostCommand(
  command: TournamentApplicationCommand,
): command is TournamentHostCommand {
  return command.type === "tournament.start";
}
