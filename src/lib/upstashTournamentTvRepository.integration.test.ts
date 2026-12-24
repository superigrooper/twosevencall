import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@redis/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tournamentTvRemoteCommandEnvelopeSchema } from "@/lib/tournamentTvRemote";
import {
  TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS,
  TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
  TOURNAMENT_TV_STREAM_TTL_SECONDS,
  type TournamentTvRepository,
} from "@/lib/tournamentTvRepository";
import { tournamentTvSnapshotPayloadSchema } from "@/lib/tournamentTvSnapshot";
import type { UpstashRedisCommandPart } from "@/lib/upstashRedisRestClient";
import { UpstashTournamentTvRepository } from "@/lib/upstashTournamentTvRepository";

const redisUrl = process.env.TOURNAMENT_TV_REDIS_INTEGRATION_URL;
const integrationDescribe = describe.skipIf(!redisUrl);

function createSnapshot(capturedAt: number) {
  return tournamentTvSnapshotPayloadSchema.parse({
    schemaVersion: 1,
    capturedAt,
    tournament: {
      name: "Redis integration test",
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
}

function createTokenHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

integrationDescribe("Tournament TV Redis integration", () => {
  const runId = randomUUID().replaceAll("-", "");
  const keyPrefix = `twosevencall:tv:integration:${runId}`;
  const redis = createClient({
    url: redisUrl || "redis://127.0.0.1:6379",
    socket: { connectTimeout: 5_000 },
  });
  const cleanupKeys: string[] = [];
  let repository: TournamentTvRepository;

  redis.on("error", (error) => {
    process.stderr.write(`Redis integration connection error: ${error.name}\n`);
  });

  beforeAll(async () => {
    await redis.connect();
    repository = new UpstashTournamentTvRepository(
      {
        async command<Result>(parts: readonly UpstashRedisCommandPart[]) {
          return (await redis.sendCommand(parts.map(String))) as Result;
        },
      },
      keyPrefix,
    );
  });

  afterAll(async () => {
    if (redis.isOpen) {
      if (cleanupKeys.length > 0) {
        await redis.sendCommand(["DEL", ...cleanupKeys]);
      }
      await redis.quit();
    }
  });

  it("limits authenticated snapshot publication atomically without charging invalid owner or lease attempts", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:snapshot-publish-owner`);
    const viewerHash = createTokenHash(`${runId}:snapshot-publish-viewer`);
    const leaseHash = createTokenHash(`${runId}:snapshot-publish-lease`);
    const wrongOwnerHash = createTokenHash(
      `${runId}:snapshot-publish-wrong-owner`,
    );
    const wrongLeaseHash = createTokenHash(
      `${runId}:snapshot-publish-wrong-lease`,
    );
    const bucketHash = createTokenHash(`${runId}:snapshot-publish-budget`);
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const leaseKey = `${streamKey}:publisher-lease`;
    const rateLimitKey = `${keyPrefix}:rate:${bucketHash}`;
    cleanupKeys.push(streamKey, leaseKey, rateLimitKey);

    const now = Date.now();
    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: leaseHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);

    const rateLimit = { bucketHash, limit: 2 };
    const firstSnapshot = createSnapshot(now + 1_000);
    const secondSnapshot = createSnapshot(now + 2_000);
    const thirdSnapshot = createSnapshot(now + 3_000);

    await expect(
      repository.publishSnapshot(
        streamId,
        wrongOwnerHash,
        leaseHash,
        firstSnapshot,
        now + 1_500,
        rateLimit,
      ),
    ).resolves.toEqual({ status: "unauthorized" });

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        wrongLeaseHash,
        firstSnapshot,
        now + 1_500,
        rateLimit,
      ),
    ).resolves.toEqual({ status: "lease-lost" });

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        firstSnapshot,
        now + 2_000,
        rateLimit,
      ),
    ).resolves.toMatchObject({ status: "published" });

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        secondSnapshot,
        now + 3_000,
        rateLimit,
      ),
    ).resolves.toMatchObject({ status: "published" });

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        thirdSnapshot,
        now + 4_000,
        rateLimit,
      ),
    ).resolves.toEqual({ status: "rate-limited" });

    const rateTtl = Number(await redis.sendCommand(["TTL", rateLimitKey]));
    expect(rateTtl).toBeGreaterThan(0);
    expect(rateTtl).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      snapshot: { revision: 3, capturedAt: now + 2_000 },
    });
  });

  it("limits authenticated publisher heartbeats without charging invalid owner or lease attempts", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:publisher-heartbeat-owner`);
    const viewerHash = createTokenHash(`${runId}:publisher-heartbeat-viewer`);
    const leaseHash = createTokenHash(`${runId}:publisher-heartbeat-lease`);
    const wrongOwnerHash = createTokenHash(
      `${runId}:publisher-heartbeat-wrong-owner`,
    );
    const wrongLeaseHash = createTokenHash(
      `${runId}:publisher-heartbeat-wrong-lease`,
    );
    const bucketHash = createTokenHash(`${runId}:publisher-heartbeat-budget`);
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const leaseKey = `${streamKey}:publisher-lease`;
    const pendingQueueKey = `${streamKey}:remote:pending`;
    const rateLimitKey = `${keyPrefix}:rate:${bucketHash}`;
    cleanupKeys.push(streamKey, leaseKey, pendingQueueKey, rateLimitKey);

    const now = Date.now();
    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: leaseHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);

    const rateLimit = { bucketHash, limit: 2 };
    await expect(
      repository.heartbeat(
        streamId,
        wrongOwnerHash,
        leaseHash,
        now + 1_000,
        rateLimit,
      ),
    ).resolves.toBe("unauthorized");
    await expect(
      repository.heartbeat(
        streamId,
        ownerHash,
        wrongLeaseHash,
        now + 2_000,
        rateLimit,
      ),
    ).resolves.toBe("lease-lost");

    await expect(
      repository.heartbeat(
        streamId,
        ownerHash,
        leaseHash,
        now + 3_000,
        rateLimit,
      ),
    ).resolves.toBe("refreshed");
    await expect(
      repository.heartbeat(
        streamId,
        ownerHash,
        leaseHash,
        now + 4_000,
        rateLimit,
      ),
    ).resolves.toBe("refreshed");
    await expect(
      repository.heartbeat(
        streamId,
        ownerHash,
        leaseHash,
        now + 5_000,
        rateLimit,
      ),
    ).resolves.toBe("rate-limited");

    const rateTtl = Number(await redis.sendCommand(["TTL", rateLimitKey]));
    expect(rateTtl).toBeGreaterThan(0);
    expect(rateTtl).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toMatchObject({
      status: "active",
      lastHeartbeatAt: now + 4_000,
    });
  });

  it("limits authenticated remote heartbeats without charging invalid sessions or extending a limited lease", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:remote-heartbeat-owner`);
    const viewerHash = createTokenHash(`${runId}:remote-heartbeat-viewer`);
    const publisherLeaseHash = createTokenHash(
      `${runId}:remote-heartbeat-publisher-lease`,
    );
    const remoteTokenHash = createTokenHash(`${runId}:remote-heartbeat-token`);
    const remoteSessionHash = createTokenHash(
      `${runId}:remote-heartbeat-session`,
    );
    const wrongSessionHash = createTokenHash(
      `${runId}:remote-heartbeat-wrong-session`,
    );
    const bucketHash = createTokenHash(`${runId}:remote-heartbeat-budget`);
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const publisherLeaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const rateLimitKey = `${keyPrefix}:rate:${bucketHash}`;
    cleanupKeys.push(
      streamKey,
      publisherLeaseKey,
      remoteLeaseKey,
      rateLimitKey,
    );

    const now = Date.now();
    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: publisherLeaseHash,
        remoteTokenHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(
        streamId,
        remoteTokenHash,
        remoteSessionHash,
      ),
    ).resolves.toBe("acquired");

    const rateLimit = { bucketHash, limit: 2 };
    await expect(
      repository.heartbeatRemoteControl(
        streamId,
        wrongSessionHash,
        rateLimit,
      ),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.heartbeatRemoteControl(
        streamId,
        remoteSessionHash,
        rateLimit,
      ),
    ).resolves.toBe("refreshed");
    await expect(
      repository.heartbeatRemoteControl(
        streamId,
        remoteSessionHash,
        rateLimit,
      ),
    ).resolves.toBe("refreshed");

    await redis.sendCommand(["EXPIRE", remoteLeaseKey, "5"]);
    await expect(
      repository.heartbeatRemoteControl(
        streamId,
        remoteSessionHash,
        rateLimit,
      ),
    ).resolves.toBe("rate-limited");

    const rateTtl = Number(await redis.sendCommand(["TTL", rateLimitKey]));
    expect(rateTtl).toBeGreaterThan(0);
    expect(rateTtl).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );
    const leaseTtl = Number(await redis.sendCommand(["TTL", remoteLeaseKey]));
    expect(leaseTtl).toBeGreaterThan(0);
    expect(leaseTtl).toBeLessThanOrEqual(5);
  });

  it("limits authenticated remote-command acknowledgements without charging invalid owner or lease attempts", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:ack-owner`);
    const viewerHash = createTokenHash(`${runId}:ack-viewer`);
    const leaseHash = createTokenHash(`${runId}:ack-publisher-lease`);
    const wrongOwnerHash = createTokenHash(`${runId}:ack-wrong-owner`);
    const wrongLeaseHash = createTokenHash(`${runId}:ack-wrong-lease`);
    const remoteHash = createTokenHash(`${runId}:ack-remote-capability`);
    const remoteSessionHash = createTokenHash(`${runId}:ack-remote-session`);
    const bucketHash = createTokenHash(`${runId}:ack-rate-budget`);
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const leaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const pendingQueueKey = `${streamKey}:remote:pending`;
    const commandIds = [0, 1, 2].map(() => randomUUID().replaceAll("-", ""));
    const commandKeys = commandIds.flatMap((commandId) => {
      const commandKey = `${streamKey}:remote:command:${commandId}`;
      return [commandKey, `${commandKey}:status`];
    });
    const rateLimitKey = `${keyPrefix}:rate:${bucketHash}`;
    cleanupKeys.push(
      streamKey,
      leaseKey,
      remoteLeaseKey,
      pendingQueueKey,
      rateLimitKey,
      ...commandKeys,
    );

    const now = Date.now();
    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: leaseHash,
        remoteTokenHash: remoteHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(streamId, remoteHash, remoteSessionHash),
    ).resolves.toBe("acquired");

    for (const [index, commandId] of commandIds.entries()) {
      const command = tournamentTvRemoteCommandEnvelopeSchema.parse({
        commandId,
        createdAt: now + index,
        command: { type: "timer.pause" },
      });
      await expect(
        repository.enqueueRemoteCommand(streamId, remoteSessionHash, command),
      ).resolves.toBe("queued");
    }

    const rateLimit = { bucketHash, limit: 2 };
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        wrongOwnerHash,
        leaseHash,
        commandIds[0],
        "applied",
        null,
        now + 1_000,
        rateLimit,
      ),
    ).resolves.toBe("unauthorized");
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        wrongLeaseHash,
        commandIds[0],
        "applied",
        null,
        now + 2_000,
        rateLimit,
      ),
    ).resolves.toBe("lease-lost");

    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        commandIds[0],
        "applied",
        null,
        now + 3_000,
        rateLimit,
      ),
    ).resolves.toBe("acknowledged");
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        commandIds[1],
        "rejected",
        "Rejected for integration test",
        now + 4_000,
        rateLimit,
      ),
    ).resolves.toBe("acknowledged");
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        commandIds[2],
        "applied",
        null,
        now + 5_000,
        rateLimit,
      ),
    ).resolves.toBe("rate-limited");

    const rateTtl = Number(await redis.sendCommand(["TTL", rateLimitKey]));
    expect(rateTtl).toBeGreaterThan(0);
    expect(rateTtl).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );
    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash),
    ).resolves.toMatchObject({
      status: "active",
      commands: [{ commandId: commandIds[2] }],
    });
  });

  it("executes stream lifecycle operations against real Redis", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:owner`);
    const viewerHash = createTokenHash(`${runId}:viewer`);
    const leaseHash = createTokenHash(`${runId}:lease`);
    const remoteHash = createTokenHash(`${runId}:remote`);
    let remoteSessionHash = createTokenHash(`${runId}:remote-session`);
    const remoteCommandId = randomUUID().replaceAll("-", "");
    const now = Date.now();
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const leaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const remoteQueueKey = `${streamKey}:remote:pending`;
    const remoteCommandKey = `${streamKey}:remote:command:${remoteCommandId}`;
    const remoteCommandStatusKey = `${remoteCommandKey}:status`;

    cleanupKeys.push(
      streamKey,
      leaseKey,
      remoteLeaseKey,
      remoteQueueKey,
      remoteCommandKey,
      remoteCommandStatusKey,
    );

    const initialSnapshot = createSnapshot(now);
    const input = {
      streamId,
      ownerTokenHash: ownerHash,
      viewerTokenHash: viewerHash,
      publisherLeaseTokenHash: leaseHash,
      remoteTokenHash: remoteHash,
      snapshot: initialSnapshot,
      now,
    };

    await expect(repository.createStream(input)).resolves.toBe(true);
    await expect(repository.createStream(input)).resolves.toBe(false);

    await expect(
      repository.claimPublisherLease(
        streamId,
        ownerHash,
        createTokenHash("new-lease"),
      ),
    ).resolves.toBe("busy");

    const publishedAt = now + 2_000;
    const updatedSnapshot = createSnapshot(now + 1_000);

    const wrongOwnerHash = createTokenHash(`${runId}:wrong-owner`);
    await expect(
      repository.publishSnapshot(
        streamId,
        wrongOwnerHash,
        leaseHash,
        updatedSnapshot,
        publishedAt,
      ),
    ).resolves.toEqual({ status: "unauthorized" });
    await expect(
      repository.heartbeat(streamId, wrongOwnerHash, leaseHash, publishedAt),
    ).resolves.toBe("unauthorized");

    const publishResult = await repository.publishSnapshot(
      streamId,
      ownerHash,
      leaseHash,
      updatedSnapshot,
      publishedAt,
    );

    expect(publishResult.status).toBe("published");
    if (publishResult.status !== "published") {
      throw new Error(
        "Expected Redis to publish the updated tournament snapshot.",
      );
    }

    expect(publishResult.snapshot).toMatchObject({
      revision: 2,
      capturedAt: now + 1_000,
      publishedAt,
      serverDeadlineAt: publishedAt + 75_000,
      participants: [],
    });

    await expect(
      repository.publishSnapshot(
        streamId,
        ownerHash,
        leaseHash,
        updatedSnapshot,
        publishedAt + 1_000,
      ),
    ).resolves.toEqual({ status: "stale" });

    const heartbeatAt = publishedAt + 2_000;
    await expect(
      repository.heartbeat(streamId, ownerHash, leaseHash, heartbeatAt),
    ).resolves.toBe("refreshed");

    await expect(
      repository.getViewerSnapshot(streamId, createTokenHash("wrong-viewer")),
    ).resolves.toEqual({ status: "unauthorized" });

    const viewerResult = await repository.getViewerSnapshot(
      streamId,
      viewerHash,
    );
    expect(viewerResult).toMatchObject({
      status: "active",
      lastHeartbeatAt: heartbeatAt,
      snapshot: {
        revision: 2,
        participants: [],
      },
    });

    const viewerRateLimitHash = createTokenHash(`${runId}:viewer-read`);
    const viewerRateLimitKey = `${keyPrefix}:rate:${viewerRateLimitHash}`;
    cleanupKeys.push(viewerRateLimitKey);
    const viewerRateLimit = {
      bucketHash: viewerRateLimitHash,
      limit: 2,
    };

    await expect(
      repository.getViewerSnapshot(
        streamId,
        createTokenHash("wrong-viewer"),
        viewerRateLimit,
      ),
    ).resolves.toEqual({ status: "unauthorized" });

    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, viewerRateLimit),
    ).resolves.toMatchObject({ status: "active" });
    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, viewerRateLimit),
    ).resolves.toMatchObject({ status: "active" });
    await expect(
      repository.getViewerSnapshot(streamId, viewerHash, viewerRateLimit),
    ).resolves.toEqual({ status: "rate-limited" });

    const viewerRateTtl = Number(
      await redis.sendCommand(["TTL", viewerRateLimitKey]),
    );
    expect(viewerRateTtl).toBeGreaterThan(0);
    expect(viewerRateTtl).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );

    const firstRemoteSessionHash = remoteSessionHash;
    const competingRemoteSessionHash = createTokenHash(
      `${runId}:concurrent-remote-session`,
    );
    const competingClaimResults = await Promise.all([
      repository.claimRemoteControl(
        streamId,
        remoteHash,
        firstRemoteSessionHash,
      ),
      repository.claimRemoteControl(
        streamId,
        remoteHash,
        competingRemoteSessionHash,
      ),
    ]);

    expect(
      competingClaimResults.filter((result) => result === "acquired"),
    ).toHaveLength(1);
    expect(
      competingClaimResults.filter((result) => result === "busy"),
    ).toHaveLength(1);

    const rejectedRemoteSessionHash =
      competingClaimResults[0] === "acquired"
        ? competingRemoteSessionHash
        : firstRemoteSessionHash;
    remoteSessionHash =
      competingClaimResults[0] === "acquired"
        ? firstRemoteSessionHash
        : competingRemoteSessionHash;

    await expect(
      repository.releaseRemoteControl(streamId, rejectedRemoteSessionHash),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.heartbeatRemoteControl(streamId, rejectedRemoteSessionHash),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.heartbeatRemoteControl(streamId, remoteSessionHash),
    ).resolves.toBe("refreshed");
    await expect(
      repository.releaseRemoteControl(streamId, remoteSessionHash),
    ).resolves.toBe("released");
    await expect(
      repository.heartbeatRemoteControl(streamId, remoteSessionHash),
    ).resolves.toBe("lease-lost");

    remoteSessionHash = createTokenHash(`${runId}:replacement-remote-session`);
    await expect(
      repository.claimRemoteControl(streamId, remoteHash, remoteSessionHash),
    ).resolves.toBe("acquired");
    await expect(
      repository.releaseRemoteControl(streamId, firstRemoteSessionHash),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.heartbeatRemoteControl(streamId, remoteSessionHash),
    ).resolves.toBe("refreshed");
    await expect(
      repository.claimRemoteControl(
        streamId,
        remoteHash,
        createTokenHash("another-remote-session"),
      ),
    ).resolves.toBe("busy");

    const remoteCommand = {
      commandId: remoteCommandId,
      createdAt: heartbeatAt + 1_000,
      command: { type: "timer.pause" as const },
    };
    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        rejectedRemoteSessionHash,
        remoteCommand,
      ),
    ).resolves.toBe("unauthorized");
    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        remoteCommand,
      ),
    ).resolves.toBe("queued");
    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        remoteCommand,
      ),
    ).resolves.toBe("duplicate");

    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash),
    ).resolves.toMatchObject({
      status: "active",
      commands: [remoteCommand],
      remoteConnected: true,
    });

    // The manager heartbeat extends pending payload and status TTLs along with the queue.
    await redis.sendCommand(["EXPIRE", remoteCommandKey, "5"]);
    await redis.sendCommand(["EXPIRE", remoteCommandStatusKey, "5"]);
    await expect(
      repository.heartbeat(streamId, ownerHash, leaseHash, heartbeatAt + 1_500),
    ).resolves.toBe("refreshed");

    const pendingPayloadTtl = Number(
      await redis.sendCommand(["TTL", remoteCommandKey]),
    );
    const pendingStatusTtl = Number(
      await redis.sendCommand(["TTL", remoteCommandStatusKey]),
    );
    expect(pendingPayloadTtl).toBeGreaterThan(800);
    expect(pendingStatusTtl).toBeGreaterThan(800);
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: { commandId: remoteCommandId, status: "pending" },
    });

    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        remoteCommandId,
        "applied",
        null,
        heartbeatAt + 2_000,
      ),
    ).resolves.toBe("acknowledged");
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        leaseHash,
        remoteCommandId,
        "applied",
        null,
        heartbeatAt + 2_001,
      ),
    ).resolves.toBe("already-completed");
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        remoteCommandId,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: {
        commandId: remoteCommandId,
        status: "applied",
        completedAt: heartbeatAt + 2_000,
        message: null,
      },
    });

    // A retry with the same ID after acknowledgement must not enqueue again.
    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        remoteCommand,
      ),
    ).resolves.toBe("duplicate");
    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash),
    ).resolves.toMatchObject({ status: "active", commands: [] });

    const releasedRemoteSessionHash = remoteSessionHash;
    await expect(
      repository.releaseRemoteControl(streamId, releasedRemoteSessionHash),
    ).resolves.toBe("released");
    await expect(
      repository.heartbeatRemoteControl(streamId, releasedRemoteSessionHash),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.getPendingRemoteCommands(streamId, ownerHash, leaseHash),
    ).resolves.toMatchObject({
      status: "active",
      remoteConnected: false,
    });

    const finalRemoteSessionHash = createTokenHash(
      `${runId}:final-remote-session`,
    );
    await expect(
      repository.claimRemoteControl(
        streamId,
        remoteHash,
        finalRemoteSessionHash,
      ),
    ).resolves.toBe("acquired");

    const remoteLeaseTtl = Number(
      await redis.sendCommand(["TTL", remoteLeaseKey]),
    );
    expect(remoteLeaseTtl).toBeGreaterThan(0);
    expect(remoteLeaseTtl).toBeLessThanOrEqual(45);

    const streamTtl = Number(await redis.sendCommand(["TTL", streamKey]));
    const leaseTtl = Number(await redis.sendCommand(["TTL", leaseKey]));
    expect(streamTtl).toBeGreaterThan(0);
    expect(streamTtl).toBeLessThanOrEqual(TOURNAMENT_TV_STREAM_TTL_SECONDS);
    expect(leaseTtl).toBeGreaterThan(0);
    expect(leaseTtl).toBeLessThanOrEqual(TOURNAMENT_TV_PUBLISHER_LEASE_SECONDS);

    await expect(
      repository.revokeStream(streamId, ownerHash, heartbeatAt + 1_000),
    ).resolves.toBe("revoked");
    await expect(
      repository.getViewerSnapshot(streamId, viewerHash),
    ).resolves.toEqual({ status: "revoked" });
    await expect(
      repository.heartbeat(streamId, ownerHash, leaseHash, heartbeatAt + 2_000),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.heartbeatRemoteControl(streamId, finalRemoteSessionHash),
    ).resolves.toBe("revoked");
  });

  it("reclaims an expired remote lease without allowing the previous phone to act", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:expired-lease-owner`);
    const viewerHash = createTokenHash(`${runId}:expired-lease-viewer`);
    const publisherLeaseHash = createTokenHash(
      `${runId}:expired-lease-publisher`,
    );
    const remoteHash = createTokenHash(`${runId}:expired-lease-remote`);
    const oldRemoteSessionHash = createTokenHash(
      `${runId}:expired-lease-old-session`,
    );
    const newRemoteSessionHash = createTokenHash(
      `${runId}:expired-lease-new-session`,
    );
    const commandId = randomUUID().replaceAll("-", "");
    const now = Date.now();
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const publisherLeaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const remoteQueueKey = `${streamKey}:remote:pending`;
    const remoteCommandKey = `${streamKey}:remote:command:${commandId}`;
    const remoteCommandStatusKey = `${remoteCommandKey}:status`;

    cleanupKeys.push(
      streamKey,
      publisherLeaseKey,
      remoteLeaseKey,
      remoteQueueKey,
      remoteCommandKey,
      remoteCommandStatusKey,
    );

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: publisherLeaseHash,
        remoteTokenHash: remoteHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(streamId, remoteHash, oldRemoteSessionHash),
    ).resolves.toBe("acquired");

    await expect(
      redis.sendCommand(["PEXPIRE", remoteLeaseKey, "100"]),
    ).resolves.toBe(1);
    await new Promise<void>((resolve) => setTimeout(resolve, 150));

    await expect(
      repository.claimRemoteControl(streamId, remoteHash, newRemoteSessionHash),
    ).resolves.toBe("acquired");
    await expect(
      repository.heartbeatRemoteControl(streamId, oldRemoteSessionHash),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.releaseRemoteControl(streamId, oldRemoteSessionHash),
    ).resolves.toBe("lease-lost");

    const command = {
      commandId,
      createdAt: now + 1_000,
      command: { type: "timer.pause" as const },
    };
    await expect(
      repository.enqueueRemoteCommand(streamId, oldRemoteSessionHash, command),
    ).resolves.toBe("unauthorized");
    await expect(
      repository.enqueueRemoteCommand(streamId, newRemoteSessionHash, command),
    ).resolves.toBe("queued");
    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        publisherLeaseHash,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commands: [command],
      remoteConnected: true,
    });
  });

  it("keeps a pending remote command when an expired publisher lease tries to acknowledge it", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:publisher-takeover-owner`);
    const viewerHash = createTokenHash(`${runId}:publisher-takeover-viewer`);
    const initialLeaseHash = createTokenHash(
      `${runId}:publisher-takeover-initial-lease`,
    );
    const replacementLeaseHash = createTokenHash(
      `${runId}:publisher-takeover-replacement-lease`,
    );
    const remoteHash = createTokenHash(`${runId}:publisher-takeover-remote`);
    const remoteSessionHash = createTokenHash(
      `${runId}:publisher-takeover-remote-session`,
    );
    const commandId = randomUUID().replaceAll("-", "");
    const now = Date.now();
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const publisherLeaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const remoteQueueKey = `${streamKey}:remote:pending`;
    const remoteCommandKey = `${streamKey}:remote:command:${commandId}`;
    const remoteCommandStatusKey = `${remoteCommandKey}:status`;

    cleanupKeys.push(
      streamKey,
      publisherLeaseKey,
      remoteLeaseKey,
      remoteQueueKey,
      remoteCommandKey,
      remoteCommandStatusKey,
    );

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: initialLeaseHash,
        remoteTokenHash: remoteHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(streamId, remoteHash, remoteSessionHash),
    ).resolves.toBe("acquired");

    const command = {
      commandId,
      createdAt: now + 1_000,
      command: { type: "timer.pause" as const },
    };
    await expect(
      repository.enqueueRemoteCommand(streamId, remoteSessionHash, command),
    ).resolves.toBe("queued");
    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        initialLeaseHash,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commands: [command],
    });

    await expect(
      redis.sendCommand(["PEXPIRE", publisherLeaseKey, "150"]),
    ).resolves.toBe(1);
    await new Promise<void>((resolve) => setTimeout(resolve, 225));

    await expect(
      repository.claimPublisherLease(streamId, ownerHash, replacementLeaseHash),
    ).resolves.toBe("acquired");

    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        initialLeaseHash,
      ),
    ).resolves.toEqual({ status: "lease-lost" });
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        initialLeaseHash,
        commandId,
        "applied",
        null,
        now + 2_000,
      ),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        replacementLeaseHash,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commands: [command],
    });
    await expect(
      repository.getRemoteCommandStatus(streamId, remoteSessionHash, commandId),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: { commandId, status: "pending" },
    });

    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        replacementLeaseHash,
        commandId,
        "applied",
        null,
        now + 3_000,
      ),
    ).resolves.toBe("acknowledged");
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        initialLeaseHash,
        commandId,
        "applied",
        null,
        now + 4_000,
      ),
    ).resolves.toBe("lease-lost");
    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        replacementLeaseHash,
      ),
    ).resolves.toMatchObject({ status: "active", commands: [] });
    await expect(
      repository.getRemoteCommandStatus(streamId, remoteSessionHash, commandId),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: {
        commandId,
        status: "applied",
        completedAt: now + 3_000,
        message: null,
      },
    });
  });

  it("enforces the remote command queue limit atomically under concurrent submissions", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:queue-capacity-owner`);
    const viewerHash = createTokenHash(`${runId}:queue-capacity-viewer`);
    const publisherLeaseHash = createTokenHash(
      `${runId}:queue-capacity-publisher`,
    );
    const remoteHash = createTokenHash(`${runId}:queue-capacity-remote`);
    const remoteSessionHash = createTokenHash(
      `${runId}:queue-capacity-remote-session`,
    );
    const now = Date.now();
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const publisherLeaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const remoteQueueKey = `${streamKey}:remote:pending`;
    const submissions = Array.from({ length: 40 }, (_, index) => {
      const commandId = randomUUID().replaceAll("-", "");
      const command = {
        commandId,
        createdAt: now + index,
        command: { type: "timer.pause" as const },
      };
      const commandKey = `${streamKey}:remote:command:${commandId}`;
      return {
        command,
        commandKey,
        commandStatusKey: `${commandKey}:status`,
      };
    });

    cleanupKeys.push(
      streamKey,
      publisherLeaseKey,
      remoteLeaseKey,
      remoteQueueKey,
      ...submissions.flatMap((item) => [
        item.commandKey,
        item.commandStatusKey,
      ]),
    );

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: publisherLeaseHash,
        remoteTokenHash: remoteHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(streamId, remoteHash, remoteSessionHash),
    ).resolves.toBe("acquired");

    const results = await Promise.all(
      submissions.map(async ({ command }) => ({
        command,
        result: await repository.enqueueRemoteCommand(
          streamId,
          remoteSessionHash,
          command,
        ),
      })),
    );
    const queued = results.filter((item) => item.result === "queued");
    const rejected = results.filter((item) => item.result === "queue-full");

    expect(queued).toHaveLength(32);
    expect(rejected).toHaveLength(8);
    expect(
      results.every((item) => ["queued", "queue-full"].includes(item.result)),
    ).toBe(true);

    const initialQueue = await repository.getPendingRemoteCommands(
      streamId,
      ownerHash,
      publisherLeaseHash,
    );
    expect(initialQueue.status).toBe("active");
    if (initialQueue.status !== "active") {
      throw new Error("Expected an active remote command queue.");
    }
    expect(initialQueue.commands).toHaveLength(32);
    expect(
      new Set(initialQueue.commands.map((item) => item.commandId)).size,
    ).toBe(32);

    const acknowledgedCommand = queued[0].command;
    await expect(
      repository.acknowledgeRemoteCommand(
        streamId,
        ownerHash,
        publisherLeaseHash,
        acknowledgedCommand.commandId,
        "applied",
        null,
        now + 50_000,
      ),
    ).resolves.toBe("acknowledged");

    const retryCommand = rejected[0].command;
    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        retryCommand,
      ),
    ).resolves.toBe("queued");

    const recoveredQueue = await repository.getPendingRemoteCommands(
      streamId,
      ownerHash,
      publisherLeaseHash,
    );
    expect(recoveredQueue.status).toBe("active");
    if (recoveredQueue.status !== "active") {
      throw new Error("Expected the queue to remain active after an ACK.");
    }
    expect(recoveredQueue.commands).toHaveLength(32);
    expect(recoveredQueue.commands.map((item) => item.commandId)).toContain(
      retryCommand.commandId,
    );
    expect(recoveredQueue.commands.map((item) => item.commandId)).not.toContain(
      acknowledgedCommand.commandId,
    );

    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        acknowledgedCommand.commandId,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: {
        commandId: acknowledgedCommand.commandId,
        status: "applied",
      },
    });
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        retryCommand.commandId,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: {
        commandId: retryCommand.commandId,
        status: "pending",
      },
    });
  });

  it("does not replace a queued command when its ID is reused with a different payload", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:command-id-collision-owner`);
    const viewerHash = createTokenHash(`${runId}:command-id-collision-viewer`);
    const publisherLeaseHash = createTokenHash(
      `${runId}:command-id-collision-publisher`,
    );
    const remoteHash = createTokenHash(`${runId}:command-id-collision-remote`);
    const remoteSessionHash = createTokenHash(
      `${runId}:command-id-collision-remote-session`,
    );
    const commandId = randomUUID().replaceAll("-", "");
    const now = Date.now();
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const publisherLeaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const remoteQueueKey = `${streamKey}:remote:pending`;
    const commandKey = `${streamKey}:remote:command:${commandId}`;
    const commandStatusKey = `${commandKey}:status`;

    cleanupKeys.push(
      streamKey,
      publisherLeaseKey,
      remoteLeaseKey,
      remoteQueueKey,
      commandKey,
      commandStatusKey,
    );

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: publisherLeaseHash,
        remoteTokenHash: remoteHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(streamId, remoteHash, remoteSessionHash),
    ).resolves.toBe("acquired");

    const originalCommand = {
      commandId,
      createdAt: now + 1_000,
      command: { type: "timer.pause" as const },
    };
    const conflictingCommand = {
      commandId,
      createdAt: now + 2_000,
      command: { type: "timer.resume" as const },
    };

    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        originalCommand,
      ),
    ).resolves.toBe("queued");
    await expect(
      repository.enqueueRemoteCommand(
        streamId,
        remoteSessionHash,
        conflictingCommand,
      ),
    ).resolves.toBe("duplicate");

    const pending = await repository.getPendingRemoteCommands(
      streamId,
      ownerHash,
      publisherLeaseHash,
    );
    expect(pending.status).toBe("active");
    if (pending.status !== "active") {
      throw new Error("Expected the original remote command to remain queued.");
    }
    expect(pending.commands).toEqual([originalCommand]);
    expect(Number(await redis.sendCommand(["LLEN", remoteQueueKey]))).toBe(1);

    await expect(
      repository.getRemoteCommandStatus(streamId, remoteSessionHash, commandId),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: {
        commandId,
        status: "pending",
        createdAt: originalCommand.createdAt,
        completedAt: null,
        message: null,
      },
    });
  });

  it("limits both remote command polling routes only after validating their active capabilities", async () => {
    const streamId = randomUUID().replaceAll("-", "");
    const ownerHash = createTokenHash(`${runId}:poll-owner`);
    const viewerHash = createTokenHash(`${runId}:poll-viewer`);
    const publisherLeaseHash = createTokenHash(`${runId}:poll-publisher-lease`);
    const remoteTokenHash = createTokenHash(`${runId}:poll-remote-token`);
    const remoteSessionHash = createTokenHash(`${runId}:poll-remote-session`);
    const wrongHash = createTokenHash(`${runId}:poll-wrong-capability`);
    const commandId = randomUUID().replaceAll("-", "");
    const now = Date.now();
    const streamKey = `${keyPrefix}:stream:${streamId}`;
    const publisherLeaseKey = `${streamKey}:publisher-lease`;
    const remoteLeaseKey = `${streamKey}:remote-control-lease`;
    const commandStatusKey = `${streamKey}:remote:command:${commandId}:status`;
    const missingCommandId = randomUUID().replaceAll("-", "");
    const ownerBucket = createTokenHash(`${runId}:poll-owner-bucket`);
    const remoteBucket = createTokenHash(`${runId}:poll-remote-bucket`);
    const ownerRateKey = `${keyPrefix}:rate:${ownerBucket}`;
    const remoteRateKey = `${keyPrefix}:rate:${remoteBucket}`;
    cleanupKeys.push(
      streamKey,
      publisherLeaseKey,
      remoteLeaseKey,
      commandStatusKey,
      ownerRateKey,
      remoteRateKey,
    );

    await expect(
      repository.createStream({
        streamId,
        ownerTokenHash: ownerHash,
        viewerTokenHash: viewerHash,
        publisherLeaseTokenHash: publisherLeaseHash,
        remoteTokenHash,
        snapshot: createSnapshot(now),
        now,
      }),
    ).resolves.toBe(true);
    await expect(
      repository.claimRemoteControl(
        streamId,
        remoteTokenHash,
        remoteSessionHash,
      ),
    ).resolves.toBe("acquired");
    await redis.sendCommand([
      "SET",
      commandStatusKey,
      JSON.stringify({
        commandId,
        status: "pending",
        createdAt: now,
        completedAt: null,
        message: null,
      }),
      "EX",
      String(TOURNAMENT_TV_STREAM_TTL_SECONDS),
    ]);

    const ownerReadLimit = { bucketHash: ownerBucket, limit: 2 };
    const remoteReadLimit = { bucketHash: remoteBucket, limit: 2 };

    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        wrongHash,
        publisherLeaseHash,
        ownerReadLimit,
      ),
    ).resolves.toEqual({ status: "unauthorized" });
    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        wrongHash,
        ownerReadLimit,
      ),
    ).resolves.toEqual({ status: "lease-lost" });
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        wrongHash,
        commandId,
        remoteReadLimit,
      ),
    ).resolves.toEqual({ status: "unauthorized" });

    for (let index = 0; index < 2; index += 1) {
      await expect(
        repository.getPendingRemoteCommands(
          streamId,
          ownerHash,
          publisherLeaseHash,
          ownerReadLimit,
        ),
      ).resolves.toMatchObject({ status: "active" });
    }

    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        missingCommandId,
        remoteReadLimit,
      ),
    ).resolves.toEqual({ status: "not-found" });
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        commandId,
        remoteReadLimit,
      ),
    ).resolves.toMatchObject({
      status: "active",
      commandStatus: { status: "pending" },
    });

    await expect(
      repository.getPendingRemoteCommands(
        streamId,
        ownerHash,
        publisherLeaseHash,
        ownerReadLimit,
      ),
    ).resolves.toEqual({ status: "rate-limited" });
    await expect(
      repository.getRemoteCommandStatus(
        streamId,
        remoteSessionHash,
        commandId,
        remoteReadLimit,
      ),
    ).resolves.toEqual({ status: "rate-limited" });

    const [ownerTtl, remoteTtl] = await Promise.all([
      redis.sendCommand(["TTL", ownerRateKey]),
      redis.sendCommand(["TTL", remoteRateKey]),
    ]);
    expect(Number(ownerTtl)).toBeGreaterThan(0);
    expect(Number(ownerTtl)).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );
    expect(Number(remoteTtl)).toBeGreaterThan(0);
    expect(Number(remoteTtl)).toBeLessThanOrEqual(
      TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS,
    );
  });

  it("enforces concurrent rate limits atomically against Redis", async () => {
    const bucketHash = createTokenHash(`${runId}:rate-limit`);
    const rateLimitKey = `${keyPrefix}:rate:${bucketHash}`;
    cleanupKeys.push(rateLimitKey);

    const limit = 3;
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        repository.consumeRateLimit(bucketHash, limit),
      ),
    );

    expect(results.filter(Boolean)).toHaveLength(limit);
    expect(results.filter((allowed) => !allowed)).toHaveLength(5);

    const ttl = Number(await redis.sendCommand(["TTL", rateLimitKey]));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(TOURNAMENT_TV_RATE_LIMIT_WINDOW_SECONDS);
  });
});
