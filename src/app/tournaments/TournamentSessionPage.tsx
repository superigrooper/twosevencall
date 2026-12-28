"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import AppDialog from "@/components/AppDialog";
import BackToListLink from "@/components/BackToListLink";
import Footer from "@/components/Footer";
import NumberStepper from "@/components/NumberStepper";
import TournamentHistoryPanel from "@/components/TournamentHistoryPanel";
import TournamentOperatorIdentityField from "@/components/TournamentOperatorIdentityField";
import TournamentTvPublisher from "@/components/TournamentTvPublisher";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import type { TournamentMZone } from "@/lib/tournamentModel";
import {
  calculateEffectiveTournamentMRatio,
  calculateTournamentAverageMRatio,
  calculateTournamentAverageStack,
  calculateTournamentAverageStackInBigBlinds,
  calculateTournamentChipTotal,
  calculateTournamentMRatio,
  calculateTournamentPrizePool,
  canParticipantPurchaseAddon,
  canParticipantRebuy,
  getParticipantRebuyCount,
  getTournamentActionAvailability,
  getTournamentMZone,
  getTournamentStatsBlindRow,
  participantHasAddon,
} from "@/lib/tournamentModel";
import { calculatePayoutAmounts } from "@/lib/tournamentPayouts";
import {
  buildTournamentResultsCsv,
  getTournamentResultsFilename,
} from "@/lib/tournamentResults";
import { getTournamentRemainingSeconds } from "@/lib/tournamentTimer";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { TournamentEvent } from "@/types/tournament";
import downloadBlob from "@/utils/downloadBlob";
import getThemeClass from "@/utils/getThemeClass";

function formatNumberWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatRatioWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

type UndoableTournamentEvent = Extract<
  TournamentEvent,
  {
    type:
      | "participant-registered"
      | "rebuy-purchased"
      | "addon-purchased"
      | "tournament-started"
      | "tournament-completed"
      | "tournament-renamed"
      | "participant-renamed"
      | "participant-stack-updated"
      | "participant-reinstated"
      | "participant-eliminated"
      | "timer-paused"
      | "timer-resumed"
      | "timer-level-changed"
      | "timer-adjusted";
  }
>;

function getUndoConfirmationTitle(event: UndoableTournamentEvent): string {
  switch (event.type) {
    case "participant-registered":
      return "Отменить позднюю регистрацию?";
    case "rebuy-purchased":
      return "Отменить покупку ребая?";
    case "addon-purchased":
      return "Отменить покупку аддона?";
    case "tournament-started":
      return "Отменить запуск турнира?";
    case "tournament-completed":
      return event.method === "last-player"
        ? "Отменить автоматическое завершение турнира?"
        : "Отменить завершение турнира?";
    case "tournament-renamed":
      return "Отменить переименование турнира?";
    case "participant-renamed":
      return "Отменить переименование игрока?";
    case "participant-stack-updated":
      return "Отменить изменение стека?";
    case "participant-reinstated":
      return "Отменить возвращение игрока?";
    case "participant-eliminated":
      return "Отменить выбытие игрока?";
    case "timer-paused":
      return "Отменить паузу таймера?";
    case "timer-resumed":
      return "Отменить возобновление таймера?";
    case "timer-level-changed":
      return "Отменить переход уровня?";
    case "timer-adjusted":
      return "Отменить корректировку времени?";
  }
}

function getUndoConfirmationDescription(
  event: UndoableTournamentEvent,
  tournamentName: string,
): string {
  switch (event.type) {
    case "participant-registered":
      return `Удалить позднюю регистрацию игрока «${event.participantName ?? "Игрок"}» и вернуть её взнос из призового фонда? В истории появится компенсирующая запись, а исходная регистрация останется без изменений.`;
    case "rebuy-purchased":
      return `Удалить покупку ребая игрока «${event.participantName ?? "Игрок"}»? Взнос будет вычтен из призового фонда, а выданные фишки — из текущего стека. В истории появится компенсирующая запись.`;
    case "addon-purchased":
      return `Удалить покупку аддона игрока «${event.participantName ?? "Игрок"}»? Взнос будет вычтен из призового фонда, а выданные фишки — из текущего стека. В истории появится компенсирующая запись.`;
    case "tournament-started":
      return `Вернуть турнир «${tournamentName}» в черновик? Таймер будет остановлен и сброшен к первой ступени. Состав, настройки и записи бай-инов сохранятся. Это доступно, пока не истекло время первого уровня и после запуска не было других операций. В истории появится компенсирующая запись.`;
    case "tournament-completed":
      if (event.method === "icm") {
        return "Отменить сделку по ICM? Турнир снова станет активным. Состав участников, стеки и таймер будут восстановлены по снимку до сделки, а исходная запись останется в истории с отдельной компенсирующей записью.";
      }
      if (event.method === "last-player") {
        return "Отменить последнее выбытие и автоматическое завершение турнира? Выбывший игрок вернётся в игру, восстановятся стеки и места всех участников, а таймер вернётся к состоянию до выбытия. Исходные записи останутся в истории с отдельными компенсирующими событиями.";
      }
      return "Вернуть турнир в состояние до ручного завершения? Таймер и состав будут восстановлены, исходная запись останется в истории, а в журнал добавится компенсирующая запись.";
    case "tournament-renamed":
      return `Вернуть турниру название «${event.previousName}» вместо «${event.name}»? В истории появится новая компенсирующая запись, а исходная останется без изменений.`;
    case "participant-renamed":
      return `Вернуть игроку «${event.name}» прежнее имя «${event.previousName}»? В истории появится новая компенсирующая запись, а исходная останется без изменений.`;
    case "participant-stack-updated":
      return `Вернуть стек игрока «${event.participantName}» к предыдущему значению? В истории появится новая компенсирующая запись, а исходная останется без изменений.`;
    case "participant-reinstated":
      return `Снова отметить игрока «${event.participantName ?? "Игрок"}» выбывшим и восстановить места участников, изменённые при его возвращении? В истории появится компенсирующая запись, исходные события останутся без изменений.`;
    case "participant-eliminated":
      return `Вернуть игрока «${event.participantName ?? "Игрок"}» в игру? Это последнее выбытие, после которого места участников не менялись. В историю добавится компенсирующая запись.`;
    case "timer-paused":
      return "Возобновить таймер на том же уровне с тем же оставшимся временем? В журнал добавится компенсирующая запись.";
    case "timer-resumed":
      return "Приостановить таймер сейчас с актуальным остатком. Время, прошедшее после возобновления, не будет возвращено.";
    case "timer-level-changed":
      return "Вернуть таймер к предыдущему уровню и прежнему оставшемуся времени? Это возможно, только пока таймер на паузе и после изменения не было других операций таймера. В историю добавится компенсирующая запись.";
    case "timer-adjusted":
      return "Вернуть оставшееся время к прежнему значению? Таймер должен оставаться на паузе, а после корректировки не должно быть других операций таймера.";
  }
}

function getUndoConfirmationLabel(event: UndoableTournamentEvent): string {
  switch (event.type) {
    case "participant-registered":
      return "Отменить регистрацию";
    case "rebuy-purchased":
      return "Отменить ребай";
    case "addon-purchased":
      return "Отменить аддон";
    case "tournament-started":
      return "Вернуть в черновик";
    case "tournament-completed":
      return "Отменить завершение";
    case "tournament-renamed":
    case "participant-renamed":
      return "Отменить переименование";
    case "participant-stack-updated":
      return "Отменить изменение";
    case "participant-reinstated":
      return "Отменить возвращение";
    case "participant-eliminated":
      return "Отменить выбытие";
    case "timer-paused":
      return "Отменить паузу";
    case "timer-resumed":
      return "Отменить возобновление";
    case "timer-level-changed":
      return "Отменить переход";
    case "timer-adjusted":
      return "Отменить корректировку";
  }
}

function getUndoSuccessMessage(event: UndoableTournamentEvent): string {
  switch (event.type) {
    case "participant-registered":
      return "Поздняя регистрация отменена. Игрок и его взнос удалены, обе записи сохранены в истории.";
    case "rebuy-purchased":
      return "Покупка ребая отменена. Взнос и выданные фишки удалены, обе записи сохранены в истории.";
    case "addon-purchased":
      return "Покупка аддона отменена. Взнос и выданные фишки удалены, обе записи сохранены в истории.";
    case "tournament-renamed":
      return "Переименование турнира отменено. Обе записи сохранены в истории.";
    case "participant-renamed":
      return "Переименование игрока отменено. Обе записи сохранены в истории.";
    case "participant-stack-updated":
      return "Изменение стека отменено. Обе записи сохранены в истории.";
    case "participant-reinstated":
      return "Возвращение игрока отменено. Места восстановлены, обе записи сохранены в истории.";
    case "participant-eliminated":
      return "Выбытие отменено. Игрок возвращён в игру, обе записи сохранены в истории.";
    case "timer-paused":
      return "Пауза отменена. Таймер возобновлён, обе записи сохранены в истории.";
    case "timer-resumed":
      return "Возобновление отменено. Таймер остановлен с актуальным остатком, обе записи сохранены в истории.";
    case "timer-level-changed":
      return "Переход уровня отменён. Обе записи сохранены в истории.";
    case "timer-adjusted":
      return "Корректировка времени отменена. Обе записи сохранены в истории.";
    case "tournament-started":
      return "Запуск турнира отменён. Турнир возвращён в черновик.";
    case "tournament-completed":
      return event.method === "last-player"
        ? "Автоматическое завершение отменено. Последнее выбытие, места и стеки восстановлены, обе исходные записи сохранены в истории."
        : "Завершение отменено. Турнир снова активен, а исходная запись сохранена в истории.";
  }
}

const mZoneTextColors: Record<TournamentMZone, string> = {
  green: "text-[var(--ru-color-success)] ",
  yellow: "text-[var(--ru-color-warning)] ",
  orange: "text-[var(--ru-color-warning)] ",
  red: "text-[var(--ru-color-danger)] ",
};

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remaining = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

type ParticipantActionType = "eliminate" | "reinstate" | "rebuy" | "addon";

type ParticipantActionConfirmation = {
  type: ParticipantActionType;
  participantId: string;
  participantName: string;
};

export default function TournamentSessionPage({
  sessionId,
}: {
  sessionId: string;
}) {
  const { t, language } = useLanguage();
  const formatNumber = (value: number) =>
    formatNumberWithLocale(value, language);
  const formatRatio = (value: number) => formatRatioWithLocale(value, language);
  const router = useRouter();
  const theme = usePokerStore((state) => state.theme);
  const hasHydrated = useTournamentStore((state) => state._hasHydrated);
  const session = useTournamentStore((state) =>
    state.sessions.find((item) => item.id === sessionId),
  );
  const pauseTournament = useTournamentStore((state) => state.pauseTournament);
  const resumeTournament = useTournamentStore(
    (state) => state.resumeTournament,
  );
  const advanceTournamentRow = useTournamentStore(
    (state) => state.advanceTournamentRow,
  );
  const restoreRunningSessions = useTournamentStore(
    (state) => state.restoreRunningSessions,
  );
  const previousTournamentRow = useTournamentStore(
    (state) => state.previousTournamentRow,
  );
  const registerLateParticipant = useTournamentStore(
    (state) => state.registerLateParticipant,
  );
  const purchaseRebuy = useTournamentStore((state) => state.purchaseRebuy);
  const purchaseAddon = useTournamentStore((state) => state.purchaseAddon);
  const setParticipantStack = useTournamentStore(
    (state) => state.setParticipantStack,
  );
  const undoTournamentEvent = useTournamentStore(
    (state) => state.undoTournamentEvent,
  );
  const eliminateParticipant = useTournamentStore(
    (state) => state.eliminateParticipant,
  );
  const reinstateParticipant = useTournamentStore(
    (state) => state.reinstateParticipant,
  );
  const [now, setNow] = useState(0);
  const [latePlayerName, setLatePlayerName] = useState("");
  const [editingStackParticipantId, setEditingStackParticipantId] = useState<
    string | null
  >(null);
  const [stackDraft, setStackDraft] = useState("");
  const [message, setMessage] = useState("");
  const [finishDialog, setFinishDialog] = useState(false);
  const [participantActionConfirmation, setParticipantActionConfirmation] =
    useState<ParticipantActionConfirmation | null>(null);
  const [undoEventConfirmation, setUndoEventConfirmation] = useState<
    string | null
  >(null);
  const [isTvMode, setIsTvMode] = useState(false);
  const timerPageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const syncRunningTimer = () => {
      if (document.visibilityState !== "visible") return;
      const timestamp = Date.now();
      restoreRunningSessions(timestamp);
      setNow(timestamp);
    };

    document.addEventListener("visibilitychange", syncRunningTimer);
    window.addEventListener("pageshow", syncRunningTimer);
    window.addEventListener("focus", syncRunningTimer);
    return () => {
      document.removeEventListener("visibilitychange", syncRunningTimer);
      window.removeEventListener("pageshow", syncRunningTimer);
      window.removeEventListener("focus", syncRunningTimer);
    };
  }, [restoreRunningSessions]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) setIsTvMode(false);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const handleTimerShortcut = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;

      const target = event.target;
      if (
        target instanceof Element &&
        (target.closest(
          "button, a[href], input, select, textarea, [role='button'], [role='link'], [contenteditable='true']",
        ) ||
          (target instanceof HTMLElement && target.isContentEditable))
      ) {
        return;
      }

      if (!session || session.status !== "running") return;

      event.preventDefault();
      if (session.timer.isPaused) {
        resumeTournament(session.id);
      } else {
        pauseTournament(session.id);
      }
    };

    window.addEventListener("keydown", handleTimerShortcut);
    return () => window.removeEventListener("keydown", handleTimerShortcut);
  }, [pauseTournament, resumeTournament, session]);

  const timer = session?.timer;
  const remainingSeconds = useMemo(() => {
    if (!session || !timer) return 0;
    if (timer.isPaused || now === 0) return timer.secondsRemaining;
    return getTournamentRemainingSeconds(
      timer.secondsRemaining,
      timer.updatedAt,
      now,
    );
  }, [now, session, timer]);

  const timerIsActive = Boolean(
    session &&
      session.status === "running" &&
      !session.timer.isPaused &&
      remainingSeconds > 0,
  );
  const { isActive: isWakeLockActive } = useWakeLock(timerIsActive);

  useEffect(() => {
    if (
      !session ||
      session.status !== "running" ||
      session.timer.isPaused ||
      now === 0 ||
      remainingSeconds > 0
    ) {
      return;
    }
    restoreRunningSessions(now);
  }, [now, remainingSeconds, restoreRunningSessions, session]);

  if (!hasHydrated) {
    return (
      <main
        className={`min-h-[70vh] bg-[var(--ru-color-app-bg)] p-5 md:p-8 ${getThemeClass(theme)}`}
      >
        <p className="mx-auto max-w-5xl text-sm text-[var(--ru-color-text-muted)]">
          {t("Загружаем турнир…")}
        </p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className={`min-h-[70vh] p-5 md:p-8 ${getThemeClass(theme)}`}>
        <div className="mx-auto flex w-full max-w-[1920px] flex-col gap-4">
          <p className="text-sm text-[var(--ru-color-text-muted)]">
            {t("Турнир не найден или был удалён.")}
          </p>
          <div className="flex justify-end">
            <BackToListLink
              href="/tournaments"
              label={t("К списку турниров")}
            />
          </div>
        </div>
      </main>
    );
  }

  const rows = session.settings.blindStructure.rows;
  const currentRow = rows[session.timer.currentRowIndex];
  const nextRow = rows[session.timer.currentRowIndex + 1];
  const previousRow = rows[session.timer.currentRowIndex - 1];
  const activePlayers = session.participants.filter(
    (player) => player.status === "active",
  );
  const sortedParticipants = session.participants
    .map((player, originalIndex) => ({ player, originalIndex }))
    .sort((left, right) => {
      const leftIsActive = left.player.status === "active";
      const rightIsActive = right.player.status === "active";
      if (leftIsActive !== rightIsActive) return leftIsActive ? -1 : 1;
      if (!leftIsActive) return left.originalIndex - right.originalIndex;

      const leftStack =
        typeof left.player.currentStack === "number" &&
        Number.isFinite(left.player.currentStack)
          ? left.player.currentStack
          : null;
      const rightStack =
        typeof right.player.currentStack === "number" &&
        Number.isFinite(right.player.currentStack)
          ? right.player.currentStack
          : null;

      if (leftStack === null && rightStack !== null) return 1;
      if (leftStack !== null && rightStack === null) return -1;
      if (
        leftStack !== null &&
        rightStack !== null &&
        leftStack !== rightStack
      ) {
        return rightStack - leftStack;
      }
      return left.originalIndex - right.originalIndex;
    })
    .map(({ player }) => player);
  const totalChips = calculateTournamentChipTotal(session.participants);
  const averageStack = calculateTournamentAverageStack(session.participants);
  const statsBlindRow = getTournamentStatsBlindRow(
    rows,
    session.timer.currentRowIndex,
  );
  const statsBigBlind =
    statsBlindRow && typeof statsBlindRow.bb === "number"
      ? statsBlindRow.bb
      : 0;
  const averageStackInBigBlinds = calculateTournamentAverageStackInBigBlinds(
    averageStack,
    statsBigBlind,
  );
  const playersAtTable = Math.min(9, Math.max(1, activePlayers.length));
  const anteMode = session.settings.blindStructure.config.anteMode;
  const averageMRatio = calculateTournamentAverageMRatio(
    averageStack,
    statsBlindRow,
    playersAtTable,
    anteMode,
  );
  const effectiveAverageMRatio = calculateEffectiveTournamentMRatio(
    averageMRatio,
    playersAtTable,
  );
  const averageMZone = getTournamentMZone(effectiveAverageMRatio);
  const paidPlaces = session.settings.payouts.rows.length;
  const isBubble = paidPlaces > 0 && activePlayers.length === paidPlaces + 1;
  const isInTheMoney =
    paidPlaces > 0 &&
    activePlayers.length > 0 &&
    activePlayers.length <= paidPlaces;
  const isFinalTable = activePlayers.length > 0 && activePlayers.length <= 9;
  const tournamentStageLabel =
    paidPlaces === 0
      ? "Призовые места не заданы"
      : isBubble
        ? "Баббл"
        : isInTheMoney
          ? "В призах"
          : activePlayers.length > paidPlaces + 1
            ? `${activePlayers.length - paidPlaces - 1} до баббла`
            : "—";
  const exactPrizePool = calculateTournamentPrizePool(session.participants);
  const payoutAmounts = calculatePayoutAmounts(
    exactPrizePool,
    session.settings.payouts.rows,
  );
  const payoutByPlace = new Map(
    session.settings.payouts.rows.map(
      (row, index) => [row.place, payoutAmounts[index] ?? 0] as const,
    ),
  );
  const icmPayoutByParticipant = new Map(
    session.icmSettlement?.payouts.map((payout) => [
      payout.participantId,
      payout.amount,
    ]) ?? [],
  );
  const resultParticipants = [...session.participants].sort(
    (left, right) =>
      (left.finishPlace ?? Number.MAX_SAFE_INTEGER) -
        (right.finishPlace ?? Number.MAX_SAFE_INTEGER) ||
      left.registeredAt - right.registeredAt,
  );
  const winner = resultParticipants.find(
    (participant) => participant.finishPlace === 1,
  );
  const hasUnassignedResults =
    !session.icmSettlement &&
    resultParticipants.some((participant) => participant.finishPlace === null);
  const pendingUndoEvent = undoEventConfirmation
    ? session.events.find((event) => event.id === undoEventConfirmation)
    : undefined;
  const availability =
    session.status === "running"
      ? getTournamentActionAvailability(
          session.settings,
          session.timer.currentRowIndex,
        )
      : {
          canRegisterLate: false,
          canRebuy: false,
          canPurchaseAddon: false,
        };

  const addonLevel = session.settings.addon.availableDuringBreakAfterLevel;
  const addonLevelIndex =
    addonLevel === null
      ? -1
      : rows.findIndex((row) => !row.isBreak && row.levelNum === addonLevel);
  const addonBreakIndex =
    addonLevelIndex >= 0 && rows[addonLevelIndex + 1]?.isBreak
      ? addonLevelIndex + 1
      : -1;
  const nextLevelAfterAddonBreak =
    addonBreakIndex >= 0
      ? rows.findIndex((row, index) => index > addonBreakIndex && !row.isBreak)
      : -1;
  const addonBreakEndIndex =
    addonBreakIndex < 0
      ? -1
      : nextLevelAfterAddonBreak < 0
        ? rows.length - 1
        : nextLevelAfterAddonBreak - 1;
  const rebuyCutoffLabel =
    session.settings.rebuy.availableThroughLevel === null
      ? "ДО КОНЦА ТУРНИРА"
      : `ДО УРОВНЯ ${formatNumber(session.settings.rebuy.availableThroughLevel)}`;
  const rebuyStatus = !session.settings.rebuy.enabled
    ? "РЕБАИ НЕ ПРЕДУСМОТРЕНЫ"
    : availability.canRebuy
      ? `РЕБАИ ДОСТУПНЫ ${rebuyCutoffLabel}`
      : session.status === "running"
        ? "РЕБАЕВ НЕТ"
        : "РЕБАИ НЕДОСТУПНЫ · ТУРНИР ЗАВЕРШЁН";
  const addonIsUpcoming =
    session.status === "running" &&
    session.settings.addon.enabled &&
    addonBreakIndex >= 0 &&
    session.timer.currentRowIndex < addonBreakIndex;
  const addonStatus = !session.settings.addon.enabled
    ? "АДДОН НЕ ПРЕДУСМОТРЕН"
    : session.status === "running" && availability.canPurchaseAddon
      ? "АДДОН ДОСТУПЕН"
      : session.status !== "running" ||
          (addonBreakEndIndex >= 0 &&
            session.timer.currentRowIndex > addonBreakEndIndex)
        ? "АДДОН УЖЕ НЕДОСТУПЕН"
        : addonIsUpcoming
          ? `АДДОН В ПЕРЕРЫВЕ ПОСЛЕ УРОВНЯ ${addonLevel}`
          : "АДДОН НЕДОСТУПЕН";
  const rebuyDetails = session.settings.rebuy.enabled
    ? `+${formatNumber(session.settings.rebuy.chips)} фишек · ${session.settings.rebuy.maxPerPlayer === null ? "без лимита на игрока" : `до ${session.settings.rebuy.maxPerPlayer} на игрока`}`
    : "Дополнительные фишки не предусмотрены";
  const addonDetails = session.settings.addon.enabled
    ? `+${formatNumber(session.settings.addon.chips)} фишек · один раз на игрока`
    : "Дополнительные фишки не предусмотрены";

  const fieldClass =
    "min-w-0 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]";
  const panelClass =
    "rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4";
  const tvPanelClass = panelClass.replace(
    "p-4",
    "p-[clamp(0.5rem,0.55vw,1rem)]",
  );
  const tvParticipantsPanelClass = panelClass.replace(
    "p-4",
    "p-[clamp(0.6rem,0.65vw,1.2rem)]",
  );

  const addLatePlayer = () => {
    const name = latePlayerName.trim();
    if (!name) return;
    const id = registerLateParticipant(session.id, name);
    setMessage(
      id ? `Игрок «${name}» добавлен.` : "Поздняя регистрация уже закрыта.",
    );
    if (id) setLatePlayerName("");
  };

  const requestParticipantAction = (
    type: ParticipantActionType,
    participantId: string,
    participantName: string,
  ) => {
    setParticipantActionConfirmation({ type, participantId, participantName });
  };

  const confirmParticipantAction = () => {
    const confirmation = participantActionConfirmation;
    if (!confirmation) return;

    const participant = session?.participants.find(
      (item) => item.id === confirmation.participantId,
    );
    if (!session || !participant || session.status !== "running") {
      setMessage(
        "Состояние турнира изменилось. Обновите страницу и повторите действие.",
      );
      setParticipantActionConfirmation(null);
      return;
    }

    switch (confirmation.type) {
      case "eliminate":
        if (participant.status !== "active") {
          setMessage("Игрок уже не находится в игре.");
          break;
        }
        if (eliminateParticipant(session.id, participant.id)) {
          setMessage(
            `Выбытие: ${participant.name}. Остаток стека распределён между активными игроками.`,
          );
        } else {
          setMessage(
            "Выбытие не выполнено. Укажите текущие стеки всех активных игроков, чтобы можно было распределить фишки.",
          );
        }
        break;
      case "reinstate":
        if (participant.status !== "eliminated") {
          setMessage("Игрок уже находится в игре.");
          break;
        }
        reinstateParticipant(session.id, participant.id);
        setMessage(`Игрок ${participant.name} возвращён в игру.`);
        break;
      case "rebuy":
        setMessage(
          purchaseRebuy(session.id, participant.id)
            ? `Ребай записан: ${participant.name}.`
            : "Ребай недоступен.",
        );
        break;
      case "addon":
        setMessage(
          purchaseAddon(session.id, participant.id)
            ? `Аддон записан: ${participant.name}.`
            : "Аддон недоступен.",
        );
        break;
    }

    setParticipantActionConfirmation(null);
  };

  const finish = () => {
    setFinishDialog(true);
  };

  const pauseAndExit = () => {
    pauseTournament(session.id, Date.now());
    setFinishDialog(false);
    router.push("/tournaments");
  };

  const openIcmCalculator = () => {
    pauseTournament(session.id, Date.now());
    setFinishDialog(false);
    router.push(`/calculator?tournamentId=${encodeURIComponent(session.id)}`);
  };

  const enterTvMode = () => {
    setIsTvMode(true);
    const pageElement = timerPageRef.current;
    if (
      pageElement &&
      document.fullscreenEnabled &&
      !document.fullscreenElement
    ) {
      void pageElement.requestFullscreen().catch(() => {
        // Keep the immersive layout as a fallback if native fullscreen is blocked.
      });
    }
  };

  const exitTvMode = () => {
    setIsTvMode(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div
      ref={timerPageRef}
      data-testid="tournament-page"
      className={`${isTvMode ? "flex h-dvh w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--ru-color-app-bg)] p-2 md:p-3" : "min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7"} ${getThemeClass(theme)}`}
    >
      <main
        className={
          isTvMode
            ? "mx-auto flex h-full w-full max-w-none min-h-0 flex-1 flex-col gap-0"
            : "mx-auto flex w-full max-w-[1920px] flex-col gap-4"
        }
      >
        {!isTvMode && (
          <header
            data-testid="tournament-page-header"
            className="flex flex-col gap-4 border-b border-[var(--ru-color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
                {t("Турнирный менеджер")}
              </p>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="min-w-0 truncate text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
                  {session.name}
                </h1>
                <span
                  data-testid="tournament-session-status"
                  className={`inline-flex min-h-6 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    session.status === "running"
                      ? session.timer.isPaused
                        ? "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 text-[var(--ru-color-warning)]"
                        : "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-success)]/10 text-[var(--ru-color-success)]"
                      : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]"
                  }`}
                >
                  {session.status === "running"
                    ? session.timer.isPaused
                      ? t("На паузе")
                      : t("Турнир идёт")
                    : t("Турнир завершён")}
                </span>
              </div>
              <div className="mt-3">
                <TournamentOperatorIdentityField
                  defaultName={t("Организатор")}
                />
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
              <BackToListLink
                href="/tournaments"
                label={t("К списку турниров")}
              />
              <Link
                href={{
                  pathname: "/tournaments/report",
                  query: { id: session.id },
                }}
                data-testid="tournament-report-link"
                className="inline-flex min-h-11 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:px-4 sm:text-sm"
              >
                {t("Отчёт турнира")}
              </Link>
              <button
                type="button"
                aria-label={t("Режим для телевизора")}
                title={t("Открыть полноэкранный режим для телевизора")}
                data-testid="tournament-tv-mode-toggle"
                onClick={enterTvMode}
                className="inline-flex min-h-11 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:px-4 sm:text-sm"
              >
                {t("ТВ-режим")}
              </button>
              {session.status === "running" && (
                <button
                  type="button"
                  onClick={finish}
                  className="min-h-11 rounded-lg border border-[var(--ru-color-danger)]/40 bg-[var(--ru-color-danger)]/5 px-3 py-2.5 text-xs font-semibold text-[var(--ru-color-danger)] transition-colors hover:bg-[var(--ru-color-danger)]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] sm:px-4 sm:text-sm"
                >
                  {t("Завершить турнир")}
                </button>
              )}
            </div>
          </header>
        )}

        {!isTvMode && <TournamentTvPublisher session={session} />}

        <div
          className={
            isTvMode
              ? "grid h-full min-h-0 w-full flex-1 grid-cols-1 gap-0 min-[1920px]:grid-cols-[minmax(0,2.4fr)_minmax(420px,0.9fr)] min-[1920px]:gap-4 min-[2560px]:gap-6"
              : "grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)] lg:gap-5 2xl:grid-cols-[minmax(0,1.65fr)_minmax(480px,0.9fr)] 2xl:gap-6"
          }
        >
          <section
            data-testid="timer-card"
            data-tv-mode={isTvMode ? "true" : "false"}
            className={`flex w-full min-w-0 flex-col items-center rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 transition-colors duration-200 ${isTvMode ? "h-full min-h-0 flex-1 justify-between overflow-hidden p-[clamp(0.75rem,0.8vw,2rem)]" : "sm:p-6 2xl:min-h-[650px] 2xl:justify-between 2xl:p-8"}`}
          >
            <div
              className={`mb-3 flex w-full flex-col items-center gap-2 ${
                isTvMode
                  ? "shrink-0 flex-row justify-between"
                  : "2xl:flex-row 2xl:items-center 2xl:justify-between"
              }`}
            >
              <div
                className={`max-w-full truncate text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]  2xl:text-left ${
                  isTvMode ? "text-sm sm:text-base" : "hidden"
                }`}
              >
                {session.name}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-3">
                <output
                  data-testid="timer-wake-lock-indicator"
                  aria-label={t("Блокировка засыпания экрана активна")}
                  aria-hidden={!isWakeLockActive}
                  className={`hidden min-h-[18px] items-center gap-1 text-[11px] font-semibold text-[var(--ru-color-success)]  sm:inline-flex ${
                    isWakeLockActive ? "visible" : "invisible"
                  }`}
                >
                  {t("Экран не засыпает")}
                </output>
                {isTvMode && (
                  <button
                    type="button"
                    aria-label={t("Выйти из ТВ-режима")}
                    title={t("Вернуться к управлению турниром")}
                    onClick={exitTvMode}
                    className="inline-flex shrink-0 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] sm:px-4"
                  >
                    {t("Выйти из ТВ-режима")}
                  </button>
                )}
              </div>
            </div>

            <div
              data-testid="timer-level"
              className={`shrink-0 text-center text-sm font-bold uppercase tracking-widest text-[var(--ru-color-text-subtle)]  ${isTvMode ? "text-lg sm:text-xl lg:text-2xl" : ""}`}
            >
              {t(
                session.status === "completed"
                  ? "ТУРНИР ЗАВЕРШЁН"
                  : currentRow
                    ? currentRow.isBreak
                      ? "СЕЙЧАС ПЕРЕРЫВ"
                      : `Уровень ${currentRow.levelNum}`
                    : "СТРУКТУРА ЗАВЕРШЕНА",
              )}
            </div>

            <div
              className={`w-full ${
                isTvMode
                  ? "grid min-h-0 flex-1 grid-cols-1 items-center gap-3 py-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)] sm:gap-5 lg:gap-8"
                  : "2xl:grid 2xl:min-h-[300px] 2xl:flex-1 2xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)_minmax(0,0.85fr)] 2xl:items-center 2xl:gap-5"
              }`}
            >
              <div
                data-testid="timer-wide-small-blind"
                className={`min-w-0 flex-col items-center justify-center ${
                  isTvMode ? "flex" : "hidden 2xl:flex"
                }`}
              >
                <span
                  className={`font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-muted)]  ${
                    isTvMode
                      ? "text-[clamp(0.75rem,min(1.4vw,2.1vh),1.75rem)]"
                      : "text-sm"
                  }`}
                >
                  {t("Малый блайнд")}
                </span>
                <span
                  className={`mt-2 font-black leading-none tracking-tight text-[var(--ru-color-text)]  ${
                    isTvMode
                      ? "text-[clamp(2.5rem,min(5.5vw,12vh),14rem)]"
                      : "text-[clamp(3.5rem,4vw,6.5rem)]"
                  }`}
                >
                  {currentRow && !currentRow.isBreak
                    ? formatNumber(Number(currentRow.sb))
                    : "—"}
                </span>
              </div>

              <div className="flex min-w-0 flex-col items-center justify-center text-center">
                <div
                  data-testid="timer-current-blinds"
                  className={`my-4 text-center text-4xl font-extrabold leading-tight tracking-tight text-[var(--ru-color-text)] sm:text-5xl ${
                    session.status === "completed" || isTvMode
                      ? "hidden"
                      : "2xl:hidden"
                  }`}
                >
                  {currentRow
                    ? currentRow.isBreak
                      ? t("ОТДЫХ")
                      : `${formatNumber(Number(currentRow.sb))} / ${formatNumber(Number(currentRow.bb))}`
                    : "—"}
                </div>

                <div
                  className={`mb-6 flex min-h-6 flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-base font-semibold 2xl:mb-3 ${
                    session.status === "completed" ? "hidden" : ""
                  }`}
                >
                  <span className="text-[var(--ru-color-warning)] 2xl:text-lg">
                    {currentRow
                      ? currentRow.isBreak
                        ? t(`Длительность: ${currentRow.duration} мин`)
                        : Number(currentRow.ante) > 0
                          ? t(`Анте: ${formatNumber(Number(currentRow.ante))}`)
                          : t("Без анте")
                      : ""}
                  </span>
                </div>

                <div
                  data-testid="timer-clock"
                  aria-live={
                    session.status === "completed" ? "polite" : undefined
                  }
                  className={`shrink-0 select-none text-center font-black text-[var(--ru-color-accent)] ${
                    session.status === "completed"
                      ? `w-full max-w-full whitespace-normal font-sans leading-tight ${
                          isTvMode
                            ? "text-[clamp(2rem,min(4vw,7vh),5rem)]"
                            : "mb-6 text-4xl sm:text-5xl 2xl:mb-0 2xl:text-[clamp(2rem,2.7vw,4rem)]"
                        }`
                      : `w-[6ch] whitespace-nowrap font-mono tabular-nums leading-none ${
                          isTvMode
                            ? "text-[clamp(4rem,min(7vw,15vh),36rem)] tracking-[0.02em]"
                            : "mb-6 text-7xl md:text-8xl 2xl:mb-0 2xl:text-[clamp(6rem,7vw,10rem)]"
                        }`
                  }`}
                >
                  {session.status === "completed"
                    ? t("ТУРНИР ЗАВЕРШЁН")
                    : formatTime(remainingSeconds)}
                </div>
              </div>

              <div
                data-testid="timer-wide-big-blind"
                className={`min-w-0 flex-col items-center justify-center ${
                  isTvMode ? "flex" : "hidden 2xl:flex"
                }`}
              >
                <span
                  className={`font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-muted)]  ${
                    isTvMode
                      ? "text-[clamp(0.75rem,min(1.4vw,2.1vh),1.75rem)]"
                      : "text-sm"
                  }`}
                >
                  {t("Большой блайнд")}
                </span>
                <span
                  className={`mt-2 font-black leading-none tracking-tight text-[var(--ru-color-text)]  ${
                    isTvMode
                      ? "text-[clamp(2.5rem,min(5.5vw,12vh),14rem)]"
                      : "text-[clamp(3.5rem,4vw,6.5rem)]"
                  }`}
                >
                  {currentRow && !currentRow.isBreak
                    ? formatNumber(Number(currentRow.bb))
                    : "—"}
                </span>
              </div>
            </div>

            <div
              data-testid="timer-next-level"
              className={`mb-5 w-full space-y-3 border-t border-[var(--ru-color-border)] pt-5 text-sm text-[var(--ru-color-text-muted)] transition-all ${
                session.status === "completed" ? "hidden" : ""
              } ${
                isTvMode
                  ? "mt-3 max-w-6xl shrink-0 pt-3 text-base sm:mt-4 sm:pt-4 sm:text-lg min-[1920px]:max-w-none"
                  : "mt-8 max-w-3xl 2xl:mt-5 2xl:max-w-none"
              }`}
            >
              <div
                className={`flex gap-3 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3 ${
                  isTvMode
                    ? "flex-col items-center justify-center py-4 text-center sm:py-5"
                    : "items-center justify-between"
                }`}
              >
                <span
                  className={`font-semibold tracking-wide ${
                    isTvMode
                      ? "text-sm uppercase tracking-[0.16em] sm:text-base lg:text-lg"
                      : "text-sm"
                  }`}
                >
                  {t("Следующий уровень:")}
                </span>
                <span
                  className={`text-right font-extrabold text-[var(--ru-color-text)] transition-all  ${
                    isTvMode
                      ? "text-[clamp(1.75rem,min(2.5vw,3.5vh),4.5rem)]"
                      : "text-2xl sm:text-3xl"
                  }`}
                >
                  {nextRow
                    ? nextRow.isBreak
                      ? t("ПЕРЕРЫВ")
                      : `${formatNumber(Number(nextRow.sb))} / ${formatNumber(Number(nextRow.bb))}`
                    : t("Финальный раунд")}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div
                  data-testid="timer-rebuy-status"
                  className={`rounded-xl border p-3 sm:p-4 ${
                    availability.canRebuy
                      ? "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-success)]   "
                      : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)] "
                  }`}
                >
                  <p
                    className={`font-black tracking-wide ${isTvMode ? "text-sm sm:text-base lg:text-lg" : "text-xs sm:text-sm"}`}
                  >
                    {t(rebuyStatus)}
                  </p>
                  <p
                    className={`mt-1 opacity-80 ${isTvMode ? "text-sm lg:text-base" : "text-[11px] sm:text-xs"}`}
                  >
                    {t(rebuyDetails)}
                  </p>
                </div>

                <div
                  data-testid="timer-addon-status"
                  className={`rounded-xl border p-3 sm:p-4 ${
                    availability.canPurchaseAddon
                      ? "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-success)]   "
                      : addonIsUpcoming
                        ? "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-warning)]   "
                        : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)] "
                  }`}
                >
                  <p
                    className={`font-black tracking-wide ${isTvMode ? "text-sm sm:text-base lg:text-lg" : "text-xs sm:text-sm"}`}
                  >
                    {t(addonStatus)}
                  </p>
                  <p
                    className={`mt-1 opacity-80 ${isTvMode ? "text-sm lg:text-base" : "text-[11px] sm:text-xs"}`}
                  >
                    {t(addonDetails)}
                  </p>
                </div>
              </div>
            </div>

            <div
              data-testid="timer-control-buttons"
              className="flex w-full max-w-xl justify-center gap-2 sm:gap-3 2xl:max-w-3xl"
            >
              <button
                type="button"
                aria-label={t("Предыдущий уровень")}
                disabled={session.status !== "running" || !previousRow}
                onClick={() => previousTournamentRow(session.id)}
                className="min-h-11 min-w-0 flex-1 whitespace-nowrap rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-1 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:opacity-40 sm:min-w-[7rem] sm:flex-none sm:px-4 md:text-sm"
              >
                {t("Пред. Ур.")}
              </button>
              <button
                type="button"
                onClick={() =>
                  session.timer.isPaused
                    ? resumeTournament(session.id)
                    : pauseTournament(session.id)
                }
                disabled={session.status !== "running"}
                className={`min-h-11 min-w-0 flex-1 rounded-lg px-1 py-2.5 text-sm font-semibold uppercase tracking-wide text-[var(--ru-color-on-accent)] transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:min-w-[7rem] sm:flex-none sm:px-4 md:text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] ${
                  session.timer.isPaused
                    ? "bg-[var(--ru-color-success)] hover:brightness-95 "
                    : "bg-[var(--ru-color-warning)] hover:brightness-95 "
                }`}
              >
                {t(session.timer.isPaused ? "Старт" : "Пауза")}
              </button>
              <button
                type="button"
                aria-label={t("Следующий уровень")}
                disabled={session.status !== "running" || !nextRow}
                onClick={() => advanceTournamentRow(session.id)}
                className="min-h-11 min-w-0 flex-1 whitespace-nowrap rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-1 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] disabled:cursor-not-allowed disabled:opacity-40 sm:min-w-[7rem] sm:flex-none sm:px-3 md:text-sm"
              >
                {t("След. Ур.")}
              </button>
            </div>
          </section>

          <aside
            data-testid="tournament-management-sidebar"
            className={
              isTvMode
                ? "hidden h-full min-h-0 min-w-0 flex-col gap-3 min-[1920px]:flex"
                : "flex min-w-0 flex-col gap-3"
            }
          >
            <div
              data-testid="tournament-summary-stats"
              className={
                isTvMode
                  ? "grid grid-cols-2 gap-[clamp(0.35rem,0.45vw,0.75rem)] sm:grid-cols-3"
                  : "grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:gap-3"
              }
            >
              <div className={isTvMode ? tvPanelClass : panelClass}>
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Призовой фонд")}
                </p>
                <p className="mt-1 break-words text-xl font-black text-[var(--ru-color-text)]">
                  {formatNumber(exactPrizePool)}
                </p>
              </div>
              <div className={isTvMode ? tvPanelClass : panelClass}>
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Осталось игроков")}
                </p>
                <p className="mt-1 text-xl font-black text-[var(--ru-color-text)]">
                  {activePlayers.length}/{session.participants.length}
                </p>
              </div>
              <div
                data-testid="tournament-average-stack"
                className={isTvMode ? tvPanelClass : panelClass}
              >
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Средний стек")}
                </p>
                <p className="mt-1 text-lg font-black text-[var(--ru-color-text)]">
                  {averageStack === null
                    ? "—"
                    : `${formatNumber(averageStack)} ${t("фишек")}`}
                </p>
                <p
                  data-testid="tournament-average-stack-bb"
                  className="mt-0.5 text-sm font-bold text-[var(--ru-color-text-muted)]"
                >
                  {averageStackInBigBlinds === null
                    ? "—"
                    : `${formatRatio(averageStackInBigBlinds)} BB`}
                </p>
              </div>
              <div
                data-testid="tournament-average-m-card"
                className={isTvMode ? tvPanelClass : panelClass}
              >
                <p className="text-[11px] font-bold opacity-75">
                  {t("Среднее M")}
                </p>
                <p
                  data-testid="tournament-average-m-ratio"
                  className={`mt-1 text-xl font-black tabular-nums ${averageMZone ? mZoneTextColors[averageMZone] : "text-[var(--ru-color-text)] "}`}
                >
                  {averageMRatio === null ? "—" : formatNumber(averageMRatio)}
                </p>
              </div>
              <div className={isTvMode ? tvPanelClass : panelClass}>
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Фишек в турнире")}
                </p>
                <p className="mt-1 text-xl font-black text-[var(--ru-color-text)]">
                  {formatNumber(totalChips)}
                </p>
              </div>

              <div
                data-testid="tournament-stage-stat"
                className={`${isTvMode ? tvPanelClass : panelClass} ${isBubble ? "border-[var(--ru-color-danger)]/30 bg-[var(--ru-color-surface-muted)]  " : isInTheMoney ? "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-surface-muted)]  " : ""}`}
              >
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Стадия турнира")}
                </p>
                <p className="mt-1 text-base font-black text-[var(--ru-color-text)]">
                  {t(tournamentStageLabel)}
                </p>
                {isFinalTable && (
                  <span
                    data-testid="tournament-final-table-indicator"
                    className="mt-1 inline-flex rounded-full bg-[var(--ru-color-accent)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--ru-color-accent)]"
                  >
                    {t("Финальный стол · 9 игроков или меньше")}
                  </span>
                )}
              </div>
            </div>

            <section
              data-testid="tournament-payouts-panel"
              className={isTvMode ? tvPanelClass : panelClass}
            >
              <h2 className="font-bold text-[var(--ru-color-text)]">
                {t("Призовые места")}
              </h2>
              <div
                className={`mt-2 divide-y divide-[var(--ru-color-border)]  ${isTvMode ? "grid grid-cols-2 gap-x-4" : ""}`}
              >
                {session.settings.payouts.rows.map((row, index) => (
                  <div
                    key={row.place}
                    className={
                      isTvMode
                        ? "flex items-center justify-between py-1 text-xs"
                        : "flex items-center justify-between py-1.5 text-xs"
                    }
                  >
                    <span>
                      {t(`${row.place} место`)} · {row.percentage}%
                    </span>
                    <strong className="tabular-nums">
                      {formatNumber(payoutAmounts[index] ?? 0)}
                    </strong>
                  </div>
                ))}
              </div>
            </section>

            {availability.canRegisterLate && (
              <section className={panelClass}>
                <h2 className="font-bold text-[var(--ru-color-text)]">
                  {t("Поздняя регистрация")}
                </h2>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addLatePlayer();
                  }}
                >
                  <input
                    className={`${fieldClass} min-w-0 flex-1`}
                    value={latePlayerName}
                    onChange={(event) => setLatePlayerName(event.target.value)}
                    placeholder={t("Имя нового игрока")}
                    aria-label={t("Имя нового игрока")}
                  />
                  <button
                    type="submit"
                    disabled={!latePlayerName.trim()}
                    className="min-h-10 min-w-10 rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)] disabled:opacity-40"
                  >
                    +
                  </button>
                </form>
              </section>
            )}

            <section
              data-testid="tournament-participants-panel"
              className={
                isTvMode
                  ? `${tvParticipantsPanelClass} min-h-0 flex-1 flex flex-col`
                  : `${panelClass} min-h-0 flex-1`
              }
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-[var(--ru-color-text)]">
                  {t("Участники")}
                </h2>
                <span className="text-xs text-[var(--ru-color-text-muted)]">
                  {session.participants.length} {t("зарегистрировано")}
                </span>
              </div>
              <div
                data-testid="tournament-participants-list"
                className={`mt-2 min-w-0 divide-y divide-[var(--ru-color-border)] overflow-y-auto  ${isTvMode ? "min-h-0 flex-1" : "max-h-[42vh]"}`}
              >
                {sortedParticipants.map((player) => {
                  const rebuyCount = getParticipantRebuyCount(player);
                  const hasAddon = participantHasAddon(player);
                  const isWinner =
                    session.status === "completed" && player.finishPlace === 1;
                  const isInPlay =
                    session.status === "running" && player.status === "active";
                  const isIcmSettled = icmPayoutByParticipant.has(player.id);
                  const participantStatusLabel =
                    session.status === "completed"
                      ? isIcmSettled
                        ? "Выплата по ICM"
                        : player.finishPlace === 1
                          ? "Победитель · 1 место"
                          : player.finishPlace !== null
                            ? `Выбыл · ${player.finishPlace} место`
                            : "Место не определено"
                      : player.status === "active"
                        ? "В игре"
                        : `Выбыл · ${player.finishPlace ?? "—"} место`;
                  const canRebuy =
                    session.status === "running" &&
                    player.status === "active" &&
                    canParticipantRebuy(
                      session.settings,
                      player,
                      session.timer.currentRowIndex,
                    );
                  const canAddon =
                    session.status === "running" &&
                    player.status === "active" &&
                    canParticipantPurchaseAddon(
                      session.settings,
                      player,
                      session.timer.currentRowIndex,
                    );
                  const playerMRatio =
                    typeof player.currentStack === "number"
                      ? calculateTournamentMRatio(
                          player.currentStack,
                          statsBlindRow,
                          playersAtTable,
                          anteMode,
                        )
                      : null;
                  const playerEffectiveMRatio =
                    calculateEffectiveTournamentMRatio(
                      playerMRatio,
                      playersAtTable,
                    );
                  const playerMZone = getTournamentMZone(playerEffectiveMRatio);
                  return (
                    <div
                      key={player.id}
                      data-testid="tournament-participant-row"
                      data-player-name={player.name}
                      className={
                        isTvMode
                          ? "flex flex-col gap-[clamp(0.2rem,0.25vh,0.4rem)] py-[clamp(0.35rem,0.45vh,0.65rem)]"
                          : "flex flex-col gap-2 py-2.5"
                      }
                    >
                      <div
                        className={
                          isTvMode
                            ? "flex min-w-0 flex-wrap items-center justify-between gap-1"
                            : "flex min-w-0 flex-wrap items-center justify-between gap-2"
                        }
                      >
                        <span
                          className={`min-w-0 truncate font-semibold text-[var(--ru-color-text)]  ${isTvMode ? "text-[clamp(0.8rem,min(0.9vw,1.2vh),1.15rem)]" : "text-sm"}`}
                        >
                          {player.name}
                        </span>
                        <span
                          className={`rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-0.5 font-semibold ${isTvMode ? "text-[clamp(0.6rem,min(0.7vw,0.9vh),0.85rem)]" : "text-[10px]"} ${
                            isInPlay || isWinner
                              ? "bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-success)]  "
                              : "bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]  "
                          }`}
                        >
                          {t(participantStatusLabel)}
                        </span>
                      </div>
                      <div
                        className={
                          isTvMode
                            ? "flex flex-wrap items-center gap-x-3 gap-y-1"
                            : "flex flex-col gap-2"
                        }
                      >
                        <p
                          className={
                            isTvMode
                              ? "text-[clamp(0.65rem,min(0.75vw,1vh),0.95rem)] text-[var(--ru-color-text-muted)] "
                              : "text-[11px] text-[var(--ru-color-text-muted)] "
                          }
                        >
                          {t(
                            `Ребаи: ${rebuyCount} · Аддон: ${hasAddon ? "да" : "нет"}`,
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={
                              isTvMode
                                ? "text-[clamp(0.7rem,min(0.8vw,1.05vh),1rem)] text-[var(--ru-color-text-muted)] "
                                : "text-xs text-[var(--ru-color-text-muted)] "
                            }
                          >
                            {t("Стек:")}{" "}
                            {typeof player.currentStack === "number"
                              ? formatNumber(player.currentStack)
                              : t("не указан")}
                          </span>
                          {isInPlay &&
                            (editingStackParticipantId === player.id ? (
                              <form
                                className="flex min-w-0 flex-wrap items-center gap-1.5"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  const normalized = stackDraft.trim();
                                  const stack = Number(normalized);
                                  if (
                                    !normalized ||
                                    !Number.isSafeInteger(stack) ||
                                    stack < 0
                                  ) {
                                    setMessage(
                                      t(
                                        "Укажите целое неотрицательное количество фишек.",
                                      ),
                                    );
                                    return;
                                  }
                                  const previousStack = player.currentStack;
                                  if (
                                    setParticipantStack(
                                      session.id,
                                      player.id,
                                      stack,
                                    )
                                  ) {
                                    setMessage(
                                      typeof previousStack === "number" &&
                                        previousStack !== stack
                                        ? t(
                                            `Стек игрока «${player.name}» обновлён; разница распределена между активными игроками.`,
                                          )
                                        : typeof previousStack === "number"
                                          ? t(
                                              `Стек игрока «${player.name}» не изменился.`,
                                            )
                                          : t(
                                              `Первый известный стек игрока «${player.name}» сохранён.`,
                                            ),
                                    );
                                    setEditingStackParticipantId(null);
                                    setStackDraft("");
                                  } else {
                                    setMessage(
                                      t(
                                        "Не удалось обновить стек. Проверьте, что стеки остальных активных игроков известны и при увеличении у них достаточно фишек.",
                                      ),
                                    );
                                  }
                                }}
                              >
                                <label
                                  className="sr-only"
                                  htmlFor={`stack-${player.id}`}
                                >
                                  {t(`Стек игрока ${player.name}`)}
                                </label>
                                <NumberStepper
                                  id={`stack-${player.id}`}
                                  label={t(`Стек игрока ${player.name}`)}
                                  className={`${fieldClass} w-full rounded-none border-x-0`}
                                  wrapperClassName="w-52"
                                  value={stackDraft}
                                  min={0}
                                  required
                                  onChange={setStackDraft}
                                />
                                <button
                                  type="submit"
                                  className="min-h-10 rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-[11px] font-semibold text-[var(--ru-color-on-accent)] transition-colors hover:bg-[var(--ru-color-accent-hover)]"
                                >
                                  {t("Сохранить стек")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStackParticipantId(null);
                                    setStackDraft("");
                                  }}
                                  className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-[11px] font-bold text-[var(--ru-color-text-muted)]"
                                >
                                  {t("Отмена")}
                                </button>
                                <p className="basis-full text-[10px] leading-relaxed text-[var(--ru-color-text-muted)]">
                                  {t(
                                    "При уменьшении разница перейдёт остальным активным игрокам, при увеличении она будет списана с них поровну.",
                                  )}
                                </p>
                              </form>
                            ) : (
                              <button
                                type="button"
                                aria-label={t(
                                  `${typeof player.currentStack === "number" ? "Изменить" : "Указать"} стек ${player.name}`,
                                )}
                                onClick={() => {
                                  setEditingStackParticipantId(player.id);
                                  setStackDraft(
                                    typeof player.currentStack === "number"
                                      ? String(player.currentStack)
                                      : "",
                                  );
                                }}
                                className="min-h-9 rounded-lg border border-[var(--ru-color-border)] px-3 py-1.5 text-[11px] font-bold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
                              >
                                {typeof player.currentStack === "number"
                                  ? t("Изменить стек")
                                  : t("Указать стек")}
                              </button>
                            ))}
                        </div>
                        {isInPlay &&
                          playerMRatio !== null &&
                          playerMZone !== null && (
                            <span
                              data-testid={`participant-m-stats-${player.id}`}
                              className={`font-bold tabular-nums ${mZoneTextColors[playerMZone]} ${isTvMode ? "text-[clamp(0.65rem,min(0.75vw,1vh),0.95rem)]" : "text-xs"}`}
                            >
                              M {formatNumber(playerMRatio)}
                            </span>
                          )}
                      </div>
                      <div
                        className={
                          isTvMode
                            ? "flex flex-wrap gap-1"
                            : "flex flex-wrap gap-1.5"
                        }
                      >
                        {canRebuy && (
                          <button
                            type="button"
                            onClick={() =>
                              requestParticipantAction(
                                "rebuy",
                                player.id,
                                player.name,
                              )
                            }
                            className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-[11px] font-bold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
                          >
                            {t("+ Ребай")}
                          </button>
                        )}
                        {canAddon && (
                          <button
                            type="button"
                            onClick={() =>
                              requestParticipantAction(
                                "addon",
                                player.id,
                                player.name,
                              )
                            }
                            className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-[11px] font-bold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
                          >
                            {t("+ Аддон")}
                          </button>
                        )}
                        {session.status === "running" &&
                          player.status === "active" &&
                          activePlayers.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                requestParticipantAction(
                                  "eliminate",
                                  player.id,
                                  player.name,
                                )
                              }
                              className="min-h-10 rounded-lg border border-[var(--ru-color-danger)]/30 px-3 py-2 text-[11px] font-bold text-[var(--ru-color-danger)] hover:bg-[var(--ru-color-surface-muted)]"
                            >
                              {t("Выбыл")}
                            </button>
                          )}
                        {session.status === "running" &&
                          player.status === "eliminated" && (
                            <button
                              type="button"
                              onClick={() =>
                                requestParticipantAction(
                                  "reinstate",
                                  player.id,
                                  player.name,
                                )
                              }
                              className="min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-[11px] font-bold text-[var(--ru-color-text-muted)]"
                            >
                              {t("Вернуть")}
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {message && (
              <output className="rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-success)]">
                {t(message)}
              </output>
            )}
          </aside>
        </div>

        {!isTvMode && (
          <TournamentHistoryPanel
            session={session}
            onUndo={setUndoEventConfirmation}
          />
        )}

        {session.status === "completed" && (
          <section
            data-testid="tournament-results-panel"
            className={panelClass}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-[var(--ru-color-text)]">
                  {t("Итоги турнира")}
                </h2>
                <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                  {t("Призовой фонд:")} {formatNumber(exactPrizePool)}
                </p>
                {session.icmSettlement && (
                  <p
                    data-testid="tournament-icm-settlement-summary"
                    className="mt-1 text-xs font-semibold text-[var(--ru-color-success)]"
                  >
                    {t("Сделка по ICM · распределено:")}{" "}
                    {formatNumber(session.icmSettlement.totalPayout)}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="tournament-results-export"
                  onClick={() => {
                    const csv = buildTournamentResultsCsv(session);
                    const blob = new Blob([csv], {
                      type: "text/csv;charset=utf-8",
                    });
                    downloadBlob(
                      blob,
                      getTournamentResultsFilename(session.name),
                    );
                  }}
                  className="inline-flex min-h-10 items-center rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-bold text-[var(--ru-color-text)] transition hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
                >
                  {t("Скачать CSV")}
                </button>
                {winner && (
                  <div
                    data-testid="tournament-winner"
                    className="rounded-xl bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm"
                  >
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--ru-color-success)]">
                      {t("Победитель")}
                    </span>
                    <strong className="text-[var(--ru-color-success)]">
                      {winner.name}
                    </strong>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 divide-y divide-[var(--ru-color-border)]">
              {resultParticipants.map((player) => {
                const investment = player.entries.reduce(
                  (total, entry) => total + entry.amount,
                  0,
                );
                const hasIcmPayout = icmPayoutByParticipant.has(player.id);
                const payout = hasIcmPayout
                  ? (icmPayoutByParticipant.get(player.id) ?? 0)
                  : player.finishPlace === null
                    ? null
                    : (payoutByPlace.get(player.finishPlace) ?? 0);
                const rebuyCount = getParticipantRebuyCount(player);
                const hasAddon = participantHasAddon(player);

                return (
                  <div
                    key={player.id}
                    data-testid="tournament-result-row"
                    className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 py-3"
                  >
                    <span className="text-xs font-bold text-[var(--ru-color-text-muted)]">
                      {hasIcmPayout
                        ? "ICM"
                        : player.finishPlace === null
                          ? "—"
                          : `${player.finishPlace} место`}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--ru-color-text)]">
                        {player.name}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[var(--ru-color-text-muted)]">
                        {t("Внесено:")} {formatNumber(investment)} ·{" "}
                        {t("Ребаи:")} {rebuyCount} · {t("Аддон:")}{" "}
                        {t(hasAddon ? "да" : "нет")}
                      </p>
                      {player.finishPlace === null && !hasIcmPayout && (
                        <p className="mt-0.5 text-[10px] font-semibold text-[var(--ru-color-warning)]">
                          {t("Место не определено")}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] text-[var(--ru-color-text-muted)]">
                        {t("Выигрыш")}
                      </span>
                      <strong className="text-sm tabular-nums text-[var(--ru-color-text)]">
                        {payout === null ? "—" : formatNumber(payout)}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasUnassignedResults && (
              <p className="mt-3 rounded-lg bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-text-muted)]">
                {t(
                  "Турнир завершён досрочно. Места оставшихся игроков не определены, поэтому выплаты им не рассчитаны.",
                )}
              </p>
            )}
          </section>
        )}

        {(pendingUndoEvent?.type === "participant-registered" ||
          pendingUndoEvent?.type === "rebuy-purchased" ||
          pendingUndoEvent?.type === "addon-purchased" ||
          pendingUndoEvent?.type === "tournament-started" ||
          pendingUndoEvent?.type === "tournament-completed" ||
          pendingUndoEvent?.type === "tournament-renamed" ||
          pendingUndoEvent?.type === "participant-renamed" ||
          pendingUndoEvent?.type === "participant-stack-updated" ||
          pendingUndoEvent?.type === "participant-reinstated" ||
          pendingUndoEvent?.type === "participant-eliminated" ||
          pendingUndoEvent?.type === "timer-paused" ||
          pendingUndoEvent?.type === "timer-resumed" ||
          pendingUndoEvent?.type === "timer-level-changed" ||
          pendingUndoEvent?.type === "timer-adjusted") && (
          <AppDialog
            dialogRole="alertdialog"
            title={t(getUndoConfirmationTitle(pendingUndoEvent))}
            description={t(
              getUndoConfirmationDescription(pendingUndoEvent, session.name),
            )}
            confirmLabel={t(getUndoConfirmationLabel(pendingUndoEvent))}
            cancelLabel={t("Оставить как есть")}
            onCancel={() => setUndoEventConfirmation(null)}
            onConfirm={() => {
              const didUndo = undoTournamentEvent(
                session.id,
                pendingUndoEvent.id,
              );
              if (didUndo && pendingUndoEvent.type === "tournament-started") {
                setUndoEventConfirmation(null);
                router.push(
                  `/tournaments/new?draft=${encodeURIComponent(session.id)}`,
                );
                return;
              }
              setMessage(
                didUndo
                  ? t(getUndoSuccessMessage(pendingUndoEvent))
                  : t(
                      "Это действие уже нельзя отменить в текущем состоянии турнира.",
                    ),
              );
              setUndoEventConfirmation(null);
            }}
          />
        )}

        {finishDialog && (
          <AppDialog
            title={t("Завершить турнир?")}
            description={t(
              "Можно вернуться к игре, приостановить турнир и выйти в меню или перейти к расчёту ICM. При переходе к калькулятору данные сохраняются, а таймер останавливается.",
            )}
            confirmLabel=""
            cancelLabel={undefined}
            onCancel={() => setFinishDialog(false)}
            onConfirm={() => setFinishDialog(false)}
            wide
            actions={[
              {
                label: t("Вернуться в игру"),
                variant: "secondary",
                onClick: () => setFinishDialog(false),
              },
              {
                label: t("Пауза и выйти в меню турниров"),
                variant: "secondary",
                onClick: pauseAndExit,
              },
              {
                label: t("Рассчитать выигрыш по ICM"),
                variant: "primary",
                onClick: openIcmCalculator,
              },
            ]}
          />
        )}

        {participantActionConfirmation && (
          <AppDialog
            dialogRole="alertdialog"
            title={t(
              participantActionConfirmation.type === "eliminate"
                ? "Подтвердить выбытие игрока?"
                : participantActionConfirmation.type === "reinstate"
                  ? "Вернуть игрока в игру?"
                  : participantActionConfirmation.type === "rebuy"
                    ? "Подтвердить ребай?"
                    : "Подтвердить аддон?",
            )}
            description={t(
              participantActionConfirmation.type === "eliminate"
                ? `Игрок «${participantActionConfirmation.participantName}» будет отмечен как выбывший, а его оставшийся стек поровну распределится между остальными активными игроками. Если это последнее выбытие из двух оставшихся игроков, весь стек перейдёт победителю, а турнир завершится автоматически. Для операции должны быть известны стеки всех активных игроков.`
                : participantActionConfirmation.type === "reinstate"
                  ? `Игрок «${participantActionConfirmation.participantName}» вернётся в игру. Места уже выбывших участников будут пересчитаны.`
                  : participantActionConfirmation.type === "rebuy"
                    ? `Записать ребай игроку «${participantActionConfirmation.participantName}»? Взнос будет добавлен в журнал турнира и призовой фонд.`
                    : `Записать аддон игроку «${participantActionConfirmation.participantName}»? Взнос будет добавлен в журнал турнира и призовой фонд.`,
            )}
            confirmLabel={t(
              participantActionConfirmation.type === "eliminate"
                ? "Подтвердить выбытие"
                : participantActionConfirmation.type === "reinstate"
                  ? "Вернуть в игру"
                  : participantActionConfirmation.type === "rebuy"
                    ? "Записать ребай"
                    : "Записать аддон",
            )}
            cancelLabel={t("Отмена")}
            danger={participantActionConfirmation.type === "eliminate"}
            onCancel={() => setParticipantActionConfirmation(null)}
            onConfirm={confirmParticipantAction}
          />
        )}

        {!isTvMode && (
          <div className="hidden lg:block">
            <Footer />
          </div>
        )}
      </main>
    </div>
  );
}
