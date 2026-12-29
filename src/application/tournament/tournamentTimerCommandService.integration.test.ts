import { describe, expect, it, vi } from "vitest";
import { TournamentCommandService } from "@/application/tournament/tournamentCommandService";
import { TournamentDomainCommandApplier } from "@/application/tournament/tournamentDomainCommandApplier";
import { InMemoryTournamentSessionRepository } from "@/server/infrastructure/memory/inMemoryTournamentSessionRepository";
import type { TournamentSession } from "@/types/tournament";

const NOW = 1_767_000_000_000;
const SESSION_ID = "timer-integration-session";

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "Timer and participant integration",
    status: "running",
    settings: {
      buyIn: { price: 20, startingStack: 10_000 },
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
          { isBreak: false, levelNum: 1, duration: 1 },
          { isBreak: false, levelNum: 2, duration: 2 },
          { isBreak: true, levelNum: "—", duration: 5 },
        ],
      },
    } as TournamentSession["settings"],
    participants: [
      {
        id: "player-1",
        name: "Анна",
        status: "active",
        entries: [
          {
            id: "buy-in-1",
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
      },
    ],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 60,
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

function createService() {
  const repository = new InMemoryTournamentSessionRepository();
  let nextId = 0;
  const applier = new TournamentDomainCommandApplier({
    idGenerator: {
      create: (prefix) => `${prefix}-${++nextId}`,
    },
  });
  const publisher = { publish: vi.fn(async () => undefined) };
  const service = new TournamentCommandService({
    repository,
    applier,
    clock: { now: () => NOW + 5_000 },
    payloadHasher: {
      hash: (payload) => `sha256-test:${payload}`,
    },
    revisionPublisher: publisher,
  });
  return { repository, service, publisher };
}

const remoteActor = {
  id: "remote-1",
  role: "remote" as const,
  actorName: "Mobile remote",
  deviceId: "phone-1",
  deviceLabel: "iPhone · Safari",
};

describe("local tournament command pipeline", () => {
  it("applies, persists, and deduplicates timer commands through the application service", async () => {
    const { repository, service, publisher } = createService();
    await repository.create(createSession());
    const pauseCommand = {
      sessionId: SESSION_ID,
      commandId: "cmd_timer_pause_0001",
      expectedRevision: 0,
      command: { type: "timer.pause" } as const,
      actor: remoteActor,
    };

    const paused = await service.execute(pauseCommand);

    expect(paused.status).toBe("applied");
    if (paused.status !== "applied") return;

    expect(paused.current.revision).toBe(1);
    expect(paused.current.session.timer.isPaused).toBe(true);
    expect(paused.current.session.events[0]).toMatchObject({
      type: "timer-paused",
      actor: {
        source: "remote",
        actorName: "Mobile remote",
        deviceId: "phone-1",
      },
    });

    const duplicate = await service.execute(pauseCommand);
    expect(duplicate.status).toBe("duplicate");
    expect(publisher.publish).toHaveBeenCalledTimes(1);

    const resumed = await service.execute({
      sessionId: SESSION_ID,
      commandId: "cmd_timer_resume_0001",
      expectedRevision: 1,
      command: { type: "timer.resume" },
      actor: remoteActor,
    });

    expect(resumed.status).toBe("applied");
    if (resumed.status !== "applied") return;

    expect(resumed.current.revision).toBe(2);
    expect(resumed.current.session.timer.isPaused).toBe(false);
    expect(resumed.current.session.events).toHaveLength(2);
    expect(resumed.current.session.events[1]).toMatchObject({
      type: "timer-resumed",
      actor: { source: "remote", actorName: "Mobile remote" },
    });

    const persisted = await repository.get(SESSION_ID);
    expect(persisted).toEqual(resumed.current);
  });

  it("applies a participant financial command atomically and returns the receipt on redelivery", async () => {
    const { repository, service, publisher } = createService();
    await repository.create(createSession());

    const rebuyCommand = {
      sessionId: SESSION_ID,
      commandId: "cmd_participant_rebuy_0001",
      expectedRevision: 0,
      command: {
        type: "participant.rebuy" as const,
        participantId: "player-1",
      },
      actor: remoteActor,
    };

    const applied = await service.execute(rebuyCommand);

    expect(applied.status).toBe("applied");
    if (applied.status !== "applied") return;

    expect(applied.current.revision).toBe(1);
    expect(applied.current.session.participants[0]).toMatchObject({
      currentStack: 20_000,
      entries: [
        { id: "buy-in-1", kind: "buy-in", chips: 10_000 },
        {
          id: "entry-1",
          kind: "rebuy",
          amount: 20,
          chips: 10_000,
          levelNumber: 1,
        },
      ],
    });
    expect(applied.current.session.events[0]).toMatchObject({
      type: "rebuy-purchased",
      participantId: "player-1",
      participantName: "Анна",
      entryId: "entry-1",
      actor: {
        source: "remote",
        actorName: "Mobile remote",
        deviceId: "phone-1",
        deviceLabel: "iPhone · Safari",
      },
    });
    expect(applied.receipt.status).toBe("applied");
    expect(applied.notification).toBe("published");

    const duplicate = await service.execute(rebuyCommand);

    expect(duplicate.status).toBe("duplicate");
    if (duplicate.status !== "duplicate") return;

    expect(duplicate.current?.revision).toBe(1);
    expect(duplicate.current?.session.participants[0].entries).toHaveLength(2);
    expect(
      duplicate.current?.session.events.filter(
        (event) => event.type === "rebuy-purchased",
      ),
    ).toHaveLength(1);
    expect(publisher.publish).toHaveBeenCalledTimes(1);
    expect(await repository.get(SESSION_ID)).toEqual(applied.current);
  });
});
