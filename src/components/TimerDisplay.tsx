"use client";

import { useCallback, useEffect, useRef } from "react";
import { ThemeSelector } from "@/components/ThemeSelector";
import { useTimer } from "@/hooks/useTimer";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useLanguage } from "@/i18n/LanguageProvider";
import { usePokerStore } from "@/store/usePokerStore";

interface TimerDisplayProps {
  isTheaterMode: boolean;
  onToggleTheater: () => void;
  isTvMode: boolean;
  onToggleTv: () => void;
  onExitTvMode: () => void;
}

export function TimerDisplay({
  isTheaterMode,
  onToggleTheater,
  isTvMode,
  onToggleTv,
  onExitTvMode,
}: TimerDisplayProps) {
  const { t } = useLanguage();
  // Единый AudioContext на компонент — браузеры лимитируют количество
  // контекстов, а создание нового на каждый сигнал ненадёжно и течёт.
  const audioCtxRef = useRef<AudioContext | null>(null);

  const getAudioCtx = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new Ctor();
      }
      // Если контекст «спит» (создан без жеста пользователя или после
      // перехода вкладки в фон) — пытаемся разбудить.
      if (audioCtxRef.current.state === "suspended") {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch (e) {
      console.error(e);
      return null;
    }
  }, []);

  // Навигация по страницам внутри приложения тоже считается жестом —
  // подписываемся один раз и снимаем блокировку autoplay.
  useEffect(() => {
    const unlock = () => {
      getAudioCtx();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [getAudioCtx]);

  useEffect(() => {
    return () => {
      void audioCtxRef.current?.close();
      audioCtxRef.current = null;
    };
  }, []);

  const playTone = useCallback(
    (
      frequency: number,
      startDelay: number,
      duration: number,
      volume: number,
    ) => {
      const audioCtx = getAudioCtx();
      if (!audioCtx) return;
      try {
        const t0 = audioCtx.currentTime + startDelay;
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, t0);
        gainNode.gain.setValueAtTime(volume, t0);
        // Короткий фейд в конце, чтобы не было щелчка
        gainNode.gain.setValueAtTime(volume, t0 + duration - 0.02);
        gainNode.gain.linearRampToValueAtTime(0.0001, t0 + duration);

        oscillator.start(t0);
        oscillator.stop(t0 + duration);
      } catch (e) {
        console.error(e);
      }
    },
    [getAudioCtx],
  );

  const playFinalBeep = useCallback(
    () => playTone(580, 0, 0.8, 0.6),
    [playTone],
  );

  const playWarningBeep = useCallback(() => {
    playTone(980, 0, 0.15, 0.4);
    playTone(980, 0.25, 0.15, 0.4);
  }, [playTone]);

  const {
    grid,
    currentIndex,
    secondsLeft,
    isPaused,
    timerUpdatedAt,
    setIsPaused,
    setSecondsLeft,
    nextLevel,
    previousLevel,
    config,
    activePresetId,
    presets,
    customPresets,
  } = usePokerStore();

  const { isActive: isWakeLockActive } = useWakeLock(
    !isPaused && secondsLeft > 0,
  );

  const onTickRef = useRef(setSecondsLeft);

  const onCompleteRef = useRef(() => {
    playFinalBeep();
    nextLevel(true);
  });

  // Сколько секунд осталось на ТЕКУЩЕМ уровне при последнем рендере —
  // нужно, чтобы понять, был ли пороги предупреждения пройден «снизу вверх»
  // (т.е. реально досчитан), а не задан извне.
  const prevSecondsRef = useRef<number>(secondsLeft);
  const prevTimerKeyRef = useRef<number>(currentIndex);
  // Предупреждение играет один раз за уровень.
  const warningPlayedRef = useRef<boolean>(false);

  useEffect(() => {
    onTickRef.current = setSecondsLeft;
  }, [setSecondsLeft]);

  useEffect(() => {
    onCompleteRef.current = () => {
      playFinalBeep();
      nextLevel(true);
    };
  }, [nextLevel, playFinalBeep]);

  useEffect(() => {
    const prev = prevSecondsRef.current;
    const levelChanged = prevTimerKeyRef.current !== currentIndex;

    prevSecondsRef.current = secondsLeft;
    prevTimerKeyRef.current = currentIndex;

    // Новый уровень / перерыв — разрешаем предупреждение заново,
    // даже если его длительность меньше предыдущей.
    if (levelChanged || secondsLeft > prev) {
      warningPlayedRef.current = false;
    }

    if (isPaused) return;

    const warningTime = config?.warningTime ?? 0;
    if (warningTime <= 0) return;

    // Играем, если порог был ПЕРЕСЕЧЕН на этом тике:
    // раньше было строго больше warningTime, стало <= warningTime.
    // Это защищает и от ложного срабатывания на старте уровня
    // (когда secondsLeft сразу равен warningTime из конфига),
    // и от молчания, когда шаг тика «перепрыгнул» точное значение.
    if (
      !warningPlayedRef.current &&
      prev > warningTime &&
      secondsLeft <= warningTime
    ) {
      warningPlayedRef.current = true;
      playWarningBeep();
    }
  }, [
    secondsLeft,
    isPaused,
    config?.warningTime,
    currentIndex,
    playWarningBeep,
  ]);

  useTimer({
    secondsLeft,
    isPaused,
    timerKey: currentIndex,
    timerUpdatedAt,
    onTick: (s) => {
      if (s > 0) onTickRef.current(s);
    },
    onComplete: () => onCompleteRef.current(),
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;

      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            "button, a[href], input, select, textarea, [role='button'], [role='link']",
          ))
      ) {
        return;
      }

      e.preventDefault();
      setIsPaused(!isPaused);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPaused, setIsPaused]);

  const formatTime = (totalSeconds: number): string => {
    const m = Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, "0");
    const s = (totalSeconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const currentData = grid[currentIndex] ?? null;
  const structureName = activePresetId.startsWith("user:")
    ? (customPresets.find((preset) => preset.id === activePresetId.slice(5))
        ?.name ?? t("Пользовательская структура"))
    : (presets.find((preset) => preset.id === activePresetId)?.name.trim() ??
      t("Пользовательская структура"));

  if (!currentData) {
    return (
      <div
        className="
        w-full p-6 text-center text-[var(--ru-color-text-subtle)]
        bg-[var(--ru-color-surface)] 
        rounded-xl border border-[var(--ru-color-border)]"
      >
        {t("Генерация сетки...")}
      </div>
    );
  }

  // Для нижней строки важно ближайшее событие, включая перерыв.
  const immediateNextData = grid[currentIndex + 1] ?? null;
  const theater = isTheaterMode;

  if (isTvMode) {
    return (
      <section
        data-testid="timer-tv-card"
        className="flex h-full min-h-0 w-full flex-col justify-between gap-4 overflow-hidden rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:gap-5 sm:p-6 lg:p-8"
      >
        <header className="flex shrink-0 items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]  sm:text-sm lg:text-base">
              {t(structureName)}
            </div>
            <div
              data-testid="timer-level"
              className="mt-1 text-sm font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-muted)]  sm:text-lg lg:text-xl"
            >
              {currentData.isBreak
                ? t("СЕЙЧАС ПЕРЕРЫВ")
                : t(`Уровень ${currentData.levelNum}`)}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ThemeSelector />
            <output
              data-testid="timer-tv-wake-lock-indicator"
              aria-label={t("Блокировка засыпания экрана активна")}
              aria-hidden={!isWakeLockActive}
              className={`hidden min-w-[156px] items-center justify-end gap-1 text-xs font-semibold text-[var(--ru-color-success)]  lg:text-sm sm:inline-flex ${
                isWakeLockActive ? "visible" : "invisible"
              }`}
            >
              {t("Экран не засыпает")}
            </output>
            <button
              type="button"
              onClick={onExitTvMode}
              className="rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:px-4 sm:text-sm"
            >
              {t("Выйти из ТВ-режима")}
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 items-center gap-3 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)] sm:gap-5 lg:gap-8">
          <div className="flex min-w-0 flex-col items-center justify-center">
            <span className="text-[clamp(0.75rem,min(1.4vw,2.1vh),1.75rem)] font-bold tracking-[0.16em] text-[var(--ru-color-text-muted)] ">
              {t("МАЛЫЙ БЛАЙНД")}
            </span>
            <span
              data-testid="timer-tv-small-blind"
              className="mt-1 text-[clamp(3rem,min(7.5vw,18vh),18rem)] font-black leading-none tracking-tight text-[var(--ru-color-text)] "
            >
              {currentData.isBreak ? "—" : currentData.sb}
            </span>
          </div>

          <div className="flex min-w-0 flex-col items-center justify-center text-center">
            <div
              data-testid="timer-tv-clock"
              className="select-none whitespace-nowrap font-mono text-[clamp(5rem,min(13.1vw,24vh),36rem)] font-black leading-none tracking-[-0.06em] text-[var(--ru-color-accent)]"
            >
              {formatTime(secondsLeft)}
            </div>
            <div className="mt-3 text-xs font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-muted)]  sm:text-sm lg:text-base">
              {currentData.isBreak
                ? `${t("Перерыв")} · ${currentData.duration} ${t("мин")}`
                : typeof currentData.ante === "number" && currentData.ante > 0
                  ? config.anteMode === "bb"
                    ? `BB ANTE: ${currentData.ante}`
                    : t(`АНТЕ: ${currentData.ante}`)
                  : t("Без анте")}
            </div>
          </div>

          <div className="flex min-w-0 flex-col items-center justify-center">
            <span className="text-[clamp(0.75rem,min(1.4vw,2.1vh),1.75rem)] font-bold tracking-[0.16em] text-[var(--ru-color-text-muted)] ">
              {t("БОЛЬШОЙ БЛАЙНД")}
            </span>
            <span
              data-testid="timer-tv-big-blind"
              className="mt-1 text-[clamp(3rem,min(7.5vw,18vh),18rem)] font-black leading-none tracking-tight text-[var(--ru-color-text)] "
            >
              {currentData.isBreak ? "—" : currentData.bb}
            </span>
          </div>
        </div>

        <footer className="flex shrink-0 flex-col items-center gap-4 sm:gap-5">
          <div
            data-testid="timer-tv-next"
            className="flex w-full max-w-5xl flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[var(--ru-color-border)] pt-3 text-center  sm:pt-4"
          >
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ru-color-text-muted)]  sm:text-sm lg:text-base">
              {t("Следующий уровень")}
            </span>
            <span className="text-xl font-extrabold text-[var(--ru-color-text)]  sm:text-2xl lg:text-4xl">
              {immediateNextData?.isBreak
                ? t("Перерыв")
                : immediateNextData
                  ? `${immediateNextData.sb} / ${immediateNextData.bb}`
                  : t("Финальный раунд")}
            </span>
          </div>

          <div
            data-testid="timer-tv-controls"
            className="grid w-full max-w-3xl grid-cols-3 gap-2 sm:gap-4"
          >
            <button
              type="button"
              aria-label={t("Предыдущий уровень")}
              disabled={currentIndex === 0}
              onClick={previousLevel}
              className="min-w-0 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-3 text-sm font-bold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] disabled:cursor-not-allowed disabled:opacity-40 sm:py-4 sm:text-base lg:text-lg"
            >
              {t("Пред. уровень")}
            </button>
            <button
              type="button"
              onClick={() => setIsPaused(!isPaused)}
              className={`min-w-0 rounded-lg border px-2 py-3 text-base font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:py-4 sm:text-lg lg:text-xl ${
                isPaused
                  ? "border-[var(--ru-color-accent)] bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)] hover:bg-[var(--ru-color-accent-hover)]"
                  : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)]"
              }`}
            >
              {isPaused ? t("Старт") : t("Пауза")}
            </button>
            <button
              type="button"
              aria-label={t("Следующий уровень")}
              onClick={() => nextLevel(false)}
              className="min-w-0 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-3 text-sm font-bold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:py-4 sm:text-base lg:text-lg"
            >
              {t("След. уровень")}
            </button>
          </div>
        </footer>
      </section>
    );
  }

  return (
    <div
      data-testid="timer-card"
      className={`
      w-full min-w-0 rounded-xl flex flex-col items-center gap-1 border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 shadow-sm transition-colors sm:p-6
      ${theater ? "min-h-0 flex-1 justify-between py-4 px-4 sm:px-6" : "py-6"}`}
    >
      <div className="mb-3 flex flex-col items-center gap-1">
        <div className="text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)] ">
          {t(structureName)}
        </div>
        {!theater && (
          <div
            data-testid="timer-display-actions"
            className="flex items-center justify-center gap-2 pt-1"
          >
            <button
              type="button"
              aria-label={t("Режим для телевизора")}
              title={t("Открыть отдельный режим для телевизора")}
              className="inline-flex items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
              onClick={onToggleTv}
            >
              {t("ТВ-режим")}
            </button>
            <button
              type="button"
              aria-label={t("Перейти в полноэкранный режим")}
              title={t("Открыть обычный полноэкранный режим")}
              className="inline-flex items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-1.5 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
              onClick={onToggleTheater}
            >
              {t("⛶ Полный экран")}
            </button>
          </div>
        )}
        <output
          data-testid="timer-wake-lock-indicator"
          aria-label={t("Блокировка засыпания экрана активна")}
          aria-hidden={!isWakeLockActive}
          className={`inline-flex min-h-[18px] items-center gap-1 text-[11px] font-semibold text-[var(--ru-color-success)]  ${
            isWakeLockActive ? "visible" : "invisible"
          }`}
        >
          {t("Экран не засыпает")}
        </output>
      </div>

      <div
        data-testid="timer-level"
        className={`
        font-bold tracking-widest uppercase
        text-[var(--ru-color-text-subtle)] 
        ${theater ? "text-lg tracking-[0.2em]" : "text-sm"}`}
      >
        {currentData.isBreak
          ? t("СЕЙЧАС ПЕРЕРЫВ")
          : t(`Уровень ${currentData.levelNum}`)}
      </div>

      <div
        className={`
        font-extrabold my-4 tracking-tight leading-none text-center
        text-[var(--ru-color-text)] 
        ${theater ? "text-5xl sm:text-6xl lg:text-7xl my-3" : "text-4xl md:text-5xl"}`}
      >
        {currentData.isBreak
          ? t("ОТДЫХ")
          : `${currentData.sb} / ${currentData.bb}`}
      </div>

      {/* Анте / длительность перерыва */}
      <div
        className={`
        flex min-h-[24px] flex-wrap items-center justify-center gap-x-4 gap-y-1
        font-semibold
        ${theater ? "text-lg sm:text-xl mb-3" : "text-base mb-6"}
        `}
      >
        <span className="text-[var(--ru-color-warning)] ">
          {currentData.isBreak
            ? t(`Длительность: ${currentData.duration} мин`)
            : typeof currentData.ante === "number" && currentData.ante > 0
              ? config.anteMode === "bb"
                ? `BB Ante: ${currentData.ante}`
                : t(`Анте: ${currentData.ante}`)
              : t("Без анте")}
        </span>
      </div>

      {/* Таймер */}
      <div
        data-testid="timer-clock"
        className={`
        font-mono text-[var(--ru-color-accent)] font-black select-none leading-none
        transition-all
        ${theater ? "text-7xl sm:text-8xl lg:text-[10rem] mb-5" : "text-7xl md:text-8xl mb-6"}`}
      >
        {formatTime(secondsLeft)}
      </div>

      {/* Кнопки управления */}
      <div
        data-testid="timer-control-buttons"
        className={`flex gap-2 sm:gap-4 w-full ${theater ? "max-w-2xl" : "max-w-xl"}`}
      >
        <button
          type="button"
          aria-label={t("Предыдущий уровень")}
          aria-description={t(
            "Возвращает к предыдущей строке структуры, включая перерыв",
          )}
          disabled={currentIndex === 0}
          className={`
            min-w-0 flex-1 whitespace-nowrap rounded-lg border px-2 ${theater ? "py-3" : "py-4"} font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]
            text-xs md:text-sm disabled:cursor-not-allowed disabled:opacity-40
            ${
              currentIndex === 0
                ? "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-subtle)]"
                : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)]"
            }`}
          onClick={previousLevel}
        >
          {t("Пред. Ур.")}
        </button>

        <button
          type="button"
          className={`
            min-w-0 flex-1 rounded-lg border px-3 ${theater ? "py-3" : "py-4"} font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]
            text-sm md:text-base
            ${
              isPaused
                ? "border-[var(--ru-color-accent)] bg-[var(--ru-color-accent)] text-[var(--ru-color-on-accent)] hover:bg-[var(--ru-color-accent-hover)]"
                : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:bg-[var(--ru-color-surface-muted)]"
            }`}
          onClick={() => setIsPaused(!isPaused)}
        >
          {isPaused ? t("Старт") : t("Пауза")}
        </button>

        <button
          type="button"
          aria-description={t("Переходит к следующему уровню ставок")}
          className={`
            min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 ${theater ? "py-3" : "py-4"} font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]
            text-xs md:text-sm text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)]`}
          onClick={() => nextLevel(false)}
        >
          {t("След. Ур.")}
        </button>
      </div>

      {/* Следующий уровень */}
      <div
        className={`
        w-full border-t pt-5 space-y-3 transition-all max-w-xl
        border-[var(--ru-color-border)] 
        text-[var(--ru-color-text-muted)] 
        ${theater ? "mt-4 text-base" : "mt-8 text-sm"}`}
      >
        <div
          className={`
          flex justify-between items-center rounded-xl border
          ${theater ? "p-2" : "p-3"}
          bg-[var(--ru-color-surface-muted)] 
          border-[var(--ru-color-border)] `}
        >
          <span className="font-medium tracking-wide">
            {t("Следующий уровень:")}
          </span>
          <span
            className={`
            font-extrabold transition-all
            text-[var(--ru-color-text)] 
            ${theater ? "text-2xl sm:text-3xl tracking-tight text-[var(--ru-color-accent)]" : "text-xl"}`}
          >
            {immediateNextData?.isBreak
              ? t("ПЕРЕРЫВ")
              : immediateNextData
                ? `${immediateNextData.sb} / ${immediateNextData.bb}`
                : t("Финальный раунд")}
          </span>
        </div>
      </div>
    </div>
  );
}
