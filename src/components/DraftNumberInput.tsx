"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";

interface DraftNumberInputProps {
  id?: string;
  ariaLabel?: string;
  value: number | string;
  min: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
}

const buttonBaseClassName =
  "flex w-7 shrink-0 items-center justify-center border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-sm font-bold text-[var(--ru-color-text-muted)] transition-colors hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-subtle)] disabled:border-[var(--ru-color-border)] disabled:opacity-100";

function getDecimalPlaces(value: number): number {
  const text = value.toString();
  if (text.includes("e-")) {
    return Number(text.split("e-")[1]) || 0;
  }
  return text.split(".")[1]?.length ?? 0;
}

export default function DraftNumberInput({
  id,
  ariaLabel,
  value,
  min,
  max,
  step,
  allowDecimal = false,
  onChange,
  className = "",
  disabled = false,
}: DraftNumberInputProps) {
  const { t } = useLanguage();
  const effectiveStep = step ?? (allowDecimal ? 0.1 : 1);
  const controlLabel = ariaLabel ?? id ?? "Числовое поле";
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const numericValue = Number(value);
  const hasValidValue =
    String(value).trim() !== "" &&
    Number.isFinite(numericValue) &&
    numericValue >= min &&
    (max === undefined || numericValue <= max);
  const draftNumericValue = Number(draft);
  const hasValidDraft =
    draft.trim() !== "" &&
    Number.isFinite(draftNumericValue) &&
    (allowDecimal || Number.isSafeInteger(draftNumericValue)) &&
    draftNumericValue >= min &&
    (max === undefined || draftNumericValue <= max);

  const commitDraft = () => {
    if (!hasValidDraft) {
      setDraft(String(value));
      return;
    }

    const normalized = allowDecimal
      ? draftNumericValue
      : Math.floor(draftNumericValue);
    const formatted = String(normalized);
    setDraft(formatted);
    onChange(formatted);
  };

  const updateByStep = (direction: -1 | 1) => {
    const currentValue = hasValidDraft
      ? draftNumericValue
      : hasValidValue
        ? numericValue
        : min;
    const precision = allowDecimal
      ? Math.min(
          8,
          Math.max(
            getDecimalPlaces(effectiveStep),
            getDecimalPlaces(currentValue),
          ),
        )
      : 0;
    const nextValue = Math.max(
      min,
      Math.min(
        max ?? Number.MAX_SAFE_INTEGER,
        currentValue + direction * effectiveStep,
      ),
    );
    const formatted = String(Number(nextValue.toFixed(precision)));
    setDraft(formatted);
    onChange(formatted);
  };

  const canDecrease = hasValidDraft
    ? draftNumericValue > min
    : hasValidValue && numericValue > min;
  const canIncrease =
    max === undefined ||
    (hasValidDraft
      ? draftNumericValue < max
      : !hasValidValue || numericValue < max);

  return (
    <div className="flex w-full min-w-0 items-stretch">
      <button
        type="button"
        disabled={disabled || !canDecrease}
        onClick={() => updateByStep(-1)}
        aria-label={t(`Уменьшить значение поля ${controlLabel}`)}
        className={`${buttonBaseClassName} rounded-l-md border-r-0`}
      >
        −
      </button>
      <input
        id={id}
        type="number"
        inputMode={allowDecimal ? "decimal" : "numeric"}
        min={min}
        max={max}
        step={allowDecimal ? "any" : 1}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        aria-label={t(ariaLabel ?? controlLabel)}
        className={`min-w-0 flex-1 rounded-none border-y border-x-0 border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-2 text-center text-sm text-[var(--ru-color-text)] outline-none transition-colors focus:border-[var(--ru-color-focus)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${className}`}
      />
      <button
        type="button"
        disabled={disabled || !canIncrease}
        onClick={() => updateByStep(1)}
        aria-label={t(`Увеличить значение поля ${controlLabel}`)}
        className={`${buttonBaseClassName} rounded-r-md border-l-0`}
      >
        +
      </button>
    </div>
  );
}
