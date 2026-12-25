import { appBuildInfo } from "@/lib/appBuildInfo";

const environmentLabels: Record<string, string> = {
  production: "Production",
  preview: "Preview",
  development: "Development",
  ci: "CI",
};

function formatBuildTime(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Не указано";

  return `${new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(timestamp)} UTC`;
}

const detailClass =
  "min-w-0 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4";
const labelClass =
  "text-xs font-medium text-[var(--ru-color-text-subtle)]";
const valueClass =
  "mt-2 break-words text-sm font-semibold text-[var(--ru-color-text)]";

export default function AppBuildDetails() {
  const environment =
    environmentLabels[appBuildInfo.environment.toLowerCase()] ??
    appBuildInfo.environment;

  return (
    <dl
      data-testid="app-build-details"
      className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div className={detailClass}>
        <dt className={labelClass}>Версия приложения</dt>
        <dd className={valueClass}>v {appBuildInfo.version}</dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>Коммит сборки</dt>
        <dd className={valueClass}>
          {appBuildInfo.commitSha ? (
            <a
              href={appBuildInfo.commitUrl ?? undefined}
              target="_blank"
              rel="noreferrer"
              className="break-all font-mono text-[var(--ru-color-accent)] hover:underline"
              aria-label={`Открыть коммит ${appBuildInfo.commitSha} на GitHub`}
            >
              {appBuildInfo.commitSha}
            </a>
          ) : (
            <span className="font-mono">Не определён</span>
          )}
        </dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>Ветка</dt>
        <dd className={valueClass}>{appBuildInfo.branch}</dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>Дата сборки</dt>
        <dd className={valueClass}>{formatBuildTime(appBuildInfo.builtAt)}</dd>
      </div>

      <div className={detailClass}>
        <dt className={labelClass}>Среда</dt>
        <dd className={valueClass}>{environment}</dd>
      </div>
    </dl>
  );
}
