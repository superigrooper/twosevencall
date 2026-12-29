import type { TournamentSession } from "@/types/tournament";

export interface VersionedTournamentSession {
  session: TournamentSession;
  revision: number;
}

export interface TournamentCommandReceipt {
  sessionId: string;
  commandId: string;
  status: "applied" | "rejected";
  revision: number;
  code: string | null;
  message: string | null;
  processedAt: number;
}

export type CommitTournamentCommandInput = {
  sessionId: string;
  commandId: string;
  expectedRevision: number;
  processedAt: number;
  outcome:
    | {
        status: "applied";
        session: TournamentSession;
        message?: string | null;
      }
    | {
        status: "rejected";
        code: string;
        message: string;
      };
};

export type CommitTournamentCommandResult =
  | {
      status: "applied";
      current: VersionedTournamentSession;
      receipt: TournamentCommandReceipt;
    }
  | {
      status: "rejected";
      current: VersionedTournamentSession;
      receipt: TournamentCommandReceipt;
    }
  | {
      status: "duplicate";
      current: VersionedTournamentSession | null;
      receipt: TournamentCommandReceipt;
    }
  | {
      status: "conflict";
      current: VersionedTournamentSession;
    }
  | {
      status: "not-found";
    };

/**
 * Persistence port for the tournament aggregate.
 *
 * Implementations must make command receipt lookup, revision validation,
 * aggregate persistence, and receipt persistence atomic.
 */
export interface TournamentSessionRepository {
  get(sessionId: string): Promise<VersionedTournamentSession | null>;
  list(): Promise<VersionedTournamentSession[]>;
  create(session: TournamentSession): Promise<VersionedTournamentSession>;
  commitCommand(
    input: CommitTournamentCommandInput,
  ): Promise<CommitTournamentCommandResult>;
}
