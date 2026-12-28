"use client";

import { useEffect, useRef, useState } from "react";
import AppDialog from "@/components/AppDialog";
import Footer from "@/components/Footer";
import HorseHistoryPanel from "@/components/HorseHistoryPanel";
import HorseNumberInput from "@/components/HorseNumberInput";
import HorseStructureEditor from "@/components/HorseStructureEditor";
import HorseTournamentPanel from "@/components/HorseTournamentPanel";
import { ThemeSelector } from "@/components/ThemeSelector";
import {
  calculateBringInAmount,
  HORSE_DISCIPLINES,
  isBringInDiscipline,
} from "@/db/horseMode";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useLanguage } from "@/i18n/LanguageProvider";
import { useHorseStore } from "@/store/useHorseStore";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU").format(
    value,
  );
}

type PendingHorseAction =
  | { type: "switchMode"; mode: "cash" | "tournament" }
  | { type: "resetTournament" }
  | { type: "applySmallBetLevels"; levels: number[] };

export default function HorsePage() {
  const { t, language } = useLanguage();
  const theme = usePokerStore((state) => state.theme);
  const hasThemeHydrated = usePokerStore((state) => state._hasHydrated);

  const mode = useHorseStore((state) => state.mode);
  const config = useHorseStore((state) => state.config);
  const tournamentSessionId = useHorseStore(
    (state) => state.tournamentSessionId,
  );
  const setTournamentSessionId = useHorseStore(
    (state) => state.setTournamentSessionId,
  );
  const horseTournamentSession = useTournamentStore(
    (state) =>
      state.sessions.find(
        (session) =>
          session.id === tournamentSessionId && session.gameType === "horse",
      ) ?? null,
  );
  const currentDisciplineIndex = useHorseStore(
    (state) => state.currentDisciplineIndex,
  );
  const currentBlindLevelIndex = useHorseStore(
    (state) => state.currentBlindLevelIndex,
  );
  const completedCyclesAtBlindLevel = useHorseStore(
    (state) => state.completedCyclesAtBlindLevel,
  );
  const handsCompleted = useHorseStore((state) => state.handsCompleted);
  const handsTarget = useHorseStore((state) => state.handsTarget);
  const isStarted = useHorseStore((state) => state.isStarted);
  const isOnBreak = useHorseStore((state) => state.isOnBreak);
  const breakEndsAt = useHorseStore((state) => state.breakEndsAt);
  const isFinished = useHorseStore((state) => state.isFinished);
  const { isActive: isWakeLockActive } = useWakeLock(isStarted && !isFinished);
  const hasHorseHydrated = useHorseStore((state) => state._hasHydrated);
  const isAwaitingNextDiscipline = useHorseStore(
    (state) => state.isAwaitingNextDiscipline,
  );
  const disciplineStats = useHorseStore((state) => state.disciplineStats);
  const tournamentHistory = useHorseStore((state) => state.tournamentHistory);

  const setMode = useHorseStore((state) => state.setMode);
  const setCashSmallBet = useHorseStore((state) => state.setCashSmallBet);
  const setPlayersCount = useHorseStore((state) => state.setPlayersCount);
  const setBringInPercent = useHorseStore((state) => state.setBringInPercent);
  const setCyclesPerBlindLevel = useHorseStore(
    (state) => state.setCyclesPerBlindLevel,
  );
  const setBreakEveryLevels = useHorseStore(
    (state) => state.setBreakEveryLevels,
  );
  const setBreakDurationMinutes = useHorseStore(
    (state) => state.setBreakDurationMinutes,
  );
  const applySmallBetLevels = useHorseStore(
    (state) => state.applySmallBetLevels,
  );
  const startTournament = useHorseStore((state) => state.startTournament);
  const completeHand = useHorseStore((state) => state.completeHand);
  const advanceDiscipline = useHorseStore((state) => state.advanceDiscipline);
  const continueFromBreak = useHorseStore((state) => state.continueFromBreak);
  const resetTournament = useHorseStore((state) => state.resetTournament);

  const [pendingAction, setPendingAction] = useState<PendingHorseAction | null>(
    null,
  );
  const [isTvMode, setIsTvMode] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const tvModeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasHorseHydrated) {
      void useHorseStore.persist.rehydrate();
    }
  }, [hasHorseHydrated]);

  useEffect(() => {
    if (!isOnBreak || breakEndsAt === null) {
      setNow(null);
      return;
    }

    const updateTime = () => setNow(Date.now());
    updateTime();
    const intervalId = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(intervalId);
  }, [isOnBreak, breakEndsAt]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsTvMode(false);
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  if (!hasThemeHydrated || !hasHorseHydrated) return null;

  const breakSecondsLeft =
    isOnBreak && breakEndsAt !== null && now !== null
      ? Math.max(0, Math.ceil((breakEndsAt - now) / 1000))
      : null;
  const breakTimeLabel =
    breakSecondsLeft === null
      ? "--:--"
      : String(Math.floor(breakSecondsLeft / 60)).padStart(2, "0") +
        ":" +
        String(breakSecondsLeft % 60).padStart(2, "0");
  const currentDiscipline =
    HORSE_DISCIPLINES[currentDisciplineIndex] ?? HORSE_DISCIPLINES[0];
  const smallBet =
    mode === "cash"
      ? config.cashSmallBet
      : config.smallBetLevels[currentBlindLevelIndex];
  const nextSmallBet =
    mode === "cash"
      ? config.cashSmallBet
      : config.smallBetLevels[currentBlindLevelIndex + 1];
  const bigBet = smallBet === undefined ? null : smallBet * 2;
  const bringIn =
    smallBet !== undefined && isBringInDiscipline(currentDiscipline.id)
      ? calculateBringInAmount(smallBet, config.bringInPercent)
      : null;
  const progressPercent =
    handsTarget > 0 ? Math.min(100, (handsCompleted / handsTarget) * 100) : 0;
  const currentBlindLevelNumber = currentBlindLevelIndex + 1;
  const currentCycleNumber = Math.min(
    config.cyclesPerBlindLevel,
    completedCyclesAtBlindLevel + 1,
  );
  const isLastBlindLevel =
    mode === "tournament" &&
    currentBlindLevelIndex >= config.smallBetLevels.length - 1;
  const shouldBreakAfterCurrentLevel =
    mode === "tournament" &&
    !isLastBlindLevel &&
    config.breakEveryLevels > 0 &&
    currentBlindLevelNumber % config.breakEveryLevels === 0;
  const upcomingSmallBet = config.smallBetLevels[currentBlindLevelIndex + 1];
  const isFinalCycleAtLevel =
    completedCyclesAtBlindLevel + 1 >= config.cyclesPerBlindLevel;
  const willFinishAfterCurrentLevel =
    mode === "tournament" &&
    currentDisciplineIndex === HORSE_DISCIPLINES.length - 1 &&
    isFinalCycleAtLevel &&
    isLastBlindLevel;
  const willBreakAfterCurrentLevelNow =
    mode === "tournament" &&
    currentDisciplineIndex === HORSE_DISCIPLINES.length - 1 &&
    isFinalCycleAtLevel &&
    shouldBreakAfterCurrentLevel;
  const nextDisciplineForDisplay =
    HORSE_DISCIPLINES[(currentDisciplineIndex + 1) % HORSE_DISCIPLINES.length];
  const advanceButtonLabel =
    mode === "cash"
      ? t("Следующая дисциплина")
      : currentDisciplineIndex < HORSE_DISCIPLINES.length - 1 ||
          !isFinalCycleAtLevel
        ? t("Следующая дисциплина")
        : isLastBlindLevel
          ? t("Следующий круг на последнем уровне")
          : shouldBreakAfterCurrentLevel
            ? t("Начать перерыв")
            : t("Следующий уровень");

  const handleTvModeToggle = () => {
    setIsTvMode(true);

    const element = tvModeRef.current;
    if (element && document.fullscreenEnabled && !document.fullscreenElement) {
      // The TV layout remains usable when native fullscreen is unavailable.
      void element.requestFullscreen().catch(() => {});
    }
  };

  const handleTvModeExit = () => {
    setIsTvMode(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };
  const hasTournamentProgress =
    isStarted ||
    isOnBreak ||
    isFinished ||
    handsCompleted > 0 ||
    currentDisciplineIndex > 0 ||
    currentBlindLevelIndex > 0 ||
    completedCyclesAtBlindLevel > 0;
  const handleModeChange = (nextMode: "cash" | "tournament") => {
    if (nextMode === mode) return;
    if (mode === "tournament" && horseTournamentSession?.status === "running")
      return;
    if (hasTournamentProgress) {
      setPendingAction({ type: "switchMode", mode: nextMode });
      return;
    }
    setMode(nextMode);
  };

  const handleResetClick = () => {
    setPendingAction({ type: "resetTournament" });
  };

  const handleApplyStructure = (levels: number[]) => {
    if (hasTournamentProgress) {
      setPendingAction({
        type: "applySmallBetLevels",
        levels,
      });
      return;
    }

    applySmallBetLevels(levels);
  };

  const confirmPendingAction = () => {
    if (!pendingAction) return;

    switch (pendingAction.type) {
      case "switchMode":
        setMode(pendingAction.mode);
        break;
      case "resetTournament":
        resetTournament();
        break;
      case "applySmallBetLevels":
        applySmallBetLevels(pendingAction.levels);
        break;
    }

    setPendingAction(null);
  };

  const confirmationContent = (() => {
    if (!pendingAction) return null;

    switch (pendingAction.type) {
      case "switchMode":
        return {
          title: "Сменить режим H.O.R.S.E.?",
          description:
            "Текущий прогресс дисциплин будет сброшен. Настройки лимитов и турнирная структура сохранятся.",
          confirmLabel: "Сменить режим",
        };
      case "resetTournament":
        return {
          title: "Сбросить турнир?",
          description:
            "Текущий прогресс и позиция в структуре будут сброшены до первой раздачи. Настройки и структура Small Bet останутся без изменений.",
          confirmLabel: "Сбросить турнир",
        };
      case "applySmallBetLevels":
        return {
          title: "Применить новую структуру?",
          description:
            "Текущий прогресс будет сброшен, а структура Small Bet заменена новыми значениями. Продолжить?",
          confirmLabel: "Применить и сбросить",
        };
    }
  })();

  return (
    <div
      ref={tvModeRef}
      className={`horse-page ${theme === "navy" ? "navy" : "light"}${isTvMode ? " tv-mode" : ""}`}
    >
      <div className="horse-shell">
        <header className="horse-page-header flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="horse-wordmark">H.O.R.S.E.</h1>
            {isWakeLockActive && (
              <output
                aria-label={t("Блокировка засыпания экрана активна")}
                className="horse-live-status"
              >
                {t("Экран не засыпает")}
              </output>
            )}
            {!isTvMode && (
              <p className="horse-page-subtitle">
                {mode === "cash"
                  ? t("Кеш-игра · фиксированный лимит и смена дисциплин")
                  : t("Турнирный режим с уровнями лимитов и сменой дисциплин")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {isTvMode ? (
              <>
                <ThemeSelector />
                <button
                  type="button"
                  onClick={handleTvModeExit}
                  className="horse-button horse-button-secondary"
                >
                  {t("Выйти из ТВ-режима")}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleTvModeToggle}
                title={t("Открыть экран H.O.R.S.E. для телевизора")}
                className="horse-button horse-button-secondary"
              >
                {t("ТВ-режим")}
              </button>
            )}
          </div>
        </header>

        <main
          className={`horse-main space-y-6${isTvMode ? " horse-tv-main" : ""}`}
        >
          <section
            className={`horse-panel horse-current-panel${isTvMode ? " horse-tv-panel" : ""}`}
          >
            <div className="horse-panel-heading horse-current-heading">
              <div>
                <p className="horse-overline">
                  {isFinished
                    ? t("Турнир завершён")
                    : isOnBreak
                      ? t("Перерыв")
                      : t("Текущая дисциплина")}
                </p>
                <h2 className="horse-current-title">
                  {isOnBreak
                    ? t(`Перерыв после уровня ${currentBlindLevelNumber}`)
                    : currentDiscipline.name}
                </h2>
              </div>
              <div className="horse-level-card">
                <div className="horse-level-label">
                  {mode === "cash"
                    ? t("Фиксированный лимит")
                    : isOnBreak
                      ? t("Следующий уровень")
                      : t("Уровень ставок")}
                </div>
                <div className="horse-level-value">
                  {mode === "cash"
                    ? "CASH"
                    : isOnBreak
                      ? currentBlindLevelNumber + 1
                      : currentBlindLevelNumber}
                </div>
              </div>
            </div>

            {isOnBreak ? (
              <div className="horse-break-panel">
                <p className="text-sm text-gray-600 navy:text-slate-300">
                  {t("Все дисциплины текущего уровня завершены.")}
                </p>
                <p className="mt-2 text-lg font-bold text-gray-900 navy:text-slate-100">
                  {nextSmallBet === undefined
                    ? t("Структура завершена")
                    : t(
                        `Следующий уровень ${currentBlindLevelNumber + 1}: ${formatNumber(nextSmallBet, language)} / ${formatNumber(nextSmallBet * 2, language)}`,
                      )}
                </p>
                <div className="horse-break-clock">
                  <p className="horse-overline">{t("До конца перерыва")}</p>
                  <p
                    role="timer"
                    aria-label={
                      breakSecondsLeft === 0
                        ? t("Перерыв завершён")
                        : t("Обратный отсчёт перерыва")
                    }
                    className="horse-clock-value"
                  >
                    {breakTimeLabel}
                  </p>
                  <p className="text-xs font-semibold text-gray-500 navy:text-slate-400">
                    {breakSecondsLeft === 0
                      ? t("Перерыв завершён")
                      : t("Таймер запущен автоматически")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={continueFromBreak}
                  className="horse-button horse-button-primary mt-5"
                >
                  {t("Продолжить турнир")}
                </button>
                <p className="mt-2 text-xs text-gray-400 navy:text-slate-500">
                  {t("Можно продолжить турнир раньше окончания перерыва.")}
                </p>
              </div>
            ) : (
              <>
                <ol
                  className="horse-discipline-track"
                  aria-label={t("Последовательность дисциплин H.O.R.S.E.")}
                >
                  {HORSE_DISCIPLINES.map((discipline, index) => {
                    const isCurrent = index === currentDisciplineIndex;
                    const isComplete = index < currentDisciplineIndex;
                    return (
                      <li
                        key={discipline.id}
                        data-state={
                          isCurrent
                            ? "current"
                            : isComplete
                              ? "complete"
                              : "upcoming"
                        }
                        className={`horse-discipline-step rounded-xl border px-1 py-3 transition-colors ${
                          isCurrent
                            ? "border-violet-500 bg-violet-500 text-white shadow-sm"
                            : isComplete
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 navy:text-emerald-300"
                              : "border-gray-200 bg-gray-50 text-gray-400 navy:border-slate-800 navy:bg-slate-900 navy:text-slate-500"
                        }`}
                      >
                        <div className="horse-discipline-letter">
                          {discipline.letter}
                        </div>
                        <div className="horse-discipline-name">
                          {discipline.id === "omahaHiLo"
                            ? "Omaha"
                            : discipline.id === "studHiLo"
                              ? "Stud Hi-Lo"
                              : discipline.id === "holdem"
                                ? "Hold’em"
                                : discipline.name}
                        </div>
                      </li>
                    );
                  })}
                </ol>

                <div className="horse-stakes-panel">
                  <div className="horse-stakes-caption">
                    Small Bet / Big Bet
                  </div>
                  <div className="horse-stakes-value">
                    {smallBet === undefined || bigBet === null
                      ? "—"
                      : `${formatNumber(smallBet, language)} / ${formatNumber(bigBet, language)}`}
                  </div>
                  <div className="horse-facts-row">
                    {mode === "tournament" && (
                      <span>
                        {t("Круг")} {currentCycleNumber} {t("из")}{" "}
                        {config.cyclesPerBlindLevel}
                      </span>
                    )}
                    {bringIn !== null && (
                      <span>Bring-in: {formatNumber(bringIn, language)}</span>
                    )}
                    {mode === "cash" && <span>{t("Лимит не меняется")}</span>}
                  </div>
                </div>

                <div className="horse-next-grid">
                  <div className="horse-detail-card">
                    <p className="horse-overline">
                      {isFinished
                        ? t("Статус турнира")
                        : willFinishAfterCurrentLevel
                          ? t("Последний уровень")
                          : willBreakAfterCurrentLevelNow
                            ? t("Дисциплина после перерыва")
                            : t("Следующая дисциплина")}
                    </p>
                    <p className="horse-detail-title">
                      {isFinished
                        ? t("Турнир завершён")
                        : willFinishAfterCurrentLevel
                          ? t("Игра продолжится на последнем лимите")
                          : nextDisciplineForDisplay.name}
                    </p>
                  </div>
                  {mode === "cash" ? (
                    <div className="horse-detail-card">
                      <p className="horse-overline">{t("Условия кеш-игры")}</p>
                      <p className="horse-detail-title">
                        {t("Лимит остаётся прежним")}
                      </p>
                      <p className="horse-muted mt-1 text-xs">
                        {t("Меняется только дисциплина H → O → R → S → E.")}
                      </p>
                    </div>
                  ) : (
                    <div
                      className={`horse-detail-card ${shouldBreakAfterCurrentLevel ? "horse-detail-warning" : ""}`}
                    >
                      <p className="horse-overline">
                        {isLastBlindLevel
                          ? t("После текущего уровня")
                          : shouldBreakAfterCurrentLevel
                            ? t("Следующий этап")
                            : t("Следующий уровень ставок")}
                      </p>
                      <p className="horse-muted horse-detail-caption">
                        {t("После завершения всех дисциплин и кругов")}
                      </p>
                      <p className="horse-detail-title">
                        {isLastBlindLevel
                          ? t("Остаёмся на последнем лимите")
                          : shouldBreakAfterCurrentLevel
                            ? t(
                                `Перерыв после уровня ${currentBlindLevelNumber}`,
                              )
                            : upcomingSmallBet === undefined
                              ? t("Структура завершена")
                              : `${formatNumber(upcomingSmallBet, language)} / ${formatNumber(upcomingSmallBet * 2, language)}`}
                      </p>
                      {shouldBreakAfterCurrentLevel &&
                        upcomingSmallBet !== undefined && (
                          <p className="horse-detail-note">
                            {t("После перерыва:")}{" "}
                            {formatNumber(upcomingSmallBet, language)} /{" "}
                            {formatNumber(upcomingSmallBet * 2, language)}
                          </p>
                        )}
                    </div>
                  )}
                </div>

                <div className="horse-progress-wrapper mt-5">
                  <div className="horse-progress-heading mb-2 flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-gray-600 navy:text-slate-300">
                      {t("Завершено раздач")}
                    </span>
                    <span className="horse-progress-count">
                      {handsCompleted} / {handsTarget}
                    </span>
                  </div>
                  <div
                    className="horse-progress-track"
                    role="progressbar"
                    aria-label={t("Прогресс раздач текущей дисциплины")}
                    aria-valuemin={0}
                    aria-valuemax={handsTarget}
                    aria-valuenow={handsCompleted}
                  >
                    <div
                      className="horse-progress-value"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="horse-action-row mt-5 flex flex-col gap-3 sm:flex-row">
                  {isAwaitingNextDiscipline ? (
                    <button
                      type="button"
                      onClick={advanceDiscipline}
                      className="horse-button horse-button-primary horse-primary-action"
                    >
                      {advanceButtonLabel}
                    </button>
                  ) : mode === "tournament" && !isStarted ? (
                    <p className="horse-footnote self-center">
                      {isFinished
                        ? t(
                            "Турнир завершён. Создайте новый турнир в панели участников.",
                          )
                        : t(
                            "Добавьте игроков и запустите турнир в панели участников ниже.",
                          )}
                    </p>
                  ) : !isStarted ? (
                    <button
                      type="button"
                      onClick={startTournament}
                      className="horse-button horse-button-primary horse-primary-action"
                    >
                      {isFinished ? t("Начать заново") : t("Начать кеш-игру")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={completeHand}
                      className="horse-button horse-button-primary horse-primary-action"
                    >
                      {t("Раздача завершена")}
                    </button>
                  )}
                  {!isTvMode && mode === "cash" && (
                    <button
                      type="button"
                      onClick={handleResetClick}
                      className="horse-button horse-button-secondary"
                    >
                      {t("Сбросить")}
                    </button>
                  )}
                </div>
                <p className="horse-footnote mt-3 text-center">
                  {t(
                    "Раздачу отмечает дилер или организатор после её завершения.",
                  )}
                </p>
              </>
            )}
          </section>

          {!isTvMode && (
            <section className="horse-panel horse-settings-panel">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="horse-section-title">
                  {t("Настройки H.O.R.S.E.")}
                </h2>
                <fieldset className="grid min-w-0 grid-cols-2 gap-1 rounded-xl border border-[var(--horse-border)] bg-[var(--horse-raised)] p-1">
                  <legend className="sr-only">{t("Режим H.O.R.S.E.")}</legend>
                  <button
                    type="button"
                    disabled={
                      mode === "tournament" &&
                      horseTournamentSession?.status === "running"
                    }
                    onClick={() => handleModeChange("cash")}
                    aria-pressed={mode === "cash"}
                    className="horse-segmented-option rounded-lg border px-4 py-2.5 text-xs font-bold transition-colors"
                  >
                    {t("Кеш-игра")}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange("tournament")}
                    aria-pressed={mode === "tournament"}
                    className="horse-segmented-option rounded-lg border px-4 py-2.5 text-xs font-bold transition-colors"
                  >
                    {t("Турнир")}
                  </button>
                </fieldset>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {mode === "cash" && (
                  <div className="block">
                    <span className="horse-field-label">
                      {t("Игроков за столом")}
                    </span>
                    <HorseNumberInput
                      label={t("Игроков за столом")}
                      value={config.playersCount}
                      min={2}
                      max={10}
                      onChange={(value) => setPlayersCount(Number(value))}
                    />
                  </div>
                )}
                <div className="block">
                  <span className="mb-2 block text-xs font-bold text-gray-500 navy:text-slate-400">
                    Bring-in (% Small Bet)
                  </span>
                  <HorseNumberInput
                    label="Bring-in (% Small Bet)"
                    value={config.bringInPercent}
                    min={1}
                    max={99}
                    onChange={(value) => setBringInPercent(Number(value))}
                  />
                  <span className="horse-field-help">
                    {t("Для Razz, Stud и Stud Hi-Lo; по умолчанию 50%.")}
                  </span>
                </div>
                {mode === "cash" ? (
                  <div className="block">
                    <span className="mb-2 block text-xs font-bold text-gray-500 navy:text-slate-400">
                      {t("Small Bet кеш-игры")}
                    </span>
                    <HorseNumberInput
                      label={t("Small Bet кеш-игры")}
                      value={config.cashSmallBet}
                      min={1}
                      max={1_000_000_000}
                      onChange={(value) => setCashSmallBet(Number(value))}
                    />
                    <span className="horse-field-help">
                      {t("Big Bet автоматически равен")}{" "}
                      {formatNumber(config.cashSmallBet * 2, language)}.{" "}
                      {t("Лимит не меняется при переходе между дисциплинами.")}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="block">
                      <span className="mb-2 block text-xs font-bold text-gray-500 navy:text-slate-400">
                        {t("Кругов на уровень")}
                      </span>
                      <HorseNumberInput
                        label={t("Кругов на уровень")}
                        value={config.cyclesPerBlindLevel}
                        min={1}
                        max={10}
                        onChange={(value) =>
                          setCyclesPerBlindLevel(Number(value))
                        }
                      />
                    </div>
                    <div className="block">
                      <span className="mb-2 block text-xs font-bold text-gray-500 navy:text-slate-400">
                        {t("Перерыв каждые N уровней")}
                      </span>
                      <HorseNumberInput
                        label={t("Перерыв каждые N уровней")}
                        value={config.breakEveryLevels}
                        min={0}
                        max={50}
                        onChange={(value) => setBreakEveryLevels(Number(value))}
                      />
                      <span className="mt-1 block text-[10px] text-gray-400">
                        {t("0 — без автоматических перерывов")}
                      </span>
                    </div>
                    <div className="block">
                      <span className="mb-2 block text-xs font-bold text-gray-500 navy:text-slate-400">
                        {t("Длительность перерыва (мин)")}
                      </span>
                      <HorseNumberInput
                        label={t("Длительность перерыва (мин)")}
                        value={config.breakDurationMinutes}
                        min={1}
                        max={60}
                        onChange={(value) =>
                          setBreakDurationMinutes(Number(value))
                        }
                      />
                      <span className="mt-1 block text-[10px] text-gray-400">
                        {t("Таймер запускается при начале перерыва")}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {mode === "tournament" && !isStarted ? (
                <HorseStructureEditor
                  levels={config.smallBetLevels}
                  onApply={handleApplyStructure}
                />
              ) : null}

              <p className="horse-settings-note mt-5">
                {mode === "cash"
                  ? t(
                      "В кеш-игре сохраняется один Small Bet / Big Bet лимит. По завершении круга H.O.R.S.E. начинается новая дисциплина Hold’em с тем же лимитом.",
                    )
                  : t(
                      "Количество раздач в текущей дисциплине фиксируется при её начале. Изменение числа игроков применяется со следующей дисциплиной.",
                    )}
              </p>
            </section>
          )}

          {!isTvMode && mode === "tournament" && (
            <HorseTournamentPanel
              sessionId={tournamentSessionId}
              config={config}
              currentBlindLevelIndex={currentBlindLevelIndex}
              isOnBreak={isOnBreak}
              onSessionIdChange={setTournamentSessionId}
              onActivePlayersChange={setPlayersCount}
            />
          )}

          {!isTvMode && (
            <HorseHistoryPanel
              history={tournamentHistory}
              currentStats={disciplineStats}
              isTournamentFinished={isFinished}
            />
          )}
        </main>

        {pendingAction && confirmationContent && (
          <AppDialog
            dialogRole="alertdialog"
            closeOnBackdrop
            title={confirmationContent.title}
            description={confirmationContent.description}
            confirmLabel={confirmationContent.confirmLabel}
            cancelLabel={undefined}
            onCancel={() => setPendingAction(null)}
            onConfirm={confirmPendingAction}
            actions={[
              {
                label: "Отмена",
                variant: "secondary",
                onClick: () => setPendingAction(null),
              },
              {
                label: confirmationContent.confirmLabel,
                variant: "primary",
                onClick: confirmPendingAction,
              },
            ]}
          />
        )}

        {!isTvMode && <Footer />}
      </div>
    </div>
  );
}
