"use client";

import { useEffect, useMemo, useState } from "react";
import BackToListLink from "@/components/BackToListLink";
import DraftNumberInput from "@/components/DraftNumberInput";
import Footer from "@/components/Footer";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import { type ColorUpPlayer, calculateColorUp } from "@/lib/colorUp";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import getThemeClass from "@/utils/getThemeClass";

const DEFAULT_DENOMINATIONS = [5, 25, 100, 500, 1000, 5000];

function getDenominationChipStyle(denomination: number): string {
  const styles: Record<number, string> = {
    1: "bg-white border-gray-400",
    5: "bg-red-600 border-red-700",
    10: "bg-blue-600 border-blue-700",
    25: "bg-green-600 border-green-700",
    100: "bg-gray-950 border-black",
    500: "bg-purple-600 border-purple-700",
    1000: "bg-amber-400 border-amber-500",
    5000: "bg-pink-500 border-pink-600",
    10000: "bg-cyan-400 border-cyan-500",
  };

  return styles[denomination] ?? "bg-slate-500 border-slate-600";
}

const inputClass =
  "min-h-10 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15 disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)]";
const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm font-semibold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-text)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-muted)] disabled:border-[var(--ru-color-border)] disabled:opacity-100";
const panelClass =
  "rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 md:p-5";
const tableHeaderClass =
  "border-b border-[var(--ru-color-border)] text-left text-xs text-[var(--ru-color-text-subtle)]";
const tableRowClass =
  "border-b border-[var(--ru-color-border)] transition-colors hover:bg-[var(--ru-color-surface-muted)]/40 last:border-0";

type ColorUpPagePlayer = ColorUpPlayer & {
  tournamentStack?: number;
  defaultNameIndex?: number;
};

function createPlayer(
  id: string,
  name: string,
  tournamentStack?: number,
  defaultNameIndex?: number,
): ColorUpPagePlayer {
  return {
    id,
    name,
    ...(typeof tournamentStack === "number" ? { tournamentStack } : {}),
    ...(typeof defaultNameIndex === "number" ? { defaultNameIndex } : {}),
    chipCounts: Object.fromEntries(
      DEFAULT_DENOMINATIONS.map((denomination) => [denomination, 0]),
    ),
  };
}

function formatNumberWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function readCount(value: string): number {
  if (value.trim() === "") return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
}

function createId(): string {
  return typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `player-${String(Date.now())}`;
}

export default function ColorUpPage() {
  const { t, language } = useLanguage();
  const formatNumber = (value: number) =>
    formatNumberWithLocale(value, language);
  const theme = usePokerStore((state) => state.theme);
  const activeTournament = useTournamentStore(
    (state) =>
      state.sessions.find(
        (session) =>
          session.id === state.activeSessionId && session.status === "running",
      ) ?? null,
  );
  const [denominations, setDenominations] = useState(DEFAULT_DENOMINATIONS);
  const [targetDenomination, setTargetDenomination] = useState(100);
  const [players, setPlayers] = useState<ColorUpPagePlayer[]>(() => [
    createPlayer("player-1", t("Игрок 1"), undefined, 1),
    createPlayer("player-2", t("Игрок 2"), undefined, 2),
  ]);

  useEffect(() => {
    setPlayers((current) =>
      current.map((player) =>
        typeof player.defaultNameIndex === "number"
          ? {
              ...player,
              name: t(`Игрок ${String(player.defaultNameIndex)}`),
            }
          : player,
      ),
    );
  }, [t]);

  const sortedDenominations = useMemo(
    () => [...denominations].sort((a, b) => a - b),
    [denominations],
  );

  const calculation = useMemo(() => {
    try {
      return {
        result: calculateColorUp(
          players,
          sortedDenominations,
          targetDenomination,
        ),
        error: null as string | null,
      };
    } catch (error) {
      return {
        result: null,
        error:
          error instanceof Error
            ? error.message
            : "Не удалось рассчитать обмен фишек.",
      };
    }
  }, [players, sortedDenominations, targetDenomination]);

  const importTournamentPlayers = () => {
    if (!activeTournament) return;

    const activeParticipants = activeTournament.participants.filter(
      (participant) => participant.status === "active",
    );
    setPlayers(
      activeParticipants.map((participant) =>
        createPlayer(
          participant.id,
          participant.name,
          participant.currentStack,
        ),
      ),
    );
  };

  const addPlayer = () => {
    setPlayers((current) => [
      ...current,
      createPlayer(
        createId(),
        t(`Игрок ${String(current.length + 1)}`),
        undefined,
        current.length + 1,
      ),
    ]);
  };

  const removePlayer = (id: string) => {
    setPlayers((current) => current.filter((player) => player.id !== id));
  };

  const updatePlayerName = (id: string, name: string) => {
    setPlayers((current) =>
      current.map((player) =>
        player.id === id
          ? { ...player, name, defaultNameIndex: undefined }
          : player,
      ),
    );
  };

  const updateChipCount = (
    playerId: string,
    denomination: number,
    value: string,
  ) => {
    const count = readCount(value);
    setPlayers((current) =>
      current.map((player) =>
        player.id === playerId
          ? {
              ...player,
              chipCounts: { ...player.chipCounts, [denomination]: count },
            }
          : player,
      ),
    );
  };

  const addDenomination = () => {
    const next = Math.max(...sortedDenominations) * 2;
    if (!Number.isSafeInteger(next) || denominations.includes(next)) return;
    setDenominations((current) => [...current, next].sort((a, b) => a - b));
    setPlayers((current) =>
      current.map((player) => ({
        ...player,
        chipCounts: { ...player.chipCounts, [next]: 0 },
      })),
    );
  };

  const removeDenomination = (denomination: number) => {
    if (denominations.length <= 2) return;
    const remaining = sortedDenominations.filter(
      (value) => value !== denomination,
    );
    setDenominations(remaining);
    setPlayers((current) =>
      current.map((player) => {
        const chipCounts = { ...player.chipCounts };
        delete chipCounts[denomination];
        return { ...player, chipCounts };
      }),
    );

    if (
      !remaining.includes(targetDenomination) ||
      targetDenomination <= remaining[0]
    ) {
      setTargetDenomination(
        remaining.find((value) => value > remaining[0]) ?? remaining[0],
      );
    }
  };

  const targetOptions = sortedDenominations.filter(
    (denomination) => denomination > sortedDenominations[0],
  );

  return (
    <div
      data-testid="color-up-page"
      className={[
        "min-h-[calc(100dvh-4rem)] w-full px-3 py-6 md:px-5 md:py-8",
        getThemeClass(theme),
      ].join(" ")}
    >
      <main
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col gap-6"
      >
        <header className="flex flex-col gap-3 border-b border-[var(--ru-color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
              {t("Инструменты турнира")}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
              {t("Убрать мелкие фишки")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "Рассчитайте обмен всех номиналов ниже выбранного на фишки следующего номинала. Остатки для chip race будут показаны отдельно.",
              )}
            </p>
          </div>
        </header>

        <section className={panelClass}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
                {t("Номиналы фишек")}
              </h2>
              <p className="mt-1 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                {t(
                  "Удаляются все номиналы меньше выбранного. Выбранный и более крупные номиналы остаются в игре.",
                )}
              </p>
            </div>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={addDenomination}
            >
              {t("+ Добавить следующий номинал")}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {sortedDenominations.map((denomination) => (
              <span
                key={denomination}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-1.5 text-sm font-semibold tabular-nums text-[var(--ru-color-text)]"
              >
                <span
                  aria-hidden="true"
                  className={`h-4 w-4 rounded-full border shadow-inner ${getDenominationChipStyle(denomination)}`}
                />
                {formatNumber(denomination)}
                <button
                  type="button"
                  aria-label={t(`Удалить номинал ${String(denomination)}`)}
                  disabled={denominations.length <= 2}
                  onClick={() => removeDenomination(denomination)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-base font-semibold text-[var(--ru-color-text-subtle)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)] disabled:cursor-not-allowed disabled:text-[var(--ru-color-text-subtle)] disabled:opacity-100"
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <label className="mt-5 block max-w-sm">
            <span className="mb-1.5 block text-sm font-semibold text-[var(--ru-color-text)]">
              {t("Самый маленький остающийся номинал")}
            </span>
            <select
              aria-label={t("Самый маленький остающийся номинал")}
              className={inputClass}
              value={targetDenomination}
              onChange={(event) =>
                setTargetDenomination(Number(event.target.value))
              }
            >
              {targetOptions.map((denomination) => (
                <option key={denomination} value={denomination}>
                  {formatNumber(denomination)}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className={panelClass}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
                {t("Стеки игроков")}
              </h2>
              <p className="mt-1 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                {t(
                  "Загрузите игроков и их общие стеки из активного турнира, затем вручную укажите количество фишек каждого номинала.",
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={importTournamentPlayers}
                disabled={!activeTournament}
                data-testid="color-up-import-tournament"
              >
                {t("Загрузить из текущего турнира")}
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={addPlayer}
              >
                {t("+ Добавить игрока")}
              </button>
            </div>
          </div>

          {!activeTournament ? (
            <p className="mb-3 text-xs text-[var(--ru-color-text-muted)]">
              {t("Нет активного турнира. Игроков можно добавить вручную.")}
            </p>
          ) : (
            <p className="mb-3 text-xs text-[var(--ru-color-text-muted)]">
              {t("Источник:")} {activeTournament.name}.{" "}
              {t(
                "При загрузке список игроков будет заменён; количество фишек по номиналам нужно заполнить вручную.",
              )}
            </p>
          )}

          <div
            data-testid="color-up-player-matrix-scroll"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead>
                <tr className={tableHeaderClass}>
                  <th className="sticky left-0 z-20 min-w-40 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-3 font-semibold">
                    {t("Игрок")}
                  </th>
                  <th className="px-2 py-3 text-right font-semibold">
                    {t("Стек в турнире")}
                  </th>
                  {sortedDenominations.map((denomination) => (
                    <th
                      key={denomination}
                      className={[
                        "px-2 py-3 text-right font-semibold text-[var(--ru-color-text)]",
                        denomination < targetDenomination
                          ? "underline decoration-dotted underline-offset-4"
                          : "",
                      ].join(" ")}
                    >
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`h-3 w-3 rounded-full border ${getDenominationChipStyle(denomination)}`}
                        />
                        {formatNumber(denomination)}
                      </span>
                    </th>
                  ))}
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody>
                {players.map((player, index) => (
                  <tr key={player.id} className={tableRowClass}>
                    <th className="sticky left-0 z-10 min-w-40 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-2 text-left font-medium">
                      <input
                        aria-label={t(`Имя игрока ${String(index + 1)}`)}
                        className={inputClass}
                        value={player.name}
                        onChange={(event) =>
                          updatePlayerName(player.id, event.target.value)
                        }
                        placeholder={t(`Игрок ${String(index + 1)}`)}
                      />
                    </th>
                    <td className="px-2 py-2 text-right tabular-nums text-[var(--ru-color-text-muted)]">
                      {typeof player.tournamentStack === "number"
                        ? formatNumber(player.tournamentStack)
                        : "—"}
                    </td>
                    {sortedDenominations.map((denomination) => (
                      <td key={denomination} className="min-w-32 px-2 py-2">
                        <DraftNumberInput
                          ariaLabel={t(
                            `Количество фишек ${denomination} у игрока ${index + 1}`,
                          )}
                          className={[
                            inputClass,
                            "text-right tabular-nums",
                          ].join(" ")}
                          min={0}
                          value={player.chipCounts[denomination] ?? 0}
                          onChange={(value) =>
                            updateChipCount(player.id, denomination, value)
                          }
                        />
                      </td>
                    ))}
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        aria-label={t(`Удалить игрока ${String(index + 1)}`)}
                        disabled={players.length <= 1}
                        onClick={() => removePlayer(player.id)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] text-lg font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)] disabled:cursor-not-allowed disabled:bg-[var(--ru-color-surface-muted)] disabled:text-[var(--ru-color-text-subtle)] disabled:border-[var(--ru-color-border)] disabled:opacity-100"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={panelClass}>
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
              {t("Результат обмена")}
            </h2>
            <p className="mt-1 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "Все мелкие номиналы суммируются отдельно у каждого игрока и обмениваются на максимально возможное число фишек номиналом",
              )}{" "}
              {formatNumber(targetDenomination)}.
            </p>
          </div>

          {calculation.error ? (
            <p
              className="rounded-lg border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface-muted)] px-4 py-3 text-sm text-[var(--ru-color-text-muted)]"
              role="alert"
              data-testid="color-up-error"
            >
              {t(calculation.error)}
            </p>
          ) : calculation.result ? (
            <>
              <div
                data-testid="color-up-results-scroll"
                className="overflow-x-auto"
              >
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className={tableHeaderClass}>
                      <th className="sticky left-0 z-20 min-w-36 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-3 font-semibold">
                        {t("Игрок")}
                      </th>
                      <th className="px-2 py-3 text-right font-semibold">
                        {t("Стек до")}
                      </th>
                      <th className="px-2 py-3 text-right font-semibold">
                        {t("Стоимость снятых")}
                      </th>
                      <th className="px-2 py-3 text-right font-semibold">
                        {t("Выдать фишек")} {formatNumber(targetDenomination)}
                      </th>
                      <th className="px-2 py-3 text-right font-semibold">
                        {t("Остаток для race")}
                      </th>
                      <th className="px-2 py-3 text-right font-semibold">
                        {t("Стек после обмена")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {calculation.result.players.map((player) => (
                      <tr key={player.id} className={`group ${tableRowClass}`}>
                        <th className="sticky left-0 z-10 min-w-36 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-3 font-semibold text-[var(--ru-color-text)] group-hover:bg-[var(--ru-color-surface-muted)]/40">
                          {player.name}
                        </th>
                        <td className="px-2 py-3 text-right tabular-nums text-[var(--ru-color-text-muted)]">
                          {formatNumber(player.originalStackValue)}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums text-[var(--ru-color-text-muted)]">
                          {formatNumber(player.removedChipValue)}
                        </td>
                        <td
                          className="px-2 py-3 text-right font-semibold tabular-nums text-[var(--ru-color-text)]"
                          data-testid={`color-up-new-chips-${player.id}`}
                        >
                          {formatNumber(player.newTargetChips)}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums text-[var(--ru-color-warning)]">
                          {formatNumber(player.raceRemainder)}
                        </td>
                        <td className="px-2 py-3 text-right font-semibold tabular-nums text-[var(--ru-color-text)]">
                          {formatNumber(player.stackValueAfterExchange)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[var(--ru-color-border)]">
                      <th className="sticky left-0 z-10 min-w-36 border-r border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-3 font-bold text-[var(--ru-color-text)]">
                        {t("Всего")}
                      </th>
                      <td className="px-2 py-3 text-right font-bold tabular-nums">
                        {formatNumber(
                          calculation.result.totalOriginalStackValue,
                        )}
                      </td>
                      <td className="px-2 py-3 text-right font-bold tabular-nums">
                        {formatNumber(calculation.result.totalRemovedChipValue)}
                      </td>
                      <td className="px-2 py-3 text-right font-bold tabular-nums">
                        {formatNumber(calculation.result.totalNewTargetChips)}
                      </td>
                      <td
                        className="px-2 py-3 text-right font-bold tabular-nums text-[var(--ru-color-warning)]"
                        data-testid="color-up-total-race-remainder"
                      >
                        {formatNumber(calculation.result.totalRaceRemainder)}
                      </td>
                      <td className="px-2 py-3 text-right font-bold tabular-nums">
                        {formatNumber(
                          calculation.result.totalStackValueAfterExchange,
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <p className="mt-4 rounded-lg border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface-muted)] px-3 py-3 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                {t(
                  "Остаток для chip race — стоимость мелких фишек, которую нельзя обменять на целую фишку нового номинала. Проведите chip race по правилам вашего турнира и отдельно зафиксируйте, кому достались дополнительные фишки. Калькулятор не назначает победителя race автоматически.",
                )}
              </p>
            </>
          ) : null}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--ru-color-text-subtle)]">
            {t(
              "Расчёт справочный; перед выдачей фишек сверяйте фактические стеки.",
            )}
          </span>
          <BackToListLink href="/tournaments" label={t("К списку турниров")} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
