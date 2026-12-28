"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  type StorageRecoveryNotice as RecoveryNotice,
  STORAGE_RECOVERY_EVENT,
} from "@/utils/createSafeJSONStorage";

function downloadRecoveryCopy(notice: RecoveryNotice): void {
  if (notice.rawValue === null) return;

  const payload = JSON.stringify(
    {
      application: "TWOSEVENCALL",
      storeName: notice.storeName,
      issue: notice.issue,
      createdAt: new Date(notice.timestamp).toISOString(),
      sourceBackupKey: notice.backupKey,
      rawValue: notice.rawValue,
      externalValue: notice.externalValue,
    },
    null,
    2,
  );
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `twosevencall-recovery-${notice.storeName}-${notice.timestamp}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function StorageRecoveryNotice() {
  const { t } = useLanguage();
  const [notice, setNotice] = useState<RecoveryNotice | null>(null);

  useEffect(() => {
    const handleRecovery = (event: Event) => {
      const recoveryEvent = event as CustomEvent<RecoveryNotice>;
      if (recoveryEvent.detail) setNotice(recoveryEvent.detail);
    };

    window.addEventListener(STORAGE_RECOVERY_EVENT, handleRecovery);
    return () =>
      window.removeEventListener(STORAGE_RECOVERY_EVENT, handleRecovery);
  }, []);

  if (!notice) return null;

  const title =
    notice.issue === "corrupt-data"
      ? "Обнаружена проблема с сохранёнными данными"
      : notice.issue === "write-conflict"
        ? "Данные изменились в другой вкладке"
        : "Не удалось безопасно сохранить данные";

  return (
    <section
      role="alert"
      aria-live="assertive"
      className="fixed bottom-4 left-4 right-4 z-[200] mx-auto flex max-w-3xl flex-col gap-3 rounded-xl border border-[var(--ru-color-warning)] bg-[var(--ru-color-surface)] p-4 text-[var(--ru-color-text)] shadow-xl sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t(title)}</p>
        <p className="mt-1 text-sm text-[var(--ru-color-text-muted)]">
          {t(notice.message)}
        </p>
        {notice.issue === "corrupt-data" && notice.backupSaved && (
          <p className="mt-1 text-xs text-[var(--ru-color-text-subtle)]">
            {t("Резервная копия также сохранена в браузере.")}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {notice.rawValue !== null && (
          <button
            type="button"
            onClick={() => downloadRecoveryCopy(notice)}
            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm font-semibold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)]"
          >
            {t("Скачать копию")}
          </button>
        )}
        <button
          type="button"
          onClick={() => setNotice(null)}
          aria-label={t("Закрыть уведомление о сохранении")}
          className="inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-2 text-sm font-medium text-[var(--ru-color-text-muted)] transition-colors hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-text)]"
        >
          {t("Закрыть")}
        </button>
      </div>
    </section>
  );
}
