// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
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
import { canUndoTournamentEvent } from "@/lib/tournamentEventPresentation";
import { ensureBreakAfterLevel } from "@/lib/tournamentModel";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

const NOW = Date.now();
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
  players = ["Anna", "Boris"],
): LocalServerSessionRecord {
  let nextId = 0;
  const draft = createTournamentDraftSession(
    {
      name: "Local timer",
      settings: createDefaultTournamentSettings(),
      players,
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
      participants: draft.participants.map((participant) => ({
        ...participant,
        currentStack: draft.settings.buyIn.startingStack,
      })),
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

class TestEventSource extends EventTarget {
  static instances: TestEventSource[] = [];

  readonly close = vi.fn();

  constructor(readonly url: string) {
    super();
    TestEventSource.instances.push(this);
  }

  emit(type: string, payload: unknown) {
    this.dispatchEvent(
      new MessageEvent(type, { data: JSON.stringify(payload) }),
    );
  }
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
          source: "app",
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
  onRecord,
  onAuthenticationRequired,
}: {
  initial: LocalServerSessionRecord;
  onRecord?: (record: LocalServerSessionRecord) => void;
  onAuthenticationRequired?: () => void;
}) {
  const [record, setRecord] = useState(initial);
  const [isOpen, setIsOpen] = useState(true);

  return (
    <LanguageProvider>
      {isOpen && (
        <LocalServerRunningSession
          record={record}
          onClose={() => setIsOpen(false)}
          onAuthenticationRequired={onAuthenticationRequired}
          onUpdated={(nextRecord) => {
            setRecord(nextRecord);
            onRecord?.(nextRecord);
          }}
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
  it("shows persisted operation history with the responsible operator", () => {
    const initial = createRunningRecord();
    render(<RunningSessionHarness initial={initial} />);

    fireEvent.click(screen.getByTestId("tournament-history-toggle"));

    expect(screen.getByTestId("tournament-event-history")).toBeTruthy();
    expect(
      screen.getAllByTestId("tournament-history-event").length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText(/Tournament host/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Отменить/ })).toBeNull();
  });

  it("undoes an eligible late registration through a host command", async () => {
    const initial = createRunningRecord({}, ["Anna", "Boris", "Cara"]);
    initial.session.settings = {
      ...initial.session.settings,
      lateRegistration: {
        enabled: true,
        availableThroughLevel: null,
      },
    };
    const fetchMock = setupRunningApi(initial);
    const updatedRecord: { current: LocalServerSessionRecord } = {
      current: initial,
    };
    render(
      <RunningSessionHarness
        initial={initial}
        onRecord={(record) => {
          updatedRecord.current = record;
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText("Имя нового игрока"), {
      target: { value: "Vera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Зарегистрировать" }));
    expect(await screen.findByText("Vera")).toBeTruthy();

    const currentSession = updatedRecord.current.session;
    const registrationEvent = currentSession?.events.at(-1);
    expect(
      Boolean(
        currentSession &&
          registrationEvent &&
          canUndoTournamentEvent(currentSession, registrationEvent),
      ),
    ).toBe(true);

    fireEvent.click(screen.getByTestId("tournament-history-toggle"));
    const registrationRow = await waitFor(() => {
      const row = screen
        .getAllByTestId("tournament-history-event")
        .find(
          (item) =>
            item.getAttribute("data-event-target-name") === "Vera" &&
            item.getAttribute("data-event-type") === "participant-registered",
        );
      if (!row) throw new Error("Late registration row is not visible.");
      return row;
    });
    expect(registrationRow.getAttribute("data-can-undo")).toBe("true");
    fireEvent.click(within(registrationRow).getByRole("button"));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const undoRequest = JSON.parse(
      String(fetchMock.mock.calls[1]?.[1]?.body),
    ) as { command: TournamentApplicationCommand };
    expect(undoRequest.command).toEqual({
      type: "tournament.event.undo",
      eventId: expect.any(String),
    });
    expect(
      await screen.findByText(
        /(?:Отмена поздней регистрации игрока|Late registration undone)/,
      ),
    ).toBeTruthy();

    expect(registrationRow.getAttribute("data-undone")).toBe("true");
  });

  it("persists pause and level changes through revisioned server commands", async () => {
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

  it("registers a late player and records a rebuy through the local server", async () => {
    const initial = createRunningRecord();
    initial.session.settings = {
      ...initial.session.settings,
      lateRegistration: {
        enabled: true,
        availableThroughLevel: null,
      },
      rebuy: {
        enabled: true,
        price: 500,
        chips: 5_000,
        availableThroughLevel: null,
        maxPerPlayer: 2,
      },
    };
    const fetchMock = setupRunningApi(initial);
    render(<RunningSessionHarness initial={initial} />);

    fireEvent.change(screen.getByLabelText("Имя нового игрока"), {
      target: { value: "Vera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Зарегистрировать" }));
    expect(await screen.findByText("Vera")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Ребай" })[0]);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Записать ребай" }));
    expect(await screen.findByText("Ребай записан.")).toBeTruthy();

    const requests = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(requests.map((request) => request.command.type)).toEqual([
      "participant.register-late",
      "participant.rebuy",
    ]);
    expect(requests.map((request) => request.expectedRevision)).toEqual([0, 1]);
    expect(requests[0].command.name).toBe("Vera");
    expect(requests[1].command.participantId).toBe(
      initial.session.participants[0].id,
    );
  });

  it("records an add-on only in the configured break after its level", async () => {
    const initial = createRunningRecord();
    const rows = ensureBreakAfterLevel(
      initial.session.settings.blindStructure.rows,
      1,
      initial.session.settings.blindStructure.config.breakDuration,
    );
    const breakIndex = rows.findIndex(
      (row, index) =>
        row.isBreak &&
        rows
          .slice(0, index)
          .reverse()
          .find((candidate) => !candidate.isBreak)?.levelNum === 1,
    );
    expect(breakIndex).toBeGreaterThan(0);
    initial.session.settings = {
      ...initial.session.settings,
      addon: {
        enabled: true,
        price: 300,
        chips: 7_000,
        availableDuringBreakAfterLevel: 1,
      },
      blindStructure: {
        ...initial.session.settings.blindStructure,
        rows,
      },
    };
    initial.session.timer = {
      ...initial.session.timer,
      currentRowIndex: breakIndex,
      isPaused: true,
    };
    const fetchMock = setupRunningApi(initial);
    render(<RunningSessionHarness initial={initial} />);

    fireEvent.click(screen.getAllByRole("button", { name: "Аддон" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Записать аддон" }));
    expect(await screen.findByText("Аддон записан.")).toBeTruthy();

    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request.command).toMatchObject({
      type: "participant.addon",
      participantId: initial.session.participants[0].id,
    });
  });

  it("updates a stack, eliminates a player and supports reinstatement", async () => {
    const initial = createRunningRecord({}, ["Anna", "Boris", "Vera"]);
    const fetchMock = setupRunningApi(initial);
    render(<RunningSessionHarness initial={initial} />);

    fireEvent.click(
      screen.getAllByRole("button", { name: "Изменить стек" })[0],
    );
    const stackInput = screen.getByLabelText("Стек игрока Anna");
    fireEvent.change(stackInput, { target: { value: "12000" } });
    fireEvent.blur(stackInput);
    fireEvent.click(screen.getByRole("button", { name: "Сохранить стек" }));
    expect(await screen.findByText("Стек игрока обновлён.")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Выбытие" })[0]);
    fireEvent.click(
      screen.getByRole("button", { name: "Подтвердить выбытие" }),
    );
    expect(await screen.findByText("3. Anna")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Вернуть в игру" }));
    fireEvent.click(screen.getByRole("button", { name: "Вернуть игрока" }));
    expect(await screen.findByText("Игрок возвращён в игру.")).toBeTruthy();

    const requests = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(requests.map((request) => request.command.type)).toEqual([
      "participant.set-stack",
      "participant.eliminate",
      "participant.reinstate",
    ]);
    expect(requests.map((request) => request.expectedRevision)).toEqual([
      0, 1, 2,
    ]);
  });

  it("requests Host re-authentication when the server rejects an expired session", async () => {
    const initial = createRunningRecord();
    const onAuthenticationRequired = vi.fn();
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: "unauthorized" }, 401),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <RunningSessionHarness
        initial={initial}
        onAuthenticationRequired={onAuthenticationRequired}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Пауза" }));

    await waitFor(() => {
      expect(onAuthenticationRequired).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("keeps a persistent offline banner and blocks mutations until refresh succeeds", async () => {
    const initial = createRunningRecord();
    const refreshed: LocalServerSessionRecord = {
      revision: 1,
      session: {
        ...initial.session,
        timer: {
          ...initial.session.timer,
          isPaused: true,
        },
      },
    };
    let isAvailable = false;
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          throw new TypeError("fetch failed");
        }
        if (!isAvailable) throw new TypeError("fetch failed");
        return jsonResponse(refreshed);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<RunningSessionHarness initial={initial} />);

    fireEvent.click(screen.getByRole("button", { name: "Пауза" }));

    expect(
      await screen.findByText(
        /Связь с локальным сервером отсутствует\. На экране показано последнее подтверждённое состояние/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Повторить подключение" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Пауза" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    isAvailable = true;
    fireEvent.click(
      screen.getByRole("button", { name: "Повторить подключение" }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText(
          /Связь с локальным сервером отсутствует\. На экране показано последнее подтверждённое состояние/,
        ),
      ).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Обновить" })).toBeTruthy();
  });

  it("refreshes Host state for each committed Remote revision", async () => {
    const initial = createRunningRecord();
    let current: LocalServerSessionRecord = initial;
    const fetchMock = vi.fn(async () => jsonResponse(current));
    const onRecord = vi.fn();
    TestEventSource.instances = [];
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", TestEventSource);

    render(
      <RunningSessionHarness initial={initial} onRecord={onRecord} />,
    );

    await waitFor(() =>
      expect(TestEventSource.instances).toHaveLength(1),
    );
    const source = TestEventSource.instances[0];
    expect(source?.url).toBe(
      `/api/local/sessions/${initial.session.id}/stream`,
    );

    current = {
      revision: 1,
      session: {
        ...initial.session,
        timer: {
          ...initial.session.timer,
          isPaused: true,
          secondsRemaining: 420,
          updatedAt: NOW + 1_000,
        },
        updatedAt: NOW + 1_000,
      },
    };
    act(() => {
      source?.emit("revision", {
        sessionId: initial.session.id,
        revision: 1,
      });
    });

    await waitFor(() => {
      expect(onRecord).toHaveBeenLastCalledWith(current);
    });

    current = {
      revision: 2,
      session: {
        ...current.session,
        timer: {
          ...current.session.timer,
          isPaused: false,
          secondsRemaining: 300,
          updatedAt: NOW + 2_000,
        },
        updatedAt: NOW + 2_000,
      },
    };
    act(() => {
      source?.emit("revision", {
        sessionId: initial.session.id,
        revision: 2,
      });
    });

    await waitFor(() => {
      expect(onRecord).toHaveBeenLastCalledWith(current);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reloads persisted state when the tab becomes active again", async () => {
    const initial = createRunningRecord();
    const refreshed: LocalServerSessionRecord = {
      revision: 1,
      session: {
        ...initial.session,
        timer: {
          ...initial.session.timer,
          isPaused: true,
        },
      },
    };
    const fetchMock = vi.fn(async () => jsonResponse(refreshed));
    vi.stubGlobal("fetch", fetchMock);
    render(<RunningSessionHarness initial={initial} />);

    window.dispatchEvent(new Event("focus"));

    expect(
      await screen.findByRole("button", { name: "Продолжить" }),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reloads the session after a command response is lost without replaying it", async () => {
    const initial = createRunningRecord();
    const refreshed: LocalServerSessionRecord = {
      revision: 1,
      session: {
        ...initial.session,
        timer: {
          ...initial.session.timer,
          isPaused: true,
        },
      },
    };
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          throw new TypeError("fetch failed");
        }
        return jsonResponse(refreshed);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<RunningSessionHarness initial={initial} />);

    fireEvent.click(screen.getByRole("button", { name: "Пауза" }));

    expect(
      await screen.findByRole("button", { name: "Продолжить" }),
    ).toBeTruthy();
    expect(
      await screen.findByText(/Ответ сервера на операцию не получен/),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBeUndefined();
  });
});
