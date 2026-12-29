import { randomUUID } from "node:crypto";
import type { TournamentIdGenerator } from "@/server/ports/tournamentIdGenerator";

export class RandomUuidTournamentIdGenerator
  implements TournamentIdGenerator
{
  create(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}
