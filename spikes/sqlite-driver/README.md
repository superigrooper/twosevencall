# SQLite driver spike

This directory compares the built-in Node.js SQLite module with better-sqlite3 using the same file-backed schema and transaction scenarios.

**This is an isolated experiment.** It does not add either driver to the TWOSEVENCALL production dependencies and does not change application storage.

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
- file close/reopen and backup via VACUUM INTO;
- a small fixed number of representative writes for diagnostic timing.

The timing output is comparative only. There is deliberately no pass/fail performance threshold.

## CI

The sqlite-spike.yml workflow runs the required PR matrix on Node.js 26 across Linux x64, Windows x64 and macOS Intel. The macOS ARM64 job (macos-26) runs separately on feature-branch pushes and through workflow_dispatch so the constrained ARM runner does not block the required PR matrix. ARM64 compatibility remains required before the desktop installer is released. The native package is installed only under .sqlite-spike-deps, outside the root dependency graph.

Results do not select a production driver automatically. The decision and remaining risks must be recorded in docs/adr/0002-sqlite-driver-evaluation.md.
