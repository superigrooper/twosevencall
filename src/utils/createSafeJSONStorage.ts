import { createJSONStorage } from "zustand/middleware";

export const STORAGE_RECOVERY_EVENT = "twosevencall:storage-recovery";

export type StorageRecoveryIssue =
  | "corrupt-data"
  | "write-failed"
  | "read-failed"
  | "write-conflict"
  | "remove-failed";

export interface StorageRecoveryNotice {
  id: string;
  storeName: string;
  issue: StorageRecoveryIssue;
  message: string;
  rawValue: string | null;
  externalValue: string | null;
  backupKey: string | null;
  backupSaved: boolean;
  timestamp: number;
}

let noticeSequence = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidEnvelope(value: unknown): boolean {
  return (
    isRecord(value) &&
    isRecord(value.state) &&
    (value.version === undefined || Number.isSafeInteger(value.version))
  );
}

function notifyStorageRecovery(
  notice: Omit<StorageRecoveryNotice, "id" | "timestamp">,
): void {
  if (typeof window === "undefined") return;

  const detail: StorageRecoveryNotice = {
    ...notice,
    id: `${Date.now()}-${++noticeSequence}`,
    timestamp: Date.now(),
  };

  try {
    const event = new Event(
      STORAGE_RECOVERY_EVENT,
    ) as CustomEvent<StorageRecoveryNotice>;
    Object.defineProperty(event, "detail", { value: detail });
    window.dispatchEvent(event);
  } catch {
    // Recovery notifications must never break the application state update.
  }
}

export function notifyExternalStorageChange(
  name: string,
  externalValue: string | null,
): void {
  notifyStorageRecovery({
    storeName: name,
    issue: "write-conflict",
    message:
      "Другая вкладка изменила сохранённые данные активного режима. Эта вкладка не применит чужую запись автоматически, чтобы не менять ход текущей игры. Скачайте сохранённую версию и согласуйте изменения после завершения активной сессии.",
    rawValue: externalValue,
    externalValue: null,
    backupKey: null,
    backupSaved: false,
  });
}

export interface CorruptStorageRecoveryResult {
  backupKey: string | null;
  backupSaved: boolean;
  sourceRemoved: boolean;
}

export function notifyStorageAccessFailure(
  name: string,
  issue: "read-failed" | "write-failed",
  rawValue: string | null = null,
): void {
  notifyStorageRecovery({
    storeName: name,
    issue,
    message:
      issue === "read-failed"
        ? "Браузер не разрешил прочитать локальные данные. Запись заблокирована, чтобы не затереть существующее содержимое."
        : "Браузер не смог сохранить последние изменения. Скачайте копию данных и проверьте свободное место и разрешения хранилища.",
    rawValue,
    externalValue: null,
    backupKey: null,
    backupSaved: false,
  });
}

function preserveInvalidItem(
  name: string,
  rawValue: string,
  lastKnownValues: Map<string, string | null>,
  protectedNames: Set<string>,
): CorruptStorageRecoveryResult {
  const timestamp = Date.now();
  const backupKey = `twosevencall:recovery:${encodeURIComponent(name)}:${timestamp}:${++noticeSequence}`;
  let backupSaved = false;
  let sourceRemoved = false;

  try {
    localStorage.setItem(backupKey, rawValue);
    backupSaved = true;
  } catch {
    // The original value must remain untouched when a recovery copy cannot be saved.
  }

  if (backupSaved) {
    try {
      localStorage.removeItem(name);
      sourceRemoved = true;
      lastKnownValues.set(name, null);
    } catch {
      // The recovery copy is safe, but keep the original item and block replacement.
      protectedNames.add(name);
      lastKnownValues.set(name, rawValue);
    }
  } else {
    protectedNames.add(name);
    lastKnownValues.set(name, rawValue);
  }

  notifyStorageRecovery({
    storeName: name,
    issue: "corrupt-data",
    message:
      backupSaved && sourceRemoved
        ? "Найдено повреждённое сохранённое состояние. Копия исходных данных сохранена перед восстановлением."
        : backupSaved
          ? "Резервная копия создана, но исходную запись не удалось удалить. Исходные данные оставлены без изменений."
          : "Найдено повреждённое сохранённое состояние. Не удалось создать резервную копию, поэтому исходная запись оставлена без изменений.",
    rawValue,
    externalValue: null,
    backupKey: backupSaved ? backupKey : null,
    backupSaved,
  });

  return {
    backupKey: backupSaved ? backupKey : null,
    backupSaved,
    sourceRemoved,
  };
}

export function preserveCorruptStorageValue(
  name: string,
  rawValue: string,
): CorruptStorageRecoveryResult {
  return preserveInvalidItem(
    name,
    rawValue,
    new Map<string, string | null>(),
    new Set<string>(),
  );
}

export default function createSafeJSONStorage<State>(
  shouldPersist: () => boolean = () => true,
) {
  const lastKnownValues = new Map<string, string | null>();
  const protectedNames = new Set<string>();
  const conflictedNames = new Set<string>();

  return createJSONStorage<State>(() => ({
    getItem(name) {
      let rawValue: string | null;

      try {
        rawValue = localStorage.getItem(name);
      } catch {
        protectedNames.add(name);
        lastKnownValues.delete(name);
        notifyStorageRecovery({
          storeName: name,
          issue: "read-failed",
          message:
            "Браузер не разрешил прочитать локальные данные. Запись заблокирована, чтобы не затереть существующее содержимое. После восстановления доступа перезагрузите страницу.",
          rawValue: null,
          externalValue: null,
          backupKey: null,
          backupSaved: false,
        });
        return null;
      }

      protectedNames.delete(name);
      lastKnownValues.set(name, rawValue);
      conflictedNames.delete(name);
      if (rawValue === null) return null;

      try {
        const parsed: unknown = JSON.parse(rawValue);
        if (!isValidEnvelope(parsed)) {
          preserveInvalidItem(name, rawValue, lastKnownValues, protectedNames);
          return null;
        }
      } catch {
        preserveInvalidItem(name, rawValue, lastKnownValues, protectedNames);
        return null;
      }

      return rawValue;
    },
    setItem(name, value) {
      if (
        !shouldPersist() ||
        protectedNames.has(name) ||
        conflictedNames.has(name)
      ) {
        return;
      }

      try {
        if (lastKnownValues.has(name)) {
          const currentValue = localStorage.getItem(name);
          const expectedValue = lastKnownValues.get(name) ?? null;

          if (currentValue !== expectedValue) {
            conflictedNames.add(name);
            notifyStorageRecovery({
              storeName: name,
              issue: "write-conflict",
              message:
                "Другая вкладка уже обновила эти данные. Запись из этой вкладки отменена, чтобы не затереть более новую версию.",
              rawValue: value,
              externalValue: currentValue,
              backupKey: null,
              backupSaved: false,
            });
            return;
          }
        }

        localStorage.setItem(name, value);
        lastKnownValues.set(name, value);
      } catch {
        notifyStorageRecovery({
          storeName: name,
          issue: "write-failed",
          message:
            "Браузер не смог сохранить последние изменения. Скачайте копию данных и проверьте свободное место и разрешения хранилища.",
          rawValue: value,
          externalValue: null,
          backupKey: null,
          backupSaved: false,
        });
      }
    },
    removeItem(name) {
      try {
        localStorage.removeItem(name);
        lastKnownValues.delete(name);
        protectedNames.delete(name);
        conflictedNames.delete(name);
      } catch {
        notifyStorageRecovery({
          storeName: name,
          issue: "remove-failed",
          message:
            "Браузер не смог удалить локальные данные. Проверьте разрешения хранилища.",
          rawValue: null,
          externalValue: null,
          backupKey: null,
          backupSaved: false,
        });
      }
    },
  }));
}
