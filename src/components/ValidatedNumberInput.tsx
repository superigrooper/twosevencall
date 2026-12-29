"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  getNextStandardBigBlind,
  getPreviousStandardBigBlind,
  isStandardBigBlind,
} from "@/utils/generateBlindsGrid";

interface ValidatedNumberInputProps {
  id?: string;
  value: number;
  min: number;
  max?: number;
  step?: number;
  blindScale?: boolean;
  customValues?: boolean;
  allowDecimal?: boolean;
  onChange: (value: number) => void;
  className?: string;
  controlLabel?: string;
  inputRef?: (element: HTMLInputElement | null) => void;
  disabled?: boolean;
}

export default function ValidatedNumberInput({
  id,
  value,
  min,
  max,
  step = 1,
  blindScale = false,
  customValues = false,
  allowDecimal = false,
  onChange,
  className,
  controlLabel,
  inputRef,
  disabled = false,
}: ValidatedNumberInputProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    const meetsBlindScaleRule =
      !blindScale || customValues || isStandardBigBlind(parsed);
    const isValid =
      draft.trim() !== "" &&
      Number.isFinite(parsed) &&
      (allowDecimal || Number.isInteger(parsed)) &&
      parsed >= min &&
      (max === undefined || parsed <= max) &&
      meetsBlindScaleRule;

    if (!isValid) {
      setDraft(String(value));
      return;
    }

    onChange(parsed);
  };

  const changeByButton = (direction: -1 | 1) => {
    let nextValue: number;
    if (blindScale && !customValues) {
      nextValue =
        direction > 0
          ? getNextStandardBigBlind(value)
          : getPreviousStandardBigBlind(value);
    } else {
      nextValue = value + direction * step;
    }
    nextValue = Math.max(
      min,
      max === undefined ? nextValue : Math.min(max, nextValue),
    );
    setDraft(String(nextValue));
    onChange(nextValue);
  };

  return (
    <div className="flex w-full min-w-0 items-stretch">
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={() => changeByButton(-1)}
        className="shrink-0 rounded-l-md border border-r-0 border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 text-sm font-bold text-[var(--ru-color-text-muted)] transition-colors hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={
          controlLabel
            ? t(`Уменьшить значение поля ${controlLabel}`)
            : t("Уменьшить значение")
        }
      >
        −
      </button>
      <input
        ref={inputRef}
        id={id}
        aria-label={id ? undefined : controlLabel ? t(controlLabel) : undefined}
        type="number"
        inputMode={allowDecimal ? "decimal" : "numeric"}
        min={min}
        max={max}
        step={allowDecimal || blindScale ? "any" : 1}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className={`${className ?? ""} min-w-0 flex-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-none`}
      />
      <button
        type="button"
        disabled={disabled || (max !== undefined && value >= max)}
        onClick={() => changeByButton(1)}
        className="shrink-0 rounded-r-md border border-l-0 border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 text-sm font-bold text-[var(--ru-color-text-muted)] transition-colors hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={
          controlLabel
            ? t(`Увеличить значение поля ${controlLabel}`)
            : t("Увеличить значение")
        }
      >
        +
      </button>
    </div>
  );
}
