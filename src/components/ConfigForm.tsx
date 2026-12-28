"use client";

import { useEffect, useRef, useState } from "react";
import AppDialog from "@/components/AppDialog";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";
import type { TournamentConfig } from "@/types/poker";
import generateBlindsGrid, {
  getNearestStandardBigBlind,
} from "@/utils/generateBlindsGrid";
import NumberField from "./NumberField";

type PendingTimerAction =
  | { type: "select-standard"; presetId: string; presetName: string }
  | { type: "select-custom"; presetId: string; presetName: string }
  | { type: "apply-settings" };

interface ConfigFormProps {
  mode: "presets" | "settings";
  onClose: () => void;
}

export default function ConfigForm({ mode, onClose }: ConfigFormProps) {
  const { t, language } = useLanguage();
  const {
    config,
    setConfigValue,
    buildTournament,
    presets,
    customPresets,
    customBlindValues,
    setCustomBlindValues,
    activePresetId,
    selectPreset,
    selectUserPreset,
    renameUserPreset,
    deleteUserPreset,
    currentIndex,
    secondsLeft,
    isPaused,
    grid,
    isCustomGrid,
  } = usePokerStore();

  const [presetView, setPresetView] = useState<"standard" | "mine">("standard");
  const [previewCustomPresetId, setPreviewCustomPresetId] = useState("");
  const [editingCustomPresetId, setEditingCustomPresetId] = useState<
    string | null
  >(null);
  const [editingCustomPresetName, setEditingCustomPresetName] = useState("");
  const [confirmDeleteCustomPresetId, setConfirmDeleteCustomPresetId] =
    useState<string | null>(null);
  const [pendingTimerAction, setPendingTimerAction] =
    useState<PendingTimerAction | null>(null);
  const [previewPresetId, setPreviewPresetId] = useState(
    () =>
      presets.find((preset) => preset.id === "regular")?.id ??
      presets[0]?.id ??
      "",
  );
  const renameButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const deleteButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const myStructuresTabRef = useRef<HTMLButtonElement | null>(null);
  const editingCustomPresetInputRef = useRef<HTMLInputElement | null>(null);

  const previewPreset = presets.find((preset) => preset.id === previewPresetId);
  const previewSchedule = previewPreset
    ? generateBlindsGrid(previewPreset.config)
    : null;
  const previewCustomPreset =
    customPresets.find((preset) => preset.id === previewCustomPresetId) ??
    customPresets[0];
  const pendingDeletePreset = customPresets.find(
    (preset) => preset.id === confirmDeleteCustomPresetId,
  );
  const customPreviewRows = previewCustomPreset?.grid ?? [];
  const currentTimerRow = grid[currentIndex];
  const hasTimerProgress =
    !isPaused ||
    currentIndex > 0 ||
    (currentTimerRow !== undefined &&
      secondsLeft < currentTimerRow.duration * 60);
  const customPreviewGameLevels = customPreviewRows.filter(
    (row) => !row.isBreak,
  ).length;
  const customPreviewBreakCount = customPreviewRows.filter(
    (row) => row.isBreak,
  ).length;
  const customPreviewTotalMinutes = customPreviewRows.reduce(
    (total, row) => total + row.duration,
    0,
  );
  const formatNumber = (value: number) =>
    new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU").format(value);
  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    if (language === "en") {
      if (hours === 0) return `${remainingMinutes} min`;
      if (remainingMinutes === 0) return `${hours} hr`;
      return `${hours} hr ${remainingMinutes} min`;
    }
    if (hours === 0) return `${remainingMinutes} мин`;
    if (remainingMinutes === 0) return `${hours} ч`;
    return `${hours} ч ${remainingMinutes} мин`;
  };

  const handleChange = <K extends keyof TournamentConfig>(
    key: K,
    value: TournamentConfig[K],
  ) => {
    setConfigValue(key, value);
  };

  const handleCustomBlindValuesChange = (enabled: boolean) => {
    setCustomBlindValues(enabled);
    if (!enabled) {
      handleChange("startBB", getNearestStandardBigBlind(config.startBB));
      handleChange(
        "anteStartBB",
        getNearestStandardBigBlind(config.anteStartBB),
      );
    }
  };

  const executeTimerAction = (action: PendingTimerAction) => {
    if (action.type === "select-standard") {
      selectPreset(action.presetId);
    } else if (action.type === "select-custom") {
      selectUserPreset(action.presetId);
    } else {
      buildTournament();
    }

    setPendingTimerAction(null);
    onClose();
  };

  const requestPresetSelection = (
    source: "standard" | "custom",
    presetId: string,
    presetName: string,
  ) => {
    if (source === "custom" && activePresetId === `user:${presetId}`) {
      return;
    }

    const action: PendingTimerAction =
      source === "standard"
        ? { type: "select-standard", presetId, presetName }
        : { type: "select-custom", presetId, presetName };

    if (hasTimerProgress || isCustomGrid) {
      setPendingTimerAction(action);
      return;
    }

    executeTimerAction(action);
  };

  const handleApply = () => {
    if (hasTimerProgress) {
      setPendingTimerAction({ type: "apply-settings" });
      return;
    }

    buildTournament();
    onClose();
  };

  const confirmPendingTimerAction = () => {
    if (pendingTimerAction) executeTimerAction(pendingTimerAction);
  };

  const pendingTimerActionDialog = pendingTimerAction && (
    <AppDialog
      dialogRole="alertdialog"
      title={
        pendingTimerAction.type === "apply-settings"
          ? t("Сбросить прогресс таймера?")
          : t("Сменить структуру и сбросить таймер?")
      }
      description={
        pendingTimerAction.type === "apply-settings"
          ? t(
              "Применение настроек пересоздаст расписание и вернёт таймер к первому уровню. Текущий игровой прогресс будет потерян.",
            )
          : t(
              `Выбор структуры «${pendingTimerAction.presetName}» заменит текущую сетку и сбросит таймер к первому уровню. Текущий игровой прогресс будет потерян.`,
            )
      }
      confirmLabel={
        pendingTimerAction.type === "apply-settings"
          ? t("Применить и сбросить")
          : t("Выбрать и сбросить")
      }
      cancelLabel={t("Отмена")}
      danger
      onCancel={() => setPendingTimerAction(null)}
      onConfirm={confirmPendingTimerAction}
    />
  );

  const finishCustomPresetRename = (presetId: string, save: boolean) => {
    if (save && editingCustomPresetName.trim()) {
      renameUserPreset(presetId, editingCustomPresetName);
    }
    setEditingCustomPresetId(null);
    requestAnimationFrame(() => renameButtonRefs.current[presetId]?.focus());
  };

  useEffect(() => {
    if (editingCustomPresetId) editingCustomPresetInputRef.current?.focus();
  }, [editingCustomPresetId]);

  const confirmCustomPresetDelete = (presetId: string) => {
    const nextPreset = customPresets.find((preset) => preset.id !== presetId);
    deleteUserPreset(presetId);
    setConfirmDeleteCustomPresetId(null);

    requestAnimationFrame(() => {
      if (nextPreset) {
        deleteButtonRefs.current[nextPreset.id]?.focus();
      } else {
        myStructuresTabRef.current?.focus();
      }
    });
  };

  const panelHeader = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--ru-color-text)] ">
        {mode === "presets" ? t("Выбор пресета") : t("Настройки турнира")}
      </h3>
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] "
      >
        {t("← К таймеру")}
      </button>
    </div>
  );

  if (mode === "presets") {
    const previewConfig = previewPreset?.config;
    const scheduleRows = previewSchedule?.tempGrid ?? [];
    const gameLevels = scheduleRows.filter((row) => !row.isBreak).length;
    const breakCount = scheduleRows.filter((row) => row.isBreak).length;
    const previewIsActive = previewPreset?.id === activePresetId;

    return (
      <section
        data-testid="timer-config-panel"
        className="w-full rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 shadow-sm sm:p-5"
      >
        {panelHeader}
        <div className="mb-5 flex gap-2 border-b border-[var(--ru-color-border)] ">
          <button
            type="button"
            onClick={() => setPresetView("standard")}
            aria-pressed={presetView === "standard"}
            className={`border-b-2 px-3 py-2 text-xs font-bold transition-colors ${presetView === "standard" ? "border-[var(--ru-color-accent)] text-[var(--ru-color-accent)]" : "border-transparent text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-text)]  "}`}
          >
            {t("Стандартные")}
          </button>
          <button
            ref={myStructuresTabRef}
            type="button"
            onClick={() => setPresetView("mine")}
            aria-pressed={presetView === "mine"}
            className={`border-b-2 px-3 py-2 text-xs font-bold transition-colors ${presetView === "mine" ? "border-[var(--ru-color-accent)] text-[var(--ru-color-accent)]" : "border-transparent text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-text)]  "}`}
          >
            {t("Мои структуры")} ({customPresets.length})
          </button>
        </div>
        {presetView === "standard" ? (
          <>
            <p className="mb-5 text-xs text-[var(--ru-color-text-muted)] ">
              {t(
                "Выбери пресет, чтобы посмотреть его параметры и полную структуру уровней.",
              )}
            </p>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {presets.map((preset) => {
                const isPreviewed = previewPresetId === preset.id;
                const isActive = activePresetId === preset.id;

                return (
                  <button
                    key={preset.id}
                    data-testid={`timer-standard-preset-${preset.id}`}
                    type="button"
                    onClick={() => setPreviewPresetId(preset.id)}
                    aria-pressed={isPreviewed}
                    className={`min-h-16 rounded-lg border px-3 py-3 text-xs font-bold transition-all ${isPreviewed ? "border-[var(--ru-color-accent)] bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)] shadow-md" : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]   "}`}
                  >
                    <span className="block">{t(preset.name.trim())}</span>
                    {isActive && (
                      <span
                        className={`mt-1 block text-[9px] font-semibold ${isPreviewed ? "text-[var(--ru-color-on-accent)]/80" : "text-[var(--ru-color-success)] "}`}
                      >
                        {t("Уже применён")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {previewPreset && previewConfig && previewSchedule && (
              <div className="mt-5 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4   sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="text-lg font-extrabold text-[var(--ru-color-text)] ">
                      {t(previewPreset.name.trim())}
                    </h4>
                    <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                      {previewIsActive
                        ? t("Этот пресет сейчас используется в турнире.")
                        : t(
                            "Предварительный просмотр. Настройки турнира пока не изменены.",
                          )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      requestPresetSelection(
                        "standard",
                        previewPreset.id,
                        t(previewPreset.name.trim()),
                      )
                    }
                    disabled={previewIsActive}
                    className="rounded-lg bg-[var(--ru-color-accent)] px-4 py-2.5 text-xs font-bold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)] disabled:cursor-default disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)]  "
                  >
                    {previewIsActive
                      ? t("Пресет уже выбран")
                      : t("Выбрать пресет")}
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                      {t("Стартовые блайнды")}
                    </p>
                    <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                      {formatNumber(
                        Number(
                          scheduleRows.find((row) => !row.isBreak)?.sb ?? 0,
                        ),
                      )}{" "}
                      /{" "}
                      {formatNumber(
                        Number(
                          scheduleRows.find((row) => !row.isBreak)?.bb ?? 0,
                        ),
                      )}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                      {t("Время уровня")}
                    </p>
                    <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                      {previewConfig.levelDuration} {t("мин")}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                      {t("Игровые уровни")}
                    </p>
                    <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                      {gameLevels}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                      {t("Общее время")}
                    </p>
                    <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                      {formatDuration(previewSchedule.totalMinutes)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-xs font-bold text-[var(--ru-color-text)] ">
                      {t("Анте")}
                    </p>
                    <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                      {previewConfig.useAnte
                        ? `${t(previewConfig.anteMode === "bb" ? "BB Ante — 1 ББ" : "Обычное — 10% ББ")}, ${t("начиная с")} ${formatNumber(previewConfig.anteStartBB)} ${t("ББ")}`
                        : t("Не используется")}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-xs font-bold text-[var(--ru-color-text)] ">
                      {t("Перерывы")}
                    </p>
                    <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                      {t("Каждые")} {previewConfig.breakEvery} {t("уровня")} ·{" "}
                      {previewConfig.breakDuration} {t("мин")} · {breakCount}{" "}
                      {t(breakCount === 1 ? "перерыв" : "перерывов")}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                    <p className="text-xs font-bold text-[var(--ru-color-text)] ">
                      {t("Предупреждение")}
                    </p>
                    <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                      {t("За")} {previewConfig.warningTime}{" "}
                      {t("сек. до конца уровня")}
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-muted)] ">
                      {t("Полная структура блайндов")}
                    </h5>
                    <span className="text-[10px] text-[var(--ru-color-text-subtle)] ">
                      {gameLevels} {t("уровней")} · {breakCount}
                      {"·"}
                      {t("перерывов")}
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]  ">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-[var(--ru-color-surface-muted)] text-[10px] uppercase tracking-wider text-[var(--ru-color-text-muted)]  ">
                        <tr>
                          <th className="px-3 py-2 font-bold">
                            {t("Уровень")}
                          </th>
                          <th className="px-3 py-2 font-bold">SB</th>
                          <th className="px-3 py-2 font-bold">BB</th>
                          <th className="px-3 py-2 font-bold">{t("Анте")}</th>
                          <th className="px-3 py-2 text-right font-bold">
                            {t("Время")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {scheduleRows.map((row, index) => (
                          <tr
                            key={
                              row.isBreak
                                ? `break-${scheduleRows.slice(0, index + 1).filter((item) => item.isBreak).length}`
                                : `level-${row.levelNum}`
                            }
                            className={
                              row.isBreak
                                ? "bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)]  "
                                : "border-t border-[var(--ru-color-border)] text-[var(--ru-color-text)]  "
                            }
                          >
                            <td className="px-3 py-2 font-semibold">
                              {t(row.labelText)}
                            </td>
                            <td className="px-3 py-2">
                              {row.isBreak ? "—" : formatNumber(Number(row.sb))}
                            </td>
                            <td className="px-3 py-2">
                              {row.isBreak ? "—" : formatNumber(Number(row.bb))}
                            </td>
                            <td className="px-3 py-2">
                              {row.isBreak || !row.ante
                                ? "—"
                                : formatNumber(Number(row.ante))}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {row.duration} {t("мин")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div>
            <div className="mb-4 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-3 text-xs leading-relaxed text-[var(--ru-color-text-muted)]   ">
              <p className="font-bold">
                {t("Ваша библиотека турнирных структур")}
              </p>
              <p className="mt-1">
                {t(
                  "В редакторе настроек можно сохранить любую настроенную сетку под своим названием. Сохранение добавляет её в библиотеку, но не меняет текущий таймер. Выберите структуру здесь, чтобы просмотреть её и применить: восстановятся все уровни, блайнды, анте и перерывы, а таймер начнётся с первого блока на паузе.",
                )}
              </p>
              <p className="mt-1">
                {t(
                  "Активное название отображается в таймере. Изменения редактора вступают в силу только после сохранения ручной структуры; чтобы сохранить отдельную версию, добавьте её в библиотеку под новым названием.",
                )}
              </p>
            </div>
            {customPresets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-4 py-10 text-center  ">
                <p className="text-sm font-bold text-[var(--ru-color-text)] ">
                  {t("Пока нет сохранённых структур")}
                </p>
                <p className="mx-auto mt-2 max-w-md text-xs text-[var(--ru-color-text-muted)] ">
                  {t(
                    "Создай структуру в редакторе настроек и сохрани её под своим названием. Она появится здесь.",
                  )}
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {customPresets.map((preset) => {
                    const isPreviewed = previewCustomPreset?.id === preset.id;
                    const isEditing = editingCustomPresetId === preset.id;
                    const gameLevels = preset.grid.filter(
                      (row) => !row.isBreak,
                    ).length;

                    return (
                      <div
                        key={preset.id}
                        className={`rounded-lg border p-3 transition-colors ${isPreviewed ? "border-[var(--ru-color-accent)] bg-[var(--ru-color-surface-muted)]" : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]  "}`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          {isEditing ? (
                            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                              <input
                                ref={editingCustomPresetInputRef}
                                type="text"
                                aria-label={t(
                                  `Название структуры «${preset.name}»`,
                                )}
                                value={editingCustomPresetName}
                                maxLength={50}
                                onChange={(event) =>
                                  setEditingCustomPresetName(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    finishCustomPresetRename(preset.id, true);
                                  }
                                  if (event.key === "Escape") {
                                    finishCustomPresetRename(preset.id, false);
                                  }
                                }}
                                className="min-w-0 flex-1 rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-accent)]   "
                              />
                              <button
                                type="button"
                                disabled={!editingCustomPresetName.trim()}
                                onClick={() =>
                                  finishCustomPresetRename(preset.id, true)
                                }
                                className="rounded-md bg-[var(--ru-color-accent)] px-3 py-2 text-xs font-bold text-[var(--ru-color-on-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {t("Сохранить")}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  finishCustomPresetRename(preset.id, false)
                                }
                                className="rounded-md border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)]  "
                              >
                                {t("Отмена")}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewCustomPresetId(preset.id);
                                setConfirmDeleteCustomPresetId(null);
                              }}
                              aria-pressed={isPreviewed}
                              className="min-w-0 flex-1 text-left"
                            >
                              <span className="block truncate text-sm font-bold text-[var(--ru-color-text)] ">
                                {preset.name}
                              </span>
                              <span className="mt-1 block text-[11px] text-[var(--ru-color-text-muted)] ">
                                {gameLevels} {t("уровней")} ·{" "}
                                {
                                  preset.grid.filter((row) => row.isBreak)
                                    .length
                                }{" "}
                                {t("перерывов")}
                              </span>
                            </button>
                          )}

                          {!isEditing && (
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <button
                                ref={(element) => {
                                  renameButtonRefs.current[preset.id] = element;
                                }}
                                type="button"
                                onClick={() => {
                                  setEditingCustomPresetId(preset.id);
                                  setEditingCustomPresetName(preset.name);
                                  setConfirmDeleteCustomPresetId(null);
                                }}
                                className="rounded-md border border-[var(--ru-color-border)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]  "
                              >
                                {t("Переименовать")}
                              </button>
                              <button
                                ref={(element) => {
                                  deleteButtonRefs.current[preset.id] = element;
                                }}
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteCustomPresetId(preset.id);
                                  setEditingCustomPresetId(null);
                                }}
                                className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)]"
                              >
                                {t("Удалить")}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {previewCustomPreset && (
                  <div className="mt-5 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4   sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h4 className="text-lg font-extrabold text-[var(--ru-color-text)] ">
                          {previewCustomPreset.name}
                        </h4>
                        <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                          {t("Предварительный просмотр сохранённой структуры.")}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          requestPresetSelection(
                            "custom",
                            previewCustomPreset.id,
                            previewCustomPreset.name,
                          )
                        }
                        className="rounded-lg bg-[var(--ru-color-accent)] px-4 py-2.5 text-xs font-bold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)]"
                      >
                        {t("Выбрать структуру")}
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                          {t("Стартовые блайнды")}
                        </p>
                        <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                          {formatNumber(
                            Number(
                              customPreviewRows.find((row) => !row.isBreak)
                                ?.sb ?? 0,
                            ),
                          )}{" "}
                          /{" "}
                          {formatNumber(
                            Number(
                              customPreviewRows.find((row) => !row.isBreak)
                                ?.bb ?? 0,
                            ),
                          )}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                          {t("Игровые уровни")}
                        </p>
                        <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                          {customPreviewGameLevels}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
                          {t("Общее время")}
                        </p>
                        <p className="mt-1 text-base font-extrabold text-[var(--ru-color-text)] ">
                          {formatDuration(customPreviewTotalMinutes)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                      <p className="text-xs font-bold text-[var(--ru-color-text)] ">
                        {t("Анте")}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                        {previewCustomPreset.config.useAnte
                          ? `${t(previewCustomPreset.config.anteMode === "bb" ? "BB Ante — 1 ББ" : "Обычное — 10% ББ")}, ${t("начиная с")} ${formatNumber(previewCustomPreset.config.anteStartBB)} ${t("ББ")}`
                          : t("Не используется")}
                      </p>
                    </div>

                    <div className="mt-3 rounded-lg bg-[var(--ru-color-surface)] p-3 ">
                      <p className="text-xs font-bold text-[var(--ru-color-text)] ">
                        {t("Режим блайндов")}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] ">
                        {previewCustomPreset.customBlindValues
                          ? t("Разрешены любые целые значения")
                          : t("Только значения стандартной сетки")}
                      </p>
                    </div>

                    <div className="mt-5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-muted)] ">
                          {t("Полная структура блайндов")}
                        </h5>
                        <span className="text-[10px] text-[var(--ru-color-text-subtle)] ">
                          {customPreviewGameLevels} {t("уровней")} ·{" "}
                          {customPreviewBreakCount} {t("перерывов")}
                        </span>
                      </div>
                      <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]  ">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="sticky top-0 bg-[var(--ru-color-surface-muted)] text-[10px] uppercase tracking-wider text-[var(--ru-color-text-muted)]  ">
                            <tr>
                              <th className="px-3 py-2 font-bold">
                                {t("Уровень")}
                              </th>
                              <th className="px-3 py-2 font-bold">SB</th>
                              <th className="px-3 py-2 font-bold">BB</th>
                              <th className="px-3 py-2 font-bold">
                                {t("Анте")}
                              </th>
                              <th className="px-3 py-2 text-right font-bold">
                                {t("Время")}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {customPreviewRows.map((row, index) => (
                              <tr
                                key={
                                  row.isBreak
                                    ? `break-${customPreviewRows.slice(0, index + 1).filter((item) => item.isBreak).length}`
                                    : `level-${row.levelNum}`
                                }
                                className={
                                  row.isBreak
                                    ? "bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)]  "
                                    : "border-t border-[var(--ru-color-border)] text-[var(--ru-color-text)]  "
                                }
                              >
                                <td className="px-3 py-2 font-semibold">
                                  {t(row.labelText)}
                                </td>
                                <td className="px-3 py-2">
                                  {row.isBreak
                                    ? "—"
                                    : formatNumber(Number(row.sb))}
                                </td>
                                <td className="px-3 py-2">
                                  {row.isBreak
                                    ? "—"
                                    : formatNumber(Number(row.bb))}
                                </td>
                                <td className="px-3 py-2">
                                  {row.isBreak || !row.ante
                                    ? "—"
                                    : formatNumber(Number(row.ante))}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {row.duration} {t("мин")}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {pendingDeletePreset && (
          <AppDialog
            dialogRole="alertdialog"
            closeOnBackdrop
            title={`${t("Удалить структуру")} «${pendingDeletePreset.name}»?`}
            description={t(
              "Структура и сохранённая сетка уровней будут удалены без возможности восстановления.",
            )}
            confirmLabel={t("Удалить")}
            cancelLabel={t("Отмена")}
            danger
            onCancel={() => setConfirmDeleteCustomPresetId(null)}
            onConfirm={() => confirmCustomPresetDelete(pendingDeletePreset.id)}
          />
        )}
        {pendingTimerActionDialog}
      </section>
    );
  }

  return (
    <section
      data-testid="timer-config-panel"
      className="w-full rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 shadow-sm sm:p-5"
    >
      {panelHeader}

      <div className="mb-4 border-t border-[var(--ru-color-border)] pt-4 ">
        <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--ru-color-text-muted)] ">
          <input
            type="checkbox"
            checked={customBlindValues}
            onChange={(event) =>
              handleCustomBlindValuesChange(event.target.checked)
            }
            className="h-4 w-4 cursor-pointer accent-[var(--ru-color-accent)]"
          />
          {t("Кастомные значения блайндов")}
        </label>
        <div className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--ru-color-text-subtle)] ">
          {t("Основные параметры")}
        </div>

        <div className="space-y-3.5">
          <NumberField
            id="startBB"
            label={t("Стартовый ББ:")}
            value={config.startBB}
            min={customBlindValues ? 1 : 2}
            blindScale
            customValues={customBlindValues}
            onChange={(value) => handleChange("startBB", value)}
          />

          <NumberField
            id="levelDuration"
            label={t("Время игрового отрезка (мин):")}
            value={config.levelDuration}
            min={1}
            onChange={(value) => handleChange("levelDuration", value)}
          />

          <div className="flex items-center justify-between py-1">
            <label
              htmlFor="useAnte"
              className="text-sm font-medium text-[var(--ru-color-text-muted)] "
            >
              {t("Использовать анте:")}
            </label>
            <input
              id="useAnte"
              type="checkbox"
              checked={config.useAnte}
              onChange={(event) =>
                handleChange("useAnte", event.target.checked)
              }
              className="h-5 w-5 cursor-pointer accent-[var(--ru-color-accent)]"
            />
          </div>

          {config.useAnte && (
            <>
              <div className="flex items-center justify-between gap-4">
                <label
                  htmlFor="anteMode"
                  className="text-sm font-medium text-[var(--ru-color-text-muted)] "
                >
                  {t("Режим анте:")}
                </label>
                <select
                  id="anteMode"
                  value={config.anteMode}
                  onChange={(event) =>
                    handleChange(
                      "anteMode",
                      event.target.value as TournamentConfig["anteMode"],
                    )
                  }
                  className="max-w-[220px] rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-accent)]   "
                >
                  <option value="standard">{t("Обычное (10% ББ)")}</option>
                  <option value="bb">{t("BB Ante (1 ББ)")}</option>
                </select>
              </div>

              <NumberField
                id="anteStartBB"
                label={t("Анте начиная с ББ ≥:")}
                value={config.anteStartBB}
                min={customBlindValues ? 1 : 2}
                blindScale
                customValues={customBlindValues}
                onChange={(value) => handleChange("anteStartBB", value)}
              />
            </>
          )}

          <NumberField
            id="breakEvery"
            label={t("Перерыв каждые (ур.):")}
            value={config.breakEvery}
            min={1}
            onChange={(value) => handleChange("breakEvery", value)}
          />

          <NumberField
            id="breakDuration"
            label={t("Длина перерыва (мин):")}
            value={config.breakDuration}
            min={1}
            onChange={(value) => handleChange("breakDuration", value)}
          />
        </div>

        <button
          type="button"
          onClick={handleApply}
          className="mt-5 w-full cursor-pointer rounded-lg bg-[var(--ru-color-accent)] py-3 text-sm font-bold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)]"
        >
          {t("Применить настройки и вернуться к таймеру")}
        </button>
        <p className="mt-2 text-xs text-[var(--ru-color-text-muted)] ">
          {t(
            "Применение параметров пересоздаст расписание и сбросит таймер к первому блоку.",
          )}
        </p>
      </div>
      {pendingTimerActionDialog}
    </section>
  );
}
