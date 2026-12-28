import { describe, expect, it } from "vitest";
import { defaultHorsePresets } from "@/db/horsePresets";
import {
  createHorseTournamentSettings,
  getHorseTournamentLevelRowIndex,
} from "@/lib/horseTournament";

describe("createHorseTournamentSettings", () => {
  it("creates fixed-limit rows with Big Bet twice the Small Bet and inserts only configured breaks", () => {
    const config = {
      ...defaultHorsePresets[0].config,
      smallBetLevels: [2, 4, 8, 16, 32],
      breakEveryLevels: 2,
      breakDurationMinutes: 7,
    };

    const rows = createHorseTournamentSettings(config).blindStructure.rows;

    expect(rows.map((row) => row.isBreak)).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
      false,
    ]);
    expect(
      rows
        .filter((row) => !row.isBreak)
        .map((row) => [row.sb, row.bb, row.ante]),
    ).toEqual([
      [2, 4, 0],
      [4, 8, 0],
      [8, 16, 0],
      [16, 32, 0],
      [32, 64, 0],
    ]);
    expect(
      rows.filter((row) => row.isBreak).map((row) => row.duration),
    ).toEqual([7, 7]);
  });

  it("clamps registration and rebuy level limits to a short custom ladder", () => {
    const config = {
      ...defaultHorsePresets[0].config,
      smallBetLevels: [2, 4],
      breakEveryLevels: 1,
    };

    const settings = createHorseTournamentSettings(config);

    expect(settings.rebuy.availableThroughLevel).toBe(2);
    expect(settings.lateRegistration.availableThroughLevel).toBe(2);
    expect(settings.addon.availableDuringBreakAfterLevel).toBe(1);
  });

  it("keeps add-on disabled when the ladder has no break and clamps all limits", () => {
    const settings = createHorseTournamentSettings({
      ...defaultHorsePresets[0].config,
      smallBetLevels: [2, 4, 8],
      breakEveryLevels: 0,
    });

    expect(settings.rebuy.availableThroughLevel).toBe(3);
    expect(settings.lateRegistration.availableThroughLevel).toBe(3);
    expect(settings.addon.availableDuringBreakAfterLevel).toBeNull();
  });

  it("maps current level and break positions to the matching tournament row", () => {
    const rows = createHorseTournamentSettings({
      ...defaultHorsePresets[0].config,
      smallBetLevels: [2, 4, 8],
      breakEveryLevels: 1,
    }).blindStructure.rows;

    expect(getHorseTournamentLevelRowIndex(rows, 0, false)).toBe(0);
    expect(getHorseTournamentLevelRowIndex(rows, 0, true)).toBe(1);
    expect(getHorseTournamentLevelRowIndex(rows, 1, false)).toBe(2);
    expect(getHorseTournamentLevelRowIndex(rows, 1, true)).toBe(3);
  });
});
