"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import { getTournamentEventPresentation } from "@/lib/tournamentEventPresentation";
import {
  calculateTournamentChipTotal,
  calculateTournamentPrizePool,
} from "@/lib/tournamentModel";
import { calculatePayoutAmounts } from "@/lib/tournamentPayouts";
import { useTournamentStore } from "@/store/useTournamentStore";
import type {
  TournamentEvent,
  TournamentParticipant,
  TournamentSession,
} from "@/types/tournament";

function formatNumberWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatMoneyWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDateWithLocale(
  value: number | null,
  language: AppLanguage,
): string {
  if (value === null) return "—";
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "ru-RU", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

function formatDurationWithLocale(
  startAt: number | null,
  endAt: number | null,
  language: AppLanguage,
): string {
  if (startAt === null || endAt === null) return "—";

  const totalMinutes = Math.floor(Math.max(0, endAt - startAt) / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];

  if (days > 0) parts.push(language === "en" ? `${days} d` : `${days} д`);
  if (hours > 0) parts.push(language === "en" ? `${hours} h` : `${hours} ч`);
  if (minutes > 0 || parts.length === 0) {
    parts.push(language === "en" ? `${minutes} min` : `${minutes} мин.`);
  }

  return parts.join(" ");
}

function getCompletionBlindLabel(
  session: TournamentSession,
  language: AppLanguage,
): string {
  if (session.status !== "completed") return "—";

  const rows = session.settings.blindStructure.rows;
  const currentRowIndex = session.timer.currentRowIndex;
  const currentRow = rows[currentRowIndex];

  if (!currentRow) return language === "en" ? "Not recorded" : "Не записан";

  const formatBlindValues = (row: (typeof rows)[number]) => {
    if (typeof row.sb !== "number" || typeof row.bb !== "number") {
      return language === "en" ? "Blinds not recorded" : "Блайнды не записаны";
    }

    const ante =
      typeof row.ante === "number" && row.ante > 0
        ? language === "en"
          ? ` · ante ${formatNumberWithLocale(row.ante, language)}`
          : ` · анте ${formatNumberWithLocale(row.ante, language)}`
        : "";

    return `${formatNumberWithLocale(row.sb, language)}/${formatNumberWithLocale(row.bb, language)}${ante}`;
  };

  if (currentRow.isBreak) {
    const previousLevel = rows
      .slice(0, currentRowIndex)
      .reverse()
      .find((row) => !row.isBreak);

    if (previousLevel) {
      return [
        language === "en"
          ? `Break after level ${String(previousLevel.levelNum)}`
          : `Перерыв после уровня ${String(previousLevel.levelNum)}`,
        formatBlindValues(previousLevel),
      ].join(" · ");
    }

    if (currentRow.labelText === "Перерыв") {
      return language === "en" ? "Break" : "Перерыв";
    }
    return currentRow.labelText || (language === "en" ? "Break" : "Перерыв");
  }

  return [
    language === "en"
      ? `Level ${String(currentRow.levelNum)}`
      : `Уровень ${String(currentRow.levelNum)}`,
    formatBlindValues(currentRow),
  ].join(" · ");
}

type BlindRowStatusValue =
  | "not-started"
  | "played"
  | "break-passed"
  | "not-reached"
  | "current"
  | "current-break"
  | "completion"
  | "unknown";

function getBlindRowStatus(
  session: TournamentSession,
  row: TournamentSession["settings"]["blindStructure"]["rows"][number],
  rowIndex: number,
): { value: BlindRowStatusValue; label: string } {
  if (session.status === "draft") {
    return { value: "not-started", label: "Не начат" };
  }

  const currentRowIndex = session.timer.currentRowIndex;
  const currentRow = session.settings.blindStructure.rows[currentRowIndex];

  if (!currentRow) {
    return { value: "unknown", label: "Не записан" };
  }

  if (rowIndex > currentRowIndex) {
    return { value: "not-reached", label: "Не достигнут" };
  }

  if (rowIndex < currentRowIndex) {
    return row.isBreak
      ? { value: "break-passed", label: "Пройден" }
      : { value: "played", label: "Сыгран" };
  }

  if (session.status === "completed") {
    return { value: "completion", label: "Завершение турнира" };
  }

  return row.isBreak
    ? { value: "current-break", label: "Текущий перерыв" }
    : { value: "current", label: "Текущий" };
}

function getParticipantInvestment(participant: TournamentParticipant): number {
  return participant.entries.reduce((total, entry) => total + entry.amount, 0);
}

function getEntryLabel(
  kind: TournamentParticipant["entries"][number]["kind"],
): string {
  switch (kind) {
    case "buy-in":
      return "Бай-ин";
    case "rebuy":
      return "Ребай";
    case "addon":
      return "Аддон";
  }
}

function getStatusLabel(session: TournamentSession): string {
  if (session.status === "draft") return "Черновик";
  if (session.status === "completed") return "Завершён";
  return session.timer.isPaused ? "На паузе" : "Проводится";
}

function getParticipantResult(
  participant: TournamentParticipant,
  payoutByPlace: Map<number, number>,
  icmPayouts: Map<string, number>,
): number | null {
  if (icmPayouts.has(participant.id)) {
    return icmPayouts.get(participant.id) ?? 0;
  }
  if (participant.finishPlace === null) return null;
  return payoutByPlace.get(participant.finishPlace) ?? 0;
}

function getEventSourceLabel(event: TournamentEvent): string {
  if (event.actor?.source === "app") return "Приложение";
  if (event.actor?.source === "remote") return "Мобильный пульт";
  if (event.actor?.source === "system") return "Система";

  const legacySource = "source" in event ? event.source : undefined;
  if (legacySource === "remote") return "Мобильный пульт · старая запись";
  if (legacySource === "automatic") return "Система";
  if (
    legacySource === "manual" ||
    legacySource === "next" ||
    legacySource === "previous"
  ) {
    return "Приложение · старая запись";
  }
  return "Источник не записан";
}

function getEventActorName(event: TournamentEvent): string {
  if (event.actor?.actorName) return event.actor.actorName;
  const legacySource = "source" in event ? event.source : undefined;
  if (legacySource === "remote") return "Оператор пульта · имя не записано";
  if (legacySource === "automatic") return "Система";
  return "Не записано · старая запись";
}

function getEventUndoTarget(event: TournamentEvent): string | null {
  return "undoesEventId" in event ? (event.undoesEventId ?? null) : null;
}

function getEntryCount(
  participant: TournamentParticipant,
  kind: TournamentParticipant["entries"][number]["kind"],
): number {
  return participant.entries.filter((entry) => entry.kind === kind).length;
}

function ReportContent() {
  const { t, language } = useLanguage();
  const formatNumber = (value: number) =>
    formatNumberWithLocale(value, language);
  const formatMoney = (value: number) => formatMoneyWithLocale(value, language);
  const formatDate = (value: number | null) =>
    formatDateWithLocale(value, language);
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("id") ?? "";
  const hasHydrated = useTournamentStore((state) => state._hasHydrated);
  const session = useTournamentStore((state) =>
    state.sessions.find((item) => item.id === sessionId),
  );

  useEffect(() => {
    if (!session) return;
    const previousTitle = document.title;
    document.title = [session.name, t("— отчёт турнира")].join("");
    return () => {
      document.title = previousTitle;
    };
  }, [session, t]);

  const participants = useMemo(
    () =>
      session
        ? [...session.participants].sort(
            (left, right) =>
              (left.finishPlace ?? Number.MAX_SAFE_INTEGER) -
                (right.finishPlace ?? Number.MAX_SAFE_INTEGER) ||
              left.registeredAt - right.registeredAt,
          )
        : [],
    [session],
  );
  const prizePool = session
    ? calculateTournamentPrizePool(session.participants)
    : 0;
  const chipsIssued = session
    ? calculateTournamentChipTotal(session.participants)
    : 0;
  const allStacksKnown = participants.every((participant) =>
    Number.isSafeInteger(participant.currentStack),
  );
  const currentStackTotal = allStacksKnown
    ? participants.reduce(
        (total, participant) => total + (participant.currentStack ?? 0),
        0,
      )
    : null;
  const payoutAmounts = session
    ? calculatePayoutAmounts(prizePool, session.settings.payouts.rows)
    : [];
  const payoutByPlace = new Map<number, number>(
    session?.settings.payouts.rows.map(
      (row, index) => [row.place, payoutAmounts[index] ?? 0] as const,
    ) ?? [],
  );
  const icmPayouts = new Map<string, number>(
    session?.icmSettlement?.payouts.map((payout) => [
      payout.participantId,
      payout.amount,
    ]) ?? [],
  );
  const icmStacks = new Map<string, number>(
    session?.icmSettlement?.stacks?.map((item) => [
      item.participantId,
      item.stack,
    ]) ?? [],
  );
  const entries = useMemo(
    () =>
      session
        ? session.participants
            .flatMap((participant) =>
              participant.entries.map((entry, index) => ({
                participant,
                entry,
                index,
              })),
            )
            .sort(
              (left, right) =>
                left.entry.createdAt - right.entry.createdAt ||
                left.index - right.index,
            )
        : [],
    [session],
  );
  const eventRows = useMemo(
    () =>
      session
        ? session.events
            .map((event, index) => ({ event, index }))
            .sort(
              (left, right) =>
                left.event.occurredAt - right.event.occurredAt ||
                left.index - right.index,
            )
        : [],
    [session],
  );
  const compensationByEventId = new Map<string, TournamentEvent>();
  for (const { event } of eventRows) {
    const targetId = getEventUndoTarget(event);
    if (targetId) compensationByEventId.set(targetId, event);
  }

  if (!hasHydrated) {
    return (
      <main className="min-h-[70vh] p-6">
        <p className="mx-auto max-w-5xl text-sm text-slate-600">
          {t("Загружаем отчёт турнира…")}
        </p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="min-h-[70vh] p-6">
        <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900">
          <h1 className="text-xl font-bold">{t("Отчёт турнира недоступен")}</h1>
          <p className="mt-2 text-sm text-slate-600">
            {t(
              "Не удалось найти сохранённую сессию в локальном хранилище этого браузера.",
            )}
          </p>
          <Link
            href="/tournaments"
            className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
          >
            {t("К списку турниров")}
          </Link>
        </section>
      </main>
    );
  }

  const activeCount = session.participants.filter(
    (participant) => participant.status === "active",
  ).length;
  const eliminatedCount = session.participants.length - activeCount;
  const eventCount = session.events.length;
  const blindRows = session.settings.blindStructure.rows;
  const tournamentDuration = formatDurationWithLocale(
    session.startedAt,
    session.completedAt ?? (session.status === "running" ? Date.now() : null),
    language,
  );
  const completionBlindLabel = t(getCompletionBlindLabel(session, language));
  const totalInvested = participants.reduce(
    (total, participant) => total + getParticipantInvestment(participant),
    0,
  );

  return (
    <main
      data-testid="tournament-report-page"
      className="tournament-report-page min-h-screen bg-slate-50 px-3 py-6 text-slate-900 md:px-6 md:py-8"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        <div className="tournament-report-screen-only flex flex-wrap items-center justify-between gap-3">
          <Link
            href={{
              pathname: "/tournaments/session",
              query: { id: session.id },
            }}
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-500"
          >
            {t("К турниру")}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <p className="max-w-md text-xs text-slate-500">
              {t(
                "Для PDF откроется окно печати браузера. Выберите «Сохранить как PDF».",
              )}
            </p>
            <button
              type="button"
              data-testid="tournament-report-print"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500"
            >
              {t("Сохранить в PDF / печать")}
            </button>
          </div>
        </div>

        <header className="report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
            {t("TWOSEVENCALL · турнирный менеджер")}
          </p>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-3xl font-black tracking-tight md:text-4xl">
                {t("Отчёт турнира")}
              </h1>
              <p className="mt-2 break-words text-xl font-bold">
                {session.name}
              </p>
            </div>
            <span className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold">
              {t(getStatusLabel(session))}
            </span>
          </div>
          <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="report-muted text-xs">{t("Создан")}</p>
              <p className="mt-1 font-semibold">
                {formatDate(session.createdAt)}
              </p>
            </div>
            <div>
              <p className="report-muted text-xs">{t("Запущен")}</p>
              <p className="mt-1 font-semibold">
                {formatDate(session.startedAt)}
              </p>
            </div>
            <div>
              <p className="report-muted text-xs">{t("Завершён")}</p>
              <p className="mt-1 font-semibold">
                {formatDate(session.completedAt)}
              </p>
            </div>
            <div>
              <p className="report-muted text-xs">{t("ID турнира")}</p>
              <p className="mt-1 break-all font-mono text-xs font-semibold">
                {session.id}
              </p>
            </div>
          </div>
        </header>

        <section className="report-section report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">{t("Сводка турнира")}</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Участников", formatNumber(session.participants.length)],
              ["Осталось в игре", formatNumber(activeCount)],
              ["Выбыло", formatNumber(eliminatedCount)],
              ["Записей в истории", formatNumber(eventCount)],
              ["Продолжительность", tournamentDuration],
              ["Завершён на уровне", completionBlindLabel],
              ["Призовой фонд", formatMoney(prizePool)],
              ["Всего внесено", formatMoney(totalInvested)],
              ["Фишек выдано", formatNumber(chipsIssued)],
              [
                "Сумма текущих стеков",
                currentStackTotal === null
                  ? t("Есть неизвестные стеки")
                  : formatNumber(currentStackTotal),
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <p className="report-muted text-xs">{t(label)}</p>
                <p className="mt-1 break-words text-lg font-black tabular-nums">
                  {value}
                </p>
              </div>
            ))}
          </div>
          {currentStackTotal !== null && currentStackTotal !== chipsIssued && (
            <p className="report-muted mt-3 text-xs">
              {t(
                "Внимание: сумма записанных стеков отличается от количества фишек по журналу взносов. Это может быть следствием неполных данных старой сессии; отчёт показывает сохранённые значения без исправления истории.",
              )}
            </p>
          )}
        </section>

        <section
          data-testid="tournament-report-participants"
          className="report-section report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6"
        >
          <h2 className="text-lg font-black">{t("Участники и результаты")}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-[760px] text-left text-xs">
              <thead>
                <tr>
                  <th>{t("Место")}</th>
                  <th>{t("Игрок")}</th>
                  <th>{t("Статус")}</th>
                  <th>{t("Стек")}</th>
                  <th>{t("Бай-ины")}</th>
                  <th>{t("Ребаи")}</th>
                  <th>{t("Аддоны")}</th>
                  <th>{t("Внесено")}</th>
                  <th>{t("Выигрыш")}</th>
                  <th>{t("Итог")}</th>
                </tr>
              </thead>
              <tbody>
                {participants.map((participant) => {
                  const investment = getParticipantInvestment(participant);
                  const payout = getParticipantResult(
                    participant,
                    payoutByPlace,
                    icmPayouts,
                  );
                  const result = payout === null ? null : payout - investment;
                  const stack =
                    icmStacks.get(participant.id) ?? participant.currentStack;
                  const isIcmParticipant = icmPayouts.has(participant.id);
                  const place = isIcmParticipant
                    ? "ICM"
                    : (participant.finishPlace?.toString() ?? "—");
                  const status = isIcmParticipant
                    ? t("Сделка ICM")
                    : participant.status === "active"
                      ? t("В игре")
                      : t("Выбыл");
                  const netResult =
                    result === null
                      ? "—"
                      : [result >= 0 ? "+" : "", formatMoney(result)].join("");

                  return (
                    <tr key={participant.id}>
                      <td className="font-semibold">{place}</td>
                      <td className="font-semibold">{participant.name}</td>
                      <td>{status}</td>
                      <td className="tabular-nums">
                        {typeof stack === "number"
                          ? formatNumber(stack)
                          : t("Не указан")}
                      </td>
                      <td>{getEntryCount(participant, "buy-in")}</td>
                      <td>{getEntryCount(participant, "rebuy")}</td>
                      <td>{getEntryCount(participant, "addon")}</td>
                      <td className="tabular-nums">
                        {formatMoney(investment)}
                      </td>
                      <td className="tabular-nums">
                        {payout === null ? "—" : formatMoney(payout)}
                      </td>
                      <td className="tabular-nums">{netResult}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section
          data-testid="tournament-report-financial-ledger"
          className="report-section report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6"
        >
          <h2 className="text-lg font-black">{t("Финансовый журнал")}</h2>
          <p className="report-muted mt-1 text-xs">
            {t(
              "Каждая запись бай-ина, ребая и аддона приведена отдельно. Суммы берутся из неизменяемого журнала взносов.",
            )}
          </p>
          {entries.length === 0 ? (
            <p className="report-muted mt-4 text-sm">
              {t("Финансовых записей нет.")}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-[620px] text-left text-xs">
                <thead>
                  <tr>
                    <th>{t("Дата и время")}</th>
                    <th>{t("Игрок")}</th>
                    <th>{t("Операция")}</th>
                    <th>{t("Уровень")}</th>
                    <th>{t("Сумма")}</th>
                    <th>{t("Фишки")}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map(({ participant, entry }) => (
                    <tr key={entry.id}>
                      <td>{formatDate(entry.createdAt)}</td>
                      <td className="font-semibold">{participant.name}</td>
                      <td>{t(getEntryLabel(entry.kind))}</td>
                      <td>
                        {entry.levelNumber === null ? "—" : entry.levelNumber}
                      </td>
                      <td className="tabular-nums">
                        {formatMoney(entry.amount)}
                      </td>
                      <td className="tabular-nums">
                        {formatNumber(entry.chips)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={4}>{t("Итого")}</th>
                    <th>{formatMoney(totalInvested)}</th>
                    <th>{formatNumber(chipsIssued)}</th>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="report-section report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="text-lg font-black">{t("Структура турнира")}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-[620px] text-left text-xs">
              <thead>
                <tr>
                  <th>{t("Этап")}</th>
                  <th>{t("Малый блайнд")}</th>
                  <th>{t("Большой блайнд")}</th>
                  <th>{t("Анте")}</th>
                  <th>{t("Длительность")}</th>
                  <th>{t("Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {blindRows.map((row, index) => {
                  const status = getBlindRowStatus(session, row, index);

                  return (
                    <tr
                      key={[index, row.labelText].join("-")}
                      data-testid="tournament-report-blind-row"
                      data-blind-status={status.value}
                    >
                      <td className="font-semibold">
                        {t(
                          row.isBreak
                            ? row.labelText || "Перерыв"
                            : `Уровень ${String(row.levelNum)}`,
                        )}
                      </td>
                      <td>
                        {row.isBreak ? "—" : formatNumber(row.sb as number)}
                      </td>
                      <td>
                        {row.isBreak ? "—" : formatNumber(row.bb as number)}
                      </td>
                      <td>
                        {row.isBreak ? "—" : formatNumber(row.ante as number)}
                      </td>
                      <td>
                        {formatNumber(row.duration)} {t("мин.")}
                      </td>
                      <td className="font-semibold">{t(status.label)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3 className="mt-5 text-sm font-bold">{t("Сетка выплат")}</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="min-w-[360px] text-left text-xs">
              <thead>
                <tr>
                  <th>{t("Место")}</th>
                  <th>{t("Доля")}</th>
                  <th>{t("Сумма")}</th>
                </tr>
              </thead>
              <tbody>
                {session.settings.payouts.rows.map((row, index) => (
                  <tr key={row.place}>
                    <td>{row.place}</td>
                    <td>{formatNumber(row.percentage)}%</td>
                    <td>{formatMoney(payoutAmounts[index] ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {session.icmSettlement && (
          <section className="report-section report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <h2 className="text-lg font-black">{t("Сделка по ICM")}</h2>
            <p className="report-muted mt-1 text-xs">
              {t("Сохранена")} {formatDate(session.icmSettlement.settledAt)}
              {" · "}
              {t("распределено")}
              {formatMoney(session.icmSettlement.totalPayout)}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-[420px] text-left text-xs">
                <thead>
                  <tr>
                    <th>{t("Игрок")}</th>
                    <th>{t("Стек для расчёта")}</th>
                    <th>{t("Выплата")}</th>
                  </tr>
                </thead>
                <tbody>
                  {session.icmSettlement.payouts.map((payout) => {
                    const participant = session.participants.find(
                      (item) => item.id === payout.participantId,
                    );
                    return (
                      <tr key={payout.participantId}>
                        <td className="font-semibold">
                          {participant?.name ?? t("Игрок")}
                        </td>
                        <td>
                          {icmStacks.has(payout.participantId)
                            ? formatNumber(
                                icmStacks.get(payout.participantId) ?? 0,
                              )
                            : t("В старой записи не сохранён")}
                        </td>
                        <td>{formatMoney(payout.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section
          data-testid="tournament-report-operation-history"
          className="report-card rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-black">{t("История операций")}</h2>
              <p className="report-muted mt-1 text-xs">
                {t("Полная хронология без ограничения количества записей")}
                {" · "}
                {eventRows.length} {t("событий")}
              </p>
            </div>
            <p className="report-muted text-xs">
              {t("Сначала ранние события")}
            </p>
          </div>
          {eventRows.length === 0 ? (
            <p className="report-muted mt-4 text-sm">
              {t("Записей в истории нет.")}
            </p>
          ) : (
            <ol className="mt-4 divide-y divide-slate-200">
              {eventRows.map(({ event, index }) => {
                const presentation = getTournamentEventPresentation(
                  event,
                  session,
                  language,
                );
                const compensation = compensationByEventId.get(event.id);
                const undoTarget = getEventUndoTarget(event);
                const compensatedEvent = undoTarget
                  ? session.events.find((item) => item.id === undoTarget)
                  : undefined;
                const compensationDate = compensatedEvent
                  ? formatDate(compensatedEvent.occurredAt)
                  : t("неизвестной даты");

                return (
                  <li
                    key={event.id}
                    data-testid="tournament-report-event"
                    data-event-type={event.type}
                    className="report-history-item flex min-w-0 flex-col gap-1 py-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <h3 className="text-sm font-bold">
                        {formatNumber(index + 1)}. {t(presentation.title)}
                      </h3>
                      <time className="report-muted text-[11px] tabular-nums">
                        {formatDate(event.occurredAt)}
                      </time>
                    </div>
                    <p className="break-words text-xs leading-5 text-slate-700">
                      {t(presentation.details)}
                    </p>
                    <div
                      data-testid="tournament-report-event-attribution"
                      className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600"
                    >
                      <span>
                        <strong>{t("Кто:")}</strong>{" "}
                        {t(getEventActorName(event))}
                      </span>
                      <span>
                        <strong>{t("Источник:")}</strong>{" "}
                        {t(getEventSourceLabel(event))}
                      </span>
                      <span>
                        <strong>{t("Устройство:")}</strong>{" "}
                        {event.actor?.deviceLabel ?? t("Не записано")}
                      </span>
                      {event.actor?.deviceId && (
                        <span className="font-mono">
                          ID: {event.actor.deviceId.slice(0, 12)}
                        </span>
                      )}
                    </div>
                    {compensation && (
                      <p className="mt-1 text-[11px] font-semibold text-amber-800">
                        {t("Отменено компенсирующей записью от")}{" "}
                        {formatDate(compensation.occurredAt)} · ID{" "}
                        {compensation.id}
                      </p>
                    )}
                    {undoTarget && (
                      <p className="mt-1 text-[11px] font-semibold text-blue-800">
                        {t("Компенсирующая запись · отменяет событие")}{" "}
                        {compensationDate} · ID {undoTarget}
                      </p>
                    )}
                    <p className="report-muted font-mono text-[9px]">
                      ID: {event.id}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <footer className="report-muted border-t border-slate-300 py-4 text-[10px]">
          {t(
            "Отчёт сформирован из сохранённых данных TWOSEVENCALL. Экспорт не изменяет записи журнала, финансовые операции или результаты турнира.",
          )}
        </footer>
      </div>
    </main>
  );
}

export default function TournamentReportRoutePage() {
  const { t } = useLanguage();

  return (
    <Suspense
      fallback={
        <main className="min-h-[70vh] p-6">
          <p className="mx-auto max-w-5xl text-sm text-slate-600">
            {t("Загружаем отчёт турнира…")}
          </p>
        </main>
      }
    >
      <ReportContent />
    </Suspense>
  );
}
