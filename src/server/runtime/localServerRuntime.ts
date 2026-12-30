import { mkdirSync } from "node:fs";
import { TournamentCommandService } from "@/application/tournament/tournamentCommandService";
import { TournamentDomainCommandApplier } from "@/application/tournament/tournamentDomainCommandApplier";
import {
  type LocalServerConfig,
  resolveLocalServerConfig,
} from "@/server/config/localServerConfig";
import { RandomUuidTournamentIdGenerator } from "@/server/infrastructure/crypto/randomUuidTournamentIdGenerator";
import { Sha256TournamentCommandPayloadHasher } from "@/server/infrastructure/crypto/sha256TournamentCommandPayloadHasher";
import { InMemoryTournamentRevisionPublisher } from "@/server/infrastructure/memory/inMemoryTournamentRevisionPublisher";
import {
  openSqliteTournamentSessionRepository,
  type SqliteTournamentSessionRepository,
} from "@/server/infrastructure/sqlite/sqliteTournamentSessionRepository";
import type { LocalDeviceAccessRepository } from "@/server/ports/localDeviceAccessRepository";
import type { TournamentTemplateRepository } from "@/server/ports/tournamentTemplateRepository";

const LOCAL_SERVER_RUNTIME_VERSION = 3;

export interface LocalServerRuntime {
  runtimeVersion: typeof LOCAL_SERVER_RUNTIME_VERSION;
  config: LocalServerConfig;
  repository: SqliteTournamentSessionRepository;
  templateRepository: TournamentTemplateRepository;
  deviceAccessRepository: LocalDeviceAccessRepository;
  commandService: TournamentCommandService;
  revisionPublisher: InMemoryTournamentRevisionPublisher;
}

type RuntimeGlobal = typeof globalThis & {
  __twosevencallLocalServerRuntime?: LocalServerRuntime;
};

const runtimeGlobal = globalThis as RuntimeGlobal;

/**
 * Opens the local SQLite repository and its application services on demand.
 *
 * The singleton survives Next.js development reloads and ensures route
 * handlers in the same Node.js process share one database connection and one
 * in-memory revision publisher.
 */
export function getLocalServerRuntime(): LocalServerRuntime | null {
  const config = resolveLocalServerConfig();
  if (!config) return null;

  const current = runtimeGlobal.__twosevencallLocalServerRuntime;
  if (
    current?.runtimeVersion === LOCAL_SERVER_RUNTIME_VERSION &&
    current.config.databasePath === config.databasePath
  ) {
    return current;
  }

  current?.repository.close();
  mkdirSync(config.dataDirectory, { recursive: true });

  const repository = openSqliteTournamentSessionRepository(config.databasePath);
  const revisionPublisher = new InMemoryTournamentRevisionPublisher();
  const commandService = new TournamentCommandService({
    repository,
    applier: new TournamentDomainCommandApplier({
      idGenerator: new RandomUuidTournamentIdGenerator(),
    }),
    clock: {
      now: () => Date.now(),
    },
    payloadHasher: new Sha256TournamentCommandPayloadHasher(),
    revisionPublisher,
  });

  const localRuntime: LocalServerRuntime = {
    runtimeVersion: LOCAL_SERVER_RUNTIME_VERSION,
    config,
    repository,
    templateRepository: repository,
    deviceAccessRepository: repository,
    commandService,
    revisionPublisher,
  };

  runtimeGlobal.__twosevencallLocalServerRuntime = localRuntime;
  return localRuntime;
}

/** Closes the connection; exported for deterministic runtime integration tests. */
export function closeLocalServerRuntime(): void {
  const current = runtimeGlobal.__twosevencallLocalServerRuntime;
  if (!current) return;

  delete runtimeGlobal.__twosevencallLocalServerRuntime;
  current.repository.close();
}
