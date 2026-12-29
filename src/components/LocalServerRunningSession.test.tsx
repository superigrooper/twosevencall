// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TournamentDomainCommandApplier } from "@/application/tournament/tournamentDomainCommandApplier";
import LocalServerRunningSession from "@/components/LocalServerRunningSession";
import { createTournamentDraftSession } from "@/domain/tournament/tournamentDraftFactory";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import type { LocalServerSessionRecord } from "@/lib/localServerClient";
import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

const NOW = 1_767_000_000_000;
const ACTOR: TournamentEventActor = {
  source: "app",
  actorName: "Tournament host",
  deviceId: "local-host",
  deviceLabel: "Local manager",
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createRunningRecord(
  timerOverrides: Partial<LocalServerSessionRecord["session"]["timer"]> = {},
): LocalServerSessionRecord {
  let nextId = 0;
  const draft = createTournamentDraftSession(
    {
      name: "Local timer",
      settings: createDefaultTournamentSettings(),
      players: ["Anna", "Boris"],
    },
    {
      now: NOW,
      createId: (prefix) => `${prefix}-${++nextId}`,
      actor: ACTOR,
    },
  );

  return {
    revision: 0,
    session: {
      ...draft,
      status: "running",
      startedAt: NOW,
      timer: {
        ...draft.timer,
        isPaused: false,
        updatedAt: NOW,
        ...timerOverrides,
      },
    },
  };
}

function setupRunningApi(initial: LocalServerSessionRecord) {
  let current = initial;
  let nextId = 100;
  const applier = new TournamentDomainCommandApplier({
    idGenerator: {
      create: (prefix) => `${prefix}-${++nextId}`,
    },
  });
  const fetchMock = vi.fn(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as {
        commandId: string;
        expectedRevision: number;
        command: TournamentApplicationCommand;
      };

      if (request.expectedRevision !== current.revision) {
        return jsonResponse(
          {
            status: "conflict",
            current,
            error: "revision_conflict",
            message:
              "Турнир уже изменился. Обновите состояние и повторите действие.",
          },
          409,
        );
      }

      const result = applier.apply({
        session: current.session,
        command: request.command,
        occurredAt: Date.now(),
        actor: {
          id: "local-host",
          role: "host",
          actorName: "Tournament host",
        },
      });

      if (result.status === "rejected") {
        return jsonResponse(
          {
            status: "rejected",
            current,
            code: result.code,
            message: result.message,
            receipt: {
              commandId: request.commandId,
              status: "rejected",
              revision: current.revision,
              code: result.code,
              message: result.message,
              processedAt: Date.now(),
            },
          },
          422,
        );
      }

      current = {
        session: result.session,
        revision: current.revision + 1,
      };
      return jsonResponse({
        status: "applied",
        current,
        receipt: {
          commandId: request.commandId,
          status: "applied",
          revision: current.revision,
          code: null,
          message: null,
          processedAt: current.session.updatedAt,
        },
      });
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function RunningSessionHarness({
  initial,
}: {
  initial: LocalServerSessionRecord;
}) {
  const [record, setRecord] = useState(initial);
  const [isOpen, setIsOpen] = useState(true);

  return (
    <LanguageProvider>
      {isOpen && (
        <LocalServerRunningSession
          record={record}
          onClose={() => setIsOpen(false)}
          onUpdated={setRecord}
        />
      )}
    </LanguageProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("LocalServerRunningSession", () => {
  it("persists pause and level changes through revisioned server commands", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW + 5_000);
    const initial = createRunningRecord();
    const fetchMock = setupRunningApi(initial);
    render(<RunningSessionHarness initial={initial} />);

    expect(screen.getByTestId("local-tournament-countdown")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Пауза" }));
    expect(
      await screen.findByRole("button", { name: "Продолжить" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Следующий уровень" }));
    await waitFor(() => {
      expect(
        screen.getByTestId("local-tournament-current-level").textContent,
      ).toBe("Уровень 2");
    });

    const requests = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(requests.map((request) => request.command.type)).toEqual([
      "timer.pause",
      "timer.set-level",
    ]);
    expect(requests.map((request) => request.expectedRevision)).toEqual([0, 1]);
    expect(requests[1].command.rowIndex).toBe(1);
  });

  it("catches up expired levels automatically after a reload", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const initial = createRunningRecord({ secondsRemaining: 0 });
    const fetchMock = setupRunningApi(initial);

    render(<RunningSessionHarness initial={initial} />);

    await waitFor(() => {
      expect(
        screen.getByTestId("local-tournament-current-level").textContent,
      ).toBe("Уровень 2");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request).toMatchObject({
      expectedRevision: 0,
      command: { type: "timer.sync" },
    });
  });
});
