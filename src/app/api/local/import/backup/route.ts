import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { NextRequest } from "next/server";
import { prepareTournamentBackupImport } from "@/application/tournament/prepareTournamentBackupImport";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import {
  localServerError,
  localServerJson,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const CONFIRMATION_HEADER = "x-twosevencall-backup-confirmation";

type BackupBodyResult =
  { ok: true; text: string } | { ok: false; response: Response };

async function readBackupBody(request: NextRequest): Promise<BackupBodyResult> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return {
      ok: false,
      response: localServerError(
        "unsupported_media_type",
        "Ожидается JSON-файл резервной копии.",
        415,
      ),
    };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (
      !/^\d+$/.test(contentLength) ||
      !Number.isSafeInteger(Number(contentLength))
    ) {
      return {
        ok: false,
        response: localServerError(
          "invalid_content_length",
          "Размер файла указан неверно.",
          400,
        ),
      };
    }
    if (Number(contentLength) > MAX_BACKUP_BYTES) {
      return {
        ok: false,
        response: localServerError(
          "backup_too_large",
          "Размер резервной копии превышает 25 МБ.",
          413,
        ),
      };
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return {
      ok: false,
      response: localServerError(
        "empty_backup",
        "Файл резервной копии пуст.",
        400,
      ),
    };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      totalBytes += result.value.byteLength;
      if (totalBytes > MAX_BACKUP_BYTES) {
        await reader.cancel();
        return {
          ok: false,
          response: localServerError(
            "backup_too_large",
            "Размер резервной копии превышает 25 МБ.",
            413,
          ),
        };
      }
      chunks.push(result.value);
    }

    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks),
    );
    if (!text.trim()) {
      return {
        ok: false,
        response: localServerError(
          "empty_backup",
          "Файл резервной копии пуст.",
          400,
        ),
      };
    }
    return { ok: true, text };
  } catch {
    return {
      ok: false,
      response: localServerError(
        "invalid_backup_encoding",
        "Не удалось прочитать файл резервной копии.",
        400,
      ),
    };
  } finally {
    reader.releaseLock();
  }
}

function removeSqliteBackupFiles(backupPath: string): void {
  for (const suffix of ["", "-shm", "-wal", "-journal"]) {
    rmSync(backupPath + suffix, { force: true });
  }
}

async function createPreImportBackup(
  dataDirectory: string,
  backupTo: (destinationPath: string) => Promise<void>,
): Promise<{ path: string; fileName: string }> {
  const backupDirectory = join(dataDirectory, "backups");
  mkdirSync(backupDirectory, { recursive: true });

  const fileName =
    "twosevencall-before-import-" + Date.now() + "-" + randomUUID() + ".sqlite";
  const backupPath = join(backupDirectory, fileName);

  try {
    await backupTo(backupPath);
    const inspection = new Database(backupPath, {
      fileMustExist: true,
    });
    try {
      const journalMode = inspection.pragma("journal_mode = DELETE", {
        simple: true,
      });
      const integrity = inspection.pragma("integrity_check", { simple: true });
      const version = Number(
        inspection.pragma("user_version", { simple: true }) ?? 0,
      );
      if (
        journalMode !== "delete" ||
        integrity !== "ok" ||
        version !== 4
      ) {
        throw new Error("Pre-import database backup failed validation.");
      }
    } finally {
      inspection.close();
    }
    for (const suffix of ["-shm", "-wal", "-journal"]) {
      rmSync(backupPath + suffix, { force: true });
    }
    return { path: backupPath, fileName };
  } catch (error) {
    removeSqliteBackupFiles(backupPath);
    throw error;
  }
}

export async function POST(request: NextRequest) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const action = new URL(request.url).searchParams.get("action") ?? "preview";
  if (action !== "preview" && action !== "apply") {
    return localServerError(
      "invalid_import_action",
      "Неизвестный режим импорта резервной копии.",
      400,
    );
  }

  const body = await readBackupBody(request);
  if (!body.ok) return body.response;

  let prepared: ReturnType<typeof prepareTournamentBackupImport>;
  try {
    prepared = prepareTournamentBackupImport(body.text);
  } catch (error) {
    return localServerJson(
      {
        error: "invalid_backup",
        message:
          error instanceof Error
            ? error.message
            : "Резервная копия не прошла проверку.",
      },
      400,
    );
  }

  const sourceHash = createHash("sha256")
    .update(body.text, "utf8")
    .digest("hex");
  const summary = {
    sourceHash,
    sourceApp: prepared.sourceApp,
    backupCreatedAt: prepared.backupCreatedAt,
    sourceStoreVersion: prepared.sourceStoreVersion,
    sessions: prepared.sessions.length,
    templates: prepared.templates.length,
    participants: prepared.participantCount,
    events: prepared.eventCount,
    warnings: prepared.warnings,
  };

  if (action === "preview") {
    return localServerJson({ status: "preview", ...summary });
  }

  if (request.headers.get(CONFIRMATION_HEADER) !== sourceHash) {
    return localServerError(
      "backup_confirmation_required",
      "Сначала проверьте резервную копию. Подтверждение должно совпадать с её контрольной суммой.",
      409,
    );
  }

  if (prepared.sessions.length === 0 && prepared.templates.length === 0) {
    return localServerError(
      "empty_tournament_backup",
      "В резервной копии нет турниров или шаблонов для импорта в SQLite.",
      422,
    );
  }

  let preImportBackup: { path: string; fileName: string };
  try {
    preImportBackup = await createPreImportBackup(
      access.runtime.config.dataDirectory,
      (destinationPath) => access.runtime.repository.backupTo(destinationPath),
    );
  } catch {
    return localServerError(
      "pre_import_backup_failed",
      "Не удалось создать и проверить резервную копию текущей базы. Импорт не выполнялся.",
      503,
    );
  }

  try {
    const result = await access.runtime.repository.importBackup({
      sourceHash,
      importedAt: Date.now(),
      sessions: prepared.sessions,
      templates: prepared.templates,
    });

    if (result.status === "conflict") {
      removeSqliteBackupFiles(preImportBackup.path);
      return localServerJson(
        {
          error: "backup_import_conflict",
          message:
            "В базе уже есть записи с такими ID. Существующие данные не изменены.",
          conflicts: result,
        },
        409,
      );
    }

    if (result.status === "duplicate") {
      removeSqliteBackupFiles(preImportBackup.path);
    }

    return localServerJson({
      status: result.status,
      sessionsImported: result.sessionsImported,
      templatesImported: result.templatesImported,
      ...(result.status === "imported"
        ? { preImportBackup: preImportBackup.fileName }
        : {}),
      warnings: prepared.warnings,
    });
  } catch {
    return localServerError(
      "backup_import_failed",
      "Импорт не завершён. Транзакция SQLite отменена; резервная копия до импорта сохранена.",
      503,
    );
  }
}
