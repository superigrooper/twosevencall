import type {
  NewTournamentEvent,
  TournamentEvent,
  TournamentParticipant,
  TournamentSession,
  TournamentSettings,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";
import { cloneStructureSpec } from "@/utils/structureSpec";

export type TournamentDraftCommand =
  | { type: "tournament.draft.update"; name?: string; settings?: unknown }
  | { type: "participant.draft.add"; name: string }
  | { type: "participant.draft.rename"; participantId: string; name: string }
  | { type: "participant.draft.remove"; participantId: string }
  | { type: "participant.draft.restore-removal"; eventId: string };

export interface ApplyTournamentDraftCommandInput {
  session: TournamentSession;
  command: TournamentDraftCommand;
  occurredAt: number;
  actor: TournamentEventActor;
  createId: (prefix: string) => string;
  normalizeSettings: (value: unknown) => TournamentSettings | null;
}

export type ApplyTournamentDraftCommandResult =
  | {
      status: "applied";
      session: TournamentSession;
      participantId?: string;
    }
  | { status: "rejected"; session: TournamentSession; message: string };

function cloneSettings(settings: TournamentSettings): TournamentSettings {
  return {
    buyIn: { ...settings.buyIn },
    rebuy: { ...settings.rebuy },
    addon: { ...settings.addon },
    lateRegistration: { ...settings.lateRegistration },
    blindStructure: {
      config: { ...settings.blindStructure.config },
      customBlindValues: settings.blindStructure.customBlindValues,
      generationRule: { ...settings.blindStructure.generationRule },
      spec: cloneStructureSpec(settings.blindStructure.spec),
      rows: settings.blindStructure.rows.map((row) => ({ ...row })),
    },
    payouts: {
      profile: settings.payouts.profile,
      auto: settings.payouts.auto,
      rows: settings.payouts.rows.map((row) => ({ ...row })),
    },
  };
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

function rejected(
  session: TournamentSession,
  message: string,
): ApplyTournamentDraftCommandResult {
  return { status: "rejected", session, message };
}

function hasExistingCompensation(
  session: TournamentSession,
  eventId: string,
): boolean {
  return session.events.some(
    (item) => "undoesEventId" in item && item.undoesEventId === eventId,
  );
}

export function canRestoreDraftParticipantRemoval(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-removed" }>,
): boolean {
  const participant = event.participantSnapshot;
  const entry = participant?.entries[0];
  if (
    session.status !== "draft" ||
    !participant ||
    event.participantIndex === undefined ||
    !Number.isSafeInteger(event.participantIndex) ||
    event.participantIndex < 0 ||
    event.participantIndex > session.participants.length ||
    participant.id !== event.participantId ||
    participant.name !== event.participantName ||
    participant.status !== "active" ||
    participant.eliminatedAtLevel !== null ||
    participant.finishPlace !== null ||
    participant.entries.length !== 1 ||
    !entry ||
    entry.kind !== "buy-in" ||
    entry.levelNumber !== null ||
    (participant.currentStack !== undefined &&
      participant.currentStack !== entry.chips) ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (
    eventIndex < 0 ||
    session.participants.some((item) => item.id === event.participantId)
  ) {
    return false;
  }

  return !session.events.slice(eventIndex + 1).some((item) => {
    if (item.type === "participant-removed") {
      return !hasExistingCompensation(session, item.id);
    }
    return (
      "participantId" in item && item.participantId === event.participantId
    );
  });
}

/**
 * Pure host-only transitions for editing an unstarted tournament draft.
 * IDs, time and actor identity are supplied by the calling profile.
 */
export function applyTournamentDraftCommand(
  input: ApplyTournamentDraftCommandInput,
): ApplyTournamentDraftCommandResult {
  const { session, command, occurredAt, actor, createId, normalizeSettings } =
    input;

  if (session.status !== "draft") {
    return rejected(session, "Редактировать можно только черновик турнира.");
  }

  if (command.type === "tournament.draft.update") {
    if (command.name === undefined && command.settings === undefined) {
      return rejected(session, "Не указаны изменения черновика.");
    }

    const nextName =
      command.name === undefined ? session.name : command.name.slice(0, 80);
    let nextSettings = session.settings;
    if (command.settings !== undefined) {
      const normalized = normalizeSettings(command.settings);
      if (!normalized) {
        return rejected(
          session,
          "Настройки структуры, взносов или выплат не прошли проверку.",
        );
      }
      nextSettings = cloneSettings(normalized);
    }

    const event =
      nextName !== session.name
        ? createEvent(
            createId,
            {
              type: "tournament-renamed",
              previousName: session.name,
              name: nextName,
            },
            occurredAt,
            actor,
          )
        : null;

    return {
      status: "applied",
      session: {
        ...session,
        name: nextName,
        settings: nextSettings,
        ...(event ? { events: [...session.events, event] } : {}),
        updatedAt: occurredAt,
      },
    };
  }

  if (command.type === "participant.draft.add") {
    const name = command.name.trim().slice(0, 80);
    if (!name) return rejected(session, "Укажите имя игрока.");

    const participantId = createId("player");
    const entry = {
      id: createId("entry"),
      kind: "buy-in" as const,
      amount: session.settings.buyIn.price,
      chips: session.settings.buyIn.startingStack,
      levelNumber: null,
      createdAt: occurredAt,
    };
    const participant: TournamentParticipant = {
      id: participantId,
      name,
      status: "active",
      entries: [entry],
      currentStack: session.settings.buyIn.startingStack,
      registeredAt: occurredAt,
      eliminatedAtLevel: null,
      finishPlace: null,
    };
    const event = createEvent(
      createId,
      {
        type: "participant-registered",
        participantId: participant.id,
        participantName: participant.name,
        entryId: entry.id,
        registrationSource: "draft",
        amount: entry.amount,
        chips: entry.chips,
      },
      occurredAt,
      actor,
    );

    return {
      status: "applied",
      participantId: participant.id,
      session: {
        ...session,
        participants: [...session.participants, participant],
        events: [...session.events, event],
        updatedAt: occurredAt,
      },
    };
  }

  if (command.type === "participant.draft.rename") {
    const name = command.name.trim().slice(0, 80);
    if (!name) return rejected(session, "Укажите имя игрока.");

    const participant = session.participants.find(
      (item) => item.id === command.participantId,
    );
    if (!participant) return rejected(session, "Игрок не найден.");
    if (participant.name === name) {
      return rejected(session, "Имя игрока не изменилось.");
    }

    const event = createEvent(
      createId,
      {
        type: "participant-renamed",
        participantId: participant.id,
        previousName: participant.name,
        name,
      },
      occurredAt,
      actor,
    );

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.map((item) =>
          item.id === participant.id ? { ...item, name } : item,
        ),
        events: [...session.events, event],
        updatedAt: occurredAt,
      },
    };
  }

  if (command.type === "participant.draft.remove") {
    const participantIndex = session.participants.findIndex(
      (item) => item.id === command.participantId,
    );
    if (participantIndex < 0) return rejected(session, "Игрок не найден.");

    const participant = session.participants[participantIndex];
    const participantSnapshot: TournamentParticipant = {
      ...participant,
      entries: participant.entries.map((entry) => ({ ...entry })),
    };
    const event = createEvent(
      createId,
      {
        type: "participant-removed",
        participantId: participant.id,
        participantName: participant.name,
        participantSnapshot,
        participantIndex,
      },
      occurredAt,
      actor,
    );

    return {
      status: "applied",
      session: {
        ...session,
        participants: session.participants.filter(
          (item) => item.id !== participant.id,
        ),
        events: [...session.events, event],
        updatedAt: occurredAt,
      },
    };
  }

  const event = session.events.find((item) => item.id === command.eventId);
  if (!event || event.type !== "participant-removed") {
    return rejected(session, "Событие удаления игрока не найдено.");
  }
  if (!canRestoreDraftParticipantRemoval(session, event)) {
    return rejected(
      session,
      "Игрока нельзя восстановить после последующих изменений турнира.",
    );
  }
  if (!event.participantSnapshot || event.participantIndex === undefined) {
    return rejected(session, "В событии отсутствуют данные игрока.");
  }

  const participant: TournamentParticipant = {
    ...event.participantSnapshot,
    entries: event.participantSnapshot.entries.map((entry) => ({ ...entry })),
  };
  const compensationEvent = createEvent(
    createId,
    {
      type: "participant-removal-undone",
      participantId: participant.id,
      participantName: participant.name,
      undoesEventId: event.id,
    },
    occurredAt,
    actor,
  );

  return {
    status: "applied",
    session: {
      ...session,
      participants: [
        ...session.participants.slice(0, event.participantIndex),
        participant,
        ...session.participants.slice(event.participantIndex),
      ],
      events: [...session.events, compensationEvent],
      updatedAt: occurredAt,
    },
  };
}
