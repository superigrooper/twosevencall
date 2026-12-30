import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { GET as getNetworkAddresses } from "@/app/api/local/network/route";
import { DELETE as revokeDevice } from "@/app/api/local/sessions/[id]/devices/[deviceId]/route";
import {
  POST as createPairing,
  DELETE as revokePairings,
} from "@/app/api/local/sessions/[id]/devices/pairings/route";
import {
  GET as getDevices,
  DELETE as revokeAllDevices,
} from "@/app/api/local/sessions/[id]/devices/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import type { LocalDeviceRole } from "@/server/ports/localDeviceAccessRepository";
import {
  closeLocalServerRuntime,
  getLocalServerRuntime,
} from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";
import type { TournamentSession } from "@/types/tournament";

const temporaryDirectories: string[] = [];
const BOOTSTRAP_TOKEN = "a".repeat(43);
const SESSION_ID = "lan-session-1";
const NOW = Date.now();

type RequestOptions = {
  method?: string;
  token?: string;
  cookie?: string;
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
  if (options.cookie) {
    headers.set(
      "cookie",
      `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${options.cookie}`,
    );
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
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-device-api-"));
  temporaryDirectories.push(directory);
  return directory;
}

function createSession(
  sessionId = SESSION_ID,
  status: "draft" | "running" = "running",
): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: sessionId,
    templateId: null,
    name: "LAN device API test",
    status,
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
    startedAt: status === "running" ? NOW : null,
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
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  return cookie as string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

async function claimInvitation(
  token: string,
  deviceId: string,
  now = Date.now(),
) {
  const runtime = getLocalServerRuntime();
  if (!runtime) throw new Error("Local server runtime is not available.");

  const deviceToken = randomBytes(32).toString("base64url");
  return runtime.deviceAccessRepository.claimPairing({
    tokenHash: hashToken(token),
    deviceId,
    deviceTokenHash: hashToken(deviceToken),
    now,
    deviceExpiresAt: now + 12 * 60 * 60 * 1_000,
  });
}

async function createInvitation(
  cookie: string,
  role: LocalDeviceRole,
  sessionId = SESSION_ID,
): Promise<{ token: string; createdAt: number; expiresAt: number }> {
  const response = await createPairing(
    createRequest(`/api/local/sessions/${sessionId}/devices/pairings`, {
      method: "POST",
      cookie,
      body: JSON.stringify({ role }),
    }),
    { params: Promise.resolve({ id: sessionId }) },
  );
  expect(response.status).toBe(201);
  const payload = (await response.json()) as {
    pairing: { token: string; createdAt: number; expiresAt: number };
  };
  return payload.pairing;
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.unstubAllEnvs();

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server LAN device host API", () => {
  it("creates a one-time invitation, lists a connected device and revokes it", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const unauthenticated = await createPairing(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
        method: "POST",
        body: JSON.stringify({ role: "viewer" }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(unauthenticated.status).toBe(401);

    const cookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const crossOrigin = await createPairing(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
        method: "POST",
        cookie,
        origin: "http://attacker.example",
        body: JSON.stringify({ role: "viewer" }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(crossOrigin.status).toBe(403);

    const invitation = await createInvitation(cookie, "viewer");
    expect(invitation.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(invitation.expiresAt - invitation.createdAt).toBe(5 * 60 * 1_000);

    const claim = await claimInvitation(invitation.token, "viewer-device-01");
    expect(claim).toMatchObject({
      status: "claimed",
      deviceId: "viewer-device-01",
      sessionId: SESSION_ID,
      role: "viewer",
    });

    const unauthenticatedList = await getDevices(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices`),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(unauthenticatedList.status).toBe(401);

    const listed = await getDevices(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices`, { cookie }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    expect(listedBody).toMatchObject({
      devices: [
        {
          deviceId: "viewer-device-01",
          sessionId: SESSION_ID,
          role: "viewer",
          createdAt: expect.any(Number),
          expiresAt: expect.any(Number),
          lastSeenAt: expect.any(Number),
          revokedAt: null,
        },
      ],
    });
    expect(JSON.stringify(listedBody)).not.toContain("tokenHash");

    const revoked = await revokeDevice(
      createRequest(
        `/api/local/sessions/${SESSION_ID}/devices/viewer-device-01`,
        { method: "DELETE", cookie },
      ),
      {
        params: Promise.resolve({
          id: SESSION_ID,
          deviceId: "viewer-device-01",
        }),
      },
    );
    expect(revoked.status).toBe(200);
    await expect(revoked.json()).resolves.toEqual({
      revoked: true,
      deviceId: "viewer-device-01",
    });

    const afterRevoke = await getDevices(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices`, { cookie }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    await expect(afterRevoke.json()).resolves.toEqual({ devices: [] });

    const replay = await claimInvitation(invitation.token, "viewer-device-02");
    expect(replay).toEqual({ status: "invalid" });
  });

  it("only creates invitations for running tournaments and validates the role body", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const runtime = getLocalServerRuntime();
    await runtime?.repository.create(createSession());
    await runtime?.repository.create(
      createSession("draft-lan-session", "draft"),
    );

    const notRunning = await createPairing(
      createRequest("/api/local/sessions/draft-lan-session/devices/pairings", {
        method: "POST",
        cookie,
        body: JSON.stringify({ role: "viewer" }),
      }),
      { params: Promise.resolve({ id: "draft-lan-session" }) },
    );
    expect(notRunning.status).toBe(409);

    const invalidRole = await createPairing(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
        method: "POST",
        cookie,
        body: JSON.stringify({ role: "host" }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(invalidRole.status).toBe(400);

    const extraFields = await createPairing(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
        method: "POST",
        cookie,
        body: JSON.stringify({ role: "viewer", token: "caller-controlled" }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(extraFields.status).toBe(400);
  });

  it("revokes pending invitations and all active devices", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const first = await createInvitation(cookie, "viewer");
    const second = await createInvitation(cookie, "viewer");
    const pending = await createInvitation(cookie, "remote");

    expect(
      (await claimInvitation(first.token, "viewer-device-11")).status,
    ).toBe("claimed");
    expect(
      (await claimInvitation(second.token, "viewer-device-12")).status,
    ).toBe("claimed");

    const crossOrigin = await revokeAllDevices(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices`, {
        method: "DELETE",
        cookie,
        origin: "http://attacker.example",
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(crossOrigin.status).toBe(403);

    const revoked = await revokeAllDevices(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices`, {
        method: "DELETE",
        cookie,
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(revoked.status).toBe(200);
    await expect(revoked.json()).resolves.toEqual({
      revokedDevices: 2,
      revokedPairings: 1,
    });

    const pendingReplay = await claimInvitation(
      pending.token,
      "remote-device-01",
    );
    expect(pendingReplay).toEqual({ status: "invalid" });

    const listed = await getDevices(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices`, { cookie }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    await expect(listed.json()).resolves.toEqual({ devices: [] });
  });

  it("revokes pending invitations independently", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    await getLocalServerRuntime()?.repository.create(createSession());
    const invitation = await createInvitation(cookie, "remote");

    const revoked = await revokePairings(
      createRequest(`/api/local/sessions/${SESSION_ID}/devices/pairings`, {
        method: "DELETE",
        cookie,
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(revoked.status).toBe(200);
    await expect(revoked.json()).resolves.toEqual({ revokedPairings: 1 });

    const replay = await claimInvitation(invitation.token, "remote-device-02");
    expect(replay).toEqual({ status: "invalid" });
  });

  it("exposes private LAN addresses only to an authenticated Host", async () => {
    const unauthenticated = await getNetworkAddresses(
      createRequest("/api/local/network"),
    );
    expect(unauthenticated.status).toBe(401);

    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const response = await getNetworkAddresses(
      createRequest("/api/local/network", { cookie }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");

    const payload = (await response.json()) as {
      addresses: Array<{ interfaceName: string; address: string }>;
    };
    expect(Array.isArray(payload.addresses)).toBe(true);
    for (const address of payload.addresses) {
      expect(address.interfaceName.length).toBeGreaterThan(0);
      expect(
        /^(10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[01])\\.)/.test(address.address),
      ).toBe(true);
    }
  });

});
