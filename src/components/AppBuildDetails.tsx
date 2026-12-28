"use client";

import { useLanguage } from "@/i18n/LanguageProvider";
import { appBuildInfo } from "@/lib/appBuildInfo";

const environmentLabels: Record<string, string> = {
  production: "Production",
  preview: "Preview",
  development: "Development",
  ci: "CI",
};

function formatBuildTime(value: string, language: "ru" | "en"): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp))
    return language === "en" ? "Not specified" : "Не указано";

  return `${new Intl.DateTimeFormat(language === "en" ? "en-GB" : "ru-RU", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(timestamp)} UTC`;
}

const detailClass =
  "min-w-0 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4";
const labelClass = "text-xs font-medium text-[var(--ru-color-text-subtle)]";
const valueClass =
  "mt-2 break-words text-sm font-semibold text-[var(--ru-color-text)]";

export default function AppBuildDetails() {
  const { language, t } = useLanguage();
  const environment =
    environmentLabels[appBuildInfo.environment.toLowerCase()] ??
    appBuildInfo.environment;

  return (
    <dl
      data-testid="app-build-details"
      className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div className={detailClass}>
        <dt className={labelClass}>{t("Версия приложения")}</dt>
        <dd className={valueClass}>v {appBuildInfo.version}</dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>{t("Коммит сборки")}</dt>
        <dd className={valueClass}>
          {appBuildInfo.commitSha ? (
            <a
              href={appBuildInfo.commitUrl ?? undefined}
              target="_blank"
              rel="noreferrer"
              className="break-all font-mono text-[var(--ru-color-accent)] hover:underline"
              aria-label={`${t("Открыть коммит")} ${appBuildInfo.commitSha} ${t("на GitHub")}`}
            >
              {appBuildInfo.commitSha}
            </a>
          ) : (
            <span className="font-mono">{t("Не определён")}</span>
          )}
        </dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>{t("Ветка")}</dt>
        <dd className={valueClass}>{appBuildInfo.branch}</dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>{t("Дата сборки")}</dt>
        <dd className={valueClass}>
          {formatBuildTime(appBuildInfo.builtAt, language)}
        </dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>{t("Среда")}</dt>
        <dd className={valueClass}>{environment}</dd>
      </div>
    </dl>
  );
}
