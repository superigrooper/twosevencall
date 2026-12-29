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

  it("recognizes draft editing as a separate host-only command family", () => {
    const command = { type: "participant.draft.add", name: "Anna" };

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
    expect(
      tournamentApplicationCommandSchema.safeParse({
        ...command,
        actor: { role: "host" },
      }).success,
    ).toBe(false);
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
