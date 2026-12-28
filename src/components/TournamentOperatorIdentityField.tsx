"use client";

import { useLanguage } from "@/i18n/LanguageProvider";

import { useEffect, useState } from "react";
import {
  getStoredTournamentOperatorName,
  setStoredTournamentOperatorName,
} from "@/lib/tournamentEventActor";

export default function TournamentOperatorIdentityField({
  defaultName,
}: {
  defaultName: string;
}) {
  const { t } = useLanguage();
  const [name, setName] = useState(defaultName);

  useEffect(() => {
    setName(getStoredTournamentOperatorName(defaultName));
  }, [defaultName]);

  return (
    <label className="inline-flex max-w-full items-center gap-2 text-xs text-[var(--ru-color-text-muted)]">
      <span className="shrink-0">{t("Оператор")}</span>
      <input
        aria-label={t("Имя оператора")}
        autoComplete="name"
        maxLength={80}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setStoredTournamentOperatorName(event.target.value);
        }}
        className="min-h-9 w-40 max-w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/20"
      />
    </label>
  );
}
