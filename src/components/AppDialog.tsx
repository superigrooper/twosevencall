"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import AppButton from "@/components/AppButton";
import { useLanguage } from "@/i18n/LanguageProvider";

interface AppDialogAction {
  label: string;
  onClick: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
}

interface AppDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  inputValue?: string;
  inputLabel?: string;
  inputPlaceholder?: string;
  onInputChange?: (value: string) => void;
  actions?: AppDialogAction[];
  children?: ReactNode;
  wide?: boolean;
  dialogRole?: "dialog" | "alertdialog";
  closeOnBackdrop?: boolean;
}

export default function AppDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "Отмена",
  danger = false,
  onConfirm,
  onCancel,
  inputValue,
  inputLabel,
  inputPlaceholder,
  onInputChange,
  actions,
  children,
  wide = false,
  dialogRole = "dialog",
  closeOnBackdrop = false,
}: AppDialogProps) {
  const { t } = useLanguage();
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement | null>(null);
  const setDialogRef = (element: HTMLElement | null) => {
    dialogRef.current = element;
  };
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const hasStackedActions = Boolean(actions && actions.length > 2);
  const isWide = wide || hasStackedActions;
  const panelClassName = [
    "max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 shadow-xl sm:p-6",
    isWide ? "max-w-xl" : "max-w-md",
  ].join(" ");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const getFocusableElements = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);

    const initialFocus =
      dialog.querySelector<HTMLElement>(
        "[data-dialog-initial-focus]:not([disabled])",
      ) ?? getFocusableElements()[0];
    (initialFocus ?? dialog).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancelRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const focusableElements = getFocusableElements();
      if (focusableElements.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement;

      if (
        event.shiftKey &&
        (activeElement === first || !dialog.contains(activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (activeElement === last || !dialog.contains(activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      if (previouslyFocused?.isConnected) {
        window.requestAnimationFrame(() => {
          if (previouslyFocused.isConnected) previouslyFocused.focus();
        });
      }
    };
  }, []);

  const panelContent = (
    <>
      <h2
        id={titleId}
        className="text-lg font-semibold tracking-tight text-[var(--ru-color-text)]"
      >
        {t(title)}
      </h2>
      <p
        id={descriptionId}
        className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]"
      >
        {t(description)}
      </p>
      {children}
      {inputValue !== undefined && (
        <label className="mt-4 block text-sm font-semibold text-[var(--ru-color-text)]">
          {inputLabel ? t(inputLabel) : inputLabel}
          <input
            data-dialog-initial-focus="true"
            value={inputValue}
            onChange={(event) => onInputChange?.(event.target.value)}
            placeholder={
                inputPlaceholder ? t(inputPlaceholder) : inputPlaceholder
              }
            className="mt-1 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
          />
        </label>
      )}
      {actions ? (
        <div
          data-testid="app-dialog-actions"
          className={
            hasStackedActions
              ? "mt-6 grid grid-cols-1 gap-2"
              : "mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
          }
        >
          {actions.map((action, index) => (
            <AppButton
              key={t(action.label)}
              variant={action.variant ?? "primary"}
              onClick={action.onClick}
              disabled={action.disabled}
              data-dialog-initial-focus={index === 0 ? "true" : undefined}
              className={
                hasStackedActions
                  ? "min-h-11 w-full whitespace-normal px-4 py-3 leading-snug"
                  : "w-full sm:w-auto"
              }
            >
              {action.label}
            </AppButton>
          ))}
        </div>
      ) : (
        <div
          data-testid="app-dialog-actions"
          className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
        >
          {cancelLabel && (
            <AppButton
              variant="secondary"
              onClick={onCancel}
              data-dialog-initial-focus="true"
              className="w-full sm:w-auto"
            >
              {t(cancelLabel)}
            </AppButton>
          )}
          <AppButton
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            data-dialog-initial-focus={cancelLabel ? undefined : "true"}
            disabled={inputValue !== undefined && !inputValue.trim()}
            className="w-full sm:w-auto"
          >
            {t(confirmLabel)}
          </AppButton>
        </div>
      )}
    </>
  );

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/55 p-4 sm:p-6">
      {closeOnBackdrop && (
        <button
          type="button"
          aria-label={t("Закрыть окно подтверждения")}
          className="absolute inset-0 h-full w-full cursor-default"
          onClick={onCancel}
        />
      )}
      <div className="relative z-10 grid min-h-full w-full place-items-center py-2">
        {dialogRole === "alertdialog" ? (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            ref={setDialogRef}
            tabIndex={-1}
            data-testid="app-dialog-panel"
            className={panelClassName}
          >
            {panelContent}
          </div>
        ) : (
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            ref={setDialogRef}
            tabIndex={-1}
            data-testid="app-dialog-panel"
            className={panelClassName}
          >
            {panelContent}
          </section>
        )}
      </div>
    </div>
  );
}
