"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AppIcon from "@/components/AppIcon";
import LanguageSelector from "@/components/LanguageSelector";
import PwaControls from "@/components/PwaControls";
import { ThemeSelector } from "@/components/ThemeSelector";
import { useLanguage } from "@/i18n/LanguageProvider";

export default function AppTopBar() {
  const pathname = usePathname();
  const { t } = useLanguage();

  if (pathname === "/tournaments/tv" || pathname === "/tournaments/remote") {
    return null;
  }

  return (
    <div
      data-testid="app-top-bar"
      className="sticky top-0 z-40 w-full border-b border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]/95 backdrop-blur-xl"
    >
      <div className="mx-auto flex min-h-16 w-full max-w-[1920px] items-center justify-between gap-3 px-3 py-2 md:px-5 lg:px-6 lg:py-0">
        <div
          data-testid="app-top-bar-primary"
          className="flex min-w-0 items-center"
        >
          <Link
            href="/"
            aria-label={t("TWOSEVENCALL — на главную")}
            data-testid="app-brand-link"
            className="inline-flex min-w-0 shrink-0 items-center gap-2 rounded-lg text-sm font-bold tracking-[0.16em] text-[var(--ru-color-text)] transition-colors hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ru-color-accent)] sm:text-base"
          >
            <AppIcon name="brand" size={28} />
            <span>TWOSEVENCALL</span>
          </Link>
        </div>

        <div
          data-testid="app-top-bar-actions"
          className="flex shrink-0 items-center justify-end gap-2 sm:gap-3"
        >
          <LanguageSelector />
          <PwaControls showInstallButton={false} />
          <ThemeSelector />
        </div>
      </div>
    </div>
  );
}
