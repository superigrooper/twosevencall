"use client";

import { useLanguage } from "@/i18n/LanguageProvider";

export default function SkipToContent() {
  const { t } = useLanguage();

  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:border focus:border-[var(--ru-color-accent)] focus:bg-[var(--ru-color-surface)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--ru-color-text)]"
    >
      {t("Перейти к содержимому")}
    </a>
  );
}
