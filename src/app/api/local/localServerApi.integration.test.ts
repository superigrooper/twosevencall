import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrap } from "@/app/api/local/auth/bootstrap/route";
import { POST as logout } from "@/app/api/local/auth/logout/route";
import { POST as importTournamentBackup } from "@/app/api/local/import/backup/route";
import { POST as postCommand } from "@/app/api/local/sessions/[id]/commands/route";
import { GET as getSession } from "@/app/api/local/sessions/[id]/route";
import {
  POST as createDraftSession,
  GET as getSessions,
} from "@/app/api/local/sessions/route";
import {
  DELETE as removeTemplate,
  PATCH as renameTemplate,
} from "@/app/api/local/templates/[id]/route";
import {
  POST as createTemplate,
  GET as getTemplates,
} from "@/app/api/local/templates/route";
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
  headers?: Record<string, string>;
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
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    headers.set(key, value);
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
  it("restores the active tournament and timer after the local runtime restarts", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const session: TournamentSession = {
      ...createSession(),
      timer: {
        currentRowIndex: 2,
        secondsRemaining: 137,
        isPaused: false,
        updatedAt: NOW + 10_000,
      },
      updatedAt: NOW + 10_000,
    };
    const firstRuntime = getLocalServerRuntime();
    expect(firstRuntime).toBeTruthy();
    await firstRuntime?.repository.create(session);

    closeLocalServerRuntime();

    const restartedRuntime = getLocalServerRuntime();
    expect(restartedRuntime).toBeTruthy();
    await expect(restartedRuntime?.repository.get(session.id)).resolves.toEqual(
      {
        session,
        revision: 0,
      },
    );
    await expect(restartedRuntime?.repository.list()).resolves.toHaveLength(1);
  });

  it("previews and imports a JSON backup only after confirmation and saves the previous SQLite database", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const sourceSession: TournamentSession = {
      ...createSession(),
      id: "backup-imported-session",
      name: "Imported tournament",
      status: "draft",
      settings: createDefaultTournamentSettings(),
      participants: [],
      events: [],
      processedRemoteCommands: [],
      timer: {
        currentRowIndex: 0,
        secondsRemaining: 600,
        isPaused: true,
        updatedAt: NOW,
      },
      startedAt: null,
      completedAt: null,
    };
    const rawBackup = JSON.stringify({
      app: "twosevencall",
      schemaVersion: 1,
      createdAt: new Date(NOW).toISOString(),
      data: {
        "poker-timer": { state: {}, version: 13 },
        "horse-mode": { state: {}, version: 5 },
        "raise-up-tournaments": {
          state: {
            templates: [],
            sessions: [sourceSession],
            activeSessionId: sourceSession.id,
          },
          version: 4,
        },
        "raise-up-saved-player-lists-v1": [],
      },
    });

    const runtime = getLocalServerRuntime();
    expect(runtime).toBeTruthy();
    const previewResponse = await importTournamentBackup(
      createRequest("/api/local/import/backup?action=preview", {
        method: "POST",
        cookie,
        body: rawBackup,
      }),
    );
    expect(previewResponse.status).toBe(200);
    const preview = (await previewResponse.json()) as {
      status: string;
      sourceHash: string;
      sessions: number;
      templates: number;
      participants: number;
      events: number;
      warnings: string[];
    };
    expect(preview).toMatchObject({
      status: "preview",
      sessions: 1,
      templates: 0,
      participants: 0,
      events: 0,
    });
    expect(preview.sourceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await runtime?.repository.list()).toEqual([]);
    expect(existsSync(join(dataDirectory, "backups"))).toBe(false);

    const unconfirmed = await importTournamentBackup(
      createRequest("/api/local/import/backup?action=apply", {
        method: "POST",
        cookie,
        body: rawBackup,
      }),
    );
    expect(unconfirmed.status).toBe(409);
    expect(await runtime?.repository.list()).toEqual([]);

    const appliedResponse = await importTournamentBackup(
      createRequest("/api/local/import/backup?action=apply", {
        method: "POST",
        cookie,
        body: rawBackup,
        headers: { "x-twosevencall-backup-confirmation": preview.sourceHash },
      }),
    );
    expect(appliedResponse.status).toBe(200);
    const applied = (await appliedResponse.json()) as {
      status: string;
      sessionsImported: number;
      templatesImported: number;
      preImportBackup: string;
    };
    expect(applied).toMatchObject({
      status: "imported",
      sessionsImported: 1,
      templatesImported: 0,
    });
    expect(
      existsSync(join(dataDirectory, "backups", applied.preImportBackup)),
    ).toBe(true);
    await expect(
      runtime?.repository.get(sourceSession.id),
    ).resolves.toMatchObject({
      revision: 0,
      session: { id: sourceSession.id, name: "Imported tournament" },
    });

    const retryResponse = await importTournamentBackup(
      createRequest("/api/local/import/backup?action=apply", {
        method: "POST",
        cookie,
        body: rawBackup,
        headers: { "x-twosevencall-backup-confirmation": preview.sourceHash },
      }),
    );
    expect(retryResponse.status).toBe(200);
    await expect(retryResponse.json()).resolves.toMatchObject({
      status: "duplicate",
      sessionsImported: 1,
      templatesImported: 0,
    });
    expect(readdirSync(join(dataDirectory, "backups"))).toEqual([
      applied.preImportBackup,
    ]);
    await expect(runtime?.repository.list()).resolves.toHaveLength(1);
  });

  it("rejects a malformed backup without writing to SQLite", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);
    vi.stubEnv("TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);

    const cookie = await bootstrapHost();
    const response = await importTournamentBackup(
      createRequest("/api/local/import/backup?action=preview", {
        method: "POST",
        cookie,
        body: "{broken-json",
      }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "invalid_backup",
    });
    expect(await getLocalServerRuntime()?.repository.list()).toEqual([]);
    expect(existsSync(join(dataDirectory, "backups"))).toBe(false);
  });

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

  it("edits a draft through host commands with revisions and restores removed players", async () => {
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
          name: "Draft editing test",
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
    const commandPath = `/api/local/sessions/${created.session.id}/commands`;
    const context = {
      params: Promise.resolve({ id: created.session.id }),
    };
    const execute = (
      expectedRevision: number,
      commandId: string,
      command: unknown,
    ) =>
      postCommand(
        createRequest(commandPath, {
          method: "POST",
          cookie,
          body: JSON.stringify({ commandId, expectedRevision, command }),
        }),
        context,
      );

    const updatedSettings = {
      ...settings,
      buyIn: { price: 25, startingStack: 12_000 },
    };
    const updateResponse = await execute(0, "cmd_draft_update_0001", {
      type: "tournament.draft.update",
      name: "Saturday tournament",
      settings: updatedSettings,
    });
    expect(updateResponse.status).toBe(200);
    const updated = (await updateResponse.json()) as {
      status: string;
      current: { session: TournamentSession; revision: number };
    };
    expect(updated.status).toBe("applied");
    expect(updated.current.revision).toBe(1);
    expect(updated.current.session).toMatchObject({
      name: "Saturday tournament",
      settings: { buyIn: { price: 25, startingStack: 12_000 } },
      participants: [
        {
          name: "Anna",
          entries: [
            {
              amount: settings.buyIn.price,
              chips: settings.buyIn.startingStack,
            },
          ],
        },
        {
          name: "Boris",
          entries: [
            {
              amount: settings.buyIn.price,
              chips: settings.buyIn.startingStack,
            },
          ],
        },
      ],
    });
    expect(updated.current.session.events.at(-1)).toMatchObject({
      type: "tournament-renamed",
      previousName: "Draft editing test",
      name: "Saturday tournament",
      actor: { deviceId: "local-host" },
    });

    const addResponse = await execute(1, "cmd_draft_add_player_001", {
      type: "participant.draft.add",
      name: " Clara ",
    });
    expect(addResponse.status).toBe(200);
    const added = (await addResponse.json()) as {
      status: string;
      current: { session: TournamentSession; revision: number };
    };
    expect(added.status).toBe("applied");
    expect(added.current.revision).toBe(2);
    const addedParticipant = added.current.session.participants.at(-1);
    expect(addedParticipant).toMatchObject({
      name: "Clara",
      entries: [{ kind: "buy-in", amount: 25, chips: 12_000 }],
    });
    expect(addedParticipant?.id).toBeTruthy();

    const renameResponse = await execute(2, "cmd_draft_rename_0001", {
      type: "participant.draft.rename",
      participantId: addedParticipant?.id,
      name: "Clara P.",
    });
    expect(renameResponse.status).toBe(200);
    const renamed = (await renameResponse.json()) as {
      status: string;
      current: { session: TournamentSession; revision: number };
    };
    expect(renamed.status).toBe("applied");
    expect(renamed.current.revision).toBe(3);
    expect(renamed.current.session.participants.at(-1)?.name).toBe("Clara P.");

    const removeResponse = await execute(3, "cmd_draft_remove_0001", {
      type: "participant.draft.remove",
      participantId: addedParticipant?.id,
    });
    expect(removeResponse.status).toBe(200);
    const removed = (await removeResponse.json()) as {
      status: string;
      current: { session: TournamentSession; revision: number };
    };
    expect(removed.status).toBe("applied");
    expect(removed.current.revision).toBe(4);
    const removalEvent = removed.current.session.events.at(-1);
    expect(removalEvent?.type).toBe("participant-removed");
    if (removalEvent?.type !== "participant-removed") {
      throw new Error("Draft participant removal event was not recorded.");
    }
    expect(removed.current.session.participants).toHaveLength(2);

    const restoreResponse = await execute(4, "cmd_draft_restore_0001", {
      type: "participant.draft.restore-removal",
      eventId: removalEvent.id,
    });
    expect(restoreResponse.status).toBe(200);
    const restored = (await restoreResponse.json()) as {
      status: string;
      current: { session: TournamentSession; revision: number };
    };
    expect(restored.status).toBe("applied");
    expect(restored.current.revision).toBe(5);
    expect(restored.current.session.participants.at(-1)).toMatchObject({
      id: addedParticipant?.id,
      name: "Clara P.",
      entries: [{ amount: 25, chips: 12_000 }],
    });
    expect(restored.current.session.events.at(-1)).toMatchObject({
      type: "participant-removal-undone",
      undoesEventId: removalEvent.id,
      actor: { deviceId: "local-host" },
    });

    const invalidSettingsResponse = await execute(5, "cmd_draft_invalid_0001", {
      type: "tournament.draft.update",
      settings: {
        ...updatedSettings,
        buyIn: { ...updatedSettings.buyIn, startingStack: 0 },
      },
    });
    expect(invalidSettingsResponse.status).toBe(422);
    await expect(invalidSettingsResponse.json()).resolves.toMatchObject({
      status: "rejected",
      current: { revision: 5 },
    });

    const startResponse = await execute(5, "cmd_draft_start_00001", {
      type: "tournament.start",
    });
    expect(startResponse.status).toBe(200);
    const started = (await startResponse.json()) as {
      current: { session: TournamentSession; revision: number };
    };
    expect(started.current.revision).toBe(6);
    expect(started.current.session.status).toBe("running");

    const editAfterStart = await execute(6, "cmd_draft_locked_0001", {
      type: "participant.draft.rename",
      participantId: addedParticipant?.id,
      name: "Must not change",
    });
    expect(editAfterStart.status).toBe(422);
    await expect(editAfterStart.json()).resolves.toMatchObject({
      status: "rejected",
      current: { revision: 6, session: { status: "running" } },
    });
  });

  it("persists host templates, creates drafts from them and unlinks them on deletion", async () => {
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
          name: "Template source draft",
          settings,
          players: ["Anna", "Boris"],
        }),
      }),
    );
    expect(createdResponse.status).toBe(201);
    const source = (await createdResponse.json()) as {
      session: TournamentSession;
      revision: number;
    };

    const unauthenticated = await getTemplates(
      createRequest("/api/local/templates"),
    );
    expect(unauthenticated.status).toBe(401);

    const unauthenticatedCreate = await createTemplate(
      createRequest("/api/local/templates", {
        method: "POST",
        body: JSON.stringify({ sessionId: source.session.id }),
      }),
    );
    expect(unauthenticatedCreate.status).toBe(401);

    const forgedTemplate = await createTemplate(
      createRequest("/api/local/templates", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          sessionId: source.session.id,
          settings,
        }),
      }),
    );
    expect(forgedTemplate.status).toBe(400);

    const runtime = getLocalServerRuntime();
    const runningSession = {
      ...createSession(),
      id: "running-template-source",
    };
    await runtime?.repository.create(runningSession);
    const runningSave = await createTemplate(
      createRequest("/api/local/templates", {
        method: "POST",
        cookie,
        body: JSON.stringify({ sessionId: runningSession.id }),
      }),
    );
    expect(runningSave.status).toBe(422);

    const savedResponse = await createTemplate(
      createRequest("/api/local/templates", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          sessionId: source.session.id,
          name: "Friday structure",
        }),
      }),
    );
    expect(savedResponse.status).toBe(201);
    const saved = (await savedResponse.json()) as {
      template: {
        id: string;
        name: string;
        settings: TournamentSession["settings"];
        createdAt: number;
        updatedAt: number;
      };
    };
    expect(saved.template).toMatchObject({
      id: expect.stringMatching(/^template-/),
      name: "Friday structure",
      createdAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(saved.template.settings).toEqual(source.session.settings);

    const listResponse = await getTemplates(
      createRequest("/api/local/templates", { cookie }),
    );
    expect(listResponse.status).toBe(200);
    await expect(listResponse.json()).resolves.toMatchObject({
      templates: [{ id: saved.template.id, name: "Friday structure" }],
    });

    const fromTemplateResponse = await createDraftSession(
      createRequest("/api/local/sessions", {
        method: "POST",
        cookie,
        body: JSON.stringify({ templateId: saved.template.id }),
      }),
    );
    expect(fromTemplateResponse.status).toBe(201);
    const fromTemplate = (await fromTemplateResponse.json()) as {
      session: TournamentSession;
      revision: number;
    };
    expect(fromTemplate.revision).toBe(0);
    expect(fromTemplate.session).toMatchObject({
      name: "Friday structure",
      templateId: saved.template.id,
      status: "draft",
      settings: saved.template.settings,
      participants: [],
      events: [],
    });
    expect(fromTemplate.session.id).not.toBe(source.session.id);

    const templateContext = {
      params: Promise.resolve({ id: saved.template.id }),
    };
    const renamedResponse = await renameTemplate(
      createRequest(`/api/local/templates/${saved.template.id}`, {
        method: "PATCH",
        cookie,
        body: JSON.stringify({ name: "Saturday structure" }),
      }),
      templateContext,
    );
    expect(renamedResponse.status).toBe(200);
    await expect(renamedResponse.json()).resolves.toMatchObject({
      template: { id: saved.template.id, name: "Saturday structure" },
    });

    const notifications: Array<{ sessionId: string; revision: number }> = [];
    const unsubscribe = getLocalServerRuntime()?.revisionPublisher.subscribe(
      (item) => notifications.push(item),
    );
    const deletedResponse = await removeTemplate(
      createRequest(`/api/local/templates/${saved.template.id}`, {
        method: "DELETE",
        cookie,
      }),
      templateContext,
    );
    expect(deletedResponse.status).toBe(200);
    await expect(deletedResponse.json()).resolves.toEqual({
      deleted: true,
      updatedSessions: [{ sessionId: fromTemplate.session.id, revision: 1 }],
    });

    const stored = await getLocalServerRuntime()?.repository.get(
      fromTemplate.session.id,
    );
    expect(stored).toMatchObject({
      revision: 1,
      session: { templateId: null, updatedAt: expect.any(Number) },
    });
    expect(
      await getLocalServerRuntime()?.templateRepository.getTemplate(
        saved.template.id,
      ),
    ).toBeNull();
    expect(notifications).toEqual([
      { sessionId: fromTemplate.session.id, revision: 1 },
    ]);
    unsubscribe?.();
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
        body: JSON.stringify({ payload: "x".repeat(300 * 1024) }),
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
