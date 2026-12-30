import { create } from "zustand";
import { persist } from "zustand/middleware";
import { allocateChipsEvenly } from "@/lib/tournamentChipDistribution";
import { getTournamentEventActor } from "@/lib/tournamentEventActor";
import {
  canRestoreDraftParticipantRemoval,
  canUndoTournamentEvent,
} from "@/lib/tournamentEventPresentation";
import { getTournamentIcmSettlementPreview } from "@/lib/tournamentIcmSettlement";
import {
  calculateTournamentPrizePool,
  canParticipantPurchaseAddon,
  canParticipantRebuy,
  getTournamentActionAvailability,
  validateTournamentForStart,
} from "@/lib/tournamentModel";
import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import migrateTournamentStore from "@/store/migrateTournamentStore";
import type {
  CreateTournamentDraftInput,
  NewTournamentEvent,
  ProcessedTournamentRemoteCommand,
  TournamentCompletionSnapshot,
  TournamentEntry,
  TournamentEvent,
  TournamentIcmStackOverride,
  TournamentParticipant,
  TournamentParticipantStackSnapshot,
  TournamentRemoteCommandApplicationResult,
  TournamentSession,
  TournamentSettings,
  TournamentStore,
  TournamentTemplate,
  TournamentTimerState,
  UpdateTournamentDraftInput,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";
import createSafeJSONStorage from "@/utils/createSafeJSONStorage";
import { cloneStructureSpec } from "@/utils/structureSpec";

const STORE_NAME = "raise-up-tournaments";
const STORE_VERSION = 4;
let persistenceReady = false;

type PersistedTournamentState = Pick<
  TournamentStore,
  "templates" | "sessions" | "activeSessionId"
>;

function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const randomBytes = new Uint8Array(16);
    crypto.getRandomValues(randomBytes);
    const suffix = Array.from(randomBytes, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");

    return `${prefix}-${suffix}`;
  }

  throw new Error("Secure random ID generation is unavailable.");
}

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

function getLevelNumberAtRow(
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

function createEntry(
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

function createParticipant(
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

function createEvent(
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

function getSession(
  sessions: TournamentSession[],
  sessionId: string,
): TournamentSession | undefined {
  return sessions.find((session) => session.id === sessionId);
}

function recoverSessionTimer(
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

function createTournamentCompletionSnapshot(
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

function updateSession(
  sessions: TournamentSession[],
  sessionId: string,
  updater: (session: TournamentSession) => TournamentSession,
): TournamentSession[] {
  return sessions.map((session) =>
    session.id === sessionId ? updater(session) : session,
  );
}

type StackMutationResult =
  | {
      ok: true;
      previousStack: number | null;
      stackChanges: TournamentParticipantStackSnapshot[] | null;
    }
  | { ok: false; message: string };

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

function applyRemoteCommandToSession(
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

function createInitialState() {
  return {
    templates: [],
    sessions: [],
    activeSessionId: null,
    _hasHydrated: false,
  };
}

export const useTournamentStore = create<TournamentStore>()(
  persist(
    (set, get) => ({
      ...createInitialState(),

      createDraft: (input: CreateTournamentDraftInput, now = Date.now()) => {
        const name = input.name.trim().slice(0, 80) || "Новый турнир";
        const settings = cloneSettings(input.settings);
        const participants = (input.players ?? [])
          .map((playerName) => playerName.trim())
          .filter(Boolean)
          .map((playerName) => createParticipant(playerName, settings, now));
        const events = participants.map((participant) =>
          createEvent(
            {
              type: "participant-registered",
              participantId: participant.id,
              participantName: participant.name,
              entryId: participant.entries[0]?.id,
              registrationSource: "draft",
              amount: participant.entries[0]?.amount,
              chips: participant.entries[0]?.chips,
            },
            now,
          ),
        );
        const sessionId = createId("tournament");
        const firstRow = settings.blindStructure.rows[0];

        const session: TournamentSession = {
          format: "raise-up-tournament-session",
          schemaVersion: 1,
          ...(input.gameType === "horse" ? { gameType: "horse" as const } : {}),
          id: sessionId,
          templateId: input.templateId ?? null,
          name,
          status: "draft",
          settings,
          participants,
          timer: {
            currentRowIndex: 0,
            secondsRemaining: firstRow
              ? firstRow.duration * 60
              : settings.blindStructure.config.levelDuration * 60,
            isPaused: true,
            updatedAt: now,
          },
          events,
          processedRemoteCommands: [],
          createdAt: now,
          updatedAt: now,
          startedAt: null,
          completedAt: null,
        };

        set((state) => ({
          sessions: [session, ...state.sessions],
          activeSessionId:
            input.gameType === "horse" ? state.activeSessionId : sessionId,
        }));
        return sessionId;
      },

      createDraftFromTemplate: (templateId: string, name, now = Date.now()) => {
        const template = get().templates.find((item) => item.id === templateId);
        if (!template) return null;

        return get().createDraft(
          {
            name: name?.trim() || template.name,
            settings: template.settings,
            templateId: template.id,
          },
          now,
        );
      },

      updateDraft: (sessionId: string, updates: UpdateTournamentDraftInput) => {
        const existing = getSession(get().sessions, sessionId);
        if (!existing || existing.status !== "draft") return;

        const now = Date.now();
        const nextName =
          updates.name === undefined
            ? existing.name
            : updates.name.slice(0, 80);
        const event =
          nextName !== existing.name
            ? createEvent(
                {
                  type: "tournament-renamed",
                  previousName: existing.name,
                  name: nextName,
                },
                now,
              )
            : null;

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (session) => ({
            ...session,
            name: nextName,
            ...(updates.settings
              ? { settings: cloneSettings(updates.settings) }
              : {}),
            ...(event ? { events: [...session.events, event] } : {}),
            updatedAt: now,
          })),
        }));
      },

      addDraftParticipant: (sessionId, name, now = Date.now()) => {
        const normalizedName = name.trim();
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "draft" || !normalizedName) {
          return null;
        }

        const participant = createParticipant(
          normalizedName,
          session.settings,
          now,
        );
        const event = createEvent(
          {
            type: "participant-registered",
            participantId: participant.id,
            participantName: participant.name,
            entryId: participant.entries[0]?.id,
            registrationSource: "draft",
            amount: participant.entries[0]?.amount,
            chips: participant.entries[0]?.chips,
          },
          now,
        );

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: [...current.participants, participant],
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
        return participant.id;
      },

      updateDraftParticipant: (sessionId, participantId, name) => {
        const normalizedName = name.trim();
        if (!normalizedName) return;

        const session = getSession(get().sessions, sessionId);
        const participant = session?.participants.find(
          (item) => item.id === participantId,
        );
        if (
          !session ||
          session.status !== "draft" ||
          !participant ||
          participant.name === normalizedName
        ) {
          return;
        }

        const now = Date.now();
        const event = createEvent(
          {
            type: "participant-renamed",
            participantId,
            previousName: participant.name,
            name: normalizedName,
          },
          now,
        );
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: current.participants.map((item) =>
              item.id === participantId
                ? { ...item, name: normalizedName }
                : item,
            ),
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
      },

      removeDraftParticipant: (sessionId, participantId) => {
        const session = getSession(get().sessions, sessionId);
        const participant = session?.participants.find(
          (item) => item.id === participantId,
        );
        if (!session || session.status !== "draft" || !participant) return;

        const now = Date.now();
        const event = createEvent(
          {
            type: "participant-removed",
            participantId,
            participantName: participant.name,
            participantSnapshot: {
              ...participant,
              entries: participant.entries.map((entry) => ({ ...entry })),
            },
            participantIndex: session.participants.findIndex(
              (item) => item.id === participantId,
            ),
          },
          now,
        );
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: current.participants.filter(
              (item) => item.id !== participantId,
            ),
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
      },

      restoreDraftParticipantRemoval: (
        sessionId,
        eventId,
        now = Date.now(),
      ) => {
        let restored = false;
        set((state) => {
          const session = getSession(state.sessions, sessionId);
          const event = session?.events.find((item) => item.id === eventId);
          if (
            !session ||
            !event ||
            event.type !== "participant-removed" ||
            !canRestoreDraftParticipantRemoval(session, event) ||
            !event.participantSnapshot ||
            event.participantIndex === undefined
          ) {
            return state;
          }

          const participantSnapshot = event.participantSnapshot;
          const participant = {
            ...participantSnapshot,
            entries: participantSnapshot.entries.map((entry) => ({ ...entry })),
          };
          const compensationEvent = createEvent(
            {
              type: "participant-removal-undone",
              participantId: participant.id,
              participantName: participant.name,
              undoesEventId: event.id,
            },
            now,
          );
          restored = true;

          return {
            sessions: updateSession(state.sessions, sessionId, (current) => ({
              ...current,
              participants: [
                ...current.participants.slice(0, event.participantIndex),
                participant,
                ...current.participants.slice(event.participantIndex),
              ],
              events: [...current.events, compensationEvent],
              updatedAt: now,
            })),
          };
        });
        return restored;
      },
      saveTemplate: (sessionId, name, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "draft") return null;

        const templateName = name?.trim() || session.name;
        if (!templateName) return null;

        const templateId = createId("template");
        const template: TournamentTemplate = {
          format: "raise-up-tournament-template",
          schemaVersion: 1,
          id: templateId,
          name: templateName.slice(0, 80),
          settings: cloneSettings(session.settings),
          createdAt: now,
          updatedAt: now,
        };

        set((state) => ({ templates: [template, ...state.templates] }));
        return templateId;
      },

      renameTemplate: (templateId, name) => {
        const normalizedName = name.trim();
        if (!normalizedName) return;

        set((state) => ({
          templates: state.templates.map((template) =>
            template.id === templateId
              ? {
                  ...template,
                  name: normalizedName.slice(0, 80),
                  updatedAt: Date.now(),
                }
              : template,
          ),
        }));
      },

      deleteTemplate: (templateId) => {
        set((state) => ({
          templates: state.templates.filter(
            (template) => template.id !== templateId,
          ),
          sessions: state.sessions.map((session) =>
            session.templateId === templateId
              ? { ...session, templateId: null }
              : session,
          ),
        }));
      },

      deleteSession: (sessionId) => {
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status === "running") return;

        set((state) => {
          const sessions = state.sessions.filter(
            (item) => item.id !== sessionId,
          );
          return {
            sessions,
            activeSessionId:
              state.activeSessionId === sessionId
                ? (sessions[0]?.id ?? null)
                : state.activeSessionId,
          };
        });
      },

      setActiveSession: (sessionId) => {
        if (
          sessionId !== null &&
          !get().sessions.some((s) => s.id === sessionId)
        ) {
          return;
        }
        set({ activeSessionId: sessionId });
      },

      applyRemoteCommand: (
        sessionId,
        commandId,
        command,
        now = Date.now(),
        actor,
      ) => {
        let result: TournamentRemoteCommandApplicationResult | null = null;

        set((state) => {
          const session = getSession(state.sessions, sessionId);
          if (!session) {
            result = {
              status: "rejected",
              message: "Активный турнир не найден.",
              duplicate: false,
            };
            return state;
          }

          const previous = session.processedRemoteCommands?.find(
            (item) => item.commandId === commandId,
          );
          if (previous) {
            result = {
              status: previous.status,
              message: previous.message,
              duplicate: true,
            };
            return state;
          }

          const outcome = applyRemoteCommandToSession(session, command, now);
          const remoteActor = getTournamentEventActor("remote", actor);
          const newEvents = outcome.session.events
            .slice(session.events.length)
            .map((event) =>
              event.actor?.source === "system"
                ? event
                : { ...event, actor: remoteActor },
            );
          const attributedSession =
            newEvents.length > 0
              ? {
                  ...outcome.session,
                  events: [...session.events, ...newEvents],
                }
              : outcome.session;
          const processed: ProcessedTournamentRemoteCommand = {
            commandId,
            status: outcome.status,
            message: outcome.message,
            processedAt: now,
          };
          const nextSession: TournamentSession = {
            ...attributedSession,
            processedRemoteCommands: [
              ...(session.processedRemoteCommands ?? []),
              processed,
            ],
          };

          result = {
            status: outcome.status,
            message: outcome.message,
            duplicate: false,
          };
          return {
            sessions: updateSession(
              state.sessions,
              sessionId,
              () => nextSession,
            ),
          };
        });

        return (
          result ?? {
            status: "rejected",
            message: "Не удалось обработать команду.",
            duplicate: false,
          }
        );
      },

      startTournament: (sessionId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "draft") {
          return ["Турнир не найден или уже был запущен."];
        }

        const errors = validateTournamentForStart(
          session.name,
          session.settings,
          session.participants,
        );
        if (errors.length > 0) return errors;

        const firstRow = session.settings.blindStructure.rows[0];
        const event = createEvent({ type: "tournament-started" }, now);

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            status: "running",
            timer: {
              currentRowIndex: 0,
              secondsRemaining: firstRow.duration * 60,
              isPaused: false,
              updatedAt: now,
            },
            events: [...current.events, event],
            startedAt: now,
            completedAt: null,
            updatedAt: now,
          })),
          activeSessionId: sessionId,
        }));
        return [];
      },

      registerLateParticipant: (sessionId, name, now = Date.now()) => {
        const normalizedName = name.trim();
        const session = getSession(get().sessions, sessionId);
        if (
          !session ||
          session.status !== "running" ||
          !normalizedName ||
          !getTournamentActionAvailability(
            session.settings,
            session.timer.currentRowIndex,
          ).canRegisterLate
        ) {
          return null;
        }

        const participant = createParticipant(
          normalizedName,
          session.settings,
          now,
        );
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

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: [...current.participants, participant],
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
        return participant.id;
      },

      purchaseRebuy: (sessionId, participantId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        const participant = session?.participants.find(
          (item) => item.id === participantId,
        );
        if (
          !session ||
          session.status !== "running" ||
          !participant ||
          participant.status !== "active" ||
          !canParticipantRebuy(
            session.settings,
            participant,
            session.timer.currentRowIndex,
          )
        ) {
          return null;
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
            participantId,
            entryId: entry.id,
            levelNumber,
            amount: entry.amount,
            chips: entry.chips,
            participantName: participant.name,
          },
          now,
        );

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: current.participants.map((item) =>
              item.id === participantId
                ? {
                    ...item,
                    entries: [...item.entries, entry],
                    ...(typeof item.currentStack === "number"
                      ? { currentStack: item.currentStack + entry.chips }
                      : {}),
                  }
                : item,
            ),
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
        return entry.id;
      },

      purchaseAddon: (sessionId, participantId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        const participant = session?.participants.find(
          (item) => item.id === participantId,
        );
        if (
          !session ||
          session.status !== "running" ||
          !participant ||
          participant.status !== "active" ||
          !canParticipantPurchaseAddon(
            session.settings,
            participant,
            session.timer.currentRowIndex,
          )
        ) {
          return null;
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
            participantId,
            entryId: entry.id,
            levelNumber,
            amount: entry.amount,
            chips: entry.chips,
            participantName: participant.name,
          },
          now,
        );

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: current.participants.map((item) =>
              item.id === participantId
                ? {
                    ...item,
                    entries: [...item.entries, entry],
                    ...(typeof item.currentStack === "number"
                      ? { currentStack: item.currentStack + entry.chips }
                      : {}),
                  }
                : item,
            ),
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
        return entry.id;
      },

      setParticipantStack: (
        sessionId,
        participantId,
        stack,
        now = Date.now(),
      ) => {
        if (!Number.isSafeInteger(stack) || stack < 0) return false;

        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "running") return false;
        const participant = session.participants.find(
          (item) => item.id === participantId,
        );
        if (!participant || participant.status !== "active") return false;

        const mutation = buildManualStackChanges(session, participantId, stack);
        if (!mutation.ok) return false;
        if (mutation.previousStack === stack) return true;

        const event = createEvent(
          {
            type: "participant-stack-updated",
            participantId,
            participantName: participant.name,
            previousStack: mutation.previousStack,
            stack,
            ...(mutation.stackChanges?.length
              ? { stackChanges: mutation.stackChanges }
              : {}),
          },
          now,
        );

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: applyParticipantStackChanges(
              current.participants,
              mutation.stackChanges,
              participantId,
              stack,
            ),
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
        return true;
      },

      undoTournamentEvent: (sessionId, eventId, now = Date.now()) => {
        let undone = false;

        set((state) => {
          const session = getSession(state.sessions, sessionId);
          const targetEvent = session?.events.find(
            (event) => event.id === eventId,
          );

          if (
            !session ||
            !targetEvent ||
            !canUndoTournamentEvent(session, targetEvent, now)
          ) {
            return state;
          }

          if (targetEvent.type === "tournament-completed") {
            const snapshot = targetEvent.completionSnapshot;
            if (
              !snapshot ||
              (targetEvent.method !== "manual" &&
                targetEvent.method !== "icm" &&
                targetEvent.method !== "last-player")
            ) {
              return state;
            }

            const completionCompensationEvent = createEvent(
              {
                type: "tournament-completion-undone",
                method: targetEvent.method,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            const compensationEvents: TournamentEvent[] = [
              completionCompensationEvent,
            ];

            if (targetEvent.method === "last-player") {
              const eliminationEvent = session.events.at(-2);
              if (
                eliminationEvent?.type !== "participant-eliminated" ||
                eliminationEvent.finishPlace === null
              ) {
                return state;
              }

              const snapshotParticipant = snapshot.participants.find(
                (participant) =>
                  participant.id === eliminationEvent.participantId,
              );
              if (!snapshotParticipant) return state;

              const reversedStackChanges = eliminationEvent.stackChanges?.map(
                (change) => ({
                  ...change,
                  previousStack: change.stack,
                  stack: change.previousStack,
                }),
              );
              compensationEvents.push(
                createEvent(
                  {
                    type: "participant-elimination-undone",
                    participantId: eliminationEvent.participantId,
                    participantName:
                      eliminationEvent.participantName ??
                      snapshotParticipant.name,
                    levelNumber: eliminationEvent.levelNumber,
                    finishPlace: eliminationEvent.finishPlace,
                    ...(reversedStackChanges
                      ? { stackChanges: reversedStackChanges }
                      : {}),
                    undoesEventId: eliminationEvent.id,
                  },
                  now,
                ),
              );
            }

            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => {
                const restoredSession: TournamentSession = {
                  ...current,
                  status: "running",
                  participants: snapshot.participants.map((participant) => ({
                    ...participant,
                    entries: participant.entries.map((entry) => ({ ...entry })),
                  })),
                  timer: { ...snapshot.timer, updatedAt: now },
                  events: [...current.events, ...compensationEvents],
                  completedAt: null,
                  updatedAt: now,
                };

                if (snapshot.icmSettlement) {
                  restoredSession.icmSettlement = {
                    ...snapshot.icmSettlement,
                    payouts: snapshot.icmSettlement.payouts.map((payout) => ({
                      ...payout,
                    })),
                    ...(snapshot.icmSettlement.stacks
                      ? {
                          stacks: snapshot.icmSettlement.stacks.map(
                            (stack) => ({
                              ...stack,
                            }),
                          ),
                        }
                      : {}),
                  };
                } else {
                  delete restoredSession.icmSettlement;
                }

                return restoredSession;
              }),
              activeSessionId: sessionId,
            };
          }

          if (targetEvent.type === "tournament-started") {
            const firstRow = session.settings.blindStructure.rows[0];
            if (!firstRow) return state;

            const compensationEvent = createEvent(
              {
                type: "tournament-start-undone",
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                status: "draft",
                timer: {
                  currentRowIndex: 0,
                  secondsRemaining: firstRow.duration * 60,
                  isPaused: true,
                  updatedAt: now,
                },
                events: [...current.events, compensationEvent],
                startedAt: null,
                completedAt: null,
                updatedAt: now,
              })),
              activeSessionId: sessionId,
            };
          }

          if (targetEvent.type === "tournament-renamed") {
            const compensationEvent = createEvent(
              {
                type: "tournament-rename-undone",
                previousName: targetEvent.name,
                name: targetEvent.previousName,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                name: targetEvent.previousName,
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }
          if (targetEvent.type === "participant-renamed") {
            const participant = session.participants.find(
              (item) => item.id === targetEvent.participantId,
            );
            if (!participant) return state;

            const compensationEvent = createEvent(
              {
                type: "participant-rename-undone",
                participantId: participant.id,
                previousName: targetEvent.name,
                name: targetEvent.previousName,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                participants: current.participants.map((item) =>
                  item.id === participant.id
                    ? { ...item, name: targetEvent.previousName }
                    : item,
                ),
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }
          if (targetEvent.type === "participant-registered") {
            const participant = session.participants.find(
              (item) => item.id === targetEvent.participantId,
            );
            const entry = participant?.entries.find(
              (item) => item.id === targetEvent.entryId,
            );
            if (!participant || !entry || !targetEvent.entryId) return state;

            const compensationEvent = createEvent(
              {
                type: "participant-registration-undone",
                participantId: participant.id,
                participantName: participant.name,
                entryId: entry.id,
                amount: entry.amount,
                chips: entry.chips,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                participants: current.participants.filter(
                  (item) => item.id !== participant.id,
                ),
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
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
              return state;
            }

            const compensationEvent = createEvent(
              {
                type: "entry-purchase-undone",
                participantId: participant.id,
                participantName: participant.name,
                entryId: entry.id,
                kind:
                  targetEvent.type === "rebuy-purchased" ? "rebuy" : "addon",
                levelNumber: entry.levelNumber,
                amount,
                chips,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                participants: current.participants.map((item) =>
                  item.id === participant.id
                    ? {
                        ...item,
                        entries: item.entries.filter(
                          (candidate) => candidate.id !== entry.id,
                        ),
                        ...(typeof item.currentStack === "number"
                          ? { currentStack: item.currentStack - chips }
                          : {}),
                      }
                    : item,
                ),
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }

          if (targetEvent.type === "participant-stack-updated") {
            const restoredStack = targetEvent.previousStack;
            if (restoredStack === null) return state;

            const participant = session.participants.find(
              (item) => item.id === targetEvent.participantId,
            );
            if (!participant) return state;

            const stackChanges = targetEvent.stackChanges ?? [
              {
                participantId: participant.id,
                participantName: participant.name,
                previousStack: restoredStack,
                stack: targetEvent.stack,
              },
            ];
            const reversedStackChanges = stackChanges.map((change) => ({
              ...change,
              previousStack: change.stack,
              stack: change.previousStack,
            }));
            const compensationEvent = createEvent(
              {
                type: "participant-stack-updated",
                participantId: participant.id,
                participantName: participant.name,
                previousStack: targetEvent.stack,
                stack: restoredStack,
                stackChanges: reversedStackChanges,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                participants: applyParticipantStackChanges(
                  current.participants,
                  reversedStackChanges,
                  participant.id,
                  restoredStack,
                ),
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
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
              return state;
            }

            const compensationEvent = createEvent(
              {
                type: "participant-reinstatement-undone",
                participantId: participant.id,
                participantName: participant.name,
                previousEliminatedAtLevel:
                  targetEvent.previousEliminatedAtLevel,
                previousFinishPlace: targetEvent.previousFinishPlace,
                shiftedPlacements: targetEvent.shiftedPlacements,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            const previousPlaces = new Map(
              targetEvent.shiftedPlacements.map((snapshot) => [
                snapshot.participantId,
                snapshot.finishPlace,
              ]),
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                participants: current.participants.map((item) => {
                  if (item.id === participant.id) {
                    return {
                      ...item,
                      status: "eliminated",
                      eliminatedAtLevel:
                        targetEvent.previousEliminatedAtLevel ?? null,
                      finishPlace: targetEvent.previousFinishPlace ?? null,
                    };
                  }

                  const previousFinishPlace = previousPlaces.get(item.id);
                  return previousFinishPlace === undefined
                    ? item
                    : { ...item, finishPlace: previousFinishPlace };
                }),
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }

          if (targetEvent.type === "participant-eliminated") {
            const participant = session.participants.find(
              (item) => item.id === targetEvent.participantId,
            );
            if (!participant || targetEvent.finishPlace === null) {
              return state;
            }

            const reversedStackChanges = targetEvent.stackChanges?.map(
              (change) => ({
                ...change,
                previousStack: change.stack,
                stack: change.previousStack,
              }),
            );
            const compensationEvent = createEvent(
              {
                type: "participant-elimination-undone",
                participantId: participant.id,
                participantName: participant.name,
                levelNumber: targetEvent.levelNumber,
                finishPlace: targetEvent.finishPlace,
                ...(reversedStackChanges
                  ? { stackChanges: reversedStackChanges }
                  : {}),
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                participants: current.participants.map((item) => {
                  const stackChange = reversedStackChanges?.find(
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
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }

          if (targetEvent.type === "timer-paused") {
            const compensationEvent = createEvent(
              {
                type: "timer-resumed",
                rowIndex: targetEvent.rowIndex,
                secondsRemaining: targetEvent.secondsRemaining,
                source: "manual",
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                timer: {
                  ...current.timer,
                  isPaused: false,
                  updatedAt: now,
                },
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }

          if (targetEvent.type === "timer-resumed") {
            const elapsedSeconds = Math.floor(
              (now - targetEvent.occurredAt) / 1000,
            );
            const secondsRemaining =
              targetEvent.secondsRemaining - elapsedSeconds;
            if (secondsRemaining <= 0) return state;

            const compensationEvent = createEvent(
              {
                type: "timer-paused",
                rowIndex: targetEvent.rowIndex,
                secondsRemaining,
                source: "manual",
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                timer: {
                  ...current.timer,
                  secondsRemaining,
                  isPaused: true,
                  updatedAt: now,
                },
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }
          if (targetEvent.type === "timer-level-changed") {
            const compensationEvent = createEvent(
              {
                type: "timer-level-changed",
                previousRowIndex: targetEvent.rowIndex,
                rowIndex: targetEvent.previousRowIndex,
                previousSecondsRemaining: targetEvent.secondsRemaining,
                secondsRemaining: targetEvent.previousSecondsRemaining,
                source: "manual",
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                timer: {
                  ...current.timer,
                  currentRowIndex: targetEvent.previousRowIndex,
                  secondsRemaining: targetEvent.previousSecondsRemaining,
                  isPaused: true,
                  updatedAt: now,
                },
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }

          if (targetEvent.type === "timer-adjusted") {
            const compensationEvent = createEvent(
              {
                type: "timer-adjusted",
                rowIndex: targetEvent.rowIndex,
                previousSecondsRemaining: targetEvent.secondsRemaining,
                secondsRemaining: targetEvent.previousSecondsRemaining,
                undoesEventId: targetEvent.id,
              },
              now,
            );
            undone = true;

            return {
              sessions: updateSession(state.sessions, sessionId, (current) => ({
                ...current,
                timer: {
                  ...current.timer,
                  secondsRemaining: targetEvent.previousSecondsRemaining,
                  isPaused: true,
                  updatedAt: now,
                },
                events: [...current.events, compensationEvent],
                updatedAt: now,
              })),
            };
          }

          return state;
        });

        return undone;
      },

      eliminateParticipant: (sessionId, participantId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "running") return false;

        const activeParticipants = session.participants.filter(
          (participant) => participant.status === "active",
        );
        const participant = activeParticipants.find(
          (item) => item.id === participantId,
        );
        if (!participant || activeParticipants.length <= 1) return false;

        const stackChanges = buildEliminationStackChanges(
          session,
          participantId,
        );
        if (!stackChanges) return false;

        const levelNumber =
          getLevelNumberAtRow(
            session.settings,
            session.timer.currentRowIndex,
          ) ?? 1;
        const finishPlace = activeParticipants.length;
        const event = createEvent(
          {
            type: "participant-eliminated",
            participantId,
            participantName: participant.name,
            levelNumber,
            finishPlace,
            stackChanges,
          },
          now,
        );

        const isFinalElimination = activeParticipants.length === 2;
        const winner = isFinalElimination
          ? activeParticipants.find((item) => item.id !== participantId)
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

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            status: isFinalElimination ? "completed" : current.status,
            participants: current.participants.map((item) => {
              const stack = stackByParticipant.get(item.id);
              const updated =
                stack === undefined ? item : { ...item, currentStack: stack };
              if (item.id === participantId) {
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
              ? { ...current.timer, isPaused: true, updatedAt: now }
              : current.timer,
            events: completedEvent
              ? [...current.events, event, completedEvent]
              : [...current.events, event],
            completedAt: isFinalElimination ? now : current.completedAt,
            updatedAt: now,
          })),
        }));
        return true;
      },

      reinstateParticipant: (sessionId, participantId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "running") return;
        const participant = session.participants.find(
          (item) => item.id === participantId,
        );
        if (!participant || participant.status !== "eliminated") return;

        const reinstatedFinishPlace = participant.finishPlace;
        const shiftedPlacements = session.participants.flatMap((item) =>
          reinstatedFinishPlace !== null &&
          item.id !== participantId &&
          item.status === "eliminated" &&
          item.finishPlace !== null &&
          item.finishPlace < reinstatedFinishPlace
            ? [{ participantId: item.id, finishPlace: item.finishPlace }]
            : [],
        );
        const event = createEvent(
          {
            type: "participant-reinstated",
            participantId,
            participantName: participant.name,
            previousEliminatedAtLevel: participant.eliminatedAtLevel,
            previousFinishPlace: reinstatedFinishPlace,
            shiftedPlacements,
          },
          now,
        );
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            participants: current.participants.map((item) => {
              if (item.id === participantId) {
                return {
                  ...item,
                  status: "active",
                  eliminatedAtLevel: null,
                  finishPlace: null,
                };
              }

              // Later eliminations move down one place when a player returns.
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
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
      },

      pauseTournament: (sessionId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (
          !session ||
          session.status !== "running" ||
          session.timer.isPaused
        ) {
          return;
        }

        const recovered = recoverSessionTimer(session, now);
        const event = recovered.timer.isPaused
          ? null
          : createEvent(
              {
                type: "timer-paused",
                rowIndex: recovered.timer.currentRowIndex,
                secondsRemaining: recovered.timer.secondsRemaining,
                source: "manual",
              },
              now,
            );
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, () => ({
            ...recovered,
            timer: { ...recovered.timer, isPaused: true, updatedAt: now },
            ...(event ? { events: [...recovered.events, event] } : {}),
            updatedAt: now,
          })),
        }));
      },

      resumeTournament: (sessionId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (
          !session ||
          session.status !== "running" ||
          !session.timer.isPaused ||
          session.timer.secondsRemaining <= 0
        ) {
          return;
        }

        const event = createEvent(
          {
            type: "timer-resumed",
            rowIndex: session.timer.currentRowIndex,
            secondsRemaining: session.timer.secondsRemaining,
            source: "manual",
          },
          now,
        );
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            timer: { ...current.timer, isPaused: false, updatedAt: now },
            events: [...current.events, event],
            updatedAt: now,
          })),
        }));
      },

      setTournamentTimer: (sessionId, updates, now = Date.now()) => {
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (session) => {
            if (session.status !== "running") return session;

            const rowCount = session.settings.blindStructure.rows.length;
            const currentRowIndex =
              updates.currentRowIndex === undefined
                ? session.timer.currentRowIndex
                : updates.currentRowIndex;
            const secondsRemaining =
              updates.secondsRemaining === undefined
                ? session.timer.secondsRemaining
                : updates.secondsRemaining;

            if (
              !Number.isSafeInteger(currentRowIndex) ||
              currentRowIndex < 0 ||
              currentRowIndex >= rowCount ||
              !Number.isSafeInteger(secondsRemaining) ||
              secondsRemaining < 0
            ) {
              return session;
            }

            if (
              currentRowIndex === session.timer.currentRowIndex &&
              secondsRemaining === session.timer.secondsRemaining
            ) {
              return session;
            }

            const event =
              currentRowIndex !== session.timer.currentRowIndex
                ? createEvent(
                    {
                      type: "timer-level-changed",
                      previousRowIndex: session.timer.currentRowIndex,
                      rowIndex: currentRowIndex,
                      previousSecondsRemaining: session.timer.secondsRemaining,
                      secondsRemaining,
                      source: "manual",
                    },
                    now,
                  )
                : createEvent(
                    {
                      type: "timer-adjusted",
                      rowIndex: currentRowIndex,
                      previousSecondsRemaining: session.timer.secondsRemaining,
                      secondsRemaining,
                    },
                    now,
                  );

            return {
              ...session,
              timer: {
                ...session.timer,
                currentRowIndex,
                secondsRemaining,
                updatedAt: now,
              },
              events: [...session.events, event],
              updatedAt: now,
            };
          }),
        }));
      },

      advanceTournamentRow: (sessionId, now = Date.now()) => {
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (session) => {
            if (session.status !== "running") return session;

            const rows = session.settings.blindStructure.rows;
            if (rows.length === 0) return session;
            const nextIndex = session.timer.currentRowIndex + 1;
            if (nextIndex >= rows.length) {
              if (
                session.timer.secondsRemaining === 0 &&
                session.timer.isPaused
              ) {
                return session;
              }
              const event = createEvent(
                {
                  type: "timer-finished",
                  rowIndex: session.timer.currentRowIndex,
                },
                now,
              );
              return {
                ...session,
                timer: {
                  ...session.timer,
                  secondsRemaining: 0,
                  isPaused: true,
                  updatedAt: now,
                },
                events: [...session.events, event],
                updatedAt: now,
              };
            }

            const secondsRemaining = rows[nextIndex].duration * 60;
            const event = createEvent(
              {
                type: "timer-level-changed",
                previousRowIndex: session.timer.currentRowIndex,
                rowIndex: nextIndex,
                previousSecondsRemaining: session.timer.secondsRemaining,
                secondsRemaining,
                source: "next",
              },
              now,
            );
            return {
              ...session,
              timer: {
                currentRowIndex: nextIndex,
                secondsRemaining,
                isPaused: session.timer.isPaused,
                updatedAt: now,
              },
              events: [...session.events, event],
              updatedAt: now,
            };
          }),
        }));
      },

      previousTournamentRow: (sessionId, now = Date.now()) => {
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (session) => {
            if (session.status !== "running") return session;
            const previousIndex = session.timer.currentRowIndex - 1;
            if (previousIndex < 0) return session;
            const rows = session.settings.blindStructure.rows;
            const secondsRemaining = rows[previousIndex].duration * 60;
            const event = createEvent(
              {
                type: "timer-level-changed",
                previousRowIndex: session.timer.currentRowIndex,
                rowIndex: previousIndex,
                previousSecondsRemaining: session.timer.secondsRemaining,
                secondsRemaining,
                source: "previous",
              },
              now,
            );
            return {
              ...session,
              timer: {
                currentRowIndex: previousIndex,
                secondsRemaining,
                isPaused: session.timer.isPaused,
                updatedAt: now,
              },
              events: [...session.events, event],
              updatedAt: now,
            };
          }),
        }));
      },

      completeTournament: (sessionId, now = Date.now()) => {
        const session = getSession(get().sessions, sessionId);
        if (
          !session ||
          session.status !== "running" ||
          session.participants.length === 0 ||
          session.participants.some(
            (participant) => participant.finishPlace === null,
          )
        ) {
          return false;
        }

        const recovered = recoverSessionTimer(session, now);
        const event = createEvent(
          {
            type: "tournament-completed",
            method: "manual",
            completionSnapshot: createTournamentCompletionSnapshot(
              session,
              recovered.timer,
            ),
          },
          now,
        );
        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            status: "completed",
            timer: { ...recovered.timer, isPaused: true, updatedAt: now },
            events: [...recovered.events, event],
            completedAt: now,
            updatedAt: now,
          })),
        }));
        return true;
      },

      settleTournamentByIcm: (
        sessionId,
        now = Date.now(),
        stackOverrides?: TournamentIcmStackOverride[],
      ) => {
        const session = getSession(get().sessions, sessionId);
        if (!session || session.status !== "running") return false;

        const preview = getTournamentIcmSettlementPreview(
          session,
          stackOverrides,
        );
        if (preview.error || preview.rows.length < 2) return false;

        const recovered = recoverSessionTimer(session, now);
        const stackChanges = preview.rows.flatMap((row) => {
          const participant = session.participants.find(
            (item) => item.id === row.participantId,
          );
          if (
            !participant ||
            typeof participant.currentStack !== "number" ||
            participant.currentStack === row.stack
          ) {
            return [];
          }
          return [
            {
              participantId: participant.id,
              participantName: participant.name,
              previousStack: participant.currentStack,
              stack: row.stack,
            },
          ];
        });
        const stackByParticipant = new Map(
          preview.rows.map((row) => [row.participantId, row.stack]),
        );
        const event = createEvent(
          {
            type: "tournament-completed",
            method: "icm",
            ...(stackChanges.length > 0 ? { stackChanges } : {}),
            completionSnapshot: createTournamentCompletionSnapshot(
              session,
              recovered.timer,
            ),
          },
          now,
        );

        set((state) => ({
          sessions: updateSession(state.sessions, sessionId, (current) => ({
            ...current,
            status: "completed",
            participants: current.participants.map((participant) => {
              const stack = stackByParticipant.get(participant.id);
              if (stack === undefined) return participant;
              return {
                ...participant,
                currentStack: stack,
                status: "eliminated",
                eliminatedAtLevel: getLevelNumberAtRow(
                  current.settings,
                  recovered.timer.currentRowIndex,
                ),
                finishPlace: null,
              };
            }),
            timer: { ...recovered.timer, isPaused: true, updatedAt: now },
            events: [...recovered.events, event],
            completedAt: now,
            updatedAt: now,
            icmSettlement: {
              type: "icm",
              settledAt: now,
              totalPayout: preview.totalPayout,
              payouts: preview.rows.map((row) => ({
                participantId: row.participantId,
                amount: row.payout,
              })),
              stacks: preview.rows.map((row) => ({
                participantId: row.participantId,
                stack: row.stack,
              })),
            },
          })),
        }));
        return true;
      },

      restoreRunningSessions: (now = Date.now()) => {
        set((state) => {
          let changed = false;
          const sessions = state.sessions.map((session) => {
            const recovered = recoverSessionTimer(session, now);
            if (recovered !== session) changed = true;
            return recovered;
          });
          return changed ? { sessions } : state;
        });
      },

      setHasHydrated: (hydrated) => {
        persistenceReady = hydrated;
        set({ _hasHydrated: hydrated });
      },
    }),
    {
      name: STORE_NAME,
      version: STORE_VERSION,
      storage: createSafeJSONStorage<PersistedTournamentState>(
        () => persistenceReady,
      ),
      skipHydration: true,
      partialize: (state) => ({
        templates: state.templates,
        sessions: state.sessions,
        activeSessionId: state.activeSessionId,
      }),
      migrate: (persistedState, version) =>
        migrateTournamentStore(persistedState, version),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...migrateTournamentStore(persistedState, STORE_VERSION),
      }),
      onRehydrateStorage: () => (state) => {
        state?.restoreRunningSessions();
        state?.setHasHydrated(true);
      },
    },
  ),
);

export function getTournamentPrizePool(session: TournamentSession): number {
  return calculateTournamentPrizePool(session.participants);
}
