import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuthenticatedTournamentActor,
  TournamentCommandApplier,
  TournamentCommandOutcome,
} from "@/application/tournament/tournamentCommandService";
import { TournamentCommandService } from "@/application/tournament/tournamentCommandService";
import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";
import { InMemoryTournamentSessionRepository } from "@/server/infrastructure/memory/inMemoryTournamentSessionRepository";
import type { TournamentClock } from "@/server/ports/tournamentClock";
import type { TournamentCommandPayloadHasher } from "@/server/ports/tournamentCommandPayloadHasher";
import type { TournamentRevisionPublisher } from "@/server/ports/tournamentRevisionPublisher";
import type { TournamentSession } from "@/types/tournament";

const NOW = 1_767_000_000_000;
const SESSION_ID = "session-1";
const COMMAND_ID = "cmd_0123456789abcdef";

const hostActor: AuthenticatedTournamentActor = {
  id: "host-1",
  role: "host",
  actorName: "Tournament host",
};

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: SESSION_ID,
    templateId: null,
    name: "Test tournament",
    status: "running",
    settings: {} as TournamentSession["settings"],
    participants: [],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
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

function createHarness(options?: {
  apply?: (
    input: Parameters<TournamentCommandApplier["apply"]>[0],
  ) => TournamentCommandOutcome | Promise<TournamentCommandOutcome>;
  publish?: () => Promise<void>;
}) {
  const repository = new InMemoryTournamentSessionRepository();
  const applier: TournamentCommandApplier = {
    apply: vi.fn(
      options?.apply ??
        (({ session, occurredAt }) => ({
          status: "applied",
          session: {
            ...session,
            timer: { ...session.timer, isPaused: true, updatedAt: occurredAt },
            updatedAt: occurredAt,
          },
        })),
    ),
  };
  const clock: TournamentClock = { now: () => NOW + 100 };
  const payloadHasher: TournamentCommandPayloadHasher = {
    hash: (canonicalPayload) => `test-hash:${canonicalPayload}`,
  };
  const revisionPublisher: TournamentRevisionPublisher = {
    publish: vi.fn(options?.publish ?? (async () => undefined)),
  };

  const service = new TournamentCommandService({
    repository,
    applier,
    clock,
    payloadHasher,
    revisionPublisher,
  });

  return {
    repository,
    applier,
    revisionPublisher,
    service,
  };
}

function createInput(
  overrides?: Partial<{
    sessionId: string;
    commandId: string;
    expectedRevision: number;
    command: TournamentApplicationCommand;
    actor: AuthenticatedTournamentActor;
  }>,
) {
  return {
    sessionId: SESSION_ID,
    commandId: COMMAND_ID,
    expectedRevision: 0,
    command: { type: "timer.pause" } as const,
    actor: hostActor,
    ...overrides,
  };
}

describe("TournamentCommandService", () => {
  let harness: ReturnType<typeof createHarness>;

  beforeEach(async () => {
    harness = createHarness();
    await harness.repository.create(createSession());
  });

  it("commits an applied command and publishes the committed revision", async () => {
    const result = await harness.service.execute(createInput());

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.current.revision).toBe(1);
    expect(result.current.session.timer.isPaused).toBe(true);
    expect(result.receipt.commandId).toBe(COMMAND_ID);
    expect(result.receipt.payloadHash).toContain("test-hash:");
    expect(result.notification).toBe("published");
    expect(harness.revisionPublisher.publish).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      revision: 1,
    });
  });

  it("returns the persisted receipt for a duplicate without applying or publishing twice", async () => {
    const input = createInput();
    await harness.service.execute(input);
    const result = await harness.service.execute(input);

    expect(result.status).toBe("duplicate");
    if (result.status !== "duplicate") return;

    expect(result.current?.revision).toBe(1);
    expect(harness.applier.apply).toHaveBeenCalledTimes(1);
    expect(harness.revisionPublisher.publish).toHaveBeenCalledTimes(1);
  });

  it("rejects reuse of a command ID with a different payload", async () => {
    await harness.service.execute(createInput());
    const result = await harness.service.execute(
      createInput({ command: { type: "timer.resume" } }),
    );

    expect(result.status).toBe("idempotency-key-reuse");
    expect(harness.applier.apply).toHaveBeenCalledTimes(1);
    expect(harness.revisionPublisher.publish).toHaveBeenCalledTimes(1);
  });

  it("returns a revision conflict without applying or persisting a receipt", async () => {
    const result = await harness.service.execute(
      createInput({ expectedRevision: 4 }),
    );

    expect(result.status).toBe("conflict");
    if (result.status !== "conflict") return;

    expect(result.current.revision).toBe(0);
    expect(harness.applier.apply).not.toHaveBeenCalled();
    expect(harness.revisionPublisher.publish).not.toHaveBeenCalled();
    expect(
      await harness.repository.getCommandReceipt(SESSION_ID, COMMAND_ID),
    ).toBeNull();
  });

  it("stores rejected commands without changing the revision or publishing", async () => {
    const rejectedHarness = createHarness({
      apply: () => ({
        status: "rejected",
        code: "TOURNAMENT_RULE",
        message: "The action is not available.",
      }),
    });
    await rejectedHarness.repository.create(createSession());

    const result = await rejectedHarness.service.execute(createInput());

    expect(result.status).toBe("rejected");
    if (result.status !== "rejected") return;

    expect(result.current.revision).toBe(0);
    expect(result.receipt.status).toBe("rejected");
    expect(
      await rejectedHarness.repository.getCommandReceipt(
        SESSION_ID,
        COMMAND_ID,
      ),
    ).toEqual(result.receipt);
    expect(rejectedHarness.revisionPublisher.publish).not.toHaveBeenCalled();
  });

  it("derives event source from the authenticated actor role", async () => {
    const remoteActor: AuthenticatedTournamentActor = {
      id: "remote-1",
      role: "remote",
      actorName: "Mobile remote",
      deviceId: "phone-1",
    };
    const apply = vi.fn(
      ({
        session,
        occurredAt,
      }: Parameters<TournamentCommandApplier["apply"]>[0]) => ({
        status: "applied" as const,
        session: { ...session, updatedAt: occurredAt },
      }),
    );
    const remoteHarness = createHarness({ apply });
    await remoteHarness.repository.create(createSession());

    await remoteHarness.service.execute(createInput({ actor: remoteActor }));

    expect(apply).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: expect.objectContaining({
          id: "remote-1",
          role: "remote",
          source: "remote",
        }),
      }),
    );
  });

  it("keeps a successful commit successful when realtime publication fails", async () => {
    const failingPublisherHarness = createHarness({
      publish: async () => {
        throw new Error("transport unavailable");
      },
    });
    await failingPublisherHarness.repository.create(createSession());

    const result = await failingPublisherHarness.service.execute(createInput());

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.current.revision).toBe(1);
    expect(result.notification).toBe("deferred");
  });

  it("rejects malformed command payloads before reading or mutating the repository", async () => {
    const result = await harness.service.execute(
      createInput({
        command: {
          type: "unknown.command",
        } as unknown as TournamentApplicationCommand,
      }),
    );

    expect(result.status).toBe("invalid");
    if (result.status !== "invalid") return;

    expect(result.code).toBe("INVALID_COMMAND");
    expect(harness.applier.apply).not.toHaveBeenCalled();
    expect(harness.revisionPublisher.publish).not.toHaveBeenCalled();
  });

  it("accepts host-only lifecycle commands for the authenticated host", async () => {
    const result = await harness.service.execute(
      createInput({ command: { type: "tournament.start" } }),
    );

    expect(result.status).toBe("applied");
    expect(harness.applier.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        command: { type: "tournament.start" },
        actor: expect.objectContaining({ role: "host", source: "app" }),
      }),
    );
  });

  it("rejects host-only lifecycle commands for remote actors", async () => {
    const remoteActor: AuthenticatedTournamentActor = {
      id: "remote-1",
      role: "remote",
      actorName: "Mobile remote",
      deviceId: "phone-1",
    };
    const result = await harness.service.execute(
      createInput({
        command: { type: "tournament.start" },
        actor: remoteActor,
      }),
    );

    expect(result).toMatchObject({
      status: "invalid",
      code: "INVALID_COMMAND",
    });
    expect(harness.applier.apply).not.toHaveBeenCalled();
    expect(harness.revisionPublisher.publish).not.toHaveBeenCalled();
  });

  it("rejects draft editing commands for remote actors before repository access", async () => {
    const remoteActor: AuthenticatedTournamentActor = {
      id: "remote-1",
      role: "remote",
      actorName: "Mobile remote",
      deviceId: "phone-1",
    };
    const getSession = vi.spyOn(harness.repository, "get");
    const result = await harness.service.execute(
      createInput({
        command: { type: "participant.draft.add", name: "Anna" },
        actor: remoteActor,
      }),
    );

    expect(result).toMatchObject({
      status: "invalid",
      code: "INVALID_COMMAND",
    });
    expect(harness.applier.apply).not.toHaveBeenCalled();
    expect(getSession).not.toHaveBeenCalled();
    expect(harness.revisionPublisher.publish).not.toHaveBeenCalled();
  });

  it("returns not-found for an unknown session", async () => {
    const result = await harness.service.execute(
      createInput({ sessionId: "missing-session" }),
    );

    expect(result.status).toBe("not-found");
    expect(harness.applier.apply).not.toHaveBeenCalled();
  });
});
