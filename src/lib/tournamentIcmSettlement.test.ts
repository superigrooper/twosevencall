import { describe, expect, it } from "vitest";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { getTournamentIcmSettlementPreview } from "@/lib/tournamentIcmSettlement";
import type {
  TournamentParticipant,
  TournamentSession,
  TournamentSettings,
} from "@/types/tournament";

const NOW = 1_800_000_000_000;

function createParticipant(
  id: string,
  amount: number,
  stack: number | undefined,
  finishPlace: number | null = null,
): TournamentParticipant {
  return {
    id,
    name: `Игрок ${id}`,
    status: finishPlace === null ? "active" : "eliminated",
    entries: [
      {
        id: `entry-${id}`,
        kind: "buy-in",
        amount,
        chips: 10_000,
        levelNumber: null,
        createdAt: NOW,
      },
    ],
    currentStack: stack,
    registeredAt: NOW,
    eliminatedAtLevel: finishPlace === null ? null : 1,
    finishPlace,
  };
}

function createSession(
  participants: TournamentParticipant[],
  payouts: Array<{ place: number; percentage: number }>,
): TournamentSession {
  const defaults = createDefaultTournamentSettings();
  const settings: TournamentSettings = {
    ...defaults,
    payouts: { profile: "custom", auto: false, rows: payouts },
  };

  return {
    format: "raise-up-tournament-session",
    schemaVersion: 1,
    id: "icm-session",
    templateId: null,
    name: "ICM test",
    status: "running",
    settings,
    participants,
    timer: {
      currentRowIndex: 0,
      secondsRemaining: 600,
      isPaused: false,
      updatedAt: NOW,
    },
    events: [],
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: NOW,
    completedAt: null,
  };
}

describe("getTournamentIcmSettlementPreview", () => {
  it("uses only the remaining prize places after previous eliminations", () => {
    const session = createSession(
      [
        createParticipant("a", 100, 8_000),
        createParticipant("b", 100, 5_000),
        createParticipant("c", 100, 3_000),
        createParticipant("d", 100, undefined, 3),
      ],
      [
        { place: 1, percentage: 50 },
        { place: 2, percentage: 30 },
        { place: 3, percentage: 20 },
      ],
    );

    const preview = getTournamentIcmSettlementPreview(session);

    expect(preview.error).toBeNull();
    expect(preview.totalPayout).toBe(320);
    expect(preview.rows).toHaveLength(3);
    expect(preview.rows[0].icmEquity).toBeCloseTo(141.1188811189, 9);
    expect(preview.rows[1].icmEquity).toBeCloseTo(108.6538461538, 9);
    expect(preview.rows[2].icmEquity).toBeCloseTo(70.2272727273, 9);
    expect(preview.rows.map((row) => row.payout)).toEqual([141, 109, 70]);
    expect(preview.rows.reduce((total, row) => total + row.payout, 0)).toBe(
      320,
    );
  });

  it("rounds whole-unit ICM payments without losing any of the prize pool", () => {
    const session = createSession(
      [
        createParticipant("a", 34, 10_000),
        createParticipant("b", 34, 10_000),
        createParticipant("c", 33, 10_000),
      ],
      [
        { place: 1, percentage: 70 },
        { place: 2, percentage: 30 },
      ],
    );

    const preview = getTournamentIcmSettlementPreview(session);

    expect(preview.error).toBeNull();
    expect(preview.totalPayout).toBe(101);
    expect(preview.rows.map((row) => row.payout)).toEqual([34, 34, 33]);
    expect(preview.rows.reduce((total, row) => total + row.payout, 0)).toBe(
      preview.totalPayout,
    );
  });

  it("uses manually corrected stacks when their total remains unchanged", () => {
    const session = createSession(
      [
        createParticipant("a", 100, 8_000),
        createParticipant("b", 100, 5_000),
        createParticipant("c", 100, 3_000),
      ],
      [
        { place: 1, percentage: 70 },
        { place: 2, percentage: 30 },
      ],
    );

    const preview = getTournamentIcmSettlementPreview(session, [
      { participantId: "a", stack: 7_000 },
      { participantId: "b", stack: 6_000 },
      { participantId: "c", stack: 3_000 },
    ]);

    expect(preview.error).toBeNull();
    expect(preview.rows.map((row) => row.stack)).toEqual([
      7_000,
      6_000,
      3_000,
    ]);
    expect(preview.rows.reduce((total, row) => total + row.stack, 0)).toBe(
      16_000,
    );
  });

  it("rejects manual ICM stacks that change the total chips in play", () => {
    const session = createSession(
      [
        createParticipant("a", 100, 8_000),
        createParticipant("b", 100, 5_000),
        createParticipant("c", 100, 3_000),
      ],
      [
        { place: 1, percentage: 70 },
        { place: 2, percentage: 30 },
      ],
    );

    const preview = getTournamentIcmSettlementPreview(session, [
      { participantId: "a", stack: 7_000 },
      { participantId: "b", stack: 5_000 },
      { participantId: "c", stack: 3_000 },
    ]);

    expect(preview.rows).toEqual([]);
    expect(preview.error).toContain("должна оставаться равной 16000");
  });

  it("requires a positive current stack for every remaining player", () => {
    const session = createSession(
      [
        createParticipant("a", 100, 10_000),
        createParticipant("b", 100, undefined),
      ],
      [
        { place: 1, percentage: 70 },
        { place: 2, percentage: 30 },
      ],
    );

    const preview = getTournamentIcmSettlementPreview(session);

    expect(preview.rows).toEqual([]);
    expect(preview.error).toContain("Игрок b");
  });
});
