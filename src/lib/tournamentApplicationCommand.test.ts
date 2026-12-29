import { describe, expect, it } from "vitest";
import {
  isTournamentHostCommand,
  tournamentApplicationCommandSchema,
  tournamentHostCommandSchema,
} from "@/lib/tournamentApplicationCommand";
import { tournamentTvRemoteCommandSchema } from "@/lib/tournamentTvRemote";

describe("tournament application commands", () => {
  it("recognizes tournament start as a host-only command", () => {
    const command = { type: "tournament.start" };

    expect(tournamentHostCommandSchema.safeParse(command).success).toBe(true);
    expect(tournamentApplicationCommandSchema.safeParse(command).success).toBe(
      true,
    );
    expect(tournamentTvRemoteCommandSchema.safeParse(command).success).toBe(
      false,
    );
    expect(
      isTournamentHostCommand(
        tournamentApplicationCommandSchema.parse(command),
      ),
    ).toBe(true);
  });

  it("continues accepting supported mobile remote commands", () => {
    const command = { type: "timer.pause" };

    expect(tournamentTvRemoteCommandSchema.safeParse(command).success).toBe(
      true,
    );
    expect(tournamentApplicationCommandSchema.safeParse(command).success).toBe(
      true,
    );
    expect(
      isTournamentHostCommand(
        tournamentApplicationCommandSchema.parse(command),
      ),
    ).toBe(false);
  });
});
