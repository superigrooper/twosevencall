import { describe, expect, it, vi } from "vitest";
import { TournamentCommandService } from "@/application/tournament/tournamentCommandService";
import { TournamentTimerCommandApplier } from "@/application/tournament/tournamentTimerCommandApplier";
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
    name: "Timer integration",
    status: "running",
    settings: {
      blindStructure: {
        rows: [
          { isBreak: false, levelNum: 1, duration: 1 },
          { isBreak: false, levelNum: 2, duration: 2 },
        ],
      },
    } as TournamentSession["settings"],
    participants: [],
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

describe("local timer command pipeline", () => {
  it("applies, persists, and deduplicates timer commands through the application service", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    await repository.create(createSession());

    let nextId = 0;
    const applier = new TournamentTimerCommandApplier({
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
    const actor = {
      id: "remote-1",
      role: "remote" as const,
      actorName: "Mobile remote",
      deviceId: "phone-1",
      deviceLabel: "iPhone · Safari",
    };
    const pauseCommand = {
      sessionId: SESSION_ID,
      commandId: "cmd_timer_pause_0001",
      expectedRevision: 0,
      command: { type: "timer.pause" } as const,
      actor,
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
      actor,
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
    expect(publisher.publish).toHaveBeenCalledTimes(2);

    const persisted = await repository.get(SESSION_ID);
    expect(persisted).toEqual(resumed.current);
  });
});
