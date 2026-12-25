import type { TournamentEvent, TournamentSession } from "@/types/tournament";

const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 0,
});

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatTimerTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getParticipantName(
  session: TournamentSession,
  participantId: string,
  snapshot?: string,
): string {
  return (
    snapshot ??
    session.participants.find((participant) => participant.id === participantId)
      ?.name ??
    "Игрок"
  );
}

function getRowLabel(session: TournamentSession, rowIndex: number): string {
  const row = session.settings.blindStructure.rows[rowIndex];
  if (!row) return `строка ${rowIndex + 1}`;
  return row.isBreak ? "перерыв" : `уровень ${row.levelNum}`;
}

export interface TournamentEventPresentation {
  title: string;
  details: string;
}

export function getTournamentEventPresentation(
  event: TournamentEvent,
  session: TournamentSession,
): TournamentEventPresentation {
  switch (event.type) {
    case "participant-registered":
      return {
        title: "Регистрация игрока",
        details: getParticipantName(
          session,
          event.participantId,
          event.participantName,
        ),
      };
    case "participant-removed":
      return {
        title: "Удаление участника из черновика",
        details: event.participantName,
      };
    case "participant-renamed":
      return {
        title: "Переименование участника",
        details: `${event.previousName} → ${event.name}`,
      };
    case "rebuy-purchased":
    case "addon-purchased": {
      const participant = session.participants.find(
        (item) => item.id === event.participantId,
      );
      const entry = participant?.entries.find(
        (item) => item.id === event.entryId,
      );
      const amount = event.amount ?? entry?.amount;
      const chips = event.chips ?? entry?.chips;
      const details = [
        getParticipantName(
          session,
          event.participantId,
          event.participantName,
        ),
        amount === undefined ? null : `взнос ${formatNumber(amount)}`,
        chips === undefined ? null : `+${formatNumber(chips)} фишек`,
        event.levelNumber === null ? null : `уровень ${event.levelNumber}`,
      ].filter((item): item is string => item !== null);

      return {
        title:
            event.type === "rebuy-purchased" ? "Покупка ребая" : "Покупка аддона",
        details: details.join(" · "),
      };
    }
    case "participant-eliminated":
      return {
        title: "Выбытие игрока",
        details: [
          getParticipantName(
          session,
          event.participantId,
          event.participantName,
        ),
          `уровень ${event.levelNumber}`,
          event.finishPlace === null
            ? "место не определено"
            : `${formatNumber(event.finishPlace)} место`,
        ].join(" · "),
      };
    case "participant-reinstated":
      return {
        title: "Возвращение игрока в игру",
        details: getParticipantName(
          session,
          event.participantId,
          event.participantName,
        ),
      };
    case "participant-stack-updated":
      return {
        title: event.undoesEventId
            ? "Отмена изменения стека"
            : "Изменён стек игрока",
        details: `${event.participantName}: ${event.previousStack === null ? "не указан" : formatNumber(event.previousStack)} → ${formatNumber(event.stack)} фишек`,
      };
    case "timer-paused":
      return {
        title: "Таймер приостановлен",
        details: `${getRowLabel(session, event.rowIndex)} · осталось ${formatTimerTime(event.secondsRemaining)}`,
      };
    case "timer-resumed":
      return {
        title: "Таймер возобновлён",
        details: `${getRowLabel(session, event.rowIndex)} · осталось ${formatTimerTime(event.secondsRemaining)}`,
      };
    case "timer-level-changed": {
      const sourceLabels = {
        automatic: "автоматически",
        manual: "вручную",
        next: "оператором · следующий уровень",
        previous: "оператором · предыдущий уровень",
        remote: "с пульта",
      } satisfies Record<typeof event.source, string>;

      return {
        title: "Смена уровня таймера",
        details: `${getRowLabel(session, event.previousRowIndex)} → ${getRowLabel(session, event.rowIndex)} · ${formatTimerTime(event.previousSecondsRemaining)} → ${formatTimerTime(event.secondsRemaining)} · ${sourceLabels[event.source]}`,
      };
    }
    case "timer-adjusted":
      return {
        title: "Корректировка времени",
        details: `${getRowLabel(session, event.rowIndex)} · ${formatTimerTime(event.previousSecondsRemaining)} → ${formatTimerTime(event.secondsRemaining)}`,
      };
    case "timer-finished":
      return {
        title: "Структура блайндов завершена",
        details: getRowLabel(session, event.rowIndex),
      };
    case "tournament-renamed":
      return {
        title: "Переименование турнира",
        details: `${event.previousName || "Без названия"} → ${event.name || "Без названия"}`,
      };
    case "tournament-started":
      return {
        title: "Турнир запущен",
        details: session.name,
      };
    case "tournament-completed": {
      const methodLabels = {
        manual: "вручную",
        "last-player": "после выбытия предпоследнего игрока",
        icm: "по соглашению ICM",
      };
      return {
        title: "Турнир завершён",
        details: event.method
          ? methodLabels[event.method]
          : "способ завершения не указан",
      };
    }
    default: {
      const exhaustiveEvent: never = event;
      return exhaustiveEvent;
    }
  }
}

export function canUndoTournamentEvent(
  session: TournamentSession,
  event: TournamentEvent,
): boolean {
  if (
    session.status !== "running" ||
    event.type !== "participant-stack-updated" ||
    event.undoesEventId ||
    event.previousStack === null ||
    !Number.isSafeInteger(event.previousStack) ||
    event.previousStack < 0
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (
    eventIndex < 0 ||
    session.events.some(
      (item) =>
        item.type === "participant-stack-updated" &&
        item.undoesEventId === event.id,
    )
  ) {
    return false;
  }

  const participant = session.participants.find(
    (item) => item.id === event.participantId,
  );
  if (
    !participant ||
    participant.status !== "active" ||
    participant.currentStack !== event.stack
  ) {
    return false;
  }

  const hasLaterParticipantOperation = session.events
    .slice(eventIndex + 1)
    .some(
      (item) =>
        "participantId" in item && item.participantId === event.participantId,
    );

  return !hasLaterParticipantOperation;
}
