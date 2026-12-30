"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import TournamentTvViewer from "@/components/TournamentTvViewer";
import { useLanguage } from "@/i18n/LanguageProvider";

function TournamentTvRouteContent() {
  const searchParams = useSearchParams();
  const localMode = searchParams.get("mode") === "local";
  return (
    <TournamentTvViewer
      streamId={searchParams.get("id") ?? ""}
      localMode={localMode}
      deviceId={searchParams.get("deviceId") ?? ""}
    />
  );
}

export default function TournamentTvPage() {
  const { t } = useLanguage();

  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-5 py-10 text-[var(--ru-color-text)]">
          <p className="text-sm text-[var(--ru-color-text-muted)]">
            {t("Подключаем ТВ-экран…")}
          </p>
        </main>
      }
    >
      <TournamentTvRouteContent />
    </Suspense>
  );
}
