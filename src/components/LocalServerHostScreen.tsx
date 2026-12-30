"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import AppButton from "@/components/AppButton";
import LocalServerBackupImport from "@/components/LocalServerBackupImport";
import Footer from "@/components/Footer";
import LocalServerDraftEditor from "@/components/LocalServerDraftEditor";
import LocalServerRunningSession from "@/components/LocalServerRunningSession";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  bootstrapLocalServerHost,
  createLocalServerDraft,
  getLocalServerSession,
  LocalServerApiError,
  type LocalServerCreateDraftInput,
  type LocalServerSessionRecord,
  listLocalServerSessions,
  listLocalServerTemplates,
  logoutLocalServerHost,
} from "@/lib/localServerClient";
import { createDefaultTournamentSettings } from "@/lib/tournamentDefaults";
import type {
  TournamentGameType,
  TournamentTemplate,
} from "@/types/tournament";

type ScreenState = "checking" | "locked" | "connected" | "unavailable";

function getStatusLabel(status: LocalServerSessionRecord["session"]["status"]) {
  switch (status) {
    case "draft":
      return "Черновик";
    case "running":
      return "Идёт";
    case "completed":
      return "Завершён";
  }
}

function getErrorMessage(
  error: unknown,
  t: (source: string) => string,
  fallback = "Не удалось загрузить данные локального сервера.",
) {
  if (error instanceof LocalServerApiError && error.code === "network_error") {
    return t("Не удалось связаться с локальным сервером.");
  }

  if (error instanceof LocalServerApiError && error.code === "unauthorized") {
    return t(
      "Bootstrap-секрет не принят. Проверьте значение и повторите попытку.",
    );
  }

  return t(fallback);
}

export default function LocalServerHostScreen() {
  const { t, language } = useLanguage();
  const [screenState, setScreenState] = useState<ScreenState>("checking");
  const [bootstrapToken, setBootstrapToken] = useState("");
  const [sessions, setSessions] = useState<LocalServerSessionRecord[]>([]);
  const [templates, setTemplates] = useState<TournamentTemplate[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftGameType, setDraftGameType] =
    useState<TournamentGameType>("standard");
  const [draftTemplateId, setDraftTemplateId] = useState("");
  const [draftPlayersText, setDraftPlayersText] = useState("");
  const [editingSession, setEditingSession] =
    useState<LocalServerSessionRecord | null>(null);
  const translateRef = useRef(t);
  translateRef.current = t;
  const hasConnectedRef = useRef(false);
  const selectedSessionIdRef = useRef<string | null>(null);
  const pendingSessionIdRef = useRef<string | null>(null);

  const requireHostAuthentication = useCallback(
    (sessionId: string | null = selectedSessionIdRef.current) => {
      const wasConnected = hasConnectedRef.current;
      pendingSessionIdRef.current = sessionId;
      selectedSessionIdRef.current = null;
      hasConnectedRef.current = false;
      setEditingSession(null);
      setScreenState("locked");
      setErrorMessage(
        wasConnected
          ? t(
              "Сессия организатора истекла. Войдите снова с помощью bootstrap-секрета. Открытый турнир будет восстановлен после входа.",
            )
          : "",
      );
    },
    [t],
  );

  const loadWorkspace = useCallback(async () => {
    setIsBusy(true);
    setErrorMessage("");

    try {
      const [nextSessions, nextTemplates] = await Promise.all([
        listLocalServerSessions(),
        listLocalServerTemplates(),
      ]);
      const sessionIdToRestore =
        pendingSessionIdRef.current ?? selectedSessionIdRef.current;
      const matchingSession = sessionIdToRestore
        ? nextSessions.find((item) => item.session.id === sessionIdToRestore)
        : null;
      const restoredSession = matchingSession
        ? await getLocalServerSession(matchingSession.session.id)
        : null;

      setSessions(nextSessions);
      setEditingSession(restoredSession);
      selectedSessionIdRef.current = restoredSession?.session.id ?? null;
      pendingSessionIdRef.current = null;
      setTemplates(nextTemplates);
      hasConnectedRef.current = true;
      setScreenState("connected");
      if (sessionIdToRestore && !matchingSession) {
        setErrorMessage(
          translateRef.current(
            "Ранее открытый турнир больше недоступен. Выберите его из списка.",
          ),
        );
      }
    } catch (error) {
      if (error instanceof LocalServerApiError && error.status === 401) {
        requireHostAuthentication(
          pendingSessionIdRef.current ?? selectedSessionIdRef.current,
        );
      } else {
        setScreenState("unavailable");
        setErrorMessage(getErrorMessage(error, translateRef.current));
      }
    } finally {
      setIsBusy(false);
    }
  }, [requireHostAuthentication]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleAuthenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!bootstrapToken.trim() || isBusy) return;

    setIsBusy(true);
    setErrorMessage("");

    try {
      await bootstrapLocalServerHost(bootstrapToken.trim());
      setBootstrapToken("");
      await loadWorkspace();
    } catch (error) {
      setScreenState("locked");
      setErrorMessage(getErrorMessage(error, t));
      setIsBusy(false);
    }
  };

  const handleLogout = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setErrorMessage("");

    try {
      await logoutLocalServerHost();
      setSessions([]);
      setTemplates([]);
      selectedSessionIdRef.current = null;
      pendingSessionIdRef.current = null;
      hasConnectedRef.current = false;
      setEditingSession(null);
      setScreenState("locked");
    } catch (error) {
      setErrorMessage(getErrorMessage(error, t));
    } finally {
      setIsBusy(false);
    }
  };

  const handleOpenSession = async (sessionId: string) => {
    if (isBusy) return;

    setIsBusy(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      selectedSessionIdRef.current = sessionId;
      setEditingSession(await getLocalServerSession(sessionId));
    } catch (error) {
      if (error instanceof LocalServerApiError && error.status === 401) {
        requireHostAuthentication(sessionId);
      } else {
        selectedSessionIdRef.current = null;
        setErrorMessage(getErrorMessage(error, t));
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleCloseSession = () => {
    selectedSessionIdRef.current = null;
    setEditingSession(null);
  };

  const handleCreateDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = draftName.trim();
    if (isBusy) return;
    if (!name) {
      setErrorMessage(t("Укажите название турнира."));
      return;
    }

    const players = draftPlayersText
      .split(/\r?\n/)
      .map((playerName) => playerName.trim())
      .filter(Boolean);
    if (
      players.length > 500 ||
      players.some((playerName) => playerName.length > 80)
    ) {
      setErrorMessage(
        t(
          "Не более 500 игроков; имя каждого игрока должно содержать не более 80 символов.",
        ),
      );
      return;
    }
    const input: LocalServerCreateDraftInput = draftTemplateId
      ? {
          templateId: draftTemplateId,
          name,
          gameType: draftGameType,
          ...(players.length > 0 ? { players } : {}),
        }
      : {
          name,
          gameType: draftGameType,
          settings: createDefaultTournamentSettings(),
          ...(players.length > 0 ? { players } : {}),
        };

    setIsBusy(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const created = await createLocalServerDraft(input);
      setSessions((current) => [created, ...current]);
      selectedSessionIdRef.current = created.session.id;
      setEditingSession(created);
      setDraftName("");
      setDraftGameType("standard");
      setDraftTemplateId("");
      setDraftPlayersText("");
      setIsCreateFormOpen(false);
      setSuccessMessage("Черновик турнира создан и сохранён в SQLite.");
    } catch (error) {
      setErrorMessage(
        getErrorMessage(
          error,
          t,
          "Не удалось создать черновик турнира. Проверьте параметры и повторите попытку.",
        ),
      );
    } finally {
      setIsBusy(false);
    }
  };

  const dateFormatter = new Intl.DateTimeFormat(
    language === "ru" ? "ru-RU" : "en-US",
    { dateStyle: "medium", timeStyle: "short" },
  );

  return (
    <main className="min-h-[calc(100dvh-4rem)] bg-[var(--ru-color-app-bg)] px-3 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto flex w-full max-w-4xl flex-col">
        <header className="mb-8 border-b border-[var(--ru-color-border)] pb-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ru-color-text-subtle)]">
            TWOSEVENCALL / {t("Локальный режим")}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--ru-color-text)] sm:text-3xl">
            {t("Управление турнирами на этом компьютере")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {t(
              "Локальные турниры хранятся в SQLite на компьютере организатора. Данные браузерного хранилища не используются как источник истины.",
            )}
          </p>
        </header>

        {screenState === "checking" && (
          <section
            role="status"
            className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-6"
          >
            <p className="text-sm font-medium text-[var(--ru-color-text-muted)]">
              {t("Проверяем доступ к локальному серверу…")}
            </p>
          </section>
        )}

        {screenState === "locked" && (
          <section className="w-full max-w-xl rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 sm:p-7">
            <h2 className="text-lg font-semibold text-[var(--ru-color-text)]">
              {t("Подключение организатора")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "Введите bootstrap-секрет, заданный при запуске локального сервера. Секрет используется только для входа и не сохраняется в браузере.",
              )}
            </p>

            <form className="mt-6 space-y-4" onSubmit={handleAuthenticate}>
              <label className="block text-sm font-semibold text-[var(--ru-color-text)]">
                {t("Bootstrap-секрет")}
                <input
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  type="password"
                  value={bootstrapToken}
                  onChange={(event) => setBootstrapToken(event.target.value)}
                  placeholder={t("Вставьте секрет локального сервера")}
                  className="mt-2 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm font-normal text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
                />
              </label>

              {errorMessage && (
                <p
                  role="alert"
                  className="rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
                >
                  {errorMessage}
                </p>
              )}

              <AppButton
                type="submit"
                disabled={!bootstrapToken.trim() || isBusy}
                className="w-full sm:w-auto"
              >
                {isBusy ? t("Подключаем…") : t("Подключиться")}
              </AppButton>
            </form>
          </section>
        )}

        {screenState === "unavailable" && (
          <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 sm:p-7">
            <h2 className="text-lg font-semibold text-[var(--ru-color-text)]">
              {t("Локальный сервер недоступен")}
            </h2>
            <p
              role="alert"
              className="mt-2 text-sm text-[var(--ru-color-danger)]"
            >
              {errorMessage}
            </p>
            <AppButton
              variant="secondary"
              disabled={isBusy}
              onClick={() => void loadWorkspace()}
              className="mt-5"
            >
              {isBusy ? t("Проверяем…") : t("Повторить подключение")}
            </AppButton>
          </section>
        )}

        {screenState === "connected" && (
          <>
            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5 sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--ru-color-success)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[var(--ru-color-success)]"
                    />
                    {t("Подключено")}
                  </span>
                  <h2 className="mt-2 text-lg font-semibold text-[var(--ru-color-text)]">
                    {t("Локальное хранилище готово")}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ru-color-text-muted)]">
                    {t("Данные загружаются с этого компьютера.")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <AppButton
                    variant="secondary"
                    disabled={isBusy}
                    onClick={() => void loadWorkspace()}
                  >
                    {t("Обновить")}
                  </AppButton>
                  <AppButton
                    variant="secondary"
                    disabled={isBusy}
                    onClick={() => void handleLogout()}
                  >
                    {t("Выйти")}
                  </AppButton>
                </div>
              </div>

              {errorMessage && (
                <p
                  role="alert"
                  className="mt-4 text-sm text-[var(--ru-color-danger)]"
                >
                  {errorMessage}
                </p>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4">
                  <p className="text-xs font-medium text-[var(--ru-color-text-muted)]">
                    {t("Сохранённые турниры")}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--ru-color-text)]">
                    {sessions.length}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4">
                  <p className="text-xs font-medium text-[var(--ru-color-text-muted)]">
                    {t("Шаблоны")}
                  </p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--ru-color-text)]">
                    {templates.length}
                  </p>
                </div>
              </div>
            </section>

            <LocalServerBackupImport onImported={loadWorkspace} />

            {successMessage && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-[var(--ru-color-success)]/25 bg-[var(--ru-color-success)]/5 px-3 py-2 text-sm text-[var(--ru-color-success)]"
              >
                {t(successMessage)}
              </p>
            )}

            <section className="mt-6">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
                    {t("Сохранённые турниры")}
                  </h2>
                  <span className="text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
                    {sessions.length}
                  </span>
                </div>
                <AppButton
                  disabled={isBusy}
                  onClick={() => {
                    setIsCreateFormOpen((current) => !current);
                    setErrorMessage("");
                    setSuccessMessage("");
                  }}
                >
                  {isCreateFormOpen ? t("Отменить") : t("Создать турнир")}
                </AppButton>
              </div>

              {isCreateFormOpen && (
                <form
                  className="mb-5 space-y-4 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-5"
                  onSubmit={handleCreateDraft}
                >
                  <h3 className="text-base font-semibold text-[var(--ru-color-text)]">
                    {t("Новый локальный черновик")}
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]">
                      {t("Название турнира")}
                      <input
                        autoComplete="off"
                        maxLength={80}
                        required
                        value={draftName}
                        onChange={(event) => setDraftName(event.target.value)}
                        placeholder={t("Новый турнир")}
                        className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
                      />
                    </label>

                    <label className="block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]">
                      {t("Тип игры")}
                      <select
                        value={draftGameType}
                        onChange={(event) =>
                          setDraftGameType(
                            event.target.value as TournamentGameType,
                          )
                        }
                        className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
                      >
                        <option value="standard">{t("Стандартный")}</option>
                        <option value="horse">H.O.R.S.E.</option>
                      </select>
                    </label>

                    <label className="block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)] sm:col-span-2">
                      {t("Источник настроек")}
                      <select
                        value={draftTemplateId}
                        onChange={(event) =>
                          setDraftTemplateId(event.target.value)
                        }
                        className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
                      >
                        <option value="">{t("Стандартные настройки")}</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)] sm:col-span-2">
                      {t("Игроки — по одному имени на строку (необязательно)")}
                      <textarea
                        rows={4}
                        value={draftPlayersText}
                        onChange={(event) =>
                          setDraftPlayersText(event.target.value)
                        }
                        placeholder={t("Имена игроков")}
                        className="mt-1.5 w-full resize-y rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
                      />
                    </label>
                  </div>

                  <p className="text-xs leading-5 text-[var(--ru-color-text-muted)]">
                    {draftTemplateId
                      ? t(
                          "Настройки выбранного шаблона будут скопированы в новый черновик.",
                        )
                      : t(
                          "Для нового турнира будут использованы стандартные настройки TWOSEVENCALL. В локальном редакторе можно изменить название, бай-ин и стартовый стек; настройка структуры и выплат появится отдельно.",
                        )}
                  </p>

                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <AppButton
                      variant="secondary"
                      type="button"
                      disabled={isBusy}
                      onClick={() => setIsCreateFormOpen(false)}
                    >
                      {t("Отменить")}
                    </AppButton>
                    <AppButton
                      type="submit"
                      disabled={isBusy || !draftName.trim()}
                    >
                      {isBusy ? t("Создаём…") : t("Создать черновик")}
                    </AppButton>
                  </div>
                </form>
              )}

              {sessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-5 py-8 text-center">
                  <p className="text-sm font-medium text-[var(--ru-color-text)]">
                    {t("Пока нет локальных турниров")}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                    {t(
                      "Создайте первый черновик турнира с помощью кнопки выше.",
                    )}
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {sessions.map(({ session, revision }) => (
                    <li
                      key={session.id}
                      className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:px-5"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--ru-color-text)]">
                            {session.name}
                          </p>
                          <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                            {session.gameType === "horse"
                              ? "H.O.R.S.E. · "
                              : ""}
                            {dateFormatter.format(session.updatedAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="rounded-md border border-[var(--ru-color-border)] px-2 py-1 text-xs font-medium text-[var(--ru-color-text-muted)]">
                            {t(getStatusLabel(session.status))}
                          </span>
                          <span className="text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
                            r{revision}
                          </span>
                        </div>
                        <AppButton
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => void handleOpenSession(session.id)}
                        >
                          {session.status === "draft"
                            ? editingSession?.session.id === session.id
                              ? t("Обновить черновик")
                              : t("Открыть черновик")
                            : session.status === "running"
                              ? t("Открыть турнир")
                              : t("Открыть результаты")}
                        </AppButton>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {editingSession?.session.status === "draft" && (
              <LocalServerDraftEditor
                key={editingSession.session.id}
                record={editingSession}
                onClose={handleCloseSession}
                onAuthenticationRequired={() =>
                  requireHostAuthentication(editingSession.session.id)
                }
                onUpdated={(nextRecord) => {
                  setEditingSession(nextRecord);
                  setSessions((current) =>
                    current.map((item) =>
                      item.session.id === nextRecord.session.id
                        ? nextRecord
                        : item,
                    ),
                  );
                }}
              />
            )}

            {editingSession && editingSession.session.status !== "draft" && (
              <LocalServerRunningSession
                key={editingSession.session.id}
                record={editingSession}
                onClose={handleCloseSession}
                onAuthenticationRequired={() =>
                  requireHostAuthentication(editingSession.session.id)
                }
                onUpdated={(nextRecord) => {
                  setEditingSession(nextRecord);
                  setSessions((current) =>
                    current.map((item) =>
                      item.session.id === nextRecord.session.id
                        ? nextRecord
                        : item,
                    ),
                  );
                }}
              />
            )}

            {templates.length > 0 && (
              <section className="mt-6 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-5">
                <h2 className="text-base font-semibold text-[var(--ru-color-text)]">
                  {t("Шаблоны")}
                </h2>
                <ul className="mt-3 divide-y divide-[var(--ru-color-border)]">
                  {templates.map((template) => (
                    <li
                      key={template.id}
                      className="py-2 text-sm text-[var(--ru-color-text)]"
                    >
                      {template.name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        <Footer />
      </div>
    </main>
  );
}
