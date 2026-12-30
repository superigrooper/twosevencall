import type { TournamentSession, TournamentTemplate } from "@/types/tournament";

export interface TournamentBackupImportInput {
  /** SHA-256 hash of the exact source JSON, used to make retries idempotent. */
  sourceHash: string;
  importedAt: number;
  sessions: readonly TournamentSession[];
  templates: readonly TournamentTemplate[];
}

export type TournamentBackupImportResult =
  | {
      status: "imported" | "duplicate";
      sessionsImported: number;
      templatesImported: number;
    }
  | {
      status: "conflict";
      sessionIds: string[];
      templateIds: string[];
      eventIds: string[];
    };

/**
 * Adds a validated backup to the repository in one atomic transaction.
 * Existing rows are never overwritten and repeating the same source hash is safe.
 */
export interface TournamentBackupImportRepository {
  importBackup(
    input: TournamentBackupImportInput,
  ): Promise<TournamentBackupImportResult>;
}
