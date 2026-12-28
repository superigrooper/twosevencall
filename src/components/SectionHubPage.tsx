"use client";

import type { ReactNode } from "react";
import type { AppIconName } from "@/components/AppIcon";
import Footer from "@/components/Footer";
import SectionNavigationCard from "@/components/SectionNavigationCard";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import type { Theme } from "@/types/poker";
import getThemeClass from "@/utils/getThemeClass";

export interface SectionHubItem {
  title: string;
  description: string;
  href: string;
  external?: boolean;
  actionLabel?: string;
  icon?: AppIconName;
}

interface SectionHubPageProps {
  eyebrow: string;
  title: string;
  description: string;
  items: SectionHubItem[];
  beforeItems?: ReactNode;
}

export default function SectionHubPage({
  eyebrow,
  title,
  description,
  items,
  beforeItems,
}: SectionHubPageProps) {
  const theme: Theme = usePokerStore((state) => state.theme);
  const { t } = useLanguage();

  return (
    <div
      className={`min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7 ${getThemeClass(theme)}`}
    >
      <div
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col"
      >
        <header
          data-testid="page-intro"
          className="mb-6 border-b border-[var(--ru-color-border)] pb-5 sm:mb-7 sm:pb-6"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
            {t(eyebrow)}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
            {t(title)}
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {t(description)}
          </p>
        </header>

        {beforeItems}

        <main className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <SectionNavigationCard
              key={item.href}
              {...item}
              icon={item.icon ?? "app"}
            />
          ))}
        </main>
        <Footer />
      </div>
    </div>
  );
}
