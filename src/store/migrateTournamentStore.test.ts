import { describe, expect, it } from "vitest";
import migrateTournamentStore, {
  normalizeTournamentSettings,
} from "@/store/migrateTournamentStore";
import type { TournamentRow } from "@/types/poker";
import { DEFAULT_BLIND_GENERATION_RULE } from "@/types/poker";
import type {
  TournamentEvent,
  TournamentSession,
  TournamentSettings,
  TournamentTemplate,
} from "@/types/tournament";
import { createStructureSpecFromLegacy } from "@/utils/structureSpec";

const rows: TournamentRow[] = [
  {
    isBreak: false,
    levelNum: 1,
    labelText: "Уровень 1",
    sb: 5,
    bb: 10,
    ante: 0,
    duration: 12,
  },
  {
    isBreak: true,
    levelNum: "—",
    labelText: "Перерыв",
    sb: "—",
    bb: "—",
    ante: "—",
    duration: 5,
  },
  {
    isBreak: false,
    levelNum: 2,
    labelText: "Уровень 2",
    sb: 10,
    bb: 20,
    ante: 2,
    duration: 12,
  },
];

function createSettings(): TournamentSettings {
  return {
    buyIn: { price: 10, startingStack: 5_000 },
    rebuy: {
      enabled: true,
      price: 10,
      chips: 5_000,
      availableThroughLevel: 2,
      maxPerPlayer: 2,
    },
    addon: {
      enabled: true,
      price: 10,
      chips: 7_500,
      availableDuringBreakAfterLevel: 2,
    },
    lateRegistration: {
      enabled: true,
      availableThroughLevel: 2,
    },
    blindStructure: {
      config: {
        startBB: 10,
        levelDuration: 12,
        useAnte: true,
        anteMode: "standard",
        anteStartBB: 2,
        breakEvery: 2,
        breakDuration: 5,
        warningTime: 1,
      },
      customBlindValues: false,
      generationRule: { ...DEFAULT_BLIND_GENERATION_RULE, levelCount: 2 },
      spec: createStructureSpecFromLegacy({
        config: {
          startBB: 10,
          levelDuration: 12,
          useAnte: true,
          anteMode: "standard",
          anteStartBB: 2,
          breakEvery: 2,
          breakDuration: 5,
          warningTime: 1,
        },
        customBlindValues: false,
        generationRule: { ...DEFAULT_BLIND_GENERATION_RULE, levelCount: 2 },
        rows,
      }),
      rows,
    },
    payouts: {
      profile: "home",
      auto: true,
      rows: [
        { place: 1, percentage: 70 },
        { place: 2, percentage: 30 },
      ],
    },
  };
}

function createSession(): TournamentSession {
  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "session-1",
    templateId: "template-1",
    name: "Домашний турнир",
    status: "running",
    settings: createSettings(),
    participants: [
      {
        id: "player-1",
        name: "Анна",
        status: "active",
        entries: [
          {
            id: "entry-1",
            kind: "buy-in",
            amount: 10,
            chips: 5_000,
            levelNumber: null,
            createdAt: 100,
          },
        ],
        registeredAt: 100,
        eliminatedAtLevel: null,
        finishPlace: null,
      },
    ],
    timer: {
      currentRowIndex: 1,
      secondsRemaining: 150,
      isPaused: false,
      updatedAt: 200,
    },
    events: [
      {
        id: "event-1",
        type: "participant-registered",
        occurredAt: 100,
        participantId: "player-1",
      },
      {
        id: "event-2",
        type: "tournament-started",
        occurredAt: 200,
      },
    ],
    processedRemoteCommands: [],
    createdAt: 50,
    updatedAt: 200,
    startedAt: 200,
    completedAt: null,
  };
}

function createTemplate(): TournamentTemplate {
  return {
    format: "raise-up-tournament-template",
    schemaVersion: 1,
    id: "template-1",
    name: "Регулярный",
    settings: createSettings(),
    createdAt: 10,
    updatedAt: 20,
  };
}

describe("migrateTournamentStore", () => {
  it("exposes the same validated settings normalization used for persisted state", () => {
    const settings = createSettings();
    const normalized = normalizeTournamentSettings(settings);

    expect(normalized).not.toBeNull();
    expect(normalized?.buyIn).toEqual(settings.buyIn);
    expect(normalized?.blindStructure.rows).toEqual(
      settings.blindStructure.rows,
    );

    expect(
      normalizeTournamentSettings({
        ...settings,
        buyIn: { ...settings.buyIn, startingStack: 0 },
      }),
    ).toBeNull();
  });

  it("preserves valid templates, sessions, timer progress and event history", () => {
    const template = createTemplate();
    const session = createSession();

    const migrated = migrateTournamentStore(
      {
        templates: [template],
        sessions: [session],
        activeSessionId: session.id,
      },
      1,
    );

    expect(migrated).toEqual({
      templates: [template],
      sessions: [session],
      activeSessionId: session.id,
    });
  });

  it("preserves the game type of isolated HORSE sessions", () => {
    const session = createSession();
    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [{ ...session, gameType: "horse" }],
        activeSessionId: null,
      },
      1,
    );

    expect(migrated.sessions).toHaveLength(1);
    expect(migrated.sessions[0].gameType).toBe("horse");
  });

  it("preserves operator and device attribution when restoring event history", () => {
    const session = createSession();
    const appActor = {
      source: "app" as const,
      actorName: "Организатор",
      deviceId: "desktop-device-001",
      deviceLabel: "Mac · Chrome",
    };
    const remoteActor = {
      source: "remote" as const,
      actorName: "Оператор пульта",
      deviceId: "phone-device-001",
      deviceLabel: "iPhone · Safari",
    };
    const sessionWithAttribution = {
      ...session,
      events: [
        { ...session.events[0], actor: appActor },
        { ...session.events[1], actor: remoteActor },
        {
          id: "event-3",
          type: "timer-paused" as const,
          occurredAt: 300,
          rowIndex: 1,
          secondsRemaining: 120,
          source: "remote" as const,
          actor: remoteActor,
        },
        {
          id: "event-4",
          type: "timer-resumed" as const,
          occurredAt: 310,
          rowIndex: 1,
          secondsRemaining: 120,
          source: "remote" as const,
          actor: {
            source: "invalid",
            actorName: "Повреждённая запись",
          },
        },
      ],
    };

    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [sessionWithAttribution],
        activeSessionId: session.id,
      },
      4,
    );

    const events = migrated.sessions[0].events;
    expect(events[0].actor).toEqual(appActor);
    expect(events[1].actor).toEqual(remoteActor);
    expect(events[2].actor).toEqual(remoteActor);
    expect(events[3]).not.toHaveProperty("actor");
    expect(events[3]).toMatchObject({
      type: "timer-resumed",
      source: "remote",
      occurredAt: 310,
    });
  });

  it("preserves validated tournament completion snapshots when restoring event history", () => {
    const session = createSession();
    const [anna] = session.participants;
    const boris = {
      ...anna,
      id: "player-2",
      name: "Борис",
      entries: anna.entries.map((entry) => ({
        ...entry,
        id: "entry-2",
      })),
    };
    const previousSettlement = {
      type: "icm" as const,
      settledAt: 250,
      totalPayout: 20,
      payouts: [
        { participantId: anna.id, amount: 12 },
        { participantId: boris.id, amount: 8 },
      ],
      stacks: [
        { participantId: anna.id, stack: 3_000 },
        { participantId: boris.id, stack: 2_000 },
      ],
    };
    const manualCompletionEvent = {
      id: "event-manual-completion",
      type: "tournament-completed" as const,
      occurredAt: 280,
      method: "manual" as const,
      completionSnapshot: {
        timer: { ...session.timer, updatedAt: 280 },
        participants: [anna, boris],
        icmSettlement: null,
      },
    };
    const icmCompletionEvent = {
      id: "event-icm-completion",
      type: "tournament-completed" as const,
      occurredAt: 300,
      method: "icm" as const,
      completionSnapshot: {
        timer: { ...session.timer, isPaused: true, updatedAt: 290 },
        participants: [anna, boris],
        icmSettlement: previousSettlement,
      },
    };
    const currentSettlement = {
      type: "icm" as const,
      settledAt: 300,
      totalPayout: 20,
      payouts: [
        { participantId: anna.id, amount: 11 },
        { participantId: boris.id, amount: 9 },
      ],
      stacks: [
        { participantId: anna.id, stack: 3_200 },
        { participantId: boris.id, stack: 1_800 },
      ],
    };
    const completedSession: TournamentSession = {
      ...session,
      status: "completed",
      participants: [
        { ...anna, status: "eliminated", currentStack: 3_200 },
        { ...boris, status: "eliminated", currentStack: 1_800 },
      ],
      timer: { ...session.timer, isPaused: true, updatedAt: 300 },
      events: [...session.events, manualCompletionEvent, icmCompletionEvent],
      updatedAt: 300,
      completedAt: 300,
      icmSettlement: currentSettlement,
    };

    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [completedSession],
        activeSessionId: completedSession.id,
      },
      4,
    );

    expect(migrated.sessions).toHaveLength(1);
    const migratedSession = migrated.sessions[0];
    const restoredManualEvent = migratedSession.events.at(-2);
    expect(restoredManualEvent).toEqual(manualCompletionEvent);
    expect(restoredManualEvent).toMatchObject({
      type: "tournament-completed",
      completionSnapshot: { icmSettlement: null },
    });
    expect(migratedSession.events.at(-1)).toEqual(icmCompletionEvent);
    expect(migratedSession.icmSettlement).toEqual(currentSettlement);
  });

  it("preserves expanded operation history and legacy-compatible event metadata", () => {
    const session = createSession();
    const addedEvents: TournamentSession["events"] = [
      {
        id: "event-3",
        type: "participant-removed",
        occurredAt: 300,
        participantId: "player-2",
        participantName: "Борис",
      },
      {
        id: "event-4",
        type: "participant-renamed",
        occurredAt: 310,
        participantId: "player-1",
        previousName: "Анна",
        name: "Анна Иванова",
      },
      {
        id: "event-5",
        type: "participant-stack-updated",
        occurredAt: 320,
        participantId: "player-1",
        participantName: "Анна Иванова",
        previousStack: null,
        stack: 12_000,
      },
      {
        id: "event-6",
        type: "timer-paused",
        occurredAt: 330,
        rowIndex: 1,
        secondsRemaining: 120,
      },
      {
        id: "event-7",
        type: "timer-resumed",
        occurredAt: 340,
        rowIndex: 1,
        secondsRemaining: 120,
      },
      {
        id: "event-8",
        type: "timer-level-changed",
        occurredAt: 350,
        previousRowIndex: 1,
        rowIndex: 2,
        previousSecondsRemaining: 120,
        secondsRemaining: 600,
        source: "manual",
      },
      {
        id: "event-9",
        type: "timer-adjusted",
        occurredAt: 360,
        rowIndex: 2,
        previousSecondsRemaining: 600,
        secondsRemaining: 300,
      },
      {
        id: "event-10",
        type: "timer-finished",
        occurredAt: 370,
        rowIndex: 2,
      },
      {
        id: "event-11",
        type: "tournament-renamed",
        occurredAt: 380,
        previousName: "Домашний турнир",
        name: "Финальный стол",
      },
      {
        id: "event-12",
        type: "tournament-completed",
        occurredAt: 390,
        method: "icm",
        stackChanges: [
          {
            participantId: "player-1",
            participantName: "Анна",
            previousStack: 12_000,
            stack: 11_000,
          },
          {
            participantId: "player-2",
            participantName: "Борис",
            previousStack: 8_000,
            stack: 9_000,
          },
        ],
      },
      {
        id: "event-13",
        type: "participant-stack-updated",
        occurredAt: 400,
        participantId: "player-1",
        participantName: "Анна Иванова",
        previousStack: 12_000,
        stack: 10_000,
        undoesEventId: "event-5",
      },
      {
        id: "event-14",
        type: "participant-reinstated",
        occurredAt: 410,
        participantId: "player-1",
        participantName: "Анна Иванова",
        previousEliminatedAtLevel: 3,
        previousFinishPlace: 4,
        shiftedPlacements: [{ participantId: "player-2", finishPlace: 3 }],
      },
      {
        id: "event-15",
        type: "participant-reinstatement-undone",
        occurredAt: 420,
        participantId: "player-1",
        participantName: "Анна Иванова",
        previousEliminatedAtLevel: 3,
        previousFinishPlace: 4,
        shiftedPlacements: [{ participantId: "player-2", finishPlace: 3 }],
        undoesEventId: "event-14",
      },
      {
        id: "event-16",
        type: "participant-eliminated",
        occurredAt: 430,
        participantId: "player-2",
        participantName: "Борис",
        levelNumber: 3,
        finishPlace: 4,
        stackChanges: [
          {
            participantId: "player-2",
            participantName: "Борис",
            previousStack: 8_000,
            stack: 0,
          },
          {
            participantId: "player-1",
            participantName: "Анна Иванова",
            previousStack: 12_000,
            stack: 20_000,
          },
        ],
      },
      {
        id: "event-17",
        type: "participant-elimination-undone",
        occurredAt: 440,
        participantId: "player-2",
        participantName: "Борис",
        levelNumber: 3,
        finishPlace: 4,
        stackChanges: [
          {
            participantId: "player-2",
            participantName: "Борис",
            previousStack: 0,
            stack: 8_000,
          },
          {
            participantId: "player-1",
            participantName: "Анна Иванова",
            previousStack: 20_000,
            stack: 12_000,
          },
        ],
        undoesEventId: "event-16",
      },
      {
        id: "event-18",
        type: "timer-level-changed",
        occurredAt: 450,
        previousRowIndex: 1,
        rowIndex: 2,
        previousSecondsRemaining: 120,
        secondsRemaining: 600,
        source: "manual",
        undoesEventId: "event-8",
      },
      {
        id: "event-19",
        type: "timer-adjusted",
        occurredAt: 460,
        rowIndex: 2,
        previousSecondsRemaining: 600,
        secondsRemaining: 300,
        undoesEventId: "event-9",
      },
      {
        id: "event-20",
        type: "participant-rename-undone",
        occurredAt: 470,
        participantId: "player-1",
        previousName: "Анна Иванова",
        name: "Анна",
        undoesEventId: "event-4",
      },
      {
        id: "event-21",
        type: "tournament-rename-undone",
        occurredAt: 480,
        previousName: "Friday Poker Open",
        name: "Турнир",
        undoesEventId: "event-5",
      },
      {
        id: "event-22",
        type: "participant-removed",
        occurredAt: 490,
        participantId: "player-2",
        participantName: "Борис",
        participantIndex: 1,
        participantSnapshot: {
          id: "player-2",
          name: "Борис",
          status: "active",
          entries: [
            {
              id: "entry-2",
              kind: "buy-in",
              amount: 20,
              chips: 10_000,
              levelNumber: null,
              createdAt: 100,
            },
          ],
          currentStack: 10_000,
          registeredAt: 100,
          eliminatedAtLevel: null,
          finishPlace: null,
        },
      },
      {
        id: "event-23",
        type: "participant-removal-undone",
        occurredAt: 500,
        participantId: "player-2",
        participantName: "Борис",
        undoesEventId: "event-22",
      },
      {
        id: "event-24",
        type: "timer-resumed",
        occurredAt: 510,
        rowIndex: 2,
        secondsRemaining: 300,
        source: "manual",
      },
      {
        id: "event-25",
        type: "timer-paused",
        occurredAt: 520,
        rowIndex: 2,
        secondsRemaining: 295,
        source: "manual",
        undoesEventId: "event-24",
      },
      {
        id: "event-26",
        type: "tournament-started",
        occurredAt: 525,
      },
      {
        id: "event-27",
        type: "tournament-start-undone",
        occurredAt: 530,
        undoesEventId: "event-26",
      },
      {
        id: "event-28",
        type: "tournament-completion-undone",
        occurredAt: 540,
        method: "last-player",
        undoesEventId: "event-12",
      },
    ];
    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [{ ...session, events: [...session.events, ...addedEvents] }],
        activeSessionId: session.id,
      },
      4,
    );

    expect(migrated.sessions[0].events.slice(2)).toEqual(addedEvents);
  });

  it("preserves late registration snapshots and compensation when restoring sessions", () => {
    const session = createSession();
    const registrationEvents: TournamentEvent[] = [
      {
        id: "event-late-registration",
        type: "participant-registered",
        occurredAt: 300,
        participantId: "player-2",
        participantName: "Вера",
        entryId: "entry-late-vera",
        registrationSource: "late",
        amount: 10,
        chips: 5_000,
      },
      {
        id: "event-late-registration-undo",
        type: "participant-registration-undone",
        occurredAt: 310,
        participantId: "player-2",
        participantName: "Вера",
        entryId: "entry-late-vera",
        amount: 10,
        chips: 5_000,
        undoesEventId: "event-late-registration",
      },
    ];

    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [
          { ...session, events: [...session.events, ...registrationEvents] },
        ],
        activeSessionId: session.id,
      },
      4,
    );

    expect(migrated.sessions).toHaveLength(1);
    expect(migrated.sessions[0].events.slice(-2)).toEqual(registrationEvents);
    expect(migrated.sessions[0].participants).toHaveLength(1);
  });

  it("preserves compensated rebuy and add-on purchase history when restoring sessions", () => {
    const session = createSession();
    const [participant] = session.participants;
    const purchaseEvents: TournamentSession["events"] = [
      {
        id: "event-addon-purchase",
        type: "addon-purchased",
        occurredAt: 300,
        participantId: participant.id,
        participantName: participant.name,
        entryId: "entry-addon",
        levelNumber: 2,
        amount: 10,
        chips: 7_500,
      },
      {
        id: "event-addon-undo",
        type: "entry-purchase-undone",
        occurredAt: 310,
        participantId: participant.id,
        participantName: participant.name,
        entryId: "entry-addon",
        kind: "addon",
        levelNumber: 2,
        amount: 10,
        chips: 7_500,
        undoesEventId: "event-addon-purchase",
      },
      {
        id: "event-rebuy-purchase",
        type: "rebuy-purchased",
        occurredAt: 320,
        participantId: participant.id,
        participantName: participant.name,
        entryId: "entry-rebuy",
        levelNumber: 2,
        amount: 10,
        chips: 5_000,
      },
      {
        id: "event-rebuy-undo",
        type: "entry-purchase-undone",
        occurredAt: 330,
        participantId: participant.id,
        participantName: participant.name,
        entryId: "entry-rebuy",
        kind: "rebuy",
        levelNumber: 2,
        amount: 10,
        chips: 5_000,
        undoesEventId: "event-rebuy-purchase",
      },
    ];
    const sessionWithCompensatedPurchases: TournamentSession = {
      ...session,
      participants: [{ ...participant, currentStack: 5_000 }],
      events: [...session.events, ...purchaseEvents],
    };

    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [sessionWithCompensatedPurchases],
        activeSessionId: session.id,
      },
      4,
    );

    expect(migrated.sessions).toHaveLength(1);
    expect(migrated.sessions[0].events.slice(-4)).toEqual(purchaseEvents);
    expect(migrated.sessions[0].participants[0].currentStack).toBe(5_000);
  });

  it("restores and validates the durable remote command ledger", () => {
    const session = createSession();
    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [
          {
            ...session,
            processedRemoteCommands: [
              {
                commandId: "command-remote-0001",
                status: "applied",
                message: null,
                processedAt: 250,
              },
              {
                commandId: "command-remote-0002",
                status: "rejected",
                message: "Поздняя регистрация закрыта.",
                processedAt: 260,
              },
              {
                commandId: "invalid",
                status: "applied",
                message: null,
                processedAt: 270,
              },
              {
                commandId: "command-remote-0003",
                status: "pending",
                message: null,
                processedAt: 280,
              },
            ],
          },
        ],
        activeSessionId: session.id,
      },
      4,
    );

    expect(migrated.sessions[0].processedRemoteCommands).toEqual([
      {
        commandId: "command-remote-0001",
        status: "applied",
        message: null,
        processedAt: 250,
      },
      {
        commandId: "command-remote-0002",
        status: "rejected",
        message: "Поздняя регистрация закрыта.",
        processedAt: 260,
      },
    ]);
  });

  it("adds an empty remote command ledger when migrating earlier store versions", () => {
    const session = createSession();
    const legacySession: TournamentSession = { ...session };
    delete legacySession.processedRemoteCommands;
    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [legacySession],
        activeSessionId: session.id,
      },
      3,
    );

    expect(migrated.sessions[0].processedRemoteCommands).toEqual([]);
  });

  it("preserves saved ICM settlement payouts when restoring a completed session", () => {
    const session = createSession();
    const [anna] = session.participants;
    const boris = {
      ...anna,
      id: "player-2",
      name: "Борис",
      entries: anna.entries.map((entry) => ({
        ...entry,
        id: "entry-2",
      })),
    };
    const settlement = {
      type: "icm" as const,
      settledAt: 300,
      totalPayout: 20,
      payouts: [
        { participantId: anna.id, amount: 12 },
        { participantId: boris.id, amount: 8 },
      ],
    };
    const completedSession: TournamentSession = {
      ...session,
      status: "completed",
      participants: [
        { ...anna, status: "eliminated", finishPlace: null },
        { ...boris, status: "eliminated", finishPlace: null },
      ],
      timer: { ...session.timer, isPaused: true, updatedAt: 300 },
      updatedAt: 300,
      completedAt: 300,
      icmSettlement: settlement,
    };

    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [completedSession],
        activeSessionId: completedSession.id,
      },
      3,
    );

    expect(migrated.sessions).toHaveLength(1);
    expect(migrated.sessions[0].icmSettlement).toEqual(settlement);
    expect(migrated.sessions[0].participants).toEqual(
      completedSession.participants,
    );
  });

  it("reindexes blind levels and keeps a valid active session when the requested one is missing", () => {
    const session = createSession();
    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [
          {
            ...session,
            id: "session-first",
            settings: {
              ...session.settings,
              blindStructure: {
                ...session.settings.blindStructure,
                rows: [
                  { ...rows[0], levelNum: 99, labelText: "wrong label" },
                  rows[1],
                  { ...rows[2], levelNum: 99, labelText: "also wrong" },
                ],
              },
            },
          },
          { ...session, id: "session-second" },
        ],
        activeSessionId: "missing-session",
      },
      1,
    );

    expect(migrated.activeSessionId).toBe("session-first");
    expect(migrated.sessions[0].settings.blindStructure.rows).toMatchObject([
      { levelNum: 1, labelText: "Уровень 1" },
      { levelNum: "—", labelText: "Перерыв" },
      { levelNum: 2, labelText: "Уровень 2" },
    ]);
  });

  it("preserves known live stacks and leaves legacy stacks unknown", () => {
    const session = createSession();
    const migrated = migrateTournamentStore(
      {
        templates: [],
        sessions: [
          {
            ...session,
            participants: [{ ...session.participants[0], currentStack: 0 }],
          },
        ],
        activeSessionId: session.id,
      },
      1,
    );

    expect(migrated.sessions[0].participants[0].currentStack).toBe(0);

    const legacy = migrateTournamentStore(
      { templates: [], sessions: [session], activeSessionId: session.id },
      1,
    );
    expect(legacy.sessions[0].participants[0]).not.toHaveProperty(
      "currentStack",
    );
  });

  it("drops malformed records without discarding other valid sessions", () => {
    const session = createSession();
    const migrated = migrateTournamentStore(
      {
        templates: [null, createTemplate(), { id: "broken" }],
        sessions: [
          null,
          { ...session, id: "missing-settings", settings: null },
          session,
        ],
        activeSessionId: "broken",
      },
      1,
    );

    expect(migrated.templates.map((template) => template.id)).toEqual([
      "template-1",
    ]);
    expect(migrated.sessions.map((item) => item.id)).toEqual(["session-1"]);
    expect(migrated.activeSessionId).toBe("session-1");
  });

  it("resets data from an unsupported version and tolerates null storage", () => {
    expect(
      migrateTournamentStore(
        { templates: [createTemplate()], sessions: [createSession()] },
        99,
      ),
    ).toEqual({ templates: [], sessions: [], activeSessionId: null });

    expect(migrateTournamentStore(null, 1)).toEqual({
      templates: [],
      sessions: [],
      activeSessionId: null,
    });
  });
});
