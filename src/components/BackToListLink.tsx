"use client";

import Link from "next/link";
import { useLanguage } from "@/i18n/LanguageProvider";

interface BackToListLinkProps {
  href: string;
  label?: string;
}

export default function BackToListLink({
  href,
  label = "К списку",
}: BackToListLinkProps) {
  const { t } = useLanguage();

  return (
    <Link
      href={href}
      data-testid="back-to-list-link"
      className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
    >
      <span aria-hidden="true">←</span>
      {t(label)}
    </Link>
  );
}
