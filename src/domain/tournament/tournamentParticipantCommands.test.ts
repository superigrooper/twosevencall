import { describe, expect, it } from "vitest";
import { applyTournamentParticipantCommand } from "@/domain/tournament/tournamentParticipantCommands";
import type {
  TournamentParticipant,
  TournamentSession,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

const NOW = 1_767_000_000_000;
const remoteActor: TournamentEventActor = {
  source: "remote",
  actorName: "Mobile remote",
  deviceId: "phone-1",
  deviceLabel: "iPhone · Safari",
};

function participant(
  id: string,
  name: string,
  overrides?: Partial<TournamentParticipant>,
): TournamentParticipant {
  return {
    id,
    name,
    status: "active",
    entries: [
      {
        id,
        kind: "buy-in",
        amount: 20,
        chips: 10_000,
        levelNumber: null,
        createdAt: NOW,
      },
    ],
    currentStack: 10_000,
    registeredAt: NOW,
    eliminatedAtLevel: null,
    finishPlace: null,
    ...overrides,
  };
}

function session(
  participants = [
    participant("p1", "Анна"),
    participant("p2", "Борис"),
    participant("p3", "Вера"),
  ],
  overrides?: Partial<TournamentSession>,
): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "session-1",
    templateId: null,
    name: "Participant command test",
    status: "running",
    settings: {
      buyIn: {
        price: 20,
        startingStack: 10_000,
      },
      rebuy: {
        enabled: true,
        price: 20,
        chips: 10_000,
        availableThroughLevel: 2,
        maxPerPlayer: 2,
      },
      addon: {
        enabled: true,
        price: 20,
        chips: 15_000,
        availableDuringBreakAfterLevel: 2,
      },
      lateRegistration: {
        enabled: true,
        availableThroughLevel: 2,
      },
      blindStructure: {
        rows: [
          { isBreak: false, levelNum: 1, duration: 15 },
          { isBreak: false, levelNum: 2, duration: 15 },
          { isBreak: true, levelNum: "—", duration: 10 },
          { isBreak: false, levelNum: 3, duration: 15 },
        ],
      },
    } as TournamentSession["settings"],
    participants,
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: false,
      updatedAt: NOW,
    },
    events: [],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: NOW,
    completedAt: null,
    ...overrides,
  };
}

function apply(
  current: TournamentSession,
  command: Parameters<typeof applyTournamentParticipantCommand>[0]["command"],
  options?: {
    occurredAt?: number;
    actor?: TournamentEventActor;
  },
) {
  let nextId = 0;
  return applyTournamentParticipantCommand({
    session: current,
    command,
    occurredAt: options?.occurredAt ?? NOW + 1,
    actor: options?.actor ?? remoteActor,
    createId: (prefix) =>
      [prefix, "generated", ++nextId].join("-"),
  });
}

describe("applyTournamentParticipantCommand", () => {
  it("registers a late participant with a buy-in ledger entry and attributed event", () => {
    const current = session();
    const result = apply(current, {
      type: "participant.register-late",
      name: "  Григорий  ",
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.participants.at(-1)).toMatchObject({
      id: "player-generated-2",
      name: "Григорий",
      currentStack: 10_000,
      entries: [
        {
          id: "entry-generated-1",
          kind: "buy-in",
          amount: 20,
          chips: 10_000,
        },
      ],
    });
    expect(result.session.events[0]).toMatchObject({
      id: "event-generated-3",
      type: "participant-registered",
      registrationSource: "late",
      participantName: "Григорий",
      actor: remoteActor,
    });
    expect(current.participants).toHaveLength(3);
    expect(current.events).toHaveLength(0);
  });

  it("rejects late registration after the configured level", () => {
    const result = apply(
      session([], {
        timer: {
          currentRowIndex: 3,
          secondsRemaining: 900,
          isPaused: false,
          updatedAt: NOW,
        },
      }),
      {
        type: "participant.register-late",
        name: "Григорий",
      },
    );

    expect(result).toMatchObject({
      status: "rejected",
      message: "Поздняя регистрация сейчас закрыта.",
    });
  });

  it("allows late registration during the configured level's following break", () => {
    const result = apply(
      session([], {
        timer: {
          currentRowIndex: 2,
          secondsRemaining: 600,
          isPaused: true,
          updatedAt: NOW,
        },
      }),
      {
        type: "participant.register-late",
        name: "Григорий",
      },
    );

    expect(result.status).toBe("applied");
  });

  it("purchases a rebuy and updates the participant's known stack", () => {
    const result = apply(session(), {
      type: "participant.rebuy",
      participantId: "p1",
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.participants[0]).toMatchObject({
      currentStack: 20_000,
      entries: [
        { kind: "buy-in" },
        {
          id: "entry-generated-1",
          kind: "rebuy",
          amount: 20,
          chips: 10_000,
          levelNumber: 1,
        },
      ],
    });
    expect(result.session.events[0]).toMatchObject({
      type: "rebuy-purchased",
      participantId: "p1",
      participantName: "Анна",
      actor: remoteActor,
    });
  });

  it("rejects a rebuy after the participant reaches the configured maximum", () => {
    const player = participant("p1", "Анна", {
      entries: [
        {
          id: "buy",
          kind: "buy-in",
          amount: 20,
          chips: 10_000,
          levelNumber: null,
          createdAt: NOW,
        },
        {
          id: "r1",
          kind: "rebuy",
          amount: 20,
          chips: 10_000,
          levelNumber: 1,
          createdAt: NOW,
        },
        {
          id: "r2",
          kind: "rebuy",
          amount: 20,
          chips: 10_000,
          levelNumber: 1,
          createdAt: NOW,
        },
      ],
    });

    const result = apply(session([player]), {
      type: "participant.rebuy",
      participantId: "p1",
    });

    expect(result).toMatchObject({
      status: "rejected",
      message: "Ребай для этого игрока сейчас недоступен.",
    });
  });

  it("purchases an add-on during the configured break and prevents duplicate add-ons", () => {
    const current = session(undefined, {
      timer: {
        currentRowIndex: 2,
        secondsRemaining: 600,
        isPaused: true,
        updatedAt: NOW,
      },
    });
    const first = apply(current, {
      type: "participant.addon",
      participantId: "p1",
    });

    expect(first.status).toBe("applied");
    if (first.status !== "applied") return;

    expect(first.session.participants[0]).toMatchObject({
      currentStack: 25_000,
      entries: [
        { kind: "buy-in" },
        {
          id: "entry-generated-1",
          kind: "addon",
          amount: 20,
          chips: 15_000,
          levelNumber: 2,
        },
      ],
    });

    const duplicate = apply(first.session, {
      type: "participant.addon",
      participantId: "p1",
    });
    expect(duplicate).toMatchObject({
      status: "rejected",
      message: "Аддон для этого игрока сейчас недоступен.",
    });
  });

  it("redistributes manual stack changes evenly without creating or losing chips", () => {
    const result = apply(session(), {
      type: "participant.set-stack",
      participantId: "p1",
      stack: 10_200,
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.participants.map((item) => item.currentStack)).toEqual([
      10_200,
      9_900,
      9_900,
    ]);
    expect(
      result.session.participants.reduce(
        (total, item) => total + (item.currentStack ?? 0),
        0,
      ),
    ).toBe(30_000);
    expect(result.session.events[0]).toMatchObject({
      type: "participant-stack-updated",
      previousStack: 10_000,
      stack: 10_200,
      actor: remoteActor,
      stackChanges: [
        { participantId: "p1", previousStack: 10_000, stack: 10_200 },
        { participantId: "p2", previousStack: 10_000, stack: 9_900 },
        { participantId: "p3", previousStack: 10_000, stack: 9_900 },
      ],
    });
  });

  it("rejects an impossible stack increase and treats unchanged values as no-ops", () => {
    const rejected = apply(session(), {
      type: "participant.set-stack",
      participantId: "p1",
      stack: 30_001,
    });
    expect(rejected).toMatchObject({
      status: "rejected",
      message:
        "У остальных игроков недостаточно фишек для такого увеличения стека.",
    });

    const current = session();
    const unchanged = apply(current, {
      type: "participant.set-stack",
      participantId: "p1",
      stack: 10_000,
    });
    expect(unchanged).toEqual({
      status: "applied",
      session: current,
      message: null,
    });
  });

  it("eliminates a participant and redistributes their complete stack", () => {
    const result = apply(session(), {
      type: "participant.eliminate",
      participantId: "p1",
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.participants).toMatchObject([
      {
        id: "p1",
        status: "eliminated",
        currentStack: 0,
        eliminatedAtLevel: 1,
        finishPlace: 3,
      },
      { id: "p2", currentStack: 15_000 },
      { id: "p3", currentStack: 15_000 },
    ]);
    expect(result.session.events[0]).toMatchObject({
      type: "participant-eliminated",
      participantId: "p1",
      levelNumber: 1,
      finishPlace: 3,
      actor: remoteActor,
    });
  });

  it("completes the tournament on the final elimination and snapshots the previous state", () => {
    const current = session([
      participant("p1", "Анна"),
      participant("p2", "Борис"),
    ]);
    const result = apply(current, {
      type: "participant.eliminate",
      participantId: "p2",
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.status).toBe("completed");
    expect(result.session.completedAt).toBe(NOW + 1);
    expect(result.session.timer.isPaused).toBe(true);
    expect(result.session.participants).toMatchObject([
      {
        id: "p1",
        status: "active",
        currentStack: 20_000,
        finishPlace: 1,
      },
      {
        id: "p2",
        status: "eliminated",
        currentStack: 0,
        finishPlace: 2,
      },
    ]);
    expect(result.session.events[1]).toMatchObject({
      type: "tournament-completed",
      method: "last-player",
      actor: remoteActor,
      completionSnapshot: {
        participants: [
          { id: "p1", status: "active", currentStack: 10_000 },
          { id: "p2", status: "active", currentStack: 10_000 },
        ],
      },
    });
  });

  it("reinstates a player and shifts later eliminations down one place", () => {
    const current = session([
      participant("p1", "Анна"),
      participant("p2", "Борис", {
        status: "eliminated",
        currentStack: 0,
        eliminatedAtLevel: 2,
        finishPlace: 2,
      }),
      participant("p3", "Вера", {
        status: "eliminated",
        currentStack: 0,
        eliminatedAtLevel: 2,
        finishPlace: 3,
      }),
    ]);
    const result = apply(current, {
      type: "participant.reinstate",
      participantId: "p3",
    });

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.participants).toMatchObject([
      { id: "p1", status: "active" },
      { id: "p2", status: "eliminated", finishPlace: 3 },
      {
        id: "p3",
        status: "active",
        eliminatedAtLevel: null,
        finishPlace: null,
      },
    ]);
    expect(result.session.events[0]).toMatchObject({
      type: "participant-reinstated",
      participantId: "p3",
      previousFinishPlace: 3,
      shiftedPlacements: [{ participantId: "p2", finishPlace: 2 }],
      actor: remoteActor,
    });
  });

  it("rejects commands for inactive tournaments and unknown participants", () => {
    const completed = apply(
      session([], { status: "completed" }),
      {
        type: "participant.register-late",
        name: "Григорий",
      },
    );
    expect(completed).toMatchObject({
      status: "rejected",
      message: "Турнир уже не запущен.",
    });

    const unknownPlayer = apply(session(), {
      type: "participant.rebuy",
      participantId: "missing",
    });
    expect(unknownPlayer).toMatchObject({
      status: "rejected",
      message: "Ребай для этого игрока сейчас недоступен.",
    });
  });
});
