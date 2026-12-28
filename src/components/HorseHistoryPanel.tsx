"use client";

import { HORSE_DISCIPLINES } from "@/db/horseMode";
import { useLanguage } from "@/i18n/LanguageProvider";
import type {
  HorseDisciplineStats,
  HorseTournamentHistoryEntry,
} from "@/types/horse";

interface HorseHistoryPanelProps {
  history: HorseTournamentHistoryEntry[];
  currentStats: HorseDisciplineStats;
  isTournamentFinished: boolean;
}

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU").format(
    value,
  );
}

function formatDuration(durationMs: number, language: "ru" | "en"): string {
  const totalMinutes = Math.floor(Math.max(0, durationMs) / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (language === "en") {
    if (hours === 0 && minutes === 0) return "less than a minute";
    if (hours === 0) return `${minutes} min`;
    return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
  }
  if (hours === 0 && minutes === 0) return "меньше минуты";
  if (hours === 0) return `${minutes} мин`;
  return minutes === 0 ? `${hours} ч` : `${hours} ч ${minutes} мин`;
}

function formatDate(timestamp: number, language: "ru" | "en"): string {
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

export default function HorseHistoryPanel({
  history,
  currentStats,
  isTournamentFinished,
}: HorseHistoryPanelProps) {
  const { t, language } = useLanguage();
  const totals = HORSE_DISCIPLINES.map((discipline) =>
    history.reduce(
      (total, entry) => ({
        hands: total.hands + entry.disciplineStats[discipline.id].hands,
        completedRuns:
          total.completedRuns +
          entry.disciplineStats[discipline.id].completedRuns,
      }),
      { hands: 0, completedRuns: 0 },
    ),
  );
  const totalHands = history.reduce(
    (total, entry) => total + entry.totalHands,
    0,
  );
  const totalRuns = totals.reduce(
    (total, stat) => total + stat.completedRuns,
    0,
  );
  const currentTotalHands = HORSE_DISCIPLINES.reduce(
    (total, discipline) => total + currentStats[discipline.id].hands,
    0,
  );

  return (
    <section className="horse-panel horse-history-panel">
      <div className="mb-5">
        <h2 className="horse-section-title">
          {t("История и статистика H.O.R.S.E.")}
        </h2>
        <p className="horse-muted mt-1 text-xs">
          {t(
            "В сводке и истории отображаются последние 20 полностью завершённых\n          турниров, сохранённых в этом браузере.",
          )}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="horse-stat-card rounded-xl p-4">
          <p className="horse-stat-label text-[10px] font-bold uppercase tracking-wider">
            {t("Турниров в истории")}
          </p>
          <p
            data-testid="horse-history-count"
            className="mt-1 text-2xl font-black tabular-nums text-gray-900 navy:text-slate-100"
          >
            {history.length}
          </p>
        </div>
        <div className="horse-stat-card rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-600 navy:text-violet-300">
            {t("Всего раздач")}
          </p>
          <p
            data-testid="horse-history-total-hands"
            className="mt-1 text-2xl font-black tabular-nums text-gray-900 navy:text-slate-100"
          >
            {formatNumber(totalHands, language)}
          </p>
        </div>
        <div className="horse-stat-card rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-600 navy:text-violet-300">
            {t("Завершено отрезков")}
          </p>
          <p
            data-testid="horse-history-total-runs"
            className="mt-1 text-2xl font-black tabular-nums text-gray-900 navy:text-slate-100"
          >
            {formatNumber(totalRuns, language)}
          </p>
        </div>
      </div>

      <div className="mt-6">
        <h3 className="horse-subsection-title mb-3">
          {t("Статистика по дисциплинам")}
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {HORSE_DISCIPLINES.map((discipline, index) => {
            const stat = totals[index];
            return (
              <div
                key={discipline.id}
                className="horse-discipline-stat rounded-xl border p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="horse-stat-letter flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black">
                    {discipline.letter}
                  </span>
                  <p className="horse-discipline-stat-name min-w-0 text-xs font-bold">
                    {discipline.name}
                  </p>
                </div>
                <p className="horse-discipline-stat-total mt-3 text-lg font-black tabular-nums">
                  {formatNumber(stat.hands, language)}
                  <span className="ml-1 text-[10px] font-semibold text-gray-400">
                    {t("раздач")}
                  </span>
                </p>
                <p className="text-[10px] text-gray-500 navy:text-slate-400">
                  {t("Завершено отрезков:")}{" "}
                  {formatNumber(stat.completedRuns, language)}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {currentTotalHands > 0 && !isTournamentFinished && (
        <div className="horse-current-history-note mt-4 rounded-xl border border-dashed p-3">
          <p className="text-xs font-bold text-gray-700 navy:text-slate-200">
            {t("Текущий незавершённый турнир")}
          </p>
          <p className="mt-1 text-xs text-gray-500 navy:text-slate-400">
            {t("Уже отмечено раздач:")}{" "}
            {formatNumber(currentTotalHands, language)}.{" "}
            {t(
              "Они попадут в историю только после полного завершения турнира.",
            )}
          </p>
        </div>
      )}

      <div className="mt-6">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-600 navy:text-slate-300">
          {t("Последние завершённые турниры")}
        </h3>
        {history.length === 0 ? (
          <p className="horse-empty-state rounded-xl px-4 py-6 text-center text-sm">
            {t(
              "Пока нет завершённых турниров. Первый результат появится здесь после\n            прохождения всей структуры.",
            )}
          </p>
        ) : (
          <div className="space-y-2">
            {history.slice(0, 10).map((entry) => (
              <details
                key={entry.id}
                data-testid="horse-history-entry"
                className="horse-history-entry group rounded-xl border"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="horse-history-entry-title text-sm font-bold">
                      {entry.presetName}
                    </p>
                    <p className="horse-muted mt-1 text-xs">
                      {formatDate(entry.completedAt, language)} ·{" "}
                      {entry.playersCountAtStart} {t("игроков")} ·{" "}
                      {formatDuration(entry.durationMs, language)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="horse-history-entry-total text-sm font-black tabular-nums">
                      {formatNumber(entry.totalHands, language)} {t("раздач")}
                    </p>
                    <p className="text-[10px] text-gray-400">
                      {entry.smallBetLevels.length} {t("уровней ставок")}
                    </p>
                  </div>
                </summary>
                <div className="horse-history-entry-detail border-t px-3 py-3">
                  <div className="horse-history-discipline-grid grid gap-2 sm:grid-cols-5">
                    {HORSE_DISCIPLINES.map((discipline) => {
                      const stat = entry.disciplineStats[discipline.id];
                      return (
                        <div
                          key={discipline.id}
                          className="horse-history-discipline rounded-lg p-2"
                        >
                          <p className="text-[10px] font-bold">
                            {discipline.letter} · {discipline.name}
                          </p>
                          <p className="mt-1 text-xs font-black tabular-nums text-gray-900 navy:text-slate-100">
                            {formatNumber(stat.hands, language)} {t("раздач")}
                          </p>
                          <p className="text-[10px] text-gray-500 navy:text-slate-400">
                            {formatNumber(stat.completedRuns, language)}{" "}
                            {t("отрезков")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[10px] text-gray-400 navy:text-slate-500">
                    {t("Начало:")} {formatDate(entry.startedAt, language)} ·{" "}
                    {t("Полных кругов на уровень:")} {entry.cyclesPerBlindLevel}
                  </p>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
