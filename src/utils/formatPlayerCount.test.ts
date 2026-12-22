import { describe, expect, it } from "vitest";
import formatPlayerCount from "./formatPlayerCount";

describe("formatPlayerCount", () => {
  it.each<[number, string]>([
    [0, "0 игроков"],
    [1, "1 игрок"],
    [2, "2 игрока"],
    [4, "4 игрока"],
    [5, "5 игроков"],
    [11, "11 игроков"],
    [14, "14 игроков"],
    [21, "21 игрок"],
    [22, "22 игрока"],
    [25, "25 игроков"],
    [101, "101 игрок"],
    [114, "114 игроков"],
  ])("formats %i with the correct Russian noun", (count, expected) => {
    expect(formatPlayerCount(count)).toBe(expected);
  });
});
