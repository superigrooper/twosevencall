import { allocateChipsEvenly } from "@/lib/tournamentChipDistribution";
import { getTournamentEventActor } from "@/lib/tournamentEventActor";
import {
  calculateTournamentPrizePool,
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
  TournamentSettings,
  TournamentTimerState,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

export function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getLevelNumberAtRow(
  settings: TournamentSettings,
  rowIndex: number,
): number | null {
  for (
    let index = Math.min(rowIndex, settings.blindStructure.rows.length - 1);
    index >= 0;
    index -= 1
  ) {
    const row = settings.blindStructure.rows[index];
    if (!row.isBreak && typeof row.levelNum === "number") {
      return row.levelNum;
    }
  }

  return null;
}

export function createEntry(
  kind: TournamentEntry["kind"],
  amount: number,
  chips: number,
  levelNumber: number | null,
  now: number,
): TournamentEntry {
  return {
    id: createId("entry"),
    kind,
    amount,
    chips,
    levelNumber,
    createdAt: now,
  };
}

export function createParticipant(
  name: string,
  settings: TournamentSettings,
  now: number,
): TournamentParticipant {
  return {
    id: createId("player"),
    name: name.trim(),
    status: "active",
    entries: [
      createEntry(
        "buy-in",
        settings.buyIn.price,
        settings.buyIn.startingStack,
        null,
        now,
      ),
    ],
    currentStack: settings.buyIn.startingStack,
    registeredAt: now,
    eliminatedAtLevel: null,
    finishPlace: null,
  };
}

export function createEvent(
  event: NewTournamentEvent,
  now: number,
  actor?: TournamentEventActor,
): TournamentEvent {
  const eventSource = "source" in event ? event.source : undefined;
  const source =
    eventSource === "automatic"
      ? "system"
      : eventSource === "remote"
        ? "remote"
        : "app";

  return {
    ...event,
    id: createId("event"),
    occurredAt: now,
    actor: actor ?? event.actor ?? getTournamentEventActor(source),
  } as TournamentEvent;
}

export function recoverSessionTimer(
  session: TournamentSession,
  now: number,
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

  while (secondsRemaining <= 0 && currentRowIndex < rows.length - 1) {
    currentRowIndex += 1;
    secondsRemaining += rows[currentRowIndex].duration * 60;
  }

  if (secondsRemaining <= 0) {
    secondsRemaining = 0;
  }

  const events = [...session.events];
  if (currentRowIndex !== session.timer.currentRowIndex) {
    events.push(
      createEvent(
        {
          type: "timer-level-changed",
          previousRowIndex: session.timer.currentRowIndex,
          rowIndex: currentRowIndex,
          previousSecondsRemaining: session.timer.secondsRemaining,
          secondsRemaining,
          source: "automatic",
        },
        now,
      ),
    );
  }
  if (secondsRemaining === 0) {
    events.push(
      createEvent(
        { type: "timer-finished", rowIndex: currentRowIndex },
        now,
        getTournamentEventActor("system"),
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

export function createTournamentCompletionSnapshot(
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

export type StackMutationResult =
  | {
      ok: true;
      previousStack: number | null;
      stackChanges: TournamentParticipantStackSnapshot[] | null;
    }
  | { ok: false; message: string };

export function getStackDistributionRotation(
  session: TournamentSession,
  recipientCount: number,
): number {
  if (recipientCount <= 0) return 0;
  const priorDistributions = session.events.filter(
    (event) => "stackChanges" in event && Array.isArray(event.stackChanges),
  ).length;
  return priorDistributions % recipientCount;
}

export function applyParticipantStackChanges(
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

export function buildManualStackChanges(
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

export function buildEliminationStackChanges(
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

export function applyRemoteCommandToSession(
  session: TournamentSession,
  command: TournamentTvRemoteCommand,
  now: number,
): {
  session: TournamentSession;
  status: "applied" | "rejected";
  message: string | null;
} {
  if (session.status !== "running") {
    return {
      session,
      status: "rejected",
      message: "Турнир уже не запущен.",
    };
  }

  switch (command.type) {
    case "timer.pause": {
      if (session.timer.isPaused) {
        return { session, status: "applied", message: null };
      }

      const recovered = recoverSessionTimer(session, now);
      const event = recovered.timer.isPaused
        ? null
        : createEvent(
            {
              type: "timer-paused",
              rowIndex: recovered.timer.currentRowIndex,
              secondsRemaining: recovered.timer.secondsRemaining,
              source: "remote",
            },
            now,
          );
      return {
        session: {
          ...recovered,
          timer: { ...recovered.timer, isPaused: true, updatedAt: now },
          ...(event ? { events: [...recovered.events, event] } : {}),
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }

    case "timer.resume": {
      if (!session.timer.isPaused) {
        return { session, status: "applied", message: null };
      }
      if (session.timer.secondsRemaining <= 0) {
        return {
          session,
          status: "rejected",
          message: "Таймер завершил последнюю ступень.",
        };
      }

      const event = createEvent(
        {
          type: "timer-resumed",
          rowIndex: session.timer.currentRowIndex,
          secondsRemaining: session.timer.secondsRemaining,
          source: "remote",
        },
        now,
      );
      return {
        session: {
          ...session,
          timer: { ...session.timer, isPaused: false, updatedAt: now },
          events: [...session.events, event],
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }

    case "timer.set-level": {
      const row = session.settings.blindStructure.rows[command.rowIndex];
      if (!row) {
        return {
          session,
          status: "rejected",
          message: "Такого уровня нет в структуре блайндов.",
        };
      }

      const event = createEvent(
        {
          type: "timer-level-changed",
          previousRowIndex: session.timer.currentRowIndex,
          rowIndex: command.rowIndex,
          previousSecondsRemaining: session.timer.secondsRemaining,
          secondsRemaining: row.duration * 60,
          source: "remote",
        },
        now,
      );
      return {
        session: {
          ...session,
          timer: {
            ...session.timer,
            currentRowIndex: command.rowIndex,
            secondsRemaining: row.duration * 60,
            updatedAt: now,
          },
          events: [...session.events, event],
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }

    case "participant.register-late": {
      const name = command.name.trim();
      if (
        !name ||
        !getTournamentActionAvailability(
          session.settings,
          session.timer.currentRowIndex,
        ).canRegisterLate
      ) {
        return {
          session,
          status: "rejected",
          message: "Поздняя регистрация сейчас закрыта.",
        };
      }

      const participant = createParticipant(name, session.settings, now);
      const event = createEvent(
        {
          type: "participant-registered",
          participantId: participant.id,
          participantName: participant.name,
          entryId: participant.entries[0]?.id,
          registrationSource: "late",
          amount: participant.entries[0]?.amount,
          chips: participant.entries[0]?.chips,
        },
        now,
      );
      return {
        session: {
          ...session,
          participants: [...session.participants, participant],
          events: [...session.events, event],
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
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
        return {
          session,
          status: "rejected",
          message: "Ребай для этого игрока сейчас недоступен.",
        };
      }

      const levelNumber = getLevelNumberAtRow(
        session.settings,
        session.timer.currentRowIndex,
      );
      const entry = createEntry(
        "rebuy",
        session.settings.rebuy.price,
        session.settings.rebuy.chips,
        levelNumber,
        now,
      );
      const event = createEvent(
        {
          type: "rebuy-purchased",
          participantId: participant.id,
          entryId: entry.id,
          levelNumber,
          amount: entry.amount,
          chips: entry.chips,
          participantName: participant.name,
        },
        now,
      );

      return {
        session: {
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
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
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
        return {
          session,
          status: "rejected",
          message: "Аддон для этого игрока сейчас недоступен.",
        };
      }

      const levelNumber = getLevelNumberAtRow(
        session.settings,
        session.timer.currentRowIndex,
      );
      const entry = createEntry(
        "addon",
        session.settings.addon.price,
        session.settings.addon.chips,
        levelNumber,
        now,
      );
      const event = createEvent(
        {
          type: "addon-purchased",
          participantId: participant.id,
          entryId: entry.id,
          levelNumber,
          amount: entry.amount,
          chips: entry.chips,
          participantName: participant.name,
        },
        now,
      );

      return {
        session: {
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
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }

    case "participant.set-stack": {
      if (!Number.isSafeInteger(command.stack) || command.stack < 0) {
        return {
          session,
          status: "rejected",
          message: "Размер стека должен быть целым неотрицательным числом.",
        };
      }
      const participant = session.participants.find(
        (item) => item.id === command.participantId,
      );
      if (!participant || participant.status !== "active") {
        return {
          session,
          status: "rejected",
          message: "Активный игрок не найден.",
        };
      }

      const mutation = buildManualStackChanges(
        session,
        participant.id,
        command.stack,
      );
      if (!mutation.ok) {
        return { session, status: "rejected", message: mutation.message };
      }
      if (mutation.previousStack === command.stack) {
        return { session, status: "applied", message: null };
      }

      const event = createEvent(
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
        now,
      );
      return {
        session: {
          ...session,
          participants: applyParticipantStackChanges(
            session.participants,
            mutation.stackChanges,
            participant.id,
            command.stack,
          ),
          events: [...session.events, event],
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }

    case "participant.eliminate": {
      const activeParticipants = session.participants.filter(
        (item) => item.status === "active",
      );
      const participant = activeParticipants.find(
        (item) => item.id === command.participantId,
      );
      if (!participant || activeParticipants.length <= 1) {
        return {
          session,
          status: "rejected",
          message: "Игрока нельзя выбыть в текущем состоянии турнира.",
        };
      }

      const stackChanges = buildEliminationStackChanges(
        session,
        participant.id,
      );
      if (!stackChanges) {
        return {
          session,
          status: "rejected",
          message:
            "Укажите текущие стеки всех активных игроков: выбытие требует перераспределения фишек.",
        };
      }

      const levelNumber =
        getLevelNumberAtRow(session.settings, session.timer.currentRowIndex) ??
        1;
      const finishPlace = activeParticipants.length;
      const event = createEvent(
        {
          type: "participant-eliminated",
          participantId: participant.id,
          participantName: participant.name,
          levelNumber,
          finishPlace,
          stackChanges,
        },
        now,
      );
      const isFinalElimination = activeParticipants.length === 2;
      const winner = isFinalElimination
        ? activeParticipants.find((item) => item.id !== participant.id)
        : undefined;
      const completedEvent = isFinalElimination
        ? createEvent(
            {
              type: "tournament-completed",
              method: "last-player",
              completionSnapshot: createTournamentCompletionSnapshot(
                session,
                session.timer,
              ),
            },
            now,
          )
        : null;
      const stackByParticipant = new Map(
        stackChanges.map((change) => [change.participantId, change.stack]),
      );

      return {
        session: {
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
            ? { ...session.timer, isPaused: true, updatedAt: now }
            : session.timer,
          events: completedEvent
            ? [...session.events, event, completedEvent]
            : [...session.events, event],
          completedAt: isFinalElimination ? now : session.completedAt,
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }

    case "participant.reinstate": {
      const participant = session.participants.find(
        (item) => item.id === command.participantId,
      );
      if (!participant || participant.status !== "eliminated") {
        return {
          session,
          status: "rejected",
          message: "Выбывший игрок не найден.",
        };
      }

      const event = createEvent(
        {
          type: "participant-reinstated",
          participantId: participant.id,
          participantName: participant.name,
        },
        now,
      );
      return {
        session: {
          ...session,
          participants: session.participants.map((item) =>
            item.id === participant.id
              ? {
                  ...item,
                  status: "active",
                  eliminatedAtLevel: null,
                  finishPlace: null,
                }
              : item,
          ),
          events: [...session.events, event],
          updatedAt: now,
        },
        status: "applied",
        message: null,
      };
    }
  }
}
