import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  type TournamentTvRemoteCommandEnvelope,
  tournamentTvRemoteCommandEnvelopeSchema,
  tournamentTvRemoteCommandIdSchema,
  tournamentTvRemoteCommandStatusSchema,
} from "@/lib/tournamentTvRemote";
import {
  type AcknowledgeTournamentTvRemoteCommandResult,
  type ClaimTournamentTvLeaseResult,
  type ClaimTournamentTvRemoteResult,
  type CreateTournamentTvStreamInput,
  createTournamentTvServerSnapshot,
  type PublishTournamentTvSnapshotResult,
  type ReadPendingTournamentTvRemoteCommandsResult,
  type ReadTournamentTvRemoteCommandStatusResult,
  type ReadTournamentTvStreamResult,
  type RevokeTournamentTvStreamResult,
  type SubmitTournamentTvRemoteCommandResult,
  TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
  TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
  TOURNAMENT_TV_STREAM_TTL_SECONDS,
  type TournamentTvHeartbeatRateLimit,
  type TournamentTvHeartbeatResult,
  type TournamentTvRemoteCommandAckRateLimit,
  type TournamentTvRemoteCommandReadRateLimit,
  type TournamentTvRemoteHeartbeatRateLimit,
  type TournamentTvRemoteLeaseResult,
  type TournamentTvRemoteReleaseResult,
  type TournamentTvRepository,
  type TournamentTvSnapshotPublishRateLimit,
  type TournamentTvStoredStream,
  type TournamentTvViewerReadRateLimit,
  tournamentTvServerSnapshotSchema,
  tournamentTvStoredStreamSchema,
} from "@/lib/tournamentTvRepository";
import { tournamentTvSnapshotPayloadSchema } from "@/lib/tournamentTvSnapshot";
import { UpstashRedisRestClient } from "@/lib/upstashRedisRestClient";

const STREAM_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const TOKEN_HASH_PATTERN = /^[a-f0-9]{64}$/;
const REDIS_KEY_PREFIX_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9_-]*(?::[A-Za-z0-9][A-Za-z0-9_-]*)*$/;
const rateLimitBucketHashSchema = z.string().regex(TOKEN_HASH_PATTERN);
const REMOTE_COMMAND_QUEUE_LIMIT = 32;
const REMOTE_CONTROL_LEASE_SECONDS = 45;

export const TOURNAMENT_TV_REDIS_PRODUCTION_KEY_PREFIX = "twosevencall:tv:v1";
export const TOURNAMENT_TV_REDIS_DEVELOPMENT_KEY_PREFIX = "twosevencall:tv:dev";

export const TOURNAMENT_TV_REDIS_SCRIPTS = {
  createStream: `
    local existing = redis.call("EXISTS", KEYS[1])
    if existing == 1 then
      return 0
    end

    redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[3])
    redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[4])
    return 1
  `,
  getViewerSnapshotWithRateLimit: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return { "expired", "" }
    end

    local stream = cjson.decode(raw)
    if stream.viewerTokenHash ~= ARGV[1] then
      return { "unauthorized", "" }
    end
    if stream.status ~= "active" then
      return { "revoked", "" }
    end

    local count = redis.call("INCR", KEYS[2])
    if count == 1 then
      redis.call("EXPIRE", KEYS[2], ARGV[3])
    end
    if count > tonumber(ARGV[2]) then
      return { "rate-limited", "" }
    end

    return { "active", raw }
  `,
  claimRemoteControl: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.remoteTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if stream.status ~= "active" then
      return "revoked"
    end

    local activeLease = redis.call("GET", KEYS[2])
    if activeLease and activeLease ~= ARGV[2] then
      return "busy"
    end

    redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3])
    return "acquired"
  `,
  heartbeatRemoteControl: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[1] then
      return "lease-lost"
    end

    if #KEYS == 3 then
      local count = redis.call("INCR", KEYS[3])
      if count == 1 then
        redis.call("EXPIRE", KEYS[3], ARGV[4])
      end
      if count > tonumber(ARGV[3]) then
        return "rate-limited"
      end
    end

    redis.call("EXPIRE", KEYS[2], ARGV[2])
    return "refreshed"
  `,
  releaseRemoteControl: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[1] then
      return "lease-lost"
    end

    redis.call("DEL", KEYS[2])
    return "released"
  `,
  enqueueRemoteCommand: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[1] then
      return "unauthorized"
    end

    if redis.call("EXISTS", KEYS[5]) == 1 then
      return "duplicate"
    end
    if redis.call("LLEN", KEYS[3]) >= tonumber(ARGV[3]) then
      return "queue-full"
    end

    redis.call("RPUSH", KEYS[3], ARGV[2])
    redis.call("SET", KEYS[4], ARGV[4], "EX", ARGV[5])
    redis.call("SET", KEYS[5], ARGV[6], "EX", ARGV[5])
    redis.call("EXPIRE", KEYS[3], ARGV[5])
    return "queued"
  `,
  getRemoteCommandStatus: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[1] then
      return "unauthorized"
    end

    if #KEYS >= 4 then
      local count = redis.call("INCR", KEYS[4])
      if count == 1 then
        redis.call("EXPIRE", KEYS[4], ARGV[3])
      end
      if count > tonumber(ARGV[2]) then
        return "rate-limited"
      end
    end

    local status = redis.call("GET", KEYS[3])
    if not status then
      return "not-found"
    end
    return status
  `,
  getPendingRemoteCommands: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.ownerTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[2] then
      return "lease-lost"
    end

    if #KEYS >= 5 then
      local count = redis.call("INCR", KEYS[5])
      if count == 1 then
        redis.call("EXPIRE", KEYS[5], ARGV[5])
      end
      if count > tonumber(ARGV[4]) then
        return "rate-limited"
      end
    end

    local ids = redis.call("LRANGE", KEYS[3], 0, -1)
    local commands = {}
    for _, commandId in ipairs(ids) do
      local command = redis.call("GET", ARGV[3] .. commandId)
      if command then
        table.insert(commands, cjson.decode(command))
      end
    end
    return cjson.encode({
      commands = commands,
      remoteConnected = redis.call("EXISTS", KEYS[4]) == 1
    })
  `,
  acknowledgeRemoteCommand: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.ownerTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[2] then
      return "lease-lost"
    end

    if #KEYS == 6 then
      local count = redis.call("INCR", KEYS[6])
      if count == 1 then
        redis.call("EXPIRE", KEYS[6], ARGV[9])
      end
      if count > tonumber(ARGV[8]) then
        return "rate-limited"
      end
    end

    local statusRaw = redis.call("GET", KEYS[4])
    if not statusRaw then
      return "not-found"
    end
    local status = cjson.decode(statusRaw)
    if status.status ~= "pending" then
      return "already-completed"
    end

    status.status = ARGV[4]
    status.completedAt = tonumber(ARGV[5])
    status.message = ARGV[6] ~= "" and ARGV[6] or cjson.null
    redis.call("SET", KEYS[4], cjson.encode(status), "EX", ARGV[7])
    redis.call("LREM", KEYS[3], 1, ARGV[3])
    redis.call("DEL", KEYS[5])
    return "acknowledged"
  `,
  claimPublisherLease: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.ownerTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if stream.status ~= "active" then
      return "revoked"
    end
    if redis.call("EXISTS", KEYS[2]) == 1 then
      return "busy"
    end

    redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3], "NX")
    return "acquired"
  `,
  publishSnapshot: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.ownerTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[2] then
      return "lease-lost"
    end
    if stream.status ~= "active" then
      return "revoked"
    end

    if #KEYS == 3 then
      local count = redis.call("INCR", KEYS[3])
      if count == 1 then
        redis.call("EXPIRE", KEYS[3], ARGV[7])
      end
      if count > tonumber(ARGV[6]) then
        return "rate-limited"
      end
    end

    local payload = cjson.decode(ARGV[3])
    if tonumber(payload.capturedAt) <= tonumber(stream.snapshot.capturedAt) then
      return "stale"
    end

    local now = tonumber(ARGV[4])
    local revision = tonumber(stream.revision) + 1
    local deadline = cjson.null
    if payload.timer.isPaused ~= true then
      deadline = now + (tonumber(payload.timer.remainingSecondsAtCapture) * 1000)
    end

    payload.revision = revision
    payload.publishedAt = now
    payload.serverDeadlineAt = deadline
    stream.snapshot = payload
    stream.revision = revision
    stream.updatedAt = now

    redis.call("SET", KEYS[1], cjson.encode(stream), "EX", ARGV[5])
    return cjson.encode(payload)
  `,
  heartbeat: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.ownerTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if redis.call("GET", KEYS[2]) ~= ARGV[2] then
      return "lease-lost"
    end
    if stream.status ~= "active" then
      return "revoked"
    end

    if #KEYS == 4 then
      local count = redis.call("INCR", KEYS[4])
      if count == 1 then
        redis.call("EXPIRE", KEYS[4], ARGV[9])
      end
      if count > tonumber(ARGV[8]) then
        return "rate-limited"
      end
    end

    local now = tonumber(ARGV[3])
    stream.lastHeartbeatAt = now
    stream.updatedAt = now

    redis.call("SET", KEYS[1], cjson.encode(stream), "EX", ARGV[4])
    redis.call("EXPIRE", KEYS[2], ARGV[5])
    redis.call("EXPIRE", KEYS[3], ARGV[6])

    local pendingCommandIds = redis.call("LRANGE", KEYS[3], 0, -1)
    for _, commandId in ipairs(pendingCommandIds) do
      redis.call("EXPIRE", ARGV[7] .. commandId, ARGV[6])
      redis.call("EXPIRE", ARGV[7] .. commandId .. ":status", ARGV[6])
    end

    return "refreshed"
  `,
  revokeStream: `
    local raw = redis.call("GET", KEYS[1])
    if not raw then
      return "expired"
    end

    local stream = cjson.decode(raw)
    if stream.ownerTokenHash ~= ARGV[1] then
      return "unauthorized"
    end
    if stream.status == "revoked" then
      return "already-revoked"
    end

    stream.status = "revoked"
    stream.snapshot = cjson.null
    stream.updatedAt = tonumber(ARGV[2])

    redis.call("SET", KEYS[1], cjson.encode(stream), "EX", ARGV[3])

    local pendingCommandIds = redis.call("LRANGE", KEYS[4], 0, -1)
    for _, commandId in ipairs(pendingCommandIds) do
      redis.call("DEL", ARGV[4] .. commandId, ARGV[4] .. commandId .. ":status")
    end

    redis.call("DEL", KEYS[2], KEYS[3], KEYS[4])
    return "revoked"
  `,
  consumeRateLimit: `
    local count = redis.call("INCR", KEYS[1])
    if count == 1 then
      redis.call("EXPIRE", KEYS[1], ARGV[2])
    end
    if count > tonumber(ARGV[1]) then
      return 0
    end
    return 1
  `,
} as const;

export class TournamentTvRepositoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TournamentTvRepositoryError";
  }
}

function validateRedisKeyPrefix(value: string): string {
  if (value.length > 128 || !REDIS_KEY_PREFIX_PATTERN.test(value)) {
    throw new TournamentTvRepositoryError("Redis key prefix is invalid.");
  }

  return value;
}

export function resolveTournamentTvRedisKeyPrefix(
  vercelEnv = process.env.VERCEL_ENV,
  configuredPrefix = process.env.TOURNAMENT_TV_REDIS_KEY_PREFIX,
): string {
  const prefix =
    configuredPrefix?.trim() ||
    (vercelEnv === "production"
      ? TOURNAMENT_TV_REDIS_PRODUCTION_KEY_PREFIX
      : TOURNAMENT_TV_REDIS_DEVELOPMENT_KEY_PREFIX);

  return validateRedisKeyPrefix(prefix);
}

function streamKey(streamId: string, keyPrefix: string): string {
  if (!STREAM_ID_PATTERN.test(streamId)) {
    throw new TournamentTvRepositoryError(
      "Tournament TV stream ID is invalid.",
    );
  }

  return `${keyPrefix}:stream:${streamId}`;
}

function publisherLeaseKey(streamId: string, keyPrefix: string): string {
  return `${streamKey(streamId, keyPrefix)}:publisher-lease`;
}

function remoteControlLeaseKey(streamId: string, keyPrefix: string): string {
  return `${streamKey(streamId, keyPrefix)}:remote-control-lease`;
}

function remotePendingCommandsKey(streamId: string, keyPrefix: string): string {
  return `${streamKey(streamId, keyPrefix)}:remote:pending`;
}

function remoteCommandKey(
  streamId: string,
  commandId: string,
  keyPrefix: string,
): string {
  if (!tournamentTvRemoteCommandIdSchema.safeParse(commandId).success) {
    throw new TournamentTvRepositoryError("Remote command ID is invalid.");
  }

  return `${streamKey(streamId, keyPrefix)}:remote:command:${commandId}`;
}

function remoteCommandStatusKey(
  streamId: string,
  commandId: string,
  keyPrefix: string,
): string {
  return `${remoteCommandKey(streamId, commandId, keyPrefix)}:status`;
}

function rateLimitKey(bucketHash: string, keyPrefix: string): string {
  if (!rateLimitBucketHashSchema.safeParse(bucketHash).success) {
    throw new TournamentTvRepositoryError("Rate-limit bucket hash is invalid.");
  }

  return `${keyPrefix}:rate:${bucketHash}`;
}

function assertTokenHash(value: string): void {
  if (!TOKEN_HASH_PATTERN.test(value)) {
    throw new TournamentTvRepositoryError("Capability token hash is invalid.");
  }
}

function compareTokenHashes(left: string, right: string): boolean {
  if (!TOKEN_HASH_PATTERN.test(left) || !TOKEN_HASH_PATTERN.test(right)) {
    return false;
  }

  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function restoreMissingNullableFields(
  value: Record<string, unknown>,
  fields: readonly string[],
): Record<string, unknown> {
  let normalized = value;

  for (const field of fields) {
    if (!Object.hasOwn(normalized, field)) {
      normalized = { ...normalized, [field]: null };
    }
  }

  return normalized;
}

function normalizeRemoteCommandStatusAfterLuaRoundTrip(
  value: unknown,
): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const commandStatus = value as Record<string, unknown>;
  let normalized = restoreMissingNullableFields(commandStatus, ["message"]);

  // A pending command has not been acknowledged yet, so a missing completion
  // timestamp is unambiguously null after a Lua CJSON round-trip.
  if (normalized.status === "pending") {
    normalized = restoreMissingNullableFields(normalized, ["completedAt"]);
  }

  return normalized;
}

function normalizeBreakLevelAfterLuaRoundTrip(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const level = value as Record<string, unknown>;
  if (level.isBreak !== true) return value;

  // A break level has no number or blind values. Lua CJSON may omit these
  // nullable fields when the stored snapshot is decoded and encoded again.
  return restoreMissingNullableFields(level, [
    "levelNumber",
    "smallBlind",
    "bigBlind",
    "ante",
  ]);
}

function normalizeSnapshotAfterLuaRoundTrip(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const snapshot = value as Record<string, unknown>;
  let normalizedSnapshot = snapshot;
  let changed = false;

  // Redis Lua CJSON can omit nullable object fields when their value is
  // cjson.null. Restore them only where the contract makes null unambiguous.
  // Do not repair a missing deadline for a running timer: that remains invalid.
  const timer = snapshot.timer;
  if (
    !Object.hasOwn(snapshot, "serverDeadlineAt") &&
    typeof timer === "object" &&
    timer !== null &&
    !Array.isArray(timer) &&
    (timer as Record<string, unknown>).isPaused === true
  ) {
    normalizedSnapshot = { ...normalizedSnapshot, serverDeadlineAt: null };
    changed = true;
  }

  for (const field of ["currentLevel", "nextLevel"] as const) {
    const normalizedLevel = normalizeBreakLevelAfterLuaRoundTrip(
      snapshot[field],
    );
    if (normalizedLevel !== snapshot[field]) {
      normalizedSnapshot = {
        ...normalizedSnapshot,
        [field]: normalizedLevel,
      };
      changed = true;
    }
  }

  const participants = snapshot.participants;
  if (typeof participants === "object" && participants !== null) {
    if (!Array.isArray(participants)) {
      if (Object.keys(participants).length === 0) {
        // Redis Lua CJSON cannot distinguish [] from {} after decoding an
        // empty array, so a heartbeat/publish round-trip can encode {}.
        normalizedSnapshot = { ...normalizedSnapshot, participants: [] };
        changed = true;
      }
    } else {
      let participantsChanged = false;
      const normalizedParticipants = participants.map((participant) => {
        if (
          typeof participant !== "object" ||
          participant === null ||
          Array.isArray(participant)
        ) {
          return participant;
        }

        const normalizedParticipant = restoreMissingNullableFields(
          participant as Record<string, unknown>,
          ["stack", "finishPlace"],
        );
        if (normalizedParticipant !== participant) {
          participantsChanged = true;
        }

        return normalizedParticipant;
      });

      if (participantsChanged) {
        normalizedSnapshot = {
          ...normalizedSnapshot,
          participants: normalizedParticipants,
        };
        changed = true;
      }
    }
  }

  const stats = snapshot.stats;
  if (typeof stats === "object" && stats !== null && !Array.isArray(stats)) {
    const normalizedStats = restoreMissingNullableFields(
      stats as Record<string, unknown>,
      ["averageStack", "averageStackInBigBlinds"],
    );
    if (normalizedStats !== stats) {
      normalizedSnapshot = { ...normalizedSnapshot, stats: normalizedStats };
      changed = true;
    }
  }

  return changed ? normalizedSnapshot : value;
}
function normalizeStoredStreamAfterLuaRoundTrip(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const stream = value as Record<string, unknown>;
  if (
    typeof stream.snapshot !== "object" ||
    stream.snapshot === null ||
    Array.isArray(stream.snapshot)
  ) {
    return value;
  }

  return {
    ...stream,
    snapshot: normalizeSnapshotAfterLuaRoundTrip(stream.snapshot),
  };
}

function parseStoredStream(value: string): TournamentTvStoredStream {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new TournamentTvRepositoryError(
      "Tournament TV stream data is corrupted.",
    );
  }

  const normalized = normalizeStoredStreamAfterLuaRoundTrip(parsed);
  const result = tournamentTvStoredStreamSchema.safeParse(normalized);
  if (!result.success) {
    const issueSummary = result.error.issues
      .slice(0, 8)
      .map(
        (issue) => `${issue.path.map(String).join(".") || "$"}:${issue.code}`,
      )
      .join(",");
    throw new TournamentTvRepositoryError(
      `Tournament TV stream data failed validation (${issueSummary}).`,
    );
  }

  return result.data;
}

function parseServerSnapshot(value: unknown) {
  if (typeof value !== "string") {
    throw new TournamentTvRepositoryError(
      "Redis did not return a valid tournament TV snapshot.",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new TournamentTvRepositoryError(
      "Redis returned a malformed tournament TV snapshot.",
    );
  }

  const normalized = normalizeSnapshotAfterLuaRoundTrip(parsed);
  const storedStream = tournamentTvServerSnapshotSchema.safeParse(normalized);
  if (!storedStream.success) {
    const issueSummary = storedStream.error.issues
      .slice(0, 8)
      .map(
        (issue) => `${issue.path.map(String).join(".") || "$"}:${issue.code}`,
      )
      .join(",");
    throw new TournamentTvRepositoryError(
      `Redis snapshot failed validation (${issueSummary}).`,
    );
  }

  return storedStream.data;
}

function parseScriptResult<Result extends string>(
  value: unknown,
  allowed: readonly Result[],
): Result {
  if (typeof value !== "string" || !allowed.includes(value as Result)) {
    throw new TournamentTvRepositoryError(
      "Redis returned an unexpected tournament TV operation result.",
    );
  }

  return value as Result;
}

type RedisCommandClient = Pick<UpstashRedisRestClient, "command">;

export class UpstashTournamentTvRepository implements TournamentTvRepository {
  private readonly keyPrefix: string;

  constructor(
    private readonly redis: RedisCommandClient,
    keyPrefix = TOURNAMENT_TV_REDIS_PRODUCTION_KEY_PREFIX,
  ) {
    this.keyPrefix = validateRedisKeyPrefix(keyPrefix);
  }

  async createStream(input: CreateTournamentTvStreamInput): Promise<boolean> {
    const key = streamKey(input.streamId, this.keyPrefix);
    const leaseKey = publisherLeaseKey(input.streamId, this.keyPrefix);
    assertTokenHash(input.ownerTokenHash);
    assertTokenHash(input.viewerTokenHash);
    assertTokenHash(input.publisherLeaseTokenHash);
    if (input.remoteTokenHash) assertTokenHash(input.remoteTokenHash);

    if (!Number.isSafeInteger(input.now) || input.now <= 0) {
      throw new TournamentTvRepositoryError(
        "Stream creation timestamp is invalid.",
      );
    }

    const snapshot = createTournamentTvServerSnapshot(
      tournamentTvSnapshotPayloadSchema.parse(input.snapshot),
      1,
      input.now,
    );
    const record = tournamentTvStoredStreamSchema.parse({
      schemaVersion: 1,
      streamId: input.streamId,
      status: "active",
      ownerTokenHash: input.ownerTokenHash,
      viewerTokenHash: input.viewerTokenHash,
      remoteTokenHash: input.remoteTokenHash ?? null,
      createdAt: input.now,
      updatedAt: input.now,
      lastHeartbeatAt: input.now,
      revision: 1,
      snapshot,
    });

    const result = await this.redis.command<number | string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.createStream,
      2,
      key,
      leaseKey,
      JSON.stringify(record),
      input.publisherLeaseTokenHash,
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
    ]);

    return result === 1 || result === "1";
  }

  async claimPublisherLease(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
  ): Promise<ClaimTournamentTvLeaseResult> {
    assertTokenHash(ownerTokenHash);
    assertTokenHash(publisherLeaseTokenHash);

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.claimPublisherLease,
      2,
      streamKey(streamId, this.keyPrefix),
      publisherLeaseKey(streamId, this.keyPrefix),
      ownerTokenHash,
      publisherLeaseTokenHash,
      TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
    ]);

    return parseScriptResult<ClaimTournamentTvLeaseResult>(result, [
      "acquired",
      "busy",
      "unauthorized",
      "expired",
      "revoked",
    ]);
  }

  async publishSnapshot(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    snapshot: Parameters<TournamentTvRepository["publishSnapshot"]>[3],
    now: number,
    rateLimit?: TournamentTvSnapshotPublishRateLimit,
  ): Promise<PublishTournamentTvSnapshotResult> {
    assertTokenHash(ownerTokenHash);
    assertTokenHash(publisherLeaseTokenHash);
    const parsedSnapshot = tournamentTvSnapshotPayloadSchema.parse(snapshot);

    if (!Number.isSafeInteger(now) || now <= 0) {
      throw new TournamentTvRepositoryError("Snapshot timestamp is invalid.");
    }

    if (
      rateLimit &&
      (!Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 100)
    ) {
      throw new TournamentTvRepositoryError(
        "Snapshot publish rate-limit threshold is invalid.",
      );
    }

    const keys = [
      streamKey(streamId, this.keyPrefix),
      publisherLeaseKey(streamId, this.keyPrefix),
    ];
    const args: (string | number)[] = [
      ownerTokenHash,
      publisherLeaseTokenHash,
      JSON.stringify(parsedSnapshot),
      now,
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
    ];

    if (rateLimit) {
      keys.push(rateLimitKey(rateLimit.bucketHash, this.keyPrefix));
      args.push(rateLimit.limit, TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.publishSnapshot,
      keys.length,
      ...keys,
      ...args,
    ]);

    if (result === "rate-limited") return { status: "rate-limited" };
    if (result === "unauthorized") return { status: "unauthorized" };
    if (result === "lease-lost") return { status: "lease-lost" };
    if (result === "stale") return { status: "stale" };
    if (result === "expired") return { status: "expired" };
    if (result === "revoked") return { status: "revoked" };

    return {
      status: "published",
      snapshot: parseServerSnapshot(result),
    };
  }

  async heartbeat(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    now: number,
    rateLimit?: TournamentTvHeartbeatRateLimit,
  ): Promise<TournamentTvHeartbeatResult> {
    assertTokenHash(ownerTokenHash);
    assertTokenHash(publisherLeaseTokenHash);

    if (!Number.isSafeInteger(now) || now <= 0) {
      throw new TournamentTvRepositoryError("Heartbeat timestamp is invalid.");
    }

    const keys: (string | number)[] = [
      streamKey(streamId, this.keyPrefix),
      publisherLeaseKey(streamId, this.keyPrefix),
      remotePendingCommandsKey(streamId, this.keyPrefix),
    ];
    const args: (string | number)[] = [
      ownerTokenHash,
      publisherLeaseTokenHash,
      now,
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      `${streamKey(streamId, this.keyPrefix)}:remote:command:`,
    ];

    if (rateLimit) {
      if (
        !Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 100
      ) {
        throw new TournamentTvRepositoryError(
          "Publisher heartbeat rate-limit threshold is invalid.",
        );
      }

      keys.push(rateLimitKey(rateLimit.bucketHash, this.keyPrefix));
      args.push(rateLimit.limit, TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.heartbeat,
      keys.length,
      ...keys,
      ...args,
    ]);

    return parseScriptResult<TournamentTvHeartbeatResult>(result, [
      "refreshed",
      "rate-limited",
      "unauthorized",
      "lease-lost",
      "expired",
      "revoked",
    ]);
  }

  async getViewerSnapshot(
    streamId: string,
    viewerTokenHash: string,
    rateLimit?: TournamentTvViewerReadRateLimit,
  ): Promise<ReadTournamentTvStreamResult> {
    assertTokenHash(viewerTokenHash);

    let raw: string | null;
    if (rateLimit) {
      if (
        !Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 100
      ) {
        throw new TournamentTvRepositoryError(
          "Viewer rate-limit threshold is invalid.",
        );
      }

      const result = await this.redis.command<unknown>([
        "EVAL",
        TOURNAMENT_TV_REDIS_SCRIPTS.getViewerSnapshotWithRateLimit,
        2,
        streamKey(streamId, this.keyPrefix),
        rateLimitKey(rateLimit.bucketHash, this.keyPrefix),
        viewerTokenHash,
        rateLimit.limit,
        TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
      ]);

      if (
        !Array.isArray(result) ||
        result.length !== 2 ||
        typeof result[0] !== "string" ||
        typeof result[1] !== "string"
      ) {
        throw new TournamentTvRepositoryError(
          "Redis returned an unexpected viewer snapshot rate-limit result.",
        );
      }

      const [status, storedValue] = result;
      if (status === "rate-limited") return { status: "rate-limited" };
      if (status === "expired") return { status: "expired" };
      if (status === "unauthorized") return { status: "unauthorized" };
      if (status === "revoked") return { status: "revoked" };
      if (status !== "active") {
        throw new TournamentTvRepositoryError(
          "Redis returned an unexpected viewer snapshot status.",
        );
      }

      raw = storedValue;
    } else {
      raw = await this.redis.command<string | null>([
        "GET",
        streamKey(streamId, this.keyPrefix),
      ]);
    }

    if (raw === null) return { status: "expired" };

    const stream = parseStoredStream(raw);
    if (!compareTokenHashes(stream.viewerTokenHash, viewerTokenHash)) {
      return { status: "unauthorized" };
    }
    if (stream.status === "revoked") return { status: "revoked" };

    if (!stream.snapshot) {
      throw new TournamentTvRepositoryError(
        "Active tournament TV stream has no snapshot.",
      );
    }

    return {
      status: "active",
      snapshot: stream.snapshot,
      lastHeartbeatAt: stream.lastHeartbeatAt,
    };
  }

  async claimRemoteControl(
    streamId: string,
    remoteTokenHash: string,
    remoteSessionTokenHash: string,
  ): Promise<ClaimTournamentTvRemoteResult> {
    assertTokenHash(remoteTokenHash);
    assertTokenHash(remoteSessionTokenHash);

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.claimRemoteControl,
      2,
      streamKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
      remoteTokenHash,
      remoteSessionTokenHash,
      REMOTE_CONTROL_LEASE_SECONDS,
    ]);

    return parseScriptResult<ClaimTournamentTvRemoteResult>(result, [
      "acquired",
      "busy",
      "unauthorized",
      "expired",
      "revoked",
    ]);
  }

  async heartbeatRemoteControl(
    streamId: string,
    remoteSessionTokenHash: string,
    rateLimit?: TournamentTvRemoteHeartbeatRateLimit,
  ): Promise<TournamentTvRemoteLeaseResult> {
    assertTokenHash(remoteSessionTokenHash);

    if (
      rateLimit &&
      (!Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 120)
    ) {
      throw new TournamentTvRepositoryError(
        "Remote heartbeat rate-limit threshold is invalid.",
      );
    }

    const keys: (string | number)[] = [
      streamKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
    ];
    const args: (string | number)[] = [
      remoteSessionTokenHash,
      REMOTE_CONTROL_LEASE_SECONDS,
    ];
    if (rateLimit) {
      keys.push(rateLimitKey(rateLimit.bucketHash, this.keyPrefix));
      args.push(rateLimit.limit, TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.heartbeatRemoteControl,
      keys.length,
      ...keys,
      ...args,
    ]);

    return parseScriptResult<TournamentTvRemoteLeaseResult>(result, [
      "refreshed",
      "rate-limited",
      "lease-lost",
      "expired",
      "revoked",
    ]);
  }

  async releaseRemoteControl(
    streamId: string,
    remoteSessionTokenHash: string,
  ): Promise<TournamentTvRemoteReleaseResult> {
    assertTokenHash(remoteSessionTokenHash);

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.releaseRemoteControl,
      2,
      streamKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
      remoteSessionTokenHash,
    ]);

    return parseScriptResult<TournamentTvRemoteReleaseResult>(result, [
      "released",
      "lease-lost",
      "expired",
      "revoked",
    ]);
  }

  async enqueueRemoteCommand(
    streamId: string,
    remoteSessionTokenHash: string,
    command: TournamentTvRemoteCommandEnvelope,
  ): Promise<SubmitTournamentTvRemoteCommandResult> {
    assertTokenHash(remoteSessionTokenHash);
    const parsedCommand =
      tournamentTvRemoteCommandEnvelopeSchema.parse(command);
    const commandKey = remoteCommandKey(
      streamId,
      parsedCommand.commandId,
      this.keyPrefix,
    );
    const statusKey = remoteCommandStatusKey(
      streamId,
      parsedCommand.commandId,
      this.keyPrefix,
    );
    const pendingKey = remotePendingCommandsKey(streamId, this.keyPrefix);
    const initialStatus = tournamentTvRemoteCommandStatusSchema.parse({
      commandId: parsedCommand.commandId,
      status: "pending",
      createdAt: parsedCommand.createdAt,
      completedAt: null,
      message: null,
    });

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.enqueueRemoteCommand,
      5,
      streamKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
      pendingKey,
      commandKey,
      statusKey,
      remoteSessionTokenHash,
      parsedCommand.commandId,
      REMOTE_COMMAND_QUEUE_LIMIT,
      JSON.stringify(parsedCommand),
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      JSON.stringify(initialStatus),
    ]);

    return parseScriptResult<SubmitTournamentTvRemoteCommandResult>(result, [
      "queued",
      "duplicate",
      "queue-full",
      "unauthorized",
      "expired",
      "revoked",
    ]);
  }

  async getRemoteCommandStatus(
    streamId: string,
    remoteSessionTokenHash: string,
    commandId: string,
    rateLimit?: TournamentTvRemoteCommandReadRateLimit,
  ): Promise<ReadTournamentTvRemoteCommandStatusResult> {
    assertTokenHash(remoteSessionTokenHash);

    if (
      rateLimit &&
      (!Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 120)
    ) {
      throw new TournamentTvRepositoryError(
        "Remote command status rate-limit threshold is invalid.",
      );
    }

    const keys = [
      streamKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
      remoteCommandStatusKey(streamId, commandId, this.keyPrefix),
    ];
    const args: (string | number)[] = [remoteSessionTokenHash];
    if (rateLimit) {
      keys.push(rateLimitKey(rateLimit.bucketHash, this.keyPrefix));
      args.push(rateLimit.limit, TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.getRemoteCommandStatus,
      keys.length,
      ...keys,
      ...args,
    ]);

    if (result === "rate-limited") return { status: "rate-limited" };
    if (result === "unauthorized") return { status: "unauthorized" };
    if (result === "expired") return { status: "expired" };
    if (result === "revoked") return { status: "revoked" };
    if (result === "not-found") return { status: "not-found" };

    let parsed: unknown;
    try {
      parsed = JSON.parse(result);
    } catch {
      throw new TournamentTvRepositoryError(
        "Redis returned a malformed remote command status.",
      );
    }
    const normalizedStatus =
      normalizeRemoteCommandStatusAfterLuaRoundTrip(parsed);
    const status =
      tournamentTvRemoteCommandStatusSchema.safeParse(normalizedStatus);
    if (!status.success) {
      throw new TournamentTvRepositoryError(
        "Redis returned an invalid remote command status.",
      );
    }
    return { status: "active", commandStatus: status.data };
  }

  async getPendingRemoteCommands(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    rateLimit?: TournamentTvRemoteCommandReadRateLimit,
  ): Promise<ReadPendingTournamentTvRemoteCommandsResult> {
    assertTokenHash(ownerTokenHash);
    assertTokenHash(publisherLeaseTokenHash);

    if (
      rateLimit &&
      (!Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 120)
    ) {
      throw new TournamentTvRepositoryError(
        "Remote command queue rate-limit threshold is invalid.",
      );
    }

    const keys = [
      streamKey(streamId, this.keyPrefix),
      publisherLeaseKey(streamId, this.keyPrefix),
      remotePendingCommandsKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
    ];
    const args: (string | number)[] = [
      ownerTokenHash,
      publisherLeaseTokenHash,
      `${streamKey(streamId, this.keyPrefix)}:remote:command:`,
    ];
    if (rateLimit) {
      keys.push(rateLimitKey(rateLimit.bucketHash, this.keyPrefix));
      args.push(rateLimit.limit, TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.getPendingRemoteCommands,
      keys.length,
      ...keys,
      ...args,
    ]);

    if (result === "rate-limited") return { status: "rate-limited" };
    if (result === "lease-lost") return { status: "lease-lost" };
    if (result === "unauthorized") return { status: "unauthorized" };
    if (result === "expired") return { status: "expired" };
    if (result === "revoked") return { status: "revoked" };

    let parsed: unknown;
    try {
      parsed = JSON.parse(result);
    } catch {
      throw new TournamentTvRepositoryError(
        "Redis returned a malformed remote command queue.",
      );
    }

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new TournamentTvRepositoryError(
        "Redis returned an invalid remote command response.",
      );
    }

    const response = parsed as Record<string, unknown>;
    let commands = response.commands;
    // Redis Lua CJSON encodes an empty Lua table as {}, not [].
    if (
      typeof commands === "object" &&
      commands !== null &&
      !Array.isArray(commands) &&
      Object.keys(commands).length === 0
    ) {
      commands = [];
    }

    if (
      !Array.isArray(commands) ||
      typeof response.remoteConnected !== "boolean"
    ) {
      throw new TournamentTvRepositoryError(
        "Redis returned an invalid remote command queue or presence flag.",
      );
    }

    return {
      status: "active",
      remoteConnected: response.remoteConnected,
      commands: commands.map((item) =>
        tournamentTvRemoteCommandEnvelopeSchema.parse(item),
      ),
    };
  }

  async acknowledgeRemoteCommand(
    streamId: string,
    ownerTokenHash: string,
    publisherLeaseTokenHash: string,
    commandId: string,
    status: "applied" | "rejected",
    message: string | null,
    now: number,
    rateLimit?: TournamentTvRemoteCommandAckRateLimit,
  ): Promise<AcknowledgeTournamentTvRemoteCommandResult> {
    assertTokenHash(ownerTokenHash);
    assertTokenHash(publisherLeaseTokenHash);
    if (!Number.isSafeInteger(now) || now <= 0) {
      throw new TournamentTvRepositoryError(
        "Remote command acknowledgement timestamp is invalid.",
      );
    }
    const acknowledgement = tournamentTvRemoteCommandStatusSchema.pick({
      commandId: true,
    });
    acknowledgement.parse({ commandId });

    const keys: (string | number)[] = [
      streamKey(streamId, this.keyPrefix),
      publisherLeaseKey(streamId, this.keyPrefix),
      remotePendingCommandsKey(streamId, this.keyPrefix),
      remoteCommandStatusKey(streamId, commandId, this.keyPrefix),
      remoteCommandKey(streamId, commandId, this.keyPrefix),
    ];
    const args: (string | number)[] = [
      ownerTokenHash,
      publisherLeaseTokenHash,
      commandId,
      status,
      now,
      message ?? "",
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
    ];

    if (rateLimit) {
      if (
        !Number.isSafeInteger(rateLimit.limit) ||
        rateLimit.limit < 1 ||
        rateLimit.limit > 120
      ) {
        throw new TournamentTvRepositoryError(
          "Remote command acknowledgement rate-limit threshold is invalid.",
        );
      }

      keys.push(rateLimitKey(rateLimit.bucketHash, this.keyPrefix));
      args.push(rateLimit.limit, TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.acknowledgeRemoteCommand,
      keys.length,
      ...keys,
      ...args,
    ]);

    return parseScriptResult<AcknowledgeTournamentTvRemoteCommandResult>(
      result,
      [
        "acknowledged",
        "rate-limited",
        "already-completed",
        "not-found",
        "lease-lost",
        "unauthorized",
        "expired",
        "revoked",
      ],
    );
  }

  async revokeStream(
    streamId: string,
    ownerTokenHash: string,
    now: number,
  ): Promise<RevokeTournamentTvStreamResult> {
    assertTokenHash(ownerTokenHash);

    if (!Number.isSafeInteger(now) || now <= 0) {
      throw new TournamentTvRepositoryError("Revocation timestamp is invalid.");
    }

    const result = await this.redis.command<string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.revokeStream,
      4,
      streamKey(streamId, this.keyPrefix),
      publisherLeaseKey(streamId, this.keyPrefix),
      remoteControlLeaseKey(streamId, this.keyPrefix),
      remotePendingCommandsKey(streamId, this.keyPrefix),
      ownerTokenHash,
      now,
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      `${streamKey(streamId, this.keyPrefix)}:remote:command:`,
    ]);

    return parseScriptResult<RevokeTournamentTvStreamResult>(result, [
      "revoked",
      "already-revoked",
      "unauthorized",
      "expired",
    ]);
  }

  async consumeRateLimit(bucketHash: string, limit: number): Promise<boolean> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new TournamentTvRepositoryError("Rate-limit threshold is invalid.");
    }

    const result = await this.redis.command<number | string>([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.consumeRateLimit,
      1,
      rateLimitKey(bucketHash, this.keyPrefix),
      limit,
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    ]);

    return result === 1 || result === "1";
  }
}

/** Creates the production adapter without opening a network connection. */
export function createUpstashTournamentTvRepositoryFromEnv(): UpstashTournamentTvRepository {
  return new UpstashTournamentTvRepository(
    UpstashRedisRestClient.fromEnv(),
    resolveTournamentTvRedisKeyPrefix(),
  );
}
