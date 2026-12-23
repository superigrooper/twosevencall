import { describe, expect, it } from "vitest";
import {
  createSavedPlayerEntries,
  parseSavedPlayerLists,
  parseSavedPlayerListsWithStatus,
} from "@/lib/savedPlayerLists";

describe("saved player lists", () => {
  it("parses lists created by the former registration page", () => {
    const lists = parseSavedPlayerLists(
      JSON.stringify([
        {
          id: "list-current",
          name: "Пятничная игра",
          players: [
            { id: "player-1", name: " Анна " },
            { id: "player-2", name: "Борис" },
          ],
          updatedAt: 123,
        },
        {
          id: "list-legacy",
          name: "Старый формат",
          playerNames: ["Вера", " Григорий "],
        },
      ]),
    );

    expect(lists).toHaveLength(2);
    expect(lists[0]).toMatchObject({
      id: "list-current",
      name: "Пятничная игра",
      updatedAt: 123,
      players: [
        { id: "player-1", name: "Анна" },
        { id: "player-2", name: "Борис" },
      ],
    });
    expect(lists[1].players.map((player) => player.name)).toEqual([
      "Вера",
      "Григорий",
    ]);
  });

  it("ignores malformed and empty lists", () => {
    const lists = parseSavedPlayerLists(
      JSON.stringify([
        null,
        { id: "missing-name", players: [{ name: "Анна" }] },
        { id: "empty", name: "Пустой", players: [" ", null] },
        { id: "valid", name: "Состав", players: ["Борис"] },
      ]),
    );

    expect(lists).toHaveLength(1);
    expect(lists[0].name).toBe("Состав");
    expect(lists[0].players[0].name).toBe("Борис");
  });

  it("reports skipped malformed entries while keeping valid lists", () => {
    const raw = JSON.stringify([
      {
        id: "valid",
        name: "Пятничная игра",
        players: [{ id: "player-1", name: "Анна" }],
        updatedAt: 123,
      },
      null,
      {
        id: "partial",
        name: "Неполный список",
        players: [{ id: "player-2", name: "Борис" }, { name: 7 }],
      },
    ]);

    const parsed = parseSavedPlayerListsWithStatus(raw);

    expect(parsed.hasInvalidEntries).toBe(true);
    expect(parsed.lists).toHaveLength(2);
    expect(parsed.lists[0].name).toBe("Пятничная игра");
    expect(parsed.lists[1].players.map((player) => player.name)).toEqual([
      "Борис",
    ]);
  });

  it("treats a non-array JSON value as invalid saved-list data", () => {
    expect(
      parseSavedPlayerListsWithStatus(JSON.stringify({ lists: [] })),
    ).toEqual({ lists: [], hasInvalidEntries: true });
  });

  it("accepts a complete legacy list without marking it as corrupted", () => {
    const parsed = parseSavedPlayerListsWithStatus(
      JSON.stringify([
        {
          id: "legacy",
          name: "Старый формат",
          playerNames: ["Анна", "Борис"],
        },
      ]),
    );

    expect(parsed.hasInvalidEntries).toBe(false);
    expect(parsed.lists[0].players.map((player) => player.name)).toEqual([
      "Анна",
      "Борис",
    ]);
  });

  it("trims player names and excludes empty entries when saving", () => {
    expect(
      createSavedPlayerEntries([" Анна ", "", "  ", "Борис"]).map(
        (player) => player.name,
      ),
    ).toEqual(["Анна", "Борис"]);
  });
});
