"use client";

import { type FormEvent, useEffect, useState } from "react";
import AppButton from "@/components/AppButton";
import LocalServerRulesPayoutEditor from "@/components/LocalServerRulesPayoutEditor";
import TournamentStructureEditor from "@/components/TournamentStructureEditor";
import {
  canRestoreDraftParticipantRemoval,
  type TournamentDraftCommand,
} from "@/domain/tournament/tournamentDraftCommands";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  LocalServerApiError,
  type LocalServerSessionRecord,
  submitLocalServerCommand,
} from "@/lib/localServerClient";
import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";

interface LocalServerDraftEditorProps {
  record: LocalServerSessionRecord;
  onClose: () => void;
  onUpdated: (record: LocalServerSessionRecord) => void;
  onAuthenticationRequired?: () => void;
}

interface NumberControlProps {
  id: string;
  label: string;
  value: string;
  min: number;
  step: number;
  disabled: boolean;
  onChange: (value: string) => void;
  t: (source: string) => string;
}

function NumberControl({
  id,
  label,
  value,
  min,
  step,
  disabled,
  onChange,
  t,
}: NumberControlProps) {
  const numericValue = Number(value);
  const canStepDown =
    Number.isSafeInteger(numericValue) && numericValue - step >= min;

  const changeByStep = (direction: -1 | 1) => {
    const currentValue =
      Number.isSafeInteger(numericValue) && numericValue >= min
        ? numericValue
        : min;
    const nextValue = Math.max(
      min,
      Math.min(Number.MAX_SAFE_INTEGER, currentValue + direction * step),
    );
    onChange(String(nextValue));
  };

  return (
    <div className="block">
      <label
        htmlFor={id}
        className="block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]"
      >
        {label}
      </label>
      <span className="mt-1.5 flex min-h-11 w-full items-stretch">
        <button
          type="button"
          disabled={disabled || !canStepDown}
          aria-label={`${t("Уменьшить значение")}: ${label}`}
          onClick={() => changeByStep(-1)}
          className="w-10 shrink-0 rounded-l-lg border border-r-0 border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-base font-semibold text-[var(--ru-color-text)] disabled:opacity-50"
        >
          −
        </button>
        <input
          id={id}
          aria-label={label}
          inputMode="numeric"
          type="text"
          required
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 flex-1 border-y border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 text-center text-sm font-semibold tabular-nums text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)]"
        />
        <button
          type="button"
          disabled={disabled || numericValue >= Number.MAX_SAFE_INTEGER}
          aria-label={`${t("Увеличить значение")}: ${label}`}
          onClick={() => changeByStep(1)}
          className="w-10 shrink-0 rounded-r-lg border border-l-0 border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-base font-semibold text-[var(--ru-color-text)] disabled:opacity-50"
        >
          +
        </button>
      </span>
    </div>
  );
}

function createCommandId(): string {
  return `cmd_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
}

function getCommandError(error: unknown, t: (source: string) => string) {
  if (error instanceof LocalServerApiError && error.code === "network_error") {
    return t("Не удалось связаться с локальным сервером.");
  }

  return t("Не удалось сохранить изменения черновика.");
}

export default function LocalServerDraftEditor({
  record,
  onClose,
  onUpdated,
  onAuthenticationRequired = () => {},
}: LocalServerDraftEditorProps) {
  const { t } = useLanguage();
  const [name, setName] = useState(record.session.name);
  const [buyInPrice, setBuyInPrice] = useState(
    String(record.session.settings.buyIn.price),
  );
  const [startingStack, setStartingStack] = useState(
    String(record.session.settings.buyIn.startingStack),
  );
  const [newPlayerName, setNewPlayerName] = useState("");
  const [renamingParticipantId, setRenamingParticipantId] = useState<
    string | null
  >(null);
  const [renamingParticipantName, setRenamingParticipantName] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isBlindStructureOpen, setIsBlindStructureOpen] = useState(false);
  const [isRulesPayoutOpen, setIsRulesPayoutOpen] = useState(false);

  useEffect(() => {
    setName(record.session.name);
    setBuyInPrice(String(record.session.settings.buyIn.price));
    setStartingStack(String(record.session.settings.buyIn.startingStack));
  }, [
    record.session.name,
    record.session.settings.buyIn.price,
    record.session.settings.buyIn.startingStack,
  ]);

  const session = record.session;
  const restorableRemoval = [...session.events]
    .reverse()
    .find(
      (event) =>
        event.type === "participant-removed" &&
        canRestoreDraftParticipantRemoval(session, event),
    );

  const executeCommand = async (command: TournamentApplicationCommand) => {
    if (isBusy || session.status !== "draft") return false;

    setIsBusy(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response = await submitLocalServerCommand(session.id, {
        commandId: createCommandId(),
        expectedRevision: record.revision,
        command,
      });

      if (response.current) {
        onUpdated(response.current);
      }

      switch (response.status) {
        case "applied":
        case "duplicate":
          setSuccessMessage("Изменения черновика сохранены.");
          return true;
        case "rejected":
          setErrorMessage(
            t(response.message ?? "Не удалось сохранить изменения черновика."),
          );
          return false;
        case "conflict":
        case "idempotency-key-reuse":
          setErrorMessage(t(response.message));
          return false;
      }
    } catch (error) {
      if (
        error instanceof LocalServerApiError &&
        error.status === 401
      ) {
        onAuthenticationRequired();
      } else {
        setErrorMessage(getCommandError(error, t));
      }
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const price = Number(buyInPrice);
    const stack = Number(startingStack);

    if (!trimmedName) {
      setErrorMessage(t("Укажите название турнира."));
      return;
    }
    if (!Number.isSafeInteger(price) || price < 0) {
      setErrorMessage(
        t("Цена бай-ина должна быть целым неотрицательным числом."),
      );
      return;
    }
    if (!Number.isSafeInteger(stack) || stack < 1) {
      setErrorMessage(
        t("Стартовый стек должен быть положительным целым числом."),
      );
      return;
    }

    const settings = {
      ...session.settings,
      buyIn: {
        ...session.settings.buyIn,
        price,
        startingStack: stack,
      },
    };
    await executeCommand({
      type: "tournament.draft.update",
      name: trimmedName,
      settings,
    });
  };

  const handleAddParticipant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = newPlayerName.trim();
    if (!trimmedName || isBusy) return;
    if (trimmedName.length > 80) {
      setErrorMessage(t("Имя игрока должно содержать не более 80 символов."));
      return;
    }

    const applied = await executeCommand({
      type: "participant.draft.add",
      name: trimmedName,
    });
    if (applied) setNewPlayerName("");
  };

  const handleRenameParticipant = async (
    event: FormEvent<HTMLFormElement>,
    participantId: string,
  ) => {
    event.preventDefault();
    const trimmedName = renamingParticipantName.trim();
    if (!trimmedName || isBusy) return;
    if (trimmedName.length > 80) {
      setErrorMessage(t("Имя игрока должно содержать не более 80 символов."));
      return;
    }

    const applied = await executeCommand({
      type: "participant.draft.rename",
      participantId,
      name: trimmedName,
    });
    if (applied) {
      setRenamingParticipantId(null);
      setRenamingParticipantName("");
    }
  };

  const handleRemoveParticipant = async (participantId: string) => {
    await executeCommand({
      type: "participant.draft.remove",
      participantId,
    });
  };

  const handleRestoreParticipant = async () => {
    if (restorableRemoval?.type !== "participant-removed") {
      return;
    }

    await executeCommand({
      type: "participant.draft.restore-removal",
      eventId: restorableRemoval.id,
    });
  };

  const fieldClass =
    "min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2.5 text-sm text-[var(--ru-color-text)] outline-none transition focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15";

  return (
    <section
      aria-labelledby="local-draft-editor-title"
      className="mt-6 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
            {t("Локальный черновик")} · r{record.revision}
          </p>
          <h2
            id="local-draft-editor-title"
            className="mt-1 break-words text-lg font-semibold text-[var(--ru-color-text)]"
          >
            {session.name}
          </h2>
          <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
            {t(
              "Все сохранённые изменения записываются в SQLite на этом компьютере.",
            )}
          </p>
        </div>
        <AppButton variant="secondary" disabled={isBusy} onClick={onClose}>
          {t("Закрыть редактор")}
        </AppButton>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
        >
          {errorMessage}
        </p>
      )}
      {successMessage && (
        <p
          role="status"
          className="mt-4 text-sm text-[var(--ru-color-success)]"
        >
          {t(successMessage)}
        </p>
      )}

      <form className="mt-5 space-y-4" onSubmit={handleSaveSettings}>
        <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
          {t("Параметры турнира")}
        </h3>
        <label className="block text-xs font-semibold tracking-wide text-[var(--ru-color-text-muted)]">
          {t("Название турнира")}
          <input
            autoComplete="off"
            maxLength={80}
            required
            value={name}
            disabled={isBusy}
            onChange={(event) => setName(event.target.value)}
            className={`${fieldClass} mt-1.5`}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <NumberControl
            id="local-draft-buy-in-price"
            label={t("Цена бай-ина")}
            value={buyInPrice}
            min={0}
            step={100}
            disabled={isBusy}
            onChange={setBuyInPrice}
            t={t}
          />
          <NumberControl
            id="local-draft-starting-stack"
            label={t("Стартовый стек")}
            value={startingStack}
            min={1}
            step={1000}
            disabled={isBusy}
            onChange={setStartingStack}
            t={t}
          />
        </div>

        <p className="text-xs leading-5 text-[var(--ru-color-text-muted)]">
          {t(
            "Изменение бай-ина влияет на новых участников. Записи уже зарегистрированных игроков сохраняют исходные суммы и фишки.",
          )}
        </p>

        <div className="flex justify-end">
          <AppButton
            type="submit"
            disabled={
              isBusy ||
              !name.trim() ||
              (name.trim() === session.name &&
                buyInPrice === String(session.settings.buyIn.price) &&
                startingStack === String(session.settings.buyIn.startingStack))
            }
          >
            {isBusy ? t("Сохраняем…") : t("Сохранить параметры")}
          </AppButton>
        </div>
      </form>

      <div className="mt-7 border-t border-[var(--ru-color-border)] pt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
              {t("Структура блайндов")}
            </h3>
            <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
              {t(
                "Уровни, перерывы, длительность и правила роста сохраняются на сервер после подтверждения.",
              )}
            </p>
          </div>
          <AppButton
            variant="secondary"
            disabled={isBusy}
            aria-expanded={isBlindStructureOpen}
            aria-controls={
              isBlindStructureOpen ? "local-blind-structure-editor" : undefined
            }
            onClick={() => setIsBlindStructureOpen((current) => !current)}
          >
            {isBlindStructureOpen
              ? t("Свернуть редактор структуры")
              : t("Настроить структуру блайндов")}
          </AppButton>
        </div>

        {isBlindStructureOpen && (
          <div id="local-blind-structure-editor" className="mt-4">
            <TournamentStructureEditor
              rows={session.settings.blindStructure.rows}
              config={session.settings.blindStructure.config}
              customBlindValues={
                session.settings.blindStructure.customBlindValues
              }
              generationRule={session.settings.blindStructure.generationRule}
              structureSpec={session.settings.blindStructure.spec}
              showUserPresets={false}
              onSave={(
                rows,
                config,
                customBlindValues,
                generationRule,
                structureSpec,
              ) => {
                void executeCommand({
                  type: "tournament.draft.update",
                  settings: {
                    ...session.settings,
                    blindStructure: {
                      ...session.settings.blindStructure,
                      rows,
                      config,
                      customBlindValues,
                      generationRule,
                      spec: structureSpec,
                    },
                  },
                });
              }}
            />
          </div>
        )}
      </div>

      <div className="mt-7 border-t border-[var(--ru-color-border)] pt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
              {t("Дополнительные покупки и выплаты")}
            </h3>
            <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
              {t(
                "Настройте ребаи, аддоны, позднюю регистрацию и распределение призового фонда.",
              )}
            </p>
          </div>
          <AppButton
            variant="secondary"
            disabled={isBusy}
            aria-expanded={isRulesPayoutOpen}
            aria-controls={
              isRulesPayoutOpen ? "local-rules-payout-editor" : undefined
            }
            onClick={() => setIsRulesPayoutOpen((current) => !current)}
          >
            {isRulesPayoutOpen
              ? t("Свернуть редактор правил")
              : t("Настроить правила и выплаты")}
          </AppButton>
        </div>

        {isRulesPayoutOpen && (
          <div id="local-rules-payout-editor" className="mt-4">
            <LocalServerRulesPayoutEditor
              settings={session.settings}
              participants={session.participants}
              disabled={isBusy}
              onSave={(settings) =>
                executeCommand({
                  type: "tournament.draft.update",
                  settings,
                })
              }
            />
          </div>
        )}
      </div>

      <div className="mt-7 border-t border-[var(--ru-color-border)] pt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
            {t("Участники черновика")}
          </h3>
          <span className="text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
            {session.participants.length}
          </span>
        </div>

        {session.participants.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-[var(--ru-color-border)] px-4 py-5 text-center text-sm text-[var(--ru-color-text-muted)]">
            {t("В черновике пока нет участников.")}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--ru-color-border)]">
            {session.participants.map((participant, index) => (
              <li
                key={participant.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                {renamingParticipantId === participant.id ? (
                  <form
                    className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row"
                    onSubmit={(event) =>
                      void handleRenameParticipant(event, participant.id)
                    }
                  >
                    <input
                      aria-label={t("Новое имя участника")}
                      maxLength={80}
                      value={renamingParticipantName}
                      disabled={isBusy}
                      onChange={(event) =>
                        setRenamingParticipantName(event.target.value)
                      }
                      className={fieldClass}
                    />
                    <div className="flex gap-2">
                      <AppButton
                        type="submit"
                        disabled={isBusy || !renamingParticipantName.trim()}
                      >
                        {t("Сохранить имя")}
                      </AppButton>
                      <AppButton
                        type="button"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => setRenamingParticipantId(null)}
                      >
                        {t("Отменить")}
                      </AppButton>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--ru-color-text)]">
                        <span className="mr-2 text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
                          {index + 1}.
                        </span>
                        {participant.name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Бай-ин")}: {participant.entries[0]?.amount ?? 0}
                        {" · "}
                        {t("Стартовый стек")}:{" "}
                        {participant.entries[0]?.chips ?? 0}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <AppButton
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => {
                          setRenamingParticipantId(participant.id);
                          setRenamingParticipantName(participant.name);
                          setErrorMessage("");
                        }}
                      >
                        {t("Переименовать")}
                      </AppButton>
                      <AppButton
                        variant="danger"
                        disabled={isBusy}
                        onClick={() =>
                          void handleRemoveParticipant(participant.id)
                        }
                      >
                        {t("Удалить")}
                      </AppButton>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {restorableRemoval?.type === "participant-removed" && (
          <AppButton
            variant="secondary"
            disabled={isBusy}
            className="mt-3"
            onClick={() => void handleRestoreParticipant()}
          >
            {t("Восстановить последнего удалённого игрока")}
          </AppButton>
        )}

        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={handleAddParticipant}
        >
          <input
            aria-label={t("Имя игрока")}
            autoComplete="off"
            maxLength={80}
            value={newPlayerName}
            disabled={isBusy}
            onChange={(event) => setNewPlayerName(event.target.value)}
            placeholder={t("Имя игрока")}
            className={`${fieldClass} flex-1`}
          />
          <AppButton type="submit" disabled={isBusy || !newPlayerName.trim()}>
            {isBusy ? t("Добавляем…") : t("Добавить участника")}
          </AppButton>
        </form>
      </div>

      <div className="mt-7 flex flex-col gap-3 border-t border-[var(--ru-color-border)] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-xs leading-5 text-[var(--ru-color-text-muted)]">
          {t(
            "Перед запуском сервер проверит настройки, состав участников и структуру блайндов.",
          )}
        </p>
        <AppButton
          disabled={isBusy}
          onClick={() => void executeCommand({ type: "tournament.start" })}
        >
          {isBusy ? t("Запускаем…") : t("Запустить турнир")}
        </AppButton>
      </div>
    </section>
  );
}
