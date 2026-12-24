import { z } from "zod";
import type {
  TournamentTvRemoteCommandEnvelope,
  TournamentTvRemoteCommandStatus,
} from "@/lib/tournamentTvRemote";
import {
  type TournamentTvSnapshotPayload,
  tournamentTvSnapshotPayloadSchema,
} from "@/lib/tournamentTvSnapshot";

export const TOURNAMENT_TV_STREAM_TTL_SECONDS = 15 * 60;
export const TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS = 45;
export const TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS = 60;

const tokenHashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const timestampSchema = z.number().int().positive();

export const tournamentTvServerSnapshotSchema =
  tournamentTvSnapshotPayloadSchema.safeExtend({
    revision: z.number().int().positive(),
    publishedAt: timestampSchema,
    serverDeadlineAt: timestampSchema.nullable(),
  });

export const tournamentTvStoredStreamSchema = z
  .object({
    schemaVersion: z.literal(1),
    streamId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
    status: z.enum(["active", "revoked"]),
    ownerTokenHash: tokenHashSchema,
    viewerTokenHash: tokenHashSchema,
    remoteTokenHash: tokenHashSchema.nullable().default(null),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    lastHeartbeatAt: timestampSchema,
    revision: z.number().int().positive(),
    snapshot: tournamentTvServerSnapshotSchema.nullable(),
  })
  .strict()
  .superRefine((stream, context) => {
    if (
      stream.status === "active" &&
      (!stream.snapshot || stream.snapshot.revision !== stream.revision)
    ) {
      context.addIssue({
        code: "custom",
        path: ["snapshot"],
        message: "Активная трансляция должна содержать снимок текущей ревизии.",
      });
    }

    if (stream.status === "revoked" && stream.snapshot !== null) {
      context.addIssue({
        code: "custom",
        path: ["snapshot"],
        message: "Отозванная трансляция не должна хранить снимок.",
      });
    }
  });

export type TournamentTvServerSnapshot = z.infer<
  typeof tournamentTvServerSnapshotSchema
>;
export type TournamentTvStoredStream = z.infer<
  typeof tournamentTvStoredStreamSchema
>;

export interface CreateTournamentTvStreamInput {
  streamId: string;
  ownerTokenHash: string;
  viewerTokenHash: string;
  publisherLeaseTokenHash: string;
  remoteTokenHash?: string;
  snapshot: TournamentTvSnapshotPayload;
  now: number;
}

export type ClaimTournamentTvLeaseResult =
  | "acquired"
  | "busy"
  | "unauthorized"
  | "expired"
  | "revoked";

export type PublishTournamentTvSnapshotResult =
  | { status: "published"; snapshot: TournamentTvServerSnapshot }
  | { status: "rate-limited" }
  | { status: "unauthorized" }
  | { status: "lease-lost" }
  | { status: "stale" }
  | { status: "expired" }
  | { status: "revoked" };

export type TournamentTvHeartbeatResult =
  | "refreshed"
  | "rate-limited"
  | "unauthorized"
  | "lease-lost"
  | "expired"
  | "revoked";

export type RevokeTournamentTvStreamResult =
  | "revoked"
  | "already-revoked"
  | "unauthorized"
  | "expired";

export type ClaimTournamentTvRemoteResult =
  | "acquired"
  | "busy"
  | "unauthorized"
  | "expired"
  | "revoked";

export type TournamentTvRemoteLeaseResult =
  | "refreshed"
  | "rate-limited"
  | "lease-lost"
  | "expired"
  | "revoked";

export type TournamentTvRemoteReleaseResult =
  | "released"
  | "lease-lost"
  | "expired"
  | "revoked";

export type SubmitTournamentTvRemoteCommandResult =
  | "queued"
  | "duplicate"
  | "queue-full"
  | "unauthorized"
  | "expired"
  | "revoked";

export type ReadTournamentTvRemoteCommandStatusResult =
  | { status: "active"; commandStatus: TournamentTvRemoteCommandStatus }
  | { status: "rate-limited" }
  | { status: "unauthorized" }
  | { status: "expired" }
  | { status: "revoked" }
  | { status: "not-found" };

export type ReadPendingTournamentTvRemoteCommandsResult =
  | {
      status: "active";
      commands: TournamentTvRemoteCommandEnvelope[];
      remoteConnected: boolean;
    }
  | { status: "rate-limited" }
  | { status: "lease-lost" }
  | { status: "unauthorized" }
  | { status: "expired" }
  | { status: "revoked" };

export type AcknowledgeTournamentTvRemoteCommandResult =
  | "acknowledged"
  | "rate-limited"
  | "already-completed"
  | "not-found"
  | "lease-lost"
  | "unauthorized"
  | "expired"
  | "revoked";

export interface TournamentTvViewerReadRateLimit {
  bucketHash: string;
  limit: number;
}

export interface TournamentTvSnapshotPublishRateLimit {
  bucketHash: string;
  limit: number;
}

export interface TournamentTvHeartbeatRateLimit {
  bucketHash: string;
  limit: number;
}

export interface TournamentTvRemoteCommandReadRateLimit {
  bucketHash: string;
  limit: number;
}

export interface TournamentTvRemoteHeartbeatRateLimit {
  bucketHash: string;
  limit: number;
}

export interface TournamentTvRemoteCommandAckRateLimit {
  bucketHash: string;
  limit: number;
}

export type ReadTournamentTvStreamResult =
  | {
      status: "active";
      snapshot: TournamentTvServerSnapshot;
      lastHeartbeatAt: number;
    }
  | { status: "rate-limited" }
  | { status: "revoked" }
  | { status: "unauthorized" }
  | { status: "expired" };

/**
 * Storage boundary for short-lived remote tournament streams.
 *
 * Implementations must make lease checks and stream mutations atomic. Never
 * expose stored token hashes or the complete stored record to API consumers.
 */
export interface TournamentTvRepository {
  createStream(input: CreateTournamentTvStreamInput): Promise<boolean>;

  claimPublisherLease(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
  ): Promise<ClaimTournamentTvLeaseResult>;

  publishSnapshot(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    snapshot: TournamentTvSnapshotPayload,
    now: number,
    rateLimit?: TournamentTvSnapshotPublishRateLimit,
  ): Promise<PublishTournamentTvSnapshotResult>;

  heartbeat(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    now: number,
    rateLimit?: TournamentTvHeartbeatRateLimit,
  ): Promise<TournamentTvHeartbeatResult>;

  getViewerSnapshot(
    streamId: string,
    viewerTokenHash: string,
    rateLimit?: TournamentTvViewerReadRateLimit,
  ): Promise<ReadTournamentTvStreamResult>;

  claimRemoteControl(
    streamId: string,
    remoteTokenHash: string,
    remoteSessionTokenHash: string,
  ): Promise<ClaimTournamentTvRemoteResult>;

  heartbeatRemoteControl(
    streamId: string,
    remoteSessionTokenHash: string,
    rateLimit?: TournamentTvRemoteHeartbeatRateLimit,
  ): Promise<TournamentTvRemoteLeaseResult>;

  releaseRemoteControl(
    streamId: string,
    remoteSessionTokenHash: string,
  ): Promise<TournamentTvRemoteReleaseResult>;

  enqueueRemoteCommand(
    streamId: string,
    remoteSessionTokenHash: string,
    command: TournamentTvRemoteCommandEnvelope,
  ): Promise<SubmitTournamentTvRemoteCommandResult>;

  getRemoteCommandStatus(
    streamId: string,
    remoteSessionTokenHash: string,
    commandId: string,
    rateLimit?: TournamentTvRemoteCommandReadRateLimit,
  ): Promise<ReadTournamentTvRemoteCommandStatusResult>;

  getPendingRemoteCommands(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    rateLimit?: TournamentTvRemoteCommandReadRateLimit,
  ): Promise<ReadPendingTournamentTvRemoteCommandsResult>;

  acknowledgeRemoteCommand(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    commandId: string,
    status: "applied" | "rejected",
    message: string | null,
    now: number,
    rateLimit?: TournamentTvRemoteCommandAckRateLimit,
  ): Promise<AcknowledgeTournamentTvRemoteCommandResult>;

  revokeStream(
    streamId: string,
    ownerTokenHash: string,
    now: number,
  ): Promise<RevokeTournamentTvStreamResult>;

  consumeRateLimit(bucketHash: string, limit: number): Promise<boolean>;
}

export function createTournamentTvServerSnapshot(
  snapshot: TournamentTvSnapshotPayload,
  revision: number,
  publishedAt: number,
): TournamentTvServerSnapshot {
  return tournamentTvServerSnapshotSchema.parse({
    ...snapshot,
    revision,
    publishedAt,
    serverDeadlineAt: snapshot.timer.isPaused
      ? null
      : publishedAt + snapshot.timer.remainingSecondsAtCapture * 1000,
  });
}
