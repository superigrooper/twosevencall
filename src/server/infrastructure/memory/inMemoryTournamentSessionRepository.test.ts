import { describe, expect, it } from "vitest";
import { InMemoryTournamentSessionRepository } from "@/server/infrastructure/memory/inMemoryTournamentSessionRepository";
import type { TournamentSession } from "@/types/tournament";

const NOW = Date.UTC(2026, 11, 29, 10, 0, 0);

function createSession(id = "session-1"): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id,
    templateId: null,
    name: "Test tournament",
    status: "draft",
    settings: {
      buyIn: { price: 100, startingStack: 10_000 },
      rebuy: {
        enabled: true,
        price: 50,
        chips: 10_000,
        availableThroughLevel: null,
        maxPerPlayer: null,
      },
      addon: {
        enabled: true,
        price: 25,
        chips: 15_000,
        availableDuringBreakAfterLevel: 1,
      },
      lateRegistration: { enabled: false, availableThroughLevel: null },
      blindStructure: {
        config: {} as TournamentSession["settings"]["blindStructure"]["config"],
        customBlindValues: false,
        generationRule: {
          mode: "standard",
          levelCount: 1,
          value: 50,
          roundTo: 1,
        },
        spec: {
          schemaVersion: 1,
          ladderId: "standard",
          startBB: 2,
          allowCustomStart: false,
          levelDuration: 10,
          progression: {
            mode: "standard",
            levelCount: 1,
            value: 50,
            roundTo: 1,
          },
          levelIds: ["level-1"],
          breaks: [],
          rules: {
            sb: { mode: "half", specialCases: { 5: 2 } },
            ante: { mode: "none" },
            anteStartBB: 1,
          },
          overrides: {},
        },
        rows: [],
      },
      payouts: {
        profile: "custom",
        auto: false,
        rows: [],
      },
    },
    participants: [],
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: true,
      updatedAt: NOW,
    },
    events: [],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: null,
    completedAt: null,
  };
}

describe("InMemoryTournamentSessionRepository", () => {
  it("isolates stored values from caller mutations", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();

    await repository.create(session);
    session.name = "Changed outside the repository";

    const loaded = await repository.get(session.id);
    expect(loaded?.session.name).toBe("Test tournament");

    if (!loaded) throw new Error("Expected the session to exist.");
    loaded.session.name = "Changed after reading";

    expect((await repository.get(session.id))?.session.name).toBe(
      "Test tournament",
    );
  });

  it("commits an applied command and increments the session revision", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();
    await repository.create(session);

    const updatedSession = {
      ...session,
      name: "Updated tournament",
      updatedAt: NOW + 1,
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
    expect(result.current.revision).toBe(1);
    expect(result.current.session.name).toBe("Updated tournament");
    expect(result.receipt.revision).toBe(1);
  });

  it("returns the original receipt for a duplicate command without applying it again", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();
    await repository.create(session);

    const first = await repository.commitCommand({
      sessionId: session.id,
      commandId: "command-duplicate",
      payloadHash: "hash-command-duplicate",
      expectedRevision: 0,
      processedAt: NOW + 1,
      outcome: {
        status: "applied",
        session: { ...session, name: "First result" },
      },
    });
    expect(first.status).toBe("applied");

    const duplicate = await repository.commitCommand({
      sessionId: session.id,
      commandId: "command-duplicate",
      payloadHash: "hash-command-duplicate",
      expectedRevision: 1,
      processedAt: NOW + 2,
      outcome: {
        status: "applied",
        session: { ...session, name: "Must not be applied" },
      },
    });

    expect(duplicate.status).toBe("duplicate");
    if (duplicate.status !== "duplicate") {
      throw new Error("Expected a duplicate command result.");
    }
    expect(duplicate.receipt.processedAt).toBe(NOW + 1);
    expect(duplicate.current?.session.name).toBe("First result");
    expect(duplicate.current?.revision).toBe(1);
  });

  it("rejects reusing a command ID with a different payload hash", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();
    await repository.create(session);

    const first = await repository.commitCommand({
      sessionId: session.id,
      commandId: "command-payload-mismatch",
      payloadHash: "hash-original-payload",
      expectedRevision: 0,
      processedAt: NOW + 1,
      outcome: {
        status: "applied",
        session: { ...session, name: "Original command result" },
      },
    });
    expect(first.status).toBe("applied");

    const reused = await repository.commitCommand({
      sessionId: session.id,
      commandId: "command-payload-mismatch",
      payloadHash: "hash-different-payload",
      expectedRevision: 1,
      processedAt: NOW + 2,
      outcome: {
        status: "applied",
        session: { ...session, name: "Must not be applied" },
      },
    });

    expect(reused.status).toBe("idempotency-key-reuse");
    if (reused.status !== "idempotency-key-reuse") {
      throw new Error("Expected an idempotency key reuse result.");
    }
    expect(reused.receipt.payloadHash).toBe("hash-original-payload");
    expect(reused.current?.revision).toBe(1);
    expect(reused.current?.session.name).toBe("Original command result");
  });

  it("imports legacy remote-command receipts and treats retries as duplicates", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = {
      ...createSession(),
      processedRemoteCommands: [
        {
          commandId: "legacy-remote-command",
          status: "applied" as const,
          message: null,
          processedAt: NOW - 1_000,
        },
      ],
    };
    await repository.create(session);

    const retry = await repository.commitCommand({
      sessionId: session.id,
      commandId: "legacy-remote-command",
      payloadHash: "hash-after-import",
      expectedRevision: 0,
      processedAt: NOW,
      outcome: {
        status: "applied",
        session: { ...session, name: "Must not be applied" },
      },
    });

    expect(retry.status).toBe("duplicate");
    if (retry.status !== "duplicate") {
      throw new Error("Expected the legacy command to be recognized.");
    }
    expect(retry.receipt.payloadHash).toBeNull();
    expect(retry.receipt.processedAt).toBe(NOW - 1_000);
    expect(retry.current?.session.name).toBe("Test tournament");
    expect(retry.current?.revision).toBe(0);
  });

  it("rejects stale revisions without recording the command receipt", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();
    await repository.create(session);

    const input = {
      sessionId: session.id,
      commandId: "command-conflict",
      payloadHash: "hash-command-conflict",
      expectedRevision: 1,
      processedAt: NOW + 1,
      outcome: {
        status: "applied" as const,
        session: { ...session, name: "Must not be saved" },
      },
    };
    const conflict = await repository.commitCommand(input);

    expect(conflict.status).toBe("conflict");
    if (conflict.status !== "conflict") {
      throw new Error("Expected a revision conflict.");
    }
    expect(conflict.current.revision).toBe(0);
    expect(conflict.current.session.name).toBe("Test tournament");

    const retry = await repository.commitCommand({
      ...input,
      expectedRevision: 0,
      processedAt: NOW + 2,
      outcome: {
        status: "applied",
        session: { ...session, name: "Saved after refreshing" },
      },
    });

    expect(retry.status).toBe("applied");
    if (retry.status !== "applied") {
      throw new Error("Expected the command to be applied after refresh.");
    }
    expect(retry.current.revision).toBe(1);
  });

  it("records rejected commands without changing the session revision", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();
    await repository.create(session);

    const input = {
      sessionId: session.id,
      commandId: "command-rejected",
      payloadHash: "hash-command-rejected",
      expectedRevision: 0,
      processedAt: NOW + 1,
      outcome: {
        status: "rejected" as const,
        code: "invalid_transition",
        message: "The tournament cannot start.",
      },
    };
    const rejected = await repository.commitCommand(input);

    expect(rejected.status).toBe("rejected");
    if (rejected.status !== "rejected") {
      throw new Error("Expected the command to be rejected.");
    }
    expect(rejected.current.revision).toBe(0);
    expect(rejected.current.session.name).toBe("Test tournament");
    expect(rejected.receipt.revision).toBe(0);

    const duplicate = await repository.commitCommand({
      ...input,
      processedAt: NOW + 2,
    });
    expect(duplicate.status).toBe("duplicate");
  });

  it("allows only one command from the same expected revision", async () => {
    const repository = new InMemoryTournamentSessionRepository();
    const session = createSession();
    await repository.create(session);

    const results = await Promise.all([
      repository.commitCommand({
        sessionId: session.id,
        commandId: "concurrent-command-1",
        payloadHash: "hash-concurrent-command-1",
        expectedRevision: 0,
        processedAt: NOW + 1,
        outcome: {
          status: "applied",
          session: { ...session, name: "First concurrent result" },
        },
      }),
      repository.commitCommand({
        sessionId: session.id,
        commandId: "concurrent-command-2",
        payloadHash: "hash-concurrent-command-2",
        expectedRevision: 0,
        processedAt: NOW + 2,
        outcome: {
          status: "applied",
          session: { ...session, name: "Second concurrent result" },
        },
      }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "applied",
      "conflict",
    ]);
    expect((await repository.get(session.id))?.revision).toBe(1);
  });

  it("returns not-found when a command targets an unknown session", async () => {
    const repository = new InMemoryTournamentSessionRepository();

    const result = await repository.commitCommand({
      sessionId: "missing-session",
      commandId: "command-missing",
      payloadHash: "hash-command-missing",
      expectedRevision: 0,
      processedAt: NOW,
      outcome: {
        status: "rejected",
        code: "not_found",
        message: "Session not found.",
      },
    });

    expect(result).toEqual({ status: "not-found" });
  });
});
