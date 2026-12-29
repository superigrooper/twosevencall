import { describe, expect, it } from "vitest";
import { createTournamentDraftSession } from "@/domain/tournament/tournamentDraftFactory";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

const ACTOR: TournamentEventActor = {
  source: "app",
  actorName: "Tournament host",
  deviceId: "local-host",
  deviceLabel: "Local manager",
};

describe("createTournamentDraftSession", () => {
  it("creates a fresh draft, initial buy-in ledger and registration history", () => {
    const settings = createDefaultTournamentSettings();
    let nextId = 0;

    const session = createTournamentDraftSession(
      {
        name: "  Friday tournament  ",
        gameType: "horse",
        settings,
        players: [" Anna ", "", " Boris "],
      },
      {
        now: 1_767_000_000_000,
        createId: (prefix) => `${prefix}-${++nextId}`,
        actor: ACTOR,
      },
    );

    expect(session).toMatchObject({
      format: "raise-up-tournament-session",
      schemaVersion: 1,
      gameType: "horse",
      id: "tournament-7",
      templateId: null,
      name: "Friday tournament",
      status: "draft",
      timer: {
        currentRowIndex: 0,
        secondsRemaining:
          settings.blindStructure.rows[0].duration * 60,
        isPaused: true,
        updatedAt: 1_767_000_000_000,
      },
      createdAt: 1_767_000_000_000,
      updatedAt: 1_767_000_000_000,
      startedAt: null,
      completedAt: null,
      processedRemoteCommands: [],
    });
    expect(session.participants).toHaveLength(2);
    expect(session.participants).toMatchObject([
      {
        id: "player-1",
        name: "Anna",
        status: "active",
        entries: [
          {
            id: "entry-2",
            kind: "buy-in",
            amount: settings.buyIn.price,
            chips: settings.buyIn.startingStack,
            levelNumber: null,
            createdAt: 1_767_000_000_000,
          },
        ],
        currentStack: settings.buyIn.startingStack,
        registeredAt: 1_767_000_000_000,
        eliminatedAtLevel: null,
        finishPlace: null,
      },
      {
        id: "player-4",
        name: "Boris",
        entries: [{ id: "entry-5", kind: "buy-in" }],
      },
    ]);
    expect(session.events).toMatchObject([
      {
        id: "event-3",
        type: "participant-registered",
        participantId: "player-1",
        participantName: "Anna",
        entryId: "entry-2",
        registrationSource: "draft",
        amount: settings.buyIn.price,
        chips: settings.buyIn.startingStack,
        occurredAt: 1_767_000_000_000,
        actor: ACTOR,
      },
      {
        id: "event-6",
        type: "participant-registered",
        participantId: "player-4",
        participantName: "Boris",
        entryId: "entry-5",
        actor: ACTOR,
      },
    ]);
    expect(session.events).toHaveLength(2);

    session.settings.blindStructure.rows[0].bb = 999_999;
    expect(settings.blindStructure.rows[0].bb).not.toBe(999_999);
  });

  it("creates a standard draft with no players and a safe default name", () => {
    let nextId = 0;
    const session = createTournamentDraftSession(
      {
        name: "   ",
        settings: createDefaultTournamentSettings(),
      },
      {
        now: 500,
        createId: (prefix) => `${prefix}-${++nextId}`,
        actor: ACTOR,
      },
    );

    expect(session).toMatchObject({
      name: "Новый турнир",
      status: "draft",
      templateId: null,
      timer: { isPaused: true, updatedAt: 500 },
      participants: [],
      events: [],
    });
    expect(session).not.toHaveProperty("gameType");
  });
});
