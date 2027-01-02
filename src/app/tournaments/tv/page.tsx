"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import LocalServerDevicePairingGate from "@/components/LocalServerDevicePairingGate";
import TournamentTvViewer from "@/components/TournamentTvViewer";
import { useLanguage } from "@/i18n/LanguageProvider";

function TournamentTvRouteContent() {
  const searchParams = useSearchParams();
  const localMode = searchParams.get("mode") === "local";
  const streamId = searchParams.get("id") ?? "";
  const deviceId = searchParams.get("deviceId") ?? "";

  if (localMode) {
    return (
      <LocalServerDevicePairingGate deviceRole="viewer" deviceId={deviceId}>
        {(approvedDeviceId) => (
          <TournamentTvViewer
            streamId={streamId}
            localMode
            deviceId={approvedDeviceId}
          />
        )}
      </LocalServerDevicePairingGate>
    );
  }

  return <TournamentTvViewer streamId={streamId} />;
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
