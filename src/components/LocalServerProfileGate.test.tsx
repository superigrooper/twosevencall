// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerProfileGate from "@/components/LocalServerProfileGate";
import { LocalServerProfileProvider } from "@/components/LocalServerProfileProvider";
import { LanguageProvider } from "@/i18n/LanguageProvider";

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderGate() {
  return render(
    <LanguageProvider>
      <LocalServerProfileProvider>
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
});

describe("LocalServerProfileGate", () => {
  it("keeps the existing web application when the local profile is disabled", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderGate();

    expect(await screen.findByText("WEB PROFILE CONTENT")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/local/health",
      expect.objectContaining({ cache: "no-store" }),
    );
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
        jsonResponse(
          {
            templates: [],
          },
        ),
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

    renderGate();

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
