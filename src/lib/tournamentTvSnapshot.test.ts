import { describe, expect, it } from "vitest";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import {
  projectTournamentTvSnapshot,
  tournamentTvSnapshotPayloadSchema,
} from "@/lib/tournamentTvSnapshot";
import type { TournamentRow } from "@/types/poker";
import type {
  TournamentParticipant,
  TournamentSession,
} from "@/types/tournament";

const capturedAt = Date.parse("2026-12-18T10:00:20.000Z");
const timerUpdatedAt = Date.parse("2026-12-18T10:00:00.000Z");

const rows: TournamentRow[] = [
  {
    isBreak: false,
    levelNum: 1,
    labelText: "Уровень 1",
    sb: 50,
    bb: 100,
    ante: 10,
    duration: 15,
  },
  {
    isBreak: true,
    levelNum: "—",
    labelText: "Перерыв",
    sb: "—",
    bb: "—",
    ante: "—",
    duration: 10,
  },
  {
    isBreak: false,
    levelNum: 2,
    labelText: "Уровень 2",
    sb: 100,
    bb: 200,
    ante: 20,
    duration: 15,
  },
];

function createParticipant({
  id,
  name,
  status = "active",
  stack,
  chips = 10_000,
  finishPlace = null,
}: {
  id: string;
  name: string;
  status?: TournamentParticipant["status"];
  stack?: number;
  chips?: number;
  finishPlace?: number | null;
}): TournamentParticipant {
  return {
    id,
    name,
    status,
    entries: [
      {
        id: `entry-${id}`,
        kind: "buy-in",
        amount: 1_000,
        chips,
        levelNumber: null,
        createdAt: timerUpdatedAt,
      },
    ],
    ...(stack === undefined ? {} : { currentStack: stack }),
    registeredAt: timerUpdatedAt,
    eliminatedAtLevel: status === "eliminated" ? 1 : null,
    finishPlace,
  };
}

function createSession(): TournamentSession {
  const settings = createDefaultTournamentSettings();
  settings.blindStructure.rows = rows;

  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "tournament-1",
    templateId: null,
    name: "Friday Tournament",
    status: "running",
    settings,
    participants: [
      createParticipant({ id: "player-unknown", name: "Boris" }),
      createParticipant({
        id: "player-anna",
        name: "Anna",
        stack: 13_000,
      }),
      createParticipant({
        id: "player-eliminated",
        name: "Charlie",
        status: "eliminated",
        finishPlace: 3,
      }),
    ],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: false,
      updatedAt: timerUpdatedAt,
    },
    events: [
      {
        id: "event-private",
        type: "tournament-started",
        occurredAt: timerUpdatedAt,
      },
    ],
    createdAt: timerUpdatedAt,
    updatedAt: timerUpdatedAt,
    startedAt: timerUpdatedAt,
    completedAt: null,
  };
}

function getSnapshot(session = createSession()) {
  const snapshot = projectTournamentTvSnapshot(session, capturedAt);
  if (!snapshot) {
    throw new Error("Expected a snapshot for a running tournament.");
  }
  return snapshot;
}

describe("projectTournamentTvSnapshot", () => {
  it("projects only the fields needed by the read-only TV screen", () => {
    const snapshot = getSnapshot();

    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      capturedAt,
      currentRowIndex: 0,
      levelCount: 3,
      tournament: {
        name: "Friday Tournament",
        status: "running",
      },
      timer: {
        isPaused: false,
        remainingSecondsAtCapture: 580,
      },
      currentLevel: {
        label: "Уровень 1",
        levelNumber: 1,
        isBreak: false,
        smallBlind: 50,
        bigBlind: 100,
        ante: 10,
        durationMinutes: 15,
      },
      nextLevel: {
        label: "Перерыв",
        levelNumber: null,
        isBreak: true,
        smallBlind: null,
        bigBlind: null,
        ante: null,
        durationMinutes: 10,
      },
      stats: {
        activePlayers: 2,
        registeredPlayers: 3,
        averageStack: 15_000,
        averageStackInBigBlinds: 150,
      },
    });

    expect(snapshot).not.toHaveProperty("events");
    expect(snapshot).not.toHaveProperty("settings");
    expect(snapshot.participants[0]).not.toHaveProperty("entries");
    expect(snapshot.participants[0]).not.toHaveProperty("registeredAt");
  });

  it("keeps the manager's participant ordering and represents unknown stacks as null", () => {
    const snapshot = getSnapshot();

    expect(snapshot.participants).toEqual([
      {
        id: "player-anna",
        displayName: "Anna",
        status: "active",
        stack: 13_000,
        finishPlace: null,
      },
      {
        id: "player-unknown",
        displayName: "Boris",
        status: "active",
        stack: null,
        finishPlace: null,
      },
      {
        id: "player-eliminated",
        displayName: "Charlie",
        status: "eliminated",
        stack: null,
        finishPlace: 3,
      },
    ]);
  });

  it("uses the previous blind level for average-stack BB statistics during a break", () => {
    const session = createSession();
    session.timer.currentRowIndex = 1;

    const snapshot = getSnapshot(session);

    expect(snapshot.currentLevel?.isBreak).toBe(true);
    expect(snapshot.nextLevel).toMatchObject({
      label: "Уровень 2",
      bigBlind: 200,
    });
    expect(snapshot.stats.averageStackInBigBlinds).toBe(150);
  });

  it("reduces the published countdown by elapsed time", () => {
    const snapshot = getSnapshot();

    expect(snapshot.timer.remainingSecondsAtCapture).toBe(580);
  });

  it("does not reduce the countdown while the tournament is paused", () => {
    const session = createSession();
    session.timer.isPaused = true;

    const snapshot = getSnapshot(session);

    expect(snapshot.timer).toEqual({
      isPaused: true,
      remainingSecondsAtCapture: 600,
    });
  });

  it("does not create a snapshot for draft or completed tournaments", () => {
    const session = createSession();

    session.status = "draft";
    expect(projectTournamentTvSnapshot(session, capturedAt)).toBeNull();

    session.status = "completed";
    expect(projectTournamentTvSnapshot(session, capturedAt)).toBeNull();
  });

  it("trims and bounds display names without exposing the source participant record", () => {
    const session = createSession();
    session.participants[0].name = `  ${"B".repeat(100)}  `;

    const snapshot = getSnapshot(session);

    expect(snapshot.participants).toContainEqual(
      expect.objectContaining({
        id: "player-unknown",
        displayName: "B".repeat(80),
      }),
    );
  });
});

describe("tournamentTvSnapshotPayloadSchema", () => {
  it("strips fields that are not part of the public TV contract", () => {
    const snapshot = getSnapshot();
    const parsed = tournamentTvSnapshotPayloadSchema.parse({
      ...snapshot,
      events: [{ id: "private-event" }],
      participants: snapshot.participants.map((participant) => ({
        ...participant,
        entries: [{ amount: 1_000, chips: 10_000 }],
      })),
    });

    expect(parsed).not.toHaveProperty("events");
    expect(parsed.participants[0]).not.toHaveProperty("entries");
  });

  it("rejects negative stacks and inconsistent player counts", () => {
    const snapshot = getSnapshot();

    const negativeStack = tournamentTvSnapshotPayloadSchema.safeParse({
      ...snapshot,
      participants: snapshot.participants.map((participant, index) =>
        index === 0 ? { ...participant, stack: -1 } : participant,
      ),
    });
    const inconsistentCounts = tournamentTvSnapshotPayloadSchema.safeParse({
      ...snapshot,
      stats: {
        ...snapshot.stats,
        activePlayers: 99,
      },
    });

    expect(negativeStack.success).toBe(false);
    expect(inconsistentCounts.success).toBe(false);
  });

  it("rejects oversized participant lists and invalid countdown values", () => {
    const snapshot = getSnapshot();
    const oversizedList = Array.from({ length: 1_001 }, (_, index) => ({
      id: `player-${index}`,
      displayName: `Player ${index}`,
      status: "active" as const,
      stack: 1_000,
      finishPlace: null,
    }));

    const oversized = tournamentTvSnapshotPayloadSchema.safeParse({
      ...snapshot,
      participants: oversizedList,
      stats: {
        ...snapshot.stats,
        activePlayers: oversizedList.length,
        registeredPlayers: oversizedList.length,
      },
    });
    const invalidCountdown = tournamentTvSnapshotPayloadSchema.safeParse({
      ...snapshot,
      timer: {
        ...snapshot.timer,
        remainingSecondsAtCapture: -1,
      },
    });

    expect(oversized.success).toBe(false);
    expect(invalidCountdown.success).toBe(false);
  });
});
