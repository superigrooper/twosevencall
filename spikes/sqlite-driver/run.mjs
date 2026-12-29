import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { Database as NodeDatabase } from "node:sqlite";

const BETTER_SQLITE3_ROOT = process.env.BETTER_SQLITE3_ROOT;
if (!BETTER_SQLITE3_ROOT) {
  throw new Error(
    "Set BETTER_SQLITE3_ROOT to the temporary better-sqlite3 install directory.",
  );
}

const betterRequire = createRequire(
  join(resolve(BETTER_SQLITE3_ROOT), "__sqlite-spike-loader__.cjs"),
);
const BetterSqliteDatabase = betterRequire("better-sqlite3");

const NOW = Date.UTC(2026, 11, 29, 10, 0, 0);
const BENCHMARK_WRITES = 200;

function openNodeSqlite(path) {
  const database = new NodeDatabase(path, {
    timeout: 5_000,
    defensive: true,
    enableForeignKeyConstraints: true,
  });

  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA busy_timeout = 5000");

  return {
    exec: (sql) => database.exec(sql),
    prepare: (sql) => database.prepare(sql),
    transaction(callback) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const result = callback();
        database.exec("COMMIT");
        return result;
      } catch (error) {
        if (database.isTransaction) database.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => database.close(),
  };
}

function openBetterSqlite(path) {
  const database = new BetterSqliteDatabase(path, { timeout: 5_000 });
  database.pragma("foreign_keys = ON");
  database.pragma("journal_mode = WAL");
  database.pragma("busy_timeout = 5000");

  return {
    exec: (sql) => database.exec(sql),
    prepare: (sql) => database.prepare(sql),
    transaction(callback) {
      return database.transaction(callback).immediate();
    },
    close: () => database.close(),
  };
}

const drivers = [
  { name: "node:sqlite", open: openNodeSqlite },
  { name: "better-sqlite3", open: openBetterSqlite },
];

function createSchema(database) {
  database.exec(`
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
      session_id TEXT NOT NULL REFERENCES tournament_sessions(id) ON DELETE CASCADE,
      command_id TEXT NOT NULL,
      payload_hash TEXT,
      status TEXT NOT NULL CHECK (status IN ('applied', 'rejected')),
      revision INTEGER NOT NULL CHECK (revision >= 0),
      message TEXT,
      processed_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, command_id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS tournament_events (
      event_id TEXT PRIMARY KEY NOT NULL,
      session_id TEXT NOT NULL REFERENCES tournament_sessions(id) ON DELETE CASCADE,
      event_json TEXT NOT NULL CHECK (json_valid(event_json)),
      occurred_at INTEGER NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS tournament_events_session_time
      ON tournament_events(session_id, occurred_at, event_id);
  `);

  database
    .prepare(
      "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)",
    )
    .run(1, NOW);
  database.exec("PRAGMA user_version = 1");
}

function getOne(database, sql, ...parameters) {
  const row = database.prepare(sql).get(...parameters);
  return row ? { ...row } : null;
}

function insertInitialSession(database, session) {
  database.transaction(() => {
    database
      .prepare(`
      INSERT INTO tournament_sessions (
        id, schema_version, revision, state_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `)
      .run(
        session.id,
        session.schemaVersion,
        0,
        JSON.stringify(session),
        session.createdAt,
        session.updatedAt,
      );

    const insertLegacyReceipt = database.prepare(`
      INSERT INTO command_receipts (
        session_id, command_id, payload_hash, status, revision, message, processed_at
      ) VALUES (?, ?, NULL, ?, 0, ?, ?)
    `);
    for (const command of session.processedRemoteCommands ?? []) {
      insertLegacyReceipt.run(
        session.id,
        command.commandId,
        command.status,
        command.message,
        command.processedAt,
      );
    }
  });
}

function executeCommand(database, input) {
  return database.transaction(() => {
    const previous = getOne(
      database,
      `SELECT payload_hash, status, revision
       FROM command_receipts
       WHERE session_id = ? AND command_id = ?`,
      input.sessionId,
      input.commandId,
    );

    if (previous) {
      return previous.payload_hash === null ||
        previous.payload_hash === input.payloadHash
        ? { status: "duplicate", revision: previous.revision }
        : { status: "idempotency-key-reuse" };
    }

    const update = database
      .prepare(`
      UPDATE tournament_sessions
      SET state_json = ?, updated_at = ?, revision = revision + 1
      WHERE id = ? AND revision = ?
    `)
      .run(
        JSON.stringify(input.session),
        input.updatedAt,
        input.sessionId,
        input.expectedRevision,
      );

    if (Number(update.changes) !== 1) return { status: "conflict" };

    const nextRevision = input.expectedRevision + 1;
    database
      .prepare(`
      INSERT INTO command_receipts (
        session_id, command_id, payload_hash, status, revision, message, processed_at
      ) VALUES (?, ?, ?, 'applied', ?, NULL, ?)
    `)
      .run(
        input.sessionId,
        input.commandId,
        input.payloadHash,
        nextRevision,
        input.processedAt,
      );

    const insertEvent = database.prepare(`
      INSERT INTO tournament_events(event_id, session_id, event_json, occurred_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const event of input.events) {
      insertEvent.run(
        event.id,
        input.sessionId,
        JSON.stringify(event),
        event.occurredAt,
      );
    }

    return { status: "applied", revision: nextRevision };
  });
}

function createInitialSession() {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "spike-session",
    templateId: null,
    name: "SQLite driver spike",
    status: "running",
    settings: { buyIn: { price: 100, startingStack: 10_000 } },
    participants: [
      {
        id: "player-1",
        name: "Player 1",
        status: "active",
        entries: [
          {
            id: "entry-1",
            kind: "buy-in",
            amount: 100,
            chips: 10_000,
            levelNumber: 1,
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
      secondsRemaining: 600,
      isPaused: false,
      updatedAt: NOW,
    },
    events: [],
    processedRemoteCommands: [
      {
        commandId: "legacy-remote-command",
        status: "applied",
        message: null,
        processedAt: NOW - 1_000,
      },
    ],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: NOW,
    completedAt: null,
  };
}

function assertSqlitePragmas(database) {
  const journal = getOne(database, "PRAGMA journal_mode");
  const foreignKeys = getOne(database, "PRAGMA foreign_keys");
  const busyTimeout = getOne(database, "PRAGMA busy_timeout");
  assert.equal(String(Object.values(journal)[0]).toLowerCase(), "wal");
  assert.equal(Number(Object.values(foreignKeys)[0]), 1);
  assert.equal(Number(Object.values(busyTimeout)[0]), 5_000);
}

function runDriver(driver) {
  const tempDir = mkdtempSync(join(tmpdir(), "twosevencall-sqlite-spike-"));
  const databasePath = join(tempDir, "tournament.sqlite");
  const backupPath = join(tempDir, "tournament-backup.sqlite");
  const checks = [];
  let database;

  const check = (name, callback) => {
    callback();
    checks.push(name);
  };

  try {
    database = driver.open(databasePath);
    createSchema(database);

    const sqliteVersion = Object.values(
      getOne(database, "SELECT sqlite_version() AS version"),
    )[0];

    check("file-backed database and schema migration", () => {
      assert.equal(
        Number(Object.values(getOne(database, "PRAGMA user_version"))[0]),
        1,
      );
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM schema_migrations")
            .count,
        ),
        1,
      );
    });

    check("WAL, foreign keys and busy timeout", () => {
      assertSqlitePragmas(database);
    });

    const session = createInitialSession();
    insertInitialSession(database, session);

    check("legacy processedRemoteCommands seed durable receipts", () => {
      const loaded = getOne(
        database,
        "SELECT state_json FROM tournament_sessions WHERE id = ?",
        session.id,
      );
      assert.equal(
        JSON.parse(loaded.state_json).processedRemoteCommands[0].commandId,
        "legacy-remote-command",
      );
      assert.deepEqual(
        executeCommand(database, {
          sessionId: session.id,
          commandId: "legacy-remote-command",
          payloadHash: "sha256:legacy-retry",
          expectedRevision: 0,
          session,
          updatedAt: NOW,
          processedAt: NOW,
          events: [],
        }),
        { status: "duplicate", revision: 0 },
      );
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM command_receipts")
            .count,
        ),
        1,
      );
    });

    const firstInput = {
      sessionId: session.id,
      commandId: "command-1",
      payloadHash: "sha256:payload-one",
      expectedRevision: 0,
      session: { ...session, name: "Updated tournament", updatedAt: NOW + 1 },
      updatedAt: NOW + 1,
      processedAt: NOW + 1,
      events: [
        {
          id: "event-1",
          type: "tournament-renamed",
          occurredAt: NOW + 1,
          actor: { source: "app" },
        },
        {
          id: "event-2",
          type: "timer-paused",
          occurredAt: NOW + 2,
          actor: { source: "remote" },
        },
      ],
    };

    check("aggregate, command receipt and event commit atomically", () => {
      assert.deepEqual(executeCommand(database, firstInput), {
        status: "applied",
        revision: 1,
      });
      const stored = getOne(
        database,
        "SELECT revision, state_json FROM tournament_sessions WHERE id = ?",
        session.id,
      );
      assert.equal(stored.revision, 1);
      assert.equal(JSON.parse(stored.state_json).name, "Updated tournament");
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM command_receipts")
            .count,
        ),
        2,
      );
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM tournament_events")
            .count,
        ),
        2,
      );
    });

    check("same command and payload are idempotent", () => {
      assert.deepEqual(executeCommand(database, firstInput), {
        status: "duplicate",
        revision: 1,
      });
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM tournament_events")
            .count,
        ),
        2,
      );
    });

    check("reusing a command ID with a different payload is rejected", () => {
      assert.deepEqual(
        executeCommand(database, {
          ...firstInput,
          payloadHash: "sha256:different",
        }),
        { status: "idempotency-key-reuse" },
      );
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM command_receipts")
            .count,
        ),
        2,
      );
    });

    check("stale revision returns conflict without a receipt", () => {
      const stale = executeCommand(database, {
        ...firstInput,
        commandId: "command-stale",
        payloadHash: "sha256:stale",
        expectedRevision: 0,
        session: { ...session, name: "Must not overwrite", updatedAt: NOW + 3 },
        updatedAt: NOW + 3,
        processedAt: NOW + 3,
        events: [{ id: "event-stale", type: "stale", occurredAt: NOW + 3 }],
      });
      assert.deepEqual(stale, { status: "conflict" });
      assert.equal(
        Number(
          getOne(database, "SELECT COUNT(*) AS count FROM command_receipts")
            .count,
        ),
        2,
      );
      assert.equal(
        getOne(
          database,
          "SELECT revision FROM tournament_sessions WHERE id = ?",
          session.id,
        ).revision,
        1,
      );
    });

    check("foreign key constraints reject orphaned receipts", () => {
      assert.throws(() =>
        database
          .prepare(`
        INSERT INTO command_receipts (
          session_id, command_id, payload_hash, status, revision, processed_at
        ) VALUES ('missing-session', 'orphan', 'hash', 'applied', 1, ?)
      `)
          .run(NOW + 4),
      );
    });

    check(
      "a failed event insert rolls back aggregate and receipt writes",
      () => {
        const before = getOne(
          database,
          "SELECT revision, state_json FROM tournament_sessions WHERE id = ?",
          session.id,
        );
        database.exec(`
        CREATE TRIGGER fail_selected_event
        BEFORE INSERT ON tournament_events
        WHEN NEW.event_id = 'event-force-rollback'
        BEGIN
          SELECT RAISE(ABORT, 'forced rollback');
        END;
      `);

        assert.throws(
          () =>
            executeCommand(database, {
              sessionId: session.id,
              commandId: "command-rollback",
              payloadHash: "sha256:rollback",
              expectedRevision: 1,
              session: {
                ...JSON.parse(before.state_json),
                name: "Must roll back",
                updatedAt: NOW + 5,
              },
              updatedAt: NOW + 5,
              processedAt: NOW + 5,
              events: [
                {
                  id: "event-before-failure",
                  type: "first",
                  occurredAt: NOW + 5,
                },
                {
                  id: "event-force-rollback",
                  type: "failure",
                  occurredAt: NOW + 6,
                },
              ],
            }),
          /forced rollback/i,
        );

        const after = getOne(
          database,
          "SELECT revision, state_json FROM tournament_sessions WHERE id = ?",
          session.id,
        );
        assert.deepEqual(after, before);
        assert.equal(
          getOne(
            database,
            "SELECT command_id FROM command_receipts WHERE command_id = ?",
            "command-rollback",
          ),
          null,
        );
        assert.equal(
          getOne(
            database,
            "SELECT event_id FROM tournament_events WHERE event_id = ?",
            "event-before-failure",
          ),
          null,
        );
        database.exec("DROP TRIGGER fail_selected_event");
      },
    );

    const benchmarkStarted = performance.now();
    for (let index = 0; index < BENCHMARK_WRITES; index += 1) {
      const current = getOne(
        database,
        "SELECT revision, state_json FROM tournament_sessions WHERE id = ?",
        session.id,
      );
      const updatedAt = NOW + 100 + index;
      const nextState = {
        ...JSON.parse(current.state_json),
        name: `Benchmark ${index}`,
        updatedAt,
      };
      const result = executeCommand(database, {
        sessionId: session.id,
        commandId: `benchmark-${index}`,
        payloadHash: `sha256:benchmark-${index}`,
        expectedRevision: current.revision,
        session: nextState,
        updatedAt,
        processedAt: updatedAt,
        events: [
          {
            id: `benchmark-event-${index}`,
            type: "benchmark-write",
            occurredAt: updatedAt,
          },
        ],
      });
      assert.equal(result.status, "applied");
    }
    const benchmarkMs = Number(
      (performance.now() - benchmarkStarted).toFixed(2),
    );
    const expectedRevision = 1 + BENCHMARK_WRITES;

    check(
      "repeated short transactions preserve revision and event counts",
      () => {
        assert.equal(
          getOne(
            database,
            "SELECT revision FROM tournament_sessions WHERE id = ?",
            session.id,
          ).revision,
          expectedRevision,
        );
        assert.equal(
          Number(
            getOne(database, "SELECT COUNT(*) AS count FROM tournament_events")
              .count,
          ),
          2 + BENCHMARK_WRITES,
        );
      },
    );

    check("SQLite integrity check reports ok", () => {
      const integrity = getOne(database, "PRAGMA integrity_check");
      assert.ok(Object.values(integrity).includes("ok"));
    });

    database.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`);
    database.close();
    database = null;

    let reopened;
    let backup;
    try {
      reopened = driver.open(databasePath);
      backup = driver.open(backupPath);
      check("original database survives close and reopen", () => {
        assert.equal(
          getOne(
            reopened,
            "SELECT revision FROM tournament_sessions WHERE id = ?",
            session.id,
          ).revision,
          expectedRevision,
        );
        assert.equal(
          Number(
            getOne(reopened, "SELECT COUNT(*) AS count FROM command_receipts")
              .count,
          ),
          BENCHMARK_WRITES + 2,
        );
      });

      check(
        "VACUUM INTO backup reopens with matching aggregate and ledger",
        () => {
          assert.equal(
            getOne(
              backup,
              "SELECT revision FROM tournament_sessions WHERE id = ?",
              session.id,
            ).revision,
            expectedRevision,
          );
          assert.deepEqual(
            getOne(
              backup,
              "SELECT state_json FROM tournament_sessions WHERE id = ?",
              session.id,
            ),
            getOne(
              reopened,
              "SELECT state_json FROM tournament_sessions WHERE id = ?",
              session.id,
            ),
          );
          assert.equal(
            Number(
              getOne(backup, "SELECT COUNT(*) AS count FROM tournament_events")
                .count,
            ),
            2 + BENCHMARK_WRITES,
          );
          assert.equal(
            Number(
              getOne(backup, "SELECT COUNT(*) AS count FROM command_receipts")
                .count,
            ),
            BENCHMARK_WRITES + 2,
          );
          assert.ok(
            Object.values(getOne(backup, "PRAGMA integrity_check")).includes(
              "ok",
            ),
          );
        },
      );

      check("database can be reopened and remains writable", () => {
        const current = getOne(
          reopened,
          "SELECT revision, state_json FROM tournament_sessions WHERE id = ?",
          session.id,
        );
        const writable = executeCommand(reopened, {
          sessionId: session.id,
          commandId: "command-after-reopen",
          payloadHash: "sha256:after-reopen",
          expectedRevision: current.revision,
          session: {
            ...JSON.parse(current.state_json),
            name: "After reopen",
            updatedAt: NOW + 999,
          },
          updatedAt: NOW + 999,
          processedAt: NOW + 999,
          events: [
            {
              id: "event-after-reopen",
              type: "after-reopen",
              occurredAt: NOW + 999,
            },
          ],
        });
        assert.equal(writable.status, "applied");
      });
    } finally {
      reopened?.close();
      backup?.close();
    }

    return {
      driver: driver.name,
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      sqliteVersion,
      checks,
      benchmark: {
        writes: BENCHMARK_WRITES,
        elapsedMs: benchmarkMs,
        writesPerSecond: Number(
          (BENCHMARK_WRITES / (benchmarkMs / 1000)).toFixed(1),
        ),
      },
    };
  } finally {
    if (database) database.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
}

const results = drivers.map(runDriver);
console.log(
  JSON.stringify(
    {
      purpose:
        "comparative SQLite driver spike; no production driver is selected",
      runtime: {
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
        napi: process.versions.napi ?? null,
      },
      results,
    },
    null,
    2,
  ),
);
