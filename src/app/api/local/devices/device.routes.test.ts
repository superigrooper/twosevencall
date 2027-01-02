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
import { POST as pollPairingStatus } from "@/app/api/local/devices/claim/status/route";
import { DELETE as revokeHostDevice } from "@/app/api/local/sessions/[id]/devices/[deviceId]/route";
import { POST as createPairing } from "@/app/api/local/sessions/[id]/devices/pairings/route";
import {
  POST as decidePairingRequest,
  GET as listPairingRequests,
} from "@/app/api/local/sessions/[id]/devices/requests/route";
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
let claimSequence = 0;

type RequestOptions = {
  method?: string;
  token?: string;
  cookieHeader?: string;
  origin?: string;
  body?: string;
};

type DeviceClaim = {
  response: Response;
  requestToken: string;
  deviceToken: string;
};

function createRequest(
  path: string,
  options: RequestOptions = {},
): NextRequest {
  const host = "127.0.0.1:3000";
  const headers = new Headers({
    host,
    origin: options.origin ?? "http://" + host,
  });

  if (options.token) {
    headers.set("authorization", "Bearer " + options.token);
  }
  if (options.cookieHeader) {
    headers.set("cookie", options.cookieHeader);
  }
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  return new NextRequest("http://" + host + path, {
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
    createRequest("/api/local/sessions/" + SESSION_ID + "/devices/pairings", {
      method: "POST",
      cookieHeader: LOCAL_SERVER_HOST_SESSION_COOKIE + "=" + hostCookie,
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

async function startClaim(
  token: string,
  origin?: string,
): Promise<DeviceClaim> {
  const sequence = claimSequence++;
  const requestToken = String.fromCharCode(98 + sequence).repeat(43);
  const deviceToken = String.fromCharCode(120 - sequence).repeat(43);
  const response = await claimDevice(
    createRequest("/api/local/devices/claim", {
      method: "POST",
      ...(origin ? { origin } : {}),
      body: JSON.stringify({ token, requestToken, deviceToken }),
    }),
  );
  return { response, requestToken, deviceToken };
}

async function readPairingStatus(claim: DeviceClaim): Promise<Response> {
  return pollPairingStatus(
    createRequest("/api/local/devices/claim/status", {
      method: "POST",
      body: JSON.stringify({
        requestToken: claim.requestToken,
        deviceToken: claim.deviceToken,
      }),
    }),
  );
}

async function getPendingRequests(hostCookie: string) {
  return listPairingRequests(
    createRequest("/api/local/sessions/" + SESSION_ID + "/devices/requests", {
      cookieHeader: LOCAL_SERVER_HOST_SESSION_COOKIE + "=" + hostCookie,
    }),
    { params: Promise.resolve({ id: SESSION_ID }) },
  );
}

async function decideRequest(
  hostCookie: string,
  requestId: string,
  decision: "approve" | "reject",
) {
  return decidePairingRequest(
    createRequest("/api/local/sessions/" + SESSION_ID + "/devices/requests", {
      method: "POST",
      cookieHeader: LOCAL_SERVER_HOST_SESSION_COOKIE + "=" + hostCookie,
      body: JSON.stringify({ requestId, decision }),
    }),
    { params: Promise.resolve({ id: SESSION_ID }) },
  );
}

function deviceCookieHeader(value: string): string {
  return LOCAL_SERVER_DEVICE_SESSION_COOKIE + "=" + value;
}

function readDeviceCookie(response: Response): string | undefined {
  const cookie = response.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
  const prefix = LOCAL_SERVER_DEVICE_SESSION_COOKIE + "=";
  return cookie.startsWith(prefix) ? cookie.slice(prefix.length) : undefined;
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  claimSequence = 0;

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server LAN device claim API", () => {
  it("does not grant access until the Host approves the matching confirmation code", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const invitation = await createInvitation(hostCookie, "viewer");

    const crossOrigin = await startClaim(
      invitation.token,
      "http://attacker.example",
    );
    expect(crossOrigin.response.status).toBe(403);

    const claim = await startClaim(invitation.token);
    expect(claim.response.status).toBe(202);
    expect(claim.response.headers.get("cache-control")).toContain("no-store");
    expect(claim.response.headers.get("set-cookie")).toBeNull();
    const pendingPayload = (await claim.response.json()) as {
      request: {
        role: string;
        confirmationCode: string;
        expiresAt: number;
        status: string;
      };
    };
    expect(pendingPayload.request).toMatchObject({
      role: "viewer",
      confirmationCode: expect.stringMatching(/^\d{6}$/),
      status: "pending",
      expiresAt: expect.any(Number),
    });

    const parallelScan = await startClaim(invitation.token);
    expect(parallelScan.response.status).toBe(409);
    await expect(parallelScan.response.json()).resolves.toMatchObject({
      error: "pairing_request_pending",
    });

    const noAccessYet = await readPairingStatus(claim);
    expect(noAccessYet.status).toBe(202);
    await expect(noAccessYet.json()).resolves.toMatchObject({
      status: "pending",
    });
    expect(noAccessYet.headers.get("set-cookie")).toBeNull();

    const pendingList = await getPendingRequests(hostCookie);
    expect(pendingList.status).toBe(200);
    const pendingBody = (await pendingList.json()) as {
      requests: Array<{
        requestId: string;
        role: string;
        confirmationCode: string;
      }>;
    };
    expect(pendingBody.requests).toHaveLength(1);
    expect(pendingBody.requests[0]).toMatchObject({
      role: "viewer",
      confirmationCode: pendingPayload.request.confirmationCode,
    });
    expect(JSON.stringify(pendingBody)).not.toContain(claim.requestToken);
    expect(JSON.stringify(pendingBody)).not.toContain(claim.deviceToken);

    const unauthenticatedDecision = await decidePairingRequest(
      createRequest("/api/local/sessions/" + SESSION_ID + "/devices/requests", {
        method: "POST",
        body: JSON.stringify({
          requestId: pendingBody.requests[0]?.requestId,
          decision: "approve",
        }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(unauthenticatedDecision.status).toBe(401);

    const approval = await decideRequest(
      hostCookie,
      pendingBody.requests[0]!.requestId,
      "approve",
    );
    expect(approval.status).toBe(200);
    await expect(approval.json()).resolves.toMatchObject({
      status: "approved",
      device: { role: "viewer" },
    });

    const completed = await readPairingStatus(claim);
    expect(completed.status).toBe(200);
    const payload = (await completed.json()) as {
      status: string;
      device: {
        deviceId: string;
        sessionId: string;
        role: string;
        expiresAt: number;
      };
    };
    expect(payload).toMatchObject({
      status: "approved",
      device: {
        deviceId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        ),
        sessionId: SESSION_ID,
        role: "viewer",
        expiresAt: expect.any(Number),
      },
    });

    const deviceToken = readDeviceCookie(completed);
    expect(deviceToken).toBe(claim.deviceToken);
    const setCookie = completed.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie.toLowerCase()).toContain("samesite=strict");
    expect(setCookie).toContain(
      "Path=/api/local/devices/" + payload.device.deviceId,
    );
    expect(setCookie).toContain(
      "Max-Age=" + LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS,
    );
    expect(JSON.stringify(payload)).not.toContain(deviceToken);
    expect(JSON.stringify(payload)).not.toContain("tokenHash");

    const missingCookie = await getDevice(
      createRequest("/api/local/devices/" + payload.device.deviceId),
      { params: Promise.resolve({ deviceId: payload.device.deviceId }) },
    );
    expect(missingCookie.status).toBe(401);

    const authenticated = await getDevice(
      createRequest("/api/local/devices/" + payload.device.deviceId, {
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

    const replay = await startClaim(invitation.token);
    expect(replay.response.status).toBe(400);

    vi.spyOn(Date, "now").mockReturnValue(payload.device.expiresAt + 1);
    const expiredDevice = await getDevice(
      createRequest("/api/local/devices/" + payload.device.deviceId, {
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      { params: Promise.resolve({ deviceId: payload.device.deviceId }) },
    );
    expect(expiredDevice.status).toBe(401);
  });

  it("rejects a pending request without issuing a device cookie", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const invitation = await createInvitation(hostCookie, "viewer");
    const claim = await startClaim(invitation.token);
    expect(claim.response.status).toBe(202);

    const pending = (await getPendingRequests(hostCookie).then((response) =>
      response.json(),
    )) as { requests: Array<{ requestId: string }> };
    expect(pending.requests).toHaveLength(1);

    const rejected = await decideRequest(
      hostCookie,
      pending.requests[0]!.requestId,
      "reject",
    );
    expect(rejected.status).toBe(200);
    await expect(rejected.json()).resolves.toMatchObject({
      status: "rejected",
    });

    const status = await readPairingStatus(claim);
    expect(status.status).toBe(200);
    await expect(status.json()).resolves.toEqual({ status: "rejected" });
    expect(status.headers.get("set-cookie")).toBeNull();
    const retryAfterRejection = await claimDevice(
      createRequest("/api/local/devices/claim", {
        method: "POST",
        body: JSON.stringify({
          token: invitation.token,
          requestToken: claim.requestToken,
          deviceToken: claim.deviceToken,
        }),
      }),
    );
    expect(retryAfterRejection.status).toBe(202);
    const retryStatus = await readPairingStatus(claim);
    expect(retryStatus.status).toBe(202);
    await expect(retryStatus.json()).resolves.toMatchObject({
      status: "pending",
    });
    expect(retryStatus.headers.get("set-cookie")).toBeNull();

    const parallelScan = await startClaim(invitation.token);
    expect(parallelScan.response.status).toBe(409);
  });

  it("supports self-disconnect and clears only this device cookie path", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const invitation = await createInvitation(hostCookie, "viewer");
    const claim = await startClaim(invitation.token);
    expect(claim.response.status).toBe(202);

    const pending = (await getPendingRequests(hostCookie).then((response) =>
      response.json(),
    )) as { requests: Array<{ requestId: string }> };
    await decideRequest(hostCookie, pending.requests[0]!.requestId, "approve");
    const completed = await readPairingStatus(claim);
    expect(completed.status).toBe(200);
    const payload = (await completed.json()) as {
      device: { deviceId: string };
    };
    const deviceToken = readDeviceCookie(completed);
    const context = {
      params: Promise.resolve({ deviceId: payload.device.deviceId }),
    };
    const path = "/api/local/devices/" + payload.device.deviceId;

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
      "Path=/api/local/devices/" + payload.device.deviceId,
    );

    const afterDisconnect = await getDevice(
      createRequest(path, {
        cookieHeader: deviceCookieHeader(deviceToken as string),
      }),
      context,
    );
    expect(afterDisconnect.status).toBe(401);
  });

  it("only allows one active Remote and preserves unused invitations while it is active", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    const runtime = getLocalServerRuntime();
    await runtime?.repository.create(createSession());
    const firstInvitation = await createInvitation(hostCookie, "remote");
    const secondInvitation = await createInvitation(hostCookie, "remote");

    const firstClaim = await startClaim(firstInvitation.token);
    expect(firstClaim.response.status).toBe(202);
    const firstPending = (await getPendingRequests(hostCookie).then(
      (response) => response.json(),
    )) as { requests: Array<{ requestId: string }> };
    expect(firstPending.requests).toHaveLength(1);
    const firstApproval = await decideRequest(
      hostCookie,
      firstPending.requests[0]!.requestId,
      "approve",
    );
    expect(firstApproval.status).toBe(200);
    const firstCompletion = await readPairingStatus(firstClaim);
    expect(firstCompletion.status).toBe(200);
    const firstPayload = (await firstCompletion.json()) as {
      device: { deviceId: string };
    };
    const firstToken = readDeviceCookie(firstCompletion);

    const busy = await startClaim(secondInvitation.token);
    expect(busy.response.status).toBe(409);
    await expect(busy.response.json()).resolves.toMatchObject({
      error: "remote_already_connected",
    });

    const hostRevocation = await revokeHostDevice(
      createRequest(
        "/api/local/sessions/" +
          SESSION_ID +
          "/devices/" +
          firstPayload.device.deviceId,
        {
          method: "DELETE",
          cookieHeader: LOCAL_SERVER_HOST_SESSION_COOKIE + "=" + hostCookie,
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
      createRequest("/api/local/devices/" + firstPayload.device.deviceId, {
        cookieHeader: deviceCookieHeader(firstToken as string),
      }),
      {
        params: Promise.resolve({
          deviceId: firstPayload.device.deviceId,
        }),
      },
    );
    expect(disconnected.status).toBe(401);

    const secondClaim = await startClaim(secondInvitation.token);
    expect(secondClaim.response.status).toBe(202);
    const secondPending = (await getPendingRequests(hostCookie).then(
      (response) => response.json(),
    )) as { requests: Array<{ requestId: string }> };
    expect(secondPending.requests).toHaveLength(1);
    const secondApproval = await decideRequest(
      hostCookie,
      secondPending.requests[0]!.requestId,
      "approve",
    );
    expect(secondApproval.status).toBe(200);
    const secondCompletion = await readPairingStatus(secondClaim);
    expect(secondCompletion.status).toBe(200);
    await expect(secondCompletion.json()).resolves.toMatchObject({
      device: { role: "remote", sessionId: SESSION_ID },
    });
  });

  it("rejects malformed, replayed and expired invitations and protects Host approval", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const hostCookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());

    const malformed = await startClaim("not-a-valid-token");
    expect(malformed.response.status).toBe(400);

    const extraFields = await claimDevice(
      createRequest("/api/local/devices/claim", {
        method: "POST",
        body: JSON.stringify({
          token: "a".repeat(43),
          requestToken: "b".repeat(43),
          deviceToken: "c".repeat(43),
          deviceId: "caller-controlled",
        }),
      }),
    );
    expect(extraFields.status).toBe(400);

    const invitation = await createInvitation(hostCookie, "viewer");
    vi.spyOn(Date, "now").mockReturnValue(invitation.expiresAt + 1);
    const expired = await startClaim(invitation.token);
    expect(expired.response.status).toBe(410);
    await expect(expired.response.json()).resolves.toMatchObject({
      error: "pairing_expired",
    });
  });
});
