// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerDeviceManager from "@/components/LocalServerDeviceManager";
import { LanguageProvider } from "@/i18n/LanguageProvider";

const NOW = Date.now();

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setupApi() {
  let devices = [
    {
      deviceId: "device-viewer-123",
      sessionId: "session-1",
      role: "viewer",
      createdAt: NOW - 60_000,
      expiresAt: NOW + 60 * 60_000,
      lastSeenAt: NOW,
      revokedAt: null,
    },
  ];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const method = init?.method ?? "GET";

      if (path === "/api/local/network") {
        return jsonResponse({
          addresses: [{ interfaceName: "en0", address: "192.168.1.55" }],
        });
      }

      if (
        path === "/api/local/sessions/session-1/devices/pairings" &&
        method === "POST"
      ) {
        const payload = JSON.parse(String(init?.body)) as {
          role: "viewer" | "remote";
        };
        return jsonResponse(
          {
            pairing: {
              token:
                payload.role === "remote" ? "b".repeat(43) : "a".repeat(43),
              role: payload.role,
              createdAt: NOW,
              expiresAt: NOW + 5 * 60_000,
            },
          },
          201,
        );
      }

      if (
        path === "/api/local/sessions/session-1/devices/pairings" &&
        method === "DELETE"
      ) {
        return jsonResponse({ revokedPairings: 1 });
      }

      if (
        path === "/api/local/sessions/session-1/devices/device-viewer-123" &&
        method === "DELETE"
      ) {
        devices = [];
        return jsonResponse({ revoked: true, deviceId: "device-viewer-123" });
      }

      if (
        path === "/api/local/sessions/session-1/devices" &&
        method === "DELETE"
      ) {
        devices = [];
        return jsonResponse({ revokedDevices: 1, revokedPairings: 0 });
      }

      if (
        path === "/api/local/sessions/session-1/devices/requests" &&
        method === "GET"
      ) {
        return jsonResponse({ requests: [] });
      }

      if (
        path === "/api/local/sessions/session-1/devices" &&
        method === "GET"
      ) {
        return jsonResponse({ devices });
      }

      throw new Error(`Unexpected request: ${method} ${path}`);
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderManager(canCreatePairings = true) {
  return render(
    <LanguageProvider>
      <LocalServerDeviceManager
        sessionId="session-1"
        canCreatePairings={canCreatePairings}
      />
    </LanguageProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("LocalServerDeviceManager", () => {
  it("loads the LAN address and connected devices when expanded", async () => {
    const fetchMock = setupApi();
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Устройства и QR-подключение" }),
    );

    expect(await screen.findByText("Экран просмотра (Viewer)")).toBeTruthy();
    expect(screen.getByText("192.168.1.55 · en0")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/local/network",
      expect.objectContaining({
        cache: "no-store",
        credentials: "same-origin",
      }),
    );
  });

  it("creates a QR invitation with the token only in the URL fragment", async () => {
    const fetchMock = setupApi();
    const { container } = renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Устройства и QR-подключение" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Создать QR для телевизора" }),
    );

    const input = await screen.findByRole("textbox", {
      name: "Ссылка для подключения",
    });
    const url = new URL((input as HTMLInputElement).value);
    expect(url.hostname).toBe("192.168.1.55");
    expect(url.pathname).toBe("/tournaments/tv");
    expect(url.search).toBe("?mode=local");
    expect(url.hash).toBe(`#${"a".repeat(43)}`);
    expect(container.querySelector("svg")).not.toBeNull();

    const postCall = fetchMock.mock.calls.find(
      ([path, init]) =>
        String(path).endsWith("/devices/pairings") &&
        (init as RequestInit | undefined)?.method === "POST",
    );
    if (!postCall) throw new Error("Pairing request was not sent.");
    const postInit = postCall[1];
    if (!postInit) throw new Error("Pairing request has no options.");
    expect(JSON.parse(String(postInit.body))).toEqual({
      role: "viewer",
    });
  });

  it("creates a Remote QR link for the local mobile controller", async () => {
    const fetchMock = setupApi();
    const { container } = renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Устройства и QR-подключение" }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Создать QR для мобильного пульта",
      }),
    );

    const input = await screen.findByRole("textbox", {
      name: "Ссылка для подключения",
    });
    const url = new URL((input as HTMLInputElement).value);
    expect(url.hostname).toBe("192.168.1.55");
    expect(url.pathname).toBe("/tournaments/remote");
    expect(url.search).toBe("?mode=local");
    expect(url.hash).toBe(`#${"b".repeat(43)}`);
    expect(container.querySelector("svg")).not.toBeNull();

    const postCall = fetchMock.mock.calls.find(
      ([requestPath, init]) =>
        String(requestPath).endsWith("/devices/pairings") &&
        (init as RequestInit | undefined)?.method === "POST",
    );
    if (!postCall) throw new Error("Remote pairing request was not sent.");
    const postInit = postCall[1];
    if (!postInit) throw new Error("Remote pairing request has no options.");
    expect(JSON.parse(String(postInit.body))).toEqual({ role: "remote" });
  });

  it("revokes one device only after the Host confirms the action", async () => {
    const fetchMock = setupApi();
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Устройства и QR-подключение" }),
    );
    const device = await screen.findByText("ID: device-viewer-123");
    const listItem = device.closest("li");
    if (!listItem) throw new Error("Device list item was not rendered.");

    fireEvent.click(
      within(listItem).getByRole("button", { name: "Отключить" }),
    );
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(
      screen.getByText(
        "Устройство будет отключено от турнира. Его открытая ТВ-страница или пульт потеряют доступ.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Отозвать доступ" }));
    await waitFor(() => {
      expect(screen.queryByText("ID: device-viewer-123")).toBeNull();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/local/sessions/session-1/devices/device-viewer-123",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("does not offer pairing creation for a completed tournament", async () => {
    setupApi();
    renderManager(false);

    fireEvent.click(
      screen.getByRole("button", { name: "Устройства и QR-подключение" }),
    );

    expect(
      await screen.findByText(
        "Новые устройства можно подключить только пока турнир запущен.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Создать QR для телевизора" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Создать QR для мобильного пульта",
      }),
    ).toBeNull();
  });
});
