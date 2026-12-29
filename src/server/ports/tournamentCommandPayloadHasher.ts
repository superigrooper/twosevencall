export interface TournamentCommandPayloadHasher {
  /** Hashes a canonical JSON command envelope using a server-side algorithm. */
  hash(canonicalPayload: string): string;
}
