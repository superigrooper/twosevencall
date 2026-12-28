import { HORSE_SMALL_BET_LEVELS } from "@/db/horseMode";
import type { HorsePreset } from "@/types/horse";

function levelsFrom(start: number): number[] {
  return HORSE_SMALL_BET_LEVELS.filter((level) => level >= start);
}

export const defaultHorsePresets: HorsePreset[] = [
  {
    id: "regular",
    name: "Регулярный",
    description: "Плавное повышение лимитов с перерывом после двух уровней.",
    config: {
      cashSmallBet: 2,
      playersCount: 4,
      bringInPercent: 50,
      cyclesPerBlindLevel: 1,
      breakEveryLevels: 2,
      breakDurationMinutes: 5,
      smallBetLevels: levelsFrom(2),
    },
  },
  {
    id: "turbo",
    name: "Турбо",
    description: "Более быстрый рост лимитов.",
    config: {
      cashSmallBet: 2,
      playersCount: 4,
      bringInPercent: 50,
      cyclesPerBlindLevel: 1,
      breakEveryLevels: 3,
      breakDurationMinutes: 5,
      smallBetLevels: levelsFrom(10),
    },
  },
  {
    id: "hyper",
    name: "Гипер",
    description: "Старт с повышенного Small Bet.",
    config: {
      cashSmallBet: 2,
      playersCount: 4,
      bringInPercent: 50,
      cyclesPerBlindLevel: 1,
      breakEveryLevels: 3,
      breakDurationMinutes: 5,
      smallBetLevels: levelsFrom(50),
    },
  },
  {
    id: "hyper-turbo",
    name: "Гипер-турбо",
    description: "Высокий стартовый Small Bet и короткая структура.",
    config: {
      cashSmallBet: 2,
      playersCount: 4,
      bringInPercent: 50,
      cyclesPerBlindLevel: 1,
      breakEveryLevels: 3,
      breakDurationMinutes: 5,
      smallBetLevels: levelsFrom(100),
    },
  },
];

export function getHorsePreset(presetId: string): HorsePreset | undefined {
  return defaultHorsePresets.find((preset) => preset.id === presetId);
}
