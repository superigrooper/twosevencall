import { describe, expect, it } from "vitest";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { prepareTournamentBackupImport } from "./prepareTournamentBackupImport";

function createSession(id: string, templateId: string | null = null) {
  const now = Date.UTC(2026, 11, 30, 10, 0, 0);
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id,
    templateId,
    name: "Saturday tournament",
    status: "draft",
    settings: createDefaultTournamentSettings(),
    participants: [
      {
        id: id + "-player",
        name: "Anna",
        status: "active",
        entries: [
          {
            id: id + "-entry",
            kind: "buy-in",
            amount: 25,
            chips: 12_000,
            levelNumber: null,
            createdAt: now,
          },
        ],
        currentStack: 12_000,
        registeredAt: now,
        eliminatedAtLevel: null,
        finishPlace: null,
      },
    ],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 540,
      isPaused: true,
      updatedAt: now,
    },
    events: [
      {
        id: id + "-event",
        type: "participant-registered",
        occurredAt: now,
        participantId: id + "-player",
        participantName: "Anna",
        entryId: id + "-entry",
        registrationSource: "draft",
        amount: 25,
        chips: 12_000,
      },
    ],
    processedRemoteCommands: [],
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    completedAt: null,
  };
}

function createTemplate(id: string) {
  const now = Date.UTC(2026, 11, 30, 10, 0, 0);
  return {
    format: "raise-up-tournament-template",
    schemaVersion: 1,
    id,
    name: "Friday structure",
    settings: createDefaultTournamentSettings(),
    createdAt: now,
    updatedAt: now,
  };
}

function createRawBackup(
  sessions: unknown[],
  templates: unknown[],
  version = 4,
) {
  return {
    app: "twosevencall",
    schemaVersion: 1,
    createdAt: "2026-12-30T10:00:00.000Z",
    data: {
      "poker-timer": { state: {}, version: 13 },
      "horse-mode": { state: {}, version: 5 },
      "raise-up-tournaments": {
        state: {
          sessions,
          templates,
          activeSessionId:
            sessions.length > 0 ? (sessions[0] as { id: string }).id : null,
        },
        version,
      },
      "raise-up-saved-player-lists-v1": [],
    },
  };
}

describe("prepareTournamentBackupImport", () => {
  it("normalizes a valid backup while preserving the tournament ledger and template", () => {
    const template = createTemplate("template-friday");
    const session = createSession("session-friday", template.id);
    const prepared = prepareTournamentBackupImport(
      JSON.stringify(createRawBackup([session], [template])),
    );

    expect(prepared).toMatchObject({
      sourceApp: "twosevencall",
      sourceStoreVersion: 4,
      sessions: [
        {
          id: "session-friday",
          participants: [{ entries: [{ amount: 25, chips: 12_000 }] }],
        },
      ],
      templates: [{ id: "template-friday" }],
      activeSessionId: "session-friday",
      participantCount: 1,
      eventCount: 1,
    });
    expect(prepared.warnings).toHaveLength(3);
  });

  it("supports the persisted store versions accepted by the existing migrator", () => {
    const session = createSession("legacy-session");
    const prepared = prepareTournamentBackupImport(
      JSON.stringify(createRawBackup([session], [], 1)),
    );
    expect(prepared.sourceStoreVersion).toBe(1);
    expect(prepared.sessions).toHaveLength(1);
  });

  it("rejects unknown versions and malformed sessions instead of silently dropping them", () => {
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(createRawBackup([createSession("session-1")], [], 5)),
      ),
    ).toThrow("Версия хранилища турниров не поддерживается");

    const broken = createSession("broken-session");
    broken.events = [{ id: "broken-event", type: "unknown-event" }] as never;
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(createRawBackup([broken], [])),
      ),
    ).toThrow("не прошла проверку");
  });

  it("rejects duplicate tournament, template, participant and event identifiers", () => {
    const first = createSession("duplicate-session");
    const second = createSession("duplicate-session");
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(createRawBackup([first, second], [])),
      ),
    ).toThrow("повторяются ID турниров");

    const duplicateTemplate = createTemplate("duplicate-template");
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(
          createRawBackup([], [duplicateTemplate, { ...duplicateTemplate }]),
        ),
      ),
    ).toThrow("повторяются ID шаблонов");

    const duplicateParticipants = createSession("participants-session");
    duplicateParticipants.participants.push({
      ...duplicateParticipants.participants[0],
    });
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(createRawBackup([duplicateParticipants], [])),
      ),
    ).toThrow("Повторяются ID участников турнира");

    const duplicateEvent = createSession("second-session");
    duplicateEvent.events[0].id = first.events[0].id;
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(createRawBackup([first, duplicateEvent], [])),
      ),
    ).toThrow("повторяются ID событий");
  });

  it("rejects a broken ICM settlement and missing linked template", () => {
    const brokenIcm = createSession("icm-session") as ReturnType<
      typeof createSession
    > & { icmSettlement?: unknown };
    brokenIcm.icmSettlement = { type: "icm", payouts: "broken" };
    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(createRawBackup([brokenIcm], [])),
      ),
    ).toThrow("Выплаты ICM");

    expect(() =>
      prepareTournamentBackupImport(
        JSON.stringify(
          createRawBackup([createSession("orphan", "missing-template")], []),
        ),
      ),
    ).toThrow("не найден сохранённый шаблон");
  });

  it("does not turn a backup without tournament storage into destructive replacement data", () => {
    const backup = createRawBackup([], []);
    backup.data["raise-up-tournaments"] = null as never;
    const prepared = prepareTournamentBackupImport(JSON.stringify(backup));
    expect(prepared.sessions).toEqual([]);
    expect(prepared.templates).toEqual([]);
    expect(prepared.sourceStoreVersion).toBeNull();
    expect(prepared.warnings[0]).toContain("не содержит сохранённых турниров");
  });
});
