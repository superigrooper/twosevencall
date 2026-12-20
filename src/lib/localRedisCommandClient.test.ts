import { describe, expect, it, vi } from "vitest";
import {
  LocalRedisCommandClient,
  type LocalRedisConnection,
  LocalRedisError,
} from "@/lib/localRedisCommandClient";

function createConnection(options?: {
  connectError?: Error;
  commandError?: Error;
  initiallyReady?: boolean;
}) {
  let isOpen = options?.initiallyReady ?? false;
  let isReady = options?.initiallyReady ?? false;

  const connection: LocalRedisConnection = {
    get isOpen() {
      return isOpen;
    },
    get isReady() {
      return isReady;
    },
    connect: vi.fn(async () => {
      if (options?.connectError) throw options.connectError;
      isOpen = true;
      isReady = true;
    }),
    sendCommand: vi.fn(async (args: string[]) => {
      if (options?.commandError) throw options.commandError;
      return args[0] === "PING" ? "PONG" : "OK";
    }),
  };

  return { connection };
}

describe("LocalRedisCommandClient", () => {
  it("connects lazily and sends Redis command parts as strings", async () => {
    const { connection } = createConnection();
    const client = new LocalRedisCommandClient(connection);

    await expect(client.command(["PING"])).resolves.toBe("PONG");
    await expect(client.command(["SET", "key", 42, "EX", 60])).resolves.toBe(
      "OK",
    );

    expect(connection.connect).toHaveBeenCalledOnce();
    expect(connection.sendCommand).toHaveBeenNthCalledWith(1, ["PING"]);
    expect(connection.sendCommand).toHaveBeenNthCalledWith(2, [
      "SET",
      "key",
      "42",
      "EX",
      "60",
    ]);
  });

  it("shares the first connection attempt across concurrent commands", async () => {
    const { connection } = createConnection();
    const client = new LocalRedisCommandClient(connection);

    await expect(
      Promise.all([client.command(["PING"]), client.command(["PING"])]),
    ).resolves.toEqual(["PONG", "PONG"]);

    expect(connection.connect).toHaveBeenCalledOnce();
    expect(connection.sendCommand).toHaveBeenCalledTimes(2);
  });

  it("does not reconnect an already-ready client", async () => {
    const { connection } = createConnection({ initiallyReady: true });
    const client = new LocalRedisCommandClient(connection);

    await expect(client.command(["PING"])).resolves.toBe("PONG");

    expect(connection.connect).not.toHaveBeenCalled();
  });

  it("rejects malformed command arguments before connecting", async () => {
    const { connection } = createConnection();
    const client = new LocalRedisCommandClient(connection);

    await expect(client.command([])).rejects.toBeInstanceOf(LocalRedisError);
    await expect(
      client.command(["SET", "key", Number.NaN]),
    ).rejects.toBeInstanceOf(LocalRedisError);

    expect(connection.connect).not.toHaveBeenCalled();
    expect(connection.sendCommand).not.toHaveBeenCalled();
  });

  it("sanitizes connection failures", async () => {
    const { connection } = createConnection({
      connectError: new Error("private redis credential"),
    });
    const client = new LocalRedisCommandClient(connection);

    const error = await client
      .command(["PING"])
      .catch((value: unknown) => value);

    expect(error).toBeInstanceOf(LocalRedisError);
    expect((error as Error).message).toBe(
      "Local Redis is unavailable. Start it with docker compose up -d tournament-tv-redis.",
    );
    expect((error as Error).message).not.toContain("private redis credential");
  });

  it("sanitizes command failures", async () => {
    const { connection } = createConnection({
      commandError: new Error("private redis payload"),
      initiallyReady: true,
    });
    const client = new LocalRedisCommandClient(connection);

    await expect(client.command(["PING"])).rejects.toThrow(
      "Local Redis command failed.",
    );
  });
});
