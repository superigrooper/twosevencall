"use client";

import { useEffect, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  cleanupDevelopmentServiceWorker,
  isApplicationServiceWorker,
} from "@/lib/serviceWorkerDevelopmentCleanup";

const DEVELOPMENT_SERVICE_WORKER_RELOAD_KEY =
  "twosevencall:dev-service-worker-cleanup-reload";
let developmentServiceWorkerCleanupPromise: Promise<void> | null = null;

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type InstallPlatform =
  "ios" | "android" | "safari-mac" | "chromium-desktop" | "desktop";

declare global {
  interface Window {
    __RAISE_UP_INSTALL_PROMPT?: InstallPromptEvent;
  }
}

interface PwaControlsProps {
  showInstallButton?: boolean;
  showOnlineStatus?: boolean;
}

export default function PwaControls({
  showInstallButton = true,
  showOnlineStatus = true,
}: PwaControlsProps) {
  const { t } = useLanguage();
  const [isOnline, setIsOnline] = useState(true);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(
    null,
  );
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");
  const [isInstalled, setIsInstalled] = useState(false);
  const installButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showInstallHelp) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setShowInstallHelp(false);
      window.requestAnimationFrame(() => installButtonRef.current?.focus());
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showInstallHelp]);

  useEffect(() => {
    const updateConnection = () => setIsOnline(navigator.onLine);
    const syncInstallPrompt = () => {
      if (window.__RAISE_UP_INSTALL_PROMPT) {
        setInstallPrompt(window.__RAISE_UP_INSTALL_PROMPT);
        setShowInstallHelp(false);
      }
    };
    const handleAppInstalled = () => {
      window.__RAISE_UP_INSTALL_PROMPT = undefined;
      setInstallPrompt(null);
      setShowInstallHelp(false);
      setIsInstalled(true);
    };

    const userAgent = navigator.userAgent;
    const isIOS =
      /iPhone|iPad|iPod/i.test(userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(userAgent);
    const isSafari =
      /Safari/i.test(userAgent) &&
      !/Chrome|Chromium|CriOS|Edg/i.test(userAgent);
    const isChromium = /Chrome|Chromium|CriOS|Edg/i.test(userAgent);

    if (isIOS) setPlatform("ios");
    else if (isAndroid) setPlatform("android");
    else if (isSafari) setPlatform("safari-mac");
    else if (isChromium) setPlatform("chromium-desktop");

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const handleOfflineNavigation = (event: MouseEvent) => {
      if (
        navigator.onLine ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;

      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (
        !link ||
        link.hasAttribute("download") ||
        (link.target && link.target !== "_self")
      ) {
        return;
      }

      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search &&
        destination.hash
      ) {
        return;
      }

      // Next.js client navigation requests an RSC payload. While offline,
      // use a full document navigation so the service worker can return
      // the cached HTML page instead.
      event.preventDefault();
      window.location.assign(destination.href);
    };

    updateConnection();
    syncInstallPrompt();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    window.addEventListener("raiseupinstallprompt", syncInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    document.addEventListener("click", handleOfflineNavigation, true);

    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/" })
          .catch((error: unknown) => {
            console.error(
              "Не удалось зарегистрировать Service Worker TWOSEVENCALL:",
              error,
            );
          });
      } else {
        const appWorkerControlsThisPage = isApplicationServiceWorker(
          navigator.serviceWorker.controller,
          window.location.origin,
        );

        if (!appWorkerControlsThisPage) {
          try {
            window.sessionStorage.removeItem(
              DEVELOPMENT_SERVICE_WORKER_RELOAD_KEY,
            );
          } catch {
            // Session storage is optional; cleanup still proceeds.
          }
        }

        if (!developmentServiceWorkerCleanupPromise) {
          developmentServiceWorkerCleanupPromise =
            cleanupDevelopmentServiceWorker(
              window.location.origin,
              navigator.serviceWorker,
              window.caches,
            )
              .then(() => {
                if (!appWorkerControlsThisPage) return;

                let shouldReload = false;
                try {
                  const alreadyReloaded =
                    window.sessionStorage.getItem(
                      DEVELOPMENT_SERVICE_WORKER_RELOAD_KEY,
                    ) === "1";
                  if (alreadyReloaded) {
                    window.sessionStorage.removeItem(
                      DEVELOPMENT_SERVICE_WORKER_RELOAD_KEY,
                    );
                  } else {
                    window.sessionStorage.setItem(
                      DEVELOPMENT_SERVICE_WORKER_RELOAD_KEY,
                      "1",
                    );
                    shouldReload = true;
                  }
                } catch {
                  // Do not risk a reload loop when session storage is unavailable.
                }

                if (shouldReload) window.location.reload();
              })
              .catch((error: unknown) => {
                developmentServiceWorkerCleanupPromise = null;
                console.error(
                  "Не удалось очистить Service Worker и кеш разработки TWOSEVENCALL:",
                  error,
                );
              });
        }
      }
    }

    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener("raiseupinstallprompt", syncInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      document.removeEventListener("click", handleOfflineNavigation, true);
    };
  }, []);

  const installInstructions =
    platform === "ios"
      ? t("Открой сайт в Safari, нажми «Поделиться» и выбери «На экран Домой».")
      : platform === "android"
        ? t(
            "В Chrome открой меню ⋮ и выбери «Установить приложение» или «Добавить на главный экран».",
          )
        : platform === "safari-mac"
          ? t(
              "В Safari нажми «Поделиться» в панели инструментов и выбери «Добавить в Dock».",
            )
          : platform === "chromium-desktop"
            ? t(
                "В Chrome открой меню ⋮ → «Трансляция, сохранение и отправка» → «Установить страницу как приложение». Также значок установки может появиться справа в адресной строке.",
              )
            : t(
                "Открой меню браузера и найди команду «Установить приложение» или «Добавить на главный экран».",
              );

  const installApp = async () => {
    if (!installPrompt) {
      setShowInstallHelp((current) => !current);
      return;
    }

    const prompt = installPrompt;
    window.__RAISE_UP_INSTALL_PROMPT = undefined;
    setInstallPrompt(null);

    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome === "accepted") {
        setIsInstalled(true);
        setShowInstallHelp(false);
      } else {
        setShowInstallHelp(true);
      }
    } catch (error) {
      console.error("Не удалось открыть установку TWOSEVENCALL:", error);
      setShowInstallHelp(true);
    }
  };

  return (
    <div className="relative flex shrink-0 items-center gap-1 lg:gap-2">
      {showOnlineStatus && (
        <span
          aria-live="polite"
          aria-atomic="true"
          data-testid="app-online-status"
          title={t(
            isOnline
              ? "Есть подключение к интернету"
              : "Нет подключения к интернету",
          )}
          className={
            isOnline
              ? "inline-flex items-center gap-1 rounded-full bg-[var(--ru-color-surface-muted)] px-1.5 py-1 text-xs font-bold text-[var(--ru-color-success)]   sm:px-2"
              : "inline-flex items-center gap-1 rounded-full bg-[var(--ru-color-surface-muted)] px-1.5 py-1 text-xs font-bold text-[var(--ru-color-warning)]   sm:px-2"
          }
        >
          <span aria-hidden="true">●</span>
          <span className="sr-only lg:not-sr-only">
            {t(isOnline ? "Онлайн" : "Офлайн")}
          </span>
        </span>
      )}

      {showInstallButton && !isInstalled && (
        <button
          ref={installButtonRef}
          type="button"
          onClick={installApp}
          aria-label={
            installPrompt
              ? t("Установить TWOSEVENCALL")
              : t("Как установить TWOSEVENCALL")
          }
          title={
            installPrompt
              ? t("Установить приложение")
              : t("Как установить приложение")
          }
          aria-expanded={showInstallHelp}
          aria-haspopup="dialog"
          aria-controls="pwa-install-help"
          className="inline-flex min-h-9 min-w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-1.5 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] lg:min-h-10 lg:min-w-9 lg:px-3 lg:text-sm"
        >
          <span className="hidden lg:inline">
            {installPrompt ? t("Установить") : t("Как установить")}
          </span>
          <span aria-hidden="true" className="text-base lg:hidden">
            ↓
          </span>
        </button>
      )}

      {showInstallButton && showInstallHelp && !isInstalled && (
        <div
          id="pwa-install-help"
          role="dialog"
          aria-label={t("Как установить TWOSEVENCALL")}
          className="fixed left-1/2 top-20 z-[60] w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 text-sm text-[var(--ru-color-text-muted)] shadow-lg md:absolute md:left-auto md:right-0 md:top-full md:mt-2 md:translate-x-0"
        >
          <p
            id="pwa-install-help-title"
            className="font-semibold text-[var(--ru-color-text)]"
          >
            {t("Установка TWOSEVENCALL")}
          </p>
          <p className="mt-2 leading-relaxed">{installInstructions}</p>
          <AppButton
            variant="secondary"
            onClick={() => setShowInstallHelp(false)}
            className="mt-3"
          >
            {t("Понятно")}
          </AppButton>
        </div>
      )}
    </div>
  );
}
