import type {
  ApplyTournamentCommandInput,
  TournamentCommandApplier,
  TournamentCommandOutcome,
} from "@/application/tournament/tournamentCommandService";
import {
  applyTournamentTimerCommand,
  isTournamentTimerRemoteCommand,
} from "@/domain/tournament/tournamentTimerCommands";
import type { TournamentIdGenerator } from "@/server/ports/tournamentIdGenerator";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export interface TournamentTimerCommandApplierDependencies {
  idGenerator: TournamentIdGenerator;
}

function createActor(input: ApplyTournamentCommandInput): TournamentEventActor {
  return {
    source: input.actor.source,
    actorName: input.actor.actorName.trim().slice(0, 80),
    ...(input.actor.deviceId
      ? { deviceId: input.actor.deviceId.trim().slice(0, 128) }
      : {}),
    ...(input.actor.deviceLabel
      ? { deviceLabel: input.actor.deviceLabel.trim().slice(0, 100) }
      : {}),
  };
}

function reject(message: string): TournamentCommandOutcome {
  return {
    status: "rejected",
    code: "TOURNAMENT_RULE",
    message,
  };
}

/**
 * Server adapter for shared tournament timer transitions.
 *
 * Participant and financial commands remain explicitly unavailable until
 * their domain handlers have also been extracted from the browser store.
 */
export class TournamentTimerCommandApplier implements TournamentCommandApplier {
  constructor(
    private readonly dependencies: TournamentTimerCommandApplierDependencies,
  ) {}

  apply(input: ApplyTournamentCommandInput): TournamentCommandOutcome {
    if (!isTournamentTimerRemoteCommand(input.command)) {
      return reject(
        input.session.status === "running"
          ? "Эта операция ещё не подключена к локальному серверу."
          : "Турнир уже не запущен.",
      );
    }

    const result = applyTournamentTimerCommand({
      session: input.session,
      command: input.command,
      occurredAt: input.occurredAt,
      actor: createActor(input),
      createEventId: () => this.dependencies.idGenerator.create("event"),
    });

    if (result.status === "rejected") {
      return {
        status: "rejected",
        code: "TOURNAMENT_RULE",
        message: result.message,
      };
    }

    return {
      status: "applied",
      session: result.session,
    };
  }
}
