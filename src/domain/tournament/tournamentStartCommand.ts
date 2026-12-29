import { validateTournamentForStart } from "@/lib/tournamentModel";
import type { TournamentSession } from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export interface ApplyTournamentStartCommandInput {
  session: TournamentSession;
  occurredAt: number;
  actor: TournamentEventActor;
  createEventId: () => string;
}

export type ApplyTournamentStartCommandResult =
  | { status: "applied"; session: TournamentSession; errors: [] }
  | { status: "rejected"; session: TournamentSession; errors: string[] };

/**
 * Shared pure draft -> running transition used by the browser store and the
 * authenticated local server. It validates the same tournament rules and
 * constructs the start event/timer state in one place.
 */
export function applyTournamentStartCommand(
  input: ApplyTournamentStartCommandInput,
): ApplyTournamentStartCommandResult {
  const { session, occurredAt, actor, createEventId } = input;

  if (session.status !== "draft") {
    return {
      status: "rejected",
      session,
      errors: ["Турнир не найден или уже был запущен."],
    };
  }

  const errors = validateTournamentForStart(
    session.name,
    session.settings,
    session.participants,
  );
  if (errors.length > 0) {
    return { status: "rejected", session, errors };
  }

  const firstRow = session.settings.blindStructure.rows[0];
  if (!firstRow || firstRow.isBreak || typeof firstRow.duration !== "number") {
    return {
      status: "rejected",
      session,
      errors: ["В структуре блайндов отсутствует первый игровой уровень."],
    };
  }

  return {
    status: "applied",
    errors: [],
    session: {
      ...session,
      status: "running",
      timer: {
        currentRowIndex: 0,
        secondsRemaining: firstRow.duration * 60,
        isPaused: false,
        updatedAt: occurredAt,
      },
      events: [
        ...session.events,
        {
          id: createEventId(),
          type: "tournament-started",
          occurredAt,
          actor,
        },
      ],
      startedAt: occurredAt,
      completedAt: null,
      updatedAt: occurredAt,
    },
  };
}
