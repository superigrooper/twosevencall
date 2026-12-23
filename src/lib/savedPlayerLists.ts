export interface SavedPlayerEntry {
  id: string;
  name: string;
}

export interface SavedPlayerList {
  id: string;
  name: string;
  players: SavedPlayerEntry[];
  updatedAt: number;
}

export interface ParsedSavedPlayerLists {
  lists: SavedPlayerList[];
  hasInvalidEntries: boolean;
}

export const SAVED_PLAYER_LISTS_STORAGE_KEY = "raise-up-saved-player-lists-v1";

export function createSavedPlayerId(prefix = "saved-player"): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createSavedPlayerEntries(names: string[]): SavedPlayerEntry[] {
  return names
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ id: createSavedPlayerId(), name }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads current and legacy lists while reporting any data that was skipped.
 * Callers can preserve the original JSON before persisting the normalized result.
 */
export function parseSavedPlayerListsWithStatus(
  raw: string,
): ParsedSavedPlayerLists {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    return { lists: [], hasInvalidEntries: true };
  }

  let hasInvalidEntries = false;
  const lists = parsed.flatMap((item): SavedPlayerList[] => {
    if (!isRecord(item)) {
      hasInvalidEntries = true;
      return [];
    }

    const rawPlayers = Array.isArray(item.players)
      ? item.players
      : Array.isArray(item.playerNames)
        ? item.playerNames
        : null;
    if (!rawPlayers) {
      hasInvalidEntries = true;
      return [];
    }

    const players = rawPlayers.flatMap((entry): SavedPlayerEntry[] => {
      if (typeof entry === "string" && entry.trim()) {
        return [{ id: createSavedPlayerId(), name: entry.trim() }];
      }
      if (!isRecord(entry)) {
        hasInvalidEntries = true;
        return [];
      }

      if (typeof entry.name !== "string" || !entry.name.trim()) {
        hasInvalidEntries = true;
        return [];
      }

      return [
        {
          id:
            typeof entry.id === "string"
              ? entry.id
              : createSavedPlayerId(),
          name: entry.name.trim(),
        },
      ];
    });

    if (
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      players.length === 0
    ) {
      hasInvalidEntries = true;
      return [];
    }

    if (
      item.updatedAt !== undefined &&
      (typeof item.updatedAt !== "number" || !Number.isFinite(item.updatedAt))
    ) {
      hasInvalidEntries = true;
    }

    return [
      {
        id: item.id,
        name: item.name.trim(),
        players,
        updatedAt:
          typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt)
            ? item.updatedAt
            : Date.now(),
      },
    ];
  });

  return { lists, hasInvalidEntries };
}

/** Reads both the current saved-list format and the legacy playerNames format. */
export function parseSavedPlayerLists(raw: string): SavedPlayerList[] {
  return parseSavedPlayerListsWithStatus(raw).lists;
}
