import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateTournamentPrizePool } from "@/lib/tournamentModel";
import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { TournamentConfig, TournamentRow } from "@/types/poker";
import type { TournamentSettings } from "@/types/tournament";
import { createStructureSpecFromLegacy } from "@/utils/structureSpec";

const storageMock = vi.hoisted(() => ({
  getItem: vi.fn(() => null),
  setItem: vi.fn(),
  removeItem: vi.fn(),
}));

vi.mock("@/utils/createSafeJSONStorage", () => ({
  default: () => storageMock,
}));

const NOW = 1_800_000_000_000;

function createRows(): TournamentRow[] {
  return [
    {
      isBreak: false,
      levelNum: 1,
      labelText: "Уровень 1",
      sb: 50,
      bb: 100,
      ante: 0,
      duration: 15,
    },
    {
      isBreak: false,
      levelNum: 2,
      labelText: "Уровень 2",
      sb: 100,
      bb: 200,
      ante: 0,
      duration: 15,
    },
    {
      isBreak: true,
      levelNum: "—",
      labelText: "Перерыв",
      sb: "—",
      bb: "—",
      ante: "—",
      duration: 10,
    },
    {
      isBreak: false,
      levelNum: 3,
      labelText: "Уровень 3",
      sb: 150,
      bb: 300,
      ante: 0,
      duration: 15,
    },
  ];
}

function createSettings(): TournamentSettings {
  const config: TournamentConfig = {
    startBB: 100,
    levelDuration: 15,
    useAnte: false,
    anteMode: "standard",
    anteStartBB: 1,
    breakEvery: 2,
    breakDuration: 10,
    warningTime: 1,
  };
  const generationRule = {
    mode: "standard" as const,
    levelCount: 45,
    value: 50,
    roundTo: 1,
  };
  const rows = createRows();

  return {
    buyIn: { price: 20, startingStack: 10_000 },
    rebuy: {
      enabled: true,
      price: 20,
      chips: 10_000,
      availableThroughLevel: 2,
      maxPerPlayer: 2,
    },
    addon: {
      enabled: true,
      price: 20,
      chips: 15_000,
      availableDuringBreakAfterLevel: 2,
    },
    lateRegistration: {
      enabled: true,
      availableThroughLevel: 2,
    },
    blindStructure: {
      config,
      customBlindValues: false,
      generationRule,
      spec: createStructureSpecFromLegacy({
        config,
        customBlindValues: false,
        generationRule,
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

function resetStore() {
  const initial = useTournamentStore.getInitialState();
  useTournamentStore.setState(
    {
      ...initial,
      templates: [],
      sessions: [],
      activeSessionId: null,
      _hasHydrated: false,
    },
    true,
  );
  useTournamentStore.getState().setHasHydrated(false);
  storageMock.setItem.mockClear();
  storageMock.getItem.mockClear();
  storageMock.removeItem.mockClear();
}

function createValidDraft(now = NOW, players = ["Анна", "Борис"]): string {
  return useTournamentStore.getState().createDraft(
    {
      name: "Домашний турнир",
      settings: createSettings(),
      players,
    },
    now,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useTournamentStore — drafts and templates", () => {
  it("uses cryptographic random bytes when randomUUID is unavailable", () => {
    const getRandomValues = vi.fn((array: Uint8Array) => {
      array.set(Array.from({ length: 16 }, (_, index) => index));
      return array;
    });
    vi.stubGlobal("crypto", { getRandomValues });

    const sessionId = createValidDraft(NOW, []);

    expect(sessionId).toBe(
      "tournament-000102030405060708090a0b0c0d0e0f",
    );
    expect(getRandomValues).toHaveBeenCalledTimes(1);
  });

  it("fails rather than using insecure randomness when Web Crypto is unavailable", () => {
    vi.stubGlobal("crypto", {});

    expect(() => createValidDraft(NOW, [])).toThrow(
      "Secure random ID generation is unavailable.",
    );
  });

  it("creates a draft with buy-in ledger entries and an independent settings snapshot", () => {
    const settings = createSettings();
    const sessionId = useTournamentStore.getState().createDraft(
      {
        name: "  Кубок  ",
        settings,
        players: ["Анна", " ", "Борис"],
      },
      NOW,
    );
    settings.blindStructure.rows[0].bb = 999;

    const session = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);

    expect(session).toMatchObject({
      name: "Кубок",
      status: "draft",
      participants: [
        {
          name: "Анна",
          entries: [{ kind: "buy-in", amount: 20, chips: 10_000 }],
        },
        {
          name: "Борис",
          entries: [{ kind: "buy-in", amount: 20, chips: 10_000 }],
        },
      ],
    });
    expect(session?.settings.blindStructure.rows[0].bb).toBe(100);
    expect(session?.timer).toMatchObject({
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: true,
      updatedAt: NOW,
    });
    expect(calculateTournamentPrizePool(session?.participants ?? [])).toBe(40);
    expect(useTournamentStore.getState().activeSessionId).toBe(sessionId);
  });

  it("preserves draft title text while editing and allows clearing it", () => {
    const sessionId = createValidDraft();

    useTournamentStore.getState().updateDraft(sessionId, {
      name: "  Домашний турнир  ",
    });
    expect(useTournamentStore.getState().sessions[0].name).toBe(
      "  Домашний турнир  ",
    );

    useTournamentStore.getState().updateDraft(sessionId, { name: "" });
    expect(useTournamentStore.getState().sessions[0].name).toBe("");
  });

  it("edits and removes draft participants but locks roster editing after start", () => {
    const sessionId = createValidDraft();
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    useTournamentStore
      .getState()
      .updateDraftParticipant(sessionId, participantId, "  Анна П.  ");
    expect(useTournamentStore.getState().sessions[0].participants[0].name).toBe(
      "Анна П.",
    );

    useTournamentStore
      .getState()
      .removeDraftParticipant(sessionId, participantId);
    expect(useTournamentStore.getState().sessions[0].participants).toHaveLength(
      1,
    );

    useTournamentStore.getState().removeDraftParticipant(sessionId, "missing");
    expect(useTournamentStore.getState().sessions[0].participants).toHaveLength(
      1,
    );
  });

  it("restores draft participant removals in reverse order without changing their buy-ins", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    const initialSession = useTournamentStore.getState().sessions[0];
    const [anna, boris, vera] = initialSession.participants;
    const originalEvents = [...initialSession.events];

    useTournamentStore.getState().removeDraftParticipant(sessionId, anna.id);
    useTournamentStore.getState().removeDraftParticipant(sessionId, boris.id);

    const afterRemoval = useTournamentStore.getState().sessions[0];
    const annaRemoval = afterRemoval.events.at(-2);
    const borisRemoval = afterRemoval.events.at(-1);
    if (
      annaRemoval?.type !== "participant-removed" ||
      borisRemoval?.type !== "participant-removed"
    ) {
      throw new Error("События удаления участников не найдены.");
    }

    expect(annaRemoval.participantSnapshot).toEqual(anna);
    expect(annaRemoval.participantIndex).toBe(0);
    expect(borisRemoval.participantSnapshot).toEqual(boris);
    expect(borisRemoval.participantIndex).toBe(0);
    expect(calculateTournamentPrizePool(afterRemoval.participants)).toBe(20);

    expect(
      useTournamentStore
        .getState()
        .restoreDraftParticipantRemoval(sessionId, annaRemoval.id, NOW + 1),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .restoreDraftParticipantRemoval(sessionId, borisRemoval.id, NOW + 2),
    ).toBe(true);

    const withBorisRestored = useTournamentStore.getState().sessions[0];
    expect(withBorisRestored.participants).toEqual([boris, vera]);
    expect(calculateTournamentPrizePool(withBorisRestored.participants)).toBe(
      40,
    );
    expect(
      withBorisRestored.events.slice(0, afterRemoval.events.length),
    ).toEqual(afterRemoval.events);
    expect(withBorisRestored.events.at(-1)).toMatchObject({
      type: "participant-removal-undone",
      participantId: boris.id,
      participantName: boris.name,
      undoesEventId: borisRemoval.id,
    });

    expect(
      useTournamentStore
        .getState()
        .restoreDraftParticipantRemoval(sessionId, borisRemoval.id, NOW + 3),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .restoreDraftParticipantRemoval(sessionId, annaRemoval.id, NOW + 4),
    ).toBe(true);

    const restoredSession = useTournamentStore.getState().sessions[0];
    expect(restoredSession.participants).toEqual([anna, boris, vera]);
    expect(calculateTournamentPrizePool(restoredSession.participants)).toBe(60);
    expect(restoredSession.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
  });

  it("does not restore a removed participant after the draft has started", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    const removedParticipant =
      useTournamentStore.getState().sessions[0].participants[0];
    useTournamentStore
      .getState()
      .removeDraftParticipant(sessionId, removedParticipant.id);
    const removalEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (removalEvent?.type !== "participant-removed") {
      throw new Error("Событие удаления участника не найдено.");
    }

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    expect(
      useTournamentStore
        .getState()
        .restoreDraftParticipantRemoval(sessionId, removalEvent.id, NOW + 2),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.some(
          (item) => item.id === removedParticipant.id,
        ),
    ).toBe(false);
  });

  it("saves a settings-only template and creates new empty drafts from it", () => {
    const sessionId = createValidDraft();
    const templateId = useTournamentStore
      .getState()
      .saveTemplate(sessionId, "  Регулярный  ", NOW + 100);

    expect(templateId).toBeTruthy();
    const template = useTournamentStore
      .getState()
      .templates.find((item) => item.id === templateId);
    expect(template).toMatchObject({
      name: "Регулярный",
      settings: createSettings(),
      createdAt: NOW + 100,
    });
    expect(template).not.toHaveProperty("participants");

    if (!templateId) throw new Error("Шаблон не был создан.");

    const nextSessionId = useTournamentStore
      .getState()
      .createDraftFromTemplate(templateId, "Вечер пятницы", NOW + 200);
    const nextSession = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === nextSessionId);

    expect(nextSession).toMatchObject({
      name: "Вечер пятницы",
      templateId,
      status: "draft",
      participants: [],
    });
    expect(nextSession?.settings).toEqual(template?.settings);
  });

  it("does not allow deleting a running session and safely detaches a deleted template", () => {
    const sessionId = createValidDraft();
    const templateId = useTournamentStore.getState().saveTemplate(sessionId);
    if (!templateId) throw new Error("Шаблон не был создан.");
    expect(
      useTournamentStore.getState().startTournament(sessionId, NOW),
    ).toEqual([]);

    useTournamentStore.getState().deleteSession(sessionId);
    expect(
      useTournamentStore
        .getState()
        .sessions.some((item) => item.id === sessionId),
    ).toBe(true);

    useTournamentStore.getState().deleteTemplate(templateId);
    expect(useTournamentStore.getState().templates).toEqual([]);
    expect(
      useTournamentStore
        .getState()
        .sessions.find((item) => item.id === sessionId)?.templateId,
    ).toBeNull();
  });
});

describe("useTournamentStore — running tournament", () => {
  it("validates the draft before starting and starts the timer with the first level", () => {
    const sessionId = useTournamentStore.getState().createDraft(
      {
        name: "Турнир",
        settings: createSettings(),
        players: ["Анна"],
      },
      NOW,
    );

    const errors = useTournamentStore
      .getState()
      .startTournament(sessionId, NOW);
    expect(errors).toContain(
      "Для запуска необходимо зарегистрировать минимум двух игроков.",
    );
    expect(useTournamentStore.getState().sessions[0].status).toBe("draft");

    useTournamentStore.getState().addDraftParticipant(sessionId, "Борис", NOW);
    expect(
      useTournamentStore.getState().startTournament(sessionId, NOW),
    ).toEqual([]);

    const session = useTournamentStore.getState().sessions[0];
    expect(session.status).toBe("running");
    expect(session.startedAt).toBe(NOW);
    expect(session.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: false,
      updatedAt: NOW,
    });
    expect(session.events.at(-1)?.type).toBe("tournament-started");
  });

  it("records rebuys and one add-on and closes them at the configured point", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const playerId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    expect(
      useTournamentStore.getState().purchaseRebuy(sessionId, playerId, NOW + 1),
    ).toBeTruthy();
    expect(
      useTournamentStore.getState().purchaseRebuy(sessionId, playerId, NOW + 2),
    ).toBeTruthy();
    expect(
      useTournamentStore.getState().purchaseRebuy(sessionId, playerId, NOW + 3),
    ).toBeNull();

    useTournamentStore
      .getState()
      .setTournamentTimer(sessionId, { currentRowIndex: 2 }, NOW + 4);
    expect(
      useTournamentStore.getState().purchaseAddon(sessionId, playerId, NOW + 5),
    ).toBeTruthy();
    expect(
      useTournamentStore.getState().purchaseAddon(sessionId, playerId, NOW + 6),
    ).toBeNull();

    const session = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);
    if (!session) throw new Error("Сессия турнира не найдена.");

    expect(calculateTournamentPrizePool(session.participants)).toBe(100);
    expect(session.participants[0].currentStack).toBe(45_000);
    expect(session.events.map((event) => event.type)).toContain(
      "rebuy-purchased",
    );
    expect(session.events.map((event) => event.type)).toContain(
      "addon-purchased",
    );

    useTournamentStore
      .getState()
      .setTournamentTimer(sessionId, { currentRowIndex: 3 }, NOW + 7);
    expect(
      useTournamentStore.getState().purchaseRebuy(sessionId, playerId, NOW + 8),
    ).toBeNull();
    expect(
      useTournamentStore.getState().purchaseAddon(sessionId, playerId, NOW + 9),
    ).toBeNull();
  });

  it("compensates the latest rebuy and add-on purchases without rewriting history", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;
    const initialPrizePool = calculateTournamentPrizePool(
      useTournamentStore.getState().sessions[0].participants,
    );

    expect(
      useTournamentStore
        .getState()
        .purchaseRebuy(sessionId, participantId, NOW + 1),
    ).toBeTruthy();
    let session = useTournamentStore.getState().sessions[0];
    const rebuyEvent = session.events.at(-1);
    if (rebuyEvent?.type !== "rebuy-purchased") {
      throw new Error("Событие ребая не найдено.");
    }
    const originalRebuyEvents = [...session.events];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, rebuyEvent.id, NOW + 2),
    ).toBe(true);

    session = useTournamentStore.getState().sessions[0];
    const participantAfterRebuyUndo = session.participants.find(
      (item) => item.id === participantId,
    );
    expect(participantAfterRebuyUndo?.entries).toHaveLength(1);
    expect(participantAfterRebuyUndo?.currentStack).toBe(10_000);
    expect(calculateTournamentPrizePool(session.participants)).toBe(
      initialPrizePool,
    );
    expect(session.events.slice(0, originalRebuyEvents.length)).toEqual(
      originalRebuyEvents,
    );
    expect(session.events.at(-1)).toMatchObject({
      type: "entry-purchase-undone",
      kind: "rebuy",
      participantId,
      entryId: rebuyEvent.entryId,
      amount: 20,
      chips: 10_000,
      undoesEventId: rebuyEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, rebuyEvent.id, NOW + 3),
    ).toBe(false);

    useTournamentStore
      .getState()
      .setTournamentTimer(sessionId, { currentRowIndex: 2 }, NOW + 4);
    expect(
      useTournamentStore
        .getState()
        .purchaseAddon(sessionId, participantId, NOW + 5),
    ).toBeTruthy();
    session = useTournamentStore.getState().sessions[0];
    const addonEvent = session.events.at(-1);
    if (addonEvent?.type !== "addon-purchased") {
      throw new Error("Событие аддона не найдено.");
    }

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, addonEvent.id, NOW + 6),
    ).toBe(true);

    session = useTournamentStore.getState().sessions[0];
    expect(
      session.participants.find((item) => item.id === participantId)
        ?.currentStack,
    ).toBe(10_000);
    expect(calculateTournamentPrizePool(session.participants)).toBe(
      initialPrizePool,
    );
    expect(session.events.at(-1)).toMatchObject({
      type: "entry-purchase-undone",
      kind: "addon",
      participantId,
      entryId: addonEvent.entryId,
      amount: 20,
      chips: 15_000,
      undoesEventId: addonEvent.id,
    });
  });

  it("compensates a late registration only before later placement operations", () => {
    const initialNames = ["Анна", "Борис", "Вера"];
    const sessionId = createValidDraft(NOW, initialNames);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const initialPrizePool = calculateTournamentPrizePool(
      useTournamentStore.getState().sessions[0].participants,
    );
    const lateParticipantId = useTournamentStore
      .getState()
      .registerLateParticipant(sessionId, "Григорий", NOW + 1);
    expect(lateParticipantId).toBeTruthy();

    const beforeUndo = useTournamentStore.getState().sessions[0];
    const registrationEvent = beforeUndo.events.at(-1);
    if (registrationEvent?.type !== "participant-registered") {
      throw new Error("Событие поздней регистрации не найдено.");
    }
    const originalEvents = [...beforeUndo.events];
    expect(registrationEvent).toMatchObject({
      registrationSource: "late",
      participantId: lateParticipantId,
      participantName: "Григорий",
      amount: 20,
      chips: 10_000,
    });
    expect(calculateTournamentPrizePool(beforeUndo.participants)).toBe(
      initialPrizePool + 20,
    );

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, registrationEvent.id, NOW + 2),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.participants.map((item) => item.name)).toEqual(
      initialNames,
    );
    expect(calculateTournamentPrizePool(afterUndo.participants)).toBe(
      initialPrizePool,
    );
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "participant-registration-undone",
      participantId: lateParticipantId,
      participantName: "Григорий",
      amount: 20,
      chips: 10_000,
      undoesEventId: registrationEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, registrationEvent.id, NOW + 3),
    ).toBe(false);
  });

  it("does not undo a purchase after a later operation changes that player's stack", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;
    expect(
      useTournamentStore
        .getState()
        .purchaseRebuy(sessionId, participantId, NOW + 1),
    ).toBeTruthy();

    const purchaseEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (purchaseEvent?.type !== "rebuy-purchased") {
      throw new Error("Событие ребая не найдено.");
    }
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, participantId, 12_500, NOW + 2),
    ).toBe(true);
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, purchaseEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
  });

  it("does not undo a late registration after a later elimination changes placements", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const lateParticipantId = useTournamentStore
      .getState()
      .registerLateParticipant(sessionId, "Григорий", NOW + 1);
    expect(lateParticipantId).toBeTruthy();
    const registrationEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (registrationEvent?.type !== "participant-registered") {
      throw new Error("Событие поздней регистрации не найдено.");
    }

    const firstParticipantId =
      useTournamentStore.getState().sessions[0].participants[0].id;
    expect(
      useTournamentStore
        .getState()
        .eliminateParticipant(sessionId, firstParticipantId, NOW + 2),
    ).toBe(true);
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, registrationEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.some((item) => item.id === lateParticipantId),
    ).toBe(true);
  });

  it("stores only valid live stacks for active participants", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const playerId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, playerId, 12_500, NOW + 1),
    ).toBe(true);
    expect(
      useTournamentStore.getState().sessions[0].participants[0].currentStack,
    ).toBe(12_500);
    expect(
      useTournamentStore.getState().sessions[0].events.at(-1),
    ).toMatchObject({
      type: "participant-stack-updated",
      participantId: playerId,
      participantName: "Анна",
      previousStack: 10_000,
      stack: 12_500,
    });
    const eventCount = useTournamentStore.getState().sessions[0].events.length;
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, playerId, 12_500, NOW + 2),
    ).toBe(true);
    expect(useTournamentStore.getState().sessions[0].events).toHaveLength(
      eventCount,
    );
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, playerId, -1, NOW + 2),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, playerId, 12.5, NOW + 3),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, "missing", 100, NOW + 4),
    ).toBe(false);
  });

  it("redistributes a manual stack reduction and preserves every chip", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const [anna, boris, vera] =
      useTournamentStore.getState().sessions[0].participants;

    if (!anna || !boris || !vera) {
      throw new Error("Участники для теста не найдены.");
    }

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, anna.id, 9_699, NOW + 1),
    ).toBe(true);

    const session = useTournamentStore.getState().sessions[0];
    expect(session.participants.map((item) => item.currentStack)).toEqual([
      9_699, 10_151, 10_150,
    ]);
    expect(
      session.participants.reduce(
        (total, item) => total + (item.currentStack ?? 0),
        0,
      ),
    ).toBe(30_000);
    expect(session.events.at(-1)).toMatchObject({
      type: "participant-stack-updated",
      stackChanges: [
        { participantId: anna.id, previousStack: 10_000, stack: 9_699 },
        { participantId: boris.id, previousStack: 10_000, stack: 10_151 },
        { participantId: vera.id, previousStack: 10_000, stack: 10_150 },
      ],
    });
  });

  it("deducts a manual stack increase equally and rejects negative donor stacks", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const [anna, boris] =
      useTournamentStore.getState().sessions[0].participants;

    if (!anna || !boris) {
      throw new Error("Участники для теста не найдены.");
    }

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, anna.id, 10_201, NOW + 1),
    ).toBe(true);
    let session = useTournamentStore.getState().sessions[0];
    expect(session.participants.map((item) => item.currentStack)).toEqual([
      10_201, 9_899, 9_900,
    ]);
    expect(
      session.participants.reduce(
        (total, item) => total + (item.currentStack ?? 0),
        0,
      ),
    ).toBe(30_000);

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, boris.id, 50, NOW + 2),
    ).toBe(true);
    session = useTournamentStore.getState().sessions[0];
    const beforeRejectedIncrease = session.participants.map(
      (item) => item.currentStack,
    );
    const annaCurrentStack = session.participants.find(
      (item) => item.id === anna.id,
    )?.currentStack;
    if (annaCurrentStack === undefined) {
      throw new Error("Стек Анны не найден.");
    }

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(
          sessionId,
          anna.id,
          annaCurrentStack + 103,
          NOW + 3,
        ),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.map((item) => item.currentStack),
    ).toEqual(beforeRejectedIncrease);
  });

  it("restores every participant stack when a redistributed correction is undone", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const [anna] = useTournamentStore.getState().sessions[0].participants;
    if (!anna) throw new Error("Участник для теста не найден.");

    useTournamentStore
      .getState()
      .setParticipantStack(sessionId, anna.id, 9_699, NOW + 1);
    const session = useTournamentStore.getState().sessions[0];
    const event = session.events.at(-1);
    if (event?.type !== "participant-stack-updated") {
      throw new Error("Событие изменения стека не найдено.");
    }

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, event.id, NOW + 2),
    ).toBe(true);
    const restored = useTournamentStore.getState().sessions[0];
    expect(restored.participants.map((item) => item.currentStack)).toEqual([
      10_000, 10_000, 10_000,
    ]);
    expect(restored.events.at(-1)).toMatchObject({
      type: "participant-stack-updated",
      undoesEventId: event.id,
      stackChanges: [
        {
          participantId: anna.id,
          participantName: "Анна",
          previousStack: 9_699,
          stack: 10_000,
        },
        {
          participantId: restored.participants[1]?.id,
          participantName: "Борис",
          previousStack: 10_151,
          stack: 10_000,
        },
        {
          participantId: restored.participants[2]?.id,
          participantName: "Вера",
          previousStack: 10_150,
          stack: 10_000,
        },
      ],
    });
  });

  it("does not undo a stack redistribution after a later operation affects another recipient", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const [anna, boris] =
      useTournamentStore.getState().sessions[0].participants;
    if (!anna || !boris) throw new Error("Участники для теста не найдены.");

    useTournamentStore
      .getState()
      .setParticipantStack(sessionId, anna.id, 9_699, NOW + 1);
    const event = useTournamentStore.getState().sessions[0].events.at(-1);
    if (event?.type !== "participant-stack-updated") {
      throw new Error("Событие изменения стека не найдено.");
    }

    useTournamentStore
      .getState()
      .setParticipantStack(sessionId, boris.id, 10_100, NOW + 2);
    const eventsBeforeUndo = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, event.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeUndo,
    );
  });

  it("redistributes an eliminated player's stack and restores the entire transfer on undo", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participants = useTournamentStore.getState().sessions[0].participants;
    const vera = participants.find((item) => item.name === "Вера");
    if (!vera) throw new Error("Участник для теста не найден.");

    expect(
      useTournamentStore
        .getState()
        .eliminateParticipant(sessionId, vera.id, NOW + 1),
    ).toBe(true);

    let session = useTournamentStore.getState().sessions[0];
    expect(session.participants.map((item) => item.currentStack)).toEqual([
      15_000, 15_000, 0,
    ]);
    expect(
      session.participants.reduce(
        (total, item) => total + (item.currentStack ?? 0),
        0,
      ),
    ).toBe(30_000);
    const eliminationEvent = session.events.at(-1);
    if (eliminationEvent?.type !== "participant-eliminated") {
      throw new Error("Событие выбытия игрока не найдено.");
    }
    expect(eliminationEvent.stackChanges).toHaveLength(3);

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, eliminationEvent.id, NOW + 2),
    ).toBe(true);

    session = useTournamentStore.getState().sessions[0];
    expect(session.participants.map((item) => item.currentStack)).toEqual([
      10_000, 10_000, 10_000,
    ]);
    expect(session.events.at(-1)).toMatchObject({
      type: "participant-elimination-undone",
      undoesEventId: eliminationEvent.id,
      stackChanges: [
        {
          participantId: vera.id,
          participantName: "Вера",
          previousStack: 0,
          stack: 10_000,
        },
        {
          participantId: participants[0]?.id,
          participantName: "Анна",
          previousStack: 15_000,
          stack: 10_000,
        },
        {
          participantId: participants[1]?.id,
          participantName: "Борис",
          previousStack: 15_000,
          stack: 10_000,
        },
      ],
    });
  });

  it("does not redistribute when legacy active stacks are unknown", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const session = useTournamentStore.getState().sessions[0];
    const [anna, boris] = session.participants;
    if (!anna || !boris) throw new Error("Участники для теста не найдены.");

    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((item) =>
        item.id === sessionId
          ? {
              ...item,
              participants: item.participants.map((participant) =>
                participant.id === anna.id
                  ? { ...participant, currentStack: undefined }
                  : participant,
              ),
            }
          : item,
      ),
    }));
    const eventsBefore = [...session.events];

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, boris.id, 10_100, NOW + 1),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .eliminateParticipant(sessionId, boris.id, NOW + 2),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBefore,
    );
  });

  it("applies balanced stack changes to mobile remote commands", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const anna = useTournamentStore.getState().sessions[0].participants[0];
    if (!anna) throw new Error("Участник для теста не найден.");

    const result = useTournamentStore.getState().applyRemoteCommand(
      sessionId,
      "remote-stack-redistribution-001",
      {
        type: "participant.set-stack",
        participantId: anna.id,
        stack: 10_200,
      },
      NOW + 1,
    );

    const session = useTournamentStore.getState().sessions[0];
    expect(result.status).toBe("applied");
    expect(session.participants.map((item) => item.currentStack)).toEqual([
      10_200, 9_900, 9_900,
    ]);
    expect(
      session.participants.reduce(
        (total, item) => total + (item.currentStack ?? 0),
        0,
      ),
    ).toBe(30_000);
  });

  it("records the remote operator and originating device on new events", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const actor = {
      actorName: "Оператор мобильного пульта",
      deviceId: "phone-device-001",
      deviceLabel: "iPhone · Safari",
    };

    const result = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-attribution-001",
        { type: "timer.pause" },
        NOW + 1,
        actor,
      );

    const event = useTournamentStore.getState().sessions[0].events.at(-1);
    expect(result.status).toBe("applied");
    expect(event).toMatchObject({
      type: "timer-paused",
      actor: {
        source: "remote",
        actorName: "Оператор мобильного пульта",
        deviceId: "phone-device-001",
        deviceLabel: "iPhone · Safari",
      },
    });
  });

  it("returns an immediately started tournament to its original draft", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    const draft = useTournamentStore.getState().sessions[0];
    const firstRowSeconds = draft.settings.blindStructure.rows[0].duration * 60;

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    const started = useTournamentStore.getState().sessions[0];
    const startEvent = started.events.at(-1);
    if (startEvent?.type !== "tournament-started") {
      throw new Error("Событие запуска турнира не найдено.");
    }
    const originalEvents = [...started.events];
    const originalParticipants = [...started.participants];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, startEvent.id, NOW + 2),
    ).toBe(true);

    const restored = useTournamentStore.getState().sessions[0];
    expect(restored.status).toBe("draft");
    expect(restored.startedAt).toBeNull();
    expect(restored.completedAt).toBeNull();
    expect(restored.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: firstRowSeconds,
      isPaused: true,
      updatedAt: NOW + 2,
    });
    expect(restored.participants).toEqual(originalParticipants);
    expect(restored.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(restored.events.at(-1)).toMatchObject({
      type: "tournament-start-undone",
      undoesEventId: startEvent.id,
    });
    expect(useTournamentStore.getState().activeSessionId).toBe(sessionId);
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, startEvent.id, NOW + 3),
    ).toBe(false);
  });

  it("does not undo a tournament start after a later participant operation", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    const startEvent = useTournamentStore.getState().sessions[0].events.at(-1);
    if (startEvent?.type !== "tournament-started") {
      throw new Error("Событие запуска турнира не найдено.");
    }
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, participantId, 12_500, NOW + 2),
    ).toBe(true);

    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, startEvent.id, NOW + 3),
    ).toBe(false);
    const unchanged = useTournamentStore.getState().sessions[0];
    expect(unchanged.status).toBe("running");
    expect(unchanged.events).toEqual(eventsBeforeAttempt);
    expect(
      unchanged.participants.find((item) => item.id === participantId)
        ?.currentStack,
    ).toBe(12_500);
  });

  it("does not undo a tournament start after the first level expires", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    const firstRow =
      useTournamentStore.getState().sessions[0].settings.blindStructure.rows[0];
    if (!firstRow) throw new Error("У турнира отсутствует первый уровень.");

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    const startEvent = useTournamentStore.getState().sessions[0].events.at(-1);
    if (startEvent?.type !== "tournament-started") {
      throw new Error("Событие запуска турнира не найдено.");
    }

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(
          sessionId,
          startEvent.id,
          startEvent.occurredAt + firstRow.duration * 60_000 + 1_000,
        ),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].status).toBe("running");
  });

  it("undoes the latest tournament rename after the tournament starts", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    const initialName = useTournamentStore.getState().sessions[0].name;

    useTournamentStore
      .getState()
      .updateDraft(sessionId, { name: "Friday Poker Open" });
    const beforeStart = useTournamentStore.getState().sessions[0];
    const renameEvent = beforeStart.events.at(-1);
    if (renameEvent?.type !== "tournament-renamed") {
      throw new Error("Событие переименования турнира не найдено.");
    }
    const originalEvents = [...beforeStart.events];

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, renameEvent.id, NOW + 2),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.name).toBe(initialName);
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "tournament-rename-undone",
      previousName: "Friday Poker Open",
      name: initialName,
      undoesEventId: renameEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, renameEvent.id, NOW + 3),
    ).toBe(false);
  });

  it("does not undo an earlier tournament rename after a later rename", () => {
    const sessionId = createValidDraft();
    useTournamentStore
      .getState()
      .updateDraft(sessionId, { name: "Friday Poker A" });
    const firstRename = useTournamentStore.getState().sessions[0].events.at(-1);
    if (firstRename?.type !== "tournament-renamed") {
      throw new Error("Первое событие переименования турнира не найдено.");
    }
    useTournamentStore
      .getState()
      .updateDraft(sessionId, { name: "Friday Poker B" });

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, firstRename.id, NOW + 2),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].name).toBe(
      "Friday Poker B",
    );
  });

  it("undoes a draft participant rename after the tournament starts", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    useTournamentStore
      .getState()
      .updateDraftParticipant(sessionId, participantId, "Анна Иванова");

    const beforeStart = useTournamentStore.getState().sessions[0];
    const renameEvent = beforeStart.events.at(-1);
    if (renameEvent?.type !== "participant-renamed") {
      throw new Error("Событие переименования участника не найдено.");
    }
    const originalEvents = [...beforeStart.events];

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, renameEvent.id, NOW + 2),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(
      afterUndo.participants.find((item) => item.id === participantId)?.name,
    ).toBe("Анна");
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "participant-rename-undone",
      participantId,
      previousName: "Анна Иванова",
      name: "Анна",
      undoesEventId: renameEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, renameEvent.id, NOW + 3),
    ).toBe(false);
  });

  it("does not undo a participant rename after a later operation on that player", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    useTournamentStore
      .getState()
      .updateDraftParticipant(sessionId, participantId, "Анна Иванова");
    const renameEvent = useTournamentStore.getState().sessions[0].events.at(-1);
    if (renameEvent?.type !== "participant-renamed") {
      throw new Error("Событие переименования участника не найдено.");
    }

    useTournamentStore.getState().startTournament(sessionId, NOW + 1);
    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, participantId, 12_000, NOW + 2),
    ).toBe(true);

    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, renameEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.find((item) => item.id === participantId)
        ?.name,
    ).toBe("Анна Иванова");
  });

  it("undoes the latest stack correction by appending a compensating event", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, participantId, 12_500, NOW + 1),
    ).toBe(true);

    const beforeUndo = useTournamentStore.getState().sessions[0];
    const originalEvent = beforeUndo.events.at(-1);
    if (!originalEvent || originalEvent.type !== "participant-stack-updated") {
      throw new Error("Событие изменения стека не найдено.");
    }
    const originalEvents = [...beforeUndo.events];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, originalEvent.id, NOW + 2),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(
      afterUndo.participants.find((item) => item.id === participantId)
        ?.currentStack,
    ).toBe(10_000);
    expect(afterUndo.events).toHaveLength(originalEvents.length + 1);
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "participant-stack-updated",
      participantId,
      previousStack: 12_500,
      stack: 10_000,
      undoesEventId: originalEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, originalEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toHaveLength(
      originalEvents.length + 1,
    );
  });

  it("undoes the latest non-final elimination and restores the player to the active roster", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const vera = useTournamentStore
      .getState()
      .sessions[0].participants.find((item) => item.name === "Вера");
    if (!vera) throw new Error("Участник для теста не найден.");

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, vera.id, NOW + 1);

    const beforeUndo = useTournamentStore.getState().sessions[0];
    const eliminationEvent = beforeUndo.events.at(-1);
    if (eliminationEvent?.type !== "participant-eliminated") {
      throw new Error("Событие выбытия игрока не найдено.");
    }
    const originalEvents = [...beforeUndo.events];

    expect(eliminationEvent).toMatchObject({
      participantId: vera.id,
      levelNumber: 1,
      finishPlace: 3,
    });
    expect(
      beforeUndo.participants.find((item) => item.id === vera.id),
    ).toMatchObject({
      status: "eliminated",
      eliminatedAtLevel: 1,
      finishPlace: 3,
    });

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, eliminationEvent.id, NOW + 2),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(
      afterUndo.participants.find((item) => item.id === vera.id),
    ).toMatchObject({
      status: "active",
      eliminatedAtLevel: null,
      finishPlace: null,
    });
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "participant-elimination-undone",
      participantId: vera.id,
      participantName: "Вера",
      levelNumber: 1,
      finishPlace: 3,
      undoesEventId: eliminationEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, eliminationEvent.id, NOW + 3),
    ).toBe(false);
  });

  it("does not undo an elimination after a later elimination changes the placement sequence", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера", "Игорь"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participants = useTournamentStore.getState().sessions[0].participants;
    const vera = participants.find((item) => item.name === "Вера");
    const igor = participants.find((item) => item.name === "Игорь");
    if (!vera || !igor) throw new Error("Участники для теста не найдены.");

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, igor.id, NOW + 1);
    const eliminationEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (eliminationEvent?.type !== "participant-eliminated") {
      throw new Error("Событие выбытия игрока не найдено.");
    }

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, vera.id, NOW + 2);
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, eliminationEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.find((item) => item.id === igor.id),
    ).toMatchObject({
      status: "eliminated",
      finishPlace: 4,
    });
  });

  it("does not undo an elimination after a later late registration", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const vera = useTournamentStore
      .getState()
      .sessions[0].participants.find((item) => item.name === "Вера");
    if (!vera) throw new Error("Участник для теста не найден.");

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, vera.id, NOW + 1);
    const eliminationEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (eliminationEvent?.type !== "participant-eliminated") {
      throw new Error("Событие выбытия игрока не найдено.");
    }

    expect(
      useTournamentStore
        .getState()
        .registerLateParticipant(sessionId, "Григорий", NOW + 2),
    ).toBeTruthy();
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, eliminationEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.find((item) => item.id === vera.id),
    ).toMatchObject({
      status: "eliminated",
      finishPlace: 3,
    });
  });

  it("undoes a reinstatement and restores the exact previous finish places", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера", "Игорь"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participants = useTournamentStore.getState().sessions[0].participants;
    const vera = participants.find((item) => item.name === "Вера");
    const igor = participants.find((item) => item.name === "Игорь");
    if (!vera || !igor) throw new Error("Участники для теста не найдены.");

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, igor.id, NOW + 1);
    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, vera.id, NOW + 2);

    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.find((item) => item.id === vera.id)
        ?.finishPlace,
    ).toBe(3);

    useTournamentStore
      .getState()
      .reinstateParticipant(sessionId, igor.id, NOW + 3);

    const beforeUndo = useTournamentStore.getState().sessions[0];
    const reinstatementEvent = beforeUndo.events.at(-1);
    if (
      !reinstatementEvent ||
      reinstatementEvent.type !== "participant-reinstated"
    ) {
      throw new Error("Событие возвращения игрока не найдено.");
    }
    const originalEvents = [...beforeUndo.events];

    expect(reinstatementEvent).toMatchObject({
      previousEliminatedAtLevel: 1,
      previousFinishPlace: 4,
      shiftedPlacements: [{ participantId: vera.id, finishPlace: 3 }],
    });
    expect(
      beforeUndo.participants.find((item) => item.id === vera.id)?.finishPlace,
    ).toBe(4);

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, reinstatementEvent.id, NOW + 4),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.participants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: igor.id,
          status: "eliminated",
          eliminatedAtLevel: 1,
          finishPlace: 4,
        }),
        expect.objectContaining({
          id: vera.id,
          status: "eliminated",
          finishPlace: 3,
        }),
      ]),
    );
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "participant-reinstatement-undone",
      participantId: igor.id,
      previousEliminatedAtLevel: 1,
      previousFinishPlace: 4,
      shiftedPlacements: [{ participantId: vera.id, finishPlace: 3 }],
      undoesEventId: reinstatementEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, reinstatementEvent.id, NOW + 5),
    ).toBe(false);
  });

  it("does not undo a reinstatement after a later operation for an affected participant", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис", "Вера", "Игорь"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participants = useTournamentStore.getState().sessions[0].participants;
    const vera = participants.find((item) => item.name === "Вера");
    const igor = participants.find((item) => item.name === "Игорь");
    if (!vera || !igor) throw new Error("Участники для теста не найдены.");

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, igor.id, NOW + 1);
    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, vera.id, NOW + 2);
    useTournamentStore
      .getState()
      .reinstateParticipant(sessionId, igor.id, NOW + 3);

    const reinstatementEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (
      !reinstatementEvent ||
      reinstatementEvent.type !== "participant-reinstated"
    ) {
      throw new Error("Событие возвращения игрока не найдено.");
    }

    expect(
      useTournamentStore
        .getState()
        .setParticipantStack(sessionId, igor.id, 9_000, NOW + 4),
    ).toBe(true);
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, reinstatementEvent.id, NOW + 5),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore
        .getState()
        .sessions[0].participants.find((item) => item.id === igor.id),
    ).toMatchObject({
      status: "active",
      currentStack: 9_000,
      finishPlace: null,
    });
  });

  it("does not undo a stack correction after a later operation for that participant", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    useTournamentStore
      .getState()
      .setParticipantStack(sessionId, participantId, 12_500, NOW + 1);
    const targetEvent = useTournamentStore.getState().sessions[0].events.at(-1);
    if (!targetEvent || targetEvent.type !== "participant-stack-updated") {
      throw new Error("Событие изменения стека не найдено.");
    }

    expect(
      useTournamentStore
        .getState()
        .purchaseRebuy(sessionId, participantId, NOW + 2),
    ).toBeTruthy();
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, targetEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore.getState().sessions[0].participants[0].currentStack,
    ).toBe(22_500);
  });

  it("keeps draft history when participants are renamed or removed", () => {
    const sessionId = createValidDraft();
    const [anna, boris] =
      useTournamentStore.getState().sessions[0].participants;
    const initialEventCount =
      useTournamentStore.getState().sessions[0].events.length;

    useTournamentStore
      .getState()
      .updateDraftParticipant(sessionId, anna.id, "Анна Иванова");
    useTournamentStore.getState().removeDraftParticipant(sessionId, boris.id);

    const session = useTournamentStore.getState().sessions[0];
    expect(session.participants.map((participant) => participant.name)).toEqual(
      ["Анна Иванова"],
    );
    expect(session.events).toHaveLength(initialEventCount + 2);
    expect(session.events.slice(-2)).toMatchObject([
      {
        type: "participant-renamed",
        participantId: anna.id,
        previousName: "Анна",
        name: "Анна Иванова",
      },
      {
        type: "participant-removed",
        participantId: boris.id,
        participantName: "Борис",
      },
    ]);
    expect(session.events[1]).toMatchObject({
      type: "participant-registered",
      participantId: boris.id,
      participantName: "Борис",
    });
  });

  it("allows late registration through the break after the configured level", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    expect(
      useTournamentStore
        .getState()
        .registerLateParticipant(sessionId, "Вера", NOW + 1),
    ).toBeTruthy();

    useTournamentStore
      .getState()
      .setTournamentTimer(sessionId, { currentRowIndex: 3 }, NOW + 2);
    expect(
      useTournamentStore
        .getState()
        .registerLateParticipant(sessionId, "Григорий", NOW + 3),
    ).toBeNull();
  });

  it("compensates late registration received from the mobile remote", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);

    const result = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-register-late-001",
        { type: "participant.register-late", name: "Вера" },
        NOW + 1,
      );
    expect(result).toEqual({
      status: "applied",
      message: null,
      duplicate: false,
    });

    const beforeUndo = useTournamentStore.getState().sessions[0];
    const registrationEvent = beforeUndo.events.at(-1);
    if (registrationEvent?.type !== "participant-registered") {
      throw new Error("Событие удалённой поздней регистрации не найдено.");
    }
    expect(registrationEvent).toMatchObject({
      registrationSource: "late",
      participantName: "Вера",
      amount: 20,
      chips: 10_000,
    });

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, registrationEvent.id, NOW + 2),
    ).toBe(true);
    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.participants.map((item) => item.name)).toEqual([
      "Анна",
      "Борис",
    ]);
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "participant-registration-undone",
      participantName: "Вера",
      undoesEventId: registrationEvent.id,
    });
  });

  it("applies a remote rebuy once and returns the stored result on redelivery", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participant =
      useTournamentStore.getState().sessions[0].participants[0];
    const command: TournamentTvRemoteCommand = {
      type: "participant.rebuy",
      participantId: participant.id,
    };

    const first = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-rebuy-001",
        command,
        NOW + 1,
      );
    const duplicate = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-rebuy-001",
        command,
        NOW + 2,
      );

    const session = useTournamentStore.getState().sessions[0];
    const updatedParticipant = session.participants.find(
      (item) => item.id === participant.id,
    );

    expect(first).toEqual({
      status: "applied",
      message: null,
      duplicate: false,
    });
    expect(duplicate).toEqual({
      status: "applied",
      message: null,
      duplicate: true,
    });
    expect(updatedParticipant?.entries).toHaveLength(2);
    expect(updatedParticipant?.entries[1].kind).toBe("rebuy");
    expect(updatedParticipant?.currentStack).toBe(20_000);
    expect(
      session.events.filter((event) => event.type === "rebuy-purchased"),
    ).toHaveLength(1);
    expect(session.processedRemoteCommands).toEqual([
      {
        commandId: "remote-command-rebuy-001",
        status: "applied",
        message: null,
        processedAt: NOW + 1,
      },
    ]);
  });

  it("persists rejected remote commands so a retry cannot change its outcome", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participant =
      useTournamentStore.getState().sessions[0].participants[0];
    const command: TournamentTvRemoteCommand = {
      type: "participant.addon",
      participantId: participant.id,
    };

    const first = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-addon-001",
        command,
        NOW + 1,
      );
    const duplicate = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-addon-001",
        command,
        NOW + 2,
      );

    const session = useTournamentStore.getState().sessions[0];
    expect(first).toMatchObject({
      status: "rejected",
      message: "Аддон для этого игрока сейчас недоступен.",
      duplicate: false,
    });
    expect(duplicate).toEqual({ ...first, duplicate: true });
    expect(session.participants[0].entries).toHaveLength(1);
    expect(session.processedRemoteCommands).toHaveLength(1);
    expect(session.processedRemoteCommands?.[0].status).toBe("rejected");
  });

  it("undoes a manual next-level transition while the timer is paused", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 1);

    expect(useTournamentStore.getState().sessions[0].timer).toMatchObject({
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: true,
    });

    useTournamentStore.getState().advanceTournamentRow(sessionId, NOW + 2);
    const beforeUndo = useTournamentStore.getState().sessions[0];
    const transitionEvent = beforeUndo.events.at(-1);
    if (transitionEvent?.type !== "timer-level-changed") {
      throw new Error("Событие перехода уровня не найдено.");
    }
    const originalEvents = [...beforeUndo.events];

    expect(transitionEvent).toMatchObject({
      previousRowIndex: 0,
      rowIndex: 1,
      previousSecondsRemaining: 900,
      secondsRemaining: 900,
      source: "next",
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, transitionEvent.id, NOW + 3),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: true,
      updatedAt: NOW + 3,
    });
    expect(afterUndo.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "timer-level-changed",
      previousRowIndex: 1,
      rowIndex: 0,
      previousSecondsRemaining: 900,
      secondsRemaining: 900,
      source: "manual",
      undoesEventId: transitionEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, transitionEvent.id, NOW + 4),
    ).toBe(false);
  });

  it("undoes a manual timer adjustment while paused", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 1);
    useTournamentStore
      .getState()
      .setTournamentTimer(sessionId, { secondsRemaining: 300 }, NOW + 2);

    const beforeUndo = useTournamentStore.getState().sessions[0];
    const adjustmentEvent = beforeUndo.events.at(-1);
    if (adjustmentEvent?.type !== "timer-adjusted") {
      throw new Error("Событие корректировки времени не найдено.");
    }

    expect(adjustmentEvent).toMatchObject({
      rowIndex: 0,
      previousSecondsRemaining: 900,
      secondsRemaining: 300,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, adjustmentEvent.id, NOW + 3),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: true,
      updatedAt: NOW + 3,
    });
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "timer-adjusted",
      rowIndex: 0,
      previousSecondsRemaining: 300,
      secondsRemaining: 900,
      undoesEventId: adjustmentEvent.id,
    });
  });

  it("undoes a manual timer pause by resuming at the saved level and time", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 5_000);
    const pauseEvent = useTournamentStore.getState().sessions[0].events.at(-1);
    if (pauseEvent?.type !== "timer-paused") {
      throw new Error("Событие паузы таймера не найдено.");
    }
    expect(pauseEvent).toMatchObject({
      source: "manual",
      actor: { source: "app", actorName: "Организатор" },
      rowIndex: 0,
      secondsRemaining: 895,
    });

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, pauseEvent.id, NOW + 6_000),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 895,
      isPaused: false,
      updatedAt: NOW + 6_000,
    });
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "timer-resumed",
      source: "manual",
      rowIndex: 0,
      secondsRemaining: 895,
      undoesEventId: pauseEvent.id,
    });
  });

  it("undoes a manual timer resume by pausing with the current remaining time", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 5_000);
    useTournamentStore.getState().resumeTournament(sessionId, NOW + 10_000);
    const resumeEvent = useTournamentStore.getState().sessions[0].events.at(-1);
    if (resumeEvent?.type !== "timer-resumed") {
      throw new Error("Событие возобновления таймера не найдено.");
    }
    expect(resumeEvent).toMatchObject({
      source: "manual",
      rowIndex: 0,
      secondsRemaining: 895,
    });

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, resumeEvent.id, NOW + 13_000),
    ).toBe(true);

    const afterUndo = useTournamentStore.getState().sessions[0];
    expect(afterUndo.timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 892,
      isPaused: true,
      updatedAt: NOW + 13_000,
    });
    expect(afterUndo.events.at(-1)).toMatchObject({
      type: "timer-paused",
      source: "manual",
      rowIndex: 0,
      secondsRemaining: 892,
      undoesEventId: resumeEvent.id,
    });
  });

  it("does not undo remote timer pause commands", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const result = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-timer-pause-undo-001",
        { type: "timer.pause" },
        NOW + 5_000,
      );
    expect(result.status).toBe("applied");
    const remotePauseEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (remotePauseEvent?.type !== "timer-paused") {
      throw new Error("Удалённое событие паузы таймера не найдено.");
    }
    expect(remotePauseEvent.source).toBe("remote");
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, remotePauseEvent.id, NOW + 6_000),
    ).toBe(false);
  });

  it("does not undo a paused timer transition after a later timer operation", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 1);
    useTournamentStore.getState().advanceTournamentRow(sessionId, NOW + 2);
    const transitionEvent = useTournamentStore
      .getState()
      .sessions[0].events.at(-1);
    if (transitionEvent?.type !== "timer-level-changed") {
      throw new Error("Событие перехода уровня не найдено.");
    }

    useTournamentStore.getState().resumeTournament(sessionId, NOW + 3);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 4);
    const eventsBeforeAttempt = [
      ...useTournamentStore.getState().sessions[0].events,
    ];

    expect(useTournamentStore.getState().sessions[0].timer.isPaused).toBe(true);
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, transitionEvent.id, NOW + 5),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
    expect(
      useTournamentStore.getState().sessions[0].timer.currentRowIndex,
    ).toBe(1);
  });

  it("does not undo a remote timer level transition", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().pauseTournament(sessionId, NOW + 1);
    const result = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-timer-level-undo-001",
        { type: "timer.set-level", rowIndex: 2 },
        NOW + 2,
      );
    expect(result.status).toBe("applied");

    const session = useTournamentStore.getState().sessions[0];
    const remoteEvent = session.events.at(-1);
    if (remoteEvent?.type !== "timer-level-changed") {
      throw new Error("Событие удалённой смены уровня не найдено.");
    }
    expect(remoteEvent.source).toBe("remote");
    expect(session.timer.isPaused).toBe(true);
    const eventsBeforeAttempt = [...session.events];

    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, remoteEvent.id, NOW + 3),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].events).toEqual(
      eventsBeforeAttempt,
    );
  });

  it("applies remote timer commands using absolute blind-row indices", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);

    const selected = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-level-001",
        { type: "timer.set-level", rowIndex: 2 },
        NOW + 1,
      );
    expect(selected.status).toBe("applied");
    expect(useTournamentStore.getState().sessions[0].timer).toEqual({
      currentRowIndex: 2,
      secondsRemaining: 600,
      isPaused: false,
      updatedAt: NOW + 1,
    });

    const paused = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-pause-001",
        { type: "timer.pause" },
        NOW + 2,
      );
    expect(paused.status).toBe("applied");
    expect(useTournamentStore.getState().sessions[0].timer.isPaused).toBe(true);

    const resumed = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-resume-01",
        { type: "timer.resume" },
        NOW + 3,
      );
    expect(resumed.status).toBe("applied");
    expect(useTournamentStore.getState().sessions[0].timer.isPaused).toBe(
      false,
    );
  });

  it("records a remote timer operation only once when a command is redelivered", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const command: TournamentTvRemoteCommand = { type: "timer.pause" };

    const first = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-pause-001",
        command,
        NOW + 1_000,
      );
    const duplicate = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-pause-001",
        command,
        NOW + 2_000,
      );

    expect(first.status).toBe("applied");
    expect(duplicate.duplicate).toBe(true);
    expect(
      useTournamentStore
        .getState()
        .sessions[0].events.filter((event) => event.type === "timer-paused"),
    ).toHaveLength(1);
  });

  it("completes the tournament on a remote final elimination and deduplicates it", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participants = useTournamentStore.getState().sessions[0].participants;
    const command: TournamentTvRemoteCommand = {
      type: "participant.eliminate",
      participantId: participants[0].id,
    };

    const first = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-final-001",
        command,
        NOW + 1,
      );
    const duplicate = useTournamentStore
      .getState()
      .applyRemoteCommand(
        sessionId,
        "remote-command-final-001",
        command,
        NOW + 2,
      );

    const session = useTournamentStore.getState().sessions[0];
    expect(first.status).toBe("applied");
    expect(duplicate.duplicate).toBe(true);
    expect(session.status).toBe("completed");
    expect(session.timer.isPaused).toBe(true);
    expect(session.participants[0].finishPlace).toBe(2);
    expect(session.participants[1].finishPlace).toBe(1);
    expect(
      session.events.filter((event) => event.type === "participant-eliminated"),
    ).toHaveLength(1);
  });

  it("keeps finish places unique after a participant is reinstated", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().addDraftParticipant(sessionId, "Вера", NOW);
    useTournamentStore
      .getState()
      .addDraftParticipant(sessionId, "Григорий", NOW);
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const [first, second, third, fourth] =
      useTournamentStore.getState().sessions[0].participants;

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, first.id, NOW + 1);
    let session = useTournamentStore.getState().sessions[0];
    expect(session.status).toBe("running");
    expect(session.participants[0]).toMatchObject({
      status: "eliminated",
      finishPlace: 4,
      eliminatedAtLevel: 1,
    });

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, second.id, NOW + 2);
    session = useTournamentStore.getState().sessions[0];
    expect(session.participants[1]).toMatchObject({
      status: "eliminated",
      finishPlace: 3,
    });

    useTournamentStore
      .getState()
      .reinstateParticipant(sessionId, first.id, NOW + 3);
    session = useTournamentStore.getState().sessions[0];
    expect(session.participants[0]).toMatchObject({
      status: "active",
      finishPlace: null,
      eliminatedAtLevel: null,
    });
    expect(session.participants[1]).toMatchObject({
      status: "eliminated",
      finishPlace: 4,
    });

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, third.id, NOW + 4);
    session = useTournamentStore.getState().sessions[0];
    expect(session.participants[2]).toMatchObject({
      status: "eliminated",
      finishPlace: 3,
    });

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, first.id, NOW + 5);
    session = useTournamentStore.getState().sessions[0];
    expect(session).toMatchObject({
      status: "completed",
      completedAt: NOW + 5,
      timer: { isPaused: true },
    });
    expect(session.participants[0]).toMatchObject({
      status: "eliminated",
      finishPlace: 2,
    });
    expect(session.participants[1].finishPlace).toBe(4);
    expect(session.participants[2].finishPlace).toBe(3);
    expect(
      session.participants.find((participant) => participant.id === fourth.id),
    ).toMatchObject({
      status: "active",
      finishPlace: 1,
    });

    const finishPlaces = session.participants.map(
      (participant) => participant.finishPlace,
    );
    expect(new Set(finishPlaces).size).toBe(4);
    expect(finishPlaces.sort()).toEqual([1, 2, 3, 4]);
    expect(session.events.at(-1)?.type).toBe("tournament-completed");
  });

  it("settles the remaining players by ICM and records their payouts", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);

    expect(
      useTournamentStore
        .getState()
        .settleTournamentByIcm(sessionId, NOW + 5_000),
    ).toBe(true);

    const session = useTournamentStore.getState().sessions[0];
    expect(session.status).toBe("completed");
    expect(session.timer.isPaused).toBe(true);
    expect(session.completedAt).toBe(NOW + 5_000);
    expect(session.icmSettlement).toMatchObject({
      type: "icm",
      settledAt: NOW + 5_000,
      totalPayout: 40,
      payouts: [
        { participantId: session.participants[0].id, amount: 20 },
        { participantId: session.participants[1].id, amount: 20 },
      ],
    });
    expect(
      session.participants.every(
        (participant) =>
          participant.status === "eliminated" &&
          participant.finishPlace === null,
      ),
    ).toBe(true);
    expect(session.events.at(-1)?.type).toBe("tournament-completed");
    expect(
      useTournamentStore
        .getState()
        .settleTournamentByIcm(sessionId, NOW + 6_000),
    ).toBe(false);
  });

  it("settles ICM using balanced manual stack corrections and records their snapshots", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const sessionBefore = useTournamentStore.getState().sessions[0];
    const [anna, boris] = sessionBefore.participants;
    if (
      !anna ||
      !boris ||
      typeof anna.currentStack !== "number" ||
      typeof boris.currentStack !== "number"
    ) {
      throw new Error("Исходные стеки участников не найдены.");
    }

    const stackOverrides = [
      { participantId: anna.id, stack: anna.currentStack + 500 },
      { participantId: boris.id, stack: boris.currentStack - 500 },
    ];
    expect(stackOverrides.reduce((total, item) => total + item.stack, 0)).toBe(
      anna.currentStack + boris.currentStack,
    );

    expect(
      useTournamentStore
        .getState()
        .settleTournamentByIcm(sessionId, NOW + 5_000, stackOverrides),
    ).toBe(true);

    const session = useTournamentStore.getState().sessions[0];
    expect(session.status).toBe("completed");
    expect(
      session.participants.map((participant) => participant.currentStack),
    ).toEqual([anna.currentStack + 500, boris.currentStack - 500]);
    expect(session.icmSettlement?.stacks).toEqual(stackOverrides);
    const completionEvent = session.events.at(-1);
    expect(completionEvent).toMatchObject({
      type: "tournament-completed",
      method: "icm",
      stackChanges: [
        {
          participantId: anna.id,
          previousStack: anna.currentStack,
          stack: anna.currentStack + 500,
        },
        {
          participantId: boris.id,
          previousStack: boris.currentStack,
          stack: boris.currentStack - 500,
        },
      ],
    });
  });

  it("rejects ICM settlement when manual stack overrides do not conserve chips", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const session = useTournamentStore.getState().sessions[0];
    const [anna, boris] = session.participants;
    if (
      !anna ||
      !boris ||
      typeof anna.currentStack !== "number" ||
      typeof boris.currentStack !== "number"
    ) {
      throw new Error("Исходные стеки участников не найдены.");
    }

    expect(
      useTournamentStore
        .getState()
        .settleTournamentByIcm(sessionId, NOW + 5_000, [
          { participantId: anna.id, stack: anna.currentStack + 500 },
          { participantId: boris.id, stack: boris.currentStack },
        ]),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].status).toBe("running");
    expect(
      useTournamentStore.getState().sessions[0].icmSettlement,
    ).toBeUndefined();
  });

  it("does not settle an ICM deal while a remaining player has no current stack", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const participantId =
      useTournamentStore.getState().sessions[0].participants[0].id;

    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              participants: session.participants.map((participant) =>
                participant.id === participantId
                  ? { ...participant, currentStack: undefined }
                  : participant,
              ),
            }
          : session,
      ),
    }));

    expect(
      useTournamentStore
        .getState()
        .settleTournamentByIcm(sessionId, NOW + 5_000),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].status).toBe("running");
    expect(
      useTournamentStore.getState().sessions[0].icmSettlement,
    ).toBeUndefined();
  });

  it("recovers elapsed time across a level boundary and supports pause/resume", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore
      .getState()
      .setTournamentTimer(sessionId, { secondsRemaining: 5 }, NOW + 1_000);

    useTournamentStore.getState().restoreRunningSessions(NOW + 7_000);
    let timer = useTournamentStore.getState().sessions[0].timer;
    expect(timer).toEqual({
      currentRowIndex: 1,
      secondsRemaining: 899,
      isPaused: false,
      updatedAt: NOW + 7_000,
    });

    useTournamentStore.getState().pauseTournament(sessionId, NOW + 8_000);
    timer = useTournamentStore.getState().sessions[0].timer;
    expect(timer.isPaused).toBe(true);
    expect(timer.secondsRemaining).toBe(898);

    useTournamentStore.getState().resumeTournament(sessionId, NOW + 9_000);
    timer = useTournamentStore.getState().sessions[0].timer;
    expect(timer.isPaused).toBe(false);
    expect(timer.updatedAt).toBe(NOW + 9_000);

    const eventTypes = useTournamentStore
      .getState()
      .sessions[0].events.map((event) => event.type);
    expect(eventTypes).toContain("timer-adjusted");
    expect(eventTypes).toContain("timer-level-changed");
    expect(eventTypes).toContain("timer-paused");
    expect(eventTypes).toContain("timer-resumed");
  });

  it("catches up across multiple levels and a break after a long suspension", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const resumedAt = NOW + 40 * 60 * 1000 + 13 * 1000;
    useTournamentStore.getState().restoreRunningSessions(resumedAt);
    expect(useTournamentStore.getState().sessions[0].timer).toEqual({
      currentRowIndex: 3,
      secondsRemaining: 887,
      isPaused: false,
      updatedAt: resumedAt,
    });
  });

  it("moves back one row and restores its full duration", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    useTournamentStore.getState().advanceTournamentRow(sessionId, NOW + 1_000);
    useTournamentStore.getState().previousTournamentRow(sessionId, NOW + 2_000);
    expect(useTournamentStore.getState().sessions[0].timer).toEqual({
      currentRowIndex: 0,
      secondsRemaining: 900,
      isPaused: false,
      updatedAt: NOW + 2_000,
    });
    expect(
      useTournamentStore
        .getState()
        .sessions[0].events.filter(
          (event) => event.type === "timer-level-changed",
        ),
    ).toMatchObject([
      { previousRowIndex: 0, rowIndex: 1, source: "next" },
      { previousRowIndex: 1, rowIndex: 0, source: "previous" },
    ]);
  });

  it("does not complete a tournament while any participant place is undefined", () => {
    const sessionId = createValidDraft();
    useTournamentStore.getState().startTournament(sessionId, NOW);
    const [first] = useTournamentStore.getState().sessions[0].participants;

    expect(
      useTournamentStore.getState().completeTournament(sessionId, NOW + 1_000),
    ).toBe(false);
    expect(useTournamentStore.getState().sessions[0].status).toBe("running");

    useTournamentStore
      .getState()
      .eliminateParticipant(sessionId, first.id, NOW + 2_000);
    expect(useTournamentStore.getState().sessions[0].status).toBe("completed");

    useTournamentStore.getState().deleteSession(sessionId);
    expect(useTournamentStore.getState().sessions).toEqual([]);
    expect(useTournamentStore.getState().activeSessionId).toBeNull();
  });

  it("undoes automatic last-player completion and restores the final elimination", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);

    const beforeElimination = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);
    if (!beforeElimination) {
      throw new Error("Исходная сессия автоматического завершения не найдена.");
    }
    const eliminatedParticipant = beforeElimination.participants[0];

    expect(
      useTournamentStore
        .getState()
        .eliminateParticipant(sessionId, eliminatedParticipant.id, NOW + 1),
    ).toBe(true);

    const completed = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);
    if (!completed) {
      throw new Error("Автоматически завершённая сессия не найдена.");
    }

    const eliminationEvent = completed.events.at(-2);
    const completionEvent = completed.events.at(-1);
    if (
      eliminationEvent?.type !== "participant-eliminated" ||
      completionEvent?.type !== "tournament-completed" ||
      completionEvent.method !== "last-player"
    ) {
      throw new Error("События последнего выбытия не найдены.");
    }

    expect(completionEvent.completionSnapshot?.participants).toEqual(
      beforeElimination.participants,
    );
    expect(completionEvent.completionSnapshot?.timer).toMatchObject({
      currentRowIndex: beforeElimination.timer.currentRowIndex,
      secondsRemaining: beforeElimination.timer.secondsRemaining,
      isPaused: false,
      updatedAt: NOW,
    });

    const originalEvents = [...completed.events];
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, completionEvent.id, NOW + 2),
    ).toBe(true);

    const restored = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);
    expect(restored).toMatchObject({
      status: "running",
      completedAt: null,
      timer: {
        currentRowIndex: beforeElimination.timer.currentRowIndex,
        secondsRemaining: beforeElimination.timer.secondsRemaining,
        isPaused: false,
        updatedAt: NOW + 2,
      },
      participants: beforeElimination.participants,
    });
    expect(restored?.events.slice(0, originalEvents.length)).toEqual(
      originalEvents,
    );
    expect(restored?.events.at(-2)).toMatchObject({
      type: "tournament-completion-undone",
      method: "last-player",
      undoesEventId: completionEvent.id,
    });
    expect(restored?.events.at(-1)).toMatchObject({
      type: "participant-elimination-undone",
      participantId: eliminatedParticipant.id,
      undoesEventId: eliminationEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, completionEvent.id, NOW + 3),
    ).toBe(false);
  });

  it("captures mobile-pult attribution and snapshots for automatic final elimination", () => {
    const sessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    useTournamentStore.getState().startTournament(sessionId, NOW);

    const beforeElimination = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);
    if (!beforeElimination) {
      throw new Error("Сессия мобильного выбытия не найдена.");
    }
    const eliminatedParticipant = beforeElimination.participants[0];
    const actor = {
      actorName: "Оператор мобильного пульта",
      deviceId: "phone-device-final-001",
      deviceLabel: "iPhone · Safari",
    };

    const result = useTournamentStore.getState().applyRemoteCommand(
      sessionId,
      "remote-command-final-elimination-001",
      {
        type: "participant.eliminate",
        participantId: eliminatedParticipant.id,
      },
      NOW + 1,
      actor,
    );
    expect(result.status).toBe("applied");

    const completed = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === sessionId);
    if (!completed) {
      throw new Error("Автоматически завершённая удалённо сессия не найдена.");
    }
    const completionEvent = completed.events.at(-1);
    if (
      completionEvent?.type !== "tournament-completed" ||
      completionEvent.method !== "last-player"
    ) {
      throw new Error("Удалённое автоматическое завершение не записано.");
    }

    expect(completionEvent.actor).toMatchObject({
      source: "remote",
      actorName: actor.actorName,
      deviceId: actor.deviceId,
      deviceLabel: actor.deviceLabel,
    });
    expect(completionEvent.completionSnapshot?.participants).toEqual(
      beforeElimination.participants,
    );
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(sessionId, completionEvent.id, NOW + 2),
    ).toBe(true);
    expect(
      useTournamentStore
        .getState()
        .sessions.find((item) => item.id === sessionId),
    ).toMatchObject({
      status: "running",
      participants: beforeElimination.participants,
    });
  });

  it("undoes manual and ICM completion from snapshots but not legacy completion events", () => {
    const manualSessionId = createValidDraft(NOW, ["Анна", "Борис"]);
    useTournamentStore.getState().startTournament(manualSessionId, NOW);
    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === manualSessionId
          ? {
              ...session,
              participants: session.participants.map((participant, index) => ({
                ...participant,
                finishPlace: index + 1,
              })),
            }
          : session,
      ),
    }));
    const manualBeforeCompletion = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === manualSessionId);
    if (!manualBeforeCompletion) {
      throw new Error("Сессия ручного завершения не найдена.");
    }
    expect(
      useTournamentStore
        .getState()
        .completeTournament(manualSessionId, NOW + 1),
    ).toBe(true);
    let manualCompleted = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === manualSessionId);
    if (!manualCompleted) {
      throw new Error("Завершённая сессия ручного завершения не найдена.");
    }
    const manualCompletionEvent = manualCompleted.events.at(-1);
    if (
      manualCompletionEvent?.type !== "tournament-completed" ||
      manualCompletionEvent.method !== "manual"
    ) {
      throw new Error("Событие ручного завершения не найдено.");
    }
    expect(manualCompletionEvent.completionSnapshot?.participants).toEqual(
      manualBeforeCompletion.participants,
    );
    expect(manualCompletionEvent.completionSnapshot?.timer).toMatchObject({
      currentRowIndex: manualBeforeCompletion.timer.currentRowIndex,
      secondsRemaining: manualBeforeCompletion.timer.secondsRemaining,
      isPaused: false,
      updatedAt: NOW + 1,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(
          manualSessionId,
          manualCompletionEvent.id,
          NOW + 2,
        ),
    ).toBe(true);

    const manualAfterUndo = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === manualSessionId);
    expect(manualAfterUndo).toMatchObject({
      status: "running",
      completedAt: null,
      timer: {
        currentRowIndex: manualBeforeCompletion.timer.currentRowIndex,
        secondsRemaining: manualBeforeCompletion.timer.secondsRemaining,
        isPaused: false,
        updatedAt: NOW + 2,
      },
      participants: manualBeforeCompletion.participants,
    });
    expect(manualAfterUndo?.events.at(-1)).toMatchObject({
      type: "tournament-completion-undone",
      method: "manual",
      undoesEventId: manualCompletionEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(
          manualSessionId,
          manualCompletionEvent.id,
          NOW + 3,
        ),
    ).toBe(false);

    const icmSessionId = createValidDraft(NOW + 10, ["Анна", "Борис"]);
    useTournamentStore.getState().startTournament(icmSessionId, NOW + 10);
    const icmBeforeCompletion = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === icmSessionId);
    if (!icmBeforeCompletion) throw new Error("Сессия ICM не найдена.");
    expect(
      useTournamentStore
        .getState()
        .settleTournamentByIcm(icmSessionId, NOW + 11),
    ).toBe(true);
    let icmCompleted = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === icmSessionId);
    if (!icmCompleted) throw new Error("Завершённая сессия ICM не найдена.");
    const icmCompletionEvent = icmCompleted.events.at(-1);
    if (
      icmCompletionEvent?.type !== "tournament-completed" ||
      icmCompletionEvent.method !== "icm"
    ) {
      throw new Error("Событие завершения ICM не найдено.");
    }
    expect(icmCompletionEvent.completionSnapshot?.participants).toEqual(
      icmBeforeCompletion.participants,
    );
    expect(icmCompletionEvent.completionSnapshot?.icmSettlement).toBeNull();
    expect(icmCompleted.icmSettlement?.settledAt).toBe(NOW + 11);
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(icmSessionId, icmCompletionEvent.id, NOW + 12),
    ).toBe(true);

    const icmAfterUndo = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === icmSessionId);
    expect(icmAfterUndo).toMatchObject({
      status: "running",
      completedAt: null,
      timer: {
        currentRowIndex: icmBeforeCompletion.timer.currentRowIndex,
        secondsRemaining: icmBeforeCompletion.timer.secondsRemaining,
        isPaused: false,
        updatedAt: NOW + 12,
      },
      participants: icmBeforeCompletion.participants,
    });
    expect(icmAfterUndo?.icmSettlement).toBeUndefined();
    expect(icmAfterUndo?.events.at(-1)).toMatchObject({
      type: "tournament-completion-undone",
      method: "icm",
      undoesEventId: icmCompletionEvent.id,
    });
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(icmSessionId, icmCompletionEvent.id, NOW + 13),
    ).toBe(false);

    const legacySessionId = createValidDraft(NOW + 20, ["Анна", "Борис"]);
    useTournamentStore.getState().startTournament(legacySessionId, NOW + 20);
    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === legacySessionId
          ? {
              ...session,
              participants: session.participants.map((participant, index) => ({
                ...participant,
                finishPlace: index + 1,
              })),
            }
          : session,
      ),
    }));
    expect(
      useTournamentStore
        .getState()
        .completeTournament(legacySessionId, NOW + 21),
    ).toBe(true);
    const legacyCompletionEvent = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === legacySessionId)
      ?.events.at(-1);
    if (
      legacyCompletionEvent?.type !== "tournament-completed" ||
      legacyCompletionEvent.method !== "manual"
    ) {
      throw new Error(
        "Событие ручного завершения для legacy-теста не найдено.",
      );
    }
    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === legacySessionId
          ? {
              ...session,
              events: session.events.map((event) =>
                event.id === legacyCompletionEvent.id &&
                event.type === "tournament-completed"
                  ? { ...event, completionSnapshot: undefined }
                  : event,
              ),
            }
          : session,
      ),
    }));
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(
          legacySessionId,
          legacyCompletionEvent.id,
          NOW + 22,
        ),
    ).toBe(false);

    const laterEventSessionId = createValidDraft(NOW + 30, ["Анна", "Борис"]);
    useTournamentStore
      .getState()
      .startTournament(laterEventSessionId, NOW + 30);
    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === laterEventSessionId
          ? {
              ...session,
              participants: session.participants.map((participant, index) => ({
                ...participant,
                finishPlace: index + 1,
              })),
            }
          : session,
      ),
    }));
    expect(
      useTournamentStore
        .getState()
        .completeTournament(laterEventSessionId, NOW + 31),
    ).toBe(true);
    const laterCompletionEvent = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === laterEventSessionId)
      ?.events.at(-1);
    if (laterCompletionEvent?.type !== "tournament-completed") {
      throw new Error("Событие завершения для проверки истории не найдено.");
    }
    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === laterEventSessionId
          ? {
              ...session,
              events: [
                ...session.events,
                {
                  id: "event-after-tournament-completion",
                  type: "timer-finished",
                  occurredAt: NOW + 32,
                  rowIndex: 0,
                },
              ],
            }
          : session,
      ),
    }));
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(
          laterEventSessionId,
          laterCompletionEvent.id,
          NOW + 33,
        ),
    ).toBe(false);

    const automaticSessionId = createValidDraft(NOW + 40, ["Анна", "Борис"]);
    useTournamentStore.getState().startTournament(automaticSessionId, NOW + 40);
    const [first] =
      useTournamentStore
        .getState()
        .sessions.find((item) => item.id === automaticSessionId)
        ?.participants ?? [];
    if (!first)
      throw new Error("Участник автоматического завершения не найден.");
    useTournamentStore
      .getState()
      .eliminateParticipant(automaticSessionId, first.id, NOW + 41);
    const automaticCompleted = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === automaticSessionId);
    if (!automaticCompleted) {
      throw new Error("Сессия автоматического завершения не найдена.");
    }
    const automaticCompletionEvent = automaticCompleted.events.at(-1);
    if (
      automaticCompletionEvent?.type !== "tournament-completed" ||
      automaticCompletionEvent.method !== "last-player"
    ) {
      throw new Error("Событие автоматического завершения не найдено.");
    }
    useTournamentStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === automaticSessionId
          ? {
              ...session,
              events: session.events.map((event) =>
                event.id === automaticCompletionEvent.id &&
                event.type === "tournament-completed"
                  ? { ...event, completionSnapshot: undefined }
                  : event,
              ),
            }
          : session,
      ),
    }));
    const legacyAutomaticSession = useTournamentStore
      .getState()
      .sessions.find((item) => item.id === automaticSessionId);
    if (!legacyAutomaticSession) {
      throw new Error("Старая автоматическая сессия не найдена.");
    }
    const automaticEventsBeforeAttempt = [...legacyAutomaticSession.events];
    expect(
      useTournamentStore
        .getState()
        .undoTournamentEvent(
          automaticSessionId,
          automaticCompletionEvent.id,
          NOW + 42,
        ),
    ).toBe(false);
    expect(
      useTournamentStore
        .getState()
        .sessions.find((item) => item.id === automaticSessionId)?.events,
    ).toEqual(automaticEventsBeforeAttempt);
  });
});
