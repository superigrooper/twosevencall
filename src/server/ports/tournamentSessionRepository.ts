import type { TournamentSession } from "@/types/tournament";

export interface VersionedTournamentSession {
  session: TournamentSession;
  revision: number;
}

export interface TournamentCommandReceipt {
  sessionId: string;
  commandId: string;
  /** Null only for legacy remote-command receipts imported from the browser store. */
  payloadHash: string | null;
  status: "applied" | "rejected";
  revision: number;
  code: string | null;
  message: string | null;
  processedAt: number;
}

export type CommitTournamentCommandInput = {
  sessionId: string;
  commandId: string;
  /** SHA-256 of the canonical command envelope, calculated by the server. */
  payloadHash: string;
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
      status: "idempotency-key-reuse";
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
  getCommandReceipt(
    sessionId: string,
    commandId: string,
  ): Promise<TournamentCommandReceipt | null>;
  commitCommand(
    input: CommitTournamentCommandInput,
  ): Promise<CommitTournamentCommandResult>;
}
