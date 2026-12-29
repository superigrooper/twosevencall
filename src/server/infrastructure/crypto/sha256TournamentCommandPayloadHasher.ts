import { createHash } from "node:crypto";
import type { TournamentCommandPayloadHasher } from "@/server/ports/tournamentCommandPayloadHasher";

export class Sha256TournamentCommandPayloadHasher
  implements TournamentCommandPayloadHasher
{
  hash(canonicalPayload: string): string {
    return createHash("sha256").update(canonicalPayload, "utf8").digest("hex");
  }
}
