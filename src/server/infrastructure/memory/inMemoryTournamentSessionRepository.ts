import type {
  CommitTournamentCommandInput,
  CommitTournamentCommandResult,
  TournamentCommandReceipt,
  TournamentSessionRepository,
  VersionedTournamentSession,
} from "@/server/ports/tournamentSessionRepository";
import type { TournamentSession } from "@/types/tournament";

function clone<T>(value: T): T {
  return structuredClone(value);
}

function getReceiptKey(sessionId: string, commandId: string): string {
  return JSON.stringify([sessionId, commandId]);
}

/**
 * Deterministic in-memory adapter for application and repository contract tests.
 * Production local mode must use a durable adapter.
 */
export class InMemoryTournamentSessionRepository
  implements TournamentSessionRepository
{
  private readonly sessions = new Map<string, VersionedTournamentSession>();
  private readonly receipts = new Map<string, TournamentCommandReceipt>();

  async get(
    sessionId: string,
  ): Promise<VersionedTournamentSession | null> {
    const current = this.sessions.get(sessionId);
    return current ? clone(current) : null;
  }

  async list(): Promise<VersionedTournamentSession[]> {
    return clone([...this.sessions.values()]);
  }

  async create(
    session: TournamentSession,
  ): Promise<VersionedTournamentSession> {
    if (this.sessions.has(session.id)) {
      throw new Error("Tournament session already exists.");
    }

    const created = {
      session: clone(session),
      revision: 0,
    };
    this.sessions.set(session.id, created);
    return clone(created);
  }

  async commitCommand(
    input: CommitTournamentCommandInput,
  ): Promise<CommitTournamentCommandResult> {
    const receiptKey = getReceiptKey(input.sessionId, input.commandId);
    const previousReceipt = this.receipts.get(receiptKey);
    const current = this.sessions.get(input.sessionId) ?? null;

    if (previousReceipt) {
      return {
        status: "duplicate",
        current: current ? clone(current) : null,
        receipt: clone(previousReceipt),
      };
    }

    if (!current) {
      return { status: "not-found" };
    }

    if (current.revision !== input.expectedRevision) {
      return {
        status: "conflict",
        current: clone(current),
      };
    }

    if (
      input.outcome.status === "applied" &&
      input.outcome.session.id !== input.sessionId
    ) {
      throw new Error("Committed session ID does not match the target.");
    }

    const nextRevision =
      input.outcome.status === "applied"
        ? current.revision + 1
        : current.revision;
    const receipt: TournamentCommandReceipt = {
      sessionId: input.sessionId,
      commandId: input.commandId,
      status: input.outcome.status,
      revision: nextRevision,
      code: input.outcome.status === "rejected" ? input.outcome.code : null,
      message: input.outcome.message ?? null,
      processedAt: input.processedAt,
    };

    const next =
      input.outcome.status === "applied"
        ? {
            session: clone(input.outcome.session),
            revision: nextRevision,
          }
        : clone(current);

    this.sessions.set(input.sessionId, next);
    this.receipts.set(receiptKey, receipt);

    return {
      status: input.outcome.status,
      current: clone(next),
      receipt: clone(receipt),
    };
  }
}
