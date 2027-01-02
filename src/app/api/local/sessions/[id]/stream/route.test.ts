import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { GET as streamHost } from "@/app/api/local/sessions/[id]/stream/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import {
  closeLocalServerRuntime,
  getLocalServerRuntime,
} from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";
import type { TournamentSession } from "@/types/tournament";

const temporaryDirectories: string[] = [];
const BOOTSTRAP_TOKEN = "h".repeat(43);
const SESSION_ID = "lan-host-stream-session";
const NOW = Date.now();

type RequestOptions = {
  method?: string;
  token?: string;
  cookie?: string;
  signal?: AbortSignal;
};

function createRequest(
  path: string,
  options: RequestOptions = {},
): NextRequest {
  const host = "127.0.0.1:3000";
  const headers = new Headers({
    host,
    origin: `http://${host}`,
  });

  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.cookie) {
    headers.set(
      "cookie",
      `${LOCAL_SERVER_HOST_SESSION_COOKIE}=${options.cookie}`,
    );
  }

  return new NextRequest(`http://${host}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-host-stream-"));
  temporaryDirectories.push(directory);
  return directory;
}

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "LAN Host stream test",
    status: "running",
    settings: createDefaultTournamentSettings(),
    participants: [],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: false,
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

async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<string> {
  const result = await reader.read();
  expect(result.done).toBe(false);
  return new TextDecoder().decode(result.value);
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.unstubAllEnvs();

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server Host session revision stream", () => {
  it("requires Host authentication and validates the session identifier", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const context = { params: Promise.resolve({ id: SESSION_ID }) };
    const unauthenticated = await streamHost(
      createRequest(`/api/local/sessions/${SESSION_ID}/stream`),
      context,
    );
    expect(unauthenticated.status).toBe(401);

    const cookie = await bootstrapHost();
    const invalidSession = await streamHost(
      createRequest("/api/local/sessions/invalid%2Fsession/stream", { cookie }),
      { params: Promise.resolve({ id: "invalid/session" }) },
    );
    expect(invalidSession.status).toBe(400);
  });

  it("sends the initial revision and every committed Remote revision to Host", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const runtime = getLocalServerRuntime();
    if (!runtime) throw new Error("Local server runtime was not created.");
    await runtime.repository.create(createSession());

    const response = await streamHost(
      createRequest(`/api/local/sessions/${SESSION_ID}/stream`, { cookie }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-store");

    const reader = response.body?.getReader();
    if (!reader) throw new Error("The Host stream has no response body.");

    try {
      const initialEvent = await readChunk(reader);
      expect(initialEvent).toContain("id: 0\nevent: revision\n");
      expect(initialEvent).toContain(
        `"sessionId":"${SESSION_ID}","revision":0`,
      );

      const result = await runtime.commandService.execute({
        sessionId: SESSION_ID,
        commandId: "cmd_0123456789abcdef",
        expectedRevision: 0,
        command: { type: "timer.pause" },
        actor: {
          id: "remote-device-1",
          role: "remote",
          actorName: "Mobile remote",
          deviceId: "remote-device-1",
          deviceLabel: "Mobile remote",
        },
      });
      expect(result.status).toBe("applied");

      const updateEvent = await readChunk(reader);
      expect(updateEvent).toContain("id: 1\nevent: revision\n");
      expect(updateEvent).toContain(
        `"sessionId":"${SESSION_ID}","revision":1`,
      );
    } finally {
      await reader.cancel();
    }
  });
});
