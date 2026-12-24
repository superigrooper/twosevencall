import { describe, expect, it } from "vitest";
import { getTournamentRemainingSeconds } from "./tournamentTimer";

describe("getTournamentRemainingSeconds", () => {
  it.each([60, 300, 900, 1800, 3600])(
    "does not add a second when the clock sample is slightly before the start (%i seconds)",
    (duration) => {
      const startedAt = 1_000_000;

      expect(
        getTournamentRemainingSeconds(duration, startedAt, startedAt - 1),
      ).toBe(duration);
    },
  );

  it("decreases the timer only after a full second has elapsed", () => {
    const startedAt = 1_000_000;

    expect(getTournamentRemainingSeconds(900, startedAt, startedAt + 999)).toBe(
      900,
    );
    expect(
      getTournamentRemainingSeconds(900, startedAt, startedAt + 1000),
    ).toBe(899);
  });

  it("never returns a negative value", () => {
    expect(getTournamentRemainingSeconds(1, 1_000_000, 1_002_000)).toBe(0);
  });
});
