"use client";

import { type ChangeEvent, useEffect, useState } from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import Footer from "@/components/Footer";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  type AppBackup,
  createAppBackup,
  parseAppBackup,
  restoreAppBackup,
} from "@/lib/appBackup";
import { usePokerStore } from "@/store/usePokerStore";
import type { Theme } from "@/types/poker";
import downloadBlob from "@/utils/downloadBlob";
import getThemeClass from "@/utils/getThemeClass";

type PersistenceStatus =
  "checking" | "granted" | "available" | "denied" | "unsupported" | "error";

type MessageTone = "info" | "success" | "danger";

const panelClass =
  "min-w-0 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 sm:p-6";
const fieldLabelClass =
  "mb-2 block text-sm font-semibold text-[var(--ru-color-text)]";

const persistenceText: Record<PersistenceStatus, string> = {
  checking: "Проверяем настройки браузера…",
  granted: "Браузер предоставил постоянное хранилище для данных сайта.",
  available:
    "Браузер поддерживает запрос постоянного хранилища, но пока его не предоставил.",
  denied: "Браузер не предоставил постоянное хранилище.",
  unsupported:
    "Этот браузер не поддерживает запрос постоянного хранилища. Регулярно сохраняйте резервные копии.",
  error: "Не удалось проверить разрешение браузера.",
};

const persistenceStatusClass: Record<PersistenceStatus, string> = {
  checking:
    "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]",
  granted:
    "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-success)]",
  available:
    "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]",
  denied:
    "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)]",
  unsupported:
    "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)]",
  error:
    "border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 text-[var(--ru-color-danger)]",
};

const messageClass: Record<MessageTone, string> = {
  info: "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]",
  success:
    "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-success)]",
  danger:
    "border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 text-[var(--ru-color-danger)]",
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Произошла неизвестная ошибка.";
}

export default function BackupPage() {
  const { t, language } = useLanguage();
  const theme: Theme = usePokerStore((state) => state.theme);
  const [backupPreview, setBackupPreview] = useState<AppBackup | null>(null);
  const [backupFileName, setBackupFileName] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<MessageTone>("info");
  const [persistenceStatus, setPersistenceStatus] =
    useState<PersistenceStatus>("checking");
  const [isRequestingPersistence, setIsRequestingPersistence] = useState(false);
  const [isRestoreDialogOpen, setIsRestoreDialogOpen] = useState(false);

  const showMessage = (value: string, tone: MessageTone = "info") => {
    setMessage(value);
    setMessageTone(tone);
  };

  useEffect(() => {
    let isMounted = true;
    const storageManager = navigator.storage;

    if (
      !storageManager ||
      typeof storageManager.persisted !== "function" ||
      typeof storageManager.persist !== "function"
    ) {
      setPersistenceStatus("unsupported");
      return () => {
        isMounted = false;
      };
    }

    void storageManager
      .persisted()
      .then((isPersisted) => {
        if (isMounted) {
          setPersistenceStatus(isPersisted ? "granted" : "available");
        }
      })
      .catch(() => {
        if (isMounted) setPersistenceStatus("error");
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleCreateBackup = () => {
    try {
      const backup = createAppBackup(window.localStorage);
      const content = JSON.stringify(backup, null, 2);
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(
        new Blob([content], { type: "application/json;charset=utf-8" }),
        `twosevencall-backup-${date}.json`,
      );
      showMessage(
        "Резервная копия подготовлена и загружается на устройство.",
        "success",
      );
    } catch (error) {
      showMessage(t(getErrorMessage(error)), "danger");
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setBackupPreview(null);
    setBackupFileName("");
    showMessage("");

    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showMessage(
        t("Файл слишком большой. Максимальный размер — 25 МБ."),
        "danger",
      );
      event.target.value = "";
      return;
    }

    try {
      const backup = parseAppBackup(await file.text());
      setBackupPreview(backup);
      setBackupFileName(file.name);
      showMessage(
        t("Файл проверен. Данные готовы к восстановлению."),
        "success",
      );
    } catch (error) {
      showMessage(t(getErrorMessage(error)), "danger");
    } finally {
      event.target.value = "";
    }
  };

  const handleRestore = () => {
    if (!backupPreview) return;
    setIsRestoreDialogOpen(true);
  };

  const handleConfirmRestore = () => {
    if (!backupPreview) return;

    try {
      restoreAppBackup(window.localStorage, backupPreview);
      setIsRestoreDialogOpen(false);
      window.location.reload();
    } catch (error) {
      setIsRestoreDialogOpen(false);
      showMessage(t(getErrorMessage(error)), "danger");
    }
  };

  const handleRequestPersistence = async () => {
    if (typeof navigator.storage?.persist !== "function") {
      setPersistenceStatus("unsupported");
      return;
    }

    setIsRequestingPersistence(true);
    try {
      const isGranted = await navigator.storage.persist();
      setPersistenceStatus(isGranted ? "granted" : "denied");
    } catch {
      setPersistenceStatus("error");
    } finally {
      setIsRequestingPersistence(false);
    }
  };

  const canRequestPersistence =
    persistenceStatus === "available" || persistenceStatus === "denied";

  return (
    <div
      data-testid="backup-page"
      className={[
        "min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7",
        getThemeClass(theme),
      ].join(" ")}
    >
      <div
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col"
      >
        <header
          data-testid="page-intro"
          className="mb-6 border-b border-[var(--ru-color-border)] pb-5 sm:mb-7 sm:pb-6"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
            {t("Данные приложения")}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
            {t("Данные и резервные копии")}
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {t(
              "Настройки и результаты TWOSEVENCALL хранятся в браузере на этом устройстве. Резервная копия помогает перенести данные на другое устройство или восстановить их после очистки браузера.",
            )}
          </p>
        </header>

        <main
          data-testid="backup-workspace"
          className="grid flex-1 grid-cols-1 items-start gap-4 xl:grid-cols-2"
        >
          <section
            data-testid="backup-export-panel"
            aria-labelledby="backup-export-title"
            className={panelClass}
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ru-color-accent)]">
              {t("Экспорт локальных данных")}
            </p>
            <h2
              id="backup-export-title"
              className="mt-2 text-lg font-semibold tracking-tight text-[var(--ru-color-text)]"
            >
              {t("Создать резервную копию")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t("Один JSON-файл содержит все основные данные приложения:")}
            </p>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                t("Настройки и структуры классического таймера"),
                t("Прогресс и история H.O.R.S.E."),
                t("Турниры, результаты и шаблоны"),
                t("Сохранённые списки игроков"),
              ].map((item) => (
                <div
                  key={item}
                  className="flex min-h-11 items-center gap-2 rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs font-medium leading-5 text-[var(--ru-color-text-muted)]"
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-[var(--ru-color-accent)]"
                  />
                  {item}
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2.5 text-xs leading-5 text-[var(--ru-color-text-muted)]">
              {t("Файл формируется прямо в браузере и никуда не отправляется.")}
            </div>

            <AppButton
              type="button"
              onClick={handleCreateBackup}
              variant="primary"
              className="mt-5 w-full sm:w-auto"
            >
              {t("Скачать резервную копию")}
            </AppButton>
          </section>

          <section
            data-testid="backup-import-panel"
            aria-labelledby="backup-import-title"
            className={panelClass}
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
              {t("Импорт из файла")}
            </p>
            <h2
              id="backup-import-title"
              className="mt-2 text-lg font-semibold tracking-tight text-[var(--ru-color-text)]"
            >
              {t("Восстановить данные")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "Выберите ранее скачанный файл TWOSEVENCALL. Перед восстановлением приложение проверит его формат и совместимость.",
              )}
            </p>

            <label htmlFor="backup-file" className={`mt-4 ${fieldLabelClass}`}>
              {t("Файл резервной копии")}
            </label>
            <div className="rounded-lg border border-dashed border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="backup-file"
                  data-testid="backup-file-input"
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="peer sr-only"
                />
                <label
                  htmlFor="backup-file"
                  className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ru-color-accent)]"
                >
                  {t("Выбрать файл")}
                </label>
              </div>
              <p className="mt-2 text-xs text-[var(--ru-color-text-muted)]">
                {t("JSON, не более 25 МБ")}
              </p>
            </div>

            {backupPreview && (
              <div
                data-testid="backup-preview"
                className="mt-4 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4"
              >
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ru-color-text-subtle)]">
                      {t("Файл проверен")}
                    </p>
                    <p className="mt-1 break-all text-sm font-semibold text-[var(--ru-color-text)]">
                      {backupFileName}
                    </p>
                  </div>
                  <span className="rounded-md border border-[var(--ru-color-success)]/30 bg-[var(--ru-color-surface-muted)] px-2 py-1 text-[10px] font-semibold text-[var(--ru-color-success)]">
                    {t("Готов к импорту")}
                  </span>
                </div>
                <p className="mt-3 text-xs leading-5 text-[var(--ru-color-text-muted)]">
                  {t("Создана:")}{" "}
                  {new Intl.DateTimeFormat(
                    language === "en" ? "en-US" : "ru-RU",
                    {
                      dateStyle: "medium",
                      timeStyle: "short",
                    },
                  ).format(new Date(backupPreview.createdAt))}
                </p>
                <p className="mt-1 text-xs leading-5 text-[var(--ru-color-text-muted)]">
                  {t(
                    "При восстановлении отсутствующие в копии хранилища будут очищены.",
                  )}
                </p>
              </div>
            )}

            <AppButton
              type="button"
              onClick={handleRestore}
              disabled={!backupPreview}
              variant="danger"
              className="mt-5 w-full sm:w-auto"
            >
              {t("Восстановить из файла")}
            </AppButton>
          </section>

          <section
            data-testid="backup-persistence-panel"
            aria-labelledby="backup-persistence-title"
            className={`${panelClass} xl:col-span-2`}
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 max-w-4xl">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
                  {t("Хранение данных")}
                </p>
                <h2
                  id="backup-persistence-title"
                  className="mt-2 text-lg font-semibold tracking-tight text-[var(--ru-color-text)]"
                >
                  {t("Постоянное хранилище браузера")}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Браузер может защищать данные сайта от автоматической очистки при нехватке места. TWOSEVENCALL автоматически проверяет поддержку постоянного хранилища. Здесь можно повторить запрос вручную — решение принимает сам браузер.",
                  )}
                </p>
                <p
                  data-testid="storage-persistence-status"
                  className={`mt-3 rounded-md border px-3 py-2 text-xs font-semibold leading-5 ${persistenceStatusClass[persistenceStatus]}`}
                >
                  {t(persistenceText[persistenceStatus])}
                </p>
              </div>
              <AppButton
                type="button"
                variant="secondary"
                onClick={handleRequestPersistence}
                disabled={!canRequestPersistence || isRequestingPersistence}
                className="w-full shrink-0 lg:mt-8 lg:w-auto"
              >
                {isRequestingPersistence
                  ? t("Отправляем запрос…")
                  : persistenceStatus === "granted"
                    ? t("Постоянное хранилище предоставлено")
                    : t("Запросить постоянное хранилище")}
              </AppButton>
            </div>
          </section>
        </main>

        {message && (
          <output
            aria-live="polite"
            data-testid="backup-message"
            className={`mt-4 rounded-lg border px-4 py-3 text-sm leading-5 ${messageClass[messageTone]}`}
          >
            {t(message)}
          </output>
        )}

        <p className="mt-4 max-w-4xl text-xs leading-5 text-[var(--ru-color-text-subtle)]">
          {t(
            "Постоянное хранилище не является гарантией сохранности данных и может быть недоступно в некоторых браузерах. Храните резервные копии отдельно от устройства, на котором проводится турнир.",
          )}
        </p>

        <Footer />
      </div>

      {isRestoreDialogOpen && backupPreview && (
        <AppDialog
          title={t("Восстановить резервную копию?")}
          description={`${t("Восстановить резервную копию из файла")}: ${backupFileName}. ${t("Текущие турниры, настройки, прогресс H.O.R.S.E. и списки игроков будут заменены содержимым резервной копии.")}`}
          confirmLabel={t("Восстановить")}
          cancelLabel={t("Отмена")}
          danger
          onConfirm={handleConfirmRestore}
          onCancel={() => setIsRestoreDialogOpen(false)}
        />
      )}
    </div>
  );
}
