import { canUndoTournamentEvent } from "@/lib/tournamentEventPresentation";
import type {
  NewTournamentEvent,
  TournamentEvent,
  TournamentParticipant,
  TournamentParticipantStackSnapshot,
  TournamentSession,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export interface ApplyTournamentUndoCommandInput {
  session: TournamentSession;
  eventId: string;
  occurredAt: number;
  actor: TournamentEventActor;
  createEventId: () => string;
}

export type ApplyTournamentUndoCommandResult =
  | { status: "applied"; session: TournamentSession }
  | { status: "rejected"; session: TournamentSession; message: string };

function createCompensationEvent(
  event: NewTournamentEvent,
  input: ApplyTournamentUndoCommandInput,
): TournamentEvent {
  return {
    ...event,
    id: input.createEventId(),
    occurredAt: input.occurredAt,
    actor: input.actor,
  } as TournamentEvent;
}

function applyStackChanges(
  participants: TournamentParticipant[],
  changes: TournamentParticipantStackSnapshot[] | undefined,
  fallbackParticipantId?: string,
  fallbackStack?: number,
): TournamentParticipant[] {
  if (!changes) {
    if (!fallbackParticipantId || fallbackStack === undefined) {
      return participants;
    }

    return participants.map((participant) =>
      participant.id === fallbackParticipantId
        ? { ...participant, currentStack: fallbackStack }
        : participant,
    );
  }

  const stacksByParticipant = new Map(
    changes.map((change) => [change.participantId, change.stack]),
  );
  return participants.map((participant) => {
    const stack = stacksByParticipant.get(participant.id);
    return stack === undefined
      ? participant
      : { ...participant, currentStack: stack };
  });
}

function reverseStackChanges(
  changes: TournamentParticipantStackSnapshot[] | undefined,
): TournamentParticipantStackSnapshot[] | undefined {
  return changes?.map((change) => ({
    ...change,
    previousStack: change.stack,
    stack: change.previousStack,
  }));
}

function rejected(
  session: TournamentSession,
  message = "Операцию нельзя отменить в текущем состоянии турнира.",
): ApplyTournamentUndoCommandResult {
  return { status: "rejected", session, message };
}

export function applyTournamentUndoCommand(
  input: ApplyTournamentUndoCommandInput,
): ApplyTournamentUndoCommandResult {
  const { session, eventId, occurredAt } = input;
  const targetEvent = session.events.find((event) => event.id === eventId);

  if (
    !targetEvent ||
    !canUndoTournamentEvent(session, targetEvent, occurredAt)
  ) {
    return rejected(session);
  }

  const append = (event: NewTournamentEvent): TournamentEvent[] => [
    ...session.events,
    createCompensationEvent(event, input),
  ];

  if (targetEvent.type === "tournament-completed") {
    const snapshot = targetEvent.completionSnapshot;
    if (
      !snapshot ||
      (targetEvent.method !== "manual" &&
        targetEvent.method !== "icm" &&
        targetEvent.method !== "last-player")
    ) {
      return rejected(session);
    }

    const compensationEvents: TournamentEvent[] = [
      createCompensationEvent(
        {
          type: "tournament-completion-undone",
          method: targetEvent.method,
          undoesEventId: targetEvent.id,
        },
        input,
      ),
    ];

    if (targetEvent.method === "last-player") {
      const eliminationEvent = session.events.at(-2);
      if (
        eliminationEvent?.type !== "participant-eliminated" ||
        eliminationEvent.finishPlace === null
      ) {
        return rejected(session);
      }

      const snapshotParticipant = snapshot.participants.find(
        (participant) => participant.id === eliminationEvent.participantId,
      );
      if (!snapshotParticipant) return rejected(session);

      compensationEvents.push(
        createCompensationEvent(
          {
            type: "participant-elimination-undone",
            participantId: eliminationEvent.participantId,
            participantName:
              eliminationEvent.participantName ?? snapshotParticipant.name,
            levelNumber: eliminationEvent.levelNumber,
            finishPlace: eliminationEvent.finishPlace,
            ...(reverseStackChanges(eliminationEvent.stackChanges)
              ? {
                  stackChanges: reverseStackChanges(
                    eliminationEvent.stackChanges,
                  ),
                }
              : {}),
            undoesEventId: eliminationEvent.id,
          },
          input,
        ),
      );
    }

    const restoredSession: TournamentSession = {
      ...session,
      status: "running",
      participants: snapshot.participants.map((participant) => ({
        ...participant,
        entries: participant.entries.map((entry) => ({ ...entry })),
      })),
      timer: { ...snapshot.timer, updatedAt: occurredAt },
      events: [...session.events, ...compensationEvents],
      completedAt: null,
      updatedAt: occurredAt,
    };

    if (snapshot.icmSettlement) {
      restoredSession.icmSettlement = {
        ...snapshot.icmSettlement,
        payouts: snapshot.icmSettlement.payouts.map((payout) => ({
          ...payout,
        })),
        ...(snapshot.icmSettlement.stacks
          ? {
              stacks: snapshot.icmSettlement.stacks.map((stack) => ({
                ...stack,
              })),
            }
          : {}),
      };
    } else {
      delete restoredSession.icmSettlement;
    }

    return { status: "applied", session: restoredSession };
  }

  if (targetEvent.type === "tournament-started") {
    const firstRow = session.settings.blindStructure.rows[0];
    if (!firstRow) return rejected(session);

    return {
      status: "applied",
      session: {
        ...session,
        status: "draft",
        timer: {
          currentRowIndex: 0,
          secondsRemaining: firstRow.duration * 60,
          isPaused: true,
          updatedAt: occurredAt,
        },
        events: append({
          type: "tournament-start-undone",
          undoesEventId: targetEvent.id,
        }),
        startedAt: null,
        completedAt: null,
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "tournament-renamed") {
    return {
      status: "applied",
      session: {
        ...session,
        name: targetEvent.previousName,
        events: append({
          type: "tournament-rename-undone",
          previousName: targetEvent.name,
          name: targetEvent.previousName,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "participant-renamed") {
    const participant = session.participants.find(
      (item) => item.id === targetEvent.participantId,
    );
    if (!participant) return rejected(session);

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.map((item) =>
          item.id === participant.id
            ? { ...item, name: targetEvent.previousName }
            : item,
        ),
        events: append({
          type: "participant-rename-undone",
          participantId: participant.id,
          previousName: targetEvent.name,
          name: targetEvent.previousName,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "participant-registered") {
    const participant = session.participants.find(
      (item) => item.id === targetEvent.participantId,
    );
    const entry = participant?.entries.find(
      (item) => item.id === targetEvent.entryId,
    );
    if (!participant || !entry || !targetEvent.entryId) {
      return rejected(session);
    }

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.filter(
          (item) => item.id !== participant.id,
        ),
        events: append({
          type: "participant-registration-undone",
          participantId: participant.id,
          participantName: participant.name,
          entryId: entry.id,
          amount: entry.amount,
          chips: entry.chips,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (
    targetEvent.type === "rebuy-purchased" ||
    targetEvent.type === "addon-purchased"
  ) {
    const participant = session.participants.find(
      (item) => item.id === targetEvent.participantId,
    );
    const entry = participant?.entries.find(
      (item) => item.id === targetEvent.entryId,
    );
    const amount = targetEvent.amount ?? entry?.amount;
    const chips = targetEvent.chips ?? entry?.chips;
    if (
      !participant ||
      !entry ||
      amount === undefined ||
      chips === undefined ||
      typeof participant.currentStack !== "number"
    ) {
      return rejected(session);
    }

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.map((item) =>
          item.id === participant.id
            ? {
                ...item,
                entries: item.entries.filter(
                  (candidate) => candidate.id !== entry.id,
                ),
                currentStack: (item.currentStack ?? 0) - chips,
              }
            : item,
        ),
        events: append({
          type: "entry-purchase-undone",
          participantId: participant.id,
          participantName: participant.name,
          entryId: entry.id,
          kind: targetEvent.type === "rebuy-purchased" ? "rebuy" : "addon",
          levelNumber: entry.levelNumber,
          amount,
          chips,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "participant-stack-updated") {
    const restoredStack = targetEvent.previousStack;
    if (restoredStack === null) return rejected(session);

    const participant = session.participants.find(
      (item) => item.id === targetEvent.participantId,
    );
    if (!participant) return rejected(session);

    const stackChanges = targetEvent.stackChanges ?? [
      {
        participantId: participant.id,
        participantName: participant.name,
        previousStack: restoredStack,
        stack: targetEvent.stack,
      },
    ];
    const reversedChanges = reverseStackChanges(stackChanges);
    if (!reversedChanges) return rejected(session);

    return {
      status: "applied",
      session: {
        ...session,
        participants: applyStackChanges(
          session.participants,
          reversedChanges,
          participant.id,
          restoredStack,
        ),
        events: append({
          type: "participant-stack-updated",
          participantId: participant.id,
          participantName: participant.name,
          previousStack: targetEvent.stack,
          stack: restoredStack,
          stackChanges: reversedChanges,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "participant-reinstated") {
    const participant = session.participants.find(
      (item) => item.id === targetEvent.participantId,
    );
    if (
      !participant ||
      targetEvent.previousEliminatedAtLevel === undefined ||
      targetEvent.previousFinishPlace === undefined ||
      !targetEvent.shiftedPlacements
    ) {
      return rejected(session);
    }

    const previousPlaces = new Map(
      targetEvent.shiftedPlacements.map((snapshot) => [
        snapshot.participantId,
        snapshot.finishPlace,
      ]),
    );

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.map((item) => {
          if (item.id === participant.id) {
            return {
              ...item,
              status: "eliminated",
              eliminatedAtLevel: targetEvent.previousEliminatedAtLevel ?? null,
              finishPlace: targetEvent.previousFinishPlace ?? null,
            };
          }

          const previousFinishPlace = previousPlaces.get(item.id);
          return previousFinishPlace === undefined
            ? item
            : { ...item, finishPlace: previousFinishPlace };
        }),
        events: append({
          type: "participant-reinstatement-undone",
          participantId: participant.id,
          participantName: participant.name,
          previousEliminatedAtLevel: targetEvent.previousEliminatedAtLevel,
          previousFinishPlace: targetEvent.previousFinishPlace,
          shiftedPlacements: targetEvent.shiftedPlacements,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "participant-eliminated") {
    const participant = session.participants.find(
      (item) => item.id === targetEvent.participantId,
    );
    if (!participant || targetEvent.finishPlace === null) {
      return rejected(session);
    }

    const reversedChanges = reverseStackChanges(targetEvent.stackChanges);

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.map((item) => {
          const stackChange = reversedChanges?.find(
            (change) => change.participantId === item.id,
          );
          const updated =
            stackChange === undefined
              ? item
              : { ...item, currentStack: stackChange.stack };
          return item.id === participant.id
            ? {
                ...updated,
                status: "active",
                eliminatedAtLevel: null,
                finishPlace: null,
              }
            : updated;
        }),
        events: append({
          type: "participant-elimination-undone",
          participantId: participant.id,
          participantName: participant.name,
          levelNumber: targetEvent.levelNumber,
          finishPlace: targetEvent.finishPlace,
          ...(reversedChanges ? { stackChanges: reversedChanges } : {}),
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "timer-paused") {
    return {
      status: "applied",
      session: {
        ...session,
        timer: {
          ...session.timer,
          isPaused: false,
          updatedAt: occurredAt,
        },
        events: append({
          type: "timer-resumed",
          rowIndex: targetEvent.rowIndex,
          secondsRemaining: targetEvent.secondsRemaining,
          source: "manual",
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "timer-resumed") {
    const elapsedSeconds = Math.floor(
      (occurredAt - targetEvent.occurredAt) / 1000,
    );
    const secondsRemaining = targetEvent.secondsRemaining - elapsedSeconds;
    if (secondsRemaining <= 0) return rejected(session);

    return {
      status: "applied",
      session: {
        ...session,
        timer: {
          ...session.timer,
          secondsRemaining,
          isPaused: true,
          updatedAt: occurredAt,
        },
        events: append({
          type: "timer-paused",
          rowIndex: targetEvent.rowIndex,
          secondsRemaining,
          source: "manual",
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "timer-level-changed") {
    return {
      status: "applied",
      session: {
        ...session,
        timer: {
          ...session.timer,
          currentRowIndex: targetEvent.previousRowIndex,
          secondsRemaining: targetEvent.previousSecondsRemaining,
          isPaused: true,
          updatedAt: occurredAt,
        },
        events: append({
          type: "timer-level-changed",
          previousRowIndex: targetEvent.rowIndex,
          rowIndex: targetEvent.previousRowIndex,
          previousSecondsRemaining: targetEvent.secondsRemaining,
          secondsRemaining: targetEvent.previousSecondsRemaining,
          source: "manual",
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  if (targetEvent.type === "timer-adjusted") {
    return {
      status: "applied",
      session: {
        ...session,
        timer: {
          ...session.timer,
          secondsRemaining: targetEvent.previousSecondsRemaining,
          isPaused: true,
          updatedAt: occurredAt,
        },
        events: append({
          type: "timer-adjusted",
          rowIndex: targetEvent.rowIndex,
          previousSecondsRemaining: targetEvent.secondsRemaining,
          secondsRemaining: targetEvent.previousSecondsRemaining,
          undoesEventId: targetEvent.id,
        }),
        updatedAt: occurredAt,
      },
    };
  }

  return rejected(session);
}
