import type { TournamentTvServerSnapshot } from "@/lib/tournamentTvRepository";

export const TOURNAMENT_TV_VIEWER_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

const DATABASE_NAME = "twosevencall-tv-viewer";
const DATABASE_VERSION = 1;
const SNAPSHOT_STORE = "snapshots";

export interface TournamentTvViewerCacheEntry {
  schemaVersion: 1;
  streamId: string;
  savedAt: number;
  serverOffset: number;
  lastHeartbeatAt: number;
  snapshot: TournamentTvServerSnapshot;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable."));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) {
        database.createObjectStore(SNAPSHOT_STORE, { keyPath: "streamId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("IndexedDB upgrade is blocked."));
  });
}

function isCacheEntry(value: unknown): value is TournamentTvViewerCacheEntry {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.schemaVersion === 1 &&
    typeof candidate.streamId === "string" &&
    typeof candidate.savedAt === "number" &&
    Number.isFinite(candidate.savedAt) &&
    typeof candidate.serverOffset === "number" &&
    Number.isFinite(candidate.serverOffset) &&
    typeof candidate.lastHeartbeatAt === "number" &&
    Number.isFinite(candidate.lastHeartbeatAt) &&
    typeof candidate.snapshot === "object" &&
    candidate.snapshot !== null
  );
}

export async function readTournamentTvViewerSnapshot(
  streamId: string,
  now = Date.now(),
): Promise<TournamentTvViewerCacheEntry | null> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch {
    return null;
  }

  return new Promise((resolve) => {
    const transaction = database.transaction(SNAPSHOT_STORE, "readonly");
    const request = transaction.objectStore(SNAPSHOT_STORE).get(streamId);
    let result: TournamentTvViewerCacheEntry | null = null;

    request.onsuccess = () => {
      const candidate: unknown = request.result;
      if (!isCacheEntry(candidate) || candidate.streamId !== streamId) return;
      if (
        candidate.savedAt > now ||
        now - candidate.savedAt > TOURNAMENT_TV_VIEWER_CACHE_MAX_AGE_MS
      ) {
        return;
      }
      result = candidate;
    };

    transaction.oncomplete = () => {
      database.close();
      resolve(result);
      if (!result) {
        void deleteTournamentTvViewerSnapshot(streamId);
      }
    };
    transaction.onerror = () => {
      database.close();
      resolve(null);
    };
    transaction.onabort = () => {
      database.close();
      resolve(null);
    };
  });
}

export async function writeTournamentTvViewerSnapshot(
  entry: TournamentTvViewerCacheEntry,
): Promise<void> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch {
    return;
  }

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(SNAPSHOT_STORE, "readwrite");
    transaction.objectStore(SNAPSHOT_STORE).put(entry);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      resolve();
    };
    transaction.onabort = () => {
      database.close();
      resolve();
    };
  });
}

export async function deleteTournamentTvViewerSnapshot(
  streamId: string,
): Promise<void> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch {
    return;
  }

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(SNAPSHOT_STORE, "readwrite");
    transaction.objectStore(SNAPSHOT_STORE).delete(streamId);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      resolve();
    };
    transaction.onabort = () => {
      database.close();
      resolve();
    };
  });
}
