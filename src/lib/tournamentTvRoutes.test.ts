import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as claimViewer } from "@/app/api/tournament-tv/streams/[id]/claim/route";
import { POST as heartbeat } from "@/app/api/tournament-tv/streams/[id]/heartbeat/route";
import { POST as claimLease } from "@/app/api/tournament-tv/streams/[id]/lease/route";
import { POST as claimRemoteControl } from "@/app/api/tournament-tv/streams/[id]/remote/claim/route";
import { POST as acknowledgeRemoteCommand } from "@/app/api/tournament-tv/streams/[id]/remote/commands/[commandId]/ack/route";
import { GET as getRemoteCommandStatus } from "@/app/api/tournament-tv/streams/[id]/remote/commands/[commandId]/route";
import {
  GET as getPendingRemoteCommands,
  POST as submitRemoteCommand,
} from "@/app/api/tournament-tv/streams/[id]/remote/commands/route";
import { POST as remoteControlHeartbeat } from "@/app/api/tournament-tv/streams/[id]/remote/heartbeat/route";
import {
  GET as getViewerSnapshot,
  DELETE as revokeStream,
} from "@/app/api/tournament-tv/streams/[id]/route";
import { PUT as publishSnapshot } from "@/app/api/tournament-tv/streams/[id]/snapshot/route";
import { POST as createStream } from "@/app/api/tournament-tv/streams/route";
import {
  isTournamentTvRateLimitAllowed,
  logTournamentTvRouteError,
  requestHasSameOrigin,
  TOURNAMENT_TV_PUBLISHER_HEARTBEAT_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_CLAIM_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_COMMAND_ACK_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_COMMAND_QUEUE_READ_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_COMMAND_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_COMMAND_STATUS_READ_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_HEARTBEAT_RATE_LIMIT,
  TOURNAMENT_TV_SNAPSHOT_PUBLISH_RATE_LIMIT,
  TOURNAMENT_TV_VIEWER_READ_RATE_LIMIT,
} from "@/lib/tournamentTvHttp";
import {
  createTournamentTvServerSnapshot,
  type TournamentTvRepository,
} from "@/lib/tournamentTvRepository";
import {
  createTournamentTvRateLimitBucketHash,
  hashTournamentTvCapabilityToken,
} from "@/lib/tournamentTvSecurity";
import type { TournamentTvSnapshotPayload } from "@/lib/tournamentTvSnapshot";
import { UpstashRedisError } from "@/lib/upstashRedisRestClient";
import { createUpstashTournamentTvRepositoryFromEnv } from "@/lib/upstashTournamentTvRepository";

vi.mock("@/lib/upstashTournamentTvRepository", () => ({
  createUpstashTournamentTvRepositoryFromEnv: vi.fn(),
}));

const ORIGIN = "https://tv.test";
const STREAM_ID = "S".repeat(32);
const OWNER_TOKEN = "O".repeat(43);
const VIEWER_TOKEN = "V".repeat(43);
const REMOTE_TOKEN = "R".repeat(43);
const REMOTE_SESSION_TOKEN = "M".repeat(43);
const REMOTE_COMMAND_ID = "C".repeat(32);
const LEASE_TOKEN = "L".repeat(43);
const NOW = 1_800_000_000_000;
const STREAM_PATH = "/api/tournament-tv/streams";

const snapshot: TournamentTvSnapshotPayload = {
  schemaVersion: 1,
  capturedAt: NOW,
  tournament: { name: "Friday Game", status: "running" },
  timer: { isPaused: false, remainingSecondsAtCapture: 95 },
  currentLevel: null,
  nextLevel: null,
  participants: [],
  stats: {
    activePlayers: 0,
    registeredPlayers: 0,
    averageStack: null,
    averageStackInBigBlinds: null,
  },
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

let repository: TournamentTvRepository & {
  createStream: ReturnType<typeof vi.fn>;
  claimPublisherLease: ReturnType<typeof vi.fn>;
  publishSnapshot: ReturnType<typeof vi.fn>;
  heartbeat: ReturnType<typeof vi.fn>;
  getViewerSnapshot: ReturnType<typeof vi.fn>;
  revokeStream: ReturnType<typeof vi.fn>;
  consumeRateLimit: ReturnType<typeof vi.fn>;
  claimRemoteControl: ReturnType<typeof vi.fn>;
  heartbeatRemoteControl: ReturnType<typeof vi.fn>;
  enqueueRemoteCommand: ReturnType<typeof vi.fn>;
  getRemoteCommandStatus: ReturnType<typeof vi.fn>;
  getPendingRemoteCommands: ReturnType<typeof vi.fn>;
  acknowledgeRemoteCommand: ReturnType<typeof vi.fn>;
};

function makeRepository() {
  return {
    createStream: vi.fn().mockResolvedValue(true),
    claimPublisherLease: vi.fn().mockResolvedValue("acquired"),
    publishSnapshot: vi.fn().mockResolvedValue({
      status: "published",
      snapshot: createTournamentTvServerSnapshot(snapshot, 1, NOW),
    }),
    heartbeat: vi.fn().mockResolvedValue("refreshed"),
    getViewerSnapshot: vi.fn().mockResolvedValue({
      status: "active",
      snapshot: createTournamentTvServerSnapshot(snapshot, 1, NOW),
      lastHeartbeatAt: NOW,
    }),
    revokeStream: vi.fn().mockResolvedValue("revoked"),
    consumeRateLimit: vi.fn().mockResolvedValue(true),
    claimRemoteControl: vi.fn().mockResolvedValue("acquired"),
    heartbeatRemoteControl: vi.fn().mockResolvedValue("refreshed"),
    enqueueRemoteCommand: vi.fn().mockResolvedValue("queued"),
    getRemoteCommandStatus: vi.fn().mockResolvedValue({
      status: "active",
      commandStatus: {
        commandId: REMOTE_COMMAND_ID,
        status: "pending",
        createdAt: NOW,
        completedAt: null,
        message: null,
      },
    }),
    getPendingRemoteCommands: vi.fn().mockResolvedValue({
      status: "active",
      commands: [],
      remoteConnected: false,
    }),
    acknowledgeRemoteCommand: vi.fn().mockResolvedValue("acknowledged"),
  } as unknown as typeof repository;
}

function makeRequest(
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): NextRequest {
  const headers = new Headers({
    origin: ORIGIN,
    host: new URL(`${ORIGIN}${path}`).host,
    ...extraHeaders,
  });
  const init: NonNullable<ConstructorParameters<typeof NextRequest>[1]> = {
    method,
    headers,
  };

  if (body !== undefined) {
    headers.set("content-type", "application/json");
    init.body = JSON.stringify(body);
  }

  return new NextRequest(`${ORIGIN}${path}`, init);
}

function ownerHeaders(leaseToken?: string) {
  const headers: Record<string, string> = {
    cookie: `tv_owner_${STREAM_ID}=${OWNER_TOKEN}`,
  };
  if (leaseToken) {
    headers["x-tournament-tv-publisher-lease"] = leaseToken;
  }
  return headers;
}

function viewerHeaders() {
  return {
    cookie: `tv_viewer_${STREAM_ID}=${VIEWER_TOKEN}`,
  };
}

function remoteHeaders() {
  return {
    cookie: `tv_remote_${STREAM_ID}=${REMOTE_SESSION_TOKEN}`,
  };
}

const context: RouteContext = {
  params: Promise.resolve({ id: STREAM_ID }),
};
const remoteCommandContext = {
  params: Promise.resolve({ id: STREAM_ID, commandId: REMOTE_COMMAND_ID }),
};

describe("Tournament TV HTTP routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VERCEL", "1");
    repository = makeRepository();
    vi.mocked(createUpstashTournamentTvRepositoryFromEnv).mockReturnValue(
      repository as unknown as ReturnType<
        typeof createUpstashTournamentTvRepositoryFromEnv
      >,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates a stream with a private owner cookie and one-time viewer and publisher capabilities", async () => {
    const response = await createStream(
      makeRequest("POST", STREAM_PATH, snapshot, {
        "x-real-ip": "203.0.113.8",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.streamId).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(body.viewerToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.publisherLeaseToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.remoteToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(repository.createStream).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshot,
        ownerTokenHash: expect.any(String),
        viewerTokenHash: hashTournamentTvCapabilityToken(body.viewerToken),
        publisherLeaseTokenHash: hashTournamentTvCapabilityToken(
          body.publisherLeaseToken,
        ),
        remoteTokenHash: hashTournamentTvCapabilityToken(body.remoteToken),
      }),
    );

    const ownerCookie = response.cookies.get(`tv_owner_${body.streamId}`);
    expect(ownerCookie?.httpOnly).toBe(true);
    expect(ownerCookie?.secure).toBe(true);
    expect(ownerCookie?.sameSite).toBe("strict");
    expect(ownerCookie?.path).toBe(
      `/api/tournament-tv/streams/${body.streamId}`,
    );
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("omits Secure cookies for a local HTTP production server", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const origin = "http://192.168.0.10:3000";
    const request = new NextRequest(`${origin}${STREAM_PATH}`, {
      method: "POST",
      headers: {
        origin,
        host: "192.168.0.10:3000",
        "content-type": "application/json",
        "x-real-ip": "192.168.0.11",
      },
      body: JSON.stringify(snapshot),
    });

    const response = await createStream(request);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(response.cookies.get(`tv_owner_${body.streamId}`)?.secure).toBe(
      false,
    );
  });

  it("keeps Secure cookies behind an HTTPS reverse proxy", async () => {
    const origin = "https://tv.test";
    const request = new NextRequest(
      `http://internal-server:3000${STREAM_PATH}`,
      {
        method: "POST",
        headers: {
          origin,
          host: "tv.test",
          "x-forwarded-proto": "https",
          "content-type": "application/json",
          "x-real-ip": "203.0.113.9",
        },
        body: JSON.stringify(snapshot),
      },
    );

    const response = await createStream(request);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(response.cookies.get(`tv_owner_${body.streamId}`)?.secure).toBe(
      true,
    );
  });

  it("claims a separate remote-control capability with an exclusive HttpOnly cookie", async () => {
    const response = await claimRemoteControl(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/remote/claim`, {
        remoteToken: REMOTE_TOKEN,
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(repository.claimRemoteControl).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(REMOTE_TOKEN),
      expect.any(String),
    );
    const remoteCookie = response.cookies.get(`tv_remote_${STREAM_ID}`);
    expect(remoteCookie?.httpOnly).toBe(true);
    expect(remoteCookie?.sameSite).toBe("strict");
    expect(remoteCookie?.path).toBe(`${STREAM_PATH}/${STREAM_ID}`);
    expect(remoteCookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(remoteCookie?.value).not.toBe(REMOTE_TOKEN);
  });

  it("does not claim the remote controller when the remote token is wrong or another device owns the lease", async () => {
    repository.claimRemoteControl.mockResolvedValueOnce("unauthorized");
    const denied = await claimRemoteControl(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/remote/claim`, {
        remoteToken: REMOTE_TOKEN,
      }),
      context,
    );
    expect(denied.status).toBe(401);
    expect(denied.cookies.get(`tv_remote_${STREAM_ID}`)).toBe(undefined);

    repository.claimRemoteControl.mockResolvedValueOnce("busy");
    const busy = await claimRemoteControl(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/remote/claim`, {
        remoteToken: REMOTE_TOKEN,
      }),
      context,
    );
    expect(busy.status).toBe(423);
    expect(busy.headers.get("retry-after")).toBe("45");
  });

  it("uses independent rate-limit buckets for remote claims and remote commands", async () => {
    const clientIp = "203.0.113.8";
    const claimResponse = await claimRemoteControl(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/claim`,
        { remoteToken: REMOTE_TOKEN },
        {
          "x-vercel-forwarded-for": clientIp,
          "x-real-ip": "198.51.100.44",
        },
      ),
      context,
    );

    const commandResponse = await submitRemoteCommand(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands`,
        {
          commandId: REMOTE_COMMAND_ID,
          command: { type: "timer.pause" },
          createdAt: Date.now(),
        },
        {
          ...remoteHeaders(),
          "x-vercel-forwarded-for": clientIp,
          "x-real-ip": "198.51.100.44",
        },
      ),
      context,
    );

    expect(claimResponse.status).toBe(200);
    expect(commandResponse.status).toBe(202);
    expect(repository.consumeRateLimit).toHaveBeenNthCalledWith(
      1,
      createTournamentTvRateLimitBucketHash("remote-claim", clientIp),
      TOURNAMENT_TV_REMOTE_CLAIM_RATE_LIMIT,
    );
    expect(repository.consumeRateLimit).toHaveBeenNthCalledWith(
      2,
      createTournamentTvRateLimitBucketHash("remote-command", clientIp),
      TOURNAMENT_TV_REMOTE_COMMAND_RATE_LIMIT,
    );
  });

  it("ignores caller-controlled IP headers unless a trusted proxy is configured", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TOURNAMENT_TV_TRUSTED_PROXY_HOPS", "0");

    await isTournamentTvRateLimitAllowed(
      makeRequest("POST", STREAM_PATH, snapshot, {
        "x-real-ip": "203.0.113.77",
        "x-forwarded-for": "203.0.113.88",
      }),
      repository,
      "create",
      5,
    );

    expect(repository.consumeRateLimit).toHaveBeenCalledWith(
      createTournamentTvRateLimitBucketHash("create", "unknown"),
      5,
    );
  });

  it("uses the client IP appended by the configured trusted proxy", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TOURNAMENT_TV_TRUSTED_PROXY_HOPS", "1");

    await isTournamentTvRateLimitAllowed(
      makeRequest("POST", STREAM_PATH, snapshot, {
        "x-real-ip": "198.51.100.200",
        "x-forwarded-for": "203.0.113.99, 203.0.113.8",
      }),
      repository,
      "create",
      5,
    );

    expect(repository.consumeRateLimit).toHaveBeenCalledWith(
      createTournamentTvRateLimitBucketHash("create", "203.0.113.8"),
      5,
    );
  });

  it("submits a validated command through the remote capability", async () => {
    const commandCreatedAt = Date.now() - 1_000;
    const response = await submitRemoteCommand(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands`,
        {
          commandId: REMOTE_COMMAND_ID,
          command: { type: "timer.pause" },
          createdAt: commandCreatedAt,
        },
        remoteHeaders(),
      ),
      context,
    );

    expect(response.status).toBe(202);
    expect(repository.enqueueRemoteCommand).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN),
      {
        commandId: REMOTE_COMMAND_ID,
        command: { type: "timer.pause" },
        createdAt: commandCreatedAt,
      },
    );
    await expect(response.json()).resolves.toMatchObject({
      command: { commandId: REMOTE_COMMAND_ID, status: "pending" },
    });
  });

  it("rejects remote commands with a timestamp too far in the future", async () => {
    const response = await submitRemoteCommand(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands`,
        {
          commandId: REMOTE_COMMAND_ID,
          command: { type: "timer.pause" },
          createdAt: Date.now() + 6_000,
        },
        remoteHeaders(),
      ),
      context,
    );

    expect(response.status).toBe(400);
    expect(repository.enqueueRemoteCommand).not.toHaveBeenCalled();
  });

  it("rejects malformed or unauthenticated remote commands", async () => {
    const malformed = await submitRemoteCommand(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands`,
        { commandId: "bad", command: { type: "timer.pause" } },
        remoteHeaders(),
      ),
      context,
    );
    expect(malformed.status).toBe(400);

    const unauthenticated = await submitRemoteCommand(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/remote/commands`, {
        commandId: REMOTE_COMMAND_ID,
        command: { type: "timer.pause" },
      }),
      context,
    );
    expect(unauthenticated.status).toBe(401);
    expect(repository.enqueueRemoteCommand).not.toHaveBeenCalled();
  });

  it("allows only the active publisher to poll pending remote commands", async () => {
    repository.getPendingRemoteCommands.mockResolvedValueOnce({
      status: "active",
      remoteConnected: true,
      commands: [
        {
          commandId: REMOTE_COMMAND_ID,
          createdAt: NOW,
          command: { type: "timer.pause" },
        },
      ],
    });
    const response = await getPendingRemoteCommands(
      makeRequest(
        "GET",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands`,
        undefined,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(response.status).toBe(200);
    expect(repository.getPendingRemoteCommands).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      hashTournamentTvCapabilityToken(LEASE_TOKEN),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-queue-read",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(LEASE_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_QUEUE_READ_RATE_LIMIT,
      },
    );
    await expect(response.json()).resolves.toMatchObject({
      commands: [{ commandId: REMOTE_COMMAND_ID }],
      remoteConnected: true,
      serverNow: expect.any(Number),
    });
  });

  it("returns 429 when the publisher exceeds the remote command queue read budget", async () => {
    repository.getPendingRemoteCommands.mockResolvedValueOnce({
      status: "rate-limited",
    });

    const response = await getPendingRemoteCommands(
      makeRequest(
        "GET",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands`,
        undefined,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(repository.getPendingRemoteCommands).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      hashTournamentTvCapabilityToken(LEASE_TOKEN),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-queue-read",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(LEASE_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_QUEUE_READ_RATE_LIMIT,
      },
    );
    expect(repository.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("returns a command status to the remote phone and accepts owner acknowledgement", async () => {
    const statusResponse = await getRemoteCommandStatus(
      makeRequest(
        "GET",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands/${REMOTE_COMMAND_ID}`,
        undefined,
        remoteHeaders(),
      ),
      remoteCommandContext,
    );
    expect(statusResponse.status).toBe(200);
    expect(repository.getRemoteCommandStatus).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN),
      REMOTE_COMMAND_ID,
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-status-read",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_STATUS_READ_RATE_LIMIT,
      },
    );

    const ackResponse = await acknowledgeRemoteCommand(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands/${REMOTE_COMMAND_ID}/ack`,
        { status: "applied" },
        ownerHeaders(LEASE_TOKEN),
      ),
      remoteCommandContext,
    );
    expect(ackResponse.status).toBe(200);
    expect(repository.acknowledgeRemoteCommand).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      hashTournamentTvCapabilityToken(LEASE_TOKEN),
      REMOTE_COMMAND_ID,
      "applied",
      null,
      expect.any(Number),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-ack",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(LEASE_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_ACK_RATE_LIMIT,
      },
    );

    repository.acknowledgeRemoteCommand.mockResolvedValueOnce("rate-limited");
    const limitedAck = await acknowledgeRemoteCommand(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands/${REMOTE_COMMAND_ID}/ack`,
        { status: "applied" },
        ownerHeaders(LEASE_TOKEN),
      ),
      remoteCommandContext,
    );
    expect(limitedAck.status).toBe(429);
    expect(limitedAck.headers.get("retry-after")).toBe("60");
  });

  it("returns 429 when the remote phone exceeds the command status read budget", async () => {
    repository.getRemoteCommandStatus.mockResolvedValueOnce({
      status: "rate-limited",
    });

    const response = await getRemoteCommandStatus(
      makeRequest(
        "GET",
        `${STREAM_PATH}/${STREAM_ID}/remote/commands/${REMOTE_COMMAND_ID}`,
        undefined,
        remoteHeaders(),
      ),
      remoteCommandContext,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(repository.getRemoteCommandStatus).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN),
      REMOTE_COMMAND_ID,
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-status-read",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_STATUS_READ_RATE_LIMIT,
      },
    );
    expect(repository.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("renews only the active remote controller lease", async () => {
    const response = await remoteControlHeartbeat(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/heartbeat`,
        undefined,
        remoteHeaders(),
      ),
      context,
    );
    expect(response.status).toBe(200);
    expect(repository.heartbeatRemoteControl).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-heartbeat",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(REMOTE_SESSION_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_HEARTBEAT_RATE_LIMIT,
      },
    );
    expect(response.cookies.get(`tv_remote_${STREAM_ID}`)?.httpOnly).toBe(true);

    repository.heartbeatRemoteControl.mockResolvedValueOnce("rate-limited");
    const limitedResponse = await remoteControlHeartbeat(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/remote/heartbeat`,
        undefined,
        remoteHeaders(),
      ),
      context,
    );
    expect(limitedResponse.status).toBe(429);
    expect(limitedResponse.headers.get("retry-after")).toBe("60");
  });

  it("logs sanitized storage diagnostics when viewer claim fails", async () => {
    const logger = vi.spyOn(console, "error").mockImplementation(() => {});
    repository.getViewerSnapshot.mockRejectedValueOnce(
      new UpstashRedisError(
        "Upstash Redis returned an unsuccessful response.",
        401,
      ),
    );

    const response = await claimViewer(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/claim`, {
        viewerToken: VIEWER_TOKEN,
      }),
      context,
    );

    expect(response.status).toBe(503);
    expect(logger).toHaveBeenCalledWith(
      "[tournament-tv] API operation failed",
      {
        operation: "viewer_claim",
        errorType: "upstash_redis",
        message: "Upstash Redis returned an unsuccessful response.",
        statusCode: 401,
      },
    );
    expect(JSON.stringify(logger.mock.calls)).not.toContain(VIEWER_TOKEN);
    logger.mockRestore();
  });

  it("does not log arbitrary unexpected error messages", () => {
    const logger = vi.spyOn(console, "error").mockImplementation(() => {});
    logTournamentTvRouteError(
      "viewer_claim",
      new Error("sensitive-token-must-not-be-logged"),
    );

    expect(logger).toHaveBeenCalledWith(
      "[tournament-tv] API operation failed",
      {
        operation: "viewer_claim",
        errorType: "Error",
      },
    );
    expect(JSON.stringify(logger.mock.calls)).not.toContain(
      "sensitive-token-must-not-be-logged",
    );
    logger.mockRestore();
  });

  it("accepts the browser LAN origin when Next.js uses an internal request URL hostname", () => {
    const request = new NextRequest(
      "http://localhost:3000/api/tournament-tv/streams",
      {
        method: "POST",
        headers: {
          origin: "http://192.168.0.10:3000",
          host: "192.168.0.10:3000",
        },
      },
    );

    expect(requestHasSameOrigin(request)).toBe(true);
  });

  it("uses the forwarded protocol while matching the external Host header", () => {
    const request = new NextRequest(
      "http://internal-server:3000/api/tournament-tv/streams",
      {
        method: "POST",
        headers: {
          origin: "https://tv.example.com",
          host: "tv.example.com",
          "x-forwarded-proto": "https",
        },
      },
    );

    expect(requestHasSameOrigin(request)).toBe(true);
  });

  it("still rejects a foreign Origin when the request uses a LAN Host header", () => {
    const request = new NextRequest(
      "http://localhost:3000/api/tournament-tv/streams",
      {
        method: "POST",
        headers: {
          origin: "https://attacker.test",
          host: "192.168.0.10:3000",
        },
      },
    );

    expect(requestHasSameOrigin(request)).toBe(false);
  });

  it("rejects cross-origin stream creation before touching the repository", async () => {
    const response = await createStream(
      makeRequest("POST", STREAM_PATH, snapshot, {
        origin: "https://attacker.test",
      }),
    );

    expect(response.status).toBe(403);
    expect(repository.createStream).not.toHaveBeenCalled();
    expect(repository.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("applies the create rate limit and rejects an oversized initial snapshot", async () => {
    repository.consumeRateLimit.mockResolvedValueOnce(false);
    const limited = await createStream(
      makeRequest("POST", STREAM_PATH, snapshot),
    );
    expect(limited.status).toBe(429);

    const oversized = await createStream(
      makeRequest("POST", STREAM_PATH, snapshot, {
        "content-length": String(256 * 1024 + 1),
      }),
    );
    expect(oversized.status).toBe(413);
    expect(repository.createStream).not.toHaveBeenCalled();
  });

  it("exchanges a valid viewer token for a narrowly scoped HttpOnly cookie", async () => {
    const response = await claimViewer(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/claim`,
        { viewerToken: VIEWER_TOKEN },
        { "x-real-ip": "203.0.113.9" },
      ),
      context,
    );

    expect(response.status).toBe(200);
    expect(repository.getViewerSnapshot).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(VIEWER_TOKEN),
    );
    const viewerCookie = response.cookies.get(`tv_viewer_${STREAM_ID}`);
    expect(viewerCookie?.httpOnly).toBe(true);
    expect(viewerCookie?.sameSite).toBe("strict");
    expect(viewerCookie?.path).toBe(`${STREAM_PATH}/${STREAM_ID}`);
  });

  it("does not issue a viewer cookie for an invalid, expired or revoked stream", async () => {
    repository.getViewerSnapshot.mockResolvedValueOnce({
      status: "unauthorized",
    });
    const denied = await claimViewer(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/claim`, {
        viewerToken: VIEWER_TOKEN,
      }),
      context,
    );
    expect(denied.status).toBe(401);

    repository.getViewerSnapshot.mockResolvedValueOnce({ status: "revoked" });
    const revoked = await claimViewer(
      makeRequest("POST", `${STREAM_PATH}/${STREAM_ID}/claim`, {
        viewerToken: VIEWER_TOKEN,
      }),
      context,
    );
    expect(revoked.status).toBe(410);
    expect(revoked.cookies.get(`tv_viewer_${STREAM_ID}`)).toBe(undefined);
  });

  it("allows an owner to claim a publisher lease and reports a busy lease distinctly", async () => {
    const acquired = await claimLease(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/lease`,
        { publisherLeaseToken: LEASE_TOKEN },
        ownerHeaders(),
      ),
      context,
    );
    expect(acquired.status).toBe(200);
    expect(repository.claimPublisherLease).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      hashTournamentTvCapabilityToken(LEASE_TOKEN),
    );

    repository.claimPublisherLease.mockResolvedValueOnce("busy");
    const busy = await claimLease(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/lease`,
        { publisherLeaseToken: LEASE_TOKEN },
        ownerHeaders(),
      ),
      context,
    );
    expect(busy.status).toBe(423);
    expect(busy.headers.get("retry-after")).toBe("45");
  });

  it("publishes only with the owner cookie and publisher lease header", async () => {
    const response = await publishSnapshot(
      makeRequest(
        "PUT",
        `${STREAM_PATH}/${STREAM_ID}/snapshot`,
        snapshot,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );

    expect(response.status).toBe(200);
    expect(repository.publishSnapshot).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      hashTournamentTvCapabilityToken(LEASE_TOKEN),
      snapshot,
      expect.any(Number),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "snapshot-publish",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(LEASE_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_SNAPSHOT_PUBLISH_RATE_LIMIT,
      },
    );

    const missingLease = await publishSnapshot(
      makeRequest(
        "PUT",
        `${STREAM_PATH}/${STREAM_ID}/snapshot`,
        snapshot,
        ownerHeaders(),
      ),
      context,
    );
    expect(missingLease.status).toBe(423);
  });

  it("returns 429 when an authorized publisher exceeds the snapshot publish budget", async () => {
    repository.publishSnapshot.mockResolvedValueOnce({
      status: "rate-limited",
    });

    const response = await publishSnapshot(
      makeRequest(
        "PUT",
        `${STREAM_PATH}/${STREAM_ID}/snapshot`,
        snapshot,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
  });

  it("maps stale snapshots and lost publisher leases to conflict responses", async () => {
    repository.publishSnapshot.mockResolvedValueOnce({ status: "stale" });
    const stale = await publishSnapshot(
      makeRequest(
        "PUT",
        `${STREAM_PATH}/${STREAM_ID}/snapshot`,
        snapshot,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(stale.status).toBe(409);

    repository.publishSnapshot.mockResolvedValueOnce({
      status: "lease-lost",
    });
    const leaseLost = await publishSnapshot(
      makeRequest(
        "PUT",
        `${STREAM_PATH}/${STREAM_ID}/snapshot`,
        snapshot,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(leaseLost.status).toBe(423);

    repository.publishSnapshot.mockResolvedValueOnce({
      status: "unauthorized",
    });
    const unauthorized = await publishSnapshot(
      makeRequest(
        "PUT",
        `${STREAM_PATH}/${STREAM_ID}/snapshot`,
        snapshot,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(unauthorized.status).toBe(401);
  });

  it("renews the owner cookie on heartbeat and returns 410 after expiry", async () => {
    const response = await heartbeat(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/heartbeat`,
        undefined,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );

    expect(response.status).toBe(200);
    expect(response.cookies.get(`tv_owner_${STREAM_ID}`)?.httpOnly).toBe(true);
    expect(repository.heartbeat).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      hashTournamentTvCapabilityToken(LEASE_TOKEN),
      expect.any(Number),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "publisher-heartbeat",
          `${STREAM_ID}:${hashTournamentTvCapabilityToken(LEASE_TOKEN)}`,
        ),
        limit: TOURNAMENT_TV_PUBLISHER_HEARTBEAT_RATE_LIMIT,
      },
    );

    repository.heartbeat.mockResolvedValueOnce("unauthorized");
    const unauthorized = await heartbeat(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/heartbeat`,
        undefined,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(unauthorized.status).toBe(401);

    repository.heartbeat.mockResolvedValueOnce("expired");
    const expired = await heartbeat(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/heartbeat`,
        undefined,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(expired.status).toBe(410);

    repository.heartbeat.mockResolvedValueOnce("rate-limited");
    const rateLimited = await heartbeat(
      makeRequest(
        "POST",
        `${STREAM_PATH}/${STREAM_ID}/heartbeat`,
        undefined,
        ownerHeaders(LEASE_TOKEN),
      ),
      context,
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get("Retry-After")).toBe("60");
  });

  it("returns the viewer snapshot with server time and heartbeat status", async () => {
    repository.getViewerSnapshot.mockResolvedValueOnce({
      status: "active",
      snapshot: createTournamentTvServerSnapshot(snapshot, 3, NOW),
      lastHeartbeatAt: Date.now() - 61_000,
    });

    const clientIp = "203.0.113.17";
    const response = await getViewerSnapshot(
      makeRequest("GET", `${STREAM_PATH}/${STREAM_ID}`, undefined, {
        ...viewerHeaders(),
        "x-vercel-forwarded-for": clientIp,
      }),
      context,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.serverNow).toEqual(expect.any(Number));
    expect(body.connectionStatus).toBe("offline");
    expect(body.snapshot.revision).toBe(3);
    expect(response.cookies.get(`tv_viewer_${STREAM_ID}`)?.httpOnly).toBe(true);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(repository.getViewerSnapshot).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(VIEWER_TOKEN),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "viewer-read",
          `${STREAM_ID}:${clientIp}`,
        ),
        limit: TOURNAMENT_TV_VIEWER_READ_RATE_LIMIT,
      },
    );
    expect(repository.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("returns 429 when an authenticated viewer exceeds the per-stream read budget", async () => {
    repository.getViewerSnapshot.mockResolvedValueOnce({
      status: "rate-limited",
    });

    const response = await getViewerSnapshot(
      makeRequest("GET", `${STREAM_PATH}/${STREAM_ID}`, undefined, {
        ...viewerHeaders(),
        "x-vercel-forwarded-for": "203.0.113.17",
      }),
      context,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(repository.getViewerSnapshot).toHaveBeenCalledTimes(1);
    expect(repository.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("revokes a stream and clears the current device capability cookies", async () => {
    const response = await revokeStream(
      makeRequest(
        "DELETE",
        `${STREAM_PATH}/${STREAM_ID}`,
        undefined,
        ownerHeaders(),
      ),
      context,
    );

    expect(response.status).toBe(204);
    expect(repository.revokeStream).toHaveBeenCalledWith(
      STREAM_ID,
      hashTournamentTvCapabilityToken(OWNER_TOKEN),
      expect.any(Number),
    );
    expect(response.cookies.get(`tv_owner_${STREAM_ID}`)?.maxAge).toBe(0);
    expect(response.cookies.get(`tv_viewer_${STREAM_ID}`)?.maxAge).toBe(0);
  });

  it("does not allow public clients to read snapshots or revoke a stream", async () => {
    const viewerDenied = await getViewerSnapshot(
      makeRequest("GET", `${STREAM_PATH}/${STREAM_ID}`),
      context,
    );
    const ownerDenied = await revokeStream(
      makeRequest("DELETE", `${STREAM_PATH}/${STREAM_ID}`),
      context,
    );

    expect(viewerDenied.status).toBe(401);
    expect(ownerDenied.status).toBe(401);
    expect(repository.getViewerSnapshot).not.toHaveBeenCalled();
    expect(repository.revokeStream).not.toHaveBeenCalled();
  });
});
