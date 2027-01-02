import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { GET as streamDevice } from "@/app/api/local/devices/[deviceId]/stream/route";
import { POST as claimDevice } from "@/app/api/local/devices/claim/route";
import { POST as pollPairingRequest } from "@/app/api/local/devices/pairing-requests/[requestId]/route";
import { POST as createPairing } from "@/app/api/local/sessions/[id]/devices/pairings/route";
import { PATCH as handlePairingRequest } from "@/app/api/local/sessions/[id]/devices/requests/[requestId]/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { LOCAL_SERVER_DEVICE_SESSION_COOKIE } from "@/server/http/localServerHttp";
import {
  closeLocalServerRuntime,
  getLocalServerRuntime,
} from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";
import type { TournamentSession } from "@/types/tournament";
import { LOCAL_DEVICE_STREAM_HEARTBEAT_MS } from "./route";

const temporaryDirectories: string[] = [];
const BOOTSTRAP_TOKEN = "b".repeat(43);
const SESSION_ID = "lan-device-stream-session";
const NOW = Date.now();

type RequestOptions = {
  method?: string;
  token?: string;
  cookieHeader?: string;
  origin?: string;
  body?: string;
  signal?: AbortSignal;
};

function createRequest(
  path: string,
  options: RequestOptions = {},
): NextRequest {
  const host = "127.0.0.1:3000";
  const headers = new Headers({
    host,
    origin: options.origin ?? `http://${host}`,
  });

  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.cookieHeader) headers.set("cookie", options.cookieHeader);
  if (options.body !== undefined)
    headers.set("content-type", "application/json");

  return new NextRequest(`http://${host}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body !== undefined ? { body: options.body } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-device-stream-"));
  temporaryDirectories.push(directory);
  return directory;
}

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "LAN device stream test",
    status: "running",
    settings: createDefaultTournamentSettings(),
    participants: [],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: true,
      updatedAt: NOW,
    },
    events: [],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: NOW,
    completedAt: null,
  };
}

async function bootstrapHost(): Promise<string> {
  const response = await bootstrap(
    createRequest("/api/local/auth/bootstrap", {
      method: "POST",
      token: BOOTSTRAP_TOKEN,
    }),
  );

  expect(response.status).toBe(200);
  const cookie = response.cookies.get(LOCAL_SERVER_HOST_SESSION_COOKIE)?.value;
  expect(cookie).toBeTruthy();
  return cookie as string;
}

async function createInvitation(hostCookie: string): Promise<string> {
  const response = await createPairing(
    createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
      method: "POST",
      cookieHeader: `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${hostCookie}`,
      body: JSON.stringify({ role: "viewer" }),
    }),
    { params: Promise.resolve({ id: SESSION_ID }) },
  );

  expect(response.status).toBe(201);
  const payload = (await response.json()) as {
    pairing: { token: string };
  };
  return payload.pairing.token;
}

async function createConnectedViewer() {
  const dataDirectory = createTemporaryDirectory();
  vi.stubEnv("TWOSEVENCALL_MODE", "local");
  vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
  vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

  const hostCookie = await bootstrapHost();
  const runtime = getLocalServerRuntime();
  if (!runtime) throw new Error("Local server runtime was not created.");

  await runtime.repository.create(createSession());
  const invitation = await createInvitation(hostCookie);
  const claimed = await claimDevice(
    createRequest("/api/local/devices/claim", {
      method: "POST",
      body: JSON.stringify({ token: invitation }),
    }),
  );

  expect(claimed.status).toBe(201);
  const pending = (await claimed.json()) as {
    request: {
      requestId: string;
      deviceId: string;
      requestToken: string;
    };
  };
  expect(
    claimed.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE),
  ).toBeUndefined();

  const approval = await handlePairingRequest(
    createRequest(
      `/api/local/sessions/${SESSION_ID}/devices/requests/${pending.request.requestId}`,
      {
        method: "PATCH",
        cookieHeader: `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${hostCookie}`,
        body: JSON.stringify({ action: "approve" }),
      },
    ),
    {
      params: Promise.resolve({
        id: SESSION_ID,
        requestId: pending.request.requestId,
      }),
    },
  );
  expect(approval.status).toBe(200);

  const approved = await pollPairingRequest(
    createRequest(
      `/api/local/devices/pairing-requests/${pending.request.requestId}`,
      {
        method: "POST",
        token: pending.request.requestToken,
      },
    ),
    { params: Promise.resolve({ requestId: pending.request.requestId }) },
  );
  expect(approved.status).toBe(200);
  const payload = (await approved.json()) as {
    device: { deviceId: string; sessionId: string; role: string };
  };
  const token = approved.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE)?.value;
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

  return {
    runtime,
    hostCookie,
    deviceId: payload.device.deviceId,
    sessionId: payload.device.sessionId,
    deviceToken: token as string,
  };
}

async function claimAdditionalViewer(hostCookie: string) {
  const invitation = await createInvitation(hostCookie);
  const claimed = await claimDevice(
    createRequest("/api/local/devices/claim", {
      method: "POST",
      body: JSON.stringify({ token: invitation }),
    }),
  );

  expect(claimed.status).toBe(201);
  const pending = (await claimed.json()) as {
    request: {
      requestId: string;
      deviceId: string;
      requestToken: string;
    };
  };

  const approval = await handlePairingRequest(
    createRequest(
      `/api/local/sessions/${SESSION_ID}/devices/requests/${pending.request.requestId}`,
      {
        method: "PATCH",
        cookieHeader: `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${hostCookie}`,
        body: JSON.stringify({ action: "approve" }),
      },
    ),
    {
      params: Promise.resolve({
        id: SESSION_ID,
        requestId: pending.request.requestId,
      }),
    },
  );
  expect(approval.status).toBe(200);

  const approved = await pollPairingRequest(
    createRequest(
      `/api/local/devices/pairing-requests/${pending.request.requestId}`,
      {
        method: "POST",
        token: pending.request.requestToken,
      },
    ),
    { params: Promise.resolve({ requestId: pending.request.requestId }) },
  );
  expect(approved.status).toBe(200);
  const payload = (await approved.json()) as {
    device: { deviceId: string; sessionId: string; role: string };
  };
  const token = approved.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE)?.value;
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

  return {
    deviceId: payload.device.deviceId,
    deviceToken: token as string,
  };
}

function deviceCookieHeader(token: string): string {
  return `${LOCAL_SERVER_DEVICE_SESSION_COOKIE}=${token}`;
}

async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<string> {
  const result = await reader.read();
  expect(result.done).toBe(false);
  return new TextDecoder().decode(result.value);
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server LAN device event stream", () => {
  it("sends a minimal initial snapshot and committed revision updates", async () => {
    const device = await createConnectedViewer();
    const path = `/api/local/devices/${device.deviceId}/stream`;
    const context = {
      params: Promise.resolve({ deviceId: device.deviceId }),
    };

    const unauthorized = await streamDevice(createRequest(path), context);
    expect(unauthorized.status).toBe(401);

    const response = await streamDevice(
      createRequest(path, {
        cookieHeader: deviceCookieHeader(device.deviceToken),
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-accel-buffering")).toBe("no");

    const reader = response.body?.getReader();
    if (!reader) throw new Error("The device stream has no response body.");

    try {
      const initialEvent = await readChunk(reader);
      expect(initialEvent).toContain("id: 0\nevent: snapshot\n");
      const initialPayload = JSON.parse(
        initialEvent.match(/^data: (.+)$/m)?.[1] ?? "{}",
      ) as {
        revision: number;
        snapshot: {
          schemaVersion: number;
          tournament: { name: string };
        };
      };
      expect(initialPayload).toMatchObject({
        revision: 0,
        snapshot: {
          schemaVersion: 1,
          tournament: {
            name: "LAN device stream test",
          },
        },
      });
      expect(initialEvent).not.toContain("format");
      expect(initialEvent).not.toContain("events");

      const result = await device.runtime.commandService.execute({
        sessionId: device.sessionId,
        commandId: "cmd_0123456789abcdef",
        expectedRevision: 0,
        command: { type: "timer.resume" },
        actor: {
          id: "local-host",
          role: "host",
          actorName: "Test host",
          deviceId: "local-host",
          deviceLabel: "Local manager",
        },
      });

      expect(result.status).toBe("applied");

      const updatedEvent = await readChunk(reader);
      expect(updatedEvent).toContain("id: 1\nevent: snapshot\n");
      expect(updatedEvent).toContain('"revision":1');
      expect(updatedEvent).toContain('"isPaused":false');
    } finally {
      await reader.cancel();
    }
  });

  it("delivers revisions to multiple viewers independently and sends a fresh snapshot after reconnect", async () => {
    const firstViewer = await createConnectedViewer();
    const secondViewer = await claimAdditionalViewer(firstViewer.hostCookie);
    const firstPath = `/api/local/devices/${firstViewer.deviceId}/stream`;
    const secondPath = `/api/local/devices/${secondViewer.deviceId}/stream`;

    const firstResponse = await streamDevice(
      createRequest(firstPath, {
        cookieHeader: deviceCookieHeader(firstViewer.deviceToken),
      }),
      { params: Promise.resolve({ deviceId: firstViewer.deviceId }) },
    );
    const secondResponse = await streamDevice(
      createRequest(secondPath, {
        cookieHeader: deviceCookieHeader(secondViewer.deviceToken),
      }),
      { params: Promise.resolve({ deviceId: secondViewer.deviceId }) },
    );

    expect(firstResponse.status).toBe(200);
    expect(secondResponse.status).toBe(200);

    const firstReader = firstResponse.body?.getReader();
    const secondReader = secondResponse.body?.getReader();
    if (!firstReader || !secondReader) {
      throw new Error("Both viewer streams must have response bodies.");
    }

    let reconnectedReader: ReadableStreamDefaultReader<Uint8Array> | null =
      null;

    try {
      const firstInitial = await readChunk(firstReader);
      const secondInitial = await readChunk(secondReader);
      expect(firstInitial).toContain("id: 0\nevent: snapshot\n");
      expect(secondInitial).toContain("id: 0\nevent: snapshot\n");

      const resumed = await firstViewer.runtime.commandService.execute({
        sessionId: firstViewer.sessionId,
        commandId: "stream-command-0001",
        expectedRevision: 0,
        command: { type: "timer.resume" },
        actor: {
          id: "local-host",
          role: "host",
          actorName: "Test host",
          deviceId: "local-host",
          deviceLabel: "Local manager",
        },
      });
      expect(resumed.status).toBe("applied");

      const firstUpdate = await readChunk(firstReader);
      const secondUpdate = await readChunk(secondReader);
      expect(firstUpdate).toContain("id: 1\nevent: snapshot\n");
      expect(secondUpdate).toContain("id: 1\nevent: snapshot\n");
      expect(firstUpdate).toContain('"isPaused":false');
      expect(secondUpdate).toContain('"isPaused":false');

      await firstReader.cancel();

      const paused = await firstViewer.runtime.commandService.execute({
        sessionId: firstViewer.sessionId,
        commandId: "stream-command-0002",
        expectedRevision: 1,
        command: { type: "timer.pause" },
        actor: {
          id: "local-host",
          role: "host",
          actorName: "Test host",
          deviceId: "local-host",
          deviceLabel: "Local manager",
        },
      });
      expect(paused.status).toBe("applied");

      const secondUpdateAfterDisconnect = await readChunk(secondReader);
      expect(secondUpdateAfterDisconnect).toContain("id: 2\nevent: snapshot\n");
      expect(secondUpdateAfterDisconnect).toContain('"isPaused":true');

      const reconnectResponse = await streamDevice(
        createRequest(firstPath, {
          cookieHeader: deviceCookieHeader(firstViewer.deviceToken),
        }),
        { params: Promise.resolve({ deviceId: firstViewer.deviceId }) },
      );
      expect(reconnectResponse.status).toBe(200);
      reconnectedReader = reconnectResponse.body?.getReader() ?? null;
      if (!reconnectedReader) {
        throw new Error("The reconnected viewer stream has no response body.");
      }

      const reconnectSnapshot = await readChunk(reconnectedReader);
      expect(reconnectSnapshot).toContain("id: 2\nevent: snapshot\n");
      expect(reconnectSnapshot).toContain('"isPaused":true');
      expect(reconnectSnapshot).toContain('"revision":2');
    } finally {
      await firstReader.cancel().catch(() => undefined);
      await secondReader.cancel().catch(() => undefined);
      await reconnectedReader?.cancel().catch(() => undefined);
    }
  });

  it("sends an observable heartbeat after revalidating device access", async () => {
    vi.useFakeTimers();
    const device = await createConnectedViewer();
    const path = `/api/local/devices/${device.deviceId}/stream`;
    const response = await streamDevice(
      createRequest(path, {
        cookieHeader: deviceCookieHeader(device.deviceToken),
      }),
      {
        params: Promise.resolve({ deviceId: device.deviceId }),
      },
    );

    expect(response.status).toBe(200);
    const reader = response.body?.getReader();
    if (!reader) throw new Error("The device stream has no response body.");

    try {
      const initialEvent = await readChunk(reader);
      expect(initialEvent).toContain("event: snapshot\n");

      await vi.advanceTimersByTimeAsync(LOCAL_DEVICE_STREAM_HEARTBEAT_MS);
      const heartbeatEvent = await readChunk(reader);
      expect(heartbeatEvent).toContain("event: heartbeat\n");
      expect(heartbeatEvent).toContain('"serverNow":');
    } finally {
      await reader.cancel();
    }
  });

  it("ends the stream promptly after the device session is revoked", async () => {
    vi.useFakeTimers();
    const device = await createConnectedViewer();
    const path = `/api/local/devices/${device.deviceId}/stream`;
    const response = await streamDevice(
      createRequest(path, {
        cookieHeader: deviceCookieHeader(device.deviceToken),
      }),
      {
        params: Promise.resolve({ deviceId: device.deviceId }),
      },
    );

    expect(response.status).toBe(200);
    const reader = response.body?.getReader();
    if (!reader) throw new Error("The device stream has no response body.");

    try {
      const initialEvent = await readChunk(reader);
      expect(initialEvent).toContain("event: snapshot\n");

      const revoked =
        await device.runtime.deviceAccessRepository.revokeDeviceSession(
          device.sessionId,
          device.deviceId,
          Date.now(),
        );
      expect(revoked).toBe(true);

      await vi.advanceTimersByTimeAsync(LOCAL_DEVICE_STREAM_HEARTBEAT_MS);
      const revokedEvent = await readChunk(reader);
      expect(revokedEvent).toContain("event: access-revoked\n");
      expect((await reader.read()).done).toBe(true);
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  });
});
