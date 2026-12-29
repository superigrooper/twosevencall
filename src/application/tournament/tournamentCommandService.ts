import {
  isTournamentHostCommand,
  tournamentApplicationCommandSchema,
  type TournamentApplicationCommand,
} from "@/lib/tournamentApplicationCommand";
import { tournamentTvRemoteCommandIdSchema } from "@/lib/tournamentTvRemote";
import type { TournamentClock } from "@/server/ports/tournamentClock";
import type { TournamentCommandPayloadHasher } from "@/server/ports/tournamentCommandPayloadHasher";
import type { TournamentRevisionPublisher } from "@/server/ports/tournamentRevisionPublisher";
import type {
  TournamentCommandReceipt,
  TournamentSessionRepository,
  VersionedTournamentSession,
} from "@/server/ports/tournamentSessionRepository";
import type { TournamentSession } from "@/types/tournament";

export type AuthenticatedTournamentActor =
  | {
      id: string;
      role: "host";
      actorName: string;
      deviceId?: string;
      deviceLabel?: string;
    }
  | {
      id: string;
      role: "remote";
      actorName: string;
      deviceId?: string;
      deviceLabel?: string;
    };

export type TournamentCommandActor = AuthenticatedTournamentActor & {
  source: "app" | "remote";
};

export interface ExecuteTournamentCommandInput {
  sessionId: string;
  commandId: string;
  expectedRevision: number;
  command: TournamentApplicationCommand;
  /** Must be produced by the server's authentication/session layer. */
  actor: AuthenticatedTournamentActor;
}

export type TournamentCommandOutcome =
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

export interface ApplyTournamentCommandInput {
  session: TournamentSession;
  command: TournamentApplicationCommand;
  actor: TournamentCommandActor;
  occurredAt: number;
}

export interface TournamentCommandApplier {
  /**
   * Applies domain rules without I/O or persistence.
   *
   * The repository is the only commit boundary. Keeping this function
   * side-effect-free makes concurrent duplicate submissions safe.
   */
  apply(
    input: ApplyTournamentCommandInput,
  ): Promise<TournamentCommandOutcome> | TournamentCommandOutcome;
}

export type TournamentCommandExecutionResult =
  | {
      status: "applied";
      current: VersionedTournamentSession;
      receipt: TournamentCommandReceipt;
      notification: "published" | "deferred";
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
  | { status: "not-found" }
  | {
      status: "invalid";
      code: "INVALID_COMMAND" | "INVALID_CONTEXT";
      message: string;
    };

export interface TournamentCommandServiceDependencies {
  repository: TournamentSessionRepository;
  applier: TournamentCommandApplier;
  clock: TournamentClock;
  payloadHasher: TournamentCommandPayloadHasher;
  revisionPublisher: TournamentRevisionPublisher;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, canonicalize(record[key])]),
  );
}

function createCanonicalPayload(input: {
  sessionId: string;
  commandId: string;
  expectedRevision: number;
  command: TournamentApplicationCommand;
}): string {
  const serialized = JSON.stringify(canonicalize(input));
  if (serialized === undefined) {
    throw new Error("Tournament command could not be serialized.");
  }

  return serialized;
}

function resolveActor(
  actor: AuthenticatedTournamentActor | null | undefined,
): TournamentCommandActor | null {
  if (
    !actor ||
    typeof actor.id !== "string" ||
    actor.id.trim().length === 0 ||
    typeof actor.actorName !== "string" ||
    actor.actorName.trim().length === 0
  ) {
    return null;
  }

  if (actor.role === "host") {
    return { ...actor, source: "app" };
  }

  if (actor.role === "remote") {
    return { ...actor, source: "remote" };
  }

  return null;
}

function invalidContext(message: string): TournamentCommandExecutionResult {
  return { status: "invalid", code: "INVALID_CONTEXT", message };
}

function invalidCommand(message: string): TournamentCommandExecutionResult {
  return { status: "invalid", code: "INVALID_COMMAND", message };
}

function mapReceiptResult(
  current: VersionedTournamentSession | null,
  receipt: TournamentCommandReceipt,
  payloadHash: string,
): TournamentCommandExecutionResult {
  const isSamePayload =
    receipt.payloadHash === null || receipt.payloadHash === payloadHash;

  return isSamePayload
    ? { status: "duplicate", current, receipt }
    : { status: "idempotency-key-reuse", current, receipt };
}

export class TournamentCommandService {
  constructor(
    private readonly dependencies: TournamentCommandServiceDependencies,
  ) {}

  async execute(
    input: ExecuteTournamentCommandInput,
  ): Promise<TournamentCommandExecutionResult> {
    if (
      typeof input.sessionId !== "string" ||
      input.sessionId.trim().length === 0 ||
      input.sessionId.length > 128 ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 0
    ) {
      return invalidContext("The session ID or expected revision is invalid.");
    }

    const commandId = tournamentTvRemoteCommandIdSchema.safeParse(
      input.commandId,
    );
    if (!commandId.success) {
      return invalidContext("The command ID is invalid.");
    }

    const actor = resolveActor(input.actor);
    if (!actor) {
      return invalidContext("An authenticated tournament actor is required.");
    }

    const command = tournamentApplicationCommandSchema.safeParse(
      input.command,
    );
    if (!command.success) {
      return invalidCommand("The tournament command payload is invalid.");
    }
    if (actor.role === "remote" && isTournamentHostCommand(command.data)) {
      return invalidCommand(
        "This command is available to the tournament host only.",
      );
    }

    const canonicalPayload = createCanonicalPayload({
      sessionId: input.sessionId,
      commandId: commandId.data,
      expectedRevision: input.expectedRevision,
      command: command.data,
    });
    const payloadHash = this.dependencies.payloadHasher.hash(canonicalPayload);

    const previousReceipt =
      await this.dependencies.repository.getCommandReceipt(
        input.sessionId,
        commandId.data,
      );

    if (previousReceipt) {
      const current = await this.dependencies.repository.get(input.sessionId);
      return mapReceiptResult(current, previousReceipt, payloadHash);
    }

    const current = await this.dependencies.repository.get(input.sessionId);
    if (!current) {
      return { status: "not-found" };
    }

    if (current.revision !== input.expectedRevision) {
      return { status: "conflict", current };
    }

    const occurredAt = this.dependencies.clock.now();
    const outcome = await this.dependencies.applier.apply({
      session: current.session,
      command: command.data,
      actor,
      occurredAt,
    });

    if (
      outcome.status === "applied" &&
      outcome.session.id !== input.sessionId
    ) {
      throw new Error(
        "Applied tournament session ID does not match the target.",
      );
    }

    const committed = await this.dependencies.repository.commitCommand({
      sessionId: input.sessionId,
      commandId: commandId.data,
      payloadHash,
      expectedRevision: input.expectedRevision,
      processedAt: occurredAt,
      outcome,
    });

    if (
      committed.status === "duplicate" ||
      committed.status === "idempotency-key-reuse"
    ) {
      return mapReceiptResult(
        committed.current,
        committed.receipt,
        payloadHash,
      );
    }

    if (committed.status === "conflict") {
      return { status: "conflict", current: committed.current };
    }

    if (committed.status === "not-found") {
      return { status: "not-found" };
    }

    if (committed.status === "rejected") {
      return {
        status: "rejected",
        current: committed.current,
        receipt: committed.receipt,
      };
    }

    let notification: "published" | "deferred" = "published";
    try {
      await this.dependencies.revisionPublisher.publish({
        sessionId: input.sessionId,
        revision: committed.current.revision,
      });
    } catch {
      // The durable revision is authoritative. Clients recover via GET after
      // reconnect, so a failed realtime notification must not undo the commit.
      notification = "deferred";
    }

    return {
      status: "applied",
      current: committed.current,
      receipt: committed.receipt,
      notification,
    };
  }
}
