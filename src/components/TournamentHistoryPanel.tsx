"use client";

import { useState } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import {
  canUndoTournamentEvent,
  getTournamentEventPresentation,
} from "@/lib/tournamentEventPresentation";
import type { TournamentEvent, TournamentSession } from "@/types/tournament";

function getUndoAriaLabel(event: TournamentEvent): string {
  switch (event.type) {
    case "participant-registered":
      return `Отменить позднюю регистрацию ${event.participantName ?? "игрока"}`;
    case "rebuy-purchased":
      return `Отменить покупку ребая ${event.participantName ?? "игрока"}`;
    case "addon-purchased":
      return `Отменить покупку аддона ${event.participantName ?? "игрока"}`;
    case "tournament-started":
      return "Отменить запуск турнира";
    case "tournament-completed":
      return "Отменить завершение турнира";
    case "tournament-renamed":
      return `Отменить переименование турнира ${event.name}`;
    case "participant-renamed":
      return `Отменить переименование игрока ${event.name}`;
    case "participant-stack-updated":
      return `Отменить изменение стека ${event.participantName}`;
    case "participant-reinstated":
      return `Отменить возвращение игрока ${event.participantName ?? "игрока"}`;
    case "participant-eliminated":
      return `Отменить выбытие игрока ${event.participantName ?? "игрока"}`;
    case "timer-paused":
      return "Отменить паузу таймера";
    case "timer-resumed":
      return "Отменить возобновление таймера";
    case "timer-level-changed":
      return "Отменить переход уровня таймера";
    case "timer-adjusted":
      return "Отменить корректировку времени";
    default:
      return "Отменить действие";
  }
}

function getUndoButtonLabel(event: TournamentEvent): string {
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
    default:
      return "Отменить действие";
  }
}

function formatEventDate(timestamp: number, language: AppLanguage): string {
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

interface TournamentHistoryPanelProps {
  session: TournamentSession;
  onUndo?: (eventId: string) => void;
  showUndoActions?: boolean;
  disableUndoActions?: boolean;
}

export default function TournamentHistoryPanel({
  session,
  onUndo,
  showUndoActions = true,
  disableUndoActions = false,
}: TournamentHistoryPanelProps) {
  const { t, language } = useLanguage();
  const [isExpanded, setIsExpanded] = useState(false);
  const [visibleCount, setVisibleCount] = useState(12);
  const orderedEvents = [...session.events].reverse();
  const visibleEvents = orderedEvents.slice(0, visibleCount);
  const undoneEventIds = new Set(
    session.events.flatMap((event) =>
      "undoesEventId" in event && event.undoesEventId
        ? [event.undoesEventId]
        : [],
    ),
  );

  return (
    <section
      data-testid="tournament-history-panel"
      className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]"
    >
      <button
        type="button"
        data-testid="tournament-history-toggle"
        aria-expanded={isExpanded}
        aria-controls="tournament-event-history"
        onClick={() => setIsExpanded((current) => !current)}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-[var(--ru-color-surface-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
      >
        <span className="min-w-0">
          <span className="block font-bold text-[var(--ru-color-text)]">
            {t("История операций")}
          </span>
          <span className="mt-0.5 block text-xs text-[var(--ru-color-text-muted)]">
            {t(`${session.events.length} записей · новые сверху`)}
          </span>
        </span>
        <span className="shrink-0 text-xs font-semibold text-[var(--ru-color-accent)]">
          {t(isExpanded ? "Скрыть" : "Показать")}
        </span>
      </button>

      {isExpanded && (
        <div
          id="tournament-event-history"
          data-testid="tournament-event-history"
          className="border-t border-[var(--ru-color-border)] px-3 py-2 sm:px-4"
        >
          {visibleEvents.length === 0 ? (
            <p className="py-4 text-sm text-[var(--ru-color-text-muted)]">
              {t("Операций пока нет.")}
            </p>
          ) : (
            <ol className="divide-y divide-[var(--ru-color-border)]">
              {visibleEvents.map((event) => {
                const presentation = getTournamentEventPresentation(
                  event,
                  session,
                  language,
                );
                const isUndone = undoneEventIds.has(event.id);
                const canUndo = canUndoTournamentEvent(session, event);

                return (
                  <li
                    key={event.id}
                    data-testid="tournament-history-event"
                    data-event-type={event.type}
                    data-event-target-name={
                      "participantName" in event
                        ? event.participantName
                        : undefined
                    }
                    data-undone={isUndone ? "true" : "false"}
                    data-can-undo={canUndo ? "true" : "false"}
                    className="min-w-0 py-3"
                  >
                    <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-[var(--ru-color-text)]">
                          {t(presentation.title)}
                        </p>
                        <p className="mt-0.5 break-words text-xs leading-5 text-[var(--ru-color-text-muted)]">
                          {t(presentation.details)}
                        </p>
                        {event.actor && (
                          <p className="mt-1 break-words text-[11px] leading-4 text-[var(--ru-color-text-subtle)]">
                            {t("Кто:")} {t(event.actor.actorName)}
                            {event.actor.deviceLabel && (
                              <>
                                {" · "}
                                {t("Устройство:")} {t(event.actor.deviceLabel)}
                              </>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-col sm:items-end">
                        <time
                          dateTime={new Date(event.occurredAt).toISOString()}
                          className="text-[11px] tabular-nums text-[var(--ru-color-text-subtle)]"
                        >
                          {formatEventDate(event.occurredAt, language)}
                        </time>
                        {isUndone && (
                          <span
                            data-testid="tournament-event-undone"
                            className="rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ru-color-text-muted)]"
                          >
                            {t("Отменено")}
                          </span>
                        )}
                      </div>
                    </div>
                    {(event.type === "participant-registered" ||
                      event.type === "rebuy-purchased" ||
                      event.type === "addon-purchased" ||
                      event.type === "tournament-started" ||
                      event.type === "tournament-completed" ||
                      event.type === "tournament-renamed" ||
                      event.type === "participant-renamed" ||
                      event.type === "participant-stack-updated" ||
                      event.type === "participant-reinstated" ||
                      event.type === "participant-eliminated" ||
                      event.type === "timer-paused" ||
                      event.type === "timer-resumed" ||
                      event.type === "timer-level-changed" ||
                      event.type === "timer-adjusted") &&
                      showUndoActions &&
                      !disableUndoActions &&
                      onUndo &&
                      canUndo && (
                        <div className="mt-2">
                          <button
                            type="button"
                            aria-label={t(getUndoAriaLabel(event))}
                            onClick={() => onUndo(event.id)}
                            className="min-h-9 rounded-lg border border-[var(--ru-color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--ru-color-text)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
                          >
                            {t(getUndoButtonLabel(event))}
                          </button>
                        </div>
                      )}
                  </li>
                );
              })}
            </ol>
          )}

          {visibleCount < orderedEvents.length && (
            <button
              type="button"
              onClick={() =>
                setVisibleCount(
                  (count) => count + Math.min(12, orderedEvents.length - count),
                )
              }
              className="my-2 min-h-10 rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text)] hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)]"
            >
              {t(
                `Показать ещё ${Math.min(12, orderedEvents.length - visibleCount)}`,
              )}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
