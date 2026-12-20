"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import TournamentRemoteController from "@/components/TournamentRemoteController";

function TournamentRemoteRouteContent() {
  const searchParams = useSearchParams();
  return (
    <TournamentRemoteController streamId={searchParams.get("id") ?? ""} />
  );
}

export default function TournamentRemotePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-5 py-10 text-[var(--ru-color-text)]">
          <p className="text-sm text-[var(--ru-color-text-muted)]">
            Подключаем мобильный пульт…
          </p>
        </main>
      }
    >
      <TournamentRemoteRouteContent />
    </Suspense>
  );
}
