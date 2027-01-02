// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerProfileGate from "@/components/LocalServerProfileGate";
import { LocalServerProfileProvider } from "@/components/LocalServerProfileProvider";
import { LanguageProvider } from "@/i18n/LanguageProvider";

const { usePathnameMock } = vi.hoisted(() => ({
  usePathnameMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: usePathnameMock,
}));

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderGate(initialProfile: "web" | "local", pathname = "/") {
  usePathnameMock.mockReturnValue(pathname);

  return render(
    <LanguageProvider>
      <LocalServerProfileProvider initialProfile={initialProfile}>
        <LocalServerProfileGate>
          <p>WEB PROFILE CONTENT</p>
        </LocalServerProfileGate>
      </LocalServerProfileProvider>
    </LanguageProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePathnameMock.mockReset();
});

describe("LocalServerProfileGate", () => {
  it("keeps the existing web application when the local profile is disabled", () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    renderGate("web");

    expect(screen.getByText("WEB PROFILE CONTENT")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["/tournaments/tv", "/tournaments/remote"])(
    "allows the local device route %s to render without host bootstrap",
    async (pathname) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ status: "ok", profile: "local", storage: "sqlite" }),
        );
      vi.stubGlobal("fetch", fetchMock);

      renderGate("local", pathname);

      expect(await screen.findByText("WEB PROFILE CONTENT")).toBeTruthy();
      expect(screen.queryByText("Подключение организатора")).toBeNull();
      expect(screen.queryByLabelText("Bootstrap-секрет")).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("fails closed when the server says local mode but the local API is disabled", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    renderGate("local");

    expect(await screen.findByText("Локальный сервер недоступен")).toBeTruthy();
    expect(screen.queryByText("WEB PROFILE CONTENT")).toBeNull();
  });

  it("requires Host authentication and loads SQLite sessions after bootstrap", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ status: "ok", profile: "local", storage: "sqlite" }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: "unauthorized",
            message: "Требуется активная сессия организатора.",
          },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          templates: [],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          authenticated: true,
          role: "host",
          expiresInSeconds: 86400,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          sessions: [
            {
              revision: 4,
              session: {
                id: "session-1",
                name: "Friday Poker",
                status: "running",
                updatedAt: 1_798_500_000_000,
                gameType: "standard",
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ templates: [] }));
    vi.stubGlobal("fetch", fetchMock);

    renderGate("local");

    const tokenInput = await screen.findByLabelText("Bootstrap-секрет");
    expect(screen.queryByText("WEB PROFILE CONTENT")).toBeNull();

    fireEvent.change(tokenInput, { target: { value: "local-host-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Подключиться" }));

    expect(await screen.findByText("Friday Poker")).toBeTruthy();
    expect(screen.getByText("Подключено")).toBeTruthy();
    expect(screen.getByText("r4")).toBeTruthy();

    const bootstrapCall = fetchMock.mock.calls[3];
    const headers = new Headers(
      (bootstrapCall?.[1] as RequestInit | undefined)?.headers,
    );
    expect(bootstrapCall?.[0]).toBe("/api/local/auth/bootstrap");
    expect(headers.get("Authorization")).toBe("Bearer local-host-secret");
    expect(screen.queryByDisplayValue("local-host-secret")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
