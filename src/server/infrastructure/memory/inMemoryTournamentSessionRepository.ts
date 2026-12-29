import type {
  CommitTournamentCommandInput,
  CommitTournamentCommandResult,
  TournamentCommandReceipt,
  TournamentSessionRepository,
  VersionedTournamentSession,
} from "@/server/ports/tournamentSessionRepository";
import type {
  DeleteTournamentTemplateResult,
  TournamentTemplateRepository,
} from "@/server/ports/tournamentTemplateRepository";
import type { TournamentSession, TournamentTemplate } from "@/types/tournament";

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
  implements TournamentSessionRepository, TournamentTemplateRepository
{
  private readonly sessions = new Map<string, VersionedTournamentSession>();
  private readonly templates = new Map<string, TournamentTemplate>();
  private readonly receipts = new Map<string, TournamentCommandReceipt>();

  async get(sessionId: string): Promise<VersionedTournamentSession | null> {
    const current = this.sessions.get(sessionId);
    return current ? clone(current) : null;
  }

  async list(): Promise<VersionedTournamentSession[]> {
    return clone([...this.sessions.values()]);
  }

  async getCommandReceipt(
    sessionId: string,
    commandId: string,
  ): Promise<TournamentCommandReceipt | null> {
    const receipt = this.receipts.get(getReceiptKey(sessionId, commandId));
    return receipt ? clone(receipt) : null;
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

    for (const legacyCommand of session.processedRemoteCommands ?? []) {
      const receipt: TournamentCommandReceipt = {
        sessionId: session.id,
        commandId: legacyCommand.commandId,
        payloadHash: null,
        status: legacyCommand.status,
        revision: 0,
        code: null,
        message: legacyCommand.message,
        processedAt: legacyCommand.processedAt,
      };
      this.receipts.set(
        getReceiptKey(session.id, legacyCommand.commandId),
        receipt,
      );
    }

    return clone(created);
  }


  async getTemplate(templateId: string): Promise<TournamentTemplate | null> {
    const template = this.templates.get(templateId);
    return template ? clone(template) : null;
  }

  async listTemplates(): Promise<TournamentTemplate[]> {
    return clone(
      [...this.templates.values()].sort(
        (left, right) =>
          right.createdAt - left.createdAt || left.id.localeCompare(right.id),
      ),
    );
  }

  async createTemplate(
    template: TournamentTemplate,
  ): Promise<TournamentTemplate> {
    if (this.templates.has(template.id)) {
      throw new Error("Tournament template already exists.");
    }

    const created = clone(template);
    this.templates.set(template.id, created);
    return clone(created);
  }

  async createTemplateFromDraft(
    template: TournamentTemplate,
    sourceSessionId: string,
    expectedRevision: number,
  ): Promise<TournamentTemplate | null> {
    const source = this.sessions.get(sourceSessionId);
    if (
      !source ||
      source.revision !== expectedRevision ||
      source.session.status !== "draft"
    ) {
      return null;
    }
    if (this.templates.has(template.id)) {
      throw new Error("Tournament template already exists.");
    }

    const created = clone({
      ...template,
      settings: source.session.settings,
    });
    this.templates.set(created.id, created);
    return clone(created);
  }

  async updateTemplate(
    template: TournamentTemplate,
  ): Promise<TournamentTemplate | null> {
    if (!this.templates.has(template.id)) return null;

    const updated = clone(template);
    this.templates.set(template.id, updated);
    return clone(updated);
  }

  async createSessionFromTemplate(
    session: TournamentSession,
  ): Promise<VersionedTournamentSession | null> {
    if (!session.templateId || !this.templates.has(session.templateId)) {
      return null;
    }

    return this.create(session);
  }

  async deleteTemplate(
    templateId: string,
    updatedAt: number,
  ): Promise<DeleteTournamentTemplateResult> {
    if (!this.templates.delete(templateId)) {
      return { deleted: false, updatedSessions: [] };
    }

    const updatedSessions: VersionedTournamentSession[] = [];
    for (const [sessionId, current] of this.sessions) {
      if (current.session.templateId !== templateId) continue;

      const next = {
        session: {
          ...current.session,
          templateId: null,
          updatedAt,
        },
        revision: current.revision + 1,
      };
      this.sessions.set(sessionId, clone(next));
      updatedSessions.push(clone(next));
    }

    return { deleted: true, updatedSessions };
  }

  async commitCommand(
    input: CommitTournamentCommandInput,
  ): Promise<CommitTournamentCommandResult> {
    const receiptKey = getReceiptKey(input.sessionId, input.commandId);
    const previousReceipt = this.receipts.get(receiptKey);
    const current = this.sessions.get(input.sessionId) ?? null;

    if (previousReceipt) {
      const result = {
        current: current ? clone(current) : null,
        receipt: clone(previousReceipt),
      };

      if (
        previousReceipt.payloadHash !== null &&
        previousReceipt.payloadHash !== input.payloadHash
      ) {
        return { status: "idempotency-key-reuse", ...result };
      }

      return { status: "duplicate", ...result };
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
      payloadHash: input.payloadHash,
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
