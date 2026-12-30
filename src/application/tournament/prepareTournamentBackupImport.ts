import { parseAppBackup } from "@/lib/appBackup";
import migrateTournamentStore from "@/store/migrateTournamentStore";
import type { TournamentSession, TournamentTemplate } from "@/types/tournament";

const SUPPORTED_STORE_VERSIONS = new Set([1, 2, 3, 4]);
const MAX_SESSIONS = 100;
const MAX_TEMPLATES = 100;
const MAX_PARTICIPANTS = 500;
const MAX_EVENTS_PER_SESSION = 20_000;

export interface PreparedTournamentBackupImport {
  sourceApp: "twosevencall" | "raise-up";
  backupCreatedAt: string;
  sourceStoreVersion: number | null;
  sessions: TournamentSession[];
  templates: TournamentTemplate[];
  activeSessionId: string | null;
  participantCount: number;
  eventCount: number;
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(message);
}

function assertUnique(values: string[], label: string): void {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }

  if (duplicates.size > 0) {
    fail(label + ": " + [...duplicates].join(", ") + ".");
  }
}

function getArray(
  state: Record<string, unknown>,
  key: "sessions" | "templates",
  maximum: number,
): unknown[] {
  const value = state[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maximum) {
    fail(
      "Поле " + key + " имеет неверный формат или превышает допустимый размер.",
    );
  }
  return value;
}

function validateRawSession(
  value: unknown,
): asserts value is Record<string, unknown> {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    !Array.isArray(value.participants) ||
    value.participants.length > MAX_PARTICIPANTS ||
    !Array.isArray(value.events) ||
    value.events.length > MAX_EVENTS_PER_SESSION
  ) {
    fail("Одна из турнирных сессий имеет повреждённую структуру.");
  }

  if (
    value.gameType !== undefined &&
    value.gameType !== "standard" &&
    value.gameType !== "horse"
  ) {
    fail("У турнира " + value.id + " указана неизвестная разновидность игры.");
  }

  if (
    value.processedRemoteCommands !== undefined &&
    !Array.isArray(value.processedRemoteCommands)
  ) {
    fail("Журнал удалённых команд турнира " + value.id + " повреждён.");
  }

  const participantIds: string[] = [];
  const entryIds: string[] = [];
  for (const participant of value.participants) {
    if (!isRecord(participant) || typeof participant.id !== "string") {
      fail("Список участников турнира " + value.id + " повреждён.");
    }
    participantIds.push(participant.id);
    if (!Array.isArray(participant.entries)) {
      fail("Финансовый журнал участника турнира " + value.id + " повреждён.");
    }
    for (const entry of participant.entries) {
      if (!isRecord(entry) || typeof entry.id !== "string") {
        fail("Запись взноса турнира " + value.id + " повреждена.");
      }
      entryIds.push(entry.id);
    }
  }

  assertUnique(participantIds, "Повторяются ID участников турнира " + value.id);
  assertUnique(
    entryIds,
    "Повторяются ID финансовых записей турнира " + value.id,
  );

  const commandIds: string[] = [];
  for (const command of value.processedRemoteCommands ?? []) {
    if (!isRecord(command) || typeof command.commandId !== "string") {
      fail("Журнал удалённых команд турнира " + value.id + " повреждён.");
    }
    commandIds.push(command.commandId);
  }
  assertUnique(
    commandIds,
    "Повторяются ID удалённых команд турнира " + value.id,
  );
}

function validateRawTemplate(
  value: unknown,
): asserts value is Record<string, unknown> {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id.trim()) {
    fail("Один из шаблонов турнира имеет повреждённую структуру.");
  }
}

export function prepareTournamentBackupImport(
  rawBackup: string,
): PreparedTournamentBackupImport {
  const backup = parseAppBackup(rawBackup);
  const storedTournamentState = backup.data["raise-up-tournaments"];

  if (storedTournamentState === null) {
    return {
      sourceApp: backup.app,
      backupCreatedAt: backup.createdAt,
      sourceStoreVersion: null,
      sessions: [],
      templates: [],
      activeSessionId: null,
      participantCount: 0,
      eventCount: 0,
      warnings: [
        "Резервная копия не содержит сохранённых турниров и шаблонов.",
        "Настройки таймера, данные H.O.R.S.E. и сохранённые списки игроков остаются в исходном JSON-файле и не импортируются в SQLite.",
      ],
    };
  }

  if (
    !isRecord(storedTournamentState) ||
    !isRecord(storedTournamentState.state)
  ) {
    fail("Хранилище турниров в резервной копии повреждено.");
  }

  const version = storedTournamentState.version;
  if (
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    !SUPPORTED_STORE_VERSIONS.has(version)
  ) {
    fail("Версия хранилища турниров не поддерживается для импорта.");
  }

  const state = storedTournamentState.state;
  const rawSessions = getArray(state, "sessions", MAX_SESSIONS);
  const rawTemplates = getArray(state, "templates", MAX_TEMPLATES);

  rawSessions.forEach(validateRawSession);
  rawTemplates.forEach(validateRawTemplate);

  const rawSessionIds = rawSessions.map(
    (session) => (session as Record<string, unknown>).id as string,
  );
  const rawTemplateIds = rawTemplates.map(
    (template) => (template as Record<string, unknown>).id as string,
  );
  assertUnique(rawSessionIds, "В резервной копии повторяются ID турниров");
  assertUnique(rawTemplateIds, "В резервной копии повторяются ID шаблонов");

  const rawActiveSessionId = state.activeSessionId;
  if (
    rawActiveSessionId !== undefined &&
    rawActiveSessionId !== null &&
    (typeof rawActiveSessionId !== "string" ||
      !rawSessionIds.includes(rawActiveSessionId))
  ) {
    fail("Активный турнир в резервной копии не найден в списке турниров.");
  }

  const normalized = migrateTournamentStore(state, version);
  if (
    normalized.sessions.length !== rawSessions.length ||
    normalized.templates.length !== rawTemplates.length
  ) {
    fail(
      "Часть турниров или шаблонов не прошла проверку. Импорт остановлен, чтобы не потерять данные.",
    );
  }

  const templatesById = new Set(
    normalized.templates.map((template) => template.id),
  );
  const allEventIds: string[] = [];
  let participantCount = 0;
  let eventCount = 0;

  for (const rawValue of rawSessions) {
    const rawSession = rawValue as Record<string, unknown>;
    const session = normalized.sessions.find(
      (item) => item.id === rawSession.id,
    );
    if (!session) {
      fail("Не удалось сопоставить турнир после проверки резервной копии.");
    }

    if (
      session.participants.length !==
        (rawSession.participants as unknown[]).length ||
      session.events.length !== (rawSession.events as unknown[]).length
    ) {
      fail(
        "Турнир " +
          session.name +
          " содержит записи неподдерживаемого формата.",
      );
    }

    if (
      rawSession.processedRemoteCommands !== undefined &&
      session.processedRemoteCommands?.length !==
        (rawSession.processedRemoteCommands as unknown[]).length
    ) {
      fail(
        "Журнал команд турнира " +
          session.name +
          " содержит неподдерживаемые записи.",
      );
    }

    if (
      rawSession.icmSettlement !== undefined &&
      session.icmSettlement === undefined
    ) {
      fail("Выплаты ICM турнира " + session.name + " повреждены.");
    }

    const rawTimer = rawSession.timer;
    if (
      isRecord(rawTimer) &&
      rawTimer.currentRowIndex !== session.timer.currentRowIndex
    ) {
      fail(
        "Позиция таймера турнира " +
          session.name +
          " выходит за границы структуры.",
      );
    }

    if (session.templateId !== null && !templatesById.has(session.templateId)) {
      fail("Для турнира " + session.name + " не найден сохранённый шаблон.");
    }

    for (const event of session.events) {
      allEventIds.push(event.id);
    }
    participantCount += session.participants.length;
    eventCount += session.events.length;
  }

  assertUnique(allEventIds, "В резервной копии повторяются ID событий");

  return {
    sourceApp: backup.app,
    backupCreatedAt: backup.createdAt,
    sourceStoreVersion: version,
    sessions: normalized.sessions,
    templates: normalized.templates,
    activeSessionId: normalized.activeSessionId,
    participantCount,
    eventCount,
    warnings: [
      "В SQLite будут импортированы только турниры, участники, финансовые записи, история операций и шаблоны турниров.",
      "Настройки классического таймера, данные H.O.R.S.E. и сохранённые списки игроков остаются в исходном JSON-файле и не изменяются.",
      "Импорт добавляет данные и не удаляет существующие турниры или шаблоны.",
    ],
  };
}
