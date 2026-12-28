import type { AppLanguage } from "@/i18n/translations";
import { getTournamentRemainingSeconds } from "@/lib/tournamentTimer";
import type { TournamentEvent, TournamentSession } from "@/types/tournament";

function formatNumber(value: number, language: AppLanguage = "ru"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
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
  language: AppLanguage = "ru",
): string {
  return (
    snapshot ??
    session.participants.find((participant) => participant.id === participantId)
      ?.name ??
    (language === "en" ? "Player" : "Игрок")
  );
}

function getRowLabel(
  session: TournamentSession,
  rowIndex: number,
  language: AppLanguage = "ru",
): string {
  const row = session.settings.blindStructure.rows[rowIndex];
  if (!row) {
    return language === "en" ? `row ${rowIndex + 1}` : `строка ${rowIndex + 1}`;
  }
  if (row.isBreak) return language === "en" ? "break" : "перерыв";
  return language === "en"
    ? `level ${row.levelNum}`
    : `уровень ${row.levelNum}`;
}

export interface TournamentEventPresentation {
  title: string;
  details: string;
}

export function getTournamentEventPresentation(
  event: TournamentEvent,
  session: TournamentSession,
  language: AppLanguage = "ru",
): TournamentEventPresentation {
  switch (event.type) {
    case "participant-registered":
      return {
        title:
          event.registrationSource === "late"
            ? "Поздняя регистрация игрока"
            : "Регистрация игрока",
        details: [
          getParticipantName(
            session,
            event.participantId,
            event.participantName,
            language,
          ),
          event.amount === undefined
            ? null
            : `взнос ${formatNumber(event.amount, language)}`,
          event.chips === undefined
            ? null
            : `+${formatNumber(event.chips, language)} фишек`,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    case "participant-registration-undone":
      return {
        title: "Отмена поздней регистрации игрока",
        details: [
          event.participantName,
          `возврат взноса ${formatNumber(event.amount, language)}`,
          `−${formatNumber(event.chips, language)} фишек`,
        ].join(" · "),
      };
    case "participant-removed":
      return {
        title: "Удаление участника из черновика",
        details: event.participantName,
      };
    case "participant-removal-undone":
      return {
        title: "Восстановление участника из черновика",
        details: event.participantName,
      };
    case "participant-renamed":
      return {
        title: "Переименование участника",
        details: `${event.previousName} → ${event.name}`,
      };
    case "participant-rename-undone":
      return {
        title: "Отмена переименования участника",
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
          language,
        ),
        amount === undefined ? null : `взнос ${formatNumber(amount, language)}`,
        chips === undefined ? null : `+${formatNumber(chips, language)} фишек`,
        event.levelNumber === null ? null : `уровень ${event.levelNumber}`,
      ].filter((item): item is string => item !== null);

      return {
        title:
          event.type === "rebuy-purchased" ? "Покупка ребая" : "Покупка аддона",
        details: details.join(" · "),
      };
    }
    case "entry-purchase-undone":
      return {
        title:
          event.kind === "rebuy"
            ? "Отмена покупки ребая"
            : "Отмена покупки аддона",
        details: [
          event.participantName,
          `возврат взноса ${formatNumber(event.amount, language)}`,
          `−${formatNumber(event.chips, language)} фишек`,
          event.levelNumber === null ? null : `уровень ${event.levelNumber}`,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    case "participant-eliminated":
      return {
        title: "Выбытие игрока",
        details: [
          getParticipantName(
            session,
            event.participantId,
            event.participantName,
            language,
          ),
          `уровень ${event.levelNumber}`,
          event.finishPlace === null
            ? "место не определено"
            : `${formatNumber(event.finishPlace, language)} место`,
          event.stackChanges?.length
            ? `распределение стеков: ${formatStackChanges(event.stackChanges, language)}`
            : null,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    case "participant-elimination-undone":
      return {
        title: "Отмена выбытия игрока",
        details: [
          event.participantName,
          `восстановлено ${formatNumber(event.finishPlace, language)} место`,
          `уровень ${event.levelNumber}`,
          event.stackChanges?.length
            ? `восстановление стеков: ${formatStackChanges(event.stackChanges, language)}`
            : null,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    case "participant-reinstated":
      return {
        title: "Возвращение игрока в игру",
        details: [
          getParticipantName(
            session,
            event.participantId,
            event.participantName,
          ),
          event.previousFinishPlace === undefined
            ? null
            : event.previousFinishPlace === null
              ? "прежнее место не определено"
              : `прежнее место ${formatNumber(event.previousFinishPlace, language)}`,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    case "participant-reinstatement-undone":
      return {
        title: "Отмена возвращения игрока",
        details: [
          event.participantName,
          event.previousFinishPlace === null
            ? "восстановлено без определённого места"
            : `восстановлено ${formatNumber(event.previousFinishPlace, language)} место`,
          event.shiftedPlacements.length > 0
            ? `восстановлено мест: ${event.shiftedPlacements.length}`
            : null,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    case "participant-stack-updated":
      return {
        title: event.undoesEventId
          ? "Отмена изменения стека"
          : "Изменён стек игрока",
        details: event.stackChanges?.length
          ? formatStackChanges(event.stackChanges, language)
          : `${event.participantName}: ${event.previousStack === null ? "не указан" : formatNumber(event.previousStack, language)} → ${formatNumber(event.stack, language)} фишек`,
      };
    case "timer-paused":
      return {
        title: event.undoesEventId
          ? "Отмена возобновления таймера"
          : "Таймер приостановлен",
        details: `${getRowLabel(session, event.rowIndex, language)} · осталось ${formatTimerTime(event.secondsRemaining)}`,
      };
    case "timer-resumed":
      return {
        title: event.undoesEventId
          ? "Отмена паузы таймера"
          : "Таймер возобновлён",
        details: `${getRowLabel(session, event.rowIndex, language)} · осталось ${formatTimerTime(event.secondsRemaining)}`,
      };
    case "timer-level-changed": {
      const sourceLabels = {
        automatic: language === "en" ? "automatically" : "автоматически",
        manual: language === "en" ? "manually" : "вручную",
        next:
          language === "en"
            ? "by operator · next level"
            : "оператором · следующий уровень",
        previous:
          language === "en"
            ? "by operator · previous level"
            : "оператором · предыдущий уровень",
        remote: language === "en" ? "via remote control" : "с пульта",
      } satisfies Record<typeof event.source, string>;

      return {
        title: event.undoesEventId
          ? "Отмена перехода уровня таймера"
          : "Смена уровня таймера",
        details: `${getRowLabel(session, event.previousRowIndex, language)} → ${getRowLabel(session, event.rowIndex, language)} · ${formatTimerTime(event.previousSecondsRemaining)} → ${formatTimerTime(event.secondsRemaining)} · ${sourceLabels[event.source]}`,
      };
    }
    case "timer-adjusted":
      return {
        title: event.undoesEventId
          ? "Отмена корректировки времени"
          : "Корректировка времени",
        details: `${getRowLabel(session, event.rowIndex, language)} · ${formatTimerTime(event.previousSecondsRemaining)} → ${formatTimerTime(event.secondsRemaining)}`,
      };
    case "timer-finished":
      return {
        title: "Структура блайндов завершена",
        details: getRowLabel(session, event.rowIndex, language),
      };
    case "tournament-renamed":
      return {
        title: "Переименование турнира",
        details: `${event.previousName || "Без названия"} → ${event.name || "Без названия"}`,
      };
    case "tournament-rename-undone":
      return {
        title: "Отмена переименования турнира",
        details: `${event.previousName || "Без названия"} → ${event.name || "Без названия"}`,
      };
    case "tournament-started":
      return {
        title: "Турнир запущен",
        details: session.name,
      };
    case "tournament-start-undone":
      return {
        title: "Отмена запуска турнира",
        details: "Турнир возвращён в черновик",
      };
    case "tournament-completed": {
      const methodLabels = {
        manual: language === "en" ? "manually" : "вручную",
        "last-player":
          language === "en"
            ? "after the penultimate player was eliminated"
            : "после выбытия предпоследнего игрока",
        icm: language === "en" ? "by ICM agreement" : "по соглашению ICM",
      };
      const stackChanges = event.stackChanges?.length
        ? `Стеки перед ICM: ${event.stackChanges
            .map(
              (change) =>
                `${change.participantName} ${formatNumber(change.previousStack, language)} → ${formatNumber(change.stack, language)}`,
            )
            .join("; ")}`
        : null;
      return {
        title: "Турнир завершён",
        details: [
          event.method
            ? methodLabels[event.method]
            : "способ завершения не указан",
          stackChanges,
        ]
          .filter((item): item is string => item !== null)
          .join(" · "),
      };
    }
    case "tournament-completion-undone":
      return {
        title: "Отмена завершения турнира",
        details:
          event.method === "icm"
            ? "Сделка по ICM отменена; состав, стеки и таймер восстановлены"
            : event.method === "last-player"
              ? "Последнее выбытие отменено; участники, места, стеки и таймер восстановлены"
              : "Турнир возвращён к состоянию до ручного завершения",
      };
    default: {
      const exhaustiveEvent: never = event;
      return exhaustiveEvent;
    }
  }
}

function hasExistingCompensation(
  session: TournamentSession,
  eventId: string,
): boolean {
  return session.events.some(
    (item) => "undoesEventId" in item && item.undoesEventId === eventId,
  );
}

export function canRestoreDraftParticipantRemoval(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-removed" }>,
): boolean {
  const participant = event.participantSnapshot;
  const entry = participant?.entries[0];
  if (
    session.status !== "draft" ||
    !participant ||
    event.participantIndex === undefined ||
    !Number.isSafeInteger(event.participantIndex) ||
    event.participantIndex < 0 ||
    event.participantIndex > session.participants.length ||
    participant.id !== event.participantId ||
    participant.name !== event.participantName ||
    participant.status !== "active" ||
    participant.eliminatedAtLevel !== null ||
    participant.finishPlace !== null ||
    participant.entries.length !== 1 ||
    !entry ||
    entry.kind !== "buy-in" ||
    entry.levelNumber !== null ||
    (participant.currentStack !== undefined &&
      participant.currentStack !== entry.chips) ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (
    eventIndex < 0 ||
    session.participants.some((item) => item.id === event.participantId)
  ) {
    return false;
  }

  return !session.events.slice(eventIndex + 1).some((item) => {
    if (item.type === "participant-removed") {
      return !hasExistingCompensation(session, item.id);
    }
    return (
      "participantId" in item && item.participantId === event.participantId
    );
  });
}

function canUndoTournamentStart(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "tournament-started" }>,
  now: number,
): boolean {
  return (
    session.startedAt === event.occurredAt &&
    session.timer.currentRowIndex === 0 &&
    !session.timer.isPaused &&
    session.events.at(-1)?.id === event.id &&
    !hasExistingCompensation(session, event.id) &&
    getTournamentRemainingSeconds(
      session.timer.secondsRemaining,
      session.timer.updatedAt,
      now,
    ) > 0
  );
}

function canUndoTournamentRename(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "tournament-renamed" }>,
): boolean {
  if (
    !event.previousName.trim() ||
    !event.name.trim() ||
    event.previousName === event.name ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0 || session.name !== event.name) return false;

  return !session.events
    .slice(eventIndex + 1)
    .some((item) => item.type === "tournament-renamed");
}
function canUndoParticipantRename(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-renamed" }>,
): boolean {
  if (
    !event.previousName.trim() ||
    !event.name.trim() ||
    event.previousName === event.name ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const participant = session.participants.find(
    (item) => item.id === event.participantId,
  );
  if (!participant || participant.name !== event.name) return false;

  return !session.events
    .slice(eventIndex + 1)
    .some(
      (item) =>
        "participantId" in item && item.participantId === event.participantId,
    );
}
function formatStackChanges(
  changes: Array<{
    participantName: string;
    previousStack: number;
    stack: number;
  }>,
  language: AppLanguage = "ru",
): string {
  return changes
    .map(
      (change) =>
        `${change.participantName}: ${formatNumber(change.previousStack, language)} → ${formatNumber(change.stack, language)}`,
    )
    .join(" · ");
}

function eventTouchesParticipants(
  event: TournamentEvent,
  participantIds: Set<string>,
): boolean {
  if ("participantId" in event && participantIds.has(event.participantId)) {
    return true;
  }
  return (
    "stackChanges" in event &&
    Boolean(
      event.stackChanges?.some((change) =>
        participantIds.has(change.participantId),
      ),
    )
  );
}

function hasLaterOperationOnParticipants(
  session: TournamentSession,
  eventIndex: number,
  participantIds: Set<string>,
): boolean {
  return session.events
    .slice(eventIndex + 1)
    .some((item) => eventTouchesParticipants(item, participantIds));
}

function canUndoLateRegistration(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-registered" }>,
): boolean {
  if (
    event.registrationSource !== "late" ||
    !event.entryId ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const participant = session.participants.find(
    (item) => item.id === event.participantId,
  );
  const entry = participant?.entries.find((item) => item.id === event.entryId);
  if (
    !participant ||
    participant.status !== "active" ||
    participant.name !== event.participantName ||
    participant.registeredAt !== event.occurredAt ||
    participant.entries.length !== 1 ||
    !entry ||
    entry.kind !== "buy-in" ||
    entry.levelNumber !== null ||
    entry.createdAt !== event.occurredAt ||
    !Number.isSafeInteger(entry.amount) ||
    entry.amount < 0 ||
    !Number.isSafeInteger(entry.chips) ||
    entry.chips <= 0 ||
    participant.currentStack !== entry.chips ||
    (event.amount !== undefined && event.amount !== entry.amount) ||
    (event.chips !== undefined && event.chips !== entry.chips) ||
    session.participants.filter((item) => item.status === "active").length <= 2
  ) {
    return false;
  }

  const laterEvents = session.events.slice(eventIndex + 1);
  const hasLaterPlacementOperation = laterEvents.some(
    (item) =>
      item.type === "participant-registered" ||
      item.type === "participant-registration-undone" ||
      item.type === "participant-eliminated" ||
      item.type === "participant-elimination-undone" ||
      item.type === "participant-reinstated" ||
      item.type === "participant-reinstatement-undone",
  );
  if (hasLaterPlacementOperation) return false;

  return !hasLaterOperationOnParticipants(
    session,
    eventIndex,
    new Set([participant.id]),
  );
}

function canUndoEntryPurchase(
  session: TournamentSession,
  event: Extract<
    TournamentEvent,
    { type: "rebuy-purchased" | "addon-purchased" }
  >,
): boolean {
  if (hasExistingCompensation(session, event.id)) return false;

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const participant = session.participants.find(
    (item) => item.id === event.participantId,
  );
  const entry = participant?.entries.find((item) => item.id === event.entryId);
  const expectedKind = event.type === "rebuy-purchased" ? "rebuy" : "addon";
  const amount = event.amount ?? entry?.amount;
  const chips = event.chips ?? entry?.chips;

  if (
    !participant ||
    participant.status !== "active" ||
    !entry ||
    entry.kind !== expectedKind ||
    participant.entries.at(-1)?.id !== entry.id ||
    entry.createdAt !== event.occurredAt ||
    entry.levelNumber !== event.levelNumber ||
    amount === undefined ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    chips === undefined ||
    !Number.isSafeInteger(chips) ||
    chips <= 0 ||
    (event.amount !== undefined && event.amount !== entry.amount) ||
    (event.chips !== undefined && event.chips !== entry.chips) ||
    (participant.currentStack !== undefined &&
      (!Number.isSafeInteger(participant.currentStack) ||
        participant.currentStack < chips))
  ) {
    return false;
  }

  return !hasLaterOperationOnParticipants(
    session,
    eventIndex,
    new Set([participant.id]),
  );
}

function canUndoStackCorrection(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-stack-updated" }>,
): boolean {
  if (
    event.undoesEventId ||
    event.previousStack === null ||
    !Number.isSafeInteger(event.previousStack) ||
    event.previousStack < 0 ||
    !Number.isSafeInteger(event.stack) ||
    event.stack < 0
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0 || hasExistingCompensation(session, event.id)) {
    return false;
  }

  const affectedParticipantIds = new Set([event.participantId]);
  if (event.stackChanges) {
    if (event.stackChanges.length === 0) return false;
    const snapshots = new Set<string>();
    const targetSnapshot = event.stackChanges.find(
      (change) => change.participantId === event.participantId,
    );
    if (
      !targetSnapshot ||
      targetSnapshot.previousStack !== event.previousStack ||
      targetSnapshot.stack !== event.stack
    ) {
      return false;
    }

    for (const change of event.stackChanges) {
      if (
        snapshots.has(change.participantId) ||
        !Number.isSafeInteger(change.previousStack) ||
        change.previousStack < 0 ||
        !Number.isSafeInteger(change.stack) ||
        change.stack < 0
      ) {
        return false;
      }
      snapshots.add(change.participantId);
      affectedParticipantIds.add(change.participantId);
      const participant = session.participants.find(
        (item) => item.id === change.participantId,
      );
      if (
        !participant ||
        participant.status !== "active" ||
        participant.currentStack !== change.stack
      ) {
        return false;
      }
    }
  } else {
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
  }

  return !hasLaterOperationOnParticipants(
    session,
    eventIndex,
    affectedParticipantIds,
  );
}

function canUndoReinstatement(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-reinstated" }>,
): boolean {
  if (
    event.previousEliminatedAtLevel === undefined ||
    event.previousFinishPlace === undefined ||
    !event.shiftedPlacements ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const participant = session.participants.find(
    (item) => item.id === event.participantId,
  );
  if (
    !participant ||
    participant.status !== "active" ||
    participant.eliminatedAtLevel !== null ||
    participant.finishPlace !== null
  ) {
    return false;
  }

  const affectedParticipantIds = new Set([event.participantId]);
  for (const snapshot of event.shiftedPlacements) {
    if (
      snapshot.participantId === event.participantId ||
      affectedParticipantIds.has(snapshot.participantId) ||
      event.previousFinishPlace === null ||
      snapshot.finishPlace >= event.previousFinishPlace
    ) {
      return false;
    }
    affectedParticipantIds.add(snapshot.participantId);

    const shiftedParticipant = session.participants.find(
      (item) => item.id === snapshot.participantId,
    );
    if (
      !shiftedParticipant ||
      shiftedParticipant.status !== "eliminated" ||
      shiftedParticipant.finishPlace !== snapshot.finishPlace + 1
    ) {
      return false;
    }
  }

  if (
    event.previousFinishPlace === null &&
    event.shiftedPlacements.length > 0
  ) {
    return false;
  }

  const previousFinishPlace = event.previousFinishPlace;
  if (previousFinishPlace === undefined) return false;

  const expectedShiftedIds = new Set(
    session.participants
      .filter(
        (item) =>
          item.id !== event.participantId &&
          item.status === "eliminated" &&
          item.finishPlace !== null &&
          previousFinishPlace !== null &&
          item.finishPlace <= previousFinishPlace,
      )
      .map((item) => item.id),
  );
  if (
    expectedShiftedIds.size !== event.shiftedPlacements.length ||
    [...expectedShiftedIds].some((id) => !affectedParticipantIds.has(id))
  ) {
    return false;
  }

  const hasLaterParticipantOperation = session.events
    .slice(eventIndex + 1)
    .some(
      (item) =>
        "participantId" in item &&
        affectedParticipantIds.has(item.participantId),
    );

  return !hasLaterParticipantOperation;
}

function canUndoElimination(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "participant-eliminated" }>,
): boolean {
  if (
    event.finishPlace === null ||
    !Number.isSafeInteger(event.finishPlace) ||
    event.finishPlace < 1 ||
    !Number.isSafeInteger(event.levelNumber) ||
    event.levelNumber < 1 ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const participant = session.participants.find(
    (item) => item.id === event.participantId,
  );
  if (
    !participant ||
    participant.status !== "eliminated" ||
    participant.eliminatedAtLevel !== event.levelNumber ||
    participant.finishPlace !== event.finishPlace
  ) {
    return false;
  }

  const laterEvents = session.events.slice(eventIndex + 1);
  const hasLaterPlacementOperation = laterEvents.some(
    (item) =>
      item.type === "participant-registered" ||
      item.type === "participant-eliminated" ||
      item.type === "participant-reinstated" ||
      item.type === "participant-reinstatement-undone" ||
      item.type === "participant-elimination-undone",
  );
  const affectedParticipantIds = new Set([event.participantId]);
  if (event.stackChanges) {
    if (event.stackChanges.length === 0) return false;
    const snapshots = new Set<string>();
    const targetSnapshot = event.stackChanges.find(
      (change) => change.participantId === event.participantId,
    );
    if (!targetSnapshot || targetSnapshot.stack !== 0) return false;

    for (const change of event.stackChanges) {
      if (
        snapshots.has(change.participantId) ||
        !Number.isSafeInteger(change.previousStack) ||
        change.previousStack < 0 ||
        !Number.isSafeInteger(change.stack) ||
        change.stack < 0
      ) {
        return false;
      }
      snapshots.add(change.participantId);
      affectedParticipantIds.add(change.participantId);
      const changedParticipant = session.participants.find(
        (item) => item.id === change.participantId,
      );
      if (
        !changedParticipant ||
        changedParticipant.currentStack !== change.stack ||
        (change.participantId === event.participantId
          ? changedParticipant.status !== "eliminated"
          : changedParticipant.status !== "active")
      ) {
        return false;
      }
    }
  }

  const hasLaterStackOrParticipantOperation = hasLaterOperationOnParticipants(
    session,
    eventIndex,
    affectedParticipantIds,
  );

  return !hasLaterPlacementOperation && !hasLaterStackOrParticipantOperation;
}

function canUndoTimerToggle(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "timer-paused" | "timer-resumed" }>,
  now: number,
): boolean {
  if (
    event.source !== "manual" ||
    event.undoesEventId ||
    hasExistingCompensation(session, event.id) ||
    !Number.isSafeInteger(event.rowIndex) ||
    event.rowIndex < 0 ||
    event.rowIndex >= session.settings.blindStructure.rows.length ||
    !Number.isSafeInteger(event.secondsRemaining) ||
    event.secondsRemaining <= 0 ||
    session.timer.currentRowIndex !== event.rowIndex ||
    session.timer.secondsRemaining !== event.secondsRemaining ||
    session.timer.updatedAt !== event.occurredAt
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const timerEventTypes = new Set([
    "timer-paused",
    "timer-resumed",
    "timer-level-changed",
    "timer-adjusted",
    "timer-finished",
  ]);
  if (
    session.events
      .slice(eventIndex + 1)
      .some((item) => timerEventTypes.has(item.type))
  ) {
    return false;
  }

  if (event.type === "timer-paused") {
    return session.timer.isPaused;
  }

  if (session.timer.isPaused) return false;
  const elapsedMilliseconds = now - event.occurredAt;
  if (elapsedMilliseconds < 0) return false;
  const elapsedSeconds = Math.floor(elapsedMilliseconds / 1000);
  return elapsedSeconds < event.secondsRemaining;
}
function canUndoTimerOperation(
  session: TournamentSession,
  event: Extract<
    TournamentEvent,
    { type: "timer-level-changed" | "timer-adjusted" }
  >,
): boolean {
  if (
    !session.timer.isPaused ||
    ("undoesEventId" in event && event.undoesEventId) ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const eventIndex = session.events.findIndex((item) => item.id === event.id);
  if (eventIndex < 0) return false;

  const rowCount = session.settings.blindStructure.rows.length;
  const isValidRowIndex = (index: number) =>
    Number.isSafeInteger(index) && index >= 0 && index < rowCount;

  if (event.type === "timer-level-changed") {
    if (
      (event.source !== "manual" &&
        event.source !== "next" &&
        event.source !== "previous") ||
      !isValidRowIndex(event.previousRowIndex) ||
      !isValidRowIndex(event.rowIndex) ||
      event.previousRowIndex === event.rowIndex ||
      !Number.isSafeInteger(event.previousSecondsRemaining) ||
      event.previousSecondsRemaining < 0 ||
      !Number.isSafeInteger(event.secondsRemaining) ||
      event.secondsRemaining < 0 ||
      session.timer.currentRowIndex !== event.rowIndex ||
      session.timer.secondsRemaining !== event.secondsRemaining
    ) {
      return false;
    }
  } else if (
    !isValidRowIndex(event.rowIndex) ||
    !Number.isSafeInteger(event.previousSecondsRemaining) ||
    event.previousSecondsRemaining < 0 ||
    !Number.isSafeInteger(event.secondsRemaining) ||
    event.secondsRemaining < 0 ||
    session.timer.currentRowIndex !== event.rowIndex ||
    session.timer.secondsRemaining !== event.secondsRemaining
  ) {
    return false;
  }

  const timerEventTypes = new Set([
    "timer-paused",
    "timer-resumed",
    "timer-level-changed",
    "timer-adjusted",
    "timer-finished",
  ]);

  return !session.events
    .slice(eventIndex + 1)
    .some((item) => timerEventTypes.has(item.type));
}

function canUndoTournamentCompletion(
  session: TournamentSession,
  event: Extract<TournamentEvent, { type: "tournament-completed" }>,
): boolean {
  const snapshot = event.completionSnapshot;
  if (
    (event.method !== "manual" &&
      event.method !== "icm" &&
      event.method !== "last-player") ||
    session.status !== "completed" ||
    session.completedAt !== event.occurredAt ||
    session.events.at(-1)?.id !== event.id ||
    !snapshot?.timer ||
    !Array.isArray(snapshot.participants) ||
    snapshot.participants.length === 0 ||
    snapshot.participants.length !== session.participants.length ||
    !Number.isSafeInteger(snapshot.timer.currentRowIndex) ||
    snapshot.timer.currentRowIndex < 0 ||
    snapshot.timer.currentRowIndex >=
      session.settings.blindStructure.rows.length ||
    !Number.isSafeInteger(snapshot.timer.secondsRemaining) ||
    snapshot.timer.secondsRemaining < 0 ||
    typeof snapshot.timer.isPaused !== "boolean" ||
    !Number.isSafeInteger(snapshot.timer.updatedAt) ||
    hasExistingCompensation(session, event.id)
  ) {
    return false;
  }

  const snapshotParticipantIds = snapshot.participants.map(
    (participant) => participant.id,
  );
  if (
    snapshotParticipantIds.some((id) => !id) ||
    new Set(snapshotParticipantIds).size !== snapshotParticipantIds.length ||
    !session.participants.every((participant) =>
      snapshotParticipantIds.includes(participant.id),
    ) ||
    snapshot.participants.some(
      (participant) => !Array.isArray(participant.entries),
    )
  ) {
    return false;
  }

  if (event.method === "icm") {
    return (
      session.icmSettlement?.type === "icm" &&
      session.icmSettlement.settledAt === event.occurredAt
    );
  }

  if (event.method === "last-player") {
    const eventIndex = session.events.findIndex((item) => item.id === event.id);
    const eliminationEvent = session.events[eventIndex - 1];
    if (
      eliminationEvent?.type !== "participant-eliminated" ||
      eliminationEvent.occurredAt !== event.occurredAt ||
      eliminationEvent.finishPlace !== 2 ||
      !eliminationEvent.stackChanges?.length ||
      !canUndoElimination(session, eliminationEvent)
    ) {
      return false;
    }

    const activeSnapshotParticipants = snapshot.participants.filter(
      (participant) => participant.status === "active",
    );
    const eliminatedSnapshot = snapshot.participants.find(
      (participant) => participant.id === eliminationEvent.participantId,
    );
    const winnerSnapshot = activeSnapshotParticipants.find(
      (participant) => participant.id !== eliminationEvent.participantId,
    );
    const currentWinner = winnerSnapshot
      ? session.participants.find(
          (participant) => participant.id === winnerSnapshot.id,
        )
      : undefined;
    if (
      activeSnapshotParticipants.length !== 2 ||
      !eliminatedSnapshot ||
      eliminatedSnapshot.status !== "active" ||
      !winnerSnapshot ||
      winnerSnapshot.finishPlace !== null ||
      !currentWinner ||
      currentWinner.status !== "active" ||
      currentWinner.finishPlace !== 1 ||
      activeSnapshotParticipants.some(
        (participant) => participant.finishPlace !== null,
      )
    ) {
      return false;
    }

    if (eliminationEvent.stackChanges) {
      const snapshotStacks = new Map(
        snapshot.participants.map((participant) => [
          participant.id,
          participant.currentStack,
        ]),
      );
      if (
        eliminationEvent.stackChanges.some(
          (change) =>
            snapshotStacks.get(change.participantId) !== change.previousStack,
        )
      ) {
        return false;
      }
    }

    return true;
  }

  return true;
}

export function canUndoTournamentEvent(
  session: TournamentSession,
  event: TournamentEvent,
  now = Date.now(),
): boolean {
  if (event.type === "tournament-completed") {
    return canUndoTournamentCompletion(session, event);
  }
  if (session.status !== "running") return false;
  if (event.type === "tournament-started") {
    return canUndoTournamentStart(session, event, now);
  }
  if (event.type === "tournament-renamed") {
    return canUndoTournamentRename(session, event);
  }
  if (event.type === "participant-renamed") {
    return canUndoParticipantRename(session, event);
  }
  if (event.type === "participant-registered") {
    return canUndoLateRegistration(session, event);
  }
  if (event.type === "rebuy-purchased" || event.type === "addon-purchased") {
    return canUndoEntryPurchase(session, event);
  }
  if (event.type === "participant-stack-updated") {
    return canUndoStackCorrection(session, event);
  }
  if (event.type === "participant-reinstated") {
    return canUndoReinstatement(session, event);
  }
  if (event.type === "participant-eliminated") {
    return canUndoElimination(session, event);
  }
  if (event.type === "timer-paused" || event.type === "timer-resumed") {
    return canUndoTimerToggle(session, event, now);
  }
  if (event.type === "timer-level-changed" || event.type === "timer-adjusted") {
    return canUndoTimerOperation(session, event);
  }
  return false;
}
