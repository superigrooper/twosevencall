// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerDraftEditor from "@/components/LocalServerDraftEditor";
import {
  applyTournamentDraftCommand,
  type TournamentDraftCommand,
} from "@/domain/tournament/tournamentDraftCommands";
import { applyTournamentStartCommand } from "@/domain/tournament/tournamentStartCommand";
import { createTournamentDraftSession } from "@/domain/tournament/tournamentDraftFactory";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import type { LocalServerSessionRecord } from "@/lib/localServerClient";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import { normalizeTournamentSettings } from "@/store/migrateTournamentStore";
import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";
import type { TournamentEventActor } from "@/types/tournamentEventActor";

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

function createInitialRecord(
  players = ["Anna", "Boris"],
): LocalServerSessionRecord {
  let nextId = 0;
  const session = createTournamentDraftSession(
    {
      name: "Local draft",
      settings: createDefaultTournamentSettings(),
      players,
    },
    {
      now: 1_767_000_000_000,
      createId: (prefix) => `${prefix}-${++nextId}`,
      actor: ACTOR,
    },
  );
  return { session, revision: 0 };
}

function setupDraftApi(initial: LocalServerSessionRecord) {
  let current = initial;
  let nextId = 100;
  const fetchMock = vi.fn(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as {
        commandId: string;
        expectedRevision: number;
        command: TournamentDraftCommand | { type: "tournament.start" };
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

      const occurredAt = 1_767_000_000_100 + current.revision;
      const result =
        request.command.type === "tournament.start"
          ? applyTournamentStartCommand({
              session: current.session,
              occurredAt,
              actor: ACTOR,
              createEventId: () => `event-${++nextId}`,
            })
          : applyTournamentDraftCommand({
              session: current.session,
              command: request.command as TournamentDraftCommand,
              occurredAt,
              actor: ACTOR,
              createId: (prefix) => `${prefix}-${++nextId}`,
              normalizeSettings: normalizeTournamentSettings,
            });

      if (result.status === "rejected") {
        const message =
          "errors" in result ? result.errors.join(" ") : result.message;
        return jsonResponse(
          {
            status: "rejected",
            current,
            code: "draft_command_rejected",
            message,
            receipt: {
              commandId: request.commandId,
              status: "rejected",
              revision: current.revision,
              code: "draft_command_rejected",
              message,
              processedAt: occurredAt,
            },
          },
          422,
        );
      }

      current = { session: result.session, revision: current.revision + 1 };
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

function EditorHarness({ initial }: { initial: LocalServerSessionRecord }) {
  const [record, setRecord] = useState(initial);
  const [isOpen, setIsOpen] = useState(true);

  return (
    <LanguageProvider>
      {isOpen && record.session.status === "draft" ? (
        <LocalServerDraftEditor
          record={record}
          onClose={() => setIsOpen(false)}
          onUpdated={setRecord}
        />
      ) : isOpen ? (
        <output>Local running session opened</output>
      ) : null}
    </LanguageProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LocalServerDraftEditor", () => {
  it("starts a validated draft through the revisioned host command", async () => {
    const initial = createInitialRecord();
    const fetchMock = setupDraftApi(initial);
    render(<EditorHarness initial={initial} />);

    fireEvent.click(screen.getByRole("button", { name: "Запустить турнир" }));

    expect(await screen.findByText("Local running session opened")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request).toMatchObject({
      expectedRevision: 0,
      command: { type: "tournament.start" },
    });
  });

  it("edits draft settings and participants through sequential revisioned commands", async () => {
    const initial = createInitialRecord();
    const fetchMock = setupDraftApi(initial);
    render(<EditorHarness initial={initial} />);

    fireEvent.change(screen.getByLabelText("Название турнира"), {
      target: { value: "Friday local event" },
    });
    fireEvent.change(screen.getByLabelText("Цена бай-ина"), {
      target: { value: "1500" },
    });
    fireEvent.change(screen.getByLabelText("Стартовый стек"), {
      target: { value: "15000" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить параметры" }),
    );

    expect(
      await screen.findByText("Изменения черновика сохранены."),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Friday local event" }),
    ).toBeTruthy();

    const annaRow = screen.getByText("Anna").closest("li");
    expect(annaRow).toBeTruthy();
    fireEvent.click(
      within(annaRow as HTMLElement).getByRole("button", {
        name: "Переименовать",
      }),
    );
    fireEvent.change(screen.getByLabelText("Новое имя участника"), {
      target: { value: "Anna P." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить имя" }));
    expect(await screen.findByText("Anna P.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Имя игрока"), {
      target: { value: "Vera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Добавить участника" }));
    expect(await screen.findByText("Vera")).toBeTruthy();

    const borisRow = screen.getByText("Boris").closest("li");
    expect(borisRow).toBeTruthy();
    fireEvent.click(
      within(borisRow as HTMLElement).getByRole("button", { name: "Удалить" }),
    );
    expect(
      await screen.findByRole("button", {
        name: "Восстановить последнего удалённого игрока",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Восстановить последнего удалённого игрока",
      }),
    );
    expect(await screen.findByText("Boris")).toBeTruthy();

    const requests = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(requests.map((request) => request.expectedRevision)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(requests.map((request) => request.command.type)).toEqual([
      "tournament.draft.update",
      "participant.draft.rename",
      "participant.draft.add",
      "participant.draft.remove",
      "participant.draft.restore-removal",
    ]);
    expect(requests[0].command).toMatchObject({
      name: "Friday local event",
      settings: { buyIn: { price: 1500, startingStack: 15000 } },
    });
  });

  it("saves blind structure changes through the local revisioned API without browser presets", async () => {
    const initial = createInitialRecord();
    const fetchMock = setupDraftApi(initial);
    render(<EditorHarness initial={initial} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Настроить структуру блайндов" }),
    );

    expect(
      screen.queryByLabelText("Сохранить структуру в «Мои структуры»"),
    ).toBeNull();

    const initialRowCount = screen.getAllByTestId(
      "tournament-structure-row",
    ).length;
    fireEvent.click(
      screen.getByRole("button", {
        name: "Добавить уровень в конец списка",
      }),
    );
    expect(screen.getAllByTestId("tournament-structure-row")).toHaveLength(
      initialRowCount + 1,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить сетку для турнира" }),
    );

    expect(
      await screen.findByText("Изменения черновика сохранены."),
    ).toBeTruthy();

    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request).toMatchObject({
      expectedRevision: 0,
      command: {
        type: "tournament.draft.update",
        settings: {
          blindStructure: {
            rows: expect.arrayContaining([
              expect.objectContaining({ isBreak: false }),
            ]),
          },
        },
      },
    });
    expect(request.command.settings.blindStructure.rows).toHaveLength(
      initialRowCount + 1,
    );
    const initialLevelCount =
      initial.session.settings.blindStructure.rows.filter(
        (row) => !row.isBreak,
      ).length;
    expect(request.command.settings.blindStructure.spec.levelIds).toHaveLength(
      initialLevelCount + 1,
    );
  });

  it("saves local rebuy, add-on, late-registration and payout settings in one revisioned command", async () => {
    const initial = createInitialRecord([
      "Anna",
      "Boris",
      "Vera",
      "Dmitry",
      "Elena",
    ]);
    const fetchMock = setupDraftApi(initial);
    render(<EditorHarness initial={initial} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Настроить правила и выплаты" }),
    );

    fireEvent.click(screen.getByLabelText("Разрешить ребаи"));
    const rebuyPrice = screen.getByLabelText("Стоимость ребая");
    fireEvent.change(rebuyPrice, { target: { value: "1500" } });
    fireEvent.blur(rebuyPrice);
    const rebuyChips = screen.getByLabelText("Фишки за ребай");
    fireEvent.change(rebuyChips, { target: { value: "12000" } });
    fireEvent.blur(rebuyChips);
    fireEvent.change(screen.getByLabelText("Ребаи доступны до уровня"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByLabelText("Максимум на игрока"), {
      target: { value: "2" },
    });

    fireEvent.click(screen.getByLabelText("Разрешить аддон"));
    const addonPrice = screen.getByLabelText("Стоимость аддона");
    fireEvent.change(addonPrice, { target: { value: "1200" } });
    fireEvent.blur(addonPrice);
    const addonChips = screen.getByLabelText("Фишки за аддон");
    fireEvent.change(addonChips, { target: { value: "18000" } });
    fireEvent.blur(addonChips);
    fireEvent.change(screen.getByLabelText("Аддон в перерыве после уровня"), {
      target: { value: "2" },
    });

    fireEvent.click(screen.getByLabelText("Разрешить позднюю регистрацию"));
    fireEvent.change(screen.getByLabelText("Регистрация открыта до уровня"), {
      target: { value: "3" },
    });

    fireEvent.change(screen.getByRole("combobox", { name: "Схема выплат" }), {
      target: { value: "standard" },
    });
    const firstPlacePercentage = screen.getByLabelText("Процент 1 места");
    fireEvent.change(firstPlacePercentage, {
      target: { value: "60" },
    });
    fireEvent.blur(firstPlacePercentage);

    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить правила и выплаты" }),
    );

    expect(
      await screen.findByText("Изменения черновика сохранены."),
    ).toBeTruthy();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request).toMatchObject({
      expectedRevision: 0,
      command: {
        type: "tournament.draft.update",
        settings: {
          rebuy: {
            enabled: true,
            price: 1500,
            chips: 12000,
            availableThroughLevel: 3,
            maxPerPlayer: 2,
          },
          addon: {
            enabled: true,
            price: 1200,
            chips: 18000,
            availableDuringBreakAfterLevel: 2,
          },
          lateRegistration: {
            enabled: true,
            availableThroughLevel: 3,
          },
          payouts: {
            profile: "custom",
            auto: false,
            rows: [
              { place: 1, percentage: 60 },
              { place: 2, percentage: 40 },
            ],
          },
        },
      },
    });

    const blindRows = request.command.settings.blindStructure.rows;
    const levelTwoIndex = blindRows.findIndex(
      (row: { isBreak: boolean; levelNum: number | string }) =>
        !row.isBreak && row.levelNum === 2,
    );
    expect(levelTwoIndex).toBeGreaterThanOrEqual(0);
    expect(blindRows[levelTwoIndex + 1]).toMatchObject({ isBreak: true });
    expect(request.command.settings.blindStructure.spec.levelIds).toHaveLength(
      blindRows.filter((row: { isBreak: boolean }) => !row.isBreak).length,
    );
  });

  it("keeps unsaved rule edits when the participant list changes", async () => {
    const initial = createInitialRecord();
    const fetchMock = setupDraftApi(initial);
    render(<EditorHarness initial={initial} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Настроить правила и выплаты" }),
    );
    fireEvent.click(screen.getByLabelText("Разрешить ребаи"));

    const rebuyPrice = screen.getByLabelText("Стоимость ребая");
    fireEvent.change(rebuyPrice, { target: { value: "1800" } });
    fireEvent.blur(rebuyPrice);

    fireEvent.change(screen.getByLabelText("Имя игрока"), {
      target: { value: "Vera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Добавить участника" }));
    expect(await screen.findByText("Vera")).toBeTruthy();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить правила и выплаты" }),
    );
    expect(
      await screen.findByText("Изменения черновика сохранены."),
    ).toBeTruthy();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const addRequest = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const saveRequest = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(addRequest.command.type).toBe("participant.draft.add");
    expect(saveRequest).toMatchObject({
      expectedRevision: 1,
      command: {
        type: "tournament.draft.update",
        settings: {
          rebuy: {
            enabled: true,
            price: 1800,
          },
        },
      },
    });
  });

  it("refreshes the editor from the server after a stale revision conflict", async () => {
    const initial = createInitialRecord();
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          status: "conflict",
          current: {
            ...initial,
            revision: 3,
            session: { ...initial.session, name: "Changed elsewhere" },
          },
          error: "revision_conflict",
          message:
            "Турнир уже изменился. Обновите состояние и повторите действие.",
        },
        409,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<EditorHarness initial={initial} />);

    fireEvent.change(screen.getByLabelText("Имя игрока"), {
      target: { value: "Vera" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Добавить участника" }));

    expect(
      await screen.findByText(
        "Турнир уже изменился. Обновите состояние и повторите действие.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Changed elsewhere" }),
    ).toBeTruthy();
    expect(screen.getByText("Локальный черновик · r3")).toBeTruthy();
  });
});
