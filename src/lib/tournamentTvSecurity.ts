import { createHash, randomBytes } from "node:crypto";

const CAPABILITY_TOKEN_BYTES = 32;
const CAPABILITY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type TournamentTvRateLimitScope =
  | "create"
  | "claim"
  | "remote-claim"
  | "remote-command"
  | "remote-command-ack"
  | "remote-heartbeat"
  | "viewer-read"
  | "remote-command-status-read"
  | "remote-command-queue-read"
  | "snapshot-publish"
  | "publisher-heartbeat";

export function createTournamentTvStreamId(): string {
  return randomBytes(24).toString("base64url");
}

export function createTournamentTvCapabilityToken(): string {
  return randomBytes(CAPABILITY_TOKEN_BYTES).toString("base64url");
}

export function hashTournamentTvCapabilityToken(token: string): string {
  if (!CAPABILITY_TOKEN_PATTERN.test(token)) {
    throw new Error("Tournament TV capability token is invalid.");
  }

  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Produces a Redis-safe bucket identifier without persisting an IP address or
 * other caller-supplied identity in plaintext.
 */
export function createTournamentTvRateLimitBucketHash(
  scope: TournamentTvRateLimitScope,
  identity: string,
): string {
  const normalizedIdentity = identity.trim();
  if (!normalizedIdentity || normalizedIdentity.length > 256) {
    throw new Error("Tournament TV rate-limit identity is invalid.");
  }

  return createHash("sha256")
    .update(`twosevencall:tv:rate:v1:${scope}:${normalizedIdentity}`, "utf8")
    .digest("hex");
}
