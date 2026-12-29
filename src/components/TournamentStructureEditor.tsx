"use client";

import { useEffect, useRef, useState } from "react";
import AppDialog from "@/components/AppDialog";
import DraftNumberInput from "@/components/DraftNumberInput";
import ValidatedNumberInput from "@/components/ValidatedNumberInput";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import type {
  BlindGenerationRule,
  StructureSpec,
  TournamentConfig,
  TournamentRow,
} from "@/types/poker";
import { calculateAnte, calculateSmallBlind } from "@/utils/blindRules";
import calcSbFromBb from "@/utils/calcSbFromBb";
import downloadBlob from "@/utils/downloadBlob";
import generateBlindsGrid, {
  getNearestStandardBigBlind,
  getNextBlindValue,
} from "@/utils/generateBlindsGrid";
import reindexGrid from "@/utils/reindexGrid";
import {
  cloneStructureSpec,
  createStructureSpecFromLegacy,
  insertStructureBreak,
  insertStructureLevel,
  removeStructureBreak,
  removeStructureLevel,
} from "@/utils/structureSpec";
import {
  createTournamentStructureJson,
  parseTournamentStructureJson,
} from "@/utils/tournamentStructureJson";

interface TournamentStructureEditorProps {
  rows: TournamentRow[];
  config: TournamentConfig;
  customBlindValues: boolean;
  generationRule: BlindGenerationRule;
  structureSpec: StructureSpec;
  showUserPresets?: boolean;
  onSave: (
    rows: TournamentRow[],
    config: TournamentConfig,
    customBlindValues: boolean,
    generationRule: BlindGenerationRule,
    structureSpec: StructureSpec,
  ) => void;
}

export default function TournamentStructureEditor({
  rows,
  config,
  customBlindValues,
  generationRule,
  structureSpec,
  showUserPresets = true,
  onSave,
}: TournamentStructureEditorProps) {
  const { t } = useLanguage();
  const saveUserPreset = usePokerStore((state) => state.saveUserPreset);
  const [draftGrid, setDraftGrid] = useState<TournamentRow[]>(rows);
  const [draftConfig, setDraftConfig] = useState<TournamentConfig>(config);
  const [draftCustomBlindValues, setDraftCustomBlindValues] =
    useState(customBlindValues);
  const [draftGenerationRule, setDraftGenerationRule] =
    useState<BlindGenerationRule>({ ...generationRule });
  const [draftStructureSpec, setDraftStructureSpec] = useState<StructureSpec>(
    () => cloneStructureSpec(structureSpec),
  );
  const [activeMobileMenuIndex, setActiveMobileMenuIndex] = useState<
    number | null
  >(null);
  const [presetName, setPresetName] = useState("");
  const [savedPresetName, setSavedPresetName] = useState("");
  const [isRecalculationDialogOpen, setIsRecalculationDialogOpen] =
    useState(false);
  const [pendingGeneratedGrid, setPendingGeneratedGrid] = useState<
    TournamentRow[] | null
  >(null);
  const [pendingImportedStructure, setPendingImportedStructure] =
    useState<ReturnType<typeof parseTournamentStructureJson> | null>(null);
  const [structureFileMessage, setStructureFileMessage] = useState<{
    kind: "info" | "success" | "error";
    text: string;
  }>({
    kind: "info",
    text: "JSON включает сетку уровней, перерывы, параметры турнира и режим блайндов.",
  });
  const structureFileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileMenuFirstActionRef = useRef<HTMLButtonElement | null>(null);
  const bigBlindInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const durationInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const rowRemoveButtonRefs = useRef<Record<number, HTMLButtonElement | null>>(
    {},
  );
  const addLevelAtEndButtonRef = useRef<HTMLButtonElement | null>(null);
  const pendingEditorFocusRef = useRef<
    | { kind: "bigBlind"; index: number }
    | { kind: "duration"; index: number }
    | { kind: "row"; index: number }
    | { kind: "end" }
    | null
  >(null);

  useEffect(() => {
    setDraftGrid(rows.map((row) => ({ ...row })));
    setDraftConfig({ ...config });
    setDraftCustomBlindValues(customBlindValues);
    setDraftGenerationRule({ ...generationRule });
    setDraftStructureSpec(cloneStructureSpec(structureSpec));
  }, [rows, config, customBlindValues, generationRule, structureSpec]);

  useEffect(() => {
    if (activeMobileMenuIndex === null) return;

    const frameId = window.requestAnimationFrame(() => {
      mobileMenuFirstActionRef.current?.focus();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [activeMobileMenuIndex]);

  // draftGrid changes are the signal that inserted/removed rows are ready for focus restoration.
  // biome-ignore lint/correctness/useExhaustiveDependencies: draftGrid must retrigger focus restoration after row edits.
  useEffect(() => {
    const pendingFocus = pendingEditorFocusRef.current;
    if (!pendingFocus) return;

    const frameId = window.requestAnimationFrame(() => {
      if (pendingFocus.kind === "bigBlind") {
        bigBlindInputRefs.current[pendingFocus.index]?.focus();
      } else if (pendingFocus.kind === "duration") {
        durationInputRefs.current[pendingFocus.index]?.focus();
      } else if (pendingFocus.kind === "row") {
        rowRemoveButtonRefs.current[pendingFocus.index]?.focus();
      } else {
        addLevelAtEndButtonRef.current?.focus();
      }

      pendingEditorFocusRef.current = null;
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [draftGrid]);

  useEffect(() => {
    if (!draftCustomBlindValues && draftGenerationRule.mode === "standard") {
      setDraftGrid((current) =>
        current.map((row) => {
          if (row.isBreak || typeof row.bb !== "number") return row;
          const previousBB = row.bb;
          const bb = getNearestStandardBigBlind(previousBB);
          const hasManualSB =
            row.sb !==
            calculateSmallBlind(previousBB, draftStructureSpec.rules.sb);
          const hasManualAnte =
            row.ante !== calculateAnte(previousBB, draftStructureSpec.rules);
          return {
            ...row,
            bb,
            sb: hasManualSB
              ? row.sb
              : calculateSmallBlind(bb, draftStructureSpec.rules.sb),
            ante: hasManualAnte
              ? row.ante
              : calculateAnte(bb, draftStructureSpec.rules),
          };
        }),
      );
    }
  }, [
    draftCustomBlindValues,
    draftGenerationRule.mode,
    draftStructureSpec.rules,
  ]);

  const recalculateFollowingBlinds = (index: number) => {
    setDraftGrid((current) => {
      const selectedRow = current[index];
      if (
        !selectedRow ||
        selectedRow.isBreak ||
        typeof selectedRow.bb !== "number"
      ) {
        return current;
      }

      let previousBB = selectedRow.bb;

      return current.map((row, rowIndex) => {
        if (rowIndex <= index || row.isBreak || typeof row.bb !== "number") {
          return row;
        }

        const previousRowBB = row.bb;
        const hasManualSB =
          row.sb !==
          calculateSmallBlind(previousRowBB, draftStructureSpec.rules.sb);
        const hasManualAnte =
          row.ante !== calculateAnte(previousRowBB, draftStructureSpec.rules);
        const bb = getNextBlindValue(previousBB, draftGenerationRule);
        previousBB = bb;

        return {
          ...row,
          bb,
          sb: hasManualSB
            ? row.sb
            : calculateSmallBlind(bb, draftStructureSpec.rules.sb),
          ante: hasManualAnte
            ? row.ante
            : calculateAnte(bb, draftStructureSpec.rules),
        };
      });
    });
  };

  const handleRecalculateFollowingBlinds = (index: number) => {
    recalculateFollowingBlinds(index);
    setIsRecalculationDialogOpen(true);
  };

  const updateDraftRow = (index: number, fields: Partial<TournamentRow>) => {
    setDraftGrid((current) => {
      const updatedGrid = [...current];
      const sourceRow = updatedGrid[index];
      if (!sourceRow) return current;

      const updatedRow = { ...sourceRow, ...fields };
      if (fields.bb !== undefined && typeof fields.bb === "number") {
        const previousBB =
          typeof sourceRow.bb === "number" ? sourceRow.bb : fields.bb;
        const hasManualSB =
          sourceRow.sb !==
          calculateSmallBlind(previousBB, draftStructureSpec.rules.sb);
        const hasManualAnte =
          sourceRow.ante !==
          calculateAnte(previousBB, draftStructureSpec.rules);

        updatedRow.sb = hasManualSB
          ? sourceRow.sb
          : calculateSmallBlind(fields.bb, draftStructureSpec.rules.sb);
        updatedRow.ante = hasManualAnte
          ? sourceRow.ante
          : calculateAnte(fields.bb, draftStructureSpec.rules);
      }

      updatedGrid[index] = updatedRow;
      return updatedGrid;
    });
  };

  const insertDraftRow = (index: number, isBreak: boolean) => {
    pendingEditorFocusRef.current = {
      kind: isBreak ? "duration" : "bigBlind",
      index,
    };
    const levelsBefore = draftGrid
      .slice(0, index)
      .filter((row) => !row.isBreak).length;
    const breaksBefore = draftGrid
      .slice(0, index)
      .filter((row) => row.isBreak).length;
    setDraftStructureSpec((current) =>
      isBreak
        ? insertStructureBreak(
            current,
            breaksBefore,
            current.levelIds[levelsBefore - 1] ?? null,
            draftConfig.breakDuration,
          )
        : insertStructureLevel(current, levelsBefore),
    );
    setDraftGrid((current) => {
      const updatedGrid = [...current];
      const newRow: TournamentRow = isBreak
        ? {
            isBreak: true,
            levelNum: "—",
            labelText: "Перерыв",
            sb: "—",
            bb: "—",
            ante: "—",
            duration: draftConfig.breakDuration,
          }
        : {
            isBreak: false,
            levelNum: 1,
            labelText: "Уровень 1",
            sb: calcSbFromBb(draftConfig.startBB),
            bb: draftConfig.startBB,
            ante: 0,
            duration: draftConfig.levelDuration,
          };
      updatedGrid.splice(index, 0, newRow);
      return reindexGrid(updatedGrid);
    });
  };

  const removeDraftRow = (index: number) => {
    pendingEditorFocusRef.current =
      draftGrid.length > 1
        ? { kind: "row", index: Math.min(index, draftGrid.length - 2) }
        : { kind: "end" };
    const removedRow = draftGrid[index];
    const levelsBefore = draftGrid
      .slice(0, index)
      .filter((row) => !row.isBreak).length;
    if (removedRow?.isBreak) {
      const breaksBefore = draftGrid
        .slice(0, index)
        .filter((row) => row.isBreak).length;
      setDraftStructureSpec((current) =>
        removeStructureBreak(current, breaksBefore),
      );
    } else {
      setDraftStructureSpec((current) =>
        removeStructureLevel(current, levelsBefore),
      );
    }
    setDraftGrid((current) =>
      reindexGrid(current.filter((_, rowIndex) => rowIndex !== index)),
    );
  };

  const resetDraftGrid = (generatedRows: TournamentRow[]) => {
    pendingEditorFocusRef.current = { kind: "bigBlind", index: 0 };
    setDraftStructureSpec((current) =>
      createStructureSpecFromLegacy({
        config: draftConfig,
        customBlindValues: draftCustomBlindValues,
        generationRule: draftGenerationRule,
        rows: generatedRows,
        existingSpec: current,
      }),
    );
    setDraftGrid(generatedRows);
  };

  const requestDraftGridReset = () => {
    const generatedRows = generateBlindsGrid(
      draftConfig,
      draftCustomBlindValues,
      draftGenerationRule,
    ).tempGrid;

    if (JSON.stringify(draftGrid) !== JSON.stringify(generatedRows)) {
      setPendingGeneratedGrid(generatedRows);
      return;
    }

    resetDraftGrid(generatedRows);
  };

  const confirmDraftGridReset = () => {
    if (!pendingGeneratedGrid) return;
    resetDraftGrid(pendingGeneratedGrid);
    setPendingGeneratedGrid(null);
  };

  const buildDraftStructureSpec = () =>
    createStructureSpecFromLegacy({
      config: draftConfig,
      customBlindValues: draftCustomBlindValues,
      generationRule: draftGenerationRule,
      rows: draftGrid,
      existingSpec: draftStructureSpec,
    });

  const handleSaveUserPreset = () => {
    const trimmedName = presetName.trim();
    if (!trimmedName) return;

    saveUserPreset(
      trimmedName,
      draftGrid,
      draftConfig,
      draftCustomBlindValues,
      draftGenerationRule,
      buildDraftStructureSpec(),
    );
    setSavedPresetName(trimmedName);
    setPresetName("");
  };

  const exportStructureJson = () => {
    try {
      const file = createTournamentStructureJson({
        name: presetName.trim() || t("Моя структура"),
        config: draftConfig,
        customBlindValues: draftCustomBlindValues,
        generationRule: draftGenerationRule,
        structureSpec: buildDraftStructureSpec(),
        grid: draftGrid,
      });
      const json = `${JSON.stringify(file, null, 2)}\n`;
      parseTournamentStructureJson(json);
      const blob = new Blob([json], {
        type: "application/json;charset=utf-8",
      });
      const safeName =
        file.name
          .toLowerCase()
          .replace(/[^a-zа-яё0-9]+/gi, "-")
          .replace(/^-|-$/g, "") || "structure";
      const exportDate = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `raise-up-${safeName}-${exportDate}.json`);

      setStructureFileMessage({
        kind: "success",
        text: "JSON-файл подготовлен. В нём сохранены текущая сетка и параметры редактора.",
      });
    } catch (error) {
      setStructureFileMessage({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Не удалось подготовить JSON-файл.",
      });
    }
  };

  const hasUnsavedEditorChanges =
    JSON.stringify(draftGrid) !== JSON.stringify(rows) ||
    JSON.stringify(draftConfig) !== JSON.stringify(config) ||
    draftCustomBlindValues !== customBlindValues ||
    JSON.stringify(draftGenerationRule) !== JSON.stringify(generationRule) ||
    JSON.stringify(draftStructureSpec) !== JSON.stringify(structureSpec);

  const applyImportedStructure = (
    imported: ReturnType<typeof parseTournamentStructureJson>,
  ) => {
    setDraftConfig(imported.config);
    setDraftCustomBlindValues(imported.customBlindValues);
    setDraftGenerationRule({ ...imported.generationRule });
    setDraftStructureSpec(cloneStructureSpec(imported.structureSpec));
    setDraftGrid(imported.grid.map((row) => ({ ...row })));
    setPresetName(imported.name);
    setSavedPresetName("");
    setActiveMobileMenuIndex(null);
    setStructureFileMessage({
      kind: "success",
      text: `Загружено: ${imported.grid.filter((row) => !row.isBreak).length} уровней и ${imported.grid.filter((row) => row.isBreak).length} перерывов. Проверь сетку и нажми «Сохранить сетку для турнира».`,
    });
  };

  const confirmImportedStructure = () => {
    if (!pendingImportedStructure) return;
    applyImportedStructure(pendingImportedStructure);
    setPendingImportedStructure(null);
  };

  const importStructureJson = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    try {
      if (!file.name.toLowerCase().endsWith(".json")) {
        throw new Error("Выбери файл с расширением .json.");
      }
      if (file.size > 1024 * 1024) {
        throw new Error("Файл слишком большой. Максимальный размер — 1 МБ.");
      }

      const imported = parseTournamentStructureJson(await file.text());

      if (hasUnsavedEditorChanges) {
        setPendingImportedStructure(imported);
        setStructureFileMessage({
          kind: "info",
          text: "Файл проверен. Подтвердите замену текущих несохранённых изменений.",
        });
      } else {
        applyImportedStructure(imported);
      }
    } catch (error) {
      setStructureFileMessage({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Не удалось прочитать JSON-файл.",
      });
    } finally {
      input.value = "";
    }
  };

  const insertionActionClassName =
    "flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-[var(--ru-color-text)] transition-colors hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)]";

  const renderInsertionBar = (index: number) => {
    const isOpen = activeMobileMenuIndex === index;
    const positionLabel =
      index === 0
        ? "перед первым блоком"
        : index >= draftGrid.length
          ? "после последнего блока"
          : `перед ${draftGrid[index]?.labelText ?? "следующим блоком"}`;
    const menuId = `insertion-options-${index}`;

    return (
      <div className="relative z-20 -my-3 flex h-6 items-center justify-center">
        <div className="pointer-events-none absolute inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-[var(--ru-color-accent)]/30 to-transparent opacity-0 transition-opacity md:group-hover:opacity-100" />
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setActiveMobileMenuIndex(isOpen ? null : index);
          }}
          data-testid="tournament-structure-insert-trigger"
          title={`${t("Добавить уровень или перерыв")} ${t(positionLabel)}`}
          className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--ru-color-accent)]/40 text-sm font-bold shadow-sm transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] md:hidden ${
            isOpen
              ? "rotate-45 border-[var(--ru-color-accent)] bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)]"
              : "border-[var(--ru-color-accent)]/40 bg-[var(--ru-color-surface)] text-[var(--ru-color-accent)] hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-accent)]/10"
          }`}
          aria-label={`+ ${t("Добавить уровень или перерыв")} ${t(positionLabel)}`}
          aria-expanded={isOpen}
          aria-controls={isOpen ? menuId : undefined}
        >
          +
        </button>
        <div className="hidden items-center gap-1 rounded-full border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-1 shadow-sm transition-all md:flex md:scale-95 md:opacity-60 md:group-hover:scale-100 md:group-hover:opacity-100 md:focus-within:scale-100 md:focus-within:opacity-100">
          <button
            type="button"
            onClick={() => insertDraftRow(index, false)}
            aria-label={`${t("Добавить уровень")} ${t(positionLabel)}`}
            className={insertionActionClassName}
          >
            {t("Уровень")}
          </button>
          <span
            aria-hidden="true"
            className="h-4 border-l border-[var(--ru-color-border)]"
          />
          <button
            type="button"
            onClick={() => insertDraftRow(index, true)}
            aria-label={`${t("Добавить перерыв")} ${t(positionLabel)}`}
            className={insertionActionClassName}
          >
            {t("Перерыв")}
          </button>
        </div>
        {isOpen && (
          <fieldset
            id={menuId}
            data-testid="tournament-structure-insertion-menu"
            aria-label={`${t("Добавить блок")} ${t(positionLabel)}`}
            className="absolute top-7 z-30 flex gap-1 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-1.5 text-[var(--ru-color-text)] shadow-lg"
          >
            <legend className="sr-only">
              {t("Добавить блок")} {t(positionLabel)}
            </legend>
            <button
              ref={mobileMenuFirstActionRef}
              type="button"
              onClick={() => {
                insertDraftRow(index, false);
                setActiveMobileMenuIndex(null);
              }}
              aria-label={t(`Добавить уровень ${positionLabel}`)}
              className={insertionActionClassName}
            >
              {t("+ Уровень")}
            </button>
            <span
              aria-hidden="true"
              className="my-1 border-l border-[var(--ru-color-border)]"
            />
            <button
              type="button"
              onClick={() => {
                insertDraftRow(index, true);
                setActiveMobileMenuIndex(null);
              }}
              aria-label={t(`Добавить перерыв ${positionLabel}`)}
              data-testid="tournament-structure-insert-break"
              className={insertionActionClassName}
            >
              {t("+ Перерыв")}
            </button>
          </fieldset>
        )}
      </div>
    );
  };

  return (
    <section
      data-testid="tournament-structure-editor"
      className="mt-6 border-t border-[var(--ru-color-border)] pt-5"
    >
      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-[var(--ru-color-text)]">
            {t("Ручная настройка структуры")}
          </h4>
          <p className="mt-1 text-xs text-[var(--ru-color-text-subtle)]">
            {t(
              "Настраивай правило роста, количество уровней, длительность, анте и перерывы. Любой пересчёт выполняется только по твоей команде.",
            )}
          </p>
        </div>
      </div>

      <div className="mb-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="min-w-0">
          <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
            {t("Правило роста ББ")}
          </span>
          <select
            value={draftGenerationRule.mode}
            onChange={(event) => {
              const mode = event.target.value as BlindGenerationRule["mode"];
              setDraftGenerationRule((current) => ({
                ...current,
                mode,
                value:
                  mode === "multiplier"
                    ? 1.5
                    : mode === "increment" || mode === "percentage"
                      ? 50
                      : current.value,
              }));
              if (mode !== "standard") setDraftCustomBlindValues(true);
            }}
            className="w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-2 text-xs text-[var(--ru-color-text)]"
          >
            <option value="standard">{t("Стандартная лестница")}</option>
            <option value="increment">{t("Фиксированный шаг")}</option>
            <option value="percentage">{t("Рост в процентах")}</option>
            <option value="multiplier">{t("Множитель")}</option>
          </select>
        </label>
        <div className="min-w-0">
          <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
            {t(
              draftGenerationRule.mode === "increment"
                ? "Добавлять к ББ"
                : draftGenerationRule.mode === "percentage"
                  ? "Рост, %"
                  : draftGenerationRule.mode === "multiplier"
                    ? "Умножать на"
                    : "Параметр роста",
            )}
          </span>
          <DraftNumberInput
            ariaLabel="Параметр роста"
            min={draftGenerationRule.mode === "multiplier" ? 1.01 : 1}
            allowDecimal={draftGenerationRule.mode === "multiplier"}
            disabled={draftGenerationRule.mode === "standard"}
            value={draftGenerationRule.value}
            onChange={(value) =>
              setDraftGenerationRule((current) => ({
                ...current,
                value: Number(value),
              }))
            }
            className="w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-2 text-xs text-[var(--ru-color-text)] disabled:opacity-40"
          />
        </div>
        <div className="min-w-0">
          <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
            {t("Игровых уровней")}
          </span>
          <DraftNumberInput
            ariaLabel="Игровых уровней"
            min={1}
            max={100}
            value={draftGenerationRule.levelCount}
            onChange={(value) =>
              setDraftGenerationRule((current) => ({
                ...current,
                levelCount: Number(value),
              }))
            }
            className="w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-2 text-xs text-[var(--ru-color-text)]"
          />
        </div>
        <div className="min-w-0">
          <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
            {t("Округлять до")}
          </span>
          <DraftNumberInput
            ariaLabel="Округлять до"
            min={1}
            value={draftGenerationRule.roundTo}
            onChange={(value) =>
              setDraftGenerationRule((current) => ({
                ...current,
                roundTo: Number(value),
              }))
            }
            className="w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-2 text-xs text-[var(--ru-color-text)]"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <button
            type="button"
            onClick={requestDraftGridReset}
            className="w-full rounded-lg bg-[var(--ru-color-accent)] px-3 py-2.5 text-xs font-bold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)]"
          >
            {t("Сформировать сетку по выбранному правилу")}
          </button>
          <p className="mt-2 text-[11px] text-[var(--ru-color-text-subtle)]">
            {t(
              "Сетка пересоздаётся только по нажатию кнопки. Ручные изменения не пересчитываются автоматически.",
            )}
          </p>
        </div>
      </div>

      <label className="mb-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ru-color-text-muted)]">
        <input
          type="checkbox"
          checked={draftCustomBlindValues}
          onChange={(event) => {
            setDraftCustomBlindValues(event.target.checked);
            if (!event.target.checked) {
              setDraftGenerationRule((current) => ({
                ...current,
                mode: "standard",
              }));
            }
          }}
          className="h-4 w-4 accent-[var(--ru-color-accent)]"
        />
        {t("Разрешить нестандартные значения блайндов")}
      </label>

      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text-subtle)]">
        <span>
          {t("Всего блоков:")}{" "}
          <strong className="text-[var(--ru-color-text)]">
            {draftGrid.length}
          </strong>
        </span>
        <span>
          {t(
            draftCustomBlindValues
              ? "Нестандартные значения"
              : "Стандартная сетка",
          )}
        </span>
      </div>

      <div
        data-testid="tournament-structure-list"
        className="max-h-[500px] min-w-0 space-y-1 overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-2 sm:p-3 lg:p-4"
      >
        {renderInsertionBar(0)}
        {draftGrid.map((row, index) => {
          const breakNumber = row.isBreak
            ? draftGrid
                .slice(0, index + 1)
                .filter((draftRow) => draftRow.isBreak).length
            : null;
          const durationControlLabel = row.isBreak
            ? `Длительность, Перерыв ${breakNumber}`
            : `Длительность, ${t(row.labelText)}`;
          const removeControlLabel = row.isBreak
            ? `Удалить перерыв ${breakNumber}`
            : `Удалить строку ${t(row.labelText)}`;

          return (
            <div
              key={
                row.isBreak
                  ? `break-${draftGrid.slice(0, index + 1).filter((item) => item.isBreak).length}`
                  : `level-${row.levelNum}`
              }
              data-testid="tournament-structure-row"
              data-row-kind={row.isBreak ? "break" : "level"}
              className="group space-y-1"
            >
              <div
                className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 rounded-xl border p-3 transition-colors ${row.isBreak ? "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)]" : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]  "}`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="max-w-full truncate rounded-md bg-[var(--ru-color-surface-muted)] px-2 py-1 text-xs font-black uppercase text-[var(--ru-color-text-muted)]">
                    {t(row.labelText)}
                  </span>
                </div>

                <button
                  ref={(element) => {
                    rowRemoveButtonRefs.current[index] = element;
                  }}
                  type="button"
                  onClick={() => removeDraftRow(index)}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent bg-[var(--ru-color-surface-muted)] text-xs font-bold text-[var(--ru-color-text-subtle)] transition-all hover:border-[var(--ru-color-danger)]/30 hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
                  title={t("Удалить эту строку")}
                  aria-label={t(removeControlLabel)}
                >
                  ✕
                </button>

                {row.isBreak ? (
                  <div className="col-span-2 grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2">
                    <div className="flex min-h-9 min-w-0 items-center rounded-md bg-[var(--ru-color-surface-muted)] px-3 text-xs font-bold uppercase tracking-wider text-[var(--ru-color-warning)]">
                      {t("Перерыв")}
                    </div>
                    <div className="min-w-0">
                      <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
                        {t("Мин:")}
                      </span>
                      <ValidatedNumberInput
                        inputRef={(element) => {
                          durationInputRefs.current[index] = element;
                        }}
                        controlLabel={durationControlLabel}
                        value={row.duration}
                        min={1}
                        onChange={(duration) =>
                          updateDraftRow(index, { duration })
                        }
                        className="w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-1 text-center text-xs text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="col-span-2 grid min-w-0 grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="min-w-0">
                      <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
                        {t("ББ:")}
                      </span>
                      <ValidatedNumberInput
                        inputRef={(element) => {
                          bigBlindInputRefs.current[index] = element;
                        }}
                        controlLabel={`Большой блайнд, ${t(row.labelText)}`}
                        value={Number(row.bb)}
                        min={draftCustomBlindValues ? 1 : 2}
                        blindScale
                        customValues={draftCustomBlindValues}
                        onChange={(bb) => updateDraftRow(index, { bb })}
                        className="w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-1 text-center text-xs font-extrabold text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]"
                      />
                    </div>

                    <div className="min-w-0">
                      <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
                        {t("МБ:")}
                      </span>
                      <ValidatedNumberInput
                        controlLabel={`Малый блайнд, ${t(row.labelText)}`}
                        value={Number(row.sb)}
                        min={0.5}
                        step={0.5}
                        allowDecimal
                        onChange={(sb) => updateDraftRow(index, { sb })}
                        className="w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-1 text-center text-xs text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]"
                      />
                    </div>

                    <div className="min-w-0">
                      <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
                        {t(
                          draftConfig.anteMode === "bb" ? "BB Ante:" : "Анте:",
                        )}
                      </span>
                      <ValidatedNumberInput
                        controlLabel={`Анте, ${t(row.labelText)}`}
                        value={Number(row.ante)}
                        min={0}
                        disabled={!draftConfig.useAnte}
                        onChange={(ante) => updateDraftRow(index, { ante })}
                        className="w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-1 text-center text-xs text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)] disabled:cursor-not-allowed disabled:opacity-30"
                      />
                    </div>

                    <div className="min-w-0">
                      <span className="mb-1 block text-[11px] font-bold uppercase text-[var(--ru-color-text-subtle)]">
                        {t("Мин:")}
                      </span>
                      <ValidatedNumberInput
                        inputRef={(element) => {
                          durationInputRefs.current[index] = element;
                        }}
                        controlLabel={durationControlLabel}
                        value={row.duration}
                        min={1}
                        onChange={(duration) =>
                          updateDraftRow(index, { duration })
                        }
                        className="w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-1 text-center text-xs text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]"
                      />
                    </div>

                    <div className="col-span-1 flex justify-start sm:col-span-2 lg:col-span-4 lg:justify-end">
                      <button
                        type="button"
                        disabled={
                          !draftGrid
                            .slice(index + 1)
                            .some((nextRow) => !nextRow.isBreak)
                        }
                        onClick={() => handleRecalculateFollowingBlinds(index)}
                        data-testid="tournament-structure-recalculate"
                        aria-label={`${t("Пересчитать ниже: последующие ББ, начиная с")} ${t(row.labelText)}`}
                        title={t(
                          draftCustomBlindValues
                            ? "Пересчитать последующие ББ с шагом 1"
                            : "Пересчитать последующие ББ по стандартной сетке",
                        )}
                        className="min-h-8 w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-1 text-[10px] font-bold text-[var(--ru-color-text-subtle)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:opacity-30 sm:w-auto"
                      >
                        {t("Пересчитать ниже")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {renderInsertionBar(index + 1)}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <button
          ref={addLevelAtEndButtonRef}
          type="button"
          onClick={() => insertDraftRow(draftGrid.length, false)}
          className="flex-1 cursor-pointer rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-3 text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-muted)] transition-all hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
        >
          {t("Добавить уровень в конец списка")}
        </button>
        <button
          type="button"
          onClick={() => insertDraftRow(draftGrid.length, true)}
          className="flex-1 cursor-pointer rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] py-3 text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-muted)] transition-all hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-warning)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
        >
          {t("Добавить перерыв в конец списка")}
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3">
        <h5 className="text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-muted)]">
          {t("Перенос структуры")}
        </h5>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={exportStructureJson}
            disabled={draftGrid.length === 0 || draftGrid.length > 200}
            className="min-h-10 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t("↓ Скачать JSON")}
          </button>
          <button
            type="button"
            onClick={() => structureFileInputRef.current?.click()}
            className="min-h-10 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
          >
            {t("↑ Загрузить JSON")}
          </button>
        </div>
        <input
          ref={structureFileInputRef}
          data-testid="tournament-structure-json-input"
          type="file"
          accept=".json,application/json"
          aria-label={t("Файл JSON структуры турнира")}
          onChange={importStructureJson}
          className="sr-only"
          tabIndex={-1}
        />
        <p
          data-testid="tournament-structure-json-status"
          role={
            structureFileMessage.kind === "info"
              ? undefined
              : structureFileMessage.kind === "error"
                ? "alert"
                : "status"
          }
          aria-live="polite"
          className={`mt-3 min-h-16 text-xs leading-relaxed ${
            structureFileMessage.kind === "error"
              ? "text-[var(--ru-color-danger)] "
              : structureFileMessage.kind === "success"
                ? "text-[var(--ru-color-success)] "
                : "text-[var(--ru-color-text-subtle)] "
          }`}
        >
          {t(structureFileMessage.text)}
        </p>
        <p className="text-[11px] leading-relaxed text-[var(--ru-color-text-subtle)]">
          {t(
            "Импорт заменит черновик сетки и параметры редактора. Для применения нажми «Сохранить сетку для турнира».",
          )}
        </p>
      </div>

      {showUserPresets && (
        <div className="mt-4 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3">
          <label
            htmlFor="userPresetName"
            className="mb-2 block text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)]"
          >
            {t("Сохранить структуру в «Мои структуры»")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="userPresetName"
              type="text"
              value={presetName}
              maxLength={50}
              onChange={(event) => {
                setPresetName(event.target.value);
                setSavedPresetName("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") handleSaveUserPreset();
              }}
              placeholder={t("Название структуры")}
              className="min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]"
            />
            <button
              type="button"
              onClick={handleSaveUserPreset}
              disabled={!presetName.trim()}
              className="rounded-lg border border-[var(--ru-color-accent)] px-4 py-2 text-xs font-bold text-[var(--ru-color-accent)] transition-colors hover:bg-[var(--ru-color-accent)] hover:text-[var(--ru-color-on-accent)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("Сохранить пресет")}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-[var(--ru-color-text-subtle)]">
            {t(
              "Сохраняется копия всей структуры вместе с параметрами турнира. Текущий таймер не изменяется.",
            )}
          </p>
          {savedPresetName && (
            <output className="mt-2 block text-xs font-semibold text-[var(--ru-color-success)]">
              {t("Структура")} «{savedPresetName}» {t("сохранена.")}
            </output>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() =>
          onSave(
            draftGrid,
            draftConfig,
            draftCustomBlindValues,
            draftGenerationRule,
            buildDraftStructureSpec(),
          )
        }
        className="mt-4 w-full cursor-pointer rounded-xl bg-[var(--ru-color-accent)] py-3 text-sm font-bold text-[var(--ru-color-on-accent)] shadow-md transition-colors hover:bg-[var(--ru-color-accent-hover)]"
      >
        {t("Сохранить сетку для турнира")}
      </button>
      {pendingImportedStructure && (
        <AppDialog
          dialogRole="alertdialog"
          title={t("Заменить несохранённую структуру?")}
          description={t(
            "Импортированный JSON заменит текущие изменения в редакторе блайндов. Несохранённая сетка и параметры будут потеряны.",
          )}
          confirmLabel={t("Заменить структуру")}
          cancelLabel={t("Оставить текущую")}
          danger
          onConfirm={confirmImportedStructure}
          onCancel={() => {
            setPendingImportedStructure(null);
            setStructureFileMessage({
              kind: "info",
              text: "Импорт отменён. Текущие изменения остались в редакторе.",
            });
          }}
        />
      )}
      {pendingGeneratedGrid && (
        <AppDialog
          dialogRole="alertdialog"
          title={t("Пересоздать сетку блайндов?")}
          description={t(
            "Текущая сетка будет полностью заменена значениями, рассчитанными из выбранных параметров и правила генерации. Ручные изменения в сетке не сохранятся.",
          )}
          confirmLabel={t("Пересоздать сетку")}
          cancelLabel={t("Отмена")}
          danger
          onConfirm={confirmDraftGridReset}
          onCancel={() => setPendingGeneratedGrid(null)}
        />
      )}
      {isRecalculationDialogOpen && (
        <AppDialog
          title={t("Блайнды пересчитаны")}
          description={t(
            "Значения больших блайндов для последующих уровней пересчитаны по выбранному правилу. Автоматические значения малого блайнда и анте обновлены, а вручную заданные значения сохранены.",
          )}
          confirmLabel={t("Понятно")}
          cancelLabel=""
          onConfirm={() => setIsRecalculationDialogOpen(false)}
          onCancel={() => setIsRecalculationDialogOpen(false)}
        />
      )}
    </section>
  );
}
