import { describe, expect, it } from "vitest";
import {
  calculateBringInAmount,
  generateHorseSmallBetLevels,
  getStandardHorseSmallBetLevels,
  HORSE_DISCIPLINES,
  HORSE_MAX_GENERATED_LEVELS,
  isBringInDiscipline,
} from "./horseMode";

describe("HORSE discipline definitions", () => {
  it("keeps the canonical H.O.R.S.E. order", () => {
    expect(HORSE_DISCIPLINES.map((discipline) => discipline.id)).toEqual([
      "holdem",
      "omahaHiLo",
      "razz",
      "stud",
      "studHiLo",
    ]);
    expect(HORSE_DISCIPLINES.map((discipline) => discipline.letter)).toEqual([
      "H",
      "O",
      "R",
      "S",
      "E",
    ]);
  });

  it.each([
    ["holdem", false],
    ["omahaHiLo", false],
    ["razz", true],
    ["stud", true],
    ["studHiLo", true],
  ] as const)(
    "identifies whether %s requires Bring-in",
    (discipline, expected) => {
      expect(isBringInDiscipline(discipline)).toBe(expected);
    },
  );
});

describe("getStandardHorseSmallBetLevels", () => {
  it("starts with the exact custom value and continues with higher standard levels", () => {
    expect(getStandardHorseSmallBetLevels(7).slice(0, 5)).toEqual([
      7, 10, 20, 30, 40,
    ]);
  });

  it("keeps a custom value above the standard ladder as the only level", () => {
    expect(getStandardHorseSmallBetLevels(1_000_001)).toEqual([1_000_001]);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER])(
    "rejects an unsafe or non-positive starting value (%s)",
    (startSmallBet) => {
      expect(getStandardHorseSmallBetLevels(startSmallBet)).toEqual([]);
    },
  );
});

describe("generateHorseSmallBetLevels", () => {
  it("generates a standard progression from an exact custom starting value", () => {
    expect(generateHorseSmallBetLevels(6, 4, "standard")).toEqual([
      6, 10, 20, 30,
    ]);
  });

  it("returns null when the requested standard ladder is too short", () => {
    expect(generateHorseSmallBetLevels(1_000_001, 2, "standard")).toBeNull();
  });

  it("generates a fixed-step progression", () => {
    expect(generateHorseSmallBetLevels(4, 4, "step", 2)).toEqual([4, 6, 8, 10]);
  });

  it("uses a step of one by default", () => {
    expect(generateHorseSmallBetLevels(4, 3, "step")).toEqual([4, 5, 6]);
  });

  it.each([
    [0, 1, "standard", 1],
    [-1, 1, "standard", 1],
    [1.5, 1, "standard", 1],
    [1, 0, "standard", 1],
    [1, HORSE_MAX_GENERATED_LEVELS + 1, "step", 1],
    [1, 1.5, "step", 1],
    [1, 2, "step", 0],
    [1, 2, "step", 1.5],
  ] as const)(
    "rejects invalid generation parameters (%s, %s, %s, %s)",
    (start, count, mode, step) => {
      expect(generateHorseSmallBetLevels(start, count, mode, step)).toBeNull();
    },
  );

  it("rejects a progression whose generated value or Big Bet is unsafe", () => {
    expect(
      generateHorseSmallBetLevels(4_503_599_627_370_495, 2, "step", 1),
    ).toBeNull();
  });
});

describe("calculateBringInAmount", () => {
  it("calculates and rounds a percentage of Small Bet", () => {
    expect(calculateBringInAmount(7, 40)).toBe(3);
  });

  it("floors fractional Small Bet and percentage values", () => {
    expect(calculateBringInAmount(10.9, 50.9)).toBe(5);
  });

  it("clamps the percentage to the range from 1 to 99", () => {
    expect(calculateBringInAmount(100, 0)).toBe(1);
    expect(calculateBringInAmount(100, 100)).toBe(99);
  });

  it("keeps Bring-in below Small Bet when the rounded amount reaches it", () => {
    expect(calculateBringInAmount(5, 99)).toBe(4);
  });

  it("returns at least one for zero, negative or minimal Small Bet", () => {
    expect(calculateBringInAmount(0, 40)).toBe(1);
    expect(calculateBringInAmount(-5, 40)).toBe(1);
    expect(calculateBringInAmount(1, 40)).toBe(1);
  });
});
