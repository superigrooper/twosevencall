"use client";

import { type ChangeEvent, useState } from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  applyLocalServerBackup,
  LocalServerApiError,
  type LocalServerBackupPreview,
  previewLocalServerBackup,
} from "@/lib/localServerClient";

interface LocalServerBackupImportProps {
  onImported: () => Promise<void>;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof LocalServerApiError) return error.message;
  return error instanceof Error
    ? error.message
    : "Не удалось обработать резервную копию.";
}

export default function LocalServerBackupImport({
  onImported,
}: LocalServerBackupImportProps) {
  const { t } = useLanguage();
  const [fileName, setFileName] = useState("");
  const [rawBackup, setRawBackup] = useState<string | null>(null);
  const [preview, setPreview] = useState<LocalServerBackupPreview | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setFileName("");
    setRawBackup(null);
    setPreview(null);
    setErrorMessage("");
    setSuccessMessage("");

    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setErrorMessage(t("Файл слишком большой. Максимальный размер — 25 МБ."));
      return;
    }

    setIsBusy(true);
    try {
      const content = await file.text();
      const nextPreview = await previewLocalServerBackup(content);
      setRawBackup(content);
      setPreview(nextPreview);
      setFileName(file.name);
    } catch (error) {
      setErrorMessage(t(getErrorMessage(error)));
    } finally {
      setIsBusy(false);
    }
  };

  const handleImport = async () => {
    if (!rawBackup || !preview || isBusy) return;

    setIsBusy(true);
    setErrorMessage("");
    setSuccessMessage("");
    setIsConfirmOpen(false);

    try {
      const result = await applyLocalServerBackup(
        rawBackup,
        preview.sourceHash,
      );
      await onImported();
      setSuccessMessage(
        result.status === "duplicate"
          ? t(
              "Эта резервная копия уже была импортирована ранее. Повторных записей не создано.",
            )
          : `${t("Импорт завершён. Добавлено турниров: ")}${result.sessionsImported}; ${t("шаблонов: ")}${result.templatesImported}. ${t("Резервная копия до импорта: ")}${result.preImportBackup ?? t("сохранена")}.`,
      );
      setRawBackup(null);
      setPreview(null);
      setFileName("");
    } catch (error) {
      setErrorMessage(t(getErrorMessage(error)));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section
      data-testid="local-backup-import"
      aria-labelledby="local-backup-import-title"
      className="mt-6 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 sm:p-6"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
        {t("Перенос данных")}
      </p>
      <h2
        id="local-backup-import-title"
        className="mt-2 text-lg font-semibold tracking-tight text-[var(--ru-color-text)]"
      >
        {t("Импорт резервной копии браузера")}
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
        {t(
          "Выберите JSON-файл, созданный в разделе «Данные и резервные копии». Импорт добавляет турниры и шаблоны в SQLite, не заменяя существующие записи.",
        )}
      </p>

      <label
        htmlFor="local-backup-import-file"
        className="mt-4 block text-sm font-semibold text-[var(--ru-color-text)]"
      >
        {t("Файл резервной копии")}
      </label>
      <input
        id="local-backup-import-file"
        data-testid="local-backup-import-file"
        type="file"
        accept=".json,application/json"
        disabled={isBusy}
        onChange={(event) => void handleFileChange(event)}
        className="mt-2 block min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--ru-color-accent)] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"
      />

      {isBusy && (
        <p
          role="status"
          className="mt-3 text-sm text-[var(--ru-color-text-muted)]"
        >
          {t("Проверяем резервную копию…")}
        </p>
      )}

      {preview && (
        <div
          data-testid="local-backup-import-preview"
          className="mt-4 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4"
        >
          <p className="text-sm font-semibold text-[var(--ru-color-text)]">
            {t("Файл проверен")}: {fileName}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [t("Турниры"), preview.sessions],
              [t("Шаблоны"), preview.templates],
              [t("Участники"), preview.participants],
              [t("Операции"), preview.events],
            ].map(([label, value]) => (
              <div key={String(label)} className="min-w-0">
                <dt className="text-xs text-[var(--ru-color-text-muted)]">
                  {label}
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--ru-color-text)]">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <ul className="mt-4 space-y-2 border-t border-[var(--ru-color-border)] pt-3">
            {preview.warnings.map((warning) => (
              <li
                key={warning}
                className="text-xs leading-5 text-[var(--ru-color-text-muted)]"
              >
                {t(warning)}
              </li>
            ))}
          </ul>
          {preview.sessions + preview.templates > 0 ? (
            <AppButton
              type="button"
              disabled={isBusy}
              onClick={() => setIsConfirmOpen(true)}
              className="mt-4 w-full sm:w-auto"
            >
              {t("Импортировать в SQLite")}
            </AppButton>
          ) : (
            <p className="mt-4 text-sm text-[var(--ru-color-warning)]">
              {t(
                "В этой резервной копии нет турниров или шаблонов для импорта в SQLite.",
              )}
            </p>
          )}
        </div>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
        >
          {errorMessage}
        </p>
      )}
      {successMessage && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-[var(--ru-color-success)]/25 bg-[var(--ru-color-success)]/5 px-3 py-2 text-sm text-[var(--ru-color-success)]"
        >
          {successMessage}
        </p>
      )}

      {isConfirmOpen && preview && (
        <AppDialog
          title="Подтвердить импорт резервной копии"
          description="Текущая база SQLite не будет заменена. Новые турниры и шаблоны будут добавлены одной транзакцией. Перед импортом сервер создаст дополнительную резервную копию текущей базы."
          confirmLabel="Подтвердить импорт"
          cancelLabel="Отмена"
          onConfirm={() => void handleImport()}
          onCancel={() => setIsConfirmOpen(false)}
          dialogRole="alertdialog"
          wide
        >
          <div className="mt-4 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3 text-sm text-[var(--ru-color-text-muted)]">
            {t("Будет добавлено: ")}
            {preview.sessions}
            {t(" турниров, ")}
            {preview.templates}
            {t(" шаблонов, ")}
            {preview.participants}
            {t(" участников и ")}
            {preview.events}
            {t(" записей истории.")}
          </div>
        </AppDialog>
      )}
    </section>
  );
}
