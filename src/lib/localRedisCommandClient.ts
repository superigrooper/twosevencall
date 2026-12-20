import { createClient } from "@redis/client";
import type { UpstashRedisCommandPart } from "@/lib/upstashRedisRestClient";

export class LocalRedisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalRedisError";
  }
}

export interface LocalRedisConnection {
  readonly isOpen: boolean;
  readonly isReady: boolean;
  connect(): Promise<unknown>;
  sendCommand(args: string[]): Promise<unknown>;
}

type NodeRedisClient = ReturnType<typeof createClient>;

const runtimeGlobal = globalThis as typeof globalThis & {
  __tournamentTvLocalRedisClient?: NodeRedisClient;
};

const connectionPromises = new WeakMap<
  LocalRedisConnection,
  Promise<unknown>
>();

function resolveLocalRedisUrl(): string {
  const configuredUrl = process.env.TOURNAMENT_TV_REDIS_URL?.trim();
  const value = configuredUrl || "redis://127.0.0.1:6379";

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new LocalRedisError("The local Redis URL is invalid.");
  }

  if (
    (url.protocol !== "redis:" && url.protocol !== "rediss:") ||
    url.search ||
    url.hash
  ) {
    throw new LocalRedisError(
      "The local Redis URL must use redis:// or rediss:// without query parameters.",
    );
  }

  return url.toString();
}

function getLocalRedisClient(): NodeRedisClient {
  if (runtimeGlobal.__tournamentTvLocalRedisClient) {
    return runtimeGlobal.__tournamentTvLocalRedisClient;
  }

  const client = createClient({
    url: resolveLocalRedisUrl(),
    socket: {
      connectTimeout: 1_500,
      reconnectStrategy: (retries) => (retries === 0 ? 150 : false),
    },
  });

  client.on("error", (error) => {
    console.error("[tournament-tv] Local Redis client error", {
      errorType: error.name || "Error",
    });
  });

  runtimeGlobal.__tournamentTvLocalRedisClient = client;
  return client;
}

async function ensureConnected(client: LocalRedisConnection): Promise<void> {
  if (client.isReady) return;

  const pendingConnection = connectionPromises.get(client);
  if (pendingConnection) {
    await pendingConnection;
    return;
  }

  // An open socket may be reconnecting. node-redis queues commands while it
  // reconnects, so do not call connect() again for an already-open client.
  if (client.isOpen) return;

  const connection = client.connect();
  connectionPromises.set(client, connection);

  try {
    await connection;
  } finally {
    connectionPromises.delete(client);
  }
}

/**
 * Adapts the local node-redis TCP client to the command interface already used
 * by the tournament TV repository. A shared client is cached across requests
 * and Next.js development hot reloads.
 */
export class LocalRedisCommandClient {
  constructor(
    private readonly client: LocalRedisConnection = getLocalRedisClient(),
  ) {}

  async command<Result = unknown>(
    parts: readonly UpstashRedisCommandPart[],
  ): Promise<Result> {
    if (
      parts.length === 0 ||
      !parts.every(
        (part) =>
          typeof part === "string" ||
          (typeof part === "number" && Number.isFinite(part)),
      )
    ) {
      throw new LocalRedisError("Redis command arguments are invalid.");
    }

    try {
      await ensureConnected(this.client);
    } catch {
      throw new LocalRedisError(
        "Local Redis is unavailable. Start it with docker compose up -d tournament-tv-redis.",
      );
    }

    try {
      return (await this.client.sendCommand(parts.map(String))) as Result;
    } catch {
      throw new LocalRedisError("Local Redis command failed.");
    }
  }
}

export function createLocalRedisCommandClientFromEnv(): LocalRedisCommandClient {
  return new LocalRedisCommandClient();
}
