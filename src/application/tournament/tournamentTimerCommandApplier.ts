import type {
  ApplyTournamentCommandInput,
  TournamentCommandApplier,
  TournamentCommandOutcome,
} from "@/application/tournament/tournamentCommandService";
import type { TournamentIdGenerator } from "@/server/ports/tournamentIdGenerator";
import type {
  TournamentEvent,
  TournamentSession,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export interface TournamentTimerCommandApplierDependencies {
  idGenerator: TournamentIdGenerator;
}

function createActor(
  input: ApplyTournamentCommandInput,
): TournamentEventActor {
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

function createSystemActor(): TournamentEventActor {
  return {
    source: "system",
    actorName: "Система",
    deviceLabel: "Автоматическая операция",
  };
}

function createTimerEvent(
  idGenerator: TournamentIdGenerator,
  event: Omit<TournamentEvent, "id" | "occurredAt" | "actor">,
  occurredAt: number,
  actor: TournamentEventActor,
): TournamentEvent {
  return {
    ...event,
    id: idGenerator.create("event"),
    occurredAt,
    actor,
  } as TournamentEvent;
}

function recoverTimer(
  session: TournamentSession,
  now: number,
  idGenerator: TournamentIdGenerator,
): TournamentSession {
  if (
    session.status !== "running" ||
    session.timer.isPaused ||
    session.settings.blindStructure.rows.length === 0
  ) {
    return session;
  }

  const elapsed = Math.max(
    0,
    Math.floor((now - session.timer.updatedAt) / 1000),
  );
  let currentRowIndex = session.timer.currentRowIndex;
  let secondsRemaining = session.timer.secondsRemaining - elapsed;
  const rows = session.settings.blindStructure.rows;
  const events = [...session.events];

  while (secondsRemaining <= 0 && currentRowIndex < rows.length - 1) {
    currentRowIndex += 1;
    secondsRemaining += rows[currentRowIndex].duration * 60;
  }

  if (secondsRemaining <= 0) {
    secondsRemaining = 0;
  }

  if (currentRowIndex !== session.timer.currentRowIndex) {
    events.push(
      createTimerEvent(
        idGenerator,
        {
          type: "timer-level-changed",
          previousRowIndex: session.timer.currentRowIndex,
          rowIndex: currentRowIndex,
          previousSecondsRemaining: session.timer.secondsRemaining,
          secondsRemaining,
          source: "automatic",
        },
        now,
        createSystemActor(),
      ),
    );
  }

  if (secondsRemaining === 0) {
    events.push(
      createTimerEvent(
        idGenerator,
        {
          type: "timer-finished",
          rowIndex: currentRowIndex,
        },
        now,
        createSystemActor(),
      ),
    );
  }

  return {
    ...session,
    timer: {
      currentRowIndex,
      secondsRemaining,
      isPaused: secondsRemaining === 0,
      updatedAt: now,
    },
    ...(events.length > session.events.length ? { events } : {}),
    updatedAt: now,
  };
}

function reject(message: string): TournamentCommandOutcome {
  return {
    status: "rejected",
    code: "TOURNAMENT_RULE",
    message,
  };
}

function applied(session: TournamentSession): TournamentCommandOutcome {
  return { status: "applied", session };
}

/**
 * First server-side domain adapter for tournament timer commands.
 *
 * It deliberately does not implement participant/financial commands yet.
 * Those operations remain unavailable until their own shared application
 * handlers and contract tests have been extracted from the browser store.
 */
export class TournamentTimerCommandApplier
  implements TournamentCommandApplier
{
  constructor(
    private readonly dependencies: TournamentTimerCommandApplierDependencies,
  ) {}

  apply(input: ApplyTournamentCommandInput): TournamentCommandOutcome {
    const { session, command, occurredAt } = input;
    const eventActor = createActor(input);
    const { idGenerator } = this.dependencies;

    if (session.status !== "running") {
      return reject("Турнир уже не запущен.");
    }

    switch (command.type) {
      case "timer.pause": {
        if (session.timer.isPaused) {
          return applied(session);
        }

        const recovered = recoverTimer(session, occurredAt, idGenerator);
        const pauseEvent = recovered.timer.isPaused
          ? null
          : createTimerEvent(
              idGenerator,
              {
                type: "timer-paused",
                rowIndex: recovered.timer.currentRowIndex,
                secondsRemaining: recovered.timer.secondsRemaining,
                source: input.actor.source === "remote" ? "remote" : "manual",
              },
              occurredAt,
              eventActor,
            );

        return applied({
          ...recovered,
          timer: {
            ...recovered.timer,
            isPaused: true,
            updatedAt: occurredAt,
          },
          ...(pauseEvent
            ? { events: [...recovered.events, pauseEvent] }
            : {}),
          updatedAt: occurredAt,
        });
      }

      case "timer.resume": {
        if (!session.timer.isPaused) {
          return applied(session);
        }

        if (session.timer.secondsRemaining <= 0) {
          return reject("Таймер завершил последнюю ступень.");
        }

        const resumeEvent = createTimerEvent(
          idGenerator,
          {
            type: "timer-resumed",
            rowIndex: session.timer.currentRowIndex,
            secondsRemaining: session.timer.secondsRemaining,
            source: input.actor.source === "remote" ? "remote" : "manual",
          },
          occurredAt,
          eventActor,
        );

        return applied({
          ...session,
          timer: {
            ...session.timer,
            isPaused: false,
            updatedAt: occurredAt,
          },
          events: [...session.events, resumeEvent],
          updatedAt: occurredAt,
        });
      }

      case "timer.set-level": {
        const row = session.settings.blindStructure.rows[command.rowIndex];
        if (!row) {
          return reject("Такого уровня нет в структуре блайндов.");
        }

        const levelEvent = createTimerEvent(
          idGenerator,
          {
            type: "timer-level-changed",
            previousRowIndex: session.timer.currentRowIndex,
            rowIndex: command.rowIndex,
            previousSecondsRemaining: session.timer.secondsRemaining,
            secondsRemaining: row.duration * 60,
            source: input.actor.source === "remote" ? "remote" : "manual",
          },
          occurredAt,
          eventActor,
        );

        return applied({
          ...session,
          timer: {
            ...session.timer,
            currentRowIndex: command.rowIndex,
            secondsRemaining: row.duration * 60,
            updatedAt: occurredAt,
          },
          events: [...session.events, levelEvent],
          updatedAt: occurredAt,
        });
      }

      default:
        return reject(
          "Эта операция ещё не подключена к локальному серверу.",
        );
    }
  }
}
