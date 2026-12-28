"use client";

import { useLanguage } from "@/i18n/LanguageProvider";

export default function LanguageSelector() {
  const { language, setLanguage, t } = useLanguage();

  return (
    <fieldset
      aria-label={t("Язык интерфейса")}
      data-testid="language-selector"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-0.5"
    >
      <legend className="sr-only">{t("Язык интерфейса")}</legend>
      <button
        type="button"
        data-testid="language-ru"
        aria-label={`RU — ${t("Русский")}`}
        aria-pressed={language === "ru"}
        onClick={() => setLanguage("ru")}
        className={`min-h-8 min-w-8 rounded-md px-1 text-xs font-bold transition-colors ${
          language === "ru"
            ? "bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)]"
            : "text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-text)]"
        }`}
      >
        RU
      </button>
      <button
        type="button"
        data-testid="language-en"
        aria-label={`EN — ${t("Английский")}`}
        aria-pressed={language === "en"}
        onClick={() => setLanguage("en")}
        className={`min-h-8 min-w-8 rounded-md px-1 text-xs font-bold transition-colors ${
          language === "en"
            ? "bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)]"
            : "text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-text)]"
        }`}
      >
        EN
      </button>
    </fieldset>
  );
}
