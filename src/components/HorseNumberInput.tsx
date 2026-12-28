"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";

interface HorseNumberInputProps {
  label: string;
  value: number | string;
  min: number;
  max?: number;
  step?: number;
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
}

const buttonBaseClassName = "horse-number-step";

export default function HorseNumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  className = "",
  disabled = false,
}: HorseNumberInputProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const numericValue = Number(value);
  const hasValidValue =
    String(value).trim() !== "" &&
    Number.isSafeInteger(numericValue) &&
    numericValue >= min &&
    (max === undefined || numericValue <= max);
  const draftNumericValue = Number(draft);
  const hasValidDraft =
    draft.trim() !== "" &&
    Number.isSafeInteger(draftNumericValue) &&
    draftNumericValue >= min &&
    (max === undefined || draftNumericValue <= max);

  const commitDraft = () => {
    if (!hasValidDraft) {
      setDraft(String(value));
      return;
    }

    const normalized = Math.min(
      max ?? Number.MAX_SAFE_INTEGER,
      Math.max(min, Math.floor(draftNumericValue)),
    );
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
    const nextValue = Math.max(
      min,
      Math.min(max ?? Number.MAX_SAFE_INTEGER, currentValue + direction * step),
    );
    const formatted = String(nextValue);
    setDraft(formatted);
    onChange(formatted);
  };

  return (
    <div className="flex w-full max-w-[190px] min-w-0 items-stretch">
      <button
        type="button"
        disabled={disabled || !hasValidValue || numericValue <= min}
        onClick={() => updateByStep(-1)}
        aria-label={t(`Уменьшить значение поля ${label}`)}
        className={`${buttonBaseClassName} rounded-l-lg border-r-0`}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        aria-label={label}
        className={`horse-field horse-number-value min-w-0 flex-1 rounded-none border-y border-x-0 px-2 py-2 text-center text-sm font-bold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${className}`}
      />
      <button
        type="button"
        disabled={
          disabled ||
          (hasValidValue && max !== undefined && numericValue >= max)
        }
        onClick={() => updateByStep(1)}
        aria-label={t(`Увеличить значение поля ${label}`)}
        className={`${buttonBaseClassName} rounded-r-lg border-l-0`}
      >
        +
      </button>
    </div>
  );
}
