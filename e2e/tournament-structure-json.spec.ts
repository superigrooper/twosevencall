import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

async function openTournamentStructureEditor(
  page: import("@playwright/test").Page,
) {
  await page.goto("/tournaments/new");
  await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
  await page.getByRole("button", { name: "Настроить сетку вручную" }).click();
  await expect(page.getByTestId("tournament-structure-editor")).toBeVisible();
}

test.describe("Импорт и экспорт кастомной структуры турнира", () => {
  test("выгружает структуру в JSON и загружает её обратно", async ({
    page,
  }) => {
    await openTournamentStructureEditor(page);
    await page
      .getByRole("checkbox", {
        name: "Разрешить нестандартные значения блайндов",
      })
      .check();

    const firstBigBlind = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    await firstBigBlind.fill("7");
    await firstBigBlind.blur();
    await expect(firstBigBlind).toHaveValue("7");

    const firstSmallBlind = page.getByRole("spinbutton", {
      name: "Малый блайнд, Уровень 1",
      exact: true,
    });
    await firstSmallBlind.fill("1.5");
    await firstSmallBlind.blur();
    await expect(firstSmallBlind).toHaveValue("1.5");

    await firstBigBlind.fill("11");
    await firstBigBlind.blur();
    await expect(firstBigBlind).toHaveValue("11");
    await expect(firstSmallBlind).toHaveValue("1.5");

    const presetName = page.getByLabel(/Сохранить структуру в/);
    await presetName.fill("E2E JSON структура");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "↓ Скачать JSON" }).click();
    const download = await downloadPromise;
    const expectedFilename =
      /^raise-up-e2e-json-структура-\d{4}-\d{2}-\d{2}\.json$/;
    await expect(page.locator('[data-file-download="true"]')).toHaveAttribute(
      "download",
      expectedFilename,
    );
    // Legacy Chromium may report a generic suggested name; the link attribute above is authoritative.
    expect(download.suggestedFilename()).toMatch(
      /^raise-up-e2e-json-структура-\d{4}-\d{2}-\d{2}\.json$|^download$/,
    );

    const downloadPath = await download.path();
    if (!downloadPath) throw new Error("JSON-файл не был сохранён Playwright.");
    const exportedFile = JSON.parse(await readFile(downloadPath, "utf8")) as {
      format: string;
      version: number;
      name: string;
      config: { startBB: number };
      customBlindValues: boolean;
      grid: Array<{
        sb: number | string;
        bb: number | string;
        duration: number;
      }>;
    };
    expect(exportedFile.format).toBe("raise-up-tournament-structure");
    expect(exportedFile.version).toBe(3);
    expect(exportedFile.name).toBe("E2E JSON структура");
    expect(exportedFile.customBlindValues).toBe(true);
    expect(exportedFile.config.startBB).toBe(2);
    expect(exportedFile.grid[0].bb).toBe(11);
    expect(exportedFile.grid[0].sb).toBe(1.5);
    expect(exportedFile.grid.length).toBeGreaterThan(0);

    await firstBigBlind.fill("13");
    await firstBigBlind.blur();
    await expect(firstBigBlind).toHaveValue("13");
    await firstSmallBlind.fill("2");
    await firstSmallBlind.blur();
    await expect(firstSmallBlind).toHaveValue("2");
    await page.getByTestId("tournament-structure-json-input").setInputFiles({
      name: download.suggestedFilename(),
      mimeType: "application/json",
      buffer: await readFile(downloadPath),
    });
    await expect(page.getByRole("alertdialog")).toContainText(
      "Импортированный JSON заменит текущие изменения",
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Заменить структуру" })
      .click();
    await expect(
      page.getByTestId("tournament-structure-json-status"),
    ).toContainText("Загружено:");
    await expect(firstBigBlind).toHaveValue("11");
    await expect(firstSmallBlind).toHaveValue("1.5");
    await expect(presetName).toHaveValue("E2E JSON структура");
    await expect(
      page.getByRole("checkbox", {
        name: "Разрешить нестандартные значения блайндов",
      }),
    ).toBeChecked();
  });



  test("сохраняет несохранённую сетку, если импорт JSON отменён", async ({ page }) => {
    await openTournamentStructureEditor(page);
    const firstBigBlind = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    await firstBigBlind.fill("13");
    await firstBigBlind.blur();
    await expect(firstBigBlind).toHaveValue("13");

    await page.getByTestId("tournament-structure-json-input").setInputFiles({
      name: "replacement.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({
        format: "raise-up-tournament-structure",
        version: 3,
        name: "Импортируемая сетка",
        config: {
          startBB: 2,
          levelDuration: 15,
          useAnte: false,
          anteMode: "standard",
          anteStartBB: 100,
          breakEvery: 4,
          breakDuration: 10,
        },
        customBlindValues: true,
        generationRule: {
          mode: "standard",
          value: 1,
          levelCount: 20,
          roundTo: 1,
        },
        structureSpec: {
          version: 1,
          levels: [{ bb: 2 }],
          breaks: [],
          rules: {
            sb: { type: "ratio", numerator: 1, denominator: 2 },
            ante: { type: "none" },
          },
        },
        grid: [{
          isBreak: false,
          levelNum: 1,
          labelText: "Уровень 1",
          sb: 1,
          bb: 2,
          ante: 0,
          duration: 15,
        }],
      })),
    });

    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Оставить текущую" })
      .click();
    await expect(firstBigBlind).toHaveValue("13");
    await expect(
      page.getByTestId("tournament-structure-json-status"),
    ).toContainText("Импорт отменён");
  });

  test("подтверждает пересоздание сетки, если ручные значения будут заменены", async ({ page }) => {
    await openTournamentStructureEditor(page);
    await page
      .getByRole("checkbox", {
        name: "Разрешить нестандартные значения блайндов",
      })
      .check();
    const firstBigBlind = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    await firstBigBlind.fill("777");
    await firstBigBlind.blur();
    await expect(firstBigBlind).toHaveValue("777");

    const regenerateButton = page.getByRole("button", {
      name: "Сформировать сетку по выбранному правилу",
    });
    await regenerateButton.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(
      "Ручные изменения в сетке не сохранятся.",
    );
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(firstBigBlind).toHaveValue("777");

    await regenerateButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Пересоздать сетку" })
      .click();
    await expect(firstBigBlind).not.toHaveValue("777");
  });

  test("не применяет повреждённый JSON и показывает понятную ошибку", async ({
    page,
  }) => {
    await openTournamentStructureEditor(page);
    const firstBigBlind = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    const originalValue = await firstBigBlind.inputValue();
    await page.getByTestId("tournament-structure-json-input").setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{not-json"),
    });
    await expect(
      page.getByTestId("tournament-structure-json-status"),
    ).toContainText("некорректный JSON");
    await expect(firstBigBlind).toHaveValue(originalValue);
  });

  test("не показывает редактор ручной сетки в классическом таймере", async ({
    page,
  }) => {
    await page.goto("/timer");
    await page.getByRole("button", { name: /Настройки/ }).click();
    await expect(page.getByTestId("tournament-structure-editor")).toHaveCount(
      0,
    );
  });
});
