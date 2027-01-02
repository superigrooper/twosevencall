import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { openSqliteTournamentSessionRepository } from "@/server/infrastructure/sqlite/sqliteTournamentSessionRepository";
import type { TournamentSession, TournamentTemplate } from "@/types/tournament";

const NOW = Date.UTC(2026, 11, 29, 10, 0, 0);
const temporaryDirectories: string[] = [];

function createDatabasePath(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-sqlite-"));
  temporaryDirectories.push(directory);
  return join(directory, "tournament.sqlite");
}

function createEvent(id: string, occurredAt = NOW) {
  return {
    id,
    type: "tournament-test-event",
    occurredAt,
    actor: {
      source: "system",
      actorName: "SQLite integration test",
    },
  } as unknown as TournamentSession["events"][number];
}

function createTemplate(id = "template-1"): TournamentTemplate {
  return {
    format: "raise-up-tournament-template",
    schemaVersion: 1,
    id,
    name: "Friday structure",
    settings: {} as TournamentTemplate["settings"],
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function createSession(
  id = "session-1",
  options: {
    events?: TournamentSession["events"];
    processedRemoteCommands?: TournamentSession["processedRemoteCommands"];
  } = {},
): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id,
    templateId: null,
    name: "SQLite integration test",
    status: "draft",
    settings: {},
    participants: [],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: true,
      updatedAt: NOW,
    },
    events: options.events ?? [],
    processedRemoteCommands: options.processedRemoteCommands ?? [],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: null,
    completedAt: null,
  } as unknown as TournamentSession;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("SqliteTournamentSessionRepository", () => {
  it("persists a session to a file and restores it after close and reopen", async () => {
    const databasePath = createDatabasePath();
    const session = createSession();
    const firstRepository = openSqliteTournamentSessionRepository(databasePath);

    await firstRepository.create(session);
    firstRepository.close();

    const reopenedRepository =
      openSqliteTournamentSessionRepository(databasePath);
    try {
      const loaded = await reopenedRepository.get(session.id);

      expect(loaded).toEqual({ session, revision: 0 });
      expect(await reopenedRepository.list()).toEqual([
        {
          session,
          revision: 0,
        },
      ]);
    } finally {
      reopenedRepository.close();
    }
  });

  it("persists one-time device pairings and revocable viewer/remote sessions", async () => {
    const databasePath = createDatabasePath();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const session = {
      ...createSession("local-device-session"),
      status: "running" as const,
      startedAt: NOW,
    };

    try {
      await repository.create(session);
      expect(
        await repository.createPairing({
          pairingId: "remote-pairing-1",
          sessionId: session.id,
          role: "remote",
          tokenHash: "1".repeat(64),
          createdAt: NOW,
          expiresAt: NOW + 5 * 60_000,
        }),
      ).toBe(true);

      repository.close();
      const reopenedRepository =
        openSqliteTournamentSessionRepository(databasePath);
      try {
        const remoteClaim = await reopenedRepository.claimPairing({
          tokenHash: "1".repeat(64),
          deviceId: "remote-device-1",
          deviceTokenHash: "2".repeat(64),
          now: NOW + 1_000,
          deviceExpiresAt: NOW + 12 * 60 * 60_000,
        });
        expect(remoteClaim).toEqual({
          status: "claimed",
          deviceId: "remote-device-1",
          sessionId: session.id,
          role: "remote",
          expiresAt: NOW + 12 * 60 * 60_000,
        });
        expect(
          await reopenedRepository.claimPairing({
            tokenHash: "1".repeat(64),
            deviceId: "remote-device-replay",
            deviceTokenHash: "5".repeat(64),
            now: NOW + 2_000,
            deviceExpiresAt: NOW + 12 * 60 * 60_000,
          }),
        ).toEqual({ status: "invalid" });

        await expect(
          reopenedRepository.createPairing({
            pairingId: "remote-pairing-2",
            sessionId: session.id,
            role: "remote",
            tokenHash: "3".repeat(64),
            createdAt: NOW + 2_000,
            expiresAt: NOW + 5 * 60_000,
          }),
        ).resolves.toBe(true);
        expect(
          await reopenedRepository.claimPairing({
            tokenHash: "3".repeat(64),
            deviceId: "remote-device-2",
            deviceTokenHash: "6".repeat(64),
            now: NOW + 3_000,
            deviceExpiresAt: NOW + 12 * 60 * 60_000,
          }),
        ).toEqual({ status: "remote-busy" });

        await expect(
          reopenedRepository.createPairing({
            pairingId: "viewer-pairing-1",
            sessionId: session.id,
            role: "viewer",
            tokenHash: "4".repeat(64),
            createdAt: NOW + 3_000,
            expiresAt: NOW + 5 * 60_000,
          }),
        ).resolves.toBe(true);
        expect(
          await reopenedRepository.claimPairing({
            tokenHash: "4".repeat(64),
            deviceId: "viewer-device-1",
            deviceTokenHash: "7".repeat(64),
            now: NOW + 4_000,
            deviceExpiresAt: NOW + 12 * 60 * 60_000,
          }),
        ).toMatchObject({
          status: "claimed",
          role: "viewer",
          sessionId: session.id,
        });

        const activeDevices = await reopenedRepository.listDeviceSessions(
          session.id,
          NOW + 5_000,
        );
        expect(activeDevices.map((device) => device.role)).toEqual([
          "remote",
          "viewer",
        ]);
        expect(activeDevices[0]).not.toHaveProperty("tokenHash");
        expect(
          await reopenedRepository.authenticateDeviceSession({
            deviceId: "remote-device-1",
            tokenHash: "2".repeat(64),
            now: NOW + 6_000,
          }),
        ).toMatchObject({
          deviceId: "remote-device-1",
          role: "remote",
          lastSeenAt: NOW + 6_000,
        });

        expect(
          await reopenedRepository.revokeDeviceSession(
            session.id,
            "remote-device-1",
            NOW + 7_000,
          ),
        ).toBe(true);
        expect(
          await reopenedRepository.authenticateDeviceSession({
            deviceId: "remote-device-1",
            tokenHash: "2".repeat(64),
            now: NOW + 8_000,
          }),
        ).toBeNull();

        expect(
          await reopenedRepository.revokeDeviceSessions(
            session.id,
            NOW + 9_000,
          ),
        ).toBe(1);
        expect(
          await reopenedRepository.listDeviceSessions(session.id, NOW + 10_000),
        ).toEqual([]);
        expect(
          await reopenedRepository.revokePendingPairings(
            session.id,
            NOW + 11_000,
          ),
        ).toBe(1);
      } finally {
        reopenedRepository.close();
      }
    } finally {
      // The first connection was closed before reopening.
      try {
        repository.close();
      } catch {
        // It is already closed.
      }
    }
  });

  it("keeps a device request pending until host approval and issues a device session atomically", async () => {
    const databasePath = createDatabasePath();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const session = {
      ...createSession("approved-device-session"),
      status: "running" as const,
      startedAt: NOW,
    };

    try {
      await repository.create(session);
      await expect(
        repository.createPairing({
          pairingId: "approval-pairing-1",
          sessionId: session.id,
          role: "viewer",
          tokenHash: "a".repeat(64),
          createdAt: NOW,
          expiresAt: NOW + 5 * 60_000,
        }),
      ).resolves.toBe(true);

      const created = await repository.createPairingRequest({
        pairingTokenHash: "a".repeat(64),
        requestId: "approval-request-1",
        deviceId: "approved-viewer-device",
        requestTokenHash: "b".repeat(64),
        deviceTokenHash: "c".repeat(64),
        confirmationCode: "482913",
        now: NOW + 1_000,
        expiresAt: NOW + 2 * 60_000,
      });
      expect(created).toMatchObject({
        status: "pending",
        request: {
          requestId: "approval-request-1",
          sessionId: session.id,
          deviceId: "approved-viewer-device",
          role: "viewer",
          confirmationCode: "482913",
          expiresAt: NOW + 2 * 60_000,
        },
      });

      const pending = await repository.listPendingPairingRequests(
        session.id,
        NOW + 2_000,
      );
      expect(pending).toHaveLength(1);
      expect(pending[0]).toMatchObject({
        requestId: "approval-request-1",
        confirmationCode: "482913",
      });
      expect(JSON.stringify(pending)).not.toContain("requestTokenHash");
      expect(JSON.stringify(pending)).not.toContain("deviceTokenHash");

      await expect(
        repository.getPairingRequestStatus({
          requestTokenHash: "b".repeat(64),
          deviceTokenHash: "c".repeat(64),
          now: NOW + 3_000,
        }),
      ).resolves.toMatchObject({
        status: "pending",
        expiresAt: NOW + 2 * 60_000,
      });
      expect(
        await repository.authenticateDeviceSession({
          deviceId: "approved-viewer-device",
          tokenHash: "c".repeat(64),
          now: NOW + 3_000,
        }),
      ).toBeNull();

      const approved = await repository.decidePairingRequest({
        sessionId: session.id,
        requestId: "approval-request-1",
        decision: "approve",
        now: NOW + 4_000,
        deviceExpiresAt: NOW + 12 * 60 * 60_000,
      });
      expect(approved).toMatchObject({
        status: "approved",
        device: {
          deviceId: "approved-viewer-device",
          sessionId: session.id,
          role: "viewer",
          createdAt: NOW + 4_000,
        },
      });

      await expect(
        repository.getPairingRequestStatus({
          requestTokenHash: "b".repeat(64),
          deviceTokenHash: "c".repeat(64),
          now: NOW + 5_000,
        }),
      ).resolves.toMatchObject({
        status: "approved",
        device: {
          deviceId: "approved-viewer-device",
          role: "viewer",
        },
      });

      await expect(
        repository.createPairing({
          pairingId: "later-pairing",
          sessionId: session.id,
          role: "viewer",
          tokenHash: "d".repeat(64),
          createdAt: NOW + 6 * 60_000,
          expiresAt: NOW + 11 * 60_000,
        }),
      ).resolves.toBe(true);

      await expect(
        repository.getPairingRequestStatus({
          requestTokenHash: "b".repeat(64),
          deviceTokenHash: "c".repeat(64),
          now: NOW + 6 * 60_000,
        }),
      ).resolves.toMatchObject({
        status: "approved",
        device: { deviceId: "approved-viewer-device" },
      });

      await expect(
        repository.createPairingRequest({
          pairingTokenHash: "a".repeat(64),
          requestId: "approval-request-reload",
          deviceId: "replacement-device-id",
          requestTokenHash: "b".repeat(64),
          deviceTokenHash: "c".repeat(64),
          confirmationCode: "999999",
          now: NOW + 6_000,
          expiresAt: NOW + 2 * 60_000,
        }),
      ).resolves.toMatchObject({
        status: "pending",
        request: {
          requestId: "approval-request-1",
          deviceId: "approved-viewer-device",
          confirmationCode: "482913",
        },
      });
      await expect(
        repository.authenticateDeviceSession({
          deviceId: "approved-viewer-device",
          tokenHash: "c".repeat(64),
          now: NOW + 6_000,
        }),
      ).resolves.toMatchObject({
        deviceId: "approved-viewer-device",
        role: "viewer",
      });
      await expect(
        repository.listPendingPairingRequests(session.id, NOW + 6_000),
      ).resolves.toEqual([]);
    } finally {
      repository.close();
    }
  });

  it("imports legacy remote receipts and prevents an old command from running again", async () => {
    const databasePath = createDatabasePath();
    const session = createSession("session-legacy", {
      processedRemoteCommands: [
        {
          commandId: "legacy-command-1",
          status: "applied",
          message: null,
          processedAt: NOW - 1_000,
        },
      ],
    });
    const repository = openSqliteTournamentSessionRepository(databasePath);

    try {
      await repository.create(session);
      const result = await repository.commitCommand({
        sessionId: session.id,
        commandId: "legacy-command-1",
        payloadHash: "hash-after-import",
        expectedRevision: 0,
        processedAt: NOW,
        outcome: {
          status: "applied",
          session: { ...session, name: "Must not be applied" },
        },
      });

      expect(result.status).toBe("duplicate");
      if (result.status !== "duplicate") {
        throw new Error("Expected the legacy command to be recognized.");
      }
      expect(result.receipt.payloadHash).toBeNull();
      expect(result.receipt.processedAt).toBe(NOW - 1_000);
      expect(result.current?.session.name).toBe(session.name);
      expect(result.current?.revision).toBe(0);
    } finally {
      repository.close();
    }
  });

  it("commits the aggregate, new events and command receipt in one revision", async () => {
    const databasePath = createDatabasePath();
    const session = createSession();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const newEvent = createEvent("event-1", NOW + 1);

    try {
      await repository.create(session);
      const updatedSession = {
        ...session,
        name: "Updated tournament",
        updatedAt: NOW + 1,
        events: [...session.events, newEvent],
      };
      const result = await repository.commitCommand({
        sessionId: session.id,
        commandId: "command-1",
        payloadHash: "hash-command-1",
        expectedRevision: 0,
        processedAt: NOW + 1,
        outcome: { status: "applied", session: updatedSession },
      });

      expect(result.status).toBe("applied");
      if (result.status !== "applied") {
        throw new Error("Expected the command to be applied.");
      }
      expect(result.current).toEqual({
        session: updatedSession,
        revision: 1,
      });
      expect(result.receipt.payloadHash).toBe("hash-command-1");

      const inspection = new Database(databasePath);
      try {
        expect(
          Number(
            (
              inspection
                .prepare("SELECT COUNT(*) AS count FROM tournament_events")
                .get() as { count: number }
            ).count,
          ),
        ).toBe(1);
        expect(
          Number(
            (
              inspection
                .prepare("SELECT COUNT(*) AS count FROM command_receipts")
                .get() as { count: number }
            ).count,
          ),
        ).toBe(1);
        expect(
          (
            inspection.prepare("PRAGMA integrity_check").get() as {
              integrity_check: string;
            }
          ).integrity_check,
        ).toBe("ok");
      } finally {
        inspection.close();
      }
    } finally {
      repository.close();
    }
  });

  it("returns duplicate for the same payload and rejects reuse with a different payload", async () => {
    const databasePath = createDatabasePath();
    const session = createSession();
    const repository = openSqliteTournamentSessionRepository(databasePath);

    try {
      await repository.create(session);
      const first = await repository.commitCommand({
        sessionId: session.id,
        commandId: "command-idempotent",
        payloadHash: "hash-original",
        expectedRevision: 0,
        processedAt: NOW + 1,
        outcome: {
          status: "applied",
          session: { ...session, name: "First result", updatedAt: NOW + 1 },
        },
      });
      expect(first.status).toBe("applied");

      const duplicate = await repository.commitCommand({
        sessionId: session.id,
        commandId: "command-idempotent",
        payloadHash: "hash-original",
        expectedRevision: 1,
        processedAt: NOW + 2,
        outcome: {
          status: "applied",
          session: { ...session, name: "Must not be applied" },
        },
      });
      expect(duplicate.status).toBe("duplicate");

      const reused = await repository.commitCommand({
        sessionId: session.id,
        commandId: "command-idempotent",
        payloadHash: "hash-different",
        expectedRevision: 1,
        processedAt: NOW + 3,
        outcome: {
          status: "applied",
          session: { ...session, name: "Must not be applied either" },
        },
      });
      expect(reused.status).toBe("idempotency-key-reuse");
      if (reused.status !== "idempotency-key-reuse") {
        throw new Error("Expected an idempotency key reuse result.");
      }
      expect(reused.current?.revision).toBe(1);
      expect(reused.current?.session.name).toBe("First result");
      expect(reused.receipt.payloadHash).toBe("hash-original");
    } finally {
      repository.close();
    }
  });

  it("rejects stale revisions and records rejected commands without changing the session", async () => {
    const databasePath = createDatabasePath();
    const session = createSession();
    const repository = openSqliteTournamentSessionRepository(databasePath);

    try {
      await repository.create(session);
      const conflict = await repository.commitCommand({
        sessionId: session.id,
        commandId: "stale-command",
        payloadHash: "hash-stale",
        expectedRevision: 1,
        processedAt: NOW + 1,
        outcome: {
          status: "applied",
          session: { ...session, name: "Stale update" },
        },
      });
      expect(conflict.status).toBe("conflict");

      const rejected = await repository.commitCommand({
        sessionId: session.id,
        commandId: "rejected-command",
        payloadHash: "hash-rejected",
        expectedRevision: 0,
        processedAt: NOW + 2,
        outcome: {
          status: "rejected",
          code: "invalid_transition",
          message: "The requested transition is not allowed.",
        },
      });
      expect(rejected.status).toBe("rejected");
      if (rejected.status !== "rejected") {
        throw new Error("Expected the command to be rejected.");
      }
      expect(rejected.current).toEqual({ session, revision: 0 });
      expect(rejected.receipt.revision).toBe(0);
      expect(rejected.receipt.code).toBe("invalid_transition");

      const retry = await repository.commitCommand({
        sessionId: session.id,
        commandId: "rejected-command",
        payloadHash: "hash-rejected",
        expectedRevision: 0,
        processedAt: NOW + 3,
        outcome: {
          status: "rejected",
          code: "invalid_transition",
          message: "Retry must return the original receipt.",
        },
      });
      expect(retry.status).toBe("duplicate");
    } finally {
      repository.close();
    }
  });

  it("rolls back the aggregate update and receipt when inserting a new event fails", async () => {
    const databasePath = createDatabasePath();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const firstSession = createSession("session-with-event", {
      events: [createEvent("event-already-used")],
    });
    const targetSession = createSession("session-to-update");

    try {
      await repository.create(firstSession);
      await repository.create(targetSession);

      await expect(
        repository.commitCommand({
          sessionId: targetSession.id,
          commandId: "command-rollback",
          payloadHash: "hash-rollback",
          expectedRevision: 0,
          processedAt: NOW + 1,
          outcome: {
            status: "applied",
            session: {
              ...targetSession,
              name: "Must roll back",
              updatedAt: NOW + 1,
              events: [
                ...targetSession.events,
                createEvent("event-already-used", NOW + 1),
              ],
            },
          },
        }),
      ).rejects.toThrow();

      expect(await repository.get(targetSession.id)).toEqual({
        session: targetSession,
        revision: 0,
      });

      const retry = await repository.commitCommand({
        sessionId: targetSession.id,
        commandId: "command-rollback",
        payloadHash: "hash-rollback",
        expectedRevision: 0,
        processedAt: NOW + 2,
        outcome: {
          status: "applied",
          session: {
            ...targetSession,
            name: "Successfully retried",
            updatedAt: NOW + 2,
          },
        },
      });
      expect(retry.status).toBe("applied");
    } finally {
      repository.close();
    }
  });

  it("persists, renames and deletes templates while clearing linked session references", async () => {
    const databasePath = createDatabasePath();
    const session = {
      ...createSession(),
      templateId: "template-1",
    };
    const template = createTemplate();
    const repository = openSqliteTournamentSessionRepository(databasePath);

    try {
      await repository.createTemplate(template);
      await repository.create(session);

      const renamed = await repository.updateTemplate({
        ...template,
        name: "Saturday structure",
        updatedAt: NOW + 1,
      });
      expect(renamed).toMatchObject({
        ...template,
        name: "Saturday structure",
        updatedAt: NOW + 1,
      });

      const deletion = await repository.deleteTemplate(template.id, NOW + 2);
      expect(deletion).toEqual({
        deleted: true,
        updatedSessions: [
          {
            session: {
              ...session,
              templateId: null,
              updatedAt: NOW + 2,
            },
            revision: 1,
          },
        ],
      });
      expect(await repository.getTemplate(template.id)).toBeNull();
      expect(await repository.get(session.id)).toEqual({
        session: {
          ...session,
          templateId: null,
          updatedAt: NOW + 2,
        },
        revision: 1,
      });
      expect(await repository.deleteTemplate(template.id, NOW + 3)).toEqual({
        deleted: false,
        updatedSessions: [],
      });
    } finally {
      repository.close();
    }

    const reopened = openSqliteTournamentSessionRepository(databasePath);
    try {
      expect(await reopened.listTemplates()).toEqual([]);
      expect(await reopened.get(session.id)).toMatchObject({
        revision: 1,
        session: { templateId: null },
      });
    } finally {
      reopened.close();
    }
  });

  it("atomically saves templates from the expected draft revision and creates linked sessions only while the template exists", async () => {
    const databasePath = createDatabasePath();
    const source = createSession("template-source");
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const candidate = {
      ...createTemplate("atomic-template"),
      settings: {
        untrusted: true,
      } as unknown as TournamentTemplate["settings"],
    };

    try {
      await repository.create(source);

      expect(
        await repository.createTemplateFromDraft(candidate, source.id, 1),
      ).toBeNull();

      const saved = await repository.createTemplateFromDraft(
        candidate,
        source.id,
        0,
      );
      expect(saved).toEqual(candidate);

      const linkedSession = {
        ...createSession("template-derived-session"),
        templateId: candidate.id,
      };
      const created = await repository.createSessionFromTemplate(linkedSession);
      expect(created).toEqual({ session: linkedSession, revision: 0 });

      const runningSource = {
        ...source,
        status: "running" as const,
        updatedAt: NOW + 1,
      };
      const started = await repository.commitCommand({
        sessionId: source.id,
        commandId: "template-source-start",
        payloadHash: "template-source-start-hash",
        expectedRevision: 0,
        processedAt: NOW + 1,
        outcome: { status: "applied", session: runningSource },
      });
      expect(started.status).toBe("applied");

      expect(
        await repository.createTemplateFromDraft(
          { ...candidate, id: "template-after-start" },
          source.id,
          1,
        ),
      ).toBeNull();

      const deletion = await repository.deleteTemplate(candidate.id, NOW + 2);
      expect(deletion).toMatchObject({
        deleted: true,
        updatedSessions: [
          {
            session: { id: linkedSession.id, templateId: null },
            revision: 1,
          },
        ],
      });
      expect(
        await repository.createSessionFromTemplate({
          ...createSession("must-not-be-created"),
          templateId: candidate.id,
        }),
      ).toBeNull();
      expect(await repository.get("must-not-be-created")).toBeNull();
    } finally {
      repository.close();
    }
  });

  it("upgrades an existing schema-v1 database to schema v5 without changing saved sessions", async () => {
    const databasePath = createDatabasePath();
    const session = createSession("legacy-session");
    const initialRepository =
      openSqliteTournamentSessionRepository(databasePath);
    await initialRepository.create(session);
    initialRepository.close();

    const legacyDatabase = new Database(databasePath);
    try {
      legacyDatabase.exec(
        `DROP TABLE tournament_templates;
         DROP TABLE local_device_pairing_requests;
         DROP TABLE local_device_sessions;
         DROP TABLE local_device_pairings;
         DELETE FROM schema_migrations WHERE version >= 2;
         PRAGMA user_version = 1;`,
      );
    } finally {
      legacyDatabase.close();
    }

    const upgradedRepository =
      openSqliteTournamentSessionRepository(databasePath);
    try {
      expect(await upgradedRepository.get(session.id)).toEqual({
        session,
        revision: 0,
      });
      expect(await upgradedRepository.listTemplates()).toEqual([]);
      const inspection = new Database(databasePath);
      try {
        expect(inspection.pragma("user_version", { simple: true })).toBe(5);
        expect(
          inspection
            .prepare(
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'backup_imports'",
            )
            .get(),
        ).toBeTruthy();
        const deviceTables = inspection
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('local_device_pairing_requests', 'local_device_pairings', 'local_device_sessions') ORDER BY name",
          )
          .all() as Array<{ name: string }>;
        expect(deviceTables.map((table) => table.name)).toEqual([
          "local_device_pairing_requests",
          "local_device_pairings",
          "local_device_sessions",
        ]);
      } finally {
        inspection.close();
      }
    } finally {
      upgradedRepository.close();
    }
  });

  it("imports a backup atomically and makes retries idempotent", async () => {
    const databasePath = createDatabasePath();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const template = createTemplate("backup-import-template");
    const session = {
      ...createSession("backup-import-session", {
        events: [createEvent("backup-import-event")],
        processedRemoteCommands: [
          {
            commandId: "legacy-command-0001",
            status: "applied" as const,
            message: null,
            processedAt: NOW,
          },
        ],
      }),
      templateId: template.id,
    };
    const input = {
      sourceHash: "a".repeat(64),
      importedAt: NOW + 1,
      sessions: [session],
      templates: [template],
    };

    try {
      await expect(repository.importBackup(input)).resolves.toEqual({
        status: "imported",
        sessionsImported: 1,
        templatesImported: 1,
      });
      await expect(repository.get(session.id)).resolves.toMatchObject({
        revision: 0,
        session: {
          id: session.id,
          templateId: template.id,
          events: [{ id: "backup-import-event" }],
        },
      });
      await expect(repository.getTemplate(template.id)).resolves.toEqual(
        template,
      );
      await expect(
        repository.getCommandReceipt(session.id, "legacy-command-0001"),
      ).resolves.toMatchObject({ status: "applied", revision: 0 });

      await expect(repository.importBackup(input)).resolves.toEqual({
        status: "duplicate",
        sessionsImported: 1,
        templatesImported: 1,
      });
      await expect(repository.list()).resolves.toHaveLength(1);
      await expect(repository.listTemplates()).resolves.toHaveLength(1);
    } finally {
      repository.close();
    }

    const reopened = openSqliteTournamentSessionRepository(databasePath);
    try {
      await expect(reopened.get(session.id)).resolves.toMatchObject({
        session: { name: session.name, templateId: template.id },
        revision: 0,
      });
      const inspection = new Database(databasePath);
      try {
        expect(inspection.pragma("integrity_check", { simple: true })).toBe(
          "ok",
        );
      } finally {
        inspection.close();
      }
    } finally {
      reopened.close();
    }
  });

  it("rejects ID and event conflicts without importing any part of the backup", async () => {
    const databasePath = createDatabasePath();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const existing = createSession("existing-session", {
      events: [createEvent("global-event-id")],
    });
    const candidateTemplate = createTemplate("candidate-template");
    const candidate = {
      ...createSession("candidate-session", {
        events: [createEvent("global-event-id")],
      }),
      templateId: candidateTemplate.id,
    };

    try {
      await repository.create(existing);
      await expect(
        repository.importBackup({
          sourceHash: "b".repeat(64),
          importedAt: NOW + 1,
          sessions: [candidate],
          templates: [candidateTemplate],
        }),
      ).resolves.toEqual({
        status: "conflict",
        sessionIds: [],
        templateIds: [],
        eventIds: ["global-event-id"],
      });
      await expect(repository.get(candidate.id)).resolves.toBeNull();
      await expect(
        repository.getTemplate(candidateTemplate.id),
      ).resolves.toBeNull();
      await expect(repository.list()).resolves.toHaveLength(1);

      await expect(
        repository.importBackup({
          sourceHash: "c".repeat(64),
          importedAt: NOW + 2,
          sessions: [existing],
          templates: [],
        }),
      ).resolves.toMatchObject({
        status: "conflict",
        sessionIds: ["existing-session"],
      });
    } finally {
      repository.close();
    }
  });

  it("rolls back the aggregate update and receipt when an event write is interrupted", async () => {
    const databasePath = createDatabasePath();
    const session = createSession("interrupted-write-session");
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const inspection = new Database(databasePath);
    const updatedSession = {
      ...session,
      name: "Must be rolled back",
      updatedAt: NOW + 1,
      events: [createEvent("interrupted-write-event", NOW + 1)],
    };
    const command = {
      sessionId: session.id,
      commandId: "interrupted-write-command",
      payloadHash: "interrupted-write-payload",
      expectedRevision: 0,
      processedAt: NOW + 1,
      outcome: { status: "applied" as const, session: updatedSession },
    };

    try {
      await repository.create(session);
      inspection.exec(`
        CREATE TRIGGER reject_interrupted_event
        BEFORE INSERT ON tournament_events
        BEGIN
          SELECT RAISE(ABORT, 'simulated interrupted write');
        END;
      `);

      await expect(repository.commitCommand(command)).rejects.toThrow(
        "simulated interrupted write",
      );
      await expect(repository.get(session.id)).resolves.toEqual({
        session,
        revision: 0,
      });
      await expect(
        repository.getCommandReceipt(session.id, command.commandId),
      ).resolves.toBeNull();
      expect(inspection.pragma("integrity_check", { simple: true })).toBe("ok");

      inspection.exec("DROP TRIGGER reject_interrupted_event");
      await expect(repository.commitCommand(command)).resolves.toMatchObject({
        status: "applied",
        current: { revision: 1, session: { name: "Must be rolled back" } },
      });
    } finally {
      inspection.close();
      repository.close();
    }

    const reopened = openSqliteTournamentSessionRepository(databasePath);
    try {
      await expect(reopened.get(session.id)).resolves.toMatchObject({
        revision: 1,
        session: {
          name: "Must be rolled back",
          events: [{ id: "interrupted-write-event" }],
        },
      });
    } finally {
      reopened.close();
    }
  });

  it("rolls back a command when SQLite reaches its configured maximum page count", async () => {
    const databasePath = createDatabasePath();
    const session = createSession("full-database-session");
    const initialRepository =
      openSqliteTournamentSessionRepository(databasePath);

    await initialRepository.create(session);
    initialRepository.close();

    const constrainedDatabase = new Database(databasePath);
    const pageCount = Number(
      constrainedDatabase.pragma("page_count", { simple: true }),
    );
    expect(pageCount).toBeGreaterThan(0);
    expect(
      Number(
        constrainedDatabase.pragma(`max_page_count = ${pageCount}`, {
          simple: true,
        }),
      ),
    ).toBe(pageCount);

    const repository = openSqliteTournamentSessionRepository(
      databasePath,
      constrainedDatabase,
    );
    try {
      const oversizedSession = {
        ...session,
        name: "Tournament".repeat(300_000),
        updatedAt: NOW + 1,
      };
      await expect(
        repository.commitCommand({
          sessionId: session.id,
          commandId: "full-database-command",
          payloadHash: "full-database-payload",
          expectedRevision: 0,
          processedAt: NOW + 1,
          outcome: { status: "applied", session: oversizedSession },
        }),
      ).rejects.toMatchObject({ code: "SQLITE_FULL" });
      await expect(repository.get(session.id)).resolves.toEqual({
        session,
        revision: 0,
      });
      await expect(
        repository.getCommandReceipt(session.id, "full-database-command"),
      ).resolves.toBeNull();
      expect(
        constrainedDatabase.pragma("integrity_check", { simple: true }),
      ).toBe("ok");
    } finally {
      repository.close();
    }

    const reopened = openSqliteTournamentSessionRepository(databasePath);
    try {
      await expect(reopened.get(session.id)).resolves.toEqual({
        session,
        revision: 0,
      });
    } finally {
      reopened.close();
    }
  });

  it("fails closed on a corrupt SQLite page without overwriting the damaged database", async () => {
    const databasePath = createDatabasePath();
    const repository = openSqliteTournamentSessionRepository(databasePath);
    await repository.create(createSession("corrupt-page-session"));
    repository.close();

    const corruptedBytes = readFileSync(databasePath);
    expect(corruptedBytes.subarray(0, 16).toString("utf8")).toBe(
      "SQLite format 3\u0000",
    );
    corruptedBytes[100] = 0xff;
    writeFileSync(databasePath, corruptedBytes);

    expect(() => openSqliteTournamentSessionRepository(databasePath)).toThrow();
    expect(readFileSync(databasePath)).toEqual(corruptedBytes);
  });

  it("restores a running timer after the SQLite connection is closed and reopened", async () => {
    const databasePath = createDatabasePath();
    const session: TournamentSession = {
      ...createSession("active-timer-restart-session"),
      status: "running",
      startedAt: NOW,
      updatedAt: NOW + 10_000,
      timer: {
        currentRowIndex: 2,
        secondsRemaining: 137,
        isPaused: false,
        updatedAt: NOW + 10_000,
      },
    };
    const firstRepository = openSqliteTournamentSessionRepository(databasePath);

    await firstRepository.create(session);
    firstRepository.close();

    const reopened = openSqliteTournamentSessionRepository(databasePath);
    try {
      await expect(reopened.get(session.id)).resolves.toEqual({
        session,
        revision: 0,
      });
      expect(await reopened.get(session.id)).toMatchObject({
        session: {
          status: "running",
          timer: {
            currentRowIndex: 2,
            secondsRemaining: 137,
            isPaused: false,
            updatedAt: NOW + 10_000,
          },
        },
      });
    } finally {
      reopened.close();
    }
  });

  it("creates a backup that can be reopened, replayed and written to", async () => {
    const databasePath = createDatabasePath();
    const backupPath = `${databasePath}.backup`;
    const session: TournamentSession = {
      ...createSession(),
      status: "running",
      startedAt: NOW,
      updatedAt: NOW,
      timer: {
        currentRowIndex: 2,
        secondsRemaining: 147,
        isPaused: false,
        updatedAt: NOW,
      },
    };
    const repository = openSqliteTournamentSessionRepository(databasePath);
    const committedSession: TournamentSession = {
      ...session,
      name: "Committed before backup",
      updatedAt: NOW + 1,
      timer: {
        ...session.timer,
        secondsRemaining: 137,
        updatedAt: NOW + 1,
      },
    };
    const template = createTemplate("backup-template");

    try {
      await repository.createTemplate(template);
      await repository.create(session);
      const committed = await repository.commitCommand({
        sessionId: session.id,
        commandId: "backup-command-1",
        payloadHash: "hash-backup-command-1",
        expectedRevision: 0,
        processedAt: NOW + 1,
        outcome: { status: "applied", session: committedSession },
      });
      expect(committed.status).toBe("applied");

      await repository.backupTo(backupPath);
    } finally {
      repository.close();
    }

    const restoredRepository =
      openSqliteTournamentSessionRepository(backupPath);
    try {
      expect(await restoredRepository.get(session.id)).toEqual({
        session: committedSession,
        revision: 1,
      });
      expect(await restoredRepository.get(session.id)).toMatchObject({
        session: {
          status: "running",
          timer: {
            currentRowIndex: 2,
            secondsRemaining: 137,
            isPaused: false,
            updatedAt: NOW + 1,
          },
        },
      });
      expect(await restoredRepository.getTemplate(template.id)).toEqual(
        template,
      );

      const replay = await restoredRepository.commitCommand({
        sessionId: session.id,
        commandId: "backup-command-1",
        payloadHash: "hash-backup-command-1",
        expectedRevision: 1,
        processedAt: NOW + 2,
        outcome: {
          status: "applied",
          session: { ...committedSession, name: "Must not replay" },
        },
      });
      expect(replay.status).toBe("duplicate");

      const afterRestore = await restoredRepository.commitCommand({
        sessionId: session.id,
        commandId: "backup-command-2",
        payloadHash: "hash-backup-command-2",
        expectedRevision: 1,
        processedAt: NOW + 3,
        outcome: {
          status: "applied",
          session: {
            ...committedSession,
            name: "Writable after restore",
            updatedAt: NOW + 3,
          },
        },
      });
      expect(afterRestore.status).toBe("applied");
      expect(await restoredRepository.get(session.id)).toEqual({
        session: {
          ...committedSession,
          name: "Writable after restore",
          updatedAt: NOW + 3,
        },
        revision: 2,
      });

      const inspection = new Database(backupPath);
      try {
        expect(inspection.pragma("integrity_check", { simple: true })).toBe(
          "ok",
        );
      } finally {
        inspection.close();
      }
    } finally {
      restoredRepository.close();
    }
  });

  it("rolls back an uncommitted transaction after the writer process is killed", async () => {
    const databasePath = createDatabasePath();
    const session = createSession("process-crash-recovery", {
      events: [createEvent("committed-before-crash")],
    });
    const repository = openSqliteTournamentSessionRepository(databasePath);
    await repository.create(session);
    repository.close();

    const workerScript = [
      'const Database = require("better-sqlite3");',
      "const database = new Database(process.env.LOCAL_SERVER_SQLITE_PATH);",
      "const sessionId = process.env.LOCAL_SERVER_SQLITE_SESSION_ID;",
      'database.exec("BEGIN IMMEDIATE");',
      "database",
      '  .prepare("UPDATE tournament_sessions SET state_json = ? WHERE id = ?")',
      '  .run(JSON.stringify({ name: "uncommitted change" }), sessionId);',
      "database",
      '  .prepare("INSERT INTO tournament_events (event_id, session_id, event_json, occurred_at) VALUES (?, ?, ?, ?)")',
      "  .run(",
      '    "uncommitted-after-process-kill",',
      "    sessionId,",
      "    JSON.stringify({",
      '      id: "uncommitted-after-process-kill",',
      '      type: "crash-test",',
      "      occurredAt: 1,",
      '      actor: { source: "system", actorName: "Crash worker" },',
      "    }),",
      "    1,",
      "  );",
      'process.stdout.write("transaction-open");',
      "setInterval(() => {}, 1_000);",
    ].join("\n");
    const worker = spawn(process.execPath, ["-e", workerScript], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        LOCAL_SERVER_SQLITE_PATH: databasePath,
        LOCAL_SERVER_SQLITE_SESSION_ID: session.id,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let workerError = "";

    try {
      await new Promise<void>((resolve, reject) => {
        let output = "";
        let settled = false;
        const timeout = setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(
            new Error(
              `SQLite crash worker did not open its transaction. ${workerError}`,
            ),
          );
        }, 8_000);

        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        };

        worker.stdout.on("data", (chunk: Buffer) => {
          output += chunk.toString();
          if (output.includes("transaction-open")) finish();
        });
        worker.stderr.on("data", (chunk: Buffer) => {
          workerError += chunk.toString();
        });
        worker.once("error", finish);
        worker.once("exit", (code, signal) => {
          finish(
            new Error(
              `SQLite crash worker exited before opening its transaction (${code}, ${signal}). ${workerError}`,
            ),
          );
        });
      });

      const terminated = new Promise<void>((resolve, reject) => {
        worker.once("error", reject);
        worker.once("exit", () => resolve());
      });
      expect(worker.kill("SIGKILL")).toBe(true);
      await terminated;
    } finally {
      if (worker.exitCode === null && worker.signalCode === null) {
        const terminated = new Promise<void>((resolve) => {
          worker.once("exit", () => resolve());
        });
        worker.kill("SIGKILL");
        await terminated;
      }
    }

    const recoveredRepository =
      openSqliteTournamentSessionRepository(databasePath);
    try {
      await expect(recoveredRepository.get(session.id)).resolves.toEqual({
        session,
        revision: 0,
      });
    } finally {
      recoveredRepository.close();
    }

    const inspection = new Database(databasePath);
    try {
      expect(
        inspection
          .prepare("SELECT event_id FROM tournament_events WHERE event_id = ?")
          .all("uncommitted-after-process-kill"),
      ).toEqual([]);
      expect(inspection.pragma("integrity_check", { simple: true })).toBe("ok");
    } finally {
      inspection.close();
    }

    const writableRepository =
      openSqliteTournamentSessionRepository(databasePath);
    try {
      const updatedSession = {
        ...session,
        name: "Writable after process crash",
        updatedAt: NOW + 1,
      };
      await expect(
        writableRepository.commitCommand({
          sessionId: session.id,
          commandId: "after-process-crash",
          payloadHash: "after-process-crash-hash",
          expectedRevision: 0,
          processedAt: NOW + 1,
          outcome: { status: "applied", session: updatedSession },
        }),
      ).resolves.toMatchObject({ status: "applied" });
      await expect(writableRepository.get(session.id)).resolves.toEqual({
        session: updatedSession,
        revision: 1,
      });
    } finally {
      writableRepository.close();
    }
  }, 15_000);
});
