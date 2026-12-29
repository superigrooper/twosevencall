// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HydrationProvider } from "@/components/HydrationProvider";
import { LocalServerProfileProvider } from "@/components/LocalServerProfileProvider";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HydrationProvider in the local profile", () => {
  it("does not hydrate browser tournament storage in local mode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "ok",
            profile: "local",
            storage: "sqlite",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
    const tournamentRehydrate = vi.spyOn(
      useTournamentStore.persist,
      "rehydrate",
    );

    render(
      <LanguageProvider>
        <LocalServerProfileProvider initialProfile="local">
          <HydrationProvider>
            <p>Local shell</p>
          </HydrationProvider>
        </LocalServerProfileProvider>
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(usePokerStore.getState()._hasHydrated).toBe(true);
    });

    expect(tournamentRehydrate).not.toHaveBeenCalled();
    expect(useTournamentStore.getState()._hasHydrated).toBe(false);
  });
});
