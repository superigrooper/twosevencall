import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import {
  DELETE as disconnectDevice,
  GET as getDevice,
} from "@/app/api/local/devices/[deviceId]/route";
import { POST as claimDevice } from "@/app/api/local/devices/claim/route";
import { POST as pollPairingRequest } from "@/app/api/local/devices/pairing-requests/[requestId]/route";
import { DELETE as revokeHostDevice } from "@/app/api/local/sessions/[id]/devices/[deviceId]/route";
import { PATCH as handlePairingRequest } from "@/app/api/local/sessions/[id]/devices/requests/[requestId]/route";
import { POST as createPairing } from "@/app/api/local/sessions/[id]/devices/pairings/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import {
  LOCAL_SERVER_DEVICE_SESSION_COOKIE,
  LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS,
} from "@/server/http/localServerHttp";
import {
  closeLocalServerRuntime,
  getLocalServerRuntime,
} from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";
import type { TournamentSession } from "@/types/tournament";

const temporaryDirectories: string[] = [];
const BOOTSTRAP_TOKEN = "a".repeat(43);
const SESSION_ID = "lan-claim-session";
const NOW = Date.now();

type RequestOptions = {
  method?: string;
  token?: string;
  cookieHeader?: string;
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

  if (options.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options.cookieHeader) {
    headers.set("cookie", options.cookieHeader);
  }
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
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-device-claim-"));
  temporaryDirectories.push(directory);
  return directory;
}

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "LAN device claim test",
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
  role: "viewer" | "remote",
): Promise<{ token: string; createdAt: number; expiresAt: number }> {
  const response = await createPairing(
    createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
      method: "POST",
      cookieHeader: `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${hostCookie}`,
      body: JSON.stringify({ role }),
    }),
    { params: Promise.resolve({ id: SESSION_ID }) },
  );
  expect(response.status).toBe(201);
  const payload = (await response.json()) as {
    pairing: { token: string; createdAt: number; expiresAt: number };
  };
  return payload.pairing;
}

async function claim(
  token: string,
  hostCookie: string,
  origin?: string,
) {
  const pendingResponse = await claimDevice(
    createRequest("/api/local/devices/claim", {
      method: "POST",
      ...(origin ? { origin } : {}),
      body: JSON.stringify({ token }),
    }),
  );

  if (pendingResponse.status !== 201) return pendingResponse;

  const pending = (await pendingResponse.json()) as {
    request: {
      requestId: string;
      deviceId: string;
      requestToken: string;
    };
  };
  expect(
    pendingResponse.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE),
  ).toBeUndefined();

  const approvalResponse = await handlePairingRequest(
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
  expect(approvalResponse.status).toBe(200);

  return pollPairingRequest(
    createRequest(
      `/api/local/devices/pairing-requests/${pending.request.requestId}`,
      {
        method: "POST",
        token: pending.request.requestToken,
      },
    ),
    { params: Promise.resolve({ requestId: pending.request.requestId }) },
  );
}

function deviceCookieHeader(value: string): string {
  return `${LOCAL_SERVER_DEVICE_SESSION_COOKIE}=${value}`;
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server LAN device claim API", () => {
  it("authenticates a device only after host approval and issues a scoped HttpOnly cookie", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const invitation = await createInvitation(hostCookie, "viewer");

    const crossOrigin = await claim(
      invitation.token,
      hostCookie,
      "http://attacker.example",
    );
    expect(crossOrigin.status).toBe(403);

    const response = await claim(invitation.token, hostCookie);
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const payload = (await response.json()) as {
      device: {
        deviceId: string;
        sessionId: string;
        role: string;
        expiresAt: number;
      };
    };
    expect(payload.device).toMatchObject({
      deviceId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      ),
      sessionId: SESSION_ID,
      role: "viewer",
      expiresAt: expect.any(Number),
    });

    const deviceToken = response.cookies.get(
      LOCAL_SERVER_DEVICE_SESSION_COOKIE,
    )?.value;
    expect(deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie.toLowerCase()).toContain("samesite=strict");
    expect(setCookie).toContain(
      `Path=/api/local/devices/${payload.device.deviceId}`,
    );
    expect(setCookie).toContain(
      `Max-Age=${LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS}`,
    );
    expect(JSON.stringify(payload)).not.toContain(deviceToken);
    expect(JSON.stringify(payload)).not.toContain("tokenHash");

    const missingCookie = await getDevice(
      createRequest(`/api/local/devices/${payload.device.deviceId}`),
      { params: Promise.resolve({ deviceId: payload.device.deviceId }) },
    );
    expect(missingCookie.status).toBe(401);

    const authenticated = await getDevice(
      createRequest(`/api/local/devices/${payload.device.deviceId}`, {
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      { params: Promise.resolve({ deviceId: payload.device.deviceId }) },
    );
    expect(authenticated.status).toBe(200);
    await expect(authenticated.json()).resolves.toMatchObject({
      device: {
        deviceId: payload.device.deviceId,
        sessionId: SESSION_ID,
        role: "viewer",
        expiresAt: payload.device.expiresAt,
        lastSeenAt: expect.any(Number),
      },
    });

    const replay = await claim(invitation.token, hostCookie);
    expect(replay.status).toBe(400);

    vi.spyOn(Date, "now").mockReturnValue(payload.device.expiresAt + 1);
    const expiredDevice = await getDevice(
      createRequest(`/api/local/devices/${payload.device.deviceId}`, {
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      { params: Promise.resolve({ deviceId: payload.device.deviceId }) },
    );
    expect(expiredDevice.status).toBe(401);
  });

  it("supports self-disconnect and clears only this device cookie path", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const invitation = await createInvitation(hostCookie, "viewer");
    const claimed = await claim(invitation.token, hostCookie);
    expect(claimed.status).toBe(201);

    const payload = (await claimed.json()) as {
      device: { deviceId: string };
    };
    const deviceToken = claimed.cookies.get(
      LOCAL_SERVER_DEVICE_SESSION_COOKIE,
    )?.value;
    const context = {
      params: Promise.resolve({ deviceId: payload.device.deviceId }),
    };
    const path = `/api/local/devices/${payload.device.deviceId}`;

    const crossOrigin = await disconnectDevice(
      createRequest(path, {
        method: "DELETE",
        origin: "http://attacker.example",
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      context,
    );
    expect(crossOrigin.status).toBe(403);

    const disconnected = await disconnectDevice(
      createRequest(path, {
        method: "DELETE",
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      context,
    );
    expect(disconnected.status).toBe(200);
    await expect(disconnected.json()).resolves.toEqual({
      revoked: true,
      deviceId: payload.device.deviceId,
    });
    const clearCookie = disconnected.headers.get("set-cookie") ?? "";
    expect(clearCookie).toContain("Max-Age=0");
    expect(clearCookie).toContain(
      `Path=/api/local/devices/${payload.device.deviceId}`,
    );

    const afterDisconnect = await getDevice(
      createRequest(path, {
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      context,
    );
    expect(afterDisconnect.status).toBe(401);
  });

  it("preserves an unused Remote invitation while another remote device is active", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    const runtime = getLocalServerRuntime();
    await runtime?.repository.create(createSession());
    const firstInvitation = await createInvitation(hostCookie, "remote");
    const secondInvitation = await createInvitation(hostCookie, "remote");

    const firstClaim = await claim(firstInvitation.token, hostCookie);
    expect(firstClaim.status).toBe(201);
    const firstPayload = (await firstClaim.json()) as {
      device: { deviceId: string };
    };
    const firstToken = firstClaim.cookies.get(
      LOCAL_SERVER_DEVICE_SESSION_COOKIE,
    )?.value;

    const busy = await claim(secondInvitation.token, hostCookie);
    expect(busy.status).toBe(409);
    await expect(busy.json()).resolves.toMatchObject({
      error: "remote_already_connected",
    });

    const hostRevocation = await revokeHostDevice(
      createRequest(
        `/api/local/sessions/${SESSION_ID}/devices/${firstPayload.device.deviceId}`,
        {
          method: "DELETE",
          cookieHeader: `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${hostCookie}`,
        },
      ),
      {
        params: Promise.resolve({
          id: SESSION_ID,
          deviceId: firstPayload.device.deviceId,
        }),
      },
    );
    expect(hostRevocation.status).toBe(200);

    const disconnected = await getDevice(
      createRequest(`/api/local/devices/${firstPayload.device.deviceId}`, {
        cookieHeader: deviceCookieHeader(firstToken as string),
      }),
      {
        params: Promise.resolve({
          deviceId: firstPayload.device.deviceId,
        }),
      },
    );
    expect(disconnected.status).toBe(401);

    const secondClaim = await claim(secondInvitation.token, hostCookie);
    expect(secondClaim.status).toBe(201);
    await expect(secondClaim.json()).resolves.toMatchObject({
      device: { role: "remote", sessionId: SESSION_ID },
    });
  });

  it("rejects malformed, replayed and expired invitations", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());

    const malformed = await claim("not-a-valid-token", hostCookie);
    expect(malformed.status).toBe(400);

    const extraFields = await claimDevice(
      createRequest("/api/local/devices/claim", {
        method: "POST",
        body: JSON.stringify({
          token: "a".repeat(43),
          deviceId: "caller-controlled",
        }),
      }),
    );
    expect(extraFields.status).toBe(400);

    const invitation = await createInvitation(hostCookie, "viewer");
    vi.spyOn(Date, "now").mockReturnValue(invitation.expiresAt + 1);
    const expired = await claim(invitation.token, hostCookie);
    expect(expired.status).toBe(410);
    await expect(expired.json()).resolves.toMatchObject({
      error: "pairing_expired",
    });
  });
});
