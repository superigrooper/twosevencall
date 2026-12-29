import { mkdirSync } from "node:fs";
import {
  resolveLocalServerConfig,
  type LocalServerConfig,
} from "@/server/config/localServerConfig";
import {
  openSqliteTournamentSessionRepository,
  type SqliteTournamentSessionRepository,
} from "@/server/infrastructure/sqlite/sqliteTournamentSessionRepository";

export interface LocalServerRuntime {
  config: LocalServerConfig;
  repository: SqliteTournamentSessionRepository;
}

type RuntimeGlobal = typeof globalThis & {
  __twosevencallLocalServerRuntime?: LocalServerRuntime;
};

const runtimeGlobal = globalThis as RuntimeGlobal;

/**
 * Opens the local SQLite repository on demand.
 *
 * The singleton survives Next.js development reloads and ensures route
 * handlers in the same Node.js process share one database connection.
 */
export function getLocalServerRuntime(): LocalServerRuntime | null {
  const config = resolveLocalServerConfig();
  if (!config) return null;

  const current = runtimeGlobal.__twosevencallLocalServerRuntime;
  if (current?.config.databasePath === config.databasePath) {
    return current;
  }

  current?.repository.close();
  mkdirSync(config.dataDirectory, { recursive: true });

  const runtime: LocalServerRuntime = {
    config,
    repository: openSqliteTournamentSessionRepository(config.databasePath),
  };

  runtimeGlobal.__twosevencallLocalServerRuntime = runtime;
  return runtime;
}

/** Closes the connection; exported for deterministic runtime integration tests. */
export function closeLocalServerRuntime(): void {
  const current = runtimeGlobal.__twosevencallLocalServerRuntime;
  if (!current) return;

  delete runtimeGlobal.__twosevencallLocalServerRuntime;
  current.repository.close();
}
