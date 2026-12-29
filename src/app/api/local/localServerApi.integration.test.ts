import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { POST as logout } from "@/app/api/local/auth/logout/route";
import { POST as postCommand } from "@/app/api/local/sessions/[id]/commands/route";
import { GET as getSession } from "@/app/api/local/sessions/[id]/route";
import {
  POST as createDraftSession,
  GET as getSessions,
} from "@/app/api/local/sessions/route";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import {
  closeLocalServerRuntime,
  getLocalServerRuntime,
} from "@/server/runtime/localServerRuntime";
import { LOCAL_SERVER_HOST_SESSION_COOKIE } from "@/server/security/localServerHostSession";
import type { TournamentSession } from "@/types/tournament";

const temporaryDirectories: string[] = [];
const BOOTSTRAP_TOKEN = "a".repeat(43);
const SESSION_ID = "local-session-1";
const COMMAND_ID = "cmd_0123456789abcdef";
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
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-local-api-"));
  temporaryDirectories.push(directory);
  return directory;
}

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "Local API test",
    status: "running",
    settings: {} as TournamentSession["settings"],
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
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  return cookie as string;
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.unstubAllEnvs();

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server HTTP API", () => {
  it("creates a server-owned draft from validated setup input", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const notifications: Array<{ sessionId: string; revision: number }> = [];
    const localRuntime = getLocalServerRuntime();
    const unsubscribe = localRuntime?.revisionPublisher.subscribe((item) => {
      notifications.push(item);
    });
    const settings = createDefaultTournamentSettings();
    const response = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          name: "  Local API draft  ",
          settings,
          players: [" Anna ", "", " Boris "],
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const payload = (await response.json()) as {
      session: TournamentSession;
      revision: number;
    };
    expect(payload.revision).toBe(0);
    expect(payload.session).toMatchObject({
      format: "raise-up-tournament-session",
      schemaVersion: 1,
      id: expect.stringMatching(/^tournament-/),
      templateId: null,
      name: "Local API draft",
      status: "draft",
      timer: { currentRowIndex: 0, isPaused: true },
      startedAt: null,
      completedAt: null,
      processedRemoteCommands: [],
    });
    expect(payload.session.participants.map((player) => player.name)).toEqual([
      "Anna",
      "Boris",
    ]);
    expect(payload.session.participants[0]).toMatchObject({
      status: "active",
      currentStack: settings.buyIn.startingStack,
      entries: [
        {
          kind: "buy-in",
          amount: settings.buyIn.price,
          chips: settings.buyIn.startingStack,
          levelNumber: null,
        },
      ],
    });
    expect(payload.session.events).toHaveLength(2);
    expect(payload.session.events[0]).toMatchObject({
      type: "participant-registered",
      registrationSource: "draft",
      actor: {
        source: "app",
        actorName: "Tournament host",
        deviceId: "local-host",
        deviceLabel: "Local manager",
      },
    });

    const stored = await getLocalServerRuntime()?.repository.get(
      payload.session.id,
    );
    expect(stored).toEqual({ session: payload.session, revision: 0 });
    expect(notifications).toEqual([
      { sessionId: payload.session.id, revision: 0 },
    ]);
    unsubscribe?.();
  });

  it("rejects draft creation without host access or with invalid/forged setup data", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const settings = createDefaultTournamentSettings();
    const unauthenticated = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        body: JSON.stringify({ name: "No access", settings }),
      }),
    );
    expect(unauthenticated.status).toBe(401);

    const cookie = await bootstrapHost();
    const invalidSettings = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          name: "Invalid settings",
          settings: {
            ...settings,
            buyIn: { ...settings.buyIn, startingStack: 0 },
          },
        }),
      }),
    );
    expect(invalidSettings.status).toBe(400);
    await expect(invalidSettings.json()).resolves.toMatchObject({
      error: "invalid_tournament_settings",
    });

    const forgedAggregate = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          name: "Forged aggregate",
          settings,
          session: {
            id: "attacker-controlled",
            status: "completed",
            events: [{ type: "tournament-completed" }],
          },
        }),
      }),
    );
    expect(forgedAggregate.status).toBe(400);
    await expect(forgedAggregate.json()).resolves.toMatchObject({
      error: "invalid_draft",
    });

    expect(await getLocalServerRuntime()?.repository.list()).toEqual([]);
  });

  it("starts a validated draft through the revisioned host command API", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const settings = createDefaultTournamentSettings();
    const createdResponse = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          name: "Start API test",
          settings,
          players: ["Anna", "Boris"],
        }),
      }),
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      session: TournamentSession;
      revision: number;
    };
    expect(created.revision).toBe(0);
    expect(created.session.status).toBe("draft");

    const commandPath = `/api/local/sessions/${created.session.id}/commands`;
    const context = {
      params: Promise.resolve({ id: created.session.id }),
    };
    const body = JSON.stringify({
      commandId: "cmd_start0123456789",
      expectedRevision: 0,
      command: { type: "tournament.start" },
    });

    const startedResponse = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body,
      }),
      context,
    );
    expect(startedResponse.status).toBe(200);
    const started = (await startedResponse.json()) as {
      status: string;
      current: { session: TournamentSession; revision: number };
    };
    expect(started.status).toBe("applied");
    expect(started.current.revision).toBe(1);
    expect(started.current.session).toMatchObject({
      status: "running",
      timer: {
        currentRowIndex: 0,
        secondsRemaining: settings.blindStructure.rows[0].duration * 60,
        isPaused: false,
      },
      startedAt: expect.any(Number),
      completedAt: null,
    });
    expect(started.current.session.events.at(-1)).toMatchObject({
      type: "tournament-started",
      actor: {
        source: "app",
        actorName: "Tournament host",
        deviceId: "local-host",
      },
    });

    const duplicateResponse = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body,
      }),
      context,
    );
    expect(duplicateResponse.status).toBe(200);
    await expect(duplicateResponse.json()).resolves.toMatchObject({
      status: "duplicate",
      current: { revision: 1, session: { status: "running" } },
    });

    const stored = await getLocalServerRuntime()?.repository.get(
      created.session.id,
    );
    expect(stored?.revision).toBe(1);
    expect(
      stored?.session.events.filter(
        (event) => event.type === "tournament-started",
      ),
    ).toHaveLength(1);
  });

  it("requires a same-origin request and a configured bootstrap secret", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const crossOrigin = await bootstrap(
      createRequest("/api/local/auth/bootstrap", {
        method: "POST",
        token: BOOTSTRAP_TOKEN,
        origin: "http://attacker.example",
      }),
    );
    expect(crossOrigin.status).toBe(403);

    const wrongToken = await bootstrap(
      createRequest("/api/local/auth/bootstrap", {
        method: "POST",
        token: "b".repeat(43),
      }),
    );
    expect(wrongToken.status).toBe(401);

    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", "");
    const notConfigured = await bootstrap(
      createRequest("/api/local/auth/bootstrap", { method: "POST" }),
    );
    expect(notConfigured.status).toBe(503);
  });

  it("creates a signed host cookie and gates session reads behind authentication", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const unauthenticated = await getSessions(
      createRequest("/api/local/sessions"),
    );
    expect(unauthenticated.status).toBe(401);

    const cookie = await bootstrapHost();
    const listResponse = await getSessions(
      createRequest("/api/local/sessions", { cookie }),
    );
    expect(listResponse.status).toBe(200);
    await expect(listResponse.json()).resolves.toEqual({ sessions: [] });

    const repository = getLocalServerRuntime()?.repository;
    expect(repository).toBeTruthy();
    await repository?.create(createSession());

    const detailResponse = await getSession(
      createRequest(`/api/local/sessions/${SESSION_ID}`, { cookie }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(detailResponse.status).toBe(200);
    await expect(detailResponse.json()).resolves.toMatchObject({
      session: { id: SESSION_ID, name: "Local API test" },
      revision: 0,
    });
  });

  it("applies idempotent commands with server-derived actor identity and optimistic revisions", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const localRuntime = getLocalServerRuntime();
    expect(localRuntime).toBeTruthy();
    await localRuntime?.repository.create(createSession());

    const sessionPath = `/api/local/sessions/${SESSION_ID}`;
    const commandPath = `${sessionPath}/commands`;
    const body = JSON.stringify({
      commandId: COMMAND_ID,
      expectedRevision: 0,
      command: { type: "timer.resume" },
    });

    const applied = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body,
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(applied.status).toBe(200);
    await expect(applied.json()).resolves.toMatchObject({
      status: "applied",
      current: {
        revision: 1,
        session: { timer: { isPaused: false } },
      },
    });

    const duplicate = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body,
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(duplicate.status).toBe(200);
    await expect(duplicate.json()).resolves.toMatchObject({
      status: "duplicate",
      current: { revision: 1 },
    });

    const reusedId = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body: JSON.stringify({
          commandId: COMMAND_ID,
          expectedRevision: 0,
          command: { type: "timer.pause" },
        }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(reusedId.status).toBe(409);

    const staleRevision = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body: JSON.stringify({
          commandId: "cmd_abcdef0123456789",
          expectedRevision: 0,
          command: { type: "timer.pause" },
        }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(staleRevision.status).toBe(409);

    const saved = await localRuntime?.repository.get(SESSION_ID);
    expect(saved?.revision).toBe(1);
    expect(saved?.session.events.at(-1)?.actor).toMatchObject({
      source: "app",
      actorName: "Tournament host",
      deviceId: "local-host",
    });
  });

  it("rejects cross-origin commands, unexpected body fields, and oversized payloads", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const commandPath = `/api/local/sessions/${SESSION_ID}/commands`;
    const context = { params: Promise.resolve({ id: SESSION_ID }) };

    const crossOrigin = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        origin: "http://attacker.example",
        body: JSON.stringify({
          commandId: COMMAND_ID,
          expectedRevision: 0,
          command: { type: "timer.resume" },
        }),
      }),
      context,
    );
    expect(crossOrigin.status).toBe(403);

    const unexpectedField = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body: JSON.stringify({
          commandId: COMMAND_ID,
          expectedRevision: 0,
          command: { type: "timer.resume" },
          actor: { id: "attacker", role: "host" },
        }),
      }),
      context,
    );
    expect(unexpectedField.status).toBe(400);

    const oversized = await postCommand(
      createRequest(commandPath, {
        method: "POST",
        cookie,
        body: JSON.stringify({ payload: "x".repeat(20 * 1024) }),
      }),
      context,
    );
    expect(oversized.status).toBe(413);
  });

  it("clears the host cookie on logout", async () => {
    const response = await logout(
      createRequest("/api/local/auth/logout", { method: "POST" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
