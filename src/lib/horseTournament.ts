import { getPayoutRows } from "@/lib/tournamentPayouts";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { DEFAULT_BLIND_GENERATION_RULE } from "@/types/poker";
import type { HorseConfig } from "@/types/horse";
import type { TournamentRow } from "@/types/poker";
import type { TournamentSettings } from "@/types/tournament";
import { createStructureSpecFromLegacy } from "@/utils/structureSpec";

/**
 * Maps the HORSE Small Bet ladder to the shared tournament session model.
 * In fixed-limit games Big Bet is always exactly twice Small Bet.
 */
export function createHorseTournamentSettings(
  horseConfig: HorseConfig,
  existingSettings?: TournamentSettings,
): TournamentSettings {
  const defaults = createDefaultTournamentSettings();
  const settings = existingSettings ?? defaults;
  const smallBetLevels = horseConfig.smallBetLevels;
  const levelDuration = settings.blindStructure.config.levelDuration;
  const rows: TournamentRow[] = [];

  smallBetLevels.forEach((smallBet, index) => {
    const levelNumber = index + 1;
    rows.push({
      isBreak: false,
      levelNum: levelNumber,
      labelText: `Уровень ${levelNumber}`,
      sb: smallBet,
      bb: smallBet * 2,
      ante: 0,
      duration: levelDuration,
    });

    if (
      horseConfig.breakEveryLevels > 0 &&
      levelNumber < smallBetLevels.length &&
      levelNumber % horseConfig.breakEveryLevels === 0
    ) {
      rows.push({
        isBreak: true,
        levelNum: "—",
        labelText: "Перерыв",
        sb: "—",
        bb: "—",
        ante: "—",
        duration: horseConfig.breakDurationMinutes,
      });
    }
  });

  const breakLevels = rows.flatMap((row, index, currentRows) => {
    if (!row.isBreak) return [];
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      const previousRow = currentRows[cursor];
      if (!previousRow.isBreak && typeof previousRow.levelNum === "number") {
        return [previousRow.levelNum];
      }
    }
    return [];
  });
  const normalizeLevelLimit = (limit: number | null) =>
    limit === null
      ? null
      : Math.min(Math.max(1, limit), Math.max(1, smallBetLevels.length));
  const addonBreakLevel =
    settings.addon.availableDuringBreakAfterLevel !== null &&
    breakLevels.includes(settings.addon.availableDuringBreakAfterLevel)
      ? settings.addon.availableDuringBreakAfterLevel
      : (breakLevels[0] ?? null);
  const config = {
    ...settings.blindStructure.config,
    startBB: (smallBetLevels[0] ?? 2) * 2,
    useAnte: false,
    breakEvery: horseConfig.breakEveryLevels,
    breakDuration: horseConfig.breakDurationMinutes,
  };
  const generationRule = {
    ...DEFAULT_BLIND_GENERATION_RULE,
    levelCount: smallBetLevels.length,
  };
  const spec = createStructureSpecFromLegacy({
    config,
    customBlindValues: true,
    generationRule,
    rows,
  });

  return {
    ...settings,
    rebuy: {
      ...settings.rebuy,
      availableThroughLevel: normalizeLevelLimit(
        settings.rebuy.availableThroughLevel,
      ),
    },
    addon: {
      ...settings.addon,
      availableDuringBreakAfterLevel: addonBreakLevel,
    },
    lateRegistration: {
      ...settings.lateRegistration,
      availableThroughLevel: normalizeLevelLimit(
        settings.lateRegistration.availableThroughLevel,
      ),
    },
    blindStructure: {
      ...settings.blindStructure,
      config,
      customBlindValues: true,
      generationRule,
      spec,
      rows,
    },
    payouts: {
      ...settings.payouts,
      profile: "home",
      auto: true,
      rows: getPayoutRows(2, "home"),
    },
  };
}

export function getHorseTournamentLevelRowIndex(
  rows: TournamentRow[],
  levelIndex: number,
  isOnBreak: boolean,
): number {
  const levelNumber = levelIndex + 1;
  const levelRowIndex = rows.findIndex(
    (row) => !row.isBreak && row.levelNum === levelNumber,
  );

  if (levelRowIndex < 0 || !isOnBreak) return levelRowIndex;

  const breakRowIndex = rows.findIndex(
    (row, index) => index > levelRowIndex && row.isBreak,
  );
  return breakRowIndex >= 0 ? breakRowIndex : levelRowIndex;
}
