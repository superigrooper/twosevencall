import { describe, expect, it } from "vitest";
import { applyTournamentStartCommand } from "@/domain/tournament/tournamentStartCommand";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import type { TournamentSession } from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

const NOW = 1_767_000_000_000;
const ACTOR: TournamentEventActor = {
  source: "app",
  actorName: "Tournament host",
  deviceId: "local-host",
  deviceLabel: "Local manager",
};

function createSession(
  overrides?: Partial<TournamentSession>,
): TournamentSession {
  const settings = createDefaultTournamentSettings();
  const participant = (id: string, name: string) => ({
    id,
    name,
    status: "active" as const,
    entries: [
      {
        id: `entry-${id}`,
        kind: "buy-in" as const,
        amount: settings.buyIn.price,
        chips: settings.buyIn.startingStack,
        levelNumber: null,
        createdAt: NOW,
      },
    ],
    currentStack: settings.buyIn.startingStack,
    registeredAt: NOW,
    eliminatedAtLevel: null,
    finishPlace: null,
  });

  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "session-1",
    templateId: null,
    name: "Friday tournament",
    status: "draft",
    settings,
    participants: [participant("p1", "Anna"), participant("p2", "Boris")],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 1,
      isPaused: true,
      updatedAt: NOW - 1_000,
    },
    events: [],
    processedRemoteCommands: [],
    createdAt: NOW - 10_000,
    updatedAt: NOW - 1_000,
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

describe("applyTournamentStartCommand", () => {
  it("validates and starts a draft with the first level running", () => {
    const current = createSession();
    const result = applyTournamentStartCommand({
      session: current,
      occurredAt: NOW,
      actor: ACTOR,
      createEventId: () => "event-start",
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session).toMatchObject({
      status: "running",
      timer: {
        currentRowIndex: 0,
        secondsRemaining: current.settings.blindStructure.rows[0].duration * 60,
        isPaused: false,
        updatedAt: NOW,
      },
      startedAt: NOW,
      completedAt: null,
      updatedAt: NOW,
      events: [
        {
          id: "event-start",
          type: "tournament-started",
          occurredAt: NOW,
          actor: ACTOR,
        },
      ],
    });
    expect(current.status).toBe("draft");
    expect(current.events).toEqual([]);
  });

  it("returns all start validation issues without changing the draft", () => {
    const current = createSession({
      participants: [],
    });
    const result = applyTournamentStartCommand({
      session: current,
      occurredAt: NOW,
      actor: ACTOR,
      createEventId: () => "event-start",
    });

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;
    expect(result.errors).toContain(
      "Для запуска необходимо зарегистрировать минимум двух игроков.",
    );
    expect(result.session).toBe(current);
  });

  it("rejects a second start without adding another event", () => {
    const current = createSession({ status: "running" });
    const result = applyTournamentStartCommand({
      session: current,
      occurredAt: NOW,
      actor: ACTOR,
      createEventId: () => "event-start",
    });

    expect(result).toEqual({
      status: "rejected",
      session: current,
      errors: ["Турнир не найден или уже был запущен."],
    });
  });
});
