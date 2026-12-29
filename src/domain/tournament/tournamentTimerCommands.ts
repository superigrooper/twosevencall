import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import type {
  NewTournamentEvent,
  TournamentEvent,
  TournamentSession,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export type TournamentTimerRemoteCommand = Extract<
  TournamentTvRemoteCommand,
  { type: "timer.pause" | "timer.resume" | "timer.set-level" }
>;

export interface ApplyTournamentTimerCommandInput {
  session: TournamentSession;
  command: TournamentTimerRemoteCommand;
  occurredAt: number;
  actor: TournamentEventActor;
  createEventId: () => string;
}

export interface ApplyTournamentTimerSyncCommandInput {
  session: TournamentSession;
  occurredAt: number;
  createEventId: () => string;
}

export type ApplyTournamentTimerCommandResult =
  | {
      status: "applied";
      session: TournamentSession;
      message: null;
    }
  | {
      status: "rejected";
      session: TournamentSession;
      message: string;
    };

export function isTournamentTimerRemoteCommand(
  command: TournamentTvRemoteCommand,
): command is TournamentTimerRemoteCommand {
  return (
    command.type === "timer.pause" ||
    command.type === "timer.resume" ||
    command.type === "timer.set-level"
  );
}

function createTimerEvent(
  createEventId: () => string,
  event: NewTournamentEvent,
  occurredAt: number,
  actor: TournamentEventActor,
): TournamentEvent {
  return {
    ...event,
    id: createEventId(),
    occurredAt,
    actor,
  } as TournamentEvent;
}

function createSystemActor(): TournamentEventActor {
  return {
    source: "system",
    actorName: "Система",
    deviceLabel: "Автоматическая операция",
  };
}

function recoverTimer(
  session: TournamentSession,
  now: number,
  createEventId: () => string,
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
        createEventId,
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
        createEventId,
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

/**
 * Catches up an elapsed running timer after a tab was suspended or the app was
 * restarted. The host calls this only after its displayed countdown reaches
 * zero; the server remains the authority for the recovered row and remainder.
 */
export function applyTournamentTimerSyncCommand(
  input: ApplyTournamentTimerSyncCommandInput,
): ApplyTournamentTimerCommandResult {
  const { session, occurredAt, createEventId } = input;

  if (session.status !== "running" || session.timer.isPaused) {
    return reject(session, "Таймер не работает.");
  }

  const elapsed = Math.max(
    0,
    Math.floor((occurredAt - session.timer.updatedAt) / 1000),
  );
  if (session.timer.secondsRemaining - elapsed > 0) {
    return reject(session, "Текущий уровень ещё не завершён.");
  }

  return applied(recoverTimer(session, occurredAt, createEventId));
}

function reject(
  session: TournamentSession,
  message: string,
): ApplyTournamentTimerCommandResult {
  return { status: "rejected", session, message };
}

function applied(
  session: TournamentSession,
): ApplyTournamentTimerCommandResult {
  return { status: "applied", session, message: null };
}

/**
 * Shared pure tournament timer transitions.
 *
 * The browser store and local server both call this function. Event ID creation
 * and actor identity are supplied by the owning runtime; all timer rules and
 * event construction stay in one place.
 */
export function applyTournamentTimerCommand(
  input: ApplyTournamentTimerCommandInput,
): ApplyTournamentTimerCommandResult {
  const { session, command, occurredAt, actor, createEventId } = input;

  if (session.status !== "running") {
    return reject(session, "Турнир уже не запущен.");
  }

  switch (command.type) {
    case "timer.pause": {
      if (session.timer.isPaused) {
        return applied(session);
      }

      const recovered = recoverTimer(session, occurredAt, createEventId);
      const pauseEvent = recovered.timer.isPaused
        ? null
        : createTimerEvent(
            createEventId,
            {
              type: "timer-paused",
              rowIndex: recovered.timer.currentRowIndex,
              secondsRemaining: recovered.timer.secondsRemaining,
              source: actor.source === "remote" ? "remote" : "manual",
            },
            occurredAt,
            actor,
          );

      return applied({
        ...recovered,
        timer: {
          ...recovered.timer,
          isPaused: true,
          updatedAt: occurredAt,
        },
        ...(pauseEvent ? { events: [...recovered.events, pauseEvent] } : {}),
        updatedAt: occurredAt,
      });
    }

    case "timer.resume": {
      if (!session.timer.isPaused) {
        return applied(session);
      }

      if (session.timer.secondsRemaining <= 0) {
        return reject(session, "Таймер завершил последнюю ступень.");
      }

      const resumeEvent = createTimerEvent(
        createEventId,
        {
          type: "timer-resumed",
          rowIndex: session.timer.currentRowIndex,
          secondsRemaining: session.timer.secondsRemaining,
          source: actor.source === "remote" ? "remote" : "manual",
        },
        occurredAt,
        actor,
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
        return reject(session, "Такого уровня нет в структуре блайндов.");
      }

      const levelEvent = createTimerEvent(
        createEventId,
        {
          type: "timer-level-changed",
          previousRowIndex: session.timer.currentRowIndex,
          rowIndex: command.rowIndex,
          previousSecondsRemaining: session.timer.secondsRemaining,
          secondsRemaining: row.duration * 60,
          source: actor.source === "remote" ? "remote" : "manual",
        },
        occurredAt,
        actor,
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
  }
}
