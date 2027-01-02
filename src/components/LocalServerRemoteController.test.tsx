// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerRemoteController from "@/components/LocalServerRemoteController";
import { LanguageProvider } from "@/i18n/LanguageProvider";

const DEVICE_ID = "11111111-2222-4333-8444-555555555555";
const PAIRING_TOKEN = "a".repeat(43);
const PAIRING_REQUEST_ID = "22222222-3333-4333-8444-555555555555";
const PAIRING_REQUEST_TOKEN = "p".repeat(43);

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createSnapshot(isPaused = false) {
  return {
    schemaVersion: 1,
    capturedAt: Date.now(),
    currentRowIndex: 0,
    levelCount: 2,
    tournament: { name: "Local Championship", status: "running" },
    timer: { isPaused, remainingSecondsAtCapture: 600 },
    currentLevel: {
      label: "Level 1",
      levelNumber: 1,
      isBreak: false,
      smallBlind: 10,
      bigBlind: 20,
      ante: 0,
      durationMinutes: 10,
    },
    nextLevel: {
      label: "Level 2",
      levelNumber: 2,
      isBreak: false,
      smallBlind: 20,
      bigBlind: 40,
      ante: 0,
      durationMinutes: 10,
    },
    participants: [],
    stats: {
      activePlayers: 0,
      registeredPlayers: 0,
      averageStack: null,
      averageStackInBigBlinds: null,
    },
  };
}

class MockEventSource {
  static latest: MockEventSource | null = null;
  readonly listeners = new Map<
    string,
    Array<(event: MessageEvent<string>) => void>
  >();
  closed = false;
  onerror: ((event: Event) => unknown) | null = null;

  constructor(readonly url: string) {
    MockEventSource.latest = this;
  }

  addEventListener(
    type: string,
    listener: (event: MessageEvent<string>) => void,
  ) {
    const current = this.listeners.get(type) ?? [];
    current.push(listener);
    this.listeners.set(type, current);
  }

  close() {
    this.closed = true;
  }

  emit(type: string, value: unknown) {
    const event = new MessageEvent(type, {
      data: JSON.stringify(value),
    });
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function setupApi() {
  const snapshot = createSnapshot(false);
  const updatedSnapshot = createSnapshot(true);
  let approvalPolls = 0;
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/local/devices/claim" && method === "POST") {
        return jsonResponse(
          {
            request: {
              requestId: PAIRING_REQUEST_ID,
              deviceId: DEVICE_ID,
              role: "remote",
              confirmationCode: "654321",
              expiresAt: Date.now() + 60 * 60_000,
              requestToken: PAIRING_REQUEST_TOKEN,
            },
          },
          201,
        );
      }

      if (
        url === `/api/local/devices/pairing-requests/${PAIRING_REQUEST_ID}` &&
        method === "POST"
      ) {
        approvalPolls += 1;
        return approvalPolls === 1
          ? jsonResponse({ status: "pending" })
          : jsonResponse({
              status: "approved",
              device: {
                deviceId: DEVICE_ID,
                sessionId: "session-1",
                role: "remote",
                expiresAt: Date.now() + 60 * 60_000,
              },
            });
      }

      if (url === `/api/local/devices/${DEVICE_ID}` && method === "GET") {
        return jsonResponse({
          device: {
            deviceId: DEVICE_ID,
            sessionId: "session-1",
            role: "remote",
            createdAt: Date.now(),
            expiresAt: Date.now() + 60 * 60_000,
            lastSeenAt: Date.now(),
          },
        });
      }

      if (
        url === `/api/local/devices/${DEVICE_ID}/commands` &&
        method === "POST"
      ) {
        return jsonResponse({
          status: "applied",
          current: {
            revision: 1,
            snapshot: updatedSnapshot,
          },
          receipt: {
            commandId: JSON.parse(String(init?.body)).commandId,
            status: "applied",
            revision: 1,
            code: null,
            message: null,
            processedAt: Date.now(),
          },
          notification: {
            sessionId: "session-1",
            revision: 1,
          },
        });
      }

      throw new Error(`Unexpected request: ${method} ${url}`);
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("EventSource", MockEventSource);
  return { fetchMock, snapshot };
}

function renderController(deviceId = "") {
  return render(
    <LanguageProvider>
      <LocalServerRemoteController deviceId={deviceId} />
    </LanguageProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  MockEventSource.latest = null;
  window.history.replaceState({}, "", "/");
});

describe("LocalServerRemoteController", () => {
  it("claims a Remote invitation from the fragment and executes a revisioned command", async () => {
    const { fetchMock, snapshot } = setupApi();
    window.history.replaceState(
      {},
      "",
      `/tournaments/remote?mode=local#${PAIRING_TOKEN}`,
    );
    renderController();

    expect(await screen.findByText("654321")).toBeTruthy();
    await waitFor(() => {
      expect(MockEventSource.latest?.url).toBe(
        `/api/local/devices/${DEVICE_ID}/stream`,
      );
    });
    expect(window.location.hash).toBe("");
    expect(window.location.search).toContain(`deviceId=${DEVICE_ID}`);

    MockEventSource.latest?.emit("snapshot", {
      revision: 0,
      snapshot,
    });

    expect(await screen.findByText("Local Championship")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Поставить на паузу" }));

    await waitFor(() => {
      const commandCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).endsWith("/commands") &&
          (init as RequestInit | undefined)?.method === "POST",
      );
      expect(commandCall).toBeDefined();
    });

    const commandCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith("/commands") &&
        (init as RequestInit | undefined)?.method === "POST",
    );
    if (!commandCall) throw new Error("Remote command request was not sent.");
    const body = JSON.parse(String((commandCall[1] as RequestInit).body));
    expect(body.expectedRevision).toBe(0);
    expect(body.command).toEqual({ type: "timer.pause" });
    expect(typeof body.commandId).toBe("string");
    expect(body.commandId.length).toBeGreaterThanOrEqual(16);

    expect(await screen.findByText("Local Championship")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Продолжить таймер" }),
    ).toBeTruthy();
  });

  it("does not allow a Viewer invitation to open the mobile controller", async () => {
    const { fetchMock } = setupApi();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/local/devices/claim" && init?.method === "POST") {
        return jsonResponse(
          {
            request: {
              requestId: PAIRING_REQUEST_ID,
              deviceId: DEVICE_ID,
              role: "viewer",
              confirmationCode: "123456",
              expiresAt: Date.now() + 60 * 60_000,
              requestToken: PAIRING_REQUEST_TOKEN,
            },
          },
          201,
        );
      }
      throw new Error(
        `Unexpected request: ${String(init?.method ?? "GET")} ${url}`,
      );
    });

    window.history.replaceState(
      {},
      "",
      `/tournaments/remote?mode=local#${PAIRING_TOKEN}`,
    );
    renderController();

    expect(await screen.findByText("Нет доступа")).toBeTruthy();
    expect(MockEventSource.latest).toBeNull();
  });

  it("retries the same command after a lost response and accepts its stored receipt", async () => {
    const { fetchMock, snapshot } = setupApi();
    const originalFetch = fetchMock.getMockImplementation();
    if (!originalFetch) {
      throw new Error("Mock fetch implementation is missing.");
    }

    const commandBodies: Array<Record<string, unknown>> = [];
    let loseFirstCommandResponse = true;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (
        url === `/api/local/devices/${DEVICE_ID}/commands` &&
        init?.method === "POST"
      ) {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        commandBodies.push(body);
        if (loseFirstCommandResponse) {
          loseFirstCommandResponse = false;
          throw new TypeError("fetch failed");
        }

        return jsonResponse({
          status: "duplicate",
          current: {
            revision: 1,
            snapshot: createSnapshot(true),
          },
          receipt: {
            commandId: body.commandId,
            status: "applied",
            revision: 1,
            code: null,
            message: null,
            processedAt: Date.now(),
          },
        });
      }

      return originalFetch(input, init);
    });

    window.history.replaceState(
      {},
      "",
      `/tournaments/remote?mode=local#${PAIRING_TOKEN}`,
    );
    renderController();

    await waitFor(() => {
      expect(MockEventSource.latest?.url).toBe(
        `/api/local/devices/${DEVICE_ID}/stream`,
      );
    });
    MockEventSource.latest?.emit("snapshot", {
      revision: 0,
      snapshot,
    });

    fireEvent.click(
      await screen.findByRole("button", { name: "Поставить на паузу" }),
    );

    const retryButton = await screen.findByRole("button", {
      name: "Повторить отправку",
    });
    expect(commandBodies).toHaveLength(1);
    expect(
      await screen.findByText("Команда ожидает подтверждения."),
    ).toBeTruthy();

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(commandBodies).toHaveLength(2);
    });
    expect(commandBodies[1]).toEqual(commandBodies[0]);
    expect(commandBodies[0]).toMatchObject({
      expectedRevision: 0,
      command: { type: "timer.pause" },
    });

    expect(
      await screen.findByText("Изменение принято компьютером организатора."),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Продолжить таймер" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Повторить отправку" }),
    ).toBeNull();
  });
});
