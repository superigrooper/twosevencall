import { describe, expect, it } from "vitest";
import { allocateChipsEvenly } from "@/lib/tournamentChipDistribution";

describe("allocateChipsEvenly", () => {
  it("splits chips equally and assigns the remainder in participant order", () => {
    expect(allocateChipsEvenly(10, ["anna", "boris", "vera"])).toEqual([
      { participantId: "anna", chips: 4 },
      { participantId: "boris", chips: 3 },
      { participantId: "vera", chips: 3 },
    ]);
  });

  it("rotates the indivisible remainder between operations", () => {
    expect(allocateChipsEvenly(10, ["anna", "boris", "vera"], 1)).toEqual([
      { participantId: "anna", chips: 3 },
      { participantId: "boris", chips: 4 },
      { participantId: "vera", chips: 3 },
    ]);
  });

  it("returns zero allocations for a zero-chip transfer", () => {
    expect(allocateChipsEvenly(0, ["anna", "boris"])).toEqual([
      { participantId: "anna", chips: 0 },
      { participantId: "boris", chips: 0 },
    ]);
    expect(allocateChipsEvenly(0, [])).toEqual([]);
  });

  it("rejects invalid amounts, offsets and duplicate recipients", () => {
    expect(allocateChipsEvenly(-1, ["anna"])).toBeNull();
    expect(allocateChipsEvenly(1.5, ["anna"])).toBeNull();
    expect(
      allocateChipsEvenly(Number.MAX_SAFE_INTEGER + 1, ["anna"]),
    ).toBeNull();
    expect(allocateChipsEvenly(1, ["anna"], -1)).toBeNull();
    expect(allocateChipsEvenly(1, ["anna", "anna"])).toBeNull();
    expect(allocateChipsEvenly(1, [])).toBeNull();
  });
});
