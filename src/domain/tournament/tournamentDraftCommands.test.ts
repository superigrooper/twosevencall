import { describe, expect, it } from "vitest";
import { applyTournamentDraftCommand } from "@/domain/tournament/tournamentDraftCommands";
import { createTournamentDraftSession } from "@/domain/tournament/tournamentDraftFactory";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { normalizeTournamentSettings } from "@/store/migrateTournamentStore";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

const NOW = 1_767_000_000_000;
const ACTOR: TournamentEventActor = {
  source: "app",
  actorName: "Tournament host",
  deviceId: "local-host",
  deviceLabel: "Local manager",
};

function createHarness() {
  let nextId = 0;
  const createId = (prefix: string) => `${prefix}-${++nextId}`;
  const settings = createDefaultTournamentSettings();
  const session = createTournamentDraftSession(
    {
      name: "Friday tournament",
      settings,
      players: ["Anna", "Boris"],
    },
    { now: NOW, createId, actor: ACTOR },
  );

  return { session, settings, createId };
}

function apply(
  session: ReturnType<typeof createHarness>["session"],
  command: Parameters<typeof applyTournamentDraftCommand>[0]["command"],
  createId: (prefix: string) => string,
) {
  return applyTournamentDraftCommand({
    session,
    command,
    occurredAt: NOW + 100,
    actor: ACTOR,
    createId,
    normalizeSettings: normalizeTournamentSettings,
  });
}

describe("applyTournamentDraftCommand", () => {
  it("updates draft name and validated settings without changing existing buy-ins", () => {
    const { session, settings, createId } = createHarness();
    const updatedSettings = {
      ...settings,
      buyIn: { price: 25, startingStack: 12_000 },
    };

    const result = apply(
      session,
      {
        type: "tournament.draft.update",
        name: "Saturday tournament",
        settings: updatedSettings,
      },
      createId,
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.session).toMatchObject({
      name: "Saturday tournament",
      settings: { buyIn: { price: 25, startingStack: 12_000 } },
      participants: [
        {
          name: "Anna",
          entries: [
            {
              amount: settings.buyIn.price,
              chips: settings.buyIn.startingStack,
            },
          ],
        },
        {
          name: "Boris",
          entries: [
            {
              amount: settings.buyIn.price,
              chips: settings.buyIn.startingStack,
            },
          ],
        },
      ],
      events: [
        ...session.events,
        {
          type: "tournament-renamed",
          previousName: "Friday tournament",
          name: "Saturday tournament",
          occurredAt: NOW + 100,
          actor: ACTOR,
        },
      ],
      updatedAt: NOW + 100,
    });
    expect(session.name).toBe("Friday tournament");
    expect(session.settings.buyIn).toEqual(settings.buyIn);
  });

  it("rejects malformed settings without mutating the draft", () => {
    const { session, createId } = createHarness();

    const result = apply(
      session,
      {
        type: "tournament.draft.update",
        settings: { buyIn: { price: -1 } },
      },
      createId,
    );

    expect(result).toMatchObject({
      status: "rejected",
      session,
      message: "Настройки структуры, взносов или выплат не прошли проверку.",
    });
  });

  it("adds a player using the current buy-in settings and records the ledger event", () => {
    const { session, settings, createId } = createHarness();

    const result = apply(
      session,
      { type: "participant.draft.add", name: "  Clara  " },
      createId,
    );

    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.participantId).toBeTruthy();
    expect(result.session.participants.at(-1)).toMatchObject({
      id: result.participantId,
      name: "Clara",
      status: "active",
      currentStack: settings.buyIn.startingStack,
      entries: [
        {
          kind: "buy-in",
          amount: settings.buyIn.price,
          chips: settings.buyIn.startingStack,
          levelNumber: null,
          createdAt: NOW + 100,
        },
      ],
    });
    expect(result.session.events.at(-1)).toMatchObject({
      type: "participant-registered",
      participantId: result.participantId,
      participantName: "Clara",
      registrationSource: "draft",
      actor: ACTOR,
    });
    expect(session.participants).toHaveLength(2);
  });

  it("renames, removes and restores a draft player while preserving roster order and ledger", () => {
    const { session, createId } = createHarness();
    const originalParticipant = session.participants[0];

    const renamed = apply(
      session,
      {
        type: "participant.draft.rename",
        participantId: originalParticipant.id,
        name: "  Anna P.  ",
      },
      createId,
    );
    expect(renamed.status).toBe("applied");
    if (renamed.status !== "applied") return;
    expect(renamed.session.participants[0].name).toBe("Anna P.");

    const removed = apply(
      renamed.session,
      {
        type: "participant.draft.remove",
        participantId: originalParticipant.id,
      },
      createId,
    );
    expect(removed.status).toBe("applied");
    if (removed.status !== "applied") return;
    expect(removed.session.participants.map((item) => item.name)).toEqual([
      "Boris",
    ]);

    const removalEvent = removed.session.events.at(-1);
    expect(removalEvent?.type).toBe("participant-removed");
    if (removalEvent?.type !== "participant-removed") return;

    const restored = apply(
      removed.session,
      {
        type: "participant.draft.restore-removal",
        eventId: removalEvent.id,
      },
      createId,
    );
    expect(restored.status).toBe("applied");
    if (restored.status !== "applied") return;

    expect(restored.session.participants.map((item) => item.name)).toEqual([
      "Anna P.",
      "Boris",
    ]);
    expect(restored.session.participants[0]).toMatchObject({
      id: originalParticipant.id,
      currentStack: originalParticipant.currentStack,
      entries: originalParticipant.entries,
    });
    expect(restored.session.events.at(-1)).toMatchObject({
      type: "participant-removal-undone",
      participantId: originalParticipant.id,
      undoesEventId: removalEvent.id,
      actor: ACTOR,
    });
  });

  it("rejects draft editing after tournament start", () => {
    const { session, createId } = createHarness();
    const runningSession = { ...session, status: "running" as const };

    const result = apply(
      runningSession,
      { type: "participant.draft.add", name: "Clara" },
      createId,
    );

    expect(result).toMatchObject({
      status: "rejected",
      session: runningSession,
      message: "Редактировать можно только черновик турнира.",
    });
  });
});
