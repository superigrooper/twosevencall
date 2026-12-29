"use client";

import { useEffect, useRef } from "react";
import StorageRecoveryNotice from "@/components/StorageRecoveryNotice";
import { useLocalServerProfile } from "@/components/LocalServerProfileProvider";
import { useHorseStore } from "@/store/useHorseStore";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { Theme } from "@/types/poker";
import { notifyExternalStorageChange } from "@/utils/createSafeJSONStorage";

declare global {
  interface Window {
    __RAISE_UP_HYDRATED?: boolean;
    __RAISE_UP_PENDING_THEME?: Theme;
  }
}

const PERSISTENCE_REQUEST_KEY = "raise-up-persistence-requested-v1";
let persistenceRequestInFlight = false;

async function requestPersistentStorage(): Promise<void> {
  if (persistenceRequestInFlight || typeof navigator === "undefined") return;

  const storageManager = navigator.storage;
  if (
    !storageManager ||
    typeof storageManager.persisted !== "function" ||
    typeof storageManager.persist !== "function"
  ) {
    return;
  }

  persistenceRequestInFlight = true;
  try {
    if (await storageManager.persisted()) return;

    try {
      if (window.localStorage.getItem(PERSISTENCE_REQUEST_KEY) === "1") {
        return;
      }
      window.localStorage.setItem(PERSISTENCE_REQUEST_KEY, "1");
    } catch {
      // Storage persistence may still be requested when the marker cannot be saved.
    }

    await storageManager.persist();
  } catch {
    // The backup page keeps a manual retry path when the browser declines or
    // cannot complete the automatic request.
  } finally {
    persistenceRequestInFlight = false;
  }
}

function hasStoredThemePreference(): boolean {
  try {
    const serialized = localStorage.getItem("poker-timer");
    if (!serialized) return false;

    const parsed: unknown = JSON.parse(serialized);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("state" in parsed) ||
      typeof parsed.state !== "object" ||
      parsed.state === null ||
      !("theme" in parsed.state)
    ) {
      return false;
    }

    return parsed.state.theme === "light" || parsed.state.theme === "navy";
  } catch {
    return false;
  }
}

function getSystemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "navy"
    : "light";
}

export function HydrationProvider({ children }: { children: React.ReactNode }) {
  const hasHydrated = usePokerStore((state) => state._hasHydrated);
  const { state: profileState } = useLocalServerProfile();
  const isWebProfile =
    profileState.status === "ready" && profileState.profile === "web";
  const pokerHydrationStarted = useRef(false);
  const tournamentHydrationStarted = useRef(false);

  useEffect(() => {
    const handleThemeChoice = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const button = target.closest<HTMLButtonElement>("[data-theme-choice]");
      const theme = button?.dataset.themeChoice;
      if (theme === "navy" || theme === "light") {
        usePokerStore.getState().setTheme(theme);
      }
    };

    // Delegate theme clicks at the application shell so they still work
    // while a child route or control is waiting for selective hydration.
    document.addEventListener("click", handleThemeChoice, true);
    return () => document.removeEventListener("click", handleThemeChoice, true);
  }, []);

  useEffect(() => {
    if (profileState.status === "checking") return;

    const hydrate = async () => {
      if (!pokerHydrationStarted.current) {
        pokerHydrationStarted.current = true;
        const hasStoredTheme = hasStoredThemePreference();

        try {
          await usePokerStore.persist.rehydrate();
        } catch (error) {
          console.error(
            "[HydrationProvider] Не удалось восстановить настройки.",
            error,
          );
        } finally {
          // A click can happen before React attaches the button handlers.
          // Apply that early choice after persisted state has been merged.
          const pendingTheme = window.__RAISE_UP_PENDING_THEME;
          const hasPendingTheme =
            pendingTheme === "navy" || pendingTheme === "light";
          if (hasPendingTheme) {
            usePokerStore.getState().setTheme(pendingTheme);
            delete window.__RAISE_UP_PENDING_THEME;
          }

          // Keep the theme controls usable even if browser storage fails.
          usePokerStore.getState().setHasHydrated(true);
          window.__RAISE_UP_HYDRATED = true;

          const state = usePokerStore.getState();
          if (
            !hasStoredTheme &&
            !hasPendingTheme &&
            !state._themeSelectedManually
          ) {
            state.setTheme(getSystemTheme());
          }
        }
      }

      if (isWebProfile && !tournamentHydrationStarted.current) {
        tournamentHydrationStarted.current = true;
        try {
          await useTournamentStore.persist.rehydrate();
        } catch (error) {
          console.error(
            "[HydrationProvider] Не удалось восстановить турниры.",
            error,
          );
        }
        // Request persistent storage only for the browser-owned web profile.
        void requestPersistentStorage();
      }
    };

    void hydrate();
  }, [hasHydrated, isWebProfile, profileState.status]);

  // Cross-tab synchronization is limited to stores owned by the active profile.
  useEffect(() => {
    if (profileState.status === "checking") return;

    let syncQueue = Promise.resolve();

    const handleStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== window.localStorage) {
        return;
      }

      if (
        event.key !== "poker-timer" &&
        event.key !== "raise-up-tournaments" &&
        event.key !== "horse-mode"
      ) {
        return;
      }

      if (event.key === "raise-up-tournaments" && !isWebProfile) return;

      syncQueue = syncQueue.then(async () => {
        try {
          if (event.key === "poker-timer") {
            if (!usePokerStore.getState().isPaused) {
              notifyExternalStorageChange(event.key, event.newValue);
              return;
            }

            await usePokerStore.persist.rehydrate();
            const theme = usePokerStore.getState().theme;
            document.documentElement.classList.remove("dark", "navy", "light");
            document.documentElement.classList.add(theme);
          } else if (event.key === "raise-up-tournaments" && isWebProfile) {
            const tournamentState = useTournamentStore.getState();
            const activeSession = tournamentState.sessions.find(
              (session) => session.id === tournamentState.activeSessionId,
            );
            if (activeSession?.status === "running") {
              notifyExternalStorageChange(event.key, event.newValue);
              return;
            }

            await useTournamentStore.persist.rehydrate();
          } else if (
            event.key === "horse-mode" &&
            useHorseStore.getState()._hasHydrated
          ) {
            const horseState = useHorseStore.getState();
            if (horseState.isStarted && !horseState.isFinished) {
              notifyExternalStorageChange(event.key, event.newValue);
              return;
            }

            await useHorseStore.persist.rehydrate();
          }
        } catch (error) {
          console.error(
            "[HydrationProvider] Не удалось синхронизировать данные из другой вкладки.",
            error,
          );
        }
      });
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [isWebProfile, profileState.status]);

  // Subscribe to system theme changes for the duration of the session.
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const handleChange = (event: MediaQueryListEvent) => {
      const currentTheme = usePokerStore.getState().theme;
      const previousSystemTheme: Theme = event.matches ? "light" : "navy";
      const nextSystemTheme: Theme = event.matches ? "navy" : "light";

      if (currentTheme === previousSystemTheme) {
        usePokerStore.getState().setTheme(nextSystemTheme);
      }
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  return (
    <>
      {isWebProfile && <StorageRecoveryNotice />}
      {children}
    </>
  );
}
