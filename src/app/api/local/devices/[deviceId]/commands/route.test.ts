import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { POST as postRemoteCommand } from "@/app/api/local/devices/[deviceId]/commands/route";
import { POST as claimDevice } from "@/app/api/local/devices/claim/route";
import { POST as pollPairingRequest } from "@/app/api/local/devices/pairing-requests/[requestId]/route";
import { PATCH as handlePairingRequest } from "@/app/api/local/sessions/[id]/devices/requests/[requestId]/route";
import { POST as createPairing } from "@/app/api/local/sessions/[id]/devices/pairings/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { LOCAL_SERVER_DEVICE_SESSION_COOKIE } from "@/server/http/localServerHttp";
import type { LocalDeviceRole } from "@/server/ports/localDeviceAccessRepository";
import {
  closeLocalServerRuntime,
  getLocalServerRuntime,
} from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";
import type { TournamentSession } from "@/types/tournament";

const temporaryDirectories: string[] = [];
const BOOTSTRAP_TOKEN = "a".repeat(43);
const SESSION_ID = "remote-command-session";
const NOW = Date.now();

type RequestOptions = {
  method?: string;
  token?: string;
  hostCookie?: string;
  deviceCookie?: string;
  origin?: string;
  body?: string;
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
  const cookies: string[] = [];
  if (options.hostCookie) {
    cookies.push(`${LOCAL_SERVER_HOST_SESSION_COOKIE}=${options.hostCookie}`);
  }
  if (options.deviceCookie) {
    cookies.push(
      `${LOCAL_SERVER_DEVICE_SESSION_COOKIE}=${options.deviceCookie}`,
    );
  }
  if (cookies.length > 0) headers.set("cookie", cookies.join("; "));
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  return new NextRequest(`http://${host}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body !== undefined ? { body: options.body } : {}),
  });
}

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-remote-command-"));
  temporaryDirectories.push(directory);
  return directory;
}

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "Local Remote command test",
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

async function createInvitation(
  hostCookie: string,
  role: LocalDeviceRole,
): Promise<string> {
  const response = await createPairing(
    createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
      method: "POST",
      hostCookie,
      body: JSON.stringify({ role }),
    }),
    { params: Promise.resolve({ id: SESSION_ID }) },
  );
  expect(response.status).toBe(201);
  const payload = (await response.json()) as { pairing: { token: string } };
  return payload.pairing.token;
}

async function claimDeviceInvitation(
  hostCookie: string,
  role: LocalDeviceRole,
): Promise<{ deviceId: string; cookie: string }> {
  const token = await createInvitation(hostCookie, role);
  const response = await claimDevice(
    createRequest("/api/local/devices/claim", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  );
  expect(response.status).toBe(201);
  const payload = (await response.json()) as {
    request: {
      requestId: string;
      deviceId: string;
      requestToken: string;
      role: LocalDeviceRole;
    };
  };
  expect(payload.request.role).toBe(role);
  expect(
    response.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE),
  ).toBeUndefined();

  const approval = await handlePairingRequest(
    createRequest(
      `/api/local/sessions/${SESSION_ID}/devices/requests/${payload.request.requestId}`,
      {
        method: "PATCH",
        hostCookie,
        body: JSON.stringify({ action: "approve" }),
      },
    ),
    {
      params: Promise.resolve({
        id: SESSION_ID,
        requestId: payload.request.requestId,
      }),
    },
  );
  expect(approval.status).toBe(200);

  const approved = await pollPairingRequest(
    createRequest(
      `/api/local/devices/pairing-requests/${payload.request.requestId}`,
      {
        method: "POST",
        token: payload.request.requestToken,
      },
    ),
    { params: Promise.resolve({ requestId: payload.request.requestId }) },
  );
  expect(approved.status).toBe(200);
  const approvedPayload = (await approved.json()) as {
    device: { deviceId: string; role: LocalDeviceRole };
  };
  const cookie = approved.cookies.get(
    LOCAL_SERVER_DEVICE_SESSION_COOKIE,
  )?.value;
  expect(approvedPayload.device.role).toBe(role);
  expect(cookie).toBeTruthy();
  return {
    deviceId: approvedPayload.device.deviceId,
    cookie: cookie as string,
  };
}

async function setupRemote() {
  const directory = createTemporaryDirectory();
  vi.stubEnv("TWOSEVENCALL_MODE", "local");
  vi.stubEnv("TWOSEVENCALL_DATA_DIR", directory);
  vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

  const hostCookie = await bootstrapHost();
  const runtime = getLocalServerRuntime();
  if (!runtime) throw new Error("Local server runtime is not available.");
  await runtime.repository.create(createSession());
  const remote = await claimDeviceInvitation(hostCookie, "remote");
  return { remote, runtime };
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.unstubAllEnvs();
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local Remote command endpoint", () => {
  it("applies a command once and returns the stored receipt for an exact retry", async () => {
    const { remote, runtime } = await setupRemote();
    const command = {
      commandId: "remote-command-0001",
      expectedRevision: 0,
      command: { type: "timer.resume" },
    };
    const request = () =>
      postRemoteCommand(
        createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
          method: "POST",
          deviceCookie: remote.cookie,
          body: JSON.stringify(command),
        }),
        { params: Promise.resolve({ deviceId: remote.deviceId }) },
      );

    const first = await request();
    expect(first.status).toBe(200);
    const firstPayload = await first.json();
    expect(firstPayload).toMatchObject({
      status: "applied",
      current: { revision: 1, snapshot: { timer: { isPaused: false } } },
      receipt: { commandId: command.commandId, status: "applied", revision: 1 },
    });
    expect(firstPayload.current).not.toHaveProperty("session");

    const retry = await request();
    expect(retry.status).toBe(200);
    await expect(retry.json()).resolves.toMatchObject({
      status: "duplicate",
      current: { revision: 1 },
      receipt: { commandId: command.commandId, status: "applied", revision: 1 },
    });

    const stored = await runtime.repository.get(SESSION_ID);
    expect(stored?.revision).toBe(1);

    const reusedId = await postRemoteCommand(
      createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
        method: "POST",
        deviceCookie: remote.cookie,
        body: JSON.stringify({
          ...command,
          command: { type: "timer.pause" },
        }),
      }),
      { params: Promise.resolve({ deviceId: remote.deviceId }) },
    );
    expect(reusedId.status).toBe(409);
    await expect(reusedId.json()).resolves.toMatchObject({
      error: "idempotency_key_reuse",
    });
  });

  it("rejects Viewer devices and Host-only commands", async () => {
    const directory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", directory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);
    const hostCookie = await bootstrapHost();
    const runtime = getLocalServerRuntime();
    if (!runtime) throw new Error("Local server runtime is not available.");
    await runtime.repository.create(createSession());

    const viewer = await claimDeviceInvitation(hostCookie, "viewer");
    const viewerCommand = await postRemoteCommand(
      createRequest(`/api/local/devices/${viewer.deviceId}/commands`, {
        method: "POST",
        deviceCookie: viewer.cookie,
        body: JSON.stringify({
          commandId: "remote-command-0002",
          expectedRevision: 0,
          command: { type: "timer.pause" },
        }),
      }),
      { params: Promise.resolve({ deviceId: viewer.deviceId }) },
    );
    expect(viewerCommand.status).toBe(403);
    await expect(viewerCommand.json()).resolves.toMatchObject({
      error: "remote_role_required",
    });

    const remote = await claimDeviceInvitation(hostCookie, "remote");
    const hostCommand = await postRemoteCommand(
      createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
        method: "POST",
        deviceCookie: remote.cookie,
        body: JSON.stringify({
          commandId: "remote-command-0003",
          expectedRevision: 0,
          command: { type: "timer.sync" },
        }),
      }),
      { params: Promise.resolve({ deviceId: remote.deviceId }) },
    );
    expect(hostCommand.status).toBe(400);
    await expect(hostCommand.json()).resolves.toMatchObject({
      error: "invalid_remote_command",
    });
  });

  it("rejects cross-origin requests and stale revisions", async () => {
    const { remote } = await setupRemote();
    const crossOrigin = await postRemoteCommand(
      createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
        method: "POST",
        deviceCookie: remote.cookie,
        origin: "http://attacker.example",
        body: JSON.stringify({
          commandId: "remote-command-0004",
          expectedRevision: 0,
          command: { type: "timer.resume" },
        }),
      }),
      { params: Promise.resolve({ deviceId: remote.deviceId }) },
    );
    expect(crossOrigin.status).toBe(403);

    const stale = await postRemoteCommand(
      createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
        method: "POST",
        deviceCookie: remote.cookie,
        body: JSON.stringify({
          commandId: "remote-command-0005",
          expectedRevision: 1,
          command: { type: "timer.resume" },
        }),
      }),
      { params: Promise.resolve({ deviceId: remote.deviceId }) },
    );
    expect(stale.status).toBe(409);
    await expect(stale.json()).resolves.toMatchObject({
      error: "revision_conflict",
      current: { revision: 0 },
    });
  });
});
