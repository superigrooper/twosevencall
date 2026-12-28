"use client";

import AppIcon from "@/components/AppIcon";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import type { Theme } from "@/types/poker";

export function ThemeSelector() {
  const { theme, setTheme } = usePokerStore();
  const { t } = useLanguage();
  const themes: { id: Theme; name: string }[] = [
    { id: "navy", name: t("Темно") },
    { id: "light", name: t("Светло") },
  ];

  return (
    <fieldset
      aria-label={t("Выбор темы")}
      className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-0.5 transition-colors"
    >
      <legend className="sr-only">{t("Выбор темы")}</legend>
      {themes.map((themeChoice) => (
        <button
          key={themeChoice.id}
          type="button"
          aria-label={
            themeChoice.id === "navy"
              ? t("Темно: темная тема")
              : t("Светло: светлая тема")
          }
          aria-pressed={theme === themeChoice.id}
          data-theme-choice={themeChoice.id}
          onClick={() => setTheme(themeChoice.id)}
          className={`theme-choice flex min-h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${theme === themeChoice.id ? "border-[var(--ru-color-accent)] bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)]" : "border-transparent bg-transparent text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-text)]"}`}
        >
          <AppIcon
            name={themeChoice.id === "navy" ? "moon" : "sun"}
            size={14}
          />
          <span className="hidden lg:inline">{themeChoice.name}</span>
        </button>
      ))}
    </fieldset>
  );
}
