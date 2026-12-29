import { describe, expect, it, vi } from "vitest";
import { InMemoryTournamentRevisionPublisher } from "@/server/infrastructure/memory/inMemoryTournamentRevisionPublisher";

describe("InMemoryTournamentRevisionPublisher", () => {
  it("notifies current subscribers and stops after unsubscribe", async () => {
    const publisher = new InMemoryTournamentRevisionPublisher();
    const listener = vi.fn();
    const unsubscribe = publisher.subscribe(listener);
    const notification = { sessionId: "session-1", revision: 3 };

    await publisher.publish(notification);
    unsubscribe();
    await publisher.publish({ sessionId: "session-1", revision: 4 });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(notification);
  });

  it("isolates listener failures from committed command processing", async () => {
    const publisher = new InMemoryTournamentRevisionPublisher();
    const healthyListener = vi.fn();

    publisher.subscribe(() => {
      throw new Error("subscriber failed");
    });
    publisher.subscribe(healthyListener);

    await expect(
      publisher.publish({ sessionId: "session-1", revision: 1 }),
    ).resolves.toBeUndefined();
    expect(healthyListener).toHaveBeenCalledWith({
      sessionId: "session-1",
      revision: 1,
    });
  });
});
