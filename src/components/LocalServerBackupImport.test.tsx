// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LocalServerBackupImport from "@/components/LocalServerBackupImport";
import { LanguageProvider } from "@/i18n/LanguageProvider";

const previewPayload = {
  status: "preview",
  sourceHash: "a".repeat(64),
  sourceApp: "twosevencall",
  backupCreatedAt: "2026-12-30T10:00:00.000Z",
  sourceStoreVersion: 4,
  sessions: 2,
  templates: 1,
  participants: 7,
  events: 13,
  warnings: [
    "В SQLite будут импортированы только турниры, участники, финансовые записи, история операций и шаблоны турниров.",
    "Настройки классического таймера, данные H.O.R.S.E. и сохранённые списки игроков остаются в исходном JSON-файле и не изменяются.",
    "Импорт добавляет данные и не удаляет существующие турниры или шаблоны.",
  ],
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderImport(onImported = vi.fn(async () => {})) {
  return {
    onImported,
    ...render(
      <LanguageProvider>
        <LocalServerBackupImport onImported={onImported} />
      </LanguageProvider>,
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LocalServerBackupImport", () => {
  it("previews a backup and imports it only after explicit confirmation", async () => {
    const rawBackup = JSON.stringify({ app: "twosevencall", schemaVersion: 1 });
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = String(input);
        if (path === "/api/local/import/backup?action=preview") {
          expect(init?.method).toBe("POST");
          expect(init?.body).toBe(rawBackup);
          return jsonResponse(previewPayload);
        }
        if (path === "/api/local/import/backup?action=apply") {
          expect(init?.method).toBe("POST");
          expect(init?.body).toBe(rawBackup);
          expect(
            new Headers(init?.headers).get(
              "x-twosevencall-backup-confirmation",
            ),
          ).toBe(previewPayload.sourceHash);
          return jsonResponse({
            status: "imported",
            sessionsImported: 2,
            templatesImported: 1,
            preImportBackup: "twosevencall-before-import.sqlite",
            warnings: previewPayload.warnings,
          });
        }
        throw new Error("Unexpected request: " + path);
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    const { onImported } = renderImport();

    const file = new File([rawBackup], "browser-backup.json", {
      type: "application/json",
    });
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve(rawBackup),
    });
    fireEvent.change(screen.getByTestId("local-backup-import-file"), {
      target: { files: [file] },
    });

    expect(
      await screen.findByText("Файл проверен: browser-backup.json"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Импорт добавляет данные и не удаляет существующие турниры или шаблоны.",
      ),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Импортировать в SQLite" }),
    );
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Подтвердить импорт" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(
      await screen.findByText(
        /Импорт завершён\. Добавлено турниров: 2; шаблонов: 1\./,
      ),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it("shows a validation error and does not offer import when the preview is rejected", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          error: "invalid_backup",
          message: "Версия хранилища турниров не поддерживается для импорта.",
        },
        400,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderImport();

    const file = new File(["{}"], "broken.json", { type: "application/json" });
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve("{}"),
    });
    fireEvent.change(screen.getByTestId("local-backup-import-file"), {
      target: { files: [file] },
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Версия хранилища турниров не поддерживается для импорта.",
    );
    expect(
      screen.queryByRole("button", { name: "Импортировать в SQLite" }),
    ).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
