"use client";

import { useEffect, useMemo, useState } from "react";
import HorseNumberInput from "@/components/HorseNumberInput";
import type { HorseStructureGenerationMode } from "@/db/horseMode";
import {
  generateHorseSmallBetLevels,
  getStandardHorseSmallBetLevels,
  HORSE_MAX_GENERATED_LEVELS,
} from "@/db/horseMode";
import { useLanguage } from "@/i18n/LanguageProvider";

interface HorseStructureEditorProps {
  levels: number[];
  onApply: (levels: number[]) => void;
}

const inputClassName = "horse-field horse-structure-number";
const maximumSmallBet = Math.floor(Number.MAX_SAFE_INTEGER / 2);

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU").format(
    value,
  );
}

function parseDraftLevels(values: string[]): number[] | null {
  if (values.length === 0) return null;

  const parsed = values.map(Number);
  const isValid = parsed.every(
    (level, index) =>
      Number.isSafeInteger(level) &&
      level > 0 &&
      Number.isSafeInteger(level * 2) &&
      (index === 0 || level > parsed[index - 1]),
  );

  return isValid ? parsed : null;
}

export default function HorseStructureEditor({
  levels,
  onApply,
}: HorseStructureEditorProps) {
  const { t, language } = useLanguage();
  const [generationMode, setGenerationMode] =
    useState<HorseStructureGenerationMode>("standard");
  const [startSmallBet, setStartSmallBet] = useState(String(levels[0] ?? 2));
  const [levelCount, setLevelCount] = useState(String(levels.length || 1));
  const [step, setStep] = useState("5");
  const [draftValues, setDraftValues] = useState(() => levels.map(String));

  useEffect(() => {
    setDraftValues(levels.map(String));
    setStartSmallBet(String(levels[0] ?? 2));
    setLevelCount(String(levels.length || 1));
  }, [levels]);

  const parsedDraftLevels = useMemo(
    () => parseDraftLevels(draftValues),
    [draftValues],
  );
  const isDraftValid = parsedDraftLevels !== null;
  const isUnchanged =
    isDraftValid &&
    parsedDraftLevels.length === levels.length &&
    parsedDraftLevels.every((level, index) => level === levels[index]);

  const standardLevels = useMemo(() => {
    const start = Number(startSmallBet);
    return getStandardHorseSmallBetLevels(start);
  }, [startSmallBet]);

  const generatedLevels = useMemo(
    () =>
      generateHorseSmallBetLevels(
        Number(startSmallBet),
        Number(levelCount),
        generationMode,
        Number(step),
      ),
    [generationMode, levelCount, startSmallBet, step],
  );

  const validationMessage = (() => {
    if (draftValues.length === 0) return "Добавь хотя бы один уровень.";
    for (let index = 0; index < draftValues.length; index += 1) {
      const value = draftValues[index]?.trim() ?? "";
      const level = Number(value);

      if (!value || !Number.isSafeInteger(level) || level < 1) {
        return "Small Bet должен быть целым положительным числом.";
      }

      if (!Number.isSafeInteger(level * 2)) {
        return "Получившееся значение Big Bet слишком велико.";
      }

      if (index > 0 && level <= Number(draftValues[index - 1])) {
        return "Значения Small Bet должны строго возрастать сверху вниз.";
      }
    }

    return null;
  })();

  const handleGenerate = () => {
    if (!generatedLevels) return;
    setDraftValues(generatedLevels.map(String));
  };

  const updateLevel = (index: number, value: string) => {
    setDraftValues((current) =>
      current.map((level, levelIndex) =>
        levelIndex === index ? value : level,
      ),
    );
  };

  const removeLevel = (index: number) => {
    setDraftValues((current) =>
      current.filter((_, levelIndex) => levelIndex !== index),
    );
  };

  const addLevel = () => {
    if (draftValues.length === 0) {
      const first = Number(startSmallBet);
      if (
        Number.isSafeInteger(first) &&
        first > 0 &&
        Number.isSafeInteger(first * 2)
      ) {
        setDraftValues([String(first)]);
      }
      return;
    }

    if (!parsedDraftLevels) return;

    const last = parsedDraftLevels[parsedDraftLevels.length - 1];
    const previous = parsedDraftLevels[parsedDraftLevels.length - 2];
    const increment = previous === undefined ? 1 : Math.max(1, last - previous);
    const next = last + increment;

    if (!Number.isSafeInteger(next) || !Number.isSafeInteger(next * 2)) return;
    setDraftValues((current) => [...current, String(next)]);
  };

  const restoreSavedLevels = () => {
    setDraftValues(levels.map(String));
  };

  return (
    <section className="horse-structure-editor mt-5 border-t border-gray-100 pt-5 navy:border-slate-900/50">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-gray-800 navy:text-slate-100">
          {t("Структура ставок")}
        </h3>
        <p className="mt-1 text-xs text-gray-500 navy:text-slate-400">
          {t(
            "Задай параметры построения и проверь получившуюся лестницу Small Bet /\n          Big Bet. Big Bet автоматически равен двум Small Bet.",
          )}
        </p>
      </div>

      <div className="horse-builder-panel rounded-xl border p-4">
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(250px,0.85fr)_minmax(0,1.75fr)]">
          <div data-testid="horse-bet-size-settings" className="min-w-0">
            <div className="horse-field-label mb-3">
              {t("Параметры размера ставок")}
            </div>
            <div className="horse-field-label">{t("Способ построения")}</div>

            <div className="mb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setGenerationMode("standard")}
                aria-pressed={generationMode === "standard"}
                className="horse-segmented-option rounded-lg border px-3 py-2.5 text-xs font-bold transition-colors"
              >
                {t("Стандартная лестница")}
              </button>
              <button
                type="button"
                onClick={() => setGenerationMode("step")}
                aria-pressed={generationMode === "step"}
                className="horse-segmented-option rounded-lg border px-3 py-2.5 text-xs font-bold transition-colors"
              >
                {t("Фиксированный шаг")}
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="block">
                <span className="horse-field-label">
                  {t("Стартовый Small Bet")}
                </span>
                <HorseNumberInput
                  label={t("Стартовый Small Bet")}
                  value={startSmallBet}
                  min={1}
                  max={maximumSmallBet}
                  onChange={setStartSmallBet}
                  className={inputClassName}
                />
              </div>

              <div className="block">
                <span className="mb-1.5 block text-xs font-semibold text-gray-600 navy:text-slate-300">
                  {t("Количество уровней")}
                </span>
                <HorseNumberInput
                  label={t("Количество уровней")}
                  value={levelCount}
                  min={1}
                  max={HORSE_MAX_GENERATED_LEVELS}
                  onChange={setLevelCount}
                  className={inputClassName}
                />
              </div>

              {generationMode === "step" ? (
                <div className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-gray-600 navy:text-slate-300">
                    {t("Шаг Small Bet")}
                  </span>
                  <HorseNumberInput
                    label={t("Шаг Small Bet")}
                    value={step}
                    min={1}
                    max={maximumSmallBet}
                    onChange={setStep}
                    className={inputClassName}
                  />
                </div>
              ) : (
                <div className="flex items-end">
                  <p className="horse-muted pb-2 text-xs">
                    {t(
                      "Следующие значения берутся из стандартной лестницы\n                    приложения.",
                    )}
                  </p>
                </div>
              )}
            </div>

            <div className="horse-builder-footer mt-4 flex flex-col gap-3 border-t border-gray-200 pt-3 sm:flex-row sm:items-center sm:justify-between navy:border-slate-800">
              <p className="text-xs leading-relaxed text-gray-500 navy:text-slate-400">
                {generationMode === "standard"
                  ? t(
                      `Для этого старта доступно уровней в стандартной лестнице: ${standardLevels.length}.`,
                    )
                  : t(
                      "Каждый следующий уровень будет увеличиваться на заданный шаг.",
                    )}
              </p>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!generatedLevels}
                className="horse-button horse-button-primary"
              >
                {t("Сформировать черновик")}
              </button>
            </div>
            {!generatedLevels && (
              <p className="horse-validation-message mt-2 text-xs font-medium">
                {generationMode === "standard"
                  ? t(
                      "Проверь стартовое значение и количество уровней: стандартная лестница не содержит столько уровней для выбранного старта.",
                    )
                  : t(
                      "Проверь стартовое значение, количество уровней и шаг. Нужны целые положительные числа.",
                    )}
              </p>
            )}
          </div>

          <div
            data-testid="horse-blind-grid-panel"
            className="min-w-0 xl:border-l xl:border-[var(--horse-border)] xl:pl-5"
          >
            <div className="horse-preview-heading flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="horse-field-label">
                  {t("Сетка Small Bet / Big Bet")}
                </h4>
                <p className="horse-muted mt-1 text-xs">
                  {t("Всего уровней:")} {draftValues.length}
                </p>
              </div>
              <button
                type="button"
                onClick={restoreSavedLevels}
                disabled={
                  draftValues.length === levels.length &&
                  draftValues.every(
                    (value, index) => value === String(levels[index]),
                  )
                }
                className="horse-button horse-button-secondary horse-button-compact"
              >
                {t("Отменить правки")}
              </button>
            </div>

            <div className="horse-structure-table mt-3 overflow-hidden rounded-xl border">
              <div className="horse-structure-table-header grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider sm:gap-3 sm:px-4 md:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem]">
                <span>{t("Ур.")}</span>
                <span>
                  <span className="md:hidden">Small / Big Bet</span>
                  <span className="hidden md:inline">Small Bet</span>
                </span>
                <span className="hidden md:block">Big Bet</span>
                <span className="sr-only">{t("Действия")}</span>
              </div>

              {draftValues.length > 0 ? (
                <div className="horse-structure-rows max-h-[420px] space-y-1 overflow-y-auto bg-white p-2 navy:bg-[#121224] sm:p-3">
                  {draftValues.map((value, index) => {
                    const parsedValue = Number(value);
                    const bigBet =
                      Number.isSafeInteger(parsedValue) &&
                      parsedValue > 0 &&
                      Number.isSafeInteger(parsedValue * 2)
                        ? formatNumber(parsedValue * 2, language)
                        : "—";

                    return (
                      <div
                        key={value}
                        className="horse-structure-row grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 rounded-lg border px-2 py-2 sm:gap-3 sm:px-3 md:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem]"
                      >
                        <span className="horse-level-number text-center text-xs font-bold tabular-nums">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <HorseNumberInput
                            label={t(`Small Bet, уровень ${index + 1}`)}
                            value={value}
                            min={1}
                            max={maximumSmallBet}
                            onChange={(nextValue) =>
                              updateLevel(index, nextValue)
                            }
                            className="text-center tabular-nums"
                          />
                          <div className="horse-big-bet-value horse-big-bet-mobile mt-2 flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs font-semibold tabular-nums md:hidden">
                            <span className="horse-muted text-[10px] font-bold uppercase tracking-wide">
                              Big Bet
                            </span>
                            <span>{bigBet}</span>
                          </div>
                        </div>
                        <div className="horse-big-bet-value horse-big-bet-desktop hidden rounded-md px-2 py-2 text-center text-sm font-semibold tabular-nums md:block">
                          {bigBet}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLevel(index)}
                          aria-label={t(`Удалить уровень ${index + 1}`)}
                          title={t("Удалить уровень")}
                          className="horse-remove-level col-start-3 flex h-9 w-9 items-center justify-center rounded-md transition-colors md:col-start-4"
                        >
                          <span aria-hidden="true">×</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="horse-empty-state px-4 py-8 text-center text-sm">
                  {t(
                    "В черновике нет уровней. Сформируй сетку или добавь уровень\n                  вручную.",
                  )}
                </div>
              )}
            </div>

            <div className="horse-structure-actions mt-3 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={addLevel}
                disabled={
                  draftValues.length === 0
                    ? !Number.isSafeInteger(Number(startSmallBet)) ||
                      Number(startSmallBet) < 1 ||
                      !Number.isSafeInteger(Number(startSmallBet) * 2)
                    : !isDraftValid
                }
                className="horse-button horse-button-secondary flex-1"
              >
                {t("+ Добавить уровень")}
              </button>
              <button
                type="button"
                onClick={() => parsedDraftLevels && onApply(parsedDraftLevels)}
                disabled={!isDraftValid || isUnchanged}
                className="horse-button horse-button-primary flex-1"
              >
                {t("Применить структуру и начать заново")}
              </button>
            </div>

            <p className="horse-muted mt-3 text-xs">
              {validationMessage
                ? t(validationMessage)
                : isUnchanged
                  ? t("Структура совпадает с сохранённой.")
                  : t(
                      "Черновик ещё не сохранён. Применение новой структуры начнёт турнир заново.",
                    )}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
