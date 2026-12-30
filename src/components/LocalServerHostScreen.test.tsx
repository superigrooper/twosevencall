// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerHostScreen from "@/components/LocalServerHostScreen";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setupLocalHost(templates: Array<{ id: string; name: string }> = []) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/local/sessions" && init?.method === "POST") {
        const inputData = JSON.parse(String(init.body)) as {
          name: string;
          gameType: "standard" | "horse";
        };
        return jsonResponse(
          {
            session: {
              format: "raise-up-tournament-session",
              schemaVersion: 1,
              id: "local-session-1",
              templateId: null,
              name: inputData.name,
              status: "draft",
              settings: createDefaultTournamentSettings(),
              participants: [],
              timer: {
                currentRowIndex: 0,
                secondsRemaining: 600,
                isPaused: true,
                updatedAt: 1_798_500_000_000,
              },
              events: [],
              processedRemoteCommands: [],
              createdAt: 1_798_500_000_000,
              updatedAt: 1_798_500_000_000,
              startedAt: null,
              completedAt: null,
              ...(inputData.gameType === "horse" ? { gameType: "horse" } : {}),
            },
            revision: 0,
          },
          201,
        );
      }

      if (path === "/api/local/sessions") {
        return jsonResponse({ sessions: [] });
      }
      if (path === "/api/local/templates") {
        return jsonResponse({ templates });
      }

      throw new Error(`Unexpected local API request: ${path}`);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderHostScreen() {
  return render(
    <LanguageProvider>
      <LocalServerHostScreen />
    </LanguageProvider>,
  );
}

function getCreateRequest(fetchMock: ReturnType<typeof setupLocalHost>) {
  const call = fetchMock.mock.calls.find(
    ([path, init]) =>
      String(path) === "/api/local/sessions" && init?.method === "POST",
  );
  expect(call).toBeDefined();
  return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LocalServerHostScreen authentication", () => {
  it("asks the host to sign in again when the Host session expires", async () => {
    let expired = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path === "/api/local/sessions") {
        return expired
          ? jsonResponse({ error: "unauthorized" }, 401)
          : jsonResponse({ sessions: [] });
      }
      if (path === "/api/local/templates") {
        return jsonResponse({ templates: [] });
      }
      throw new Error(`Unexpected local API request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderHostScreen();

    await screen.findByText("Локальное хранилище готово");
    expired = true;
    fireEvent.click(screen.getByRole("button", { name: "Обновить" }));

    expect(
      await screen.findByText(
        /Сессия организатора истекла\. Войдите снова с помощью bootstrap-секрета/,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Bootstrap-секрет")).toBeTruthy();
  });
});

describe("LocalServerHostScreen draft creation", () => {
  it("creates a standard-settings draft with the chosen game type and initial players", async () => {
    const fetchMock = setupLocalHost();
    renderHostScreen();

    await screen.findByText("Локальное хранилище готово");
    fireEvent.click(screen.getByRole("button", { name: "Создать турнир" }));
    fireEvent.change(screen.getByLabelText("Название турнира"), {
      target: { value: "Friday Main" },
    });
    fireEvent.change(screen.getByLabelText("Тип игры"), {
      target: { value: "horse" },
    });
    fireEvent.change(
      screen.getByLabelText(
        "Игроки — по одному имени на строку (необязательно)",
      ),
      { target: { value: "Alex\nMira\n\n" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Создать черновик" }));

    expect(
      await screen.findByRole("heading", { name: "Friday Main" }),
    ).toBeTruthy();
    expect(getCreateRequest(fetchMock)).toEqual({
      name: "Friday Main",
      gameType: "horse",
      settings: createDefaultTournamentSettings(),
      players: ["Alex", "Mira"],
    });
  });

  it("creates a fresh draft from a saved template without sending replacement settings", async () => {
    const fetchMock = setupLocalHost([
      { id: "template-1", name: "Turbo home" },
    ]);
    renderHostScreen();

    await screen.findByText("Локальное хранилище готово");
    fireEvent.click(screen.getByRole("button", { name: "Создать турнир" }));
    fireEvent.change(screen.getByLabelText("Название турнира"), {
      target: { value: "Friday Turbo" },
    });
    fireEvent.change(screen.getByLabelText("Источник настроек"), {
      target: { value: "template-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Создать черновик" }));

    expect(
      await screen.findByRole("heading", { name: "Friday Turbo" }),
    ).toBeTruthy();
    expect(getCreateRequest(fetchMock)).toEqual({
      templateId: "template-1",
      name: "Friday Turbo",
      gameType: "standard",
    });
  });
});
