import type {
  CreateTournamentDraftInput,
  NewTournamentEvent,
  TournamentEntry,
  TournamentEvent,
  TournamentParticipant,
  TournamentSession,
  TournamentSettings,
} from "@/types/tournament";
import type { TournamentEventActor } from "@/types/tournamentEventActor";
import { cloneStructureSpec } from "@/utils/structureSpec";

export interface CreateTournamentDraftSessionOptions {
  now: number;
  createId: (prefix: string) => string;
  actor: TournamentEventActor;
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

function createEntry(
  createId: (prefix: string) => string,
  amount: number,
  chips: number,
  createdAt: number,
): TournamentEntry {
  return {
    id: createId("entry"),
    kind: "buy-in",
    amount,
    chips,
    levelNumber: null,
    createdAt,
  };
}

function createParticipant(
  createId: (prefix: string) => string,
  name: string,
  settings: TournamentSettings,
  registeredAt: number,
): TournamentParticipant {
  return {
    id: createId("player"),
    name,
    status: "active",
    entries: [
      createEntry(
        createId,
        settings.buyIn.price,
        settings.buyIn.startingStack,
        registeredAt,
      ),
    ],
    currentStack: settings.buyIn.startingStack,
    registeredAt,
    eliminatedAtLevel: null,
    finishPlace: null,
  };
}

function createRegistrationEvent(
  createId: (prefix: string) => string,
  participant: TournamentParticipant,
  occurredAt: number,
  actor: TournamentEventActor,
): TournamentEvent {
  const entry = participant.entries[0];
  const event: NewTournamentEvent = {
    type: "participant-registered",
    participantId: participant.id,
    participantName: participant.name,
    entryId: entry?.id,
    registrationSource: "draft",
    amount: entry?.amount,
    chips: entry?.chips,
  };

  return {
    ...event,
    id: createId("event"),
    occurredAt,
    actor,
  } as TournamentEvent;
}

/**
 * Builds a fresh draft from setup input.
 *
 * The caller supplies ID generation, time and actor identity so browser and
 * server profiles share the exact same aggregate creation rules without
 * sharing persistence or trusting client-generated identifiers.
 */
export function createTournamentDraftSession(
  input: CreateTournamentDraftInput,
  options: CreateTournamentDraftSessionOptions,
): TournamentSession {
  const { createId, now, actor } = options;
  const name = input.name.trim().slice(0, 80) || "Новый турнир";
  const settings = cloneSettings(input.settings);
  const participants = (input.players ?? [])
    .map((playerName) => playerName.trim())
    .filter(Boolean)
    .map((playerName) =>
      createParticipant(createId, playerName, settings, now),
    );
  const events = participants.map((participant) =>
    createRegistrationEvent(createId, participant, now, actor),
  );
  const sessionId = createId("tournament");
  const firstRow = settings.blindStructure.rows[0];

  return {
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
}
