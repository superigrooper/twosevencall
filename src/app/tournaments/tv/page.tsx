"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import TournamentTvViewer from "@/components/TournamentTvViewer";

function TournamentTvRouteContent() {
  const searchParams = useSearchParams();
  return <TournamentTvViewer streamId={searchParams.get("id") ?? ""} />;
}

export default function TournamentTvPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-5 py-10 text-[var(--ru-color-text)]">
          <p className="text-sm text-[var(--ru-color-text-muted)]">
            Подключаем ТВ-экран…
          </p>
        </main>
      }
    >
      <TournamentTvRouteContent />
    </Suspense>
  );
}
