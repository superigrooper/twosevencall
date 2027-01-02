"use client";

import { usePathname } from "next/navigation";
import AppButton from "@/components/AppButton";
import LocalServerHostScreen from "@/components/LocalServerHostScreen";
import { useLocalServerProfile } from "@/components/LocalServerProfileProvider";
import { useLanguage } from "@/i18n/LanguageProvider";

const localServerDeviceRoutes = new Set([
  "/tournaments/tv",
  "/tournaments/remote",
]);

export default function LocalServerProfileGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { state, retry } = useLocalServerProfile();
  const { t } = useLanguage();
  const pathname = usePathname();

  if (state.status === "checking") {
    return (
      <main
        role="status"
        className="flex min-h-[calc(100dvh-4rem)] items-start justify-center bg-[var(--ru-color-app-bg)] px-4 py-16"
      >
        <p className="text-sm font-medium text-[var(--ru-color-text-muted)]">
          {t("Проверяем профиль приложения…")}
        </p>
      </main>
    );
  }

  if (state.status === "unavailable") {
    return (
      <main className="flex min-h-[calc(100dvh-4rem)] items-start justify-center bg-[var(--ru-color-app-bg)] px-4 py-16">
        <section className="w-full max-w-xl rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-6">
          <h1 className="text-lg font-semibold text-[var(--ru-color-text)]">
            {t("Локальный сервер недоступен")}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {state.code === "LOCAL_STORAGE_UNAVAILABLE"
              ? t("Не удалось открыть локальную базу SQLite.")
              : t("Не удалось определить профиль приложения.")}
          </p>
          <AppButton variant="secondary" onClick={retry} className="mt-5">
            {t("Повторить проверку")}
          </AppButton>
        </section>
      </main>
    );
  }

  if (state.profile === "local") {
    if (pathname && localServerDeviceRoutes.has(pathname)) {
      return children;
    }

    return <LocalServerHostScreen />;
  }

  return children;
}
