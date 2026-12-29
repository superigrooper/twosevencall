import type {
  ApplyTournamentCommandInput,
  TournamentCommandApplier,
  TournamentCommandOutcome,
} from "@/application/tournament/tournamentCommandService";
import { applyTournamentDraftCommand } from "@/domain/tournament/tournamentDraftCommands";
import {
  applyTournamentParticipantCommand,
  isTournamentParticipantRemoteCommand,
} from "@/domain/tournament/tournamentParticipantCommands";
import { applyTournamentStartCommand } from "@/domain/tournament/tournamentStartCommand";
import { applyTournamentUndoCommand } from "@/domain/tournament/tournamentUndoCommand";
import {
  applyTournamentTimerCommand,
  applyTournamentTimerSyncCommand,
  isTournamentTimerRemoteCommand,
} from "@/domain/tournament/tournamentTimerCommands";
import {
  isTournamentDraftCommand,
  isTournamentStartCommand,
} from "@/lib/tournamentApplicationCommand";
import type { TournamentIdGenerator } from "@/server/ports/tournamentIdGenerator";
import { normalizeTournamentSettings } from "@/store/migrateTournamentStore";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export interface TournamentDomainCommandApplierDependencies {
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

function toOutcome(
  result:
    | ReturnType<typeof applyTournamentTimerCommand>
    | ReturnType<typeof applyTournamentParticipantCommand>,
): TournamentCommandOutcome {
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

/**
 * Application adapter for the shared tournament command domain.
 *
 * Timer and participant transitions are deliberately pure and shared with
 * Zustand. Persistence, optimistic revision, idempotency and publication stay
 * in TournamentCommandService.
 */
export class TournamentDomainCommandApplier
  implements TournamentCommandApplier
{
  constructor(
    private readonly dependencies: TournamentDomainCommandApplierDependencies,
  ) {}

  apply(input: ApplyTournamentCommandInput): TournamentCommandOutcome {
    const actor = createActor(input);
    const createId = (prefix: string) =>
      this.dependencies.idGenerator.create(prefix);

    if (input.command.type === "tournament.event.undo") {
      if (input.actor.role !== "host") {
        return {
          status: "rejected",
          code: "HOST_COMMAND_REQUIRED",
          message: "Эта операция доступна только организатору.",
        };
      }

      const result = applyTournamentUndoCommand({
        session: input.session,
        eventId: input.command.eventId,
        occurredAt: input.occurredAt,
        actor,
        createEventId: () => createId("event"),
      });
      if (result.status === "rejected") {
        return {
          status: "rejected",
          code: "TOURNAMENT_UNDO_RULE",
          message: result.message,
        };
      }

      return {
        status: "applied",
        session: result.session,
      };
    }

    if (isTournamentDraftCommand(input.command)) {
      if (input.actor.role !== "host") {
        return {
          status: "rejected",
          code: "HOST_COMMAND_REQUIRED",
          message: "Эта операция доступна только организатору.",
        };
      }

      const result = applyTournamentDraftCommand({
        session: input.session,
        command: input.command,
        occurredAt: input.occurredAt,
        actor,
        createId,
        normalizeSettings: normalizeTournamentSettings,
      });
      if (result.status === "rejected") {
        return {
          status: "rejected",
          code: "TOURNAMENT_DRAFT_VALIDATION",
          message: result.message,
        };
      }

      return {
        status: "applied",
        session: result.session,
      };
    }

    if (isTournamentStartCommand(input.command)) {
      if (input.actor.role !== "host") {
        return {
          status: "rejected",
          code: "HOST_COMMAND_REQUIRED",
          message: "Эта операция доступна только организатору.",
        };
      }

      const result = applyTournamentStartCommand({
        session: input.session,
        occurredAt: input.occurredAt,
        actor,
        createEventId: () => createId("event"),
      });
      if (result.status === "rejected") {
        return {
          status: "rejected",
          code: "TOURNAMENT_START_VALIDATION",
          message: result.errors.join(" "),
        };
      }

      return {
        status: "applied",
        session: result.session,
      };
    }

    if (input.command.type === "timer.sync") {
      if (input.actor.role !== "host") {
        return {
          status: "rejected",
          code: "HOST_COMMAND_REQUIRED",
          message: "Эта операция доступна только организатору.",
        };
      }

      return toOutcome(
        applyTournamentTimerSyncCommand({
          session: input.session,
          occurredAt: input.occurredAt,
          createEventId: () => createId("event"),
        }),
      );
    }

    if (isTournamentTimerRemoteCommand(input.command)) {
      return toOutcome(
        applyTournamentTimerCommand({
          session: input.session,
          command: input.command,
          occurredAt: input.occurredAt,
          actor,
          createEventId: () => createId("event"),
        }),
      );
    }

    if (isTournamentParticipantRemoteCommand(input.command)) {
      return toOutcome(
        applyTournamentParticipantCommand({
          session: input.session,
          command: input.command,
          occurredAt: input.occurredAt,
          actor,
          createId,
        }),
      );
    }

    return {
      status: "rejected",
      code: "TOURNAMENT_RULE",
      message:
        input.session.status === "running"
          ? "Эта операция ещё не подключена к локальному серверу."
          : "Турнир уже не запущен.",
    };
  }
}
