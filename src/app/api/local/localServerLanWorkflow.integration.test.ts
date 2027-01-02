import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { POST as remoteCommand } from "@/app/api/local/devices/[deviceId]/commands/route";
import { GET as getDevice } from "@/app/api/local/devices/[deviceId]/route";
import { GET as getDeviceStream } from "@/app/api/local/devices/[deviceId]/stream/route";
import { POST as claimDevice } from "@/app/api/local/devices/claim/route";
import { POST as getPairingRequestStatus } from "@/app/api/local/devices/pairing-requests/[requestId]/route";
import { POST as hostCommand } from "@/app/api/local/sessions/[id]/commands/route";
import { DELETE as revokeHostDevice } from "@/app/api/local/sessions/[id]/devices/[deviceId]/route";
import { POST as createPairing } from "@/app/api/local/sessions/[id]/devices/pairings/route";
import { PATCH as handleDeviceRequest } from "@/app/api/local/sessions/[id]/devices/requests/[requestId]/route";
import { GET as getPendingDeviceRequests } from "@/app/api/local/sessions/[id]/devices/requests/route";
import { GET as getHostSession } from "@/app/api/local/sessions/[id]/route";
import { POST as createDraftSession } from "@/app/api/local/sessions/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { LOCAL_SERVER_DEVICE_SESSION_COOKIE } from "@/server/http/localServerHttp";
import { closeLocalServerRuntime } from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";

const temporaryDirectories: string[] = [];
const HOST_TOKEN = "c".repeat(43);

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
  const cookies: string[] = [];

  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.hostCookie) {
    cookies.push(`${LOCAL_SERVER_HOST_SESSION_COOKIE}=${options.hostCookie}`);
  }
  if (options.deviceCookie) {
    cookies.push(
      `${LOCAL_SERVER_DEVICE_SESSION_COOKIE}=${options.deviceCookie}`,
    );
  }
  if (cookies.length > 0) headers.set("cookie", cookies.join("; "));
  if (options.body !== undefined)
    headers.set("content-type", "application/json");

  return new NextRequest(`http://${host}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body !== undefined ? { body: options.body } : {}),
  });
}

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-lan-workflow-"));
  temporaryDirectories.push(directory);
  return directory;
}

async function bootstrapHost(): Promise<string> {
  const response = await bootstrap(
    createRequest("/api/local/auth/bootstrap", {
      method: "POST",
      token: HOST_TOKEN,
    }),
  );
  expect(response.status).toBe(200);
  const cookie = response.cookies.get(LOCAL_SERVER_HOST_SESSION_COOKIE)?.value;
  expect(cookie).toBeTruthy();
  return cookie as string;
}

async function connectDevice(
  sessionId: string,
  hostCookie: string,
  role: "viewer" | "remote",
): Promise<{ deviceId: string; cookie: string; role: string }> {
  const invitationResponse = await createPairing(
    createRequest(`/api/local/sessions/${sessionId}/devices/pairings`, {
      method: "POST",
      hostCookie,
      body: JSON.stringify({ role }),
    }),
    { params: Promise.resolve({ id: sessionId }) },
  );
  expect(invitationResponse.status).toBe(201);
  const invitation = (await invitationResponse.json()) as {
    pairing: { token: string; role: string };
  };
  expect(invitation.pairing.role).toBe(role);

  const claimResponse = await claimDevice(
    createRequest("/api/local/devices/claim", {
      method: "POST",
      body: JSON.stringify({ token: invitation.pairing.token }),
    }),
  );
  expect(claimResponse.status).toBe(201);
  const requested = (await claimResponse.json()) as {
    request: {
      requestId: string;
      deviceId: string;
      role: string;
      confirmationCode: string;
      requestToken: string;
    };
  };
  expect(requested.request.role).toBe(role);
  expect(requested.request.confirmationCode).toMatch(/^\d{6}$/);
  expect(
    claimResponse.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE),
  ).toBeUndefined();

  const beforeApproval = await getDevice(
    createRequest(`/api/local/devices/${requested.request.deviceId}`),
    { params: Promise.resolve({ deviceId: requested.request.deviceId }) },
  );
  expect(beforeApproval.status).toBe(401);

  const pendingResponse = await getPendingDeviceRequests(
    createRequest(`/api/local/sessions/${sessionId}/devices/requests`, {
      hostCookie,
    }),
    { params: Promise.resolve({ id: sessionId }) },
  );
  expect(pendingResponse.status).toBe(200);
  const pendingBody = (await pendingResponse.json()) as {
    requests: Array<{
      requestId: string;
      confirmationCode: string;
      role: string;
    }>;
  };
  expect(pendingBody.requests).toContainEqual(
    expect.objectContaining({
      requestId: requested.request.requestId,
      confirmationCode: requested.request.confirmationCode,
      role,
    }),
  );

  const approvalResponse = await handleDeviceRequest(
    createRequest(
      `/api/local/sessions/${sessionId}/devices/requests/${requested.request.requestId}`,
      {
        method: "PATCH",
        hostCookie,
        body: JSON.stringify({ action: "approve" }),
      },
    ),
    {
      params: Promise.resolve({
        id: sessionId,
        requestId: requested.request.requestId,
      }),
    },
  );
  expect(approvalResponse.status).toBe(200);

  const statusResponse = await getPairingRequestStatus(
    createRequest(
      `/api/local/devices/pairing-requests/${requested.request.requestId}`,
      { method: "POST", token: requested.request.requestToken },
    ),
    { params: Promise.resolve({ requestId: requested.request.requestId }) },
  );
  expect(statusResponse.status).toBe(200);
  const approved = (await statusResponse.json()) as {
    status: string;
    device: { deviceId: string; sessionId: string; role: string };
  };
  const cookie = statusResponse.cookies.get(
    LOCAL_SERVER_DEVICE_SESSION_COOKIE,
  )?.value;

  expect(approved.status).toBe("approved");
  expect(approved.device.deviceId).toBe(requested.request.deviceId);
  expect(approved.device.sessionId).toBe(sessionId);
  expect(approved.device.role).toBe(role);
  expect(cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(statusResponse.headers.get("set-cookie")).toContain("HttpOnly");

  return {
    deviceId: approved.device.deviceId,
    cookie: cookie as string,
    role: approved.device.role,
  };
}

async function readStreamChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<string> {
  const result = await reader.read();
  expect(result.done).toBe(false);
  return new TextDecoder().decode(result.value);
}

function parseSnapshotEvent(chunk: string): {
  revision: number;
  snapshot: { timer: { isPaused: boolean }; tournament: { name: string } };
} {
  expect(chunk).toContain("event: snapshot");
  const data = chunk.match(/^data: (.+)$/m)?.[1];
  if (!data) throw new Error("The SSE snapshot event has no JSON payload.");
  return JSON.parse(data) as {
    revision: number;
    snapshot: { timer: { isPaused: boolean }; tournament: { name: string } };
  };
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.unstubAllEnvs();
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server Host, Remote and Viewer workflow", () => {
  it("keeps Host, Remote and Viewer on one SQLite revision stream from start through revocation", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", HOST_TOKEN);

    const hostCookie = await bootstrapHost();
    const settings = createDefaultTournamentSettings();
    const createResponse = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        hostCookie,
        body: JSON.stringify({
          name: "LAN vertical workflow",
          settings,
          players: ["Host Alpha", "Remote Beta"],
        }),
      }),
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as {
      session: { id: string; status: string };
      revision: number;
    };
    expect(created.session.status).toBe("draft");
    expect(created.revision).toBe(0);
    const sessionId = created.session.id;

    const startResponse = await hostCommand(
      createRequest(`/api/local/sessions/${sessionId}/commands`, {
        method: "POST",
        hostCookie,
        body: JSON.stringify({
          commandId: "host-start-command-0001",
          expectedRevision: 0,
          command: { type: "tournament.start" },
        }),
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(startResponse.status).toBe(200);
    await expect(startResponse.json()).resolves.toMatchObject({
      status: "applied",
      current: {
        revision: 1,
        session: { status: "running" },
      },
    });

    const remote = await connectDevice(sessionId, hostCookie, "remote");
    const viewer = await connectDevice(sessionId, hostCookie, "viewer");

    const viewerMetadata = await getDevice(
      createRequest(`/api/local/devices/${viewer.deviceId}`, {
        deviceCookie: viewer.cookie,
      }),
      { params: Promise.resolve({ deviceId: viewer.deviceId }) },
    );
    expect(viewerMetadata.status).toBe(200);
    await expect(viewerMetadata.json()).resolves.toMatchObject({
      device: { deviceId: viewer.deviceId, role: "viewer", sessionId },
    });

    const remoteCannotReadHostAggregate = await getHostSession(
      createRequest(`/api/local/sessions/${sessionId}`, {
        deviceCookie: remote.cookie,
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(remoteCannotReadHostAggregate.status).toBe(401);

    const remoteStreamResponse = await getDeviceStream(
      createRequest(`/api/local/devices/${remote.deviceId}/stream`, {
        deviceCookie: remote.cookie,
      }),
      { params: Promise.resolve({ deviceId: remote.deviceId }) },
    );
    const viewerStreamResponse = await getDeviceStream(
      createRequest(`/api/local/devices/${viewer.deviceId}/stream`, {
        deviceCookie: viewer.cookie,
      }),
      { params: Promise.resolve({ deviceId: viewer.deviceId }) },
    );
    expect(remoteStreamResponse.status).toBe(200);
    expect(viewerStreamResponse.status).toBe(200);

    const remoteReader = remoteStreamResponse.body?.getReader();
    const viewerReader = viewerStreamResponse.body?.getReader();
    if (!remoteReader || !viewerReader) {
      throw new Error("Both device streams must expose a response reader.");
    }

    try {
      const [remoteInitialChunk, viewerInitialChunk] = await Promise.all([
        readStreamChunk(remoteReader),
        readStreamChunk(viewerReader),
      ]);
      const remoteInitial = parseSnapshotEvent(remoteInitialChunk);
      const viewerInitial = parseSnapshotEvent(viewerInitialChunk);
      expect(remoteInitial).toMatchObject({
        revision: 1,
        snapshot: {
          tournament: { name: "LAN vertical workflow" },
          timer: { isPaused: false },
        },
      });
      expect(viewerInitial).toMatchObject({
        revision: 1,
        snapshot: {
          tournament: { name: "LAN vertical workflow" },
          timer: { isPaused: false },
        },
      });
      expect(remoteInitialChunk).not.toContain("events");
      expect(remoteInitialChunk).not.toContain("processedRemoteCommands");

      const viewerCommand = await remoteCommand(
        createRequest(`/api/local/devices/${viewer.deviceId}/commands`, {
          method: "POST",
          deviceCookie: viewer.cookie,
          body: JSON.stringify({
            commandId: "viewer-forbidden-command-0001",
            expectedRevision: 1,
            command: { type: "timer.pause" },
          }),
        }),
        { params: Promise.resolve({ deviceId: viewer.deviceId }) },
      );
      expect(viewerCommand.status).toBe(403);

      const remoteCommandBody = {
        commandId: "remote-timer-pause-0001",
        expectedRevision: 1,
        command: { type: "timer.pause" },
      };
      const remoteCommandResponse = await remoteCommand(
        createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
          method: "POST",
          deviceCookie: remote.cookie,
          body: JSON.stringify(remoteCommandBody),
        }),
        { params: Promise.resolve({ deviceId: remote.deviceId }) },
      );
      expect(remoteCommandResponse.status).toBe(200);
      await expect(remoteCommandResponse.json()).resolves.toMatchObject({
        status: "applied",
        current: {
          revision: 2,
          snapshot: { timer: { isPaused: true } },
        },
        receipt: {
          commandId: remoteCommandBody.commandId,
          status: "applied",
          revision: 2,
        },
      });

      const [remoteUpdateChunk, viewerUpdateChunk] = await Promise.all([
        readStreamChunk(remoteReader),
        readStreamChunk(viewerReader),
      ]);
      expect(parseSnapshotEvent(remoteUpdateChunk)).toMatchObject({
        revision: 2,
        snapshot: { timer: { isPaused: true } },
      });
      expect(parseSnapshotEvent(viewerUpdateChunk)).toMatchObject({
        revision: 2,
        snapshot: { timer: { isPaused: true } },
      });

      const duplicateResponse = await remoteCommand(
        createRequest(`/api/local/devices/${remote.deviceId}/commands`, {
          method: "POST",
          deviceCookie: remote.cookie,
          body: JSON.stringify(remoteCommandBody),
        }),
        { params: Promise.resolve({ deviceId: remote.deviceId }) },
      );
      expect(duplicateResponse.status).toBe(200);
      await expect(duplicateResponse.json()).resolves.toMatchObject({
        status: "duplicate",
        current: { revision: 2 },
        receipt: { commandId: remoteCommandBody.commandId, revision: 2 },
      });

      const hostRead = await getHostSession(
        createRequest(`/api/local/sessions/${sessionId}`, { hostCookie }),
        { params: Promise.resolve({ id: sessionId }) },
      );
      expect(hostRead.status).toBe(200);
      const hostPayload = (await hostRead.json()) as {
        revision: number;
        session: {
          id: string;
          status: string;
          timer: { isPaused: boolean };
          events: Array<{ actor?: { source?: string; deviceId?: string } }>;
        };
      };
      expect(hostPayload).toMatchObject({
        revision: 2,
        session: {
          id: sessionId,
          status: "running",
          timer: { isPaused: true },
        },
      });
      expect(hostPayload.session.events.at(-1)?.actor).toMatchObject({
        source: "remote",
        deviceId: remote.deviceId,
      });

      const revokeResponse = await revokeHostDevice(
        createRequest(
          `/api/local/sessions/${sessionId}/devices/${remote.deviceId}`,
          { method: "DELETE", hostCookie },
        ),
        {
          params: Promise.resolve({ id: sessionId, deviceId: remote.deviceId }),
        },
      );
      expect(revokeResponse.status).toBe(200);

      const revokedRemote = await getDevice(
        createRequest(`/api/local/devices/${remote.deviceId}`, {
          deviceCookie: remote.cookie,
        }),
        { params: Promise.resolve({ deviceId: remote.deviceId }) },
      );
      expect(revokedRemote.status).toBe(401);

      const stillActiveViewer = await getDevice(
        createRequest(`/api/local/devices/${viewer.deviceId}`, {
          deviceCookie: viewer.cookie,
        }),
        { params: Promise.resolve({ deviceId: viewer.deviceId }) },
      );
      expect(stillActiveViewer.status).toBe(200);
    } finally {
      await remoteReader.cancel().catch(() => undefined);
      await viewerReader.cancel().catch(() => undefined);
    }
  });
});
