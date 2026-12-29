# SQLite driver spike

This directory compares the built-in Node.js SQLite module with better-sqlite3 using the same file-backed schema and transaction scenarios.

**This directory contains the isolated comparison harness.** It installs a temporary copy of `better-sqlite3` under `.sqlite-spike-deps/` to compare it with `node:sqlite`. The application separately uses the selected `better-sqlite3@13.2.0` dependency in its server-side SQLite repository. The web profile and browser storage are not changed.

## Requirements

- Node.js 26.15.1.
- npm access to install the pinned better-sqlite3 13.2.0 package into the local spike dependency folder.

## Run locally

From the repository root, install the comparison dependency:

    npm install --prefix .sqlite-spike-deps --no-save --no-package-lock --no-audit --no-fund better-sqlite3@13.2.0

Then run:

    BETTER_SQLITE3_ROOT=.sqlite-spike-deps node spikes/sqlite-driver/run.mjs

PowerShell:

    $env:BETTER_SQLITE3_ROOT = ".sqlite-spike-deps"
    node spikes/sqlite-driver/run.mjs

The dependency folder is ignored by git. The script creates temporary file-backed databases outside the repository and removes them after each driver run.

## Scenarios

Both drivers run the same checks:

- WAL mode, foreign keys, busy timeout, strict tables and schema migration;
- JSON aggregate persistence;
- atomic aggregate + event + command receipt writes;
- duplicate command handling and idempotency-key reuse detection;
- stale revision conflict;
- rollback after a deliberately failed event insert;
- foreign key enforcement and integrity check;
- file close/reopen and backup via `VACUUM INTO` in the comparative harness;
- a small fixed number of representative writes for diagnostic timing.

The timing output is comparative only. There is deliberately no pass/fail performance threshold. The production repository uses the `better-sqlite3` online backup API and has a separate backup/reopen integration test.

## CI

The sqlite-spike.yml workflow runs the required PR matrix on Node.js 26 across Linux x64, Windows x64 and macOS Intel. The separate macOS ARM64 job (macos-26) runs on pushes to feature/sqlite-* branches and through workflow_dispatch, so it does not block the required PR matrix. ARM64 compatibility remains required before the desktop installer is released. The comparative harness installs its temporary driver copy under `.sqlite-spike-deps`. The same workflow also installs the root project dependencies and runs `SqliteTournamentSessionRepository` integration tests on each target, including the dedicated Apple Silicon run.

The accepted driver decision is `better-sqlite3@13.2.0`; see `docs/adr/0002-sqlite-driver-evaluation.md`. The comparison harness remains useful for reproducible cross-platform checks, while native desktop packaging and clean-machine sidecar tests are still separate release requirements.
