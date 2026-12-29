"use client";

import { useEffect, useMemo, useState } from "react";
import DraftNumberInput from "@/components/DraftNumberInput";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  calculateTournamentPrizePool,
  ensureBreakAfterLevel,
} from "@/lib/tournamentModel";
import {
  calculatePayoutAmounts,
  getPayoutRows,
  normalizePayoutRows,
  payoutProfiles,
  rebalancePayoutRows,
} from "@/lib/tournamentPayouts";
import type {
  PayoutProfileId,
  TournamentParticipant,
  TournamentSettings,
} from "@/types/tournament";
import { createStructureSpecFromLegacy } from "@/utils/structureSpec";

interface LocalServerRulesPayoutEditorProps {
  settings: TournamentSettings;
  participants: TournamentParticipant[];
  disabled: boolean;
  onSave: (settings: TournamentSettings) => Promise<boolean>;
}

const fieldClass =
  "min-h-11 w-full min-w-0 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15";

const panelClass =
  "rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-5";

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

export default function LocalServerRulesPayoutEditor({
  settings,
  participants,
  disabled,
  onSave,
}: LocalServerRulesPayoutEditorProps) {
  const { t, language } = useLanguage();
  const [draftSettings, setDraftSettings] = useState(settings);
  const [validationError, setValidationError] = useState("");
  const serializedSettings = JSON.stringify(settings);

  useEffect(() => {
    setDraftSettings(JSON.parse(serializedSettings) as TournamentSettings);
    setValidationError("");
  }, [serializedSettings]);

  const gameLevels = useMemo(() => {
    const seen = new Set<number>();
    return draftSettings.blindStructure.rows.flatMap((row) => {
      if (
        row.isBreak ||
        typeof row.levelNum !== "number" ||
        seen.has(row.levelNum)
      ) {
        return [];
      }
      seen.add(row.levelNum);
      return [row.levelNum];
    });
  }, [draftSettings.blindStructure.rows]);

  useEffect(() => {
    if (
      !draftSettings.payouts.auto ||
      draftSettings.payouts.profile === "custom"
    ) {
      return;
    }

    const nextRows = getPayoutRows(
      participants.length,
      draftSettings.payouts.profile,
    );
    if (
      JSON.stringify(nextRows) === JSON.stringify(draftSettings.payouts.rows)
    ) {
      return;
    }

    setDraftSettings((current) => ({
      ...current,
      payouts: { ...current.payouts, rows: nextRows },
    }));
  }, [
    draftSettings.payouts.auto,
    draftSettings.payouts.profile,
    draftSettings.payouts.rows,
    participants.length,
  ]);

  const prizePool = useMemo(
    () => calculateTournamentPrizePool(participants),
    [participants],
  );
  const payoutAmounts = useMemo(
    () => calculatePayoutAmounts(prizePool, draftSettings.payouts.rows),
    [draftSettings.payouts.rows, prizePool],
  );
  const payoutTotal = draftSettings.payouts.rows.reduce(
    (total, row) => total + row.percentage,
    0,
  );
  const maxPayoutPlaces = Math.min(10, participants.length);

  const updateRebuy = (patch: Partial<TournamentSettings["rebuy"]>) => {
    setDraftSettings((current) => ({
      ...current,
      rebuy: { ...current.rebuy, ...patch },
    }));
  };

  const updateAddon = (patch: Partial<TournamentSettings["addon"]>) => {
    setDraftSettings((current) => ({
      ...current,
      addon: { ...current.addon, ...patch },
    }));
  };

  const updateLateRegistration = (
    patch: Partial<TournamentSettings["lateRegistration"]>,
  ) => {
    setDraftSettings((current) => ({
      ...current,
      lateRegistration: { ...current.lateRegistration, ...patch },
    }));
  };

  const selectPayoutProfile = (profile: Exclude<PayoutProfileId, "custom">) => {
    setDraftSettings((current) => ({
      ...current,
      payouts: {
        profile,
        auto: true,
        rows: getPayoutRows(participants.length, profile),
      },
    }));
  };

  const changePayoutPercentage = (index: number, percentage: number) => {
    setDraftSettings((current) => ({
      ...current,
      payouts: {
        profile: "custom",
        auto: false,
        rows: rebalancePayoutRows(current.payouts.rows, index, percentage),
      },
    }));
  };

  const addPayoutPlace = () => {
    setDraftSettings((current) => {
      if (current.payouts.rows.length >= maxPayoutPlaces) return current;
      const nextRows = [
        ...current.payouts.rows,
        { place: current.payouts.rows.length + 1, percentage: 0 },
      ];
      return {
        ...current,
        payouts: {
          profile: "custom",
          auto: false,
          rows: normalizePayoutRows(nextRows),
        },
      };
    });
  };

  const removePayoutPlace = (index: number) => {
    setDraftSettings((current) => {
      if (current.payouts.rows.length <= 1) return current;
      const nextRows = current.payouts.rows.filter(
        (_, rowIndex) => rowIndex !== index,
      );
      return {
        ...current,
        payouts: {
          profile: "custom",
          auto: false,
          rows: normalizePayoutRows(nextRows),
        },
      };
    });
  };

  const handleSave = async () => {
    const levels = new Set(gameLevels);
    const { rebuy, addon, lateRegistration, payouts } = draftSettings;

    if (
      rebuy.enabled &&
      (rebuy.price < 0 ||
        !Number.isFinite(rebuy.price) ||
        !Number.isSafeInteger(rebuy.chips) ||
        rebuy.chips < 1 ||
        (rebuy.availableThroughLevel !== null &&
          !levels.has(rebuy.availableThroughLevel)) ||
        (rebuy.maxPerPlayer !== null &&
          (!Number.isSafeInteger(rebuy.maxPerPlayer) ||
            rebuy.maxPerPlayer < 1)))
    ) {
      setValidationError(t("Проверьте настройки ребаев."));
      return;
    }

    if (
      addon.enabled &&
      (addon.price < 0 ||
        !Number.isFinite(addon.price) ||
        !Number.isSafeInteger(addon.chips) ||
        addon.chips < 1 ||
        addon.availableDuringBreakAfterLevel === null ||
        !levels.has(addon.availableDuringBreakAfterLevel))
    ) {
      setValidationError(
        t("Проверьте настройки аддона и уровень его доступности."),
      );
      return;
    }

    if (
      lateRegistration.enabled &&
      lateRegistration.availableThroughLevel !== null &&
      !levels.has(lateRegistration.availableThroughLevel)
    ) {
      setValidationError(
        t("Уровень закрытия поздней регистрации должен быть не меньше 1."),
      );
      return;
    }

    if (
      payouts.rows.length === 0 ||
      payouts.rows.length > 10 ||
      payouts.rows.some(
        (row) =>
          !Number.isFinite(row.percentage) ||
          row.percentage < 0 ||
          row.percentage > 100,
      ) ||
      Math.abs(payoutTotal - 100) >= 0.001
    ) {
      setValidationError(
        t("Распределение призовых мест должно составлять ровно 100%."),
      );
      return;
    }

    let nextSettings = draftSettings;
    if (addon.enabled && addon.availableDuringBreakAfterLevel !== null) {
      const currentRows = draftSettings.blindStructure.rows;
      const rows = ensureBreakAfterLevel(
        currentRows,
        addon.availableDuringBreakAfterLevel,
        draftSettings.blindStructure.config.breakDuration,
      );

      if (rows !== currentRows) {
        const spec = createStructureSpecFromLegacy({
          config: draftSettings.blindStructure.config,
          customBlindValues: draftSettings.blindStructure.customBlindValues,
          generationRule: draftSettings.blindStructure.generationRule,
          rows,
          existingSpec: draftSettings.blindStructure.spec,
        });
        nextSettings = {
          ...draftSettings,
          blindStructure: {
            ...draftSettings.blindStructure,
            rows,
            spec,
          },
        };
      }
    }

    setValidationError("");
    await onSave(nextSettings);
  };

  const labelClass =
    "mb-1.5 block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]";

  return (
    <section
      aria-label={t("Правила дополнительных покупок и выплаты")}
      className="mt-7 border-t border-[var(--ru-color-border)] pt-5"
    >
      <div>
        <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
          {t("Дополнительные покупки и выплаты")}
        </h3>
        <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
          {t(
            "Настройте ребаи, аддоны, позднюю регистрацию и распределение призового фонда.",
          )}
        </p>
      </div>

      {validationError && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
        >
          {validationError}
        </p>
      )}

      <div className="mt-4 grid min-w-0 gap-4">
        <section className={panelClass}>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={draftSettings.rebuy.enabled}
              disabled={disabled}
              onChange={(event) =>
                updateRebuy({ enabled: event.target.checked })
              }
              className="h-4 w-4 accent-[var(--ru-color-accent)]"
            />
            <span className="font-bold text-[var(--ru-color-text)]">
              {t("Разрешить ребаи")}
            </span>
          </label>

          <div
            className={`mt-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 ${draftSettings.rebuy.enabled ? "" : "opacity-45"}`}
          >
            <div className="block min-w-0">
              <label htmlFor="local-rebuy-price" className={labelClass}>
                {t("Стоимость")}
              </label>
              <DraftNumberInput
                id="local-rebuy-price"
                ariaLabel="Стоимость ребая"
                value={draftSettings.rebuy.price}
                min={0}
                step={100}
                disabled={disabled || !draftSettings.rebuy.enabled}
                onChange={(value) =>
                  updateRebuy({ price: Math.max(0, Number(value) || 0) })
                }
              />
            </div>
            <div className="block min-w-0">
              <label htmlFor="local-rebuy-chips" className={labelClass}>
                {t("Фишки за ребай")}
              </label>
              <DraftNumberInput
                id="local-rebuy-chips"
                ariaLabel="Фишки за ребай"
                value={draftSettings.rebuy.chips}
                min={1}
                step={1000}
                disabled={disabled || !draftSettings.rebuy.enabled}
                onChange={(value) =>
                  updateRebuy({
                    chips: Math.max(1, Math.floor(Number(value) || 1)),
                  })
                }
              />
            </div>
            <label className="block min-w-0">
              <span className={labelClass}>
                {t("Ребаи доступны до уровня")}
              </span>
              <select
                id="local-rebuy-level"
                className={fieldClass}
                disabled={disabled || !draftSettings.rebuy.enabled}
                value={draftSettings.rebuy.availableThroughLevel ?? "unlimited"}
                onChange={(event) =>
                  updateRebuy({
                    availableThroughLevel:
                      event.target.value === "unlimited"
                        ? null
                        : Number(event.target.value),
                  })
                }
              >
                <option value="unlimited">{t("Без ограничений")}</option>
                {gameLevels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className={labelClass}>{t("Максимум на игрока")}</span>
              <select
                id="local-rebuy-max-per-player"
                className={fieldClass}
                disabled={disabled || !draftSettings.rebuy.enabled}
                value={draftSettings.rebuy.maxPerPlayer ?? "unlimited"}
                onChange={(event) =>
                  updateRebuy({
                    maxPerPlayer:
                      event.target.value === "unlimited"
                        ? null
                        : Number(event.target.value),
                  })
                }
              >
                <option value="unlimited">{t("Без ограничений")}</option>
                {[1, 2, 3, 4, 5, 10].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {draftSettings.rebuy.enabled && (
            <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
              {t("Ребаи разрешены до завершения уровня")}{" "}
              {draftSettings.rebuy.availableThroughLevel ??
                t("Без ограничений")}
              . {t("Они будут закрыты при начале следующего уровня.")}
            </p>
          )}
        </section>

        <section className={panelClass}>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={draftSettings.addon.enabled}
              disabled={disabled}
              onChange={(event) =>
                updateAddon({ enabled: event.target.checked })
              }
              className="h-4 w-4 accent-[var(--ru-color-accent)]"
            />
            <span className="font-bold text-[var(--ru-color-text)]">
              {t("Разрешить аддон")}
            </span>
          </label>

          <div
            className={`mt-4 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${draftSettings.addon.enabled ? "" : "opacity-45"}`}
          >
            <div className="block min-w-0">
              <label htmlFor="local-addon-price" className={labelClass}>
                {t("Стоимость")}
              </label>
              <DraftNumberInput
                id="local-addon-price"
                ariaLabel="Стоимость аддона"
                value={draftSettings.addon.price}
                min={0}
                step={100}
                disabled={disabled || !draftSettings.addon.enabled}
                onChange={(value) =>
                  updateAddon({ price: Math.max(0, Number(value) || 0) })
                }
              />
            </div>
            <div className="block min-w-0">
              <label htmlFor="local-addon-chips" className={labelClass}>
                {t("Фишки за аддон")}
              </label>
              <DraftNumberInput
                id="local-addon-chips"
                ariaLabel="Фишки за аддон"
                value={draftSettings.addon.chips}
                min={1}
                step={1000}
                disabled={disabled || !draftSettings.addon.enabled}
                onChange={(value) =>
                  updateAddon({
                    chips: Math.max(1, Math.floor(Number(value) || 1)),
                  })
                }
              />
            </div>
            <label className="block min-w-0">
              <span className={labelClass}>
                {t("Аддон в перерыве после уровня")}
              </span>
              <select
                id="local-addon-level"
                className={fieldClass}
                disabled={
                  disabled ||
                  !draftSettings.addon.enabled ||
                  gameLevels.length === 0
                }
                value={draftSettings.addon.availableDuringBreakAfterLevel ?? ""}
                onChange={(event) =>
                  updateAddon({
                    availableDuringBreakAfterLevel: event.target.value
                      ? Number(event.target.value)
                      : null,
                  })
                }
              >
                <option value="">{t("Не настроен")}</option>
                {gameLevels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {draftSettings.addon.enabled && (
            <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
              {t(
                "Аддон можно будет приобрести только в перерыве сразу после выбранного уровня. Один аддон на игрока.",
              )}
            </p>
          )}
        </section>

        <section className={panelClass}>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={draftSettings.lateRegistration.enabled}
              disabled={disabled}
              onChange={(event) =>
                updateLateRegistration({ enabled: event.target.checked })
              }
              className="h-4 w-4 accent-[var(--ru-color-accent)]"
            />
            <span className="font-bold text-[var(--ru-color-text)]">
              {t("Разрешить позднюю регистрацию")}
            </span>
          </label>
          <label
            className={`mt-4 block min-w-0 max-w-sm ${draftSettings.lateRegistration.enabled ? "" : "opacity-45"}`}
          >
            <span className={labelClass}>
              {t("Регистрация открыта до уровня")}
            </span>
            <select
              id="local-late-registration-level"
              className={fieldClass}
              disabled={disabled || !draftSettings.lateRegistration.enabled}
              value={
                draftSettings.lateRegistration.availableThroughLevel ??
                "unlimited"
              }
              onChange={(event) =>
                updateLateRegistration({
                  availableThroughLevel:
                    event.target.value === "unlimited"
                      ? null
                      : Number(event.target.value),
                })
              }
            >
              <option value="unlimited">{t("Без ограничений")}</option>
              {gameLevels.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-3 text-xs text-[var(--ru-color-text-muted)]">
            {t(
              "Поздняя регистрация позволяет добавить нового участника. Это не то же самое, что ребай.",
            )}
          </p>
        </section>

        <section className={panelClass}>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.8fr)]">
            <label htmlFor="local-payout-profile" className="block min-w-0">
              <span className={labelClass}>{t("Схема выплат")}</span>
              <select
                id="local-payout-profile"
                aria-label={t("Схема выплат")}
                className={fieldClass}
                disabled={disabled}
                value={draftSettings.payouts.profile}
                onChange={(event) => {
                  if (event.target.value === "custom") return;
                  selectPayoutProfile(
                    event.target.value as Exclude<PayoutProfileId, "custom">,
                  );
                }}
              >
                {payoutProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {t(profile.label)}
                  </option>
                ))}
                {draftSettings.payouts.profile === "custom" && (
                  <option value="custom">{t("Пользовательская")}</option>
                )}
              </select>
              <span className="mt-1 block text-[11px] text-[var(--ru-color-text-muted)]">
                {draftSettings.payouts.auto
                  ? t("Проценты рассчитываются по числу игроков.")
                  : t("Распределение можно изменить вручную.")}
              </span>
            </label>
            <div className="rounded-xl bg-[var(--ru-color-surface-muted)] px-4 py-3">
              <p className="text-xs text-[var(--ru-color-text-muted)]">
                {t("Текущий призовой фонд")}
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-[var(--ru-color-text)]">
                {formatNumber(prizePool, language)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--ru-color-text-muted)]">
                {t(
                  "Бай-ины участников. Ребаи и аддоны будут добавляться по ходу турнира.",
                )}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ru-color-border)] pt-4">
            <h4 className="font-bold text-[var(--ru-color-text)]">
              {t("Призовые места")}
            </h4>
            <span
              className={`text-xs font-bold ${Math.abs(payoutTotal - 100) < 0.001 ? "text-[var(--ru-color-success)]" : "text-[var(--ru-color-warning)]"}`}
            >
              {t("Распределено:")} {payoutTotal}%
            </span>
          </div>

          <div className="mt-3 grid gap-2">
            {draftSettings.payouts.rows.map((row, index) => (
              <div
                key={row.place}
                className="grid grid-cols-[minmax(0,1fr)_auto_36px] items-center gap-2 rounded-xl bg-[var(--ru-color-surface-muted)] p-2 sm:grid-cols-[minmax(0,1fr)_10rem_minmax(0,1fr)_40px]"
              >
                <span className="min-w-0 text-sm font-bold text-[var(--ru-color-text)]">
                  {row.place} {t("место")}
                </span>
                <div className="col-span-2 col-start-1 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                  <DraftNumberInput
                    id={`local-payout-${row.place}`}
                    ariaLabel={`Процент ${row.place} места`}
                    value={row.percentage}
                    min={0}
                    max={100}
                    disabled={disabled || draftSettings.payouts.auto}
                    onChange={(value) =>
                      changePayoutPercentage(
                        index,
                        Math.min(
                          100,
                          Math.max(0, Math.floor(Number(value) || 0)),
                        ),
                      )
                    }
                  />
                </div>
                <span className="col-start-2 row-start-1 whitespace-nowrap text-right text-sm font-semibold tabular-nums text-[var(--ru-color-text)] sm:col-start-3">
                  {formatNumber(payoutAmounts[index] ?? 0, language)}
                </span>
                <button
                  type="button"
                  disabled={
                    disabled ||
                    draftSettings.payouts.auto ||
                    draftSettings.payouts.rows.length <= 1
                  }
                  onClick={() => removePayoutPlace(index)}
                  aria-label={t(`Удалить призовое место ${row.place}`)}
                  className="col-start-3 row-span-2 h-10 w-9 rounded-lg border border-[var(--ru-color-border)] text-[var(--ru-color-text-muted)] hover:text-[var(--ru-color-danger)] disabled:opacity-30 sm:col-start-4 sm:row-span-1"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={
                disabled ||
                draftSettings.payouts.auto ||
                draftSettings.payouts.rows.length >= maxPayoutPlaces
              }
              onClick={addPayoutPlace}
              className="rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {t("+ Добавить призовое место")}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => selectPayoutProfile("home")}
              className="text-xs font-bold text-[var(--ru-color-accent)] hover:underline disabled:opacity-45"
            >
              {t("Вернуть автоматическое распределение")}
            </button>
          </div>
        </section>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--ru-color-text-muted)]">
          {t(
            "Изменения правил и выплат вступят в силу после сохранения в локальную базу данных.",
          )}
        </p>
        <button
          type="button"
          disabled={
            disabled ||
            JSON.stringify(draftSettings) === JSON.stringify(settings)
          }
          onClick={() => void handleSave()}
          className="min-h-11 w-full shrink-0 rounded-lg bg-[var(--ru-color-accent)] px-4 py-2.5 text-sm font-bold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] sm:w-auto"
        >
          {t("Сохранить правила и выплаты")}
        </button>
      </div>
    </section>
  );
}
