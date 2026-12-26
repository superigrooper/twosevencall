import { describe, expect, it } from "vitest";
import {
  getTournamentTvRemoteCommandStaleMessage,
  isTournamentTvRemoteCommandOfflineQueueSafe,
  TOURNAMENT_TV_OFFLINE_PAUSE_QUEUE_TTL_MS,
  TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS,
  tournamentTvRemoteCommandAckSchema,
  tournamentTvRemoteCommandEnvelopeSchema,
  tournamentTvRemoteCommandIdSchema,
  tournamentTvRemoteCommandSchema,
  tournamentTvRemoteCommandStatusSchema,
  tournamentTvRemoteCommandSubmissionSchema,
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

  it("preserves the original creation time in command submissions", () => {
    const submission = {
      commandId,
      command: { type: "timer.pause" },
      createdAt,
    };

    expect(tournamentTvRemoteCommandSubmissionSchema.parse(submission)).toEqual(
      submission,
    );
    expect(
      tournamentTvRemoteCommandSubmissionSchema.safeParse({
        ...submission,
        createdAt: 0,
      }).success,
    ).toBe(false);
    expect(
      tournamentTvRemoteCommandSubmissionSchema.safeParse({
        commandId,
        command: { type: "timer.pause" },
      }).success,
    ).toBe(false);
  });

  it("preserves remote operator and device identity in command envelopes", () => {
    const actor = {
      actorName: "Оператор",
      deviceId: "phone-device-001",
      deviceLabel: "iPhone · Safari",
    };
    const envelope = {
      commandId,
      createdAt,
      command: { type: "timer.resume" },
      actor,
    };

    expect(tournamentTvRemoteCommandEnvelopeSchema.parse(envelope)).toEqual(
      envelope,
    );
    expect(
      tournamentTvRemoteCommandSubmissionSchema.safeParse({
        ...envelope,
        actor: { ...actor, actorName: " " },
      }).success,
    ).toBe(false);
    expect(
      tournamentTvRemoteCommandEnvelopeSchema.safeParse({
        ...envelope,
        actor: { ...actor, deviceLabel: "x".repeat(101) },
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

  it("allows only timer pause to be queued offline", () => {
    expect(
      isTournamentTvRemoteCommandOfflineQueueSafe({ type: "timer.pause" }),
    ).toBe(true);
    expect(
      isTournamentTvRemoteCommandOfflineQueueSafe({ type: "timer.resume" }),
    ).toBe(false);
    expect(
      isTournamentTvRemoteCommandOfflineQueueSafe({
        type: "participant.rebuy",
        participantId: "player-1",
      }),
    ).toBe(false);
    expect(TOURNAMENT_TV_OFFLINE_PAUSE_QUEUE_TTL_MS).toBe(30_000);
  });

  it("rejects state-dependent commands after the freshness window", () => {
    const createdAt = 1_800_000_000_000;
    const staleAt = createdAt + TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS + 1;

    expect(
      getTournamentTvRemoteCommandStaleMessage(
        { type: "timer.pause" },
        createdAt,
        staleAt,
      ),
    ).toContain("Срок локальной паузы истёк");
    expect(
      getTournamentTvRemoteCommandStaleMessage(
        { type: "timer.resume" },
        createdAt,
        staleAt,
      ),
    ).toContain("Команда устарела");
    expect(
      getTournamentTvRemoteCommandStaleMessage(
        { type: "participant.rebuy", participantId: "player-1" },
        createdAt,
        staleAt,
      ),
    ).toContain("Команда устарела");
  });

  it("keeps state-dependent commands valid within the freshness window", () => {
    const createdAt = 1_800_000_000_000;
    expect(
      getTournamentTvRemoteCommandStaleMessage(
        { type: "timer.set-level", rowIndex: 2 },
        createdAt,
        createdAt + TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS,
      ),
    ).toBeNull();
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
