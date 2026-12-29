import { allocateChipsEvenly } from "@/lib/tournamentChipDistribution";
import {
  canParticipantPurchaseAddon,
  canParticipantRebuy,
  getTournamentActionAvailability,
} from "@/lib/tournamentModel";
import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import type {
  NewTournamentEvent,
  TournamentCompletionSnapshot,
  TournamentEntry,
  TournamentEvent,
  TournamentParticipant,
  TournamentParticipantStackSnapshot,
  TournamentSession,
  TournamentTimerState,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export type TournamentParticipantRemoteCommand = Extract<
  TournamentTvRemoteCommand,
  {
    type:
      | "participant.register-late"
      | "participant.rebuy"
      | "participant.addon"
      | "participant.set-stack"
      | "participant.eliminate"
      | "participant.reinstate";
  }
>;

export interface ApplyTournamentParticipantCommandInput {
  session: TournamentSession;
  command: TournamentParticipantRemoteCommand;
  occurredAt: number;
  actor: TournamentEventActor;
  createId: (prefix: string) => string;
}

export type ApplyTournamentParticipantCommandResult =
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

type StackMutationResult =
  | {
      ok: true;
      previousStack: number | null;
      stackChanges: TournamentParticipantStackSnapshot[] | null;
    }
  | { ok: false; message: string };

export function isTournamentParticipantRemoteCommand(
  command: TournamentTvRemoteCommand,
): command is TournamentParticipantRemoteCommand {
  return command.type.startsWith("participant.");
}

function createEvent(
  createId: (prefix: string) => string,
  event: NewTournamentEvent,
  occurredAt: number,
  actor: TournamentEventActor,
): TournamentEvent {
  return {
    ...event,
    id: createId("event"),
    occurredAt,
    actor,
  } as TournamentEvent;
}

function getLevelNumberAtRow(
  session: TournamentSession,
  rowIndex: number,
): number | null {
  for (
    let index = Math.min(
      rowIndex,
      session.settings.blindStructure.rows.length - 1,
    );
    index >= 0;
    index -= 1
  ) {
    const row = session.settings.blindStructure.rows[index];
    if (!row.isBreak && typeof row.levelNum === "number") {
      return row.levelNum;
    }
  }

  return null;
}

function createEntry(
  createId: (prefix: string) => string,
  kind: TournamentEntry["kind"],
  amount: number,
  chips: number,
  levelNumber: number | null,
  createdAt: number,
): TournamentEntry {
  return {
    id: createId("entry"),
    kind,
    amount,
    chips,
    levelNumber,
    createdAt,
  };
}

function createParticipant(
  createId: (prefix: string) => string,
  name: string,
  session: TournamentSession,
  registeredAt: number,
): TournamentParticipant {
  const entry = createEntry(
    createId,
    "buy-in",
    session.settings.buyIn.price,
    session.settings.buyIn.startingStack,
    null,
    registeredAt,
  );

  return {
    id: createId("player"),
    name: name.trim(),
    status: "active",
    entries: [entry],
    currentStack: session.settings.buyIn.startingStack,
    registeredAt,
    eliminatedAtLevel: null,
    finishPlace: null,
  };
}

function createCompletionSnapshot(
  session: TournamentSession,
  timer: TournamentTimerState,
): TournamentCompletionSnapshot {
  const icmSettlement = session.icmSettlement;

  return {
    timer: { ...timer },
    participants: session.participants.map((participant) => ({
      ...participant,
      entries: participant.entries.map((entry) => ({ ...entry })),
    })),
    icmSettlement: icmSettlement
      ? {
          ...icmSettlement,
          payouts: icmSettlement.payouts.map((payout) => ({ ...payout })),
          ...(icmSettlement.stacks
            ? { stacks: icmSettlement.stacks.map((stack) => ({ ...stack })) }
            : {}),
        }
      : null,
  };
}

function getStackDistributionRotation(
  session: TournamentSession,
  recipientCount: number,
): number {
  if (recipientCount <= 0) return 0;
  const priorDistributions = session.events.filter(
    (event) => "stackChanges" in event && Array.isArray(event.stackChanges),
  ).length;
  return priorDistributions % recipientCount;
}

function applyParticipantStackChanges(
  participants: TournamentParticipant[],
  stackChanges: TournamentParticipantStackSnapshot[] | null,
  fallbackParticipantId?: string,
  fallbackStack?: number,
): TournamentParticipant[] {
  if (!stackChanges) {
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
    stackChanges.map((change) => [change.participantId, change.stack]),
  );
  return participants.map((participant) => {
    const stack = stacksByParticipant.get(participant.id);
    return stack === undefined
      ? participant
      : { ...participant, currentStack: stack };
  });
}

function buildManualStackChanges(
  session: TournamentSession,
  participantId: string,
  nextStack: number,
): StackMutationResult {
  const participant = session.participants.find(
    (item) => item.id === participantId,
  );
  if (!participant || participant.status !== "active") {
    return { ok: false, message: "Активный игрок не найден." };
  }

  const previousStack = participant.currentStack ?? null;
  if (previousStack === null) {
    return { ok: true, previousStack, stackChanges: null };
  }
  if (!Number.isSafeInteger(previousStack) || previousStack < 0) {
    return {
      ok: false,
      message: "Сначала исправьте некорректное исходное значение стека.",
    };
  }

  const difference = nextStack - previousStack;
  if (difference === 0) {
    return { ok: true, previousStack, stackChanges: [] };
  }

  const recipients = session.participants.filter(
    (item) => item.status === "active" && item.id !== participantId,
  );
  if (recipients.length === 0) {
    return {
      ok: false,
      message: "Нет других активных игроков для перераспределения фишек.",
    };
  }
  if (
    recipients.some(
      (item) =>
        !Number.isSafeInteger(item.currentStack) ||
        (item.currentStack ?? -1) < 0,
    )
  ) {
    return {
      ok: false,
      message:
        "Укажите текущие стеки всех активных игроков до перераспределения фишек.",
    };
  }

  const allocation = allocateChipsEvenly(
    Math.abs(difference),
    recipients.map((item) => item.id),
    getStackDistributionRotation(session, recipients.length),
  );
  if (!allocation) {
    return {
      ok: false,
      message: "Не удалось рассчитать равное распределение фишек.",
    };
  }

  const stackChanges: TournamentParticipantStackSnapshot[] = [
    {
      participantId: participant.id,
      participantName: participant.name,
      previousStack,
      stack: nextStack,
    },
  ];

  for (const share of allocation) {
    if (share.chips === 0) continue;
    const recipient = recipients.find(
      (item) => item.id === share.participantId,
    );
    if (!recipient || recipient.currentStack === undefined) {
      return {
        ok: false,
        message: "Не удалось определить стек одного из активных игроков.",
      };
    }

    const recipientPreviousStack = recipient.currentStack;
    const recipientNextStack =
      difference > 0
        ? recipientPreviousStack - share.chips
        : recipientPreviousStack + share.chips;
    if (recipientNextStack < 0) {
      return {
        ok: false,
        message:
          "У остальных игроков недостаточно фишек для такого увеличения стека.",
      };
    }
    if (!Number.isSafeInteger(recipientNextStack)) {
      return {
        ok: false,
        message: "Распределение приводит к недопустимому размеру стека.",
      };
    }

    stackChanges.push({
      participantId: recipient.id,
      participantName: recipient.name,
      previousStack: recipientPreviousStack,
      stack: recipientNextStack,
    });
  }

  return { ok: true, previousStack, stackChanges };
}

function buildEliminationStackChanges(
  session: TournamentSession,
  participantId: string,
): TournamentParticipantStackSnapshot[] | null {
  const activeParticipants = session.participants.filter(
    (item) => item.status === "active",
  );
  const participant = activeParticipants.find(
    (item) => item.id === participantId,
  );
  if (
    !participant ||
    activeParticipants.length <= 1 ||
    !Number.isSafeInteger(participant.currentStack) ||
    (participant.currentStack ?? -1) < 0
  ) {
    return null;
  }

  const recipients = activeParticipants.filter(
    (item) => item.id !== participantId,
  );
  if (
    recipients.some(
      (item) =>
        !Number.isSafeInteger(item.currentStack) ||
        (item.currentStack ?? -1) < 0,
    )
  ) {
    return null;
  }

  const eliminatedStack = participant.currentStack;
  if (eliminatedStack === undefined) return null;

  const allocation = allocateChipsEvenly(
    eliminatedStack,
    recipients.map((item) => item.id),
    getStackDistributionRotation(session, recipients.length),
  );
  if (!allocation) return null;

  const stackChanges: TournamentParticipantStackSnapshot[] = [
    {
      participantId: participant.id,
      participantName: participant.name,
      previousStack: eliminatedStack,
      stack: 0,
    },
  ];

  for (const share of allocation) {
    if (share.chips === 0) continue;
    const recipient = recipients.find(
      (item) => item.id === share.participantId,
    );
    if (!recipient || recipient.currentStack === undefined) return null;
    const nextStack = recipient.currentStack + share.chips;
    if (!Number.isSafeInteger(nextStack)) return null;
    stackChanges.push({
      participantId: recipient.id,
      participantName: recipient.name,
      previousStack: recipient.currentStack,
      stack: nextStack,
    });
  }

  return stackChanges;
}

function reject(
  session: TournamentSession,
  message: string,
): ApplyTournamentParticipantCommandResult {
  return { status: "rejected", session, message };
}

function applied(
  session: TournamentSession,
): ApplyTournamentParticipantCommandResult {
  return { status: "applied", session, message: null };
}

/**
 * Shared participant, financial-ledger and chip-balance transitions.
 *
 * The browser store and local server both use this function. IDs and event
 * actor identity are supplied by the owning runtime.
 */
export function applyTournamentParticipantCommand(
  input: ApplyTournamentParticipantCommandInput,
): ApplyTournamentParticipantCommandResult {
  const { session, command, occurredAt, actor, createId } = input;

  if (session.status !== "running") {
    return reject(session, "Турнир уже не запущен.");
  }

  switch (command.type) {
    case "participant.register-late": {
      const name = command.name.trim();
      if (
        !name ||
        !getTournamentActionAvailability(
          session.settings,
          session.timer.currentRowIndex,
        ).canRegisterLate
      ) {
        return reject(session, "Поздняя регистрация сейчас закрыта.");
      }

      const participant = createParticipant(
        createId,
        name,
        session,
        occurredAt,
      );
      const event = createEvent(
        createId,
        {
          type: "participant-registered",
          participantId: participant.id,
          participantName: participant.name,
          entryId: participant.entries[0]?.id,
          registrationSource: "late",
          amount: participant.entries[0]?.amount,
          chips: participant.entries[0]?.chips,
        },
        occurredAt,
        actor,
      );

      return applied({
        ...session,
        participants: [...session.participants, participant],
        events: [...session.events, event],
        updatedAt: occurredAt,
      });
    }

    case "participant.rebuy": {
      const participant = session.participants.find(
        (item) => item.id === command.participantId,
      );
      if (
        !participant ||
        participant.status !== "active" ||
        !canParticipantRebuy(
          session.settings,
          participant,
          session.timer.currentRowIndex,
        )
      ) {
        return reject(session, "Ребай для этого игрока сейчас недоступен.");
      }

      const levelNumber = getLevelNumberAtRow(
        session,
        session.timer.currentRowIndex,
      );
      const entry = createEntry(
        createId,
        "rebuy",
        session.settings.rebuy.price,
        session.settings.rebuy.chips,
        levelNumber,
        occurredAt,
      );
      const event = createEvent(
        createId,
        {
          type: "rebuy-purchased",
          participantId: participant.id,
          entryId: entry.id,
          levelNumber,
          amount: entry.amount,
          chips: entry.chips,
          participantName: participant.name,
        },
        occurredAt,
        actor,
      );

      return applied({
        ...session,
        participants: session.participants.map((item) =>
          item.id === participant.id
            ? {
                ...item,
                entries: [...item.entries, entry],
                ...(typeof item.currentStack === "number"
                  ? { currentStack: item.currentStack + entry.chips }
                  : {}),
              }
            : item,
        ),
        events: [...session.events, event],
        updatedAt: occurredAt,
      });
    }

    case "participant.addon": {
      const participant = session.participants.find(
        (item) => item.id === command.participantId,
      );
      if (
        !participant ||
        participant.status !== "active" ||
        !canParticipantPurchaseAddon(
          session.settings,
          participant,
          session.timer.currentRowIndex,
        )
      ) {
        return reject(session, "Аддон для этого игрока сейчас недоступен.");
      }

      const levelNumber = getLevelNumberAtRow(
        session,
        session.timer.currentRowIndex,
      );
      const entry = createEntry(
        createId,
        "addon",
        session.settings.addon.price,
        session.settings.addon.chips,
        levelNumber,
        occurredAt,
      );
      const event = createEvent(
        createId,
        {
          type: "addon-purchased",
          participantId: participant.id,
          entryId: entry.id,
          levelNumber,
          amount: entry.amount,
          chips: entry.chips,
          participantName: participant.name,
        },
        occurredAt,
        actor,
      );

      return applied({
        ...session,
        participants: session.participants.map((item) =>
          item.id === participant.id
            ? {
                ...item,
                entries: [...item.entries, entry],
                ...(typeof item.currentStack === "number"
                  ? { currentStack: item.currentStack + entry.chips }
                  : {}),
              }
            : item,
        ),
        events: [...session.events, event],
        updatedAt: occurredAt,
      });
    }

    case "participant.set-stack": {
      if (!Number.isSafeInteger(command.stack) || command.stack < 0) {
        return reject(
          session,
          "Размер стека должен быть целым неотрицательным числом.",
        );
      }

      const participant = session.participants.find(
        (item) => item.id === command.participantId,
      );
      if (!participant || participant.status !== "active") {
        return reject(session, "Активный игрок не найден.");
      }

      const mutation = buildManualStackChanges(
        session,
        participant.id,
        command.stack,
      );
      if (!mutation.ok) {
        return reject(session, mutation.message);
      }
      if (mutation.previousStack === command.stack) {
        return applied(session);
      }

      const event = createEvent(
        createId,
        {
          type: "participant-stack-updated",
          participantId: participant.id,
          participantName: participant.name,
          previousStack: mutation.previousStack,
          stack: command.stack,
          ...(mutation.stackChanges?.length
            ? { stackChanges: mutation.stackChanges }
            : {}),
        },
        occurredAt,
        actor,
      );

      return applied({
        ...session,
        participants: applyParticipantStackChanges(
          session.participants,
          mutation.stackChanges,
          participant.id,
          command.stack,
        ),
        events: [...session.events, event],
        updatedAt: occurredAt,
      });
    }

    case "participant.eliminate": {
      const activeParticipants = session.participants.filter(
        (item) => item.status === "active",
      );
      const participant = activeParticipants.find(
        (item) => item.id === command.participantId,
      );
      if (!participant || activeParticipants.length <= 1) {
        return reject(
          session,
          "Игрока нельзя выбыть в текущем состоянии турнира.",
        );
      }

      const stackChanges = buildEliminationStackChanges(
        session,
        participant.id,
      );
      if (!stackChanges) {
        return reject(
          session,
          "Укажите текущие стеки всех активных игроков: выбытие требует перераспределения фишек.",
        );
      }

      const levelNumber =
        getLevelNumberAtRow(session, session.timer.currentRowIndex) ?? 1;
      const finishPlace = activeParticipants.length;
      const event = createEvent(
        createId,
        {
          type: "participant-eliminated",
          participantId: participant.id,
          participantName: participant.name,
          levelNumber,
          finishPlace,
          stackChanges,
        },
        occurredAt,
        actor,
      );

      const isFinalElimination = activeParticipants.length === 2;
      const winner = isFinalElimination
        ? activeParticipants.find((item) => item.id !== participant.id)
        : undefined;
      const completedEvent = isFinalElimination
        ? createEvent(
            createId,
            {
              type: "tournament-completed",
              method: "last-player",
              completionSnapshot: createCompletionSnapshot(
                session,
                session.timer,
              ),
            },
            occurredAt,
            actor,
          )
        : null;
      const stackByParticipant = new Map(
        stackChanges.map((change) => [change.participantId, change.stack]),
      );

      return applied({
        ...session,
        status: isFinalElimination ? "completed" : session.status,
        participants: session.participants.map((item) => {
          const stack = stackByParticipant.get(item.id);
          const updated =
            stack === undefined ? item : { ...item, currentStack: stack };
          if (item.id === participant.id) {
            return {
              ...updated,
              status: "eliminated",
              eliminatedAtLevel: levelNumber,
              finishPlace,
            };
          }
          if (winner && item.id === winner.id) {
            return { ...updated, finishPlace: 1 };
          }
          return updated;
        }),
        timer: isFinalElimination
          ? { ...session.timer, isPaused: true, updatedAt: occurredAt }
          : session.timer,
        events: completedEvent
          ? [...session.events, event, completedEvent]
          : [...session.events, event],
        completedAt: isFinalElimination ? occurredAt : session.completedAt,
        updatedAt: occurredAt,
      });
    }

    case "participant.reinstate": {
      const participant = session.participants.find(
        (item) => item.id === command.participantId,
      );
      if (!participant || participant.status !== "eliminated") {
        return reject(session, "Выбывший игрок не найден.");
      }

      const reinstatedFinishPlace = participant.finishPlace;
      const shiftedPlacements = session.participants.flatMap((item) =>
        reinstatedFinishPlace !== null &&
        item.id !== participant.id &&
        item.status === "eliminated" &&
        item.finishPlace !== null &&
        item.finishPlace < reinstatedFinishPlace
          ? [{ participantId: item.id, finishPlace: item.finishPlace }]
          : [],
      );
      const event = createEvent(
        createId,
        {
          type: "participant-reinstated",
          participantId: participant.id,
          participantName: participant.name,
          previousEliminatedAtLevel: participant.eliminatedAtLevel,
          previousFinishPlace: reinstatedFinishPlace,
          shiftedPlacements,
        },
        occurredAt,
        actor,
      );

      return applied({
        ...session,
        participants: session.participants.map((item) => {
          if (item.id === participant.id) {
            return {
              ...item,
              status: "active",
              eliminatedAtLevel: null,
              finishPlace: null,
            };
          }
          if (
            reinstatedFinishPlace !== null &&
            item.status === "eliminated" &&
            item.finishPlace !== null &&
            item.finishPlace < reinstatedFinishPlace
          ) {
            return { ...item, finishPlace: item.finishPlace + 1 };
          }
          return item;
        }),
        events: [...session.events, event],
        updatedAt: occurredAt,
      });
    }
  }
}
