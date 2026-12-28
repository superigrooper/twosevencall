"use client";

import type { AppIconName } from "@/components/AppIcon";
import Footer from "@/components/Footer";
import SectionNavigationCard from "@/components/SectionNavigationCard";
import { useLanguage } from "@/i18n/LanguageProvider";
import { navigation } from "@/lib/navigation";
import { usePokerStore } from "@/store/usePokerStore";
import type { Theme } from "@/types/poker";
import getThemeClass from "@/utils/getThemeClass";

const navigationIcons: Record<string, AppIconName> = {
  "/tournaments": "tournament",
  "/timer": "timer",
  "/horse": "app",
  "/tools": "tools",
  "/guide": "info",
  "/backup": "backup",
  "/contacts": "contacts",
};

const primaryPaths = new Set(["/tournaments"]);
const modePaths = new Set(["/timer", "/horse", "/tools"]);

const actionLabels: Record<string, string> = {
  "/tournaments": "Открыть менеджер",
};

export default function MainMenu() {
  const theme: Theme = usePokerStore((state) => state.theme);
  const { t } = useLanguage();
  const primaryNavigation = navigation.filter((item) =>
    primaryPaths.has(item.path),
  );
  const modeNavigation = navigation.filter((item) => modePaths.has(item.path));
  const serviceNavigation = navigation.filter(
    (item) => !primaryPaths.has(item.path) && !modePaths.has(item.path),
  );

  return (
    <div
      className={[
        "min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7",
        getThemeClass(theme),
      ].join(" ")}
    >
      <div
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col"
      >
        <header
          data-testid="page-intro"
          className="mb-8 border-b border-[var(--ru-color-border)] pb-6 sm:mb-9"
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ru-color-text-subtle)]">
            {t("TWOSEVENCALL / Турнирный менеджер")}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.035em] text-[var(--ru-color-text)] sm:text-[30px]">
            {t("Управление турнирами")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {t(
              "Создавайте турниры, ведите регистрацию и финансы, управляйте блайндами, таймером, участниками и итоговыми отчётами.",
            )}
          </p>
        </header>

        <main className="flex-1 space-y-8">
          <section aria-labelledby="home-primary-heading">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2
                  id="home-primary-heading"
                  className="text-base font-semibold tracking-tight text-[var(--ru-color-text)]"
                >
                  {t("Турнирный менеджер")}
                </h2>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {t(
                    "Основное рабочее пространство для подготовки, проведения и завершения турниров.",
                  )}
                </p>
              </div>
              <span className="text-[10px] font-semibold tabular-nums text-[var(--ru-color-text-subtle)]">
                01
              </span>
            </div>

            <div
              data-testid="home-primary-navigation"
              className="grid grid-cols-1 gap-3"
            >
              {primaryNavigation.map((item) => (
                <SectionNavigationCard
                  key={item.path}
                  href={item.path}
                  title={item.title}
                  description={item.desc}
                  icon={navigationIcons[item.path]}
                  actionLabel={actionLabels[item.path]}
                  variant="primary"
                />
              ))}
            </div>
          </section>

          <section aria-labelledby="home-modes-heading">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2
                  id="home-modes-heading"
                  className="text-base font-semibold tracking-tight text-[var(--ru-color-text)]"
                >
                  {t("Режимы и инструменты")}
                </h2>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {t("Дополнительные таймеры и расчёты для проведения игры.")}
                </p>
              </div>
              <span className="text-[10px] font-semibold tabular-nums text-[var(--ru-color-text-subtle)]">
                02 — 04
              </span>
            </div>

            <div
              data-testid="home-mode-navigation"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
            >
              {modeNavigation.map((item) => (
                <SectionNavigationCard
                  key={item.path}
                  href={item.path}
                  title={item.title}
                  description={item.desc}
                  icon={navigationIcons[item.path]}
                />
              ))}
            </div>
          </section>

          <section aria-labelledby="home-service-heading">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2
                  id="home-service-heading"
                  className="text-base font-semibold tracking-tight text-[var(--ru-color-text)]"
                >
                  {t("Приложение и данные")}
                </h2>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {t(
                    "Резервные копии, сведения о работе приложения и обратная связь.",
                  )}
                </p>
              </div>
              <span className="text-[10px] font-semibold tabular-nums text-[var(--ru-color-text-subtle)]">
                05 — 07
              </span>
            </div>

            <div
              data-testid="home-service-navigation"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
            >
              {serviceNavigation.map((item) => (
                <SectionNavigationCard
                  key={item.path}
                  href={item.path}
                  title={item.title}
                  description={item.desc}
                  icon={navigationIcons[item.path]}
                />
              ))}
            </div>
          </section>
        </main>

        <Footer />
      </div>
    </div>
  );
}
