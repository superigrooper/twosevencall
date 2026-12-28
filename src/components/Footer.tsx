"use client";

import { appBuildInfo } from "@/lib/appBuildInfo";
import { useLanguage } from "@/i18n/LanguageProvider";

export default function Footer() {
  const { t } = useLanguage();
  return (
    <footer
      data-testid="app-footer"
      className="mt-12 select-none text-center text-xs font-medium tracking-wide text-[var(--ru-color-text-muted)]"
    >
      <span>TWOSEVENCALL</span>
      <span className="mx-2" aria-hidden="true">
        ·
      </span>
      <span>v {appBuildInfo.version}</span>
      <span className="mx-2" aria-hidden="true">
        ·
      </span>
      {appBuildInfo.commitUrl ? (
        <a
          data-testid="app-footer-commit"
          href={appBuildInfo.commitUrl}
          target="_blank"
          rel="noreferrer"
          title={`${t("Коммит сборки")}: ${appBuildInfo.commitSha}`}
          aria-label={`${t("Коммит сборки")} ${appBuildInfo.shortCommitSha}`}
          className="font-mono transition-colors hover:text-[var(--ru-color-accent)] hover:underline"
        >
          {appBuildInfo.shortCommitSha}
        </a>
      ) : (
        <span data-testid="app-footer-commit">commit unknown</span>
      )}
    </footer>
  );
}
