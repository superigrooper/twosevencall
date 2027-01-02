import Database from "better-sqlite3";
import type {
  ClaimLocalDevicePairingInput,
  ClaimLocalDevicePairingResult,
  CreateLocalDevicePairingInput,
  CreateLocalDevicePairingRequestInput,
  CreateLocalDevicePairingRequestResult,
  DecideLocalDevicePairingRequestResult,
  LocalDeviceAccessRepository,
  LocalDevicePairingRequestRecord,
  LocalDevicePairingRequestStatus,
  LocalDeviceRole,
  LocalDeviceSessionRecord,
} from "@/server/ports/localDeviceAccessRepository";
import type {
  TournamentBackupImportInput,
  TournamentBackupImportRepository,
  TournamentBackupImportResult,
} from "@/server/ports/tournamentBackupImportRepository";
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

const DATABASE_SCHEMA_VERSION = 5;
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

type SqliteBackupImportRow = {
  sessions_imported: number;
  templates_imported: number;
};

type SqliteLocalDeviceSessionRow = {
  id: string;
  session_id: string;
  role: LocalDeviceRole;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
  revoked_at: number | null;
};

type SqliteLocalDevicePairingRow = {
  id: string;
  session_id: string;
  role: LocalDeviceRole;
  expires_at: number;
  consumed_at: number | null;
};

type SqliteLocalDevicePairingRequestRow = {
  id: string;
  pairing_id: string;
  session_id: string;
  device_id: string;
  role: LocalDeviceRole;
  confirmation_code: string;
  created_at: number;
  expires_at: number;
  status: "pending" | "approved" | "rejected";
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
  if (!Number.isSafeInteger(row.schema_version) || row.schema_version < 1) {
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

function toLocalDeviceSessionRecord(
  row: SqliteLocalDeviceSessionRow,
): LocalDeviceSessionRecord {
  return {
    deviceId: row.id,
    sessionId: row.session_id,
    role: row.role,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastSeenAt: row.last_seen_at,
    revokedAt: row.revoked_at,
  };
}

function isSafeTimestamp(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function isSha256Hash(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value);
}

/**
 * File-backed SQLite implementation of the tournament aggregate repository.
 *
 * The caller owns the database path and lifecycle. This class never chooses a
 * user-data directory or starts itself as part of the web application.
 */
export class SqliteTournamentSessionRepository
  implements
    TournamentSessionRepository,
    TournamentTemplateRepository,
    TournamentBackupImportRepository,
    LocalDeviceAccessRepository
{
  private readonly database: Database.Database;

  constructor(databasePath: string, database?: Database.Database) {
    this.database =
      database ??
      new Database(databasePath, {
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

  async createPairing(input: CreateLocalDevicePairingInput): Promise<boolean> {
    if (
      !input.pairingId ||
      input.pairingId.length > 128 ||
      !isSha256Hash(input.tokenHash) ||
      !isSafeTimestamp(input.createdAt) ||
      !isSafeTimestamp(input.expiresAt) ||
      input.expiresAt <= input.createdAt
    ) {
      return false;
    }

    return this.withTransaction(() => {
      const session = this.getSync(input.sessionId);
      if (!session || session.session.status !== "running") return false;

      this.database
        .prepare(
          `DELETE FROM local_device_pairing_requests
           WHERE (status <> 'approved' AND expires_at <= ?)
              OR (
                status = 'approved'
                AND NOT EXISTS (
                  SELECT 1
                  FROM local_device_sessions AS device_session
                  WHERE device_session.id = local_device_pairing_requests.device_id
                    AND device_session.revoked_at IS NULL
                    AND device_session.expires_at > ?
                )
              )`,
        )
        .run(input.createdAt, input.createdAt);
      this.database
        .prepare(
          `DELETE FROM local_device_pairings
           WHERE expires_at <= ?
             AND NOT EXISTS (
               SELECT 1
               FROM local_device_pairing_requests AS pairing_request
               JOIN local_device_sessions AS device_session
                 ON device_session.id = pairing_request.device_id
               WHERE pairing_request.pairing_id = local_device_pairings.id
                 AND pairing_request.status = 'approved'
                 AND device_session.revoked_at IS NULL
                 AND device_session.expires_at > ?
             )`,
        )
        .run(input.createdAt, input.createdAt);

      this.database
        .prepare(
          `INSERT INTO local_device_pairings (
             id, session_id, role, token_hash, created_at, expires_at, consumed_at
           ) VALUES (?, ?, ?, ?, ?, ?, NULL)`,
        )
        .run(
          input.pairingId,
          input.sessionId,
          input.role,
          input.tokenHash,
          input.createdAt,
          input.expiresAt,
        );

      return true;
    });
  }

  async claimPairing(
    input: ClaimLocalDevicePairingInput,
  ): Promise<ClaimLocalDevicePairingResult> {
    if (
      !isSha256Hash(input.tokenHash) ||
      !input.deviceId ||
      input.deviceId.length > 128 ||
      !isSha256Hash(input.deviceTokenHash) ||
      !isSafeTimestamp(input.now) ||
      !isSafeTimestamp(input.deviceExpiresAt) ||
      input.deviceExpiresAt <= input.now
    ) {
      return { status: "invalid" };
    }

    return this.withTransaction(() => {
      const pairing = this.database
        .prepare(
          `SELECT id, session_id, role, expires_at, consumed_at
           FROM local_device_pairings
           WHERE token_hash = ?`,
        )
        .get(input.tokenHash) as SqliteLocalDevicePairingRow | undefined;

      if (!pairing || pairing.consumed_at !== null) {
        return { status: "invalid" };
      }

      if (pairing.expires_at <= input.now) {
        this.database
          .prepare("DELETE FROM local_device_pairings WHERE id = ?")
          .run(pairing.id);
        return { status: "expired" };
      }

      const pendingRequest = this.database
        .prepare(
          `SELECT id
           FROM local_device_pairing_requests
           WHERE pairing_id = ? AND status = 'pending' AND expires_at > ?
           LIMIT 1`,
        )
        .get(pairing.id, input.now);
      if (pendingRequest) return { status: "invalid" };

      const session = this.getSync(pairing.session_id);
      if (!session || session.session.status !== "running") {
        this.database
          .prepare("DELETE FROM local_device_pairings WHERE id = ?")
          .run(pairing.id);
        return { status: "expired" };
      }

      if (pairing.role === "remote") {
        const activeRemote = this.database
          .prepare(
            `SELECT id
             FROM local_device_sessions
             WHERE session_id = ?
               AND role = 'remote'
               AND revoked_at IS NULL
               AND expires_at > ?
             LIMIT 1`,
          )
          .get(pairing.session_id, input.now);

        if (activeRemote) return { status: "remote-busy" };
      }

      const consumed = this.database
        .prepare(
          `UPDATE local_device_pairings
           SET consumed_at = ?
           WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
        )
        .run(input.now, pairing.id, input.now);

      if (Number(consumed.changes) !== 1) return { status: "invalid" };

      this.database
        .prepare(
          `INSERT INTO local_device_sessions (
             id, session_id, role, token_hash, created_at, expires_at,
             last_seen_at, revoked_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
        )
        .run(
          input.deviceId,
          pairing.session_id,
          pairing.role,
          input.deviceTokenHash,
          input.now,
          input.deviceExpiresAt,
          input.now,
        );

      return {
        status: "claimed",
        deviceId: input.deviceId,
        sessionId: pairing.session_id,
        role: pairing.role,
        expiresAt: input.deviceExpiresAt,
      };
    });
  }

  async createPairingRequest(
    input: CreateLocalDevicePairingRequestInput,
  ): Promise<CreateLocalDevicePairingRequestResult> {
    if (
      !isSha256Hash(input.pairingTokenHash) ||
      !input.requestId ||
      input.requestId.length > 128 ||
      !input.deviceId ||
      input.deviceId.length > 128 ||
      !isSha256Hash(input.requestTokenHash) ||
      !isSha256Hash(input.deviceTokenHash) ||
      !/^\d{6}$/.test(input.confirmationCode) ||
      !isSafeTimestamp(input.now) ||
      !isSafeTimestamp(input.expiresAt) ||
      input.expiresAt <= input.now
    ) {
      return { status: "invalid" };
    }

    return this.withTransaction(() => {
      const pairing = this.database
        .prepare(
          `SELECT id, session_id, role, expires_at, consumed_at
           FROM local_device_pairings
           WHERE token_hash = ?`,
        )
        .get(input.pairingTokenHash) as SqliteLocalDevicePairingRow | undefined;

      if (!pairing) return { status: "invalid" };

      if (pairing.consumed_at !== null) {
        const approvedRequest = this.database
          .prepare(
            `SELECT id, session_id, device_id, role, confirmation_code,
                    created_at, expires_at
             FROM local_device_pairing_requests
             WHERE pairing_id = ? AND request_token_hash = ?
               AND device_token_hash = ? AND status = 'approved'
             LIMIT 1`,
          )
          .get(pairing.id, input.requestTokenHash, input.deviceTokenHash) as
          | {
              id: string;
              session_id: string;
              device_id: string;
              role: LocalDeviceRole;
              confirmation_code: string;
              created_at: number;
              expires_at: number;
            }
          | undefined;

        if (!approvedRequest) return { status: "invalid" };

        return {
          status: "pending",
          request: {
            requestId: approvedRequest.id,
            sessionId: approvedRequest.session_id,
            deviceId: approvedRequest.device_id,
            role: approvedRequest.role,
            confirmationCode: approvedRequest.confirmation_code,
            createdAt: approvedRequest.created_at,
            expiresAt: approvedRequest.expires_at,
          },
        };
      }

      const requestExpiresAt = Math.min(input.expiresAt, pairing.expires_at);
      if (pairing.expires_at <= input.now || requestExpiresAt <= input.now) {
        return { status: "expired" };
      }

      this.database
        .prepare(
          `UPDATE local_device_pairing_requests
           SET status = 'rejected'
           WHERE pairing_id = ? AND status = 'pending' AND expires_at <= ?`,
        )
        .run(pairing.id, input.now);

      const existingRequest = this.database
        .prepare(
          `SELECT id, session_id, device_id, role, confirmation_code,
                  created_at, expires_at, request_token_hash, device_token_hash
           FROM local_device_pairing_requests
           WHERE pairing_id = ? AND status = 'pending' AND expires_at > ?
           LIMIT 1`,
        )
        .get(pairing.id, input.now) as
        | (SqliteLocalDevicePairingRequestRow & {
            request_token_hash: string;
            device_token_hash: string;
          })
        | undefined;

      if (existingRequest) {
        if (
          existingRequest.request_token_hash !== input.requestTokenHash ||
          existingRequest.device_token_hash !== input.deviceTokenHash
        ) {
          return { status: "request-pending" };
        }

        return {
          status: "pending",
          request: {
            requestId: existingRequest.id,
            sessionId: existingRequest.session_id,
            deviceId: existingRequest.device_id,
            role: existingRequest.role,
            confirmationCode: existingRequest.confirmation_code,
            createdAt: existingRequest.created_at,
            expiresAt: existingRequest.expires_at,
          },
        };
      }

      const session = this.getSync(pairing.session_id);
      if (!session || session.session.status !== "running") {
        return { status: "expired" };
      }

      if (pairing.role === "remote") {
        const activeRemote = this.database
          .prepare(
            `SELECT id
             FROM local_device_sessions
             WHERE session_id = ?
               AND role = 'remote'
               AND revoked_at IS NULL
               AND expires_at > ?
             LIMIT 1`,
          )
          .get(pairing.session_id, input.now);
        const pendingRemote = this.database
          .prepare(
            `SELECT id
             FROM local_device_pairing_requests
             WHERE session_id = ?
               AND role = 'remote'
               AND status = 'pending'
               AND expires_at > ?
             LIMIT 1`,
          )
          .get(pairing.session_id, input.now);

        if (activeRemote || pendingRemote) return { status: "remote-busy" };
      }

      const previousRequest = this.database
        .prepare(
          `SELECT id, session_id, device_id, role, confirmation_code,
                  created_at, expires_at, status, request_token_hash,
                  device_token_hash
           FROM local_device_pairing_requests
           WHERE pairing_id = ? AND request_token_hash = ?
             AND device_token_hash = ?
           ORDER BY created_at DESC
           LIMIT 1`,
        )
        .get(pairing.id, input.requestTokenHash, input.deviceTokenHash) as
        | (SqliteLocalDevicePairingRequestRow & {
            request_token_hash: string;
            device_token_hash: string;
          })
        | undefined;

      if (previousRequest && previousRequest.status === "rejected") {
        this.database
          .prepare(
            `UPDATE local_device_pairing_requests
             SET device_id = ?, confirmation_code = ?, created_at = ?,
                 expires_at = ?, status = 'pending', approved_at = NULL
             WHERE id = ? AND status = 'rejected'`,
          )
          .run(
            input.deviceId,
            input.confirmationCode,
            input.now,
            requestExpiresAt,
            previousRequest.id,
          );

        return {
          status: "pending",
          request: {
            requestId: previousRequest.id,
            sessionId: previousRequest.session_id,
            deviceId: input.deviceId,
            role: previousRequest.role,
            confirmationCode: input.confirmationCode,
            createdAt: input.now,
            expiresAt: requestExpiresAt,
          },
        };
      }

      this.database
        .prepare(
          `INSERT INTO local_device_pairing_requests (
             id, pairing_id, session_id, device_id, role, request_token_hash,
             device_token_hash, confirmation_code, created_at, expires_at,
             status, approved_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL)`,
        )
        .run(
          input.requestId,
          pairing.id,
          pairing.session_id,
          input.deviceId,
          pairing.role,
          input.requestTokenHash,
          input.deviceTokenHash,
          input.confirmationCode,
          input.now,
          requestExpiresAt,
        );

      return {
        status: "pending",
        request: {
          requestId: input.requestId,
          sessionId: pairing.session_id,
          deviceId: input.deviceId,
          role: pairing.role,
          confirmationCode: input.confirmationCode,
          createdAt: input.now,
          expiresAt: requestExpiresAt,
        },
      };
    });
  }

  async listPendingPairingRequests(
    sessionId: string,
    now: number,
  ): Promise<LocalDevicePairingRequestRecord[]> {
    if (!isSafeTimestamp(now)) return [];

    const session = this.getSync(sessionId);
    if (!session || session.session.status !== "running") return [];

    this.database
      .prepare(
        `UPDATE local_device_pairing_requests
         SET status = 'rejected'
         WHERE session_id = ? AND status = 'pending' AND expires_at <= ?`,
      )
      .run(sessionId, now);

    const rows = this.database
      .prepare(
        `SELECT id, session_id, device_id, role, confirmation_code,
                created_at, expires_at, status
         FROM local_device_pairing_requests
         WHERE session_id = ? AND status = 'pending' AND expires_at > ?
         ORDER BY created_at ASC, id ASC`,
      )
      .all(sessionId, now) as SqliteLocalDevicePairingRequestRow[];

    return rows.map((row) => ({
      requestId: row.id,
      sessionId: row.session_id,
      deviceId: row.device_id,
      role: row.role,
      confirmationCode: row.confirmation_code,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }));
  }

  async decidePairingRequest(input: {
    sessionId: string;
    requestId: string;
    decision: "approve" | "reject";
    now: number;
    deviceExpiresAt: number;
  }): Promise<DecideLocalDevicePairingRequestResult> {
    if (
      !input.sessionId ||
      !input.requestId ||
      input.requestId.length > 128 ||
      !isSafeTimestamp(input.now) ||
      !isSafeTimestamp(input.deviceExpiresAt) ||
      input.deviceExpiresAt <= input.now
    ) {
      return { status: "invalid" };
    }

    return this.withTransaction(() => {
      const request = this.database
        .prepare(
          `SELECT id, pairing_id, session_id, device_id, role,
                  device_token_hash, expires_at, status
           FROM local_device_pairing_requests
           WHERE id = ? AND session_id = ?`,
        )
        .get(input.requestId, input.sessionId) as
        | (SqliteLocalDevicePairingRequestRow & {
            device_token_hash: string;
          })
        | undefined;

      if (!request) return { status: "invalid" };
      if (request.status === "rejected") return { status: "rejected" };

      if (request.status === "approved") {
        const existing = this.database
          .prepare(
            `SELECT id, session_id, role, created_at, expires_at,
                    last_seen_at, revoked_at
             FROM local_device_sessions
             WHERE id = ? AND token_hash = ?
               AND revoked_at IS NULL AND expires_at > ?`,
          )
          .get(request.device_id, request.device_token_hash, input.now) as
          | SqliteLocalDeviceSessionRow
          | undefined;
        return existing
          ? { status: "approved", device: toLocalDeviceSessionRecord(existing) }
          : { status: "invalid" };
      }

      if (request.expires_at <= input.now) {
        this.database
          .prepare(
            `UPDATE local_device_pairing_requests
             SET status = 'rejected'
             WHERE id = ? AND status = 'pending'`,
          )
          .run(input.requestId);
        return { status: "expired" };
      }

      const session = this.getSync(input.sessionId);
      if (!session || session.session.status !== "running") {
        this.database
          .prepare(
            `UPDATE local_device_pairing_requests
             SET status = 'rejected'
             WHERE id = ? AND status = 'pending'`,
          )
          .run(input.requestId);
        return { status: "expired" };
      }

      if (input.decision === "reject") {
        this.database
          .prepare(
            `UPDATE local_device_pairing_requests
             SET status = 'rejected'
             WHERE id = ? AND status = 'pending' AND expires_at > ?`,
          )
          .run(input.requestId, input.now);
        return { status: "rejected" };
      }

      if (request.role === "remote") {
        const activeRemote = this.database
          .prepare(
            `SELECT id
             FROM local_device_sessions
             WHERE session_id = ?
               AND role = 'remote'
               AND revoked_at IS NULL
               AND expires_at > ?
             LIMIT 1`,
          )
          .get(input.sessionId, input.now);

        if (activeRemote) return { status: "remote-busy" };
      }

      const consumedPairing = this.database
        .prepare(
          `UPDATE local_device_pairings
           SET consumed_at = ?
           WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
        )
        .run(input.now, request.pairing_id, input.now);

      if (Number(consumedPairing.changes) !== 1) {
        return { status: "expired" };
      }

      const approved = this.database
        .prepare(
          `UPDATE local_device_pairing_requests
           SET status = 'approved', approved_at = ?
           WHERE id = ? AND status = 'pending' AND expires_at > ?`,
        )
        .run(input.now, input.requestId, input.now);

      if (Number(approved.changes) !== 1) return { status: "invalid" };

      this.database
        .prepare(
          `UPDATE local_device_pairing_requests
           SET status = 'rejected'
           WHERE pairing_id = ? AND id <> ? AND status = 'pending'`,
        )
        .run(request.pairing_id, input.requestId);

      this.database
        .prepare(
          `INSERT INTO local_device_sessions (
             id, session_id, role, token_hash, created_at, expires_at,
             last_seen_at, revoked_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
        )
        .run(
          request.device_id,
          request.session_id,
          request.role,
          request.device_token_hash,
          input.now,
          input.deviceExpiresAt,
          input.now,
        );

      return {
        status: "approved",
        device: {
          deviceId: request.device_id,
          sessionId: request.session_id,
          role: request.role,
          createdAt: input.now,
          expiresAt: input.deviceExpiresAt,
          lastSeenAt: input.now,
          revokedAt: null,
        },
      };
    });
  }

  async getPairingRequestStatus(input: {
    requestTokenHash: string;
    deviceTokenHash: string;
    now: number;
  }): Promise<LocalDevicePairingRequestStatus> {
    if (
      !isSha256Hash(input.requestTokenHash) ||
      !isSha256Hash(input.deviceTokenHash) ||
      !isSafeTimestamp(input.now)
    ) {
      return { status: "invalid" };
    }

    const request = this.database
      .prepare(
        `SELECT id, session_id, device_id, role, expires_at, status,
                device_token_hash
         FROM local_device_pairing_requests
         WHERE request_token_hash = ?`,
      )
      .get(input.requestTokenHash) as
      | (SqliteLocalDevicePairingRequestRow & {
          device_token_hash: string;
        })
      | undefined;

    if (!request || request.device_token_hash !== input.deviceTokenHash) {
      return { status: "invalid" };
    }
    if (request.status === "rejected") return { status: "rejected" };
    if (request.status === "pending") {
      return request.expires_at <= input.now
        ? { status: "expired" }
        : { status: "pending", expiresAt: request.expires_at };
    }

    const device = this.database
      .prepare(
        `SELECT id, session_id, role, created_at, expires_at,
                last_seen_at, revoked_at
         FROM local_device_sessions
         WHERE id = ? AND token_hash = ?
           AND revoked_at IS NULL AND expires_at > ?`,
      )
      .get(request.device_id, request.device_token_hash, input.now) as
      | SqliteLocalDeviceSessionRow
      | undefined;

    if (!device) return { status: "expired" };

    const session = this.getSync(request.session_id);
    if (!session || session.session.status !== "running") {
      return { status: "expired" };
    }

    return {
      status: "approved",
      device: toLocalDeviceSessionRecord(device),
    };
  }

  async authenticateDeviceSession(input: {
    deviceId: string;
    tokenHash: string;
    now: number;
  }): Promise<LocalDeviceSessionRecord | null> {
    if (
      !input.deviceId ||
      input.deviceId.length > 128 ||
      !isSha256Hash(input.tokenHash) ||
      !isSafeTimestamp(input.now)
    ) {
      return null;
    }

    return this.withTransaction(() => {
      const row = this.database
        .prepare(
          `SELECT id, session_id, role, created_at, expires_at,
                  last_seen_at, revoked_at
           FROM local_device_sessions
           WHERE id = ? AND token_hash = ?
             AND revoked_at IS NULL AND expires_at > ?`,
        )
        .get(input.deviceId, input.tokenHash, input.now) as
        | SqliteLocalDeviceSessionRow
        | undefined;

      if (!row) return null;

      this.database
        .prepare(
          `UPDATE local_device_sessions
           SET last_seen_at = ?
           WHERE id = ? AND token_hash = ?
             AND revoked_at IS NULL AND expires_at > ?`,
        )
        .run(input.now, input.deviceId, input.tokenHash, input.now);

      return toLocalDeviceSessionRecord({
        ...row,
        last_seen_at: input.now,
      });
    });
  }

  async listDeviceSessions(
    sessionId: string,
    now: number,
  ): Promise<LocalDeviceSessionRecord[]> {
    if (!isSafeTimestamp(now)) return [];

    const rows = this.database
      .prepare(
        `SELECT id, session_id, role, created_at, expires_at,
                last_seen_at, revoked_at
         FROM local_device_sessions
         WHERE session_id = ? AND revoked_at IS NULL AND expires_at > ?
         ORDER BY created_at ASC, id ASC`,
      )
      .all(sessionId, now) as SqliteLocalDeviceSessionRow[];

    return rows.map(toLocalDeviceSessionRecord);
  }

  async revokeDeviceSession(
    sessionId: string,
    deviceId: string,
    now: number,
  ): Promise<boolean> {
    if (!isSafeTimestamp(now)) return false;

    const result = this.database
      .prepare(
        `UPDATE local_device_sessions
         SET revoked_at = ?
         WHERE session_id = ? AND id = ? AND revoked_at IS NULL`,
      )
      .run(now, sessionId, deviceId);

    return Number(result.changes) === 1;
  }

  async revokeDeviceSessions(
    sessionId: string,
    now: number,
    role?: LocalDeviceRole,
  ): Promise<number> {
    if (!isSafeTimestamp(now)) return 0;

    const result = role
      ? this.database
          .prepare(
            `UPDATE local_device_sessions
             SET revoked_at = ?
             WHERE session_id = ? AND role = ? AND revoked_at IS NULL`,
          )
          .run(now, sessionId, role)
      : this.database
          .prepare(
            `UPDATE local_device_sessions
             SET revoked_at = ?
             WHERE session_id = ? AND revoked_at IS NULL`,
          )
          .run(now, sessionId);

    return Number(result.changes);
  }

  async revokePendingPairings(sessionId: string, now: number): Promise<number> {
    if (!isSafeTimestamp(now)) return 0;

    return this.withTransaction(() => {
      this.database
        .prepare(
          `UPDATE local_device_pairing_requests
           SET status = 'rejected'
           WHERE session_id = ? AND status = 'pending'`,
        )
        .run(sessionId);

      const result = this.database
        .prepare(
          `UPDATE local_device_pairings
           SET consumed_at = ?
           WHERE session_id = ? AND consumed_at IS NULL`,
        )
        .run(now, sessionId);

      return Number(result.changes);
    });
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
   * Imports a complete validated backup without replacing existing rows.
   * Templates, sessions, events, legacy command receipts and the import receipt
   * are written inside one immediate transaction.
   */
  async importBackup(
    input: TournamentBackupImportInput,
  ): Promise<TournamentBackupImportResult> {
    if (
      !/^[a-f0-9]{64}$/.test(input.sourceHash) ||
      !isSafeTimestamp(input.importedAt)
    ) {
      throw new Error("Tournament backup import metadata is invalid.");
    }

    return this.withTransaction(() => {
      const previousImport = this.database
        .prepare(
          `SELECT sessions_imported, templates_imported
           FROM backup_imports WHERE source_hash = ?`,
        )
        .get(input.sourceHash) as SqliteBackupImportRow | undefined;

      if (previousImport) {
        return {
          status: "duplicate",
          sessionsImported: previousImport.sessions_imported,
          templatesImported: previousImport.templates_imported,
        };
      }

      const sessionIds: string[] = [];
      const templateIds: string[] = [];
      const eventIds: string[] = [];
      const seenSessionIds = new Set<string>();
      const seenTemplateIds = new Set<string>();
      const seenEventIds = new Set<string>();
      const incomingTemplateIds = new Set(
        input.templates.map((template) => template.id),
      );

      for (const session of input.sessions) {
        if (seenSessionIds.has(session.id)) sessionIds.push(session.id);
        seenSessionIds.add(session.id);
        const existing = this.database
          .prepare("SELECT id FROM tournament_sessions WHERE id = ?")
          .get(session.id);
        if (existing) sessionIds.push(session.id);

        if (
          session.templateId !== null &&
          !incomingTemplateIds.has(session.templateId) &&
          !this.database
            .prepare("SELECT id FROM tournament_templates WHERE id = ?")
            .get(session.templateId)
        ) {
          templateIds.push(session.templateId);
        }

        for (const event of session.events) {
          if (seenEventIds.has(event.id)) eventIds.push(event.id);
          seenEventIds.add(event.id);
          const existingEvent = this.database
            .prepare(
              "SELECT event_id FROM tournament_events WHERE event_id = ?",
            )
            .get(event.id);
          if (existingEvent) eventIds.push(event.id);
        }
      }

      for (const template of input.templates) {
        if (seenTemplateIds.has(template.id)) templateIds.push(template.id);
        seenTemplateIds.add(template.id);
        const existing = this.database
          .prepare("SELECT id FROM tournament_templates WHERE id = ?")
          .get(template.id);
        if (existing) templateIds.push(template.id);
      }

      const uniqueSessionIds = [...new Set(sessionIds)].sort();
      const uniqueTemplateIds = [...new Set(templateIds)].sort();
      const uniqueEventIds = [...new Set(eventIds)].sort();
      if (
        uniqueSessionIds.length > 0 ||
        uniqueTemplateIds.length > 0 ||
        uniqueEventIds.length > 0
      ) {
        return {
          status: "conflict",
          sessionIds: uniqueSessionIds,
          templateIds: uniqueTemplateIds,
          eventIds: uniqueEventIds,
        };
      }

      for (const template of input.templates) {
        this.insertTemplateSync(template);
      }
      for (const session of input.sessions) {
        this.insertSessionSync(session);
      }

      this.database
        .prepare(
          `INSERT INTO backup_imports (
             source_hash, imported_at, sessions_imported, templates_imported
           ) VALUES (?, ?, ?, ?)`,
        )
        .run(
          input.sourceHash,
          input.importedAt,
          input.sessions.length,
          input.templates.length,
        );

      return {
        status: "imported",
        sessionsImported: input.sessions.length,
        templatesImported: input.templates.length,
      };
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

        CREATE TABLE IF NOT EXISTS backup_imports (
          source_hash TEXT PRIMARY KEY NOT NULL CHECK (length(source_hash) = 64),
          imported_at INTEGER NOT NULL,
          sessions_imported INTEGER NOT NULL CHECK (sessions_imported >= 0),
          templates_imported INTEGER NOT NULL CHECK (templates_imported >= 0)
        ) STRICT;

        CREATE TABLE IF NOT EXISTS local_device_pairings (
          id TEXT PRIMARY KEY NOT NULL,
          session_id TEXT NOT NULL
            REFERENCES tournament_sessions(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('viewer', 'remote')),
          token_hash TEXT NOT NULL UNIQUE,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
          consumed_at INTEGER
        ) STRICT;

        CREATE INDEX IF NOT EXISTS local_device_pairings_session_expiry
          ON local_device_pairings(session_id, expires_at);

        CREATE TABLE IF NOT EXISTS local_device_pairing_requests (
          id TEXT PRIMARY KEY NOT NULL,
          pairing_id TEXT NOT NULL
            REFERENCES local_device_pairings(id) ON DELETE CASCADE,
          session_id TEXT NOT NULL
            REFERENCES tournament_sessions(id) ON DELETE CASCADE,
          device_id TEXT NOT NULL UNIQUE,
          role TEXT NOT NULL CHECK (role IN ('viewer', 'remote')),
          request_token_hash TEXT NOT NULL UNIQUE,
          device_token_hash TEXT NOT NULL UNIQUE,
          confirmation_code TEXT NOT NULL CHECK (length(confirmation_code) = 6),
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
          status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
          approved_at INTEGER
        ) STRICT;

        CREATE INDEX IF NOT EXISTS local_device_pairing_requests_session_status
          ON local_device_pairing_requests(session_id, status, expires_at);

        CREATE INDEX IF NOT EXISTS local_device_pairing_requests_pairing_status
          ON local_device_pairing_requests(pairing_id, status, expires_at);

        CREATE TABLE IF NOT EXISTS local_device_sessions (
          id TEXT PRIMARY KEY NOT NULL,
          session_id TEXT NOT NULL
            REFERENCES tournament_sessions(id) ON DELETE CASCADE,
          role TEXT NOT NULL CHECK (role IN ('viewer', 'remote')),
          token_hash TEXT NOT NULL UNIQUE,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
          last_seen_at INTEGER NOT NULL,
          revoked_at INTEGER
        ) STRICT;

        CREATE INDEX IF NOT EXISTS local_device_sessions_session_role
          ON local_device_sessions(session_id, role, expires_at);
      `);

      const insertMigration = this.database.prepare(
        "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      );
      const migrationAppliedAt = Date.now();
      if (currentVersion < 1) insertMigration.run(1, migrationAppliedAt);
      if (currentVersion < 2) insertMigration.run(2, migrationAppliedAt);
      if (currentVersion < 3) insertMigration.run(3, migrationAppliedAt);
      if (currentVersion < 4) insertMigration.run(4, migrationAppliedAt);
      if (currentVersion < 5) insertMigration.run(5, migrationAppliedAt);
      this.database.exec(`PRAGMA user_version = ${DATABASE_SCHEMA_VERSION}`);
    });
  }

  private getTemplateSync(templateId: string): TournamentTemplate | null {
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
  database?: Database.Database,
): SqliteTournamentSessionRepository {
  return new SqliteTournamentSessionRepository(databasePath, database);
}
