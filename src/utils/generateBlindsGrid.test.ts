import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_BLIND_LADDERS,
  STANDARD_BLIND_LADDER,
} from "@/db/blindLadders";
import { defaultPresets } from "@/db/presets";
import {
  DEFAULT_BLIND_GENERATION_RULE,
  type TournamentConfig,
  type TournamentRow,
} from "@/types/poker";
import calcSbFromBb from "./calcSbFromBb";
import generateBlindsGrid, {
  BIG_BLINDS_ARRAY,
  getNearestStandardBigBlind,
  getNextStandardBigBlind,
  getPreviousStandardBigBlind,
  getStandardBigBlindAt,
  isStandardBigBlind,
} from "./generateBlindsGrid";

function createConfig(
  overrides: Partial<TournamentConfig> = {},
): TournamentConfig {
  return {
    startBB: 2,
    levelDuration: 15,
    useAnte: false,
    anteMode: "standard",
    anteStartBB: 200,
    breakEvery: 4,
    breakDuration: 10,
    warningTime: 30,
    ...overrides,
  };
}

function getGameLevels(rows: TournamentRow[]): TournamentRow[] {
  return rows.filter((row) => !row.isBreak);
}

describe("blind ladder data", () => {
  it("stores the built-in standard ladder as relative steps", () => {
    expect(BUILT_IN_BLIND_LADDERS).toContain(STANDARD_BLIND_LADDER);
    expect(STANDARD_BLIND_LADDER.referenceBB).toBe(2);
    expect(
      STANDARD_BLIND_LADDER.steps.map(
        (step) => step * STANDARD_BLIND_LADDER.referenceBB,
      ),
    ).toEqual([
      2, 5, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 250, 300, 400, 500, 600,
      800, 1000, 1200, 1400, 1600, 2000, 2500, 3000, 4000, 5000, 6000, 8000,
      10000, 12000, 15000, 20000, 25000, 30000, 40000, 50000, 60000, 80000,
      100000, 120000, 150000, 200000, 300000, 400000, 500000, 600000, 800000,
      1000000,
    ]);
  });
});

describe("standard big blind ladder", () => {
  it("is strictly increasing and includes 30, 60 and 80 BB", () => {
    expect(
      BIG_BLINDS_ARRAY.every(
        (value, index) => index === 0 || value > BIG_BLINDS_ARRAY[index - 1],
      ),
    ).toBe(true);

    expect(BIG_BLINDS_ARRAY).toContain(30);
    expect(BIG_BLINDS_ARRAY).toContain(60);
    expect(BIG_BLINDS_ARRAY).toContain(80);
  });

  it("identifies standard values and finds neighboring values", () => {
    expect(isStandardBigBlind(2)).toBe(true);
    expect(isStandardBigBlind(5)).toBe(true);
    expect(isStandardBigBlind(3)).toBe(false);

    expect(getNextStandardBigBlind(2)).toBe(5);
    expect(getNextStandardBigBlind(3)).toBe(5);
    expect(getNextStandardBigBlind(5)).toBe(10);

    expect(getPreviousStandardBigBlind(2)).toBe(2);
    expect(getPreviousStandardBigBlind(3)).toBe(2);
    expect(getPreviousStandardBigBlind(5)).toBe(2);
  });

  it("selects the nearest standard value and keeps the lower value on a tie", () => {
    expect(getNearestStandardBigBlind(3)).toBe(2);
    expect(getNearestStandardBigBlind(4)).toBe(5);
    expect(getNearestStandardBigBlind(3.5)).toBe(2);
  });

  it("continues the ladder beyond the explicitly listed values", () => {
    expect(getStandardBigBlindAt(BIG_BLINDS_ARRAY.length)).toBe(1_500_000);
    expect(getNextStandardBigBlind(1_000_000)).toBe(1_500_000);
  });
});

describe("small blind calculation", () => {
  it("uses 2 for a big blind of 5 and half for other values", () => {
    expect(calcSbFromBb(2)).toBe(1);
    expect(calcSbFromBb(3)).toBe(1.5);
    expect(calcSbFromBb(5)).toBe(2);
    expect(calcSbFromBb(10)).toBe(5);
  });
});

describe("generateBlindsGrid", () => {
  it("starts at the first standard big blind not lower than the configured value", () => {
    const { tempGrid } = generateBlindsGrid(createConfig({ startBB: 3 }));
    const levels = getGameLevels(tempGrid);

    expect(levels.slice(0, 3).map((row) => row.bb)).toEqual([5, 10, 20]);
    expect(levels[0].sb).toBe(2);
  });

  it("keeps a custom starting big blind exactly and continues with the standard ladder", () => {
    const { tempGrid } = generateBlindsGrid(createConfig({ startBB: 3 }), true);
    const levels = getGameLevels(tempGrid);

    expect(levels.slice(0, 3).map((row) => row.bb)).toEqual([3, 5, 10]);
    expect(levels.slice(0, 3).map((row) => row.sb)).toEqual([1.5, 2, 5]);
  });

  it("does not duplicate the custom starting value when it is already standard", () => {
    const { tempGrid } = generateBlindsGrid(createConfig({ startBB: 5 }), true);
    const levels = getGameLevels(tempGrid);

    expect(levels.slice(0, 3).map((row) => row.bb)).toEqual([5, 10, 20]);
    expect(levels[0].sb).toBe(2);
  });

  it("continues at the next standard value when the custom start is between ladder values", () => {
    const { tempGrid } = generateBlindsGrid(createConfig({ startBB: 6 }), true);
    const levels = getGameLevels(tempGrid);

    expect(levels.slice(0, 2).map((row) => row.bb)).toEqual([6, 10]);
    expect(levels[0].sb).toBe(3);
  });

  it("calculates standard ante from the configured threshold", () => {
    const { tempGrid } = generateBlindsGrid(
      createConfig({
        useAnte: true,
        anteMode: "standard",
        anteStartBB: 5,
      }),
    );
    const levels = getGameLevels(tempGrid);

    expect(levels.slice(0, 4).map((row) => row.ante)).toEqual([0, 1, 1, 2]);
  });

  it("sets BB Ante equal to the current big blind after the threshold", () => {
    const { tempGrid } = generateBlindsGrid(
      createConfig({
        startBB: 2,
        useAnte: true,
        anteMode: "bb",
        anteStartBB: 5,
      }),
    );
    const levels = getGameLevels(tempGrid);

    expect(levels.slice(0, 3).map((row) => row.ante)).toEqual([0, 5, 10]);
  });

  it("inserts breaks after the configured number of game levels and includes them in total time", () => {
    const levelDuration = 12;
    const breakDuration = 7;
    const breakEvery = 2;
    const { tempGrid, totalMinutes } = generateBlindsGrid(
      createConfig({ levelDuration, breakDuration, breakEvery }),
    );
    const levels = getGameLevels(tempGrid);
    const breaks = tempGrid.filter((row) => row.isBreak);
    const expectedLevelCount = DEFAULT_BLIND_GENERATION_RULE.levelCount;
    const expectedBreakCount = Math.floor(expectedLevelCount / breakEvery);

    expect(levels).toHaveLength(expectedLevelCount);
    expect(breaks).toHaveLength(expectedBreakCount);
    expect(tempGrid[2].isBreak).toBe(true);
    expect(breaks[0].duration).toBe(breakDuration);
    expect(levels.slice(0, 4).map((row) => row.levelNum)).toEqual([1, 2, 3, 4]);
    expect(totalMinutes).toBe(
      expectedLevelCount * levelDuration + expectedBreakCount * breakDuration,
    );
  });
});

describe("rule-based blind generation", () => {
  const baseRule = {
    mode: "standard" as const,
    levelCount: 4,
    value: 50,
    roundTo: 1,
  };
  it("supports fixed increments with denomination rounding", () => {
    const result = generateBlindsGrid(createConfig({ breakEvery: 0 }), true, {
      ...baseRule,
      mode: "increment",
      value: 7,
      roundTo: 5,
    });
    expect(getGameLevels(result.tempGrid).map((row) => row.bb)).toEqual([
      2, 10, 15, 20,
    ]);
  });
  it("supports percentage and multiplier growth", () => {
    const percentage = generateBlindsGrid(
      createConfig({ breakEvery: 0 }),
      true,
      { ...baseRule, mode: "percentage", value: 50 },
    );
    const multiplier = generateBlindsGrid(
      createConfig({ breakEvery: 0 }),
      true,
      { ...baseRule, mode: "multiplier", value: 2 },
    );
    expect(getGameLevels(percentage.tempGrid).map((row) => row.bb)).toEqual([
      2, 3, 5, 8,
    ]);
    expect(getGameLevels(multiplier.tempGrid).map((row) => row.bb)).toEqual([
      2, 4, 8, 16,
    ]);
  });
  it("respects the requested number of levels and permits disabling breaks", () => {
    const result = generateBlindsGrid(createConfig({ breakEvery: 0 }), true, {
      ...baseRule,
      mode: "increment",
      value: 2,
    });
    expect(getGameLevels(result.tempGrid)).toHaveLength(4);
    expect(result.tempGrid.every((row) => !row.isBreak)).toBe(true);
  });
});

describe("built-in preset compatibility", () => {
  const expectedGridHashes: Record<string, string> = {
    regular: "2c9c6cc7893a495a1267494550cac68e4661b09eb66b68476d0a78f89a1b936f",
    turbo: "2e3e70910435b77b4a5c64ca136aa04ffb22f0c6cfd42aa9659f342c3c3e2759",
    hyper: "56d84c47c2c86103e457154ac7d959436991354fbf3ca03d33e45c2ff6cd1cb9",
    "hyper-turbo":
      "8560a9b81971322904c339cd28454969ddd6960f5a48dac653edd4a5bc9832e3",
    "demo-test":
      "c7286cc13efc154fa2a25d473f1bbc0ed01c19903b418ceb02b43566a6ce66f1",
  };

  it.each(defaultPresets)(
    "preserves the full generated grid for the $id preset",
    (preset) => {
      const { tempGrid } = generateBlindsGrid(preset.config);
      const hash = createHash("sha256")
        .update(JSON.stringify(tempGrid))
        .digest("hex");

      expect(hash).toBe(expectedGridHashes[preset.id]);
    },
  );
});
