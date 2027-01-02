// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createElement, type ReactNode, StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TournamentTvViewer from "@/components/TournamentTvViewer";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";

function renderWithLanguage(ui: ReactNode) {
  // TV controls use the same persistent language context as the root layout.
  return render(createElement(LanguageProvider, null, ui));
}

function renderWithStrictLanguage(ui: ReactNode) {
  return render(
    createElement(StrictMode, null, createElement(LanguageProvider, null, ui)),
  );
}

const STREAM_ID = "S".repeat(32);
const VIEWER_TOKEN = "V".repeat(43);
const STREAM_PATH = `/api/tournament-tv/streams/${STREAM_ID}`;

const LOCAL_DEVICE_TOKEN = "L".repeat(43);
const LOCAL_DEVICE_ID = "123e4567-e89b-42d3-a456-426614174000";

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly listeners = new Map<string, Array<(event: Event) => void>>();
  closed = false;
  onopen: ((this: EventSource, event: Event) => unknown) | null = null;
  onerror: ((this: EventSource, event: Event) => unknown) | null = null;

  constructor(readonly url: string) {
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, callback: EventListenerOrEventListenerObject) {
    const listener =
      typeof callback === "function"
        ? (callback as (event: Event) => void)
        : (event: Event) => callback.handleEvent(event);
    const current = this.listeners.get(type) ?? [];
    current.push(listener);
    this.listeners.set(type, current);
  }

  close() {
    this.closed = true;
  }

  dispatch(type: string, event: Event = new Event(type)) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  dispatchSnapshot(snapshot: unknown, revision: number) {
    this.dispatch(
      "snapshot",
      new MessageEvent("snapshot", {
        data: JSON.stringify({ revision, snapshot }),
        lastEventId: String(revision),
      }),
    );
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createViewerResponse() {
  const now = Date.now();
  return {
    snapshot: {
      schemaVersion: 1,
      capturedAt: now,
      tournament: { name: "First connection", status: "running" },
      timer: { isPaused: true, remainingSecondsAtCapture: 60 },
      currentLevel: {
        label: "Уровень 1",
        levelNumber: 1,
        isBreak: false,
        smallBlind: 100,
        bigBlind: 200,
        ante: 25,
        durationMinutes: 15,
      },
      nextLevel: {
        label: "Уровень 2",
        levelNumber: 2,
        isBreak: false,
        smallBlind: 150,
        bigBlind: 300,
        ante: 50,
        durationMinutes: 15,
      },
      participants: [],
      stats: {
        activePlayers: 0,
        registeredPlayers: 0,
        averageStack: 25_000,
        averageStackInBigBlinds: 125,
      },
      revision: 1,
      publishedAt: now,
      serverDeadlineAt: null,
    },
    serverNow: now,
    lastHeartbeatAt: now,
    connectionStatus: "online" as const,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(window.history.state, "", "/");
  window.sessionStorage.clear();
  usePokerStore.getState().setTheme("light");
  MockEventSource.instances = [];
});

describe("TournamentTvViewer initial connection", () => {
  it("allows switching themes from the TV screen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(createViewerResponse())),
    );
    usePokerStore.getState().setTheme("navy");

    renderWithLanguage(
      createElement(TournamentTvViewer, { streamId: STREAM_ID }),
    );

    await screen.findByTestId("tournament-tv-name");
    expect(document.documentElement.classList.contains("navy")).toBe(true);

    fireEvent.click(
      screen.getByRole("button", { name: "Светло: светлая тема" }),
    );

    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("navy")).toBe(false);
  });

  it("updates the fullscreen control label and exits fullscreen", async () => {
    const originalFullscreenEnabled = Object.getOwnPropertyDescriptor(
      document,
      "fullscreenEnabled",
    );
    const originalFullscreenElement = Object.getOwnPropertyDescriptor(
      document,
      "fullscreenElement",
    );
    const originalRequestFullscreen = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "requestFullscreen",
    );
    const originalExitFullscreen = Object.getOwnPropertyDescriptor(
      document,
      "exitFullscreen",
    );

    Object.defineProperty(document, "fullscreenEnabled", {
      configurable: true,
      value: true,
    });

    const requestFullscreen = vi.fn(function (this: HTMLElement) {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: this,
      });
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    const exitFullscreen = vi.fn(async () => {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: null,
      });
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });

    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => jsonResponse(createViewerResponse())),
      );
      renderWithLanguage(
        createElement(TournamentTvViewer, { streamId: STREAM_ID }),
      );

      await screen.findByTestId("tournament-tv-name");
      const enterButton = await screen.findByRole("button", {
        name: "На весь экран",
      });

      fireEvent.click(enterButton);

      const exitButton = await screen.findByRole("button", {
        name: "Выйти из полного экрана",
      });
      expect(requestFullscreen).toHaveBeenCalledOnce();

      fireEvent.click(exitButton);

      await waitFor(() => {
        expect(
          screen.queryByRole("button", { name: "На весь экран" }),
        ).not.toBeNull();
      });
      expect(exitFullscreen).toHaveBeenCalledOnce();
    } finally {
      if (originalFullscreenEnabled) {
        Object.defineProperty(
          document,
          "fullscreenEnabled",
          originalFullscreenEnabled,
        );
      } else {
        Reflect.deleteProperty(document, "fullscreenEnabled");
      }
      if (originalFullscreenElement) {
        Object.defineProperty(
          document,
          "fullscreenElement",
          originalFullscreenElement,
        );
      } else {
        Reflect.deleteProperty(document, "fullscreenElement");
      }
      if (originalRequestFullscreen) {
        Object.defineProperty(
          HTMLElement.prototype,
          "requestFullscreen",
          originalRequestFullscreen,
        );
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
      }
      if (originalExitFullscreen) {
        Object.defineProperty(
          document,
          "exitFullscreen",
          originalExitFullscreen,
        );
      } else {
        Reflect.deleteProperty(document, "exitFullscreen");
      }
    }
  });

  it("reclaims viewer access when the first snapshot GET races cookie availability", async () => {
    window.history.replaceState(
      window.history.state,
      "",
      `/tournaments/tv?id=${STREAM_ID}#${VIEWER_TOKEN}`,
    );

    let resolveClaim!: (response: Response) => void;
    const claimResponse = new Promise<Response>((resolve) => {
      resolveClaim = resolve;
    });
    let claimRequests = 0;
    let snapshotRequests = 0;
    let viewerClaimed = false;

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL): Promise<Response> => {
        const url = String(input);

        if (url === `${STREAM_PATH}/claim`) {
          claimRequests += 1;
          if (claimRequests <= 2) {
            const response = await claimResponse;
            viewerClaimed = response.ok;
            return response;
          }
          viewerClaimed = true;
          return jsonResponse({ status: "claimed" });
        }

        if (url === STREAM_PATH) {
          snapshotRequests += 1;
          if (snapshotRequests === 1 || !viewerClaimed) {
            return jsonResponse({ error: "unauthorized" }, 401);
          }
          return jsonResponse(createViewerResponse());
        }

        throw new Error(`Unexpected request: ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithStrictLanguage(
      createElement(TournamentTvViewer, { streamId: STREAM_ID }),
    );

    await waitFor(() => expect(claimRequests).toBe(2));
    expect(snapshotRequests).toBe(0);
    expect(window.location.hash).toBe(`#${VIEWER_TOKEN}`);

    resolveClaim(jsonResponse({ status: "claimed" }));

    const tournamentName = await screen.findByTestId("tournament-tv-name");
    expect(tournamentName.textContent).toBe("First connection");
    expect(screen.getByTestId("tournament-tv-current-level").textContent).toBe(
      "Уровень 1",
    );
    expect(screen.getByTestId("tournament-tv-small-blind").textContent).toBe(
      "100",
    );
    expect(screen.getByTestId("tournament-tv-big-blind").textContent).toBe(
      "200",
    );
    expect(
      screen.getByTestId("tournament-tv-current-ante").textContent,
    ).toContain("25");
    expect(screen.getByTestId("tournament-tv-next-level").textContent).toBe(
      "Уровень 2",
    );
    expect(
      screen.getByTestId("tournament-tv-next-blinds").textContent,
    ).toContain("150 / 300");
    expect(
      screen
        .getByTestId("tournament-tv-average-stack")
        .textContent?.replace(/\s/g, ""),
    ).toBe("25000");
    expect(window.location.hash).toBe("");
    expect(claimRequests).toBe(3);
    expect(snapshotRequests).toBe(2);
  });

  it("shows a confirmation code and waits for Host approval before opening the TV stream", async () => {
    const pairingToken = "T".repeat(43);
    const expiresAt = Date.now() + 60_000;
    let statusPolls = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/local/devices/claim" && method === "POST") {
          const body = JSON.parse(String(init?.body)) as Record<
            string,
            string
          >;
          expect(body.token).toBe(pairingToken);
          expect(body.requestToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
          expect(body.deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
          return jsonResponse(
            {
              request: {
                role: "viewer",
                confirmationCode: "482915",
                expiresAt,
                status: "pending",
              },
            },
            202,
          );
        }

        if (
          url === "/api/local/devices/claim/status" &&
          method === "POST"
        ) {
          statusPolls += 1;
          if (statusPolls === 1) {
            return jsonResponse({ status: "pending", expiresAt }, 202);
          }
          return jsonResponse({
            status: "approved",
            device: {
              deviceId: LOCAL_DEVICE_ID,
              sessionId: "session-local-tv",
              role: "viewer",
              expiresAt: Date.now() + 60 * 60_000,
            },
          });
        }

        throw new Error(`Unexpected request: ${method} ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", MockEventSource);
    window.history.replaceState(
      window.history.state,
      "",
      `/tournaments/tv?mode=local#${pairingToken}`,
    );

    renderWithLanguage(
      createElement(TournamentTvViewer, {
        streamId: "",
        localMode: true,
      }),
    );

    expect(await screen.findByText("482915")).toBeTruthy();
    expect(MockEventSource.instances).toHaveLength(0);
    expect(window.location.hash).toBe("");

    await waitFor(() => {
      expect(
        MockEventSource.instances.filter((instance) => !instance.closed),
      ).toHaveLength(1);
    });

    expect(statusPolls).toBeGreaterThanOrEqual(2);
    expect(window.location.search).toContain(`deviceId=${LOCAL_DEVICE_ID}`);
    expect(
      window.sessionStorage.getItem("twosevencall:local-device-pairing:viewer"),
    ).toBeNull();
  });

  it("renders SSE snapshots for a device session approved by the Host", async () => {
    window.history.replaceState(
      window.history.state,
      "",
      `/tournaments/tv?mode=local&deviceId=${LOCAL_DEVICE_ID}`,
    );

    const fetchMock = vi.fn(async () => {
      throw new Error(
        "An approved Viewer should connect through its device session without another claim request.",
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", MockEventSource);

    renderWithStrictLanguage(
      createElement(TournamentTvViewer, {
        streamId: "",
        localMode: true,
        deviceId: LOCAL_DEVICE_ID,
      }),
    );

    await waitFor(() => {
      expect(
        MockEventSource.instances.filter((instance) => !instance.closed),
      ).toHaveLength(1);
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(MockEventSource.instances[0]?.url).toBe(
      `/api/local/devices/${LOCAL_DEVICE_ID}/stream`,
    );
    expect(window.location.search).toContain(`deviceId=${LOCAL_DEVICE_ID}`);
    expect(window.location.hash).toBe("");

    const source = MockEventSource.instances.find(
      (instance) => !instance.closed,
    );
    source?.dispatchSnapshot(createViewerResponse().snapshot, 0);

    const tournamentName = await screen.findByTestId("tournament-tv-name");
    expect(tournamentName.textContent).toBe("First connection");
    expect(source?.closed).toBe(false);

    source?.dispatch("heartbeat");
    expect(
      screen.getByTestId("tournament-tv-live-status").textContent,
    ).toContain("В эфире");

    source?.dispatch("access-revoked");
    await screen.findByRole("heading", { name: "Не удалось подключиться" });
    expect(source?.closed).toBe(true);
  });

  it("keeps the last snapshot visible offline and recovers when the EventSource reconnects", async () => {
    window.history.replaceState(
      window.history.state,
      "",
      `/tournaments/tv?mode=local&deviceId=${LOCAL_DEVICE_ID}`,
    );
    const fetchMock = vi.fn(async () => {
      throw new Error(
        "The access check is unavailable while the stream is offline.",
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", MockEventSource);

    renderWithLanguage(
      createElement(TournamentTvViewer, {
        streamId: "",
        localMode: true,
        deviceId: LOCAL_DEVICE_ID,
      }),
    );

    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });
    const source = MockEventSource.instances[0];
    const initialSnapshot = createViewerResponse().snapshot;
    source?.dispatchSnapshot(initialSnapshot, 4);

    expect((await screen.findByTestId("tournament-tv-name")).textContent).toBe(
      "First connection",
    );

    source?.onerror?.call(source as unknown as EventSource, new Event("error"));

    expect(
      await screen.findByTestId("tournament-tv-connection-warning"),
    ).toBeTruthy();
    expect(screen.getByTestId("tournament-tv-name").textContent).toBe(
      "First connection",
    );
    expect(source?.closed).toBe(false);

    source?.dispatchSnapshot(
      {
        ...initialSnapshot,
        tournament: {
          ...initialSnapshot.tournament,
          name: "Recovered after reconnect",
        },
      },
      5,
    );

    await waitFor(() => {
      expect(screen.getByTestId("tournament-tv-name").textContent).toBe(
        "Recovered after reconnect",
      );
    });
    expect(screen.queryByTestId("tournament-tv-connection-warning")).toBeNull();
    expect(source?.closed).toBe(false);
  });

  it("restores a previously claimed local device without a pairing token", async () => {
    window.history.replaceState(
      window.history.state,
      "",
      `/tournaments/tv?mode=local&deviceId=${LOCAL_DEVICE_ID}`,
    );
    const fetchMock = vi.fn(async () => {
      throw new Error(
        "A restored device should connect without a claim request.",
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", MockEventSource);

    renderWithLanguage(
      createElement(TournamentTvViewer, {
        streamId: "",
        localMode: true,
        deviceId: LOCAL_DEVICE_ID,
      }),
    );

    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(MockEventSource.instances[0]?.url).toBe(
      `/api/local/devices/${LOCAL_DEVICE_ID}/stream`,
    );

    MockEventSource.instances[0]?.dispatchSnapshot(
      createViewerResponse().snapshot,
      1,
    );
    await screen.findByTestId("tournament-tv-name");
  });
});
