"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import AppDialog from "@/components/AppDialog";
import Footer from "@/components/Footer";
import { useLanguage } from "@/i18n/LanguageProvider";
import { calculateTournamentPrizePool } from "@/lib/tournamentModel";
import { usePokerStore } from "@/store/usePokerStore";
import { useTournamentStore } from "@/store/useTournamentStore";
import getThemeClass from "@/utils/getThemeClass";

const statusLabels = {
  draft: "Черновик",
  running: "Идёт",
  completed: "Завершён",
} as const;

const statusClasses = {
  draft:
    "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 text-[var(--ru-color-warning)]",
  running:
    "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-success)]/10 text-[var(--ru-color-success)]",
  completed:
    "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]",
} as const;

function formatNumber(value: number, language: "ru" | "en"): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(timestamp: number, language: "ru" | "en"): string {
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

export default function TournamentsPage() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const theme = usePokerStore((state) => state.theme);
  const hasHydrated = useTournamentStore((state) => state._hasHydrated);
  const sessions = useTournamentStore((state) => state.sessions);
  const templates = useTournamentStore((state) => state.templates);
  const createDraftFromTemplate = useTournamentStore(
    (state) => state.createDraftFromTemplate,
  );
  const deleteSession = useTournamentStore((state) => state.deleteSession);
  const renameTemplate = useTournamentStore((state) => state.renameTemplate);
  const deleteTemplate = useTournamentStore((state) => state.deleteTemplate);
  const [dialog, setDialog] = useState<{
    kind: "delete-session" | "delete-template" | "rename-template";
    id: string;
  } | null>(null);
  const [templateName, setTemplateName] = useState("");

  const sortedSessions = useMemo(
    () =>
      sessions
        .filter((session) => session.gameType !== "horse")
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions],
  );

  const startFromTemplate = (templateId: string, name: string) => {
    const id = createDraftFromTemplate(templateId, name);
    if (id) router.push(`/tournaments/new?draft=${encodeURIComponent(id)}`);
  };

  if (!hasHydrated) {
    return (
      <main
        className={`min-h-[70vh] bg-[var(--ru-color-app-bg)] p-5 md:p-8 ${getThemeClass(theme)}`}
      >
        <p className="mx-auto max-w-5xl text-sm text-[var(--ru-color-text-muted)]">
          {t("Загружаем турниры…")}
        </p>
      </main>
    );
  }

  return (
    <div
      data-testid="tournaments-page"
      className={`min-h-[calc(100dvh-4rem)] w-full bg-[var(--ru-color-app-bg)] px-3 py-6 font-sans transition-colors duration-200 md:px-6 md:py-7 ${getThemeClass(theme)}`}
    >
      <main
        data-testid="app-content-container"
        className="mx-auto flex w-full max-w-[1920px] flex-col gap-6"
      >
        <header
          data-testid="my-tournaments-header"
          className="flex flex-col gap-4 border-b border-[var(--ru-color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ru-color-text-subtle)]">
              {t("Турнирный менеджер")}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-[var(--ru-color-text)] sm:text-[28px]">
              {t("Мои турниры")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--ru-color-text-muted)]">
              {t(
                "Черновики, текущие турниры, результаты и сохранённые настройки.",
              )}
            </p>
            <Link
              href="/guide#tournament-manager"
              className="mt-2 inline-flex min-h-9 items-center text-sm font-semibold text-[var(--ru-color-accent)] transition-colors hover:underline"
            >
              {t("Руководство по турнирному менеджеру →")}
            </Link>
          </div>
          <Link
            href="/tournaments/new"
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-lg bg-[var(--ru-color-accent)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--ru-color-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] navy:text-[#111827] sm:w-auto"
          >
            {t("Создать турнир")}
          </Link>
        </header>

        <section
          data-testid="tournament-list-section"
          className="flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
              {t("Турниры")}
            </h2>
            <span className="inline-flex min-w-8 items-center justify-center rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-1 text-xs font-semibold tabular-nums text-[var(--ru-color-text-muted)]">
              {sortedSessions.length}
            </span>
          </div>

          {sortedSessions.length === 0 ? (
            <div
              data-testid="tournament-list-empty"
              className="flex flex-col gap-3 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--ru-color-text)]">
                  {t("Пока нет сохранённых турниров")}
                </p>
                <p className="mt-1 max-w-2xl text-sm text-[var(--ru-color-text-muted)]">
                  {t(
                    "Создайте турнир — настройки будут сохраняться автоматически, и вы сможете вернуться к черновику позже.",
                  )}
                </p>
              </div>
              <Link
                href="/tournaments/new"
                className="inline-flex min-h-10 shrink-0 items-center justify-center self-start rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-sm font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] sm:self-center"
              >
                {t("Создать первый турнир")}
              </Link>
            </div>
          ) : (
            <div data-testid="tournament-session-list" className="grid gap-2">
              {sortedSessions.map((session) => (
                <article
                  key={session.id}
                  className="flex flex-col gap-4 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 truncate text-sm font-semibold text-[var(--ru-color-text)]">
                        {session.name}
                      </h3>
                      <span
                        className={`inline-flex min-h-6 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          session.status === "running" && session.timer.isPaused
                            ? "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 text-[var(--ru-color-warning)]"
                            : statusClasses[session.status]
                        }`}
                      >
                        {session.status === "running" && session.timer.isPaused
                          ? t("На паузе")
                          : t(statusLabels[session.status])}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ru-color-text-muted)]">
                      <span>
                        {t("Игроков:")} {session.participants.length}
                      </span>
                      <span>
                        {t("Бай-ин:")}{" "}
                        {formatNumber(session.settings.buyIn.price, language)}
                      </span>
                    </div>
                    {session.status === "completed" && (
                      <p
                        data-testid="completed-tournament-summary"
                        className="mt-2 text-xs font-medium text-[var(--ru-color-text)]"
                      >
                        {session.icmSettlement ? (
                          <>
                            {t("Завершён по ICM · Выплачено:")}{" "}
                            {formatNumber(
                              session.icmSettlement.totalPayout,
                              language,
                            )}
                          </>
                        ) : (
                          <>
                            {t("Победитель:")}{" "}
                            {session.participants.find(
                              (participant) => participant.finishPlace === 1,
                            )?.name ?? t("не определён")}
                            {" · "}
                            {t("Призовой фонд:")}{" "}
                            {formatNumber(
                              calculateTournamentPrizePool(
                                session.participants,
                              ),
                              language,
                            )}
                          </>
                        )}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-[var(--ru-color-text-subtle)]">
                      {t("Изменён:")} {formatDate(session.updatedAt, language)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                    {session.status === "draft" ? (
                      <Link
                        href={`/tournaments/new?draft=${encodeURIComponent(session.id)}`}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--ru-color-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] navy:text-[#111827]"
                      >
                        {t("Продолжить")}
                      </Link>
                    ) : (
                      <Link
                        href={`/tournaments/session?id=${encodeURIComponent(session.id)}`}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--ru-color-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] navy:text-[#111827]"
                      >
                        {session.status === "completed"
                          ? t("Результаты")
                          : t("Открыть")}
                      </Link>
                    )}
                    {session.status !== "running" && (
                      <button
                        type="button"
                        onClick={() =>
                          setDialog({ kind: "delete-session", id: session.id })
                        }
                        className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
                      >
                        {t("Удалить")}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section
          data-testid="tournament-template-section"
          className="flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
              {t("Шаблоны настроек")}
            </h2>
            <span className="inline-flex min-w-8 items-center justify-center rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-2 py-1 text-xs font-semibold tabular-nums text-[var(--ru-color-text-muted)]">
              {templates.length}
            </span>
          </div>
          {templates.length === 0 ? (
            <p
              data-testid="tournament-templates-empty"
              className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-4 py-4 text-sm text-[var(--ru-color-text-muted)]"
            >
              {t(
                "Здесь появятся настройки, которые вы сохраните при создании турнира.",
              )}
            </p>
          ) : (
            <div
              data-testid="tournament-template-list"
              className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
            >
              {templates.map((template) => (
                <article
                  key={template.id}
                  className="flex min-w-0 flex-col rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4"
                >
                  <h3 className="truncate text-sm font-semibold text-[var(--ru-color-text)]">
                    {template.name}
                  </h3>
                  <p className="mt-2 text-xs text-[var(--ru-color-text-muted)]">
                    {t("Бай-ин:")}{" "}
                    {formatNumber(template.settings.buyIn.price, language)}
                    <span aria-hidden="true"> · </span>
                    {t("Структура:")}{" "}
                    {
                      template.settings.blindStructure.rows.filter(
                        (row) => !row.isBreak,
                      ).length
                    }{" "}
                    {t("Уровней")}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        startFromTemplate(template.id, template.name)
                      }
                      className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--ru-color-accent)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--ru-color-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)] navy:text-[#111827]"
                    >
                      {t("Использовать")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateName(template.name);
                        setDialog({ kind: "rename-template", id: template.id });
                      }}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
                    >
                      {t("Переименовать")}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDialog({ kind: "delete-template", id: template.id })
                      }
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--ru-color-border)] px-3 py-2 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-danger)] hover:text-[var(--ru-color-danger)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
                    >
                      {t("Удалить")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <Footer />
      </main>
      {dialog && (
        <AppDialog
          title={
            dialog.kind === "delete-session"
              ? t("Удалить турнир?")
              : dialog.kind === "delete-template"
                ? t("Удалить шаблон?")
                : t("Переименовать шаблон")
          }
          description={
            dialog.kind === "delete-session"
              ? t(
                  "Турнир и все связанные с ним результаты будут удалены без возможности восстановления.",
                )
              : dialog.kind === "delete-template"
                ? t(
                    "Сохранённый шаблон будет удалён. Уже созданные турниры не изменятся.",
                  )
                : t("Укажите новое название сохранённого шаблона.")
          }
          confirmLabel={
            dialog.kind === "rename-template" ? t("Сохранить") : t("Удалить")
          }
          cancelLabel={t("Отмена")}
          danger={dialog.kind !== "rename-template"}
          inputValue={
            dialog.kind === "rename-template" ? templateName : undefined
          }
          inputLabel={t("Название шаблона")}
          inputPlaceholder={t("Название шаблона")}
          onInputChange={setTemplateName}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            if (dialog.kind === "delete-session") deleteSession(dialog.id);
            if (dialog.kind === "delete-template") deleteTemplate(dialog.id);
            if (dialog.kind === "rename-template" && templateName.trim()) {
              renameTemplate(dialog.id, templateName.trim());
            }
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
