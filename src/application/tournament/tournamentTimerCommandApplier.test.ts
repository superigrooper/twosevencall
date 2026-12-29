import { describe, expect, it, vi } from "vitest";
import type { ApplyTournamentCommandInput } from "@/application/tournament/tournamentCommandService";
import { TournamentDomainCommandApplier } from "@/application/tournament/tournamentDomainCommandApplier";
import type { TournamentSession } from "@/types/tournament";

const NOW = 1_767_000_000_000;

function createSession(
  overrides?: Partial<TournamentSession>,
): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "session-1",
    templateId: null,
    name: "Timer test",
    status: "running",
    settings: {
      blindStructure: {
        rows: [
          { isBreak: false, levelNum: 1, duration: 1 },
          { isBreak: false, levelNum: 2, duration: 2 },
          { isBreak: true, levelNum: "—", duration: 5 },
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
    ...overrides,
  };
}

function createInput(
  session: TournamentSession,
  command: ApplyTournamentCommandInput["command"],
  overrides?: Partial<ApplyTournamentCommandInput>,
): ApplyTournamentCommandInput {
  return {
    session,
    command,
    actor: {
      id: "remote-device-1",
      role: "remote",
      source: "remote",
      actorName: "Mobile remote",
      deviceId: "phone-1",
      deviceLabel: "iPhone · Safari",
    },
    occurredAt: NOW + 5_000,
    ...overrides,
  };
}

function createHarness() {
  let nextId = 0;
  const idGenerator = {
    create: vi.fn((prefix: string) => `${prefix}-${++nextId}`),
  };
  return {
    idGenerator,
    applier: new TournamentDomainCommandApplier({ idGenerator }),
  };
}

describe("TournamentDomainCommandApplier", () => {
  it("pauses a running timer and records an authenticated remote actor", () => {
    const { applier, idGenerator } = createHarness();
    const session = createSession();

    const result = applier.apply(createInput(session, { type: "timer.pause" }));

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 55,
      isPaused: true,
      updatedAt: NOW + 5_000,
    });
    expect(result.session.events).toHaveLength(1);
    expect(result.session.events[0]).toMatchObject({
      id: "event-1",
      type: "timer-paused",
      occurredAt: NOW + 5_000,
      source: "remote",
      actor: {
        source: "remote",
        actorName: "Mobile remote",
        deviceId: "phone-1",
        deviceLabel: "iPhone · Safari",
      },
    });
    expect(idGenerator.create).toHaveBeenCalledWith("event");
    expect(session.timer.isPaused).toBe(false);
    expect(session.events).toHaveLength(0);
  });

  it("recovers elapsed time across levels before pausing", () => {
    const { applier } = createHarness();
    const session = createSession({
      timer: {
        currentRowIndex: 0,
        secondsRemaining: 10,
        isPaused: false,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(
        session,
        { type: "timer.pause" },
        {
          occurredAt: NOW + 15_000,
        },
      ),
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.timer).toEqual({
      currentRowIndex: 1,
      secondsRemaining: 115,
      isPaused: true,
      updatedAt: NOW + 15_000,
    });
    expect(result.session.events).toHaveLength(2);
    expect(result.session.events[0]).toMatchObject({
      type: "timer-level-changed",
      source: "automatic",
      actor: {
        source: "system",
        actorName: "Система",
      },
    });
    expect(result.session.events[1]).toMatchObject({
      type: "timer-paused",
      source: "remote",
      actor: { source: "remote", actorName: "Mobile remote" },
    });
  });

  it("records automatic timer completion when the final level expires", () => {
    const { applier } = createHarness();
    const session = createSession({
      settings: {
        blindStructure: {
          rows: [
            { isBreak: false, levelNum: 1, duration: 1 },
            { isBreak: false, levelNum: 2, duration: 2 },
          ],
        },
      } as TournamentSession["settings"],
      timer: {
        currentRowIndex: 1,
        secondsRemaining: 5,
        isPaused: false,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(
        session,
        { type: "timer.pause" },
        {
          occurredAt: NOW + 10_000,
        },
      ),
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.timer).toEqual({
      currentRowIndex: 1,
      secondsRemaining: 0,
      isPaused: true,
      updatedAt: NOW + 10_000,
    });
    expect(result.session.events).toHaveLength(1);
    expect(result.session.events[0]).toMatchObject({
      type: "timer-finished",
      actor: { source: "system", actorName: "Система" },
    });
  });

  it("resumes a paused timer and records the host or remote source", () => {
    const { applier } = createHarness();
    const session = createSession({
      timer: {
        currentRowIndex: 1,
        secondsRemaining: 42,
        isPaused: true,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(session, { type: "timer.resume" }),
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.timer.isPaused).toBe(false);
    expect(result.session.timer.secondsRemaining).toBe(42);
    expect(result.session.events[0]).toMatchObject({
      type: "timer-resumed",
      source: "remote",
      actor: { source: "remote", actorName: "Mobile remote" },
    });
  });

  it("rejects resume after the last level has finished", () => {
    const { applier } = createHarness();
    const session = createSession({
      timer: {
        currentRowIndex: 2,
        secondsRemaining: 0,
        isPaused: true,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(session, { type: "timer.resume" }),
    );

    expect(result).toMatchObject({
      status: "rejected",
      code: "TOURNAMENT_RULE",
      message: "Таймер завершил последнюю ступень.",
    });
  });

  it("recovers an expired level through a host-only timer sync command", () => {
    const { applier } = createHarness();
    const session = createSession({
      timer: {
        currentRowIndex: 0,
        secondsRemaining: 10,
        isPaused: false,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(
        session,
        { type: "timer.sync" },
        {
          occurredAt: NOW + 70_000,
          actor: {
            id: "host-1",
            role: "host",
            source: "app",
            actorName: "Tournament host",
          },
        },
      ),
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.timer).toEqual({
      currentRowIndex: 1,
      secondsRemaining: 60,
      isPaused: false,
      updatedAt: NOW + 70_000,
    });
    expect(result.session.events[0]).toMatchObject({
      type: "timer-level-changed",
      previousRowIndex: 0,
      rowIndex: 1,
      secondsRemaining: 60,
      source: "automatic",
      actor: { source: "system", actorName: "Система" },
    });
  });

  it("rejects timer sync before the current level has expired", () => {
    const { applier } = createHarness();

    const result = applier.apply(
      createInput(
        createSession(),
        { type: "timer.sync" },
        {
          actor: {
            id: "host-1",
            role: "host",
            source: "app",
            actorName: "Tournament host",
          },
        },
      ),
    );

    expect(result).toMatchObject({
      status: "rejected",
      code: "TOURNAMENT_RULE",
      message: "Текущий уровень ещё не завершён.",
    });
  });

  it("does not allow a remote actor to run the host timer sync command", () => {
    const { applier } = createHarness();

    const result = applier.apply(
      createInput(createSession(), { type: "timer.sync" }),
    );

    expect(result).toMatchObject({
      status: "rejected",
      code: "HOST_COMMAND_REQUIRED",
    });
  });

  it("changes the blind row while preserving the paused state", () => {
    const { applier } = createHarness();
    const session = createSession({
      timer: {
        currentRowIndex: 0,
        secondsRemaining: 12,
        isPaused: true,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(session, { type: "timer.set-level", rowIndex: 1 }),
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.timer).toEqual({
      currentRowIndex: 1,
      secondsRemaining: 120,
      isPaused: true,
      updatedAt: NOW + 5_000,
    });
    expect(result.session.events[0]).toMatchObject({
      type: "timer-level-changed",
      previousRowIndex: 0,
      rowIndex: 1,
      previousSecondsRemaining: 12,
      secondsRemaining: 120,
      source: "remote",
    });
  });

  it("rejects a blind row that is not present in the structure", () => {
    const { applier } = createHarness();

    const result = applier.apply(
      createInput(createSession(), {
        type: "timer.set-level",
        rowIndex: 20,
      }),
    );

    expect(result).toMatchObject({
      status: "rejected",
      code: "TOURNAMENT_RULE",
      message: "Такого уровня нет в структуре блайндов.",
    });
  });

  it("treats already-satisfied pause and resume commands as idempotent no-ops", () => {
    const { applier } = createHarness();
    const paused = createSession({
      timer: {
        currentRowIndex: 0,
        secondsRemaining: 30,
        isPaused: true,
        updatedAt: NOW,
      },
    });
    const running = createSession();

    const pauseResult = applier.apply(
      createInput(paused, { type: "timer.pause" }),
    );
    const resumeResult = applier.apply(
      createInput(running, { type: "timer.resume" }),
    );

    expect(pauseResult).toEqual({ status: "applied", session: paused });
    expect(resumeResult).toEqual({ status: "applied", session: running });
  });

  it("does not allow timer commands on a draft or completed tournament", () => {
    const { applier } = createHarness();

    for (const status of ["draft", "completed"] as const) {
      const result = applier.apply(
        createInput(createSession({ status }), { type: "timer.pause" }),
      );
      expect(result).toMatchObject({
        status: "rejected",
        code: "TOURNAMENT_RULE",
      });
    }
  });

  it("rejects command types that are not supported by the domain", () => {
    const { applier } = createHarness();

    const result = applier.apply(
      createInput(createSession(), {
        type: "future.command",
      } as unknown as ApplyTournamentCommandInput["command"]),
    );

    expect(result).toMatchObject({
      status: "rejected",
      code: "TOURNAMENT_RULE",
      message: "Эта операция ещё не подключена к локальному серверу.",
    });
  });

  it("uses the app event source for authenticated host timer operations", () => {
    const { applier } = createHarness();
    const session = createSession({
      timer: {
        currentRowIndex: 0,
        secondsRemaining: 20,
        isPaused: true,
        updatedAt: NOW,
      },
    });

    const result = applier.apply(
      createInput(
        session,
        { type: "timer.resume" },
        {
          actor: {
            id: "host-1",
            role: "host",
            source: "app",
            actorName: "Tournament host",
          },
        },
      ),
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session.events[0]).toMatchObject({
      type: "timer-resumed",
      source: "manual",
      actor: { source: "app", actorName: "Tournament host" },
    });
  });
});
