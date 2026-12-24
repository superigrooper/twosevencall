import { describe, expect, it } from "vitest";
import {
  tournamentTvRemoteCommandEnvelopeSchema,
  tournamentTvRemoteCommandStatusSchema,
} from "@/lib/tournamentTvRemote";
import {
  createTournamentTvServerSnapshot,
  TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
  TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
  TOURNAMENT_TV_STREAM_TTL_SECONDS,
  tournamentTvStoredStreamSchema,
} from "@/lib/tournamentTvRepository";
import { tournamentTvSnapshotPayloadSchema } from "@/lib/tournamentTvSnapshot";
import type {
  UpstashRedisCommandPart,
  UpstashRedisRestClient,
} from "@/lib/upstashRedisRestClient";
import {
  resolveTournamentTvRedisKeyPrefix,
  TOURNAMENT_TV_REDIS_DEVELOPMENT_KEY_PREFIX,
  TOURNAMENT_TV_REDIS_PRODUCTION_KEY_PREFIX,
  TOURNAMENT_TV_REDIS_SCRIPTS,
  TournamentTvRepositoryError,
  UpstashTournamentTvRepository,
} from "@/lib/upstashTournamentTvRepository";

const streamId = "S".repeat(32);
const ownerHash = "a".repeat(64);
const viewerHash = "b".repeat(64);
const leaseHash = "c".repeat(64);
const rateBucketHash = "d".repeat(64);
const remoteHash = "e".repeat(64);
const remoteSessionHash = "f".repeat(64);
const remoteCommandId = "R".repeat(32);
const remoteCommand = tournamentTvRemoteCommandEnvelopeSchema.parse({
  commandId: remoteCommandId,
  createdAt: 1_800_000_000_000,
  command: { type: "timer.pause" },
});
const now = 1_800_000_000_000;

const snapshot = tournamentTvSnapshotPayloadSchema.parse({
  schemaVersion: 1,
  capturedAt: now,
  tournament: {
    name: "Friday Tournament",
    status: "running",
  },
  timer: {
    isPaused: false,
    remainingSecondsAtCapture: 75,
  },
  currentLevel: null,
  nextLevel: null,
  participants: [],
  stats: {
    activePlayers: 0,
    registeredPlayers: 0,
    averageStack: null,
    averageStackInBigBlinds: null,
  },
});

function createStoredStream(status: "active" | "revoked" = "active") {
  const serverSnapshot = createTournamentTvServerSnapshot(snapshot, 2, now);

  return tournamentTvStoredStreamSchema.parse({
    schemaVersion: 1,
    streamId,
    status,
    ownerTokenHash: ownerHash,
    viewerTokenHash: viewerHash,
    remoteTokenHash: remoteHash,
    createdAt: now,
    updatedAt: now,
    lastHeartbeatAt: now,
    revision: 2,
    snapshot: status === "active" ? serverSnapshot : null,
  });
}

function createRedisStub(
  handler: (parts: readonly UpstashRedisCommandPart[]) => unknown,
) {
  const calls: UpstashRedisCommandPart[][] = [];
  const client: Pick<UpstashRedisRestClient, "command"> = {
    async command<Result>(parts: readonly UpstashRedisCommandPart[]) {
      calls.push([...parts]);
      return handler(parts) as Result;
    },
  };

  return { client, calls };
}

describe("UpstashTournamentTvRepository", () => {
  it("uses separate local and production defaults for Redis key namespaces", () => {
    expect(resolveTournamentTvRedisKeyPrefix("development")).toBe(
      TOURNAMENT_TV_REDIS_DEVELOPMENT_KEY_PREFIX,
    );
    expect(resolveTournamentTvRedisKeyPrefix("preview")).toBe(
      TOURNAMENT_TV_REDIS_DEVELOPMENT_KEY_PREFIX,
    );
    expect(resolveTournamentTvRedisKeyPrefix("production")).toBe(
      TOURNAMENT_TV_REDIS_PRODUCTION_KEY_PREFIX,
    );
    expect(
      resolveTournamentTvRedisKeyPrefix("development", "custom:tv:test"),
    ).toBe("custom:tv:test");
    expect(() =>
      resolveTournamentTvRedisKeyPrefix("development", "invalid prefix"),
    ).toThrow(TournamentTvRepositoryError);
  });

  it("uses the configured namespace for stream, lease and rate-limit keys", async () => {
    const keyPrefix = TOURNAMENT_TV_REDIS_DEVELOPMENT_KEY_PREFIX;
    const stored = createStoredStream();
    const { client, calls } = createRedisStub((parts) =>
      parts[0] === "GET" ? JSON.stringify(stored) : 1,
    );
    const repository = new UpstashTournamentTvRepository(client, keyPrefix);

    await repository.createStream({
      streamId,
      ownerTokenHash: ownerHash,
      viewerTokenHash: viewerHash,
      publisherLeaseTokenHash: leaseHash,
      snapshot,
      now,
    });
    await repository.getViewerSnapshot(streamId, viewerHash);
    await repository.consumeRateLimit(rateBucketHash, 5);

    expect(calls[0][3]).toBe(`${keyPrefix}:stream:${streamId}`);
    expect(calls[0][4]).toBe(`${keyPrefix}:stream:${streamId}:publisher-lease`);
    expect(calls[1]).toEqual(["GET", `${keyPrefix}:stream:${streamId}`]);
    expect(calls[2][3]).toBe(`${keyPrefix}:rate:${rateBucketHash}`);
  });
  it("creates a stream and its initial publisher lease atomically with bounded TTLs", async () => {
    const { client, calls } = createRedisStub(() => 1);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: leaseHash,
        snapshot,
        now,
      }),
    ).resolves.toBe(true);

    expect(calls).toHaveLength(1);
    const command = calls[0];
    expect(command[0]).toBe("EVAL");
    expect(command[1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.createStream);
    expect(command[2]).toBe(2);
    expect(command[3]).toBe(`twosevencall:tv:v1:stream:${streamId}`);
    expect(command[4]).toBe(
      `twosevencall:tv:v1:stream:${streamId}:publisher-lease`,
    );

    const stored = JSON.parse(String(command[5])) as Record<string, unknown>;
    expect(stored).toMatchObject({
      schemaVersion: 1,
      streamId,
      status: "active",
      ownerTokenHash: ownerHash,
      viewerTokenHash: viewerHash,
      revision: 1,
      snapshot: {
        revision: 1,
        publishedAt: now,
        serverDeadlineAt: now + 75_000,
      },
    });
    expect(JSON.stringify(stored)).not.toContain("raw-owner-token");
    expect(command.slice(7)).toEqual([
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
    ]);
  });

  it("reports a stream ID collision instead of overwriting existing access data", async () => {
    const { client } = createRedisStub(() => 0);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: leaseHash,
        snapshot,
        now,
      }),
    ).resolves.toBe(false);
  });

  it("claims a publisher lease only after checking owner capability and active status", async () => {
    const { client, calls } = createRedisStub(() => "busy");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.claimPublisherLease(streamId, ownerHash, leaseHash),
    ).resolves.toBe("busy");

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.claimPublisherLease);
    expect(calls[0]).toContain(ownerHash);
    expect(calls[0]).toContain(leaseHash);
    expect(calls[0]).toContain(TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS);

    const script = String(calls[0][1]);
    expect(script.indexOf("stream.ownerTokenHash")).toBeLessThan(
      script.indexOf('stream.status ~= "active"'),
    );
    expect(script).toContain('"NX"');
    expect(script).toContain('"EX"');
  });

  it("publishes only with the active lease and derives the deadline from server time", async () => {
    const newerSnapshot = {
      ...snapshot,
      capturedAt: now + 1_000,
    };
    const expectedSnapshot = createTournamentTvServerSnapshot(
      newerSnapshot,
      3,
      now + 5_000,
    );
    const { client, calls } = createRedisStub(() =>
      JSON.stringify(expectedSnapshot),
    );
    const repository = new UpstashTournamentTvRepository(client);

    const result = await repository.publishSnapshot(
      streamId,
      ownerHash,
      leaseHash,
      newerSnapshot,
      now + 5_000,
    );

    expect(result).toEqual({
      status: "published",
      snapshot: expectedSnapshot,
    });
    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.publishSnapshot);
    expect(calls[0]).toContain(leaseHash);
    expect(calls[0]).toContain(TOURNAMENT_TV_STREAM_TTL_SECONDS);
    expect(expectedSnapshot).toMatchObject({
      revision: 3,
      publishedAt: now + 5_000,
      serverDeadlineAt: now + 80_000,
    });

    const script = String(calls[0][1]);
    expect(script.indexOf('redis.call("GET", KEYS[2])')).toBeLessThan(
      script.indexOf('stream.status ~= "active"'),
    );
    expect(script).toContain("payload.capturedAt");
    expect(script).toContain('return "stale"');
  });

  it("applies snapshot publish rate limits atomically after owner and lease checks", async () => {
    const rateLimit = { bucketHash: rateBucketHash, limit: 100 };
    const { client, calls } = createRedisStub(() => "rate-limited");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        snapshot,
        now,
        rateLimit,
      ),
    ).resolves.toEqual({ status: "rate-limited" });

    expect(calls[0][2]).toBe(3);
    expect(calls[0].slice(3, 6)).toEqual([
      `twosevencall:tv:v1:stream:${streamId}`,
      `twosevencall:tv:v1:stream:${streamId}:publisher-lease`,
      `twosevencall:tv:v1:rate:${rateBucketHash}`,
    ]);
    expect(calls[0].slice(6)).toEqual([
      ownerHash,
      leaseHash,
      JSON.stringify(snapshot),
      now,
      TOURNAMENT_TV_STREAM_TTL_SECONDS,
      100,
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    ]);

    const script = String(calls[0][1]);
    const incrementIndex = script.indexOf('redis.call("INCR", KEYS[3])');
    expect(script.indexOf("stream.ownerTokenHash ~= ARGV[1]")).toBeLessThan(
      incrementIndex,
    );
    expect(
      script.indexOf('redis.call("GET", KEYS[2]) ~= ARGV[2]'),
    ).toBeLessThan(incrementIndex);
    expect(script.indexOf('stream.status ~= "active"')).toBeLessThan(
      incrementIndex,
    );
    expect(incrementIndex).toBeLessThan(script.indexOf("local payload"));
    expect(script).toContain('redis.call("EXPIRE", KEYS[3], ARGV[7])');

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        snapshot,
        now,
        {
          bucketHash: rateBucketHash,
          limit: 101,
        },
      ),
    ).rejects.toThrow(TournamentTvRepositoryError);
    expect(calls).toHaveLength(1);
  });

  it("maps rate limits, lease loss, expiry and revocation without returning a partial snapshot", async () => {
    for (const status of [
      "rate-limited",
      "unauthorized",
      "lease-lost",
      "stale",
      "expired",
      "revoked",
    ] as const) {
      const { client } = createRedisStub(() => status);
      const repository = new UpstashTournamentTvRepository(client);

      await expect(
        repository.publishSnapshot(
          streamId,
          ownerHash,
          leaseHash,
          snapshot,
          now,
        ),
      ).resolves.toEqual({ status });
    }
  });

  it("refreshes heartbeat and both stream and lease TTLs atomically", async () => {
    const { client, calls } = createRedisStub(() => "refreshed");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.heartbeat(streamId, ownerHash, leaseHash, now + 20_000),
    ).resolves.toBe("refreshed");

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.heartbeat);
    expect(calls[0][2]).toBe(3);
    expect(calls[0][3]).toBe(`twosevencall:tv:v1:stream:${streamId}`);
    expect(calls[0][6]).toBe(ownerHash);
    expect(calls[0][7]).toBe(leaseHash);
    expect(calls[0][9]).toBe(TOURNAMENT_TV_STREAM_TTL_SECONDS);
    expect(calls[0][10]).toBe(TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS);
    expect(calls[0][11]).toBe(TOURNAMENT_TV_STREAM_TTL_SECONDS);
    expect(calls[0][12]).toBe(
      `twosevencall:tv:v1:stream:${streamId}:remote:command:`,
    );
    expect(String(calls[0][1])).toContain('redis.call("EXPIRE", KEYS[2]');
    expect(String(calls[0][1])).toContain('redis.call("EXPIRE", KEYS[3]');
    expect(String(calls[0][1])).toContain(
      'redis.call("EXPIRE", ARGV[7] .. commandId',
    );
  });

  it("applies an authenticated publisher-heartbeat rate limit in the atomic Lua operation", async () => {
    const { client, calls } = createRedisStub(() => "rate-limited");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.heartbeat(streamId, ownerHash, leaseHash, now + 20_000, {
        bucketHash: rateBucketHash,
        limit: 30,
      }),
    ).resolves.toBe("rate-limited");

    expect(calls[0][2]).toBe(4);
    expect(calls[0][6]).toBe(`twosevencall:tv:v1:rate:${rateBucketHash}`);
    expect(calls[0][7]).toBe(ownerHash);
    expect(calls[0][8]).toBe(leaseHash);
    expect(calls[0][14]).toBe(30);
    expect(calls[0][15]).toBe(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);

    const script = String(calls[0][1]);
    const rateIncrementIndex = script.indexOf('redis.call("INCR", KEYS[4])');
    expect(script.indexOf("stream.ownerTokenHash ~= ARGV[1]")).toBeLessThan(
      rateIncrementIndex,
    );
    expect(
      script.indexOf('redis.call("GET", KEYS[2]) ~= ARGV[2]'),
    ).toBeLessThan(rateIncrementIndex);
    expect(script.indexOf('stream.status ~= "active"')).toBeLessThan(
      rateIncrementIndex,
    );
    expect(rateIncrementIndex).toBeLessThan(
      script.indexOf("local now = tonumber(ARGV[3])"),
    );
    expect(script).toContain('redis.call("EXPIRE", KEYS[4], ARGV[9])');

    const invalid = createRedisStub(() => "refreshed");
    const invalidRepository = new UpstashTournamentTvRepository(invalid.client);
    await expect(
      invalidRepository.heartbeat(streamId, ownerHash, leaseHash, now, {
        bucketHash: rateBucketHash,
        limit: 101,
      }),
    ).rejects.toThrow("Publisher heartbeat rate-limit threshold is invalid.");
    expect(invalid.calls).toHaveLength(0);
  });

  it("claims a single remote-control lease using the remote capability", async () => {
    const { client, calls } = createRedisStub(() => "acquired");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.claimRemoteControl(streamId, remoteHash, remoteSessionHash),
    ).resolves.toBe("acquired");

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.claimRemoteControl);
    expect(calls[0][2]).toBe(2);
    expect(calls[0]).toContain(remoteHash);
    expect(calls[0]).toContain(remoteSessionHash);
    expect(calls[0]).toContain(45);
    expect(String(calls[0][1])).toContain('return "busy"');
  });

  it("renews the remote controller lease only while its token is active", async () => {
    const { client, calls } = createRedisStub(() => "refreshed");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.heartbeatRemoteControl(streamId, remoteSessionHash),
    ).resolves.toBe("refreshed");

    expect(calls[0][1]).toBe(
      TOURNAMENT_TV_REDIS_SCRIPTS.heartbeatRemoteControl,
    );
    expect(calls[0][2]).toBe(2);
    expect(calls[0]).toContain(remoteSessionHash);
    expect(String(calls[0][1])).toContain('redis.call("EXPIRE", KEYS[2]');
  });

  it("rate-limits remote heartbeats after validating the active lease", async () => {
    const { client, calls } = createRedisStub(() => "rate-limited");
    const repository = new UpstashTournamentTvRepository(client);
    const heartbeatBucketHash = "f".repeat(64);

    await expect(
      repository.heartbeatRemoteControl(streamId, remoteSessionHash, {
        bucketHash: heartbeatBucketHash,
        limit: 30,
      }),
    ).resolves.toBe("rate-limited");

    const script = String(calls[0][1]);
    expect(calls[0][2]).toBe(3);
    expect(calls[0][5]).toBe(
      `twosevencall:tv:v1:rate:${heartbeatBucketHash}`,
    );
    expect(calls[0][8]).toBe(30);
    expect(calls[0][9]).toBe(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    const rateIncrementIndex = script.indexOf('redis.call("INCR", KEYS[3])');
    expect(script.indexOf('stream.status ~= "active"')).toBeLessThan(
      rateIncrementIndex,
    );
    expect(script.indexOf('redis.call("GET", KEYS[2]) ~= ARGV[1]')).toBeLessThan(
      rateIncrementIndex,
    );
    expect(rateIncrementIndex).toBeLessThan(
      script.indexOf('redis.call("EXPIRE", KEYS[2], ARGV[2])'),
    );

    const invalid = createRedisStub(() => "refreshed");
    const invalidRepository = new UpstashTournamentTvRepository(invalid.client);
    await expect(
      invalidRepository.heartbeatRemoteControl(streamId, remoteSessionHash, {
        bucketHash: heartbeatBucketHash,
        limit: 121,
      }),
    ).rejects.toThrow("Remote heartbeat rate-limit threshold is invalid.");
    expect(invalid.calls).toHaveLength(0);
  });

  it("releases a remote-control lease only when its session token owns it", async () => {
    const { client, calls } = createRedisStub(() => "released");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.releaseRemoteControl(streamId, remoteSessionHash),
    ).resolves.toBe("released");

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.releaseRemoteControl);
    expect(calls[0][2]).toBe(2);
    expect(calls[0]).toContain(remoteSessionHash);
    expect(String(calls[0][1])).toContain('redis.call("GET", KEYS[2])');
    expect(String(calls[0][1])).toContain('redis.call("DEL", KEYS[2])');
  });

  it("does not release another remote session and maps expired streams", async () => {
    for (const result of ["lease-lost", "expired", "revoked"] as const) {
      const { client } = createRedisStub(() => result);
      const repository = new UpstashTournamentTvRepository(client);

      await expect(
        repository.releaseRemoteControl(streamId, remoteSessionHash),
      ).resolves.toBe(result);
    }
  });

  it("enqueues a validated remote command atomically with bounded storage", async () => {
    const { client, calls } = createRedisStub(() => "queued");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        remoteCommand,
      ),
    ).resolves.toBe("queued");

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.enqueueRemoteCommand);
    expect(calls[0][2]).toBe(5);
    expect(calls[0][3]).toBe(`twosevencall:tv:v1:stream:${streamId}`);
    expect(calls[0][4]).toBe(
      `twosevencall:tv:v1:stream:${streamId}:remote-control-lease`,
    );
    expect(calls[0][5]).toBe(
      `twosevencall:tv:v1:stream:${streamId}:remote:pending`,
    );
    expect(calls[0]).toContain(remoteSessionHash);
    expect(calls[0]).toContain(remoteCommandId);
    expect(calls[0]).toContain(32);
    expect(calls[0]).toContain(JSON.stringify(remoteCommand));
    expect(String(calls[0][1])).toContain('redis.call("LLEN", KEYS[3])');
    expect(String(calls[0][1])).toContain('redis.call("RPUSH", KEYS[3]');
    expect(String(calls[0][1])).toContain('redis.call("EXISTS", KEYS[5])');
  });

  it("maps duplicate and full remote command queues without losing their status", async () => {
    for (const result of [
      "duplicate",
      "queue-full",
      "unauthorized",
      "expired",
      "revoked",
    ] as const) {
      const { client } = createRedisStub(() => result);
      const repository = new UpstashTournamentTvRepository(client);

      await expect(
        repository.enqueueRemoteCommand(
          streamId,
          remoteSessionHash,
          remoteCommand,
        ),
      ).resolves.toBe(result);
    }
  });

  it("returns pending commands and remote presence only to the active publisher lease", async () => {
    const { client, calls } = createRedisStub(() =>
      JSON.stringify({
        commands: [remoteCommand],
        remoteConnected: true,
      }),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash),
    ).resolves.toEqual({
      status: "active",
      commands: [remoteCommand],
      remoteConnected: true,
    });

    expect(calls[0][1]).toBe(
      TOURNAMENT_TV_REDIS_SCRIPTS.getPendingRemoteCommands,
    );
    expect(calls[0][2]).toBe(4);
    expect(calls[0]).toContain(ownerHash);
    expect(calls[0]).toContain(leaseHash);
    expect(calls[0]).toContain(
      `twosevencall:tv:v1:stream:${streamId}:remote-control-lease`,
    );
  });

  it("applies the remote queue read budget after validating the publisher lease in one Lua call", async () => {
    const { client, calls } = createRedisStub(() =>
      JSON.stringify({ commands: [], remoteConnected: false }),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash, {
        bucketHash: rateBucketHash,
        limit: 120,
      }),
    ).resolves.toMatchObject({ status: "active", commands: [] });

    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe(
      TOURNAMENT_TV_REDIS_SCRIPTS.getPendingRemoteCommands,
    );
    expect(calls[0][2]).toBe(5);
    expect(calls[0][7]).toBe(`twosevencall:tv:v1:rate:${rateBucketHash}`);
    expect(calls[0]).toContain(120);
    expect(calls[0]).toContain(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    const script = String(calls[0][1]);
    expect(
      script.indexOf('if redis.call("GET", KEYS[2]) ~= ARGV[2]'),
    ).toBeLessThan(script.indexOf('redis.call("INCR", KEYS[5])'));
  });

  it("normalizes an empty remote command queue returned as an object by Lua CJSON", async () => {
    const { client } = createRedisStub(() =>
      JSON.stringify({ commands: {}, remoteConnected: false }),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash),
    ).resolves.toEqual({
      status: "active",
      commands: [],
      remoteConnected: false,
    });
  });

  it("reads a remote command status only with the active remote controller lease", async () => {
    const expected = tournamentTvRemoteCommandStatusSchema.parse({
      commandId: remoteCommandId,
      status: "applied",
      createdAt: now,
      completedAt: now + 1_000,
      message: null,
    });
    const { client, calls } = createRedisStub(() => JSON.stringify(expected));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
      ),
    ).resolves.toEqual({ status: "active", commandStatus: expected });

    expect(calls[0][1]).toBe(
      TOURNAMENT_TV_REDIS_SCRIPTS.getRemoteCommandStatus,
    );
    expect(calls[0][2]).toBe(3);
    expect(calls[0]).toContain(remoteSessionHash);
  });

  it("applies the remote command status read budget after validating the remote lease in one Lua call", async () => {
    const expected = tournamentTvRemoteCommandStatusSchema.parse({
      commandId: remoteCommandId,
      status: "pending",
      createdAt: now,
      completedAt: null,
      message: null,
    });
    const { client, calls } = createRedisStub(() => JSON.stringify(expected));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
        { bucketHash: rateBucketHash, limit: 120 },
      ),
    ).resolves.toEqual({ status: "active", commandStatus: expected });

    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe(
      TOURNAMENT_TV_REDIS_SCRIPTS.getRemoteCommandStatus,
    );
    expect(calls[0][2]).toBe(4);
    expect(calls[0][6]).toBe(`twosevencall:tv:v1:rate:${rateBucketHash}`);
    expect(calls[0]).toContain(120);
    expect(calls[0]).toContain(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    const script = String(calls[0][1]);
    expect(
      script.indexOf('if redis.call("GET", KEYS[2]) ~= ARGV[1]'),
    ).toBeLessThan(script.indexOf('redis.call("INCR", KEYS[4])'));
    expect(script.indexOf('redis.call("INCR", KEYS[4])')).toBeLessThan(
      script.indexOf('local status = redis.call("GET", KEYS[3])'),
    );
  });

  it("maps rate-limited read results and rejects invalid budgets before Redis access", async () => {
    const { client, calls } = createRedisStub(() => "rate-limited");
    const repository = new UpstashTournamentTvRepository(client);
    const rateLimit = { bucketHash: rateBucketHash, limit: 120 };

    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        leaseHash,
        rateLimit,
      ),
    ).resolves.toEqual({ status: "rate-limited" });
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
        rateLimit,
      ),
    ).resolves.toEqual({ status: "rate-limited" });

    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash, {
        bucketHash: rateBucketHash,
        limit: 121,
      }),
    ).rejects.toThrow(TournamentTvRepositoryError);
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
        { bucketHash: rateBucketHash, limit: 121 },
      ),
    ).rejects.toThrow(TournamentTvRepositoryError);
    expect(calls).toHaveLength(2);
  });

  it("restores nullable fields omitted from an acknowledged status by Lua CJSON", async () => {
    const expected = tournamentTvRemoteCommandStatusSchema.parse({
      commandId: remoteCommandId,
      status: "applied",
      createdAt: now,
      completedAt: now + 1_000,
      message: null,
    });
    const legacyStatus = {
      commandId: remoteCommandId,
      status: "applied",
      createdAt: now,
      completedAt: now + 1_000,
    };
    const { client } = createRedisStub(() => JSON.stringify(legacyStatus));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
      ),
    ).resolves.toEqual({ status: "active", commandStatus: expected });
  });

  it("restores a missing completion timestamp only for a pending remote command", async () => {
    const expected = tournamentTvRemoteCommandStatusSchema.parse({
      commandId: remoteCommandId,
      status: "pending",
      createdAt: now,
      completedAt: null,
      message: null,
    });
    const legacyStatus = {
      commandId: remoteCommandId,
      status: "pending",
      createdAt: now,
    };
    const { client } = createRedisStub(() => JSON.stringify(legacyStatus));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
      ),
    ).resolves.toEqual({ status: "active", commandStatus: expected });
  });

  it("acknowledges and removes a command only once while preserving its result", async () => {
    const { client, calls } = createRedisStub(() => "acknowledged");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        remoteCommandId,
        "applied",
        null,
        now + 1_000,
        { bucketHash: rateBucketHash, limit: 60 },
      ),
    ).resolves.toBe("acknowledged");

    expect(calls[0][1]).toBe(
      TOURNAMENT_TV_REDIS_SCRIPTS.acknowledgeRemoteCommand,
    );
    expect(calls[0][2]).toBe(6);
    expect(calls[0][8]).toBe(`twosevencall:tv:v1:rate:${rateBucketHash}`);
    expect(calls[0][16]).toBe(60);
    expect(calls[0][17]).toBe(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
    expect(calls[0]).toContain(ownerHash);
    expect(calls[0]).toContain(leaseHash);
    expect(calls[0]).toContain(remoteCommandId);
    const script = String(calls[0][1]);
    expect(script).toContain('redis.call("LREM", KEYS[3], 1, ARGV[3])');
    expect(script).toContain('return "already-completed"');
    const rateIncrementIndex = script.indexOf('redis.call("INCR", KEYS[6])');
    expect(script.indexOf("stream.ownerTokenHash ~= ARGV[1]")).toBeLessThan(
      rateIncrementIndex,
    );
    expect(script.indexOf('stream.status ~= "active"')).toBeLessThan(
      rateIncrementIndex,
    );
    expect(
      script.indexOf('redis.call("GET", KEYS[2]) ~= ARGV[2]'),
    ).toBeLessThan(rateIncrementIndex);
    expect(rateIncrementIndex).toBeLessThan(
      script.indexOf('local statusRaw = redis.call("GET", KEYS[4])'),
    );
    expect(script).toContain('redis.call("EXPIRE", KEYS[6], ARGV[9])');
  });

  it("maps an exhausted acknowledgement bucket and rejects invalid thresholds", async () => {
    const { client, calls } = createRedisStub(() => "rate-limited");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        remoteCommandId,
        "applied",
        null,
        now + 1_000,
        { bucketHash: rateBucketHash, limit: 60 },
      ),
    ).resolves.toBe("rate-limited");

    const invalid = createRedisStub(() => "acknowledged");
    const invalidRepository = new UpstashTournamentTvRepository(invalid.client);
    await expect(
      invalidRepository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        remoteCommandId,
        "applied",
        null,
        now + 1_000,
        { bucketHash: rateBucketHash, limit: 121 },
      ),
    ).rejects.toThrow(
      "Remote command acknowledgement rate-limit threshold is invalid.",
    );
    expect(invalid.calls).toHaveLength(0);
    expect(calls).toHaveLength(1);
  });

  it("checks viewer capability before returning an active snapshot", async () => {
    const stored = createStoredStream();
    const { client, calls } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    const result = await repository.getViewerSnapshot(streamId, viewerHash);

    expect(result).toEqual({
      status: "active",
      snapshot: stored.snapshot,
      lastHeartbeatAt: stored.lastHeartbeatAt,
    });
    expect(calls[0]).toEqual(["GET", `twosevencall:tv:v1:stream:${streamId}`]);
  });

  it("counts authenticated viewer reads and returns a rate-limit status atomically", async () => {
    const stored = createStoredStream();
    const bucketHash = rateBucketHash;
    const { client, calls } = createRedisStub(() => [
      "active",
      JSON.stringify(stored),
    ]);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, {
        bucketHash,
        limit: 100,
      }),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: stored.snapshot,
    });

    expect(calls[0]).toEqual([
      "EVAL",
      TOURNAMENT_TV_REDIS_SCRIPTS.getViewerSnapshotWithRateLimit,
      2,
      `twosevencall:tv:v1:stream:${streamId}`,
      `twosevencall:tv:v1:rate:${bucketHash}`,
      viewerHash,
      100,
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    ]);
    const script = String(calls[0][1]);
    expect(script.indexOf('redis.call("GET", KEYS[1])')).toBeLessThan(
      script.indexOf('redis.call("INCR", KEYS[2])'),
    );
    expect(script.indexOf("stream.viewerTokenHash ~= ARGV[1]")).toBeLessThan(
      script.indexOf('redis.call("INCR", KEYS[2])'),
    );
  });

  it("maps an exhausted viewer read bucket to a rate-limited result", async () => {
    const { client, calls } = createRedisStub(() => ["rate-limited", ""]);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, {
        bucketHash: rateBucketHash,
        limit: 100,
      }),
    ).resolves.toEqual({ status: "rate-limited" });
    expect(calls[0][0]).toBe("EVAL");
  });

  it("rejects malformed viewer rate-limit configuration before a Redis request", async () => {
    const { client, calls } = createRedisStub(() => ["active", ""]);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, {
        bucketHash: "not-a-hash",
        limit: 100,
      }),
    ).rejects.toThrow("Rate-limit bucket hash is invalid.");
    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, {
        bucketHash: rateBucketHash,
        limit: 101,
      }),
    ).rejects.toThrow("Viewer rate-limit threshold is invalid.");
    expect(calls).toHaveLength(0);
  });

  it("normalizes an empty participants object after a Lua CJSON stored-stream round-trip", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: { participants: unknown };
    };
    stored.snapshot.participants = {};

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: { participants: [] },
    });
  });

  it("restores a missing nullable serverDeadlineAt field for paused streams after a Lua round-trip", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: Record<string, unknown>;
    };
    const pausedSnapshot = createTournamentTvServerSnapshot(
      {
        ...snapshot,
        timer: { ...snapshot.timer, isPaused: true },
      },
      2,
      now,
    );
    stored.snapshot = JSON.parse(JSON.stringify(pausedSnapshot)) as Record<
      string,
      unknown
    >;
    delete stored.snapshot.serverDeadlineAt;

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: { serverDeadlineAt: null },
    });
  });

  it("does not restore a missing deadline when the timer is running", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: Record<string, unknown>;
    };
    delete stored.snapshot.serverDeadlineAt;

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).rejects.toThrow("snapshot.serverDeadlineAt:invalid_type");
  });

  it("does not coerce a present but invalid serverDeadlineAt value", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: Record<string, unknown>;
    };
    stored.snapshot.serverDeadlineAt = "unknown";

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).rejects.toThrow("snapshot.serverDeadlineAt:invalid_type");
  });

  it("restores a missing nullable finishPlace field after a stored-stream Lua round-trip", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: {
        participants: unknown;
        stats: Record<string, unknown>;
      };
    };
    stored.snapshot.participants = [
      {
        id: "player-1",
        displayName: "Player 1",
        status: "active",
        stack: 1200,
      },
    ];
    stored.snapshot.stats = {
      activePlayers: 1,
      registeredPlayers: 1,
      averageStack: 1200,
      averageStackInBigBlinds: 24,
    };

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: {
        participants: [{ id: "player-1", finishPlace: null }],
      },
    });
  });

  it("restores a missing nullable serverDeadlineAt in a paused Lua publish response", async () => {
    const pausedSnapshot = tournamentTvSnapshotPayloadSchema.parse({
      ...snapshot,
      capturedAt: now + 1_000,
      timer: { ...snapshot.timer, isPaused: true },
    });
    const expectedSnapshot = createTournamentTvServerSnapshot(
      pausedSnapshot,
      3,
      now + 5_000,
    );
    const luaEncodedSnapshot = JSON.parse(
      JSON.stringify(expectedSnapshot),
    ) as Record<string, unknown>;
    delete luaEncodedSnapshot.serverDeadlineAt;

    const { client } = createRedisStub(() =>
      JSON.stringify(luaEncodedSnapshot),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        pausedSnapshot,
        now + 5_000,
      ),
    ).resolves.toEqual({
      status: "published",
      snapshot: expectedSnapshot,
    });
  });

  it("normalizes an empty participants object in the Lua CJSON publish response", async () => {
    const newerSnapshot = {
      ...snapshot,
      capturedAt: now + 1_000,
    };
    const expectedSnapshot = createTournamentTvServerSnapshot(
      newerSnapshot,
      3,
      now + 5_000,
    );
    const luaEncodedSnapshot = {
      ...expectedSnapshot,
      participants: {},
    };
    const { client } = createRedisStub(() =>
      JSON.stringify(luaEncodedSnapshot),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        newerSnapshot,
        now + 5_000,
      ),
    ).resolves.toEqual({
      status: "published",
      snapshot: expectedSnapshot,
    });
  });

  it("restores missing nullable finishPlace fields in the Lua CJSON publish response", async () => {
    const newerSnapshot = tournamentTvSnapshotPayloadSchema.parse({
      ...snapshot,
      capturedAt: now + 1_000,
      participants: [
        {
          id: "player-1",
          displayName: "Player 1",
          status: "active",
          stack: 1200,
          finishPlace: null,
        },
      ],
      stats: {
        activePlayers: 1,
        registeredPlayers: 1,
        averageStack: 1200,
        averageStackInBigBlinds: 24,
      },
    });
    const expectedSnapshot = createTournamentTvServerSnapshot(
      newerSnapshot,
      3,
      now + 5_000,
    );
    const luaEncodedSnapshot = JSON.parse(JSON.stringify(expectedSnapshot)) as {
      participants: Array<Record<string, unknown>>;
    };
    delete luaEncodedSnapshot.participants[0].finishPlace;
    const { client } = createRedisStub(() =>
      JSON.stringify(luaEncodedSnapshot),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        newerSnapshot,
        now + 5_000,
      ),
    ).resolves.toEqual({
      status: "published",
      snapshot: expectedSnapshot,
    });
  });

  it("does not coerce a present but invalid finishPlace value", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: {
        participants: Array<Record<string, unknown>>;
        stats: Record<string, unknown>;
      };
    };
    stored.snapshot.participants = [
      {
        id: "player-1",
        displayName: "Player 1",
        status: "active",
        stack: 1200,
        finishPlace: "unknown",
      },
    ];
    stored.snapshot.stats = {
      activePlayers: 1,
      registeredPlayers: 1,
      averageStack: 1200,
      averageStackInBigBlinds: 24,
    };

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).rejects.toThrow("snapshot.participants.0.finishPlace:invalid_type");
  });

  it("restores missing nullable fields on break levels after a stored-stream Lua round-trip", async () => {
    const breakLevel = {
      label: "Перерыв",
      levelNumber: null,
      isBreak: true,
      smallBlind: null,
      bigBlind: null,
      ante: null,
      durationMinutes: 5,
    };
    const breakPayload = tournamentTvSnapshotPayloadSchema.parse({
      ...snapshot,
      currentLevel: breakLevel,
      nextLevel: breakLevel,
    });
    const serverSnapshot = createTournamentTvServerSnapshot(
      breakPayload,
      2,
      now,
    );
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: Record<string, unknown>;
    };
    const luaSnapshot = JSON.parse(JSON.stringify(serverSnapshot)) as Record<
      string,
      unknown
    >;

    for (const field of ["currentLevel", "nextLevel"] as const) {
      const level = luaSnapshot[field] as Record<string, unknown>;
      for (const nullableField of [
        "levelNumber",
        "smallBlind",
        "bigBlind",
        "ante",
      ]) {
        delete level[nullableField];
      }
    }
    stored.snapshot = luaSnapshot;

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: {
        currentLevel: breakLevel,
        nextLevel: breakLevel,
      },
    });
  });

  it("restores missing nullable participant and average-stack fields after a stored-stream Lua round-trip", async () => {
    const payload = tournamentTvSnapshotPayloadSchema.parse({
      ...snapshot,
      participants: [
        {
          id: "player-1",
          displayName: "Player 1",
          status: "active",
          stack: null,
          finishPlace: null,
        },
      ],
      stats: {
        activePlayers: 1,
        registeredPlayers: 1,
        averageStack: null,
        averageStackInBigBlinds: null,
      },
    });
    const serverSnapshot = createTournamentTvServerSnapshot(payload, 2, now);
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: Record<string, unknown>;
    };
    const luaSnapshot = JSON.parse(JSON.stringify(serverSnapshot)) as {
      participants: Array<Record<string, unknown>>;
      stats: Record<string, unknown>;
    };
    delete luaSnapshot.participants[0].stack;
    delete luaSnapshot.participants[0].finishPlace;
    delete luaSnapshot.stats.averageStack;
    delete luaSnapshot.stats.averageStackInBigBlinds;
    stored.snapshot = luaSnapshot;

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: {
        participants: [{ id: "player-1", stack: null, finishPlace: null }],
        stats: { averageStack: null, averageStackInBigBlinds: null },
      },
    });
  });

  it("restores missing nullable break-level fields in a Lua publish response", async () => {
    const newerSnapshot = tournamentTvSnapshotPayloadSchema.parse({
      ...snapshot,
      capturedAt: now + 1_000,
      nextLevel: {
        label: "Перерыв",
        levelNumber: null,
        isBreak: true,
        smallBlind: null,
        bigBlind: null,
        ante: null,
        durationMinutes: 5,
      },
    });
    const expectedSnapshot = createTournamentTvServerSnapshot(
      newerSnapshot,
      3,
      now + 5_000,
    );
    const luaEncodedSnapshot = JSON.parse(
      JSON.stringify(expectedSnapshot),
    ) as Record<string, unknown>;
    const nextLevel = luaEncodedSnapshot.nextLevel as Record<string, unknown>;
    for (const field of ["levelNumber", "smallBlind", "bigBlind", "ante"]) {
      delete nextLevel[field];
    }

    const { client } = createRedisStub(() =>
      JSON.stringify(luaEncodedSnapshot),
    );
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        newerSnapshot,
        now + 5_000,
      ),
    ).resolves.toEqual({
      status: "published",
      snapshot: expectedSnapshot,
    });
  });

  it("does not normalize non-empty participant objects and reports only the failing field path", async () => {
    const stored = JSON.parse(JSON.stringify(createStoredStream())) as {
      snapshot: { participants: unknown };
    };
    stored.snapshot.participants = { invalid: true };

    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).rejects.toThrow("snapshot.participants:invalid_type");
  });

  it("does not disclose stream status to a caller with the wrong viewer capability", async () => {
    const stored = createStoredStream("revoked");
    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, ownerHash),
    ).resolves.toEqual({ status: "unauthorized" });
  });

  it("returns revoked only to a caller with the matching viewer capability", async () => {
    const stored = createStoredStream("revoked");
    const { client } = createRedisStub(() => JSON.stringify(stored));
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toEqual({ status: "revoked" });
  });

  it("maps missing records to expired without using a local fallback", async () => {
    const { client } = createRedisStub(() => null);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toEqual({ status: "expired" });
  });

  it("revokes the stream and clears publisher and remote command state", async () => {
    const { client, calls } = createRedisStub(() => "revoked");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.revokeStream(streamId, ownerHash, now + 1_000),
    ).resolves.toBe("revoked");

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.revokeStream);
    expect(calls[0][2]).toBe(4);
    expect(calls[0]).toContain(ownerHash);
    expect(String(calls[0][1])).toContain("stream.snapshot = cjson.null");
    expect(String(calls[0][1])).toContain(
      'redis.call("DEL", KEYS[2], KEYS[3], KEYS[4])',
    );
    expect(String(calls[0][1])).toContain(
      'redis.call("LRANGE", KEYS[4], 0, -1)',
    );
    expect(String(calls[0][1])).toContain(
      'redis.call("DEL", ARGV[4] .. commandId',
    );
  });

  it("uses an atomic Redis counter with a fixed expiration for rate limits", async () => {
    const { client, calls } = createRedisStub(() => 0);
    const repository = new UpstashTournamentTvRepository(client);

    await expect(repository.consumeRateLimit(rateBucketHash, 5)).resolves.toBe(
      false,
    );

    expect(calls[0][1]).toBe(TOURNAMENT_TV_REDIS_SCRIPTS.consumeRateLimit);
    expect(calls[0][2]).toBe(1);
    expect(calls[0][3]).toBe(`twosevencall:tv:v1:rate:${rateBucketHash}`);
    expect(calls[0]).toContain(5);
    expect(calls[0]).toContain(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
  });

  it("rejects malformed IDs, capability hashes and corrupted Redis records", async () => {
    const { client } = createRedisStub(() => "{not-json");
    const repository = new UpstashTournamentTvRepository(client);

    await expect(
      repository.getViewerSnapshot("bad id", viewerHash),
    ).rejects.toThrow(TournamentTvRepositoryError);
    await expect(
      repository.getViewerSnapshot(streamId, "not-a-hash"),
    ).rejects.toThrow(TournamentTvRepositoryError);
    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).rejects.toThrow(TournamentTvRepositoryError);
  });
});
