import Database from "better-sqlite3";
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
import type {
  ProcessedTournamentRemoteCommand,
  TournamentEvent,
  TournamentSession,
  TournamentTemplate,
} from "@/types/tournament";

const DATABASE_SCHEMA_VERSION = 2;
const SQLITE_BUSY_TIMEOUT_MS = 5_000;

type SqliteSessionRow = {
  id: string;
  schema_version: number;
  revision: number;
  state_json: string;
  created_at: number;
  updated_at: number;
};

type SqliteTemplateRow = {
  id: string;
  schema_version: number;
  template_json: string;
  created_at: number;
  updated_at: number;
};

type SqliteReceiptRow = {
  session_id: string;
  command_id: string;
  payload_hash: string | null;
  status: "applied" | "rejected";
  revision: number;
  code: string | null;
  message: string | null;
  processed_at: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSessionState(
  serialized: string,
  expectedId: string,
  expectedSchemaVersion: number,
): TournamentSession {
  let value: unknown;

  try {
    value = JSON.parse(serialized);
  } catch {
    throw new Error("Stored tournament session contains invalid JSON.");
  }

  if (
    !isRecord(value) ||
    value.format !== "raise-up-tournament-session" ||
    value.id !== expectedId ||
    value.schemaVersion !== expectedSchemaVersion ||
    !isRecord(value.settings) ||
    !isRecord(value.timer) ||
    !Array.isArray(value.participants) ||
    !Array.isArray(value.events) ||
    typeof value.name !== "string" ||
    typeof value.status !== "string"
  ) {
    throw new Error(
      `Stored tournament session "${expectedId}" has an invalid shape.`,
    );
  }

  return value as unknown as TournamentSession;
}

function toVersionedSession(row: SqliteSessionRow): VersionedTournamentSession {
  if (
    !Number.isSafeInteger(row.revision) ||
    row.revision < 0 ||
    !Number.isSafeInteger(row.schema_version) ||
    row.schema_version < 1
  ) {
    throw new Error(`Tournament session "${row.id}" has invalid metadata.`);
  }

  return {
    session: parseSessionState(row.state_json, row.id, row.schema_version),
    revision: row.revision,
  };
}

function parseTemplateState(
  serialized: string,
  expectedId: string,
  expectedSchemaVersion: number,
): TournamentTemplate {
  let value: unknown;

  try {
    value = JSON.parse(serialized);
  } catch {
    throw new Error("Stored tournament template contains invalid JSON.");
  }

  if (
    !isRecord(value) ||
    value.format !== "raise-up-tournament-template" ||
    value.id !== expectedId ||
    value.schemaVersion !== expectedSchemaVersion ||
    !isRecord(value.settings) ||
    typeof value.name !== "string" ||
    typeof value.createdAt !== "number" ||
    !Number.isFinite(value.createdAt) ||
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt)
  ) {
    throw new Error(
      `Tournament template "${expectedId}" has an invalid shape.`,
    );
  }

  return value as unknown as TournamentTemplate;
}

function toTournamentTemplate(row: SqliteTemplateRow): TournamentTemplate {
  if (
    !Number.isSafeInteger(row.schema_version) ||
    row.schema_version < 1
  ) {
    throw new Error(`Tournament template "${row.id}" has invalid metadata.`);
  }

  return parseTemplateState(row.template_json, row.id, row.schema_version);
}

function toReceipt(row: SqliteReceiptRow): TournamentCommandReceipt {
  return {
    sessionId: row.session_id,
    commandId: row.command_id,
    payloadHash: row.payload_hash,
    status: row.status,
    revision: row.revision,
    code: row.code,
    message: row.message,
    processedAt: row.processed_at,
  };
}

/**
 * File-backed SQLite implementation of the tournament aggregate repository.
 *
 * The caller owns the database path and lifecycle. This class never chooses a
 * user-data directory or starts itself as part of the web application.
 */
export class SqliteTournamentSessionRepository
  implements TournamentSessionRepository, TournamentTemplateRepository
{
  private readonly database: Database.Database;

  constructor(databasePath: string) {
    this.database = new Database(databasePath, {
      timeout: SQLITE_BUSY_TIMEOUT_MS,
    });

    try {
      this.database.pragma("foreign_keys = ON");
      this.database.pragma(`busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
      this.database.pragma("journal_mode = WAL");
      this.migrate();
    } catch (error) {
      this.database.close();
      throw error;
    }
  }

  async get(sessionId: string): Promise<VersionedTournamentSession | null> {
    const row = this.database
      .prepare(
        `SELECT id, schema_version, revision, state_json, created_at, updated_at
         FROM tournament_sessions
         WHERE id = ?`,
      )
      .get(sessionId) as SqliteSessionRow | undefined;

    return row ? toVersionedSession(row) : null;
  }

  async list(): Promise<VersionedTournamentSession[]> {
    const rows = this.database
      .prepare(
        `SELECT id, schema_version, revision, state_json, created_at, updated_at
         FROM tournament_sessions
         ORDER BY created_at ASC, id ASC`,
      )
      .all() as SqliteSessionRow[];

    return rows.map(toVersionedSession);
  }

  async getCommandReceipt(
    sessionId: string,
    commandId: string,
  ): Promise<TournamentCommandReceipt | null> {
    const row = this.database
      .prepare(
        `SELECT session_id, command_id, payload_hash, status, revision,
                code, message, processed_at
         FROM command_receipts
         WHERE session_id = ? AND command_id = ?`,
      )
      .get(sessionId, commandId) as SqliteReceiptRow | undefined;

    return row ? toReceipt(row) : null;
  }

  async create(
    session: TournamentSession,
  ): Promise<VersionedTournamentSession> {
    this.withTransaction(() => this.insertSessionSync(session));

    const created = await this.get(session.id);
    if (!created) {
      throw new Error("Created tournament session could not be loaded.");
    }

    return created;
  }

  async createSessionFromTemplate(
    session: TournamentSession,
  ): Promise<VersionedTournamentSession | null> {
    const templateId = session.templateId;
    if (!templateId) return null;

    const inserted = this.withTransaction(() => {
      const template = this.database
        .prepare("SELECT id FROM tournament_templates WHERE id = ?")
        .get(templateId) as { id: string } | undefined;
      if (!template) return false;

      this.insertSessionSync(session);
      return true;
    });
    if (!inserted) return null;

    const created = await this.get(session.id);
    if (!created) {
      throw new Error("Created tournament session could not be loaded.");
    }
    return created;
  }

  async commitCommand(
    input: CommitTournamentCommandInput,
  ): Promise<CommitTournamentCommandResult> {
    return this.withTransaction(() => {
      const previousReceiptRow = this.database
        .prepare(
          `SELECT session_id, command_id, payload_hash, status, revision,
                  code, message, processed_at
           FROM command_receipts
           WHERE session_id = ? AND command_id = ?`,
        )
        .get(input.sessionId, input.commandId) as SqliteReceiptRow | undefined;

      if (previousReceiptRow) {
        const receipt = toReceipt(previousReceiptRow);
        const current = this.getSync(input.sessionId);
        const result = {
          current,
          receipt,
        };

        if (
          receipt.payloadHash !== null &&
          receipt.payloadHash !== input.payloadHash
        ) {
          return { status: "idempotency-key-reuse", ...result };
        }

        return { status: "duplicate", ...result };
      }

      const current = this.getSync(input.sessionId);
      if (!current) {
        return { status: "not-found" };
      }

      if (current.revision !== input.expectedRevision) {
        return { status: "conflict", current };
      }

      const nextRevision =
        input.outcome.status === "applied"
          ? current.revision + 1
          : current.revision;
      const nextSession =
        input.outcome.status === "applied"
          ? input.outcome.session
          : current.session;

      if (nextSession.id !== input.sessionId) {
        throw new Error("Committed session ID does not match the target.");
      }

      if (nextSession.schemaVersion !== current.session.schemaVersion) {
        throw new Error(
          "Tournament session schema version cannot change in a command.",
        );
      }

      if (input.outcome.status === "applied") {
        const update = this.database
          .prepare(
            `UPDATE tournament_sessions
             SET state_json = ?, updated_at = ?, revision = ?
             WHERE id = ? AND revision = ?`,
          )
          .run(
            JSON.stringify(nextSession),
            nextSession.updatedAt,
            nextRevision,
            input.sessionId,
            current.revision,
          );

        if (Number(update.changes) !== 1) {
          throw new Error(
            "Tournament session revision changed during an immediate transaction.",
          );
        }

        const knownEventIds = new Set(
          current.session.events.map((event) => event.id),
        );
        this.insertEvents(
          input.sessionId,
          nextSession.events.filter((event) => !knownEventIds.has(event.id)),
        );
      }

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

      this.insertReceipt(receipt);

      return {
        status: input.outcome.status,
        current: {
          session: nextSession,
          revision: nextRevision,
        },
        receipt,
      };
    });
  }

  async getTemplate(templateId: string): Promise<TournamentTemplate | null> {
    return this.getTemplateSync(templateId);
  }

  async listTemplates(): Promise<TournamentTemplate[]> {
    const rows = this.database
      .prepare(
        `SELECT id, schema_version, template_json, created_at, updated_at
         FROM tournament_templates
         ORDER BY created_at DESC, id ASC`,
      )
      .all() as SqliteTemplateRow[];

    return rows.map(toTournamentTemplate);
  }

  async createTemplate(
    template: TournamentTemplate,
  ): Promise<TournamentTemplate> {
    this.withTransaction(() => this.insertTemplateSync(template));

    const created = await this.getTemplate(template.id);
    if (!created) {
      throw new Error("Created tournament template could not be loaded.");
    }
    return created;
  }

  async createTemplateFromDraft(
    template: TournamentTemplate,
    sourceSessionId: string,
    expectedRevision: number,
  ): Promise<TournamentTemplate | null> {
    return this.withTransaction(() => {
      const source = this.getSync(sourceSessionId);
      if (
        !source ||
        source.revision !== expectedRevision ||
        source.session.status !== "draft"
      ) {
        return null;
      }

      this.insertTemplateSync(template);
      return template;
    });
  }

  async updateTemplate(
    template: TournamentTemplate,
  ): Promise<TournamentTemplate | null> {
    const update = this.database
      .prepare(
        `UPDATE tournament_templates
         SET schema_version = ?, template_json = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        template.schemaVersion,
        JSON.stringify(template),
        template.updatedAt,
        template.id,
      );

    if (Number(update.changes) !== 1) return null;
    return this.getTemplate(template.id);
  }

  async deleteTemplate(
    templateId: string,
    updatedAt: number,
  ): Promise<DeleteTournamentTemplateResult> {
    return this.withTransaction(() => {
      const deletion = this.database
        .prepare("DELETE FROM tournament_templates WHERE id = ?")
        .run(templateId);
      if (Number(deletion.changes) !== 1) {
        return { deleted: false, updatedSessions: [] };
      }

      const rows = this.database
        .prepare(
          `SELECT id, schema_version, revision, state_json, created_at, updated_at
           FROM tournament_sessions
           ORDER BY created_at ASC, id ASC`,
        )
        .all() as SqliteSessionRow[];
      const update = this.database.prepare(
        `UPDATE tournament_sessions
         SET state_json = ?, updated_at = ?, revision = ?
         WHERE id = ? AND revision = ?`,
      );
      const updatedSessions: VersionedTournamentSession[] = [];

      for (const row of rows) {
        const current = toVersionedSession(row);
        if (current.session.templateId !== templateId) continue;

        const next = {
          ...current.session,
          templateId: null,
          updatedAt,
        };
        const nextRevision = current.revision + 1;
        const result = update.run(
          JSON.stringify(next),
          updatedAt,
          nextRevision,
          current.session.id,
          current.revision,
        );
        if (Number(result.changes) !== 1) {
          throw new Error(
            "Tournament session revision changed while deleting its template.",
          );
        }
        updatedSessions.push({
          session: next,
          revision: nextRevision,
        });
      }

      return { deleted: true, updatedSessions };
    });
  }

  /**
   * Creates a consistent file backup using SQLite's online backup API.
   * The destination path is owned by the caller.
   */
  async backupTo(destinationPath: string): Promise<void> {
    await this.database.backup(destinationPath);
  }

  close(): void {
    this.database.close();
  }

  private migrate(): void {
    const currentVersion = Number(
      this.database.pragma("user_version", { simple: true }) ?? 0,
    );

    if (currentVersion > DATABASE_SCHEMA_VERSION) {
      throw new Error(
        `Database schema ${currentVersion} is newer than supported schema ${DATABASE_SCHEMA_VERSION}.`,
      );
    }

    if (currentVersion === DATABASE_SCHEMA_VERSION) return;

    this.withTransaction(() => {
      this.database.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          applied_at INTEGER NOT NULL
        ) STRICT;

        CREATE TABLE IF NOT EXISTS tournament_sessions (
          id TEXT PRIMARY KEY NOT NULL,
          schema_version INTEGER NOT NULL CHECK (schema_version > 0),
          revision INTEGER NOT NULL CHECK (revision >= 0),
          state_json TEXT NOT NULL CHECK (json_valid(state_json)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT;

        CREATE TABLE IF NOT EXISTS command_receipts (
          session_id TEXT NOT NULL
            REFERENCES tournament_sessions(id) ON DELETE CASCADE,
          command_id TEXT NOT NULL,
          payload_hash TEXT,
          status TEXT NOT NULL CHECK (status IN ('applied', 'rejected')),
          revision INTEGER NOT NULL CHECK (revision >= 0),
          code TEXT,
          message TEXT,
          processed_at INTEGER NOT NULL,
          PRIMARY KEY (session_id, command_id)
        ) STRICT;

        CREATE TABLE IF NOT EXISTS tournament_events (
          event_id TEXT PRIMARY KEY NOT NULL,
          session_id TEXT NOT NULL
            REFERENCES tournament_sessions(id) ON DELETE CASCADE,
          event_json TEXT NOT NULL CHECK (json_valid(event_json)),
          occurred_at INTEGER NOT NULL
        ) STRICT;

        CREATE INDEX IF NOT EXISTS tournament_events_session_time
          ON tournament_events(session_id, occurred_at, event_id);

        CREATE TABLE IF NOT EXISTS tournament_templates (
          id TEXT PRIMARY KEY NOT NULL,
          schema_version INTEGER NOT NULL CHECK (schema_version > 0),
          template_json TEXT NOT NULL CHECK (json_valid(template_json)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT;

        CREATE INDEX IF NOT EXISTS tournament_templates_created
          ON tournament_templates(created_at DESC, id ASC);
      `);

      const insertMigration = this.database.prepare(
        "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      );
      const migrationAppliedAt = Date.now();
      if (currentVersion < 1) insertMigration.run(1, migrationAppliedAt);
      if (currentVersion < 2) insertMigration.run(2, migrationAppliedAt);
      this.database.exec(`PRAGMA user_version = ${DATABASE_SCHEMA_VERSION}`);
    });
  }

  private getTemplateSync(
    templateId: string,
  ): TournamentTemplate | null {
    const row = this.database
      .prepare(
        `SELECT id, schema_version, template_json, created_at, updated_at
         FROM tournament_templates
         WHERE id = ?`,
      )
      .get(templateId) as SqliteTemplateRow | undefined;

    return row ? toTournamentTemplate(row) : null;
  }

  private insertSessionSync(session: TournamentSession): void {
    this.database
      .prepare(
        `INSERT INTO tournament_sessions (
           id, schema_version, revision, state_json, created_at, updated_at
         ) VALUES (?, ?, 0, ?, ?, ?)`,
      )
      .run(
        session.id,
        session.schemaVersion,
        JSON.stringify(session),
        session.createdAt,
        session.updatedAt,
      );

    this.insertEvents(session.id, session.events);
    this.importLegacyRemoteReceipts(
      session.id,
      session.processedRemoteCommands ?? [],
    );
  }

  private insertTemplateSync(template: TournamentTemplate): void {
    this.database
      .prepare(
        `INSERT INTO tournament_templates (
           id, schema_version, template_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        template.id,
        template.schemaVersion,
        JSON.stringify(template),
        template.createdAt,
        template.updatedAt,
      );
  }

  private getSync(sessionId: string): VersionedTournamentSession | null {
    const row = this.database
      .prepare(
        `SELECT id, schema_version, revision, state_json, created_at, updated_at
         FROM tournament_sessions
         WHERE id = ?`,
      )
      .get(sessionId) as SqliteSessionRow | undefined;

    return row ? toVersionedSession(row) : null;
  }

  private insertEvents(
    sessionId: string,
    events: readonly TournamentEvent[],
  ): void {
    if (events.length === 0) return;

    const statement = this.database.prepare(
      `INSERT INTO tournament_events(event_id, session_id, event_json, occurred_at)
       VALUES (?, ?, ?, ?)`,
    );

    for (const event of events) {
      statement.run(
        event.id,
        sessionId,
        JSON.stringify(event),
        event.occurredAt,
      );
    }
  }

  private importLegacyRemoteReceipts(
    sessionId: string,
    commands: readonly ProcessedTournamentRemoteCommand[],
  ): void {
    if (commands.length === 0) return;

    const statement = this.database.prepare(
      `INSERT INTO command_receipts(
         session_id, command_id, payload_hash, status, revision,
         code, message, processed_at
       ) VALUES (?, ?, NULL, ?, 0, NULL, ?, ?)`,
    );

    for (const command of commands) {
      statement.run(
        sessionId,
        command.commandId,
        command.status,
        command.message,
        command.processedAt,
      );
    }
  }

  private insertReceipt(receipt: TournamentCommandReceipt): void {
    this.database
      .prepare(
        `INSERT INTO command_receipts(
           session_id, command_id, payload_hash, status, revision,
           code, message, processed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        receipt.sessionId,
        receipt.commandId,
        receipt.payloadHash,
        receipt.status,
        receipt.revision,
        receipt.code,
        receipt.message,
        receipt.processedAt,
      );
  }

  private withTransaction<Result>(callback: () => Result): Result {
    return this.database.transaction(callback).immediate();
  }
}

export function openSqliteTournamentSessionRepository(
  databasePath: string,
): SqliteTournamentSessionRepository {
  return new SqliteTournamentSessionRepository(databasePath);
}
