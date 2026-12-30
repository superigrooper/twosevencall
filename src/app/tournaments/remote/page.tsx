"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import TournamentRemoteController from "@/components/TournamentRemoteController";
import { useLanguage } from "@/i18n/LanguageProvider";

function TournamentRemoteRouteContent() {
  const searchParams = useSearchParams();
  const localMode = searchParams.get("mode") === "local";
  return (
    <TournamentRemoteController
      streamId={searchParams.get("id") ?? ""}
      localMode={localMode}
      deviceId={searchParams.get("deviceId") ?? ""}
    />
  );
}

export default function TournamentRemotePage() {
  const { t } = useLanguage();

  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-5 py-10 text-[var(--ru-color-text)]">
          <p className="text-sm text-[var(--ru-color-text-muted)]">
            {t("Подключаем мобильный пульт…")}
          </p>
        </main>
      }
    >
      <TournamentRemoteRouteContent />
    </Suspense>
  );
}
