import { expect, test } from "@playwright/test";

test("открывает подробное руководство по турнирному менеджеру из списка турниров", async ({
  page,
}) => {
  await page.goto("/tournaments");
  await page
    .getByRole("link", { name: /Руководство по турнирному менеджеру/ })
    .click();

  await expect(
    page.getByRole("heading", { name: "Турнирный менеджер" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Черновики и шаблоны — в чём разница",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Пять этапов создания турнира" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /Список участников, таймер и состояние конкретного турнира в шаблон не входят/,
    ),
  ).toBeVisible();
});

test("позволяет переходить между всеми этапами мастера без потери черновика", async ({
  page,
}) => {
  await page.goto("/tournaments/new");

  const progress = page.getByTestId("tournament-setup-progress");
  const playersStep = progress.getByRole("button", {
    name: "1 Игроки",
  });
  const blindsStep = progress.getByRole("button", {
    name: "2 Блайнды",
  });
  const reviewStep = progress.getByRole("button", {
    name: "5 Проверка",
  });

  await page.getByLabel("Название турнира").fill("Тестовый турнир");
  await reviewStep.click();
  await expect(reviewStep).toHaveAttribute("aria-current", "step");
  await expect(
    page.getByRole("heading", { name: "Проверка", exact: true }),
  ).toBeVisible();

  await blindsStep.click();
  await expect(blindsStep).toHaveAttribute("aria-current", "step");
  await expect(
    page.getByRole("heading", { name: "Блайнды", exact: true }),
  ).toBeVisible();

  const presetSelect = page.getByLabel("Готовая структура");
  await presetSelect.selectOption("regular");
  await expect(presetSelect).toHaveValue("regular");

  await playersStep.click();
  await expect(playersStep).toHaveAttribute("aria-current", "step");
  await expect(page.getByLabel("Название турнира")).toHaveValue(
    "Тестовый турнир",
  );
});

test("показывает понятную разницу между автосохранением черновика и шаблоном", async ({
  page,
}) => {
  await page.goto("/tournaments/new");

  await expect(
    page.getByText("Черновик сохраняется автоматически"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "К списку турниров" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Сохранить и выйти" }),
  ).toHaveCount(0);

  const saveTemplate = page.getByRole("button", {
    name: "Сохранить как шаблон",
  });
  await expect(saveTemplate).toBeVisible();
  await saveTemplate.click();
  const feedback = page.getByTestId("template-save-feedback");
  await expect(feedback).toContainText("Шаблон сохранён");
  await expect(feedback).toHaveCount(0, { timeout: 5000 });
});

test("корректно склоняет количество игроков в мастере", async ({ page }) => {
  await page.goto("/tournaments/new");

  const addPlayer = async (name: string) => {
    await page.getByLabel("Имя нового игрока").fill(name);
    await page.getByRole("button", { name: "+ Добавить игрока" }).click();
  };

  await expect(page.getByText("0 игроков", { exact: true })).toHaveCount(2);
  await addPlayer("Игрок 1");
  await expect(page.getByText("1 игрок", { exact: true })).toHaveCount(2);
  await addPlayer("Игрок 2");
  await expect(page.getByText("2 игрока", { exact: true })).toHaveCount(2);
  await addPlayer("Игрок 3");
  await addPlayer("Игрок 4");
  await addPlayer("Игрок 5");
  await expect(page.getByText("5 игроков", { exact: true })).toHaveCount(2);
});

test("предпросмотр структуры помещается без горизонтальной прокрутки на узких экранах", async ({
  page,
}) => {
  for (const width of [320, 360, 375, 390, 414, 430, 450]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tournaments/new");
    await page.getByRole("button", { name: "2 Блайнды" }).click();

    const viewport = page.getByTestId("tournament-structure-preview-scroll");
    const table = page.getByTestId("tournament-structure-preview-table");
    await expect(table).toBeVisible();

    const dimensions = await viewport.evaluate((element) => {
      const tableElement = element.querySelector("table");
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        tableWidth: tableElement?.getBoundingClientRect().width ?? 0,
        documentClientWidth: document.documentElement.clientWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
      };
    });

    expect(dimensions.scrollWidth).toBeLessThanOrEqual(
      dimensions.clientWidth + 1,
    );
    expect(dimensions.tableWidth).toBeLessThanOrEqual(
      dimensions.clientWidth + 1,
    );
    expect(dimensions.documentScrollWidth).toBeLessThanOrEqual(
      dimensions.documentClientWidth + 1,
    );
  }
});

test("показывает подтверждение после пересчёта последующих блайндов", async ({
  page,
}) => {
  await page.goto("/tournaments/new");
  await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
  await page.getByRole("button", { name: "Настроить сетку вручную" }).click();

  const recalculateButton = page
    .getByTestId("tournament-structure-recalculate")
    .first();
  await expect(recalculateButton).toBeEnabled();
  await recalculateButton.click();

  const dialog = page.getByRole("dialog", { name: "Блайнды пересчитаны" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    "Значения больших блайндов для последующих уровней пересчитаны",
  );
  await dialog.getByRole("button", { name: "Понятно" }).click();
  await expect(dialog).toHaveCount(0);
});

test("растягивает основные кнопки и выравнивает поля сетки на мобильных разрешениях", async ({
  page,
}) => {
  for (const width of [320, 360, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tournaments");

    const tournamentsMain = page.getByTestId("app-content-container");
    const createTournamentButton = page.getByRole("link", {
      name: "Создать турнир",
    });
    const [tournamentsBounds, createBounds] = await Promise.all([
      tournamentsMain.boundingBox(),
      createTournamentButton.boundingBox(),
    ]);
    if (!tournamentsBounds || !createBounds) {
      throw new Error("Кнопка создания турнира должна иметь размеры");
    }
    expect(createBounds.width).toBeGreaterThanOrEqual(
      tournamentsBounds.width - 2,
    );

    await page.goto("/tournaments/new");

    const nextButton = page.getByRole("button", {
      name: /Далее: Блайнды/,
    });
    const [mainBounds, nextBounds] = await Promise.all([
      page.getByTestId("app-content-container").boundingBox(),
      nextButton.boundingBox(),
    ]);
    if (!mainBounds || !nextBounds) {
      throw new Error(
        "Основная кнопка и контейнер мастера должны иметь размеры",
      );
    }
    expect(nextBounds.width).toBeGreaterThanOrEqual(mainBounds.width - 2);

    const addPlayerButton = page.getByRole("button", {
      name: "+ Добавить игрока",
    });
    const saveTemplateButton = page.getByRole("button", {
      name: "Сохранить как шаблон",
    });
    for (const button of [addPlayerButton, saveTemplateButton]) {
      const [bounds, availableWidth] = await Promise.all([
        button.boundingBox(),
        button.evaluate((element) => {
          const parent = element.parentElement;
          if (!parent) return 0;
          const styles = window.getComputedStyle(parent);
          return (
            parent.clientWidth -
            Number.parseFloat(styles.paddingLeft) -
            Number.parseFloat(styles.paddingRight)
          );
        }),
      ]);
      if (!bounds) throw new Error("Кнопка мастера должна иметь размеры");
      expect(bounds.width).toBeGreaterThanOrEqual(availableWidth - 2);
    }

    await nextButton.click();
    await page.getByRole("button", { name: "Настроить сетку вручную" }).click();

    const firstRow = page.getByTestId("tournament-structure-row").first();
    const fieldLabels = [
      "Большой блайнд, Уровень 1",
      "Малый блайнд, Уровень 1",
      "Анте, Уровень 1",
      "Длительность, Уровень 1",
    ];
    const widths: number[] = [];
    for (const label of fieldLabels) {
      const field = firstRow.getByRole("spinbutton", {
        name: label,
        exact: true,
      });
      await expect(field).toBeVisible();
      const bounds = await field.boundingBox();
      if (!bounds) throw new Error(`Поле «${label}» должно иметь размеры`);
      widths.push(bounds.width);
    }
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);

    const insertTrigger = page
      .getByTestId("tournament-structure-insert-trigger")
      .first();
    await expect(insertTrigger).toBeVisible();
    await expect(insertTrigger).toHaveCSS("cursor", "pointer");
    const triggerBounds = await insertTrigger.boundingBox();
    if (!triggerBounds) {
      throw new Error("Кнопка добавления должна иметь размеры");
    }
    expect(triggerBounds.width).toBeGreaterThanOrEqual(32);
    expect(triggerBounds.height).toBeGreaterThanOrEqual(32);
    await insertTrigger.click();
    await expect(
      page.getByTestId("tournament-structure-insertion-menu"),
    ).toBeVisible();
  }
});

test("выравнивает поле и кнопку добавления игрока в одну строку на десктопе", async ({
  page,
}) => {
  for (const width of [1024, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tournaments/new");

    const input = page.getByLabel("Имя нового игрока");
    const button = page.getByRole("button", { name: "+ Добавить игрока" });
    const form = input.locator("xpath=..");

    const [inputBounds, buttonBounds, formBounds] = await Promise.all([
      input.boundingBox(),
      button.boundingBox(),
      form.boundingBox(),
    ]);

    if (!inputBounds || !buttonBounds || !formBounds) {
      throw new Error(
        "Поле, кнопка и форма добавления игрока должны иметь размеры",
      );
    }

    expect(Math.abs(inputBounds.y - buttonBounds.y)).toBeLessThanOrEqual(1);
    expect(inputBounds.width).toBeGreaterThan(buttonBounds.width);
    expect(buttonBounds.x + buttonBounds.width).toBeLessThanOrEqual(
      formBounds.x + formBounds.width + 1,
    );
  }
});
