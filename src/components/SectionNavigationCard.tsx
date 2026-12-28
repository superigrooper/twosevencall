"use client";

import Link from "next/link";
import AppIcon, { type AppIconName } from "@/components/AppIcon";
import { useLanguage } from "@/i18n/LanguageProvider";

export interface SectionNavigationCardProps {
  href: string;
  title: string;
  description: string;
  icon: AppIconName;
  actionLabel?: string;
  external?: boolean;
  variant?: "default" | "primary";
}

function CardContent({
  title,
  description,
  icon,
  actionLabel,
  variant = "default",
}: Omit<SectionNavigationCardProps, "href" | "external">) {
  const { t } = useLanguage();
  const isPrimary = variant === "primary";

  return (
    <>
      <div className="flex items-start gap-3">
        <span
          className={
            isPrimary
              ? "inline-flex size-12 shrink-0 items-center justify-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-accent)] transition-colors group-hover:border-[var(--ru-color-accent)]"
              : "inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-subtle)] transition-colors group-hover:border-[var(--ru-color-accent)] group-hover:text-[var(--ru-color-accent)]"
          }
        >
          <AppIcon name={icon} size={isPrimary ? 23 : 18} />
        </span>
        <div className="min-w-0">
          {isPrimary && (
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--ru-color-accent)]">
              {t("Основной сценарий")}
            </p>
          )}
          <h2
            className={
              isPrimary
                ? "text-lg font-semibold tracking-tight text-[var(--ru-color-text)] transition-colors group-hover:text-[var(--ru-color-accent)] sm:text-xl"
                : "text-[15px] font-semibold tracking-tight text-[var(--ru-color-text)] transition-colors group-hover:text-[var(--ru-color-accent)]"
            }
          >
            {t(title)}
          </h2>
          <p
            className={
              isPrimary
                ? "mt-2 max-w-xl text-sm leading-6 text-[var(--ru-color-text-muted)]"
                : "mt-1.5 text-[13px] leading-5 text-[var(--ru-color-text-muted)]"
            }
          >
            {t(description)}
          </p>
        </div>
      </div>
      <span className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-[var(--ru-color-text-subtle)] transition-colors group-hover:text-[var(--ru-color-accent)]">
        {t(
          actionLabel ?? (isPrimary ? "Перейти к созданию" : "Открыть раздел"),
        )}
        <span aria-hidden="true">→</span>
      </span>
    </>
  );
}

export default function SectionNavigationCard({
  href,
  title,
  description,
  icon,
  actionLabel,
  external = false,
  variant = "default",
}: SectionNavigationCardProps) {
  const cardClass = [
    "group flex h-full flex-col justify-between rounded-lg border bg-[var(--ru-color-surface)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)]/40",
    variant === "primary"
      ? "min-h-52 border-[var(--ru-color-border)] border-l-4 border-l-[var(--ru-color-accent)] p-6"
      : "min-h-36 border-[var(--ru-color-border)] px-5 py-4 sm:py-5",
  ].join(" ");

  const content = (
    <CardContent
      title={title}
      description={description}
      icon={icon}
      actionLabel={actionLabel}
      variant={variant}
    />
  );

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        data-testid="section-navigation-card"
        className={cardClass}
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      href={href}
      data-testid="section-navigation-card"
      className={cardClass}
    >
      {content}
    </Link>
  );
}
