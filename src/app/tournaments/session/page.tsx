"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import TournamentSessionPage from "../TournamentSessionPage";

function QuerySessionContent() {
  const searchParams = useSearchParams();
  return <TournamentSessionPage sessionId={searchParams.get("id") ?? ""} />;
}

export default function TournamentSessionRoutePage() {
  const { t } = useLanguage();

  return (
    <Suspense
      fallback={
        <main className="min-h-[70vh] p-5 md:p-8">
          <p className="mx-auto max-w-5xl text-sm text-[var(--ru-color-text-muted)]">
            {t("Загружаем турнир…")}
          </p>
        </main>
      }
    >
      <QuerySessionContent />
    </Suspense>
  );
}
