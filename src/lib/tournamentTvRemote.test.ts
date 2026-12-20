import { describe, expect, it } from "vitest";
import {
  tournamentTvRemoteCommandAckSchema,
  tournamentTvRemoteCommandEnvelopeSchema,
  tournamentTvRemoteCommandIdSchema,
  tournamentTvRemoteCommandSchema,
  tournamentTvRemoteCommandStatusSchema,
} from "@/lib/tournamentTvRemote";

const commandId = "C".repeat(32);
const createdAt = 1_800_000_000_000;

describe("tournament remote command contracts", () => {
  it("accepts every supported command variant", () => {
    const commands = [
      { type: "timer.pause" },
      { type: "timer.resume" },
      { type: "timer.set-level", rowIndex: 12 },
      { type: "participant.register-late", name: "Anna" },
      { type: "participant.rebuy", participantId: "player-1" },
      { type: "participant.addon", participantId: "player-1" },
      {
        type: "participant.set-stack",
        participantId: "player-1",
        stack: 15_500,
      },
      { type: "participant.eliminate", participantId: "player-1" },
      { type: "participant.reinstate", participantId: "player-1" },
    ] as const;

    for (const command of commands) {
      expect(tournamentTvRemoteCommandSchema.parse(command)).toEqual(command);
    }
  });

  it("rejects malformed or oversized command IDs", () => {
    expect(tournamentTvRemoteCommandIdSchema.safeParse(commandId).success).toBe(
      true,
    );
    expect(tournamentTvRemoteCommandIdSchema.safeParse("short").success).toBe(
      false,
    );
    expect(
      tournamentTvRemoteCommandIdSchema.safeParse("x".repeat(65)).success,
    ).toBe(false);
  });

  it("rejects unknown command fields and invalid command values", () => {
    expect(
      tournamentTvRemoteCommandSchema.safeParse({
        type: "timer.pause",
        rowIndex: 1,
      }).success,
    ).toBe(false);
    expect(
      tournamentTvRemoteCommandSchema.safeParse({
        type: "timer.set-level",
        rowIndex: -1,
      }).success,
    ).toBe(false);
    expect(
      tournamentTvRemoteCommandSchema.safeParse({
        type: "participant.set-stack",
        participantId: "player-1",
        stack: 1.5,
      }).success,
    ).toBe(false);
    expect(
      tournamentTvRemoteCommandSchema.safeParse({
        type: "participant.register-late",
        name: "   ",
      }).success,
    ).toBe(false);
  });

  it("requires a command ID and timestamp in the persisted envelope", () => {
    const envelope = {
      commandId,
      createdAt,
      command: { type: "timer.pause" },
    };

    expect(tournamentTvRemoteCommandEnvelopeSchema.parse(envelope)).toEqual(
      envelope,
    );
    expect(
      tournamentTvRemoteCommandEnvelopeSchema.safeParse({
        ...envelope,
        createdAt: 0,
      }).success,
    ).toBe(false);
  });

  it("validates acknowledgement and command status transitions", () => {
    expect(
      tournamentTvRemoteCommandAckSchema.parse({
        status: "rejected",
        message: "Поздняя регистрация закрыта.",
      }),
    ).toEqual({
      status: "rejected",
      message: "Поздняя регистрация закрыта.",
    });
    expect(
      tournamentTvRemoteCommandAckSchema.safeParse({
        status: "pending",
      }).success,
    ).toBe(false);

    expect(
      tournamentTvRemoteCommandStatusSchema.parse({
        commandId,
        status: "applied",
        createdAt,
        completedAt: createdAt + 1_000,
        message: null,
      }).status,
    ).toBe("applied");
  });
});
