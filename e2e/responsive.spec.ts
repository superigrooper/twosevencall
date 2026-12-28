import { expect, type Locator, type Page, test } from "@playwright/test";

const viewports = [
  { name: "мобильном экране 320 px", width: 320, height: 800 },
  { name: "планшете 768 px", width: 768, height: 1024 },
  { name: "десктопе 1280 px", width: 1280, height: 900 },
] as const;

const routes = [
  { path: "/", ready: 'main a[href="/timer"]' },
  { path: "/tournaments", ready: "h1" },
  { path: "/tournaments/new", ready: "h1" },
  {
    path: "/tournaments/session",
    ready: "text=Турнир не найден или был удалён.",
  },
  {
    path: "/tournaments/responsive-audit-missing",
    ready: "text=Турнир не найден или был удалён.",
  },
  { path: "/timer", ready: '[data-testid="timer-level"]' },
  { path: "/timer/constructor", ready: '[data-testid="timer-level"]' },
  { path: "/horse", ready: "h1" },
  { path: "/tools", ready: "h1" },
  { path: "/calculator", ready: "h1" },
  { path: "/color-up", ready: "h1" },
  { path: "/info", ready: "h1" },
  { path: "/contacts", ready: "h1" },
  { path: "/backup", ready: "h1" },
  { path: "/guide", ready: "h1" },
] as const;

async function expectNoHorizontalOverflow(page: Page, route: string) {
  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: Math.max(
      document.documentElement.scrollWidth,
      document.body.scrollWidth,
    ),
  }));

  expect(
    dimensions.documentWidth,
    `Горизонтальное переполнение на странице ${route}: документ ${dimensions.documentWidth}px, окно ${dimensions.viewportWidth}px`,
  ).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
}

async function expectInsideViewport(locator: Locator, viewportWidth: number) {
  const bounds = await locator.boundingBox();

  if (!bounds) {
    throw new Error("Элемент должен иметь видимую область");
  }

  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewportWidth + 1);
}

test.describe("Адаптивность интерфейса", () => {
  for (const viewport of viewports) {
    test(`основные страницы не переполняют ширину на ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      for (const route of routes) {
        await page.goto(route.path);
        await expect(page.locator(route.ready).first()).toBeVisible();
        await expectNoHorizontalOverflow(page, route.path);
      }
    });

    test(`основные элементы управления доступны на ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      await page.goto("/guide");
      const homeLink = page.getByTestId("app-brand-link");
      const headerActions = page.getByTestId("app-top-bar-actions");

      await expect(homeLink).toBeVisible();
      await expect(homeLink).toHaveAttribute("href", "/");
      await expect(
        headerActions.getByTestId("app-online-status"),
      ).toBeVisible();
      await expect(
        headerActions.getByRole("button", { name: "Темно: темная тема" }),
      ).toBeVisible();
      await expect(
        headerActions.getByRole("button", { name: "Светло: светлая тема" }),
      ).toBeVisible();
      await expect(headerActions.getByRole("link")).toHaveCount(0);
      await expect(
        headerActions.getByRole("button", {
          name: /Как установить TWOSEVENCALL|Установить TWOSEVENCALL/,
        }),
      ).toHaveCount(0);
      await expectInsideViewport(homeLink, viewport.width);

      await page.goto("/info");
      const installButton = page.getByRole("button", {
        name: /Как установить TWOSEVENCALL|Установить TWOSEVENCALL/,
      });
      await expect(installButton).toBeVisible();
      await expectInsideViewport(installButton, viewport.width);

      await page.goto("/");
      const mainCards = page.locator("main a[href]");
      await expect(mainCards).toHaveCount(7);
      for (let index = 0; index < 7; index += 1) {
        await expectInsideViewport(mainCards.nth(index), viewport.width);
      }

      await page.goto("/timer");
      const startButton = page.getByRole("button", {
        name: "Старт",
        exact: true,
      });
      const previousLevelButton = page.getByRole("button", {
        name: "Предыдущий уровень",
      });
      const nextLevelButton = page.getByRole("button", {
        name: "След. Ур.",
        exact: true,
      });
      const fullscreenButton = page.getByRole("button", {
        name: "Перейти в полноэкранный режим",
      });

      await expect(startButton).toBeVisible();
      await expect(previousLevelButton).toBeVisible();
      await expect(nextLevelButton).toBeVisible();
      await expect(fullscreenButton).toBeVisible();
      await expectInsideViewport(startButton, viewport.width);
      await expectInsideViewport(previousLevelButton, viewport.width);
      await expectInsideViewport(nextLevelButton, viewport.width);
      await expectInsideViewport(fullscreenButton, viewport.width);

      await startButton.click();
      const pauseButton = page.getByRole("button", {
        name: "Пауза",
        exact: true,
      });
      await expect(pauseButton).toBeVisible();
      await expectInsideViewport(pauseButton, viewport.width);
      await pauseButton.click();

      await page.goto("/horse");
      await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
      const startTournamentButton = page.getByRole("button", {
        name: "Начать кеш-игру",
        exact: true,
      });
      await expect(startTournamentButton).toBeVisible();
      await expectInsideViewport(startTournamentButton, viewport.width);

      const playerCount = page.getByRole("spinbutton", {
        name: "Игроков за столом",
      });
      await expect(playerCount).toBeVisible();
      await expectInsideViewport(playerCount, viewport.width);

      const topBar = page.getByTestId("app-top-bar");
      const topBarPrimary = page.getByTestId("app-top-bar-primary");
      const topBarActions = page.getByTestId("app-top-bar-actions");
      await expect(topBar).toBeVisible();

      const topBarDimensions = await topBar.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(topBarDimensions.scrollWidth).toBeLessThanOrEqual(
        topBarDimensions.clientWidth + 1,
      );

      const [primaryBounds, actionsBounds] = await Promise.all([
        topBarPrimary.boundingBox(),
        topBarActions.boundingBox(),
      ]);
      if (!primaryBounds || !actionsBounds) {
        throw new Error("Элементы верхней панели должны иметь размеры");
      }
      expect(actionsBounds.x).toBeGreaterThanOrEqual(
        primaryBounds.x + primaryBounds.width - 1,
      );
      const primaryCenterY = primaryBounds.y + primaryBounds.height / 2;
      const actionsCenterY = actionsBounds.y + actionsBounds.height / 2;
      expect(Math.abs(actionsCenterY - primaryCenterY)).toBeLessThanOrEqual(1);

      await page.goto("/tournaments/new");
      await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
      await page
        .getByRole("button", { name: "Настроить сетку вручную" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Ручная настройка структуры" }),
      ).toBeVisible();

      const structureList = page.getByTestId("tournament-structure-list");
      const structureRows = structureList.getByTestId(
        "tournament-structure-row",
      );
      await expect(structureRows.first()).toBeVisible();

      const structureDimensions = await structureList.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        rows: Array.from(
          element.querySelectorAll<HTMLElement>(
            '[data-testid="tournament-structure-row"]',
          ),
        ).map((row) => ({
          clientWidth: row.clientWidth,
          scrollWidth: row.scrollWidth,
        })),
      }));
      expect(structureDimensions.scrollWidth).toBeLessThanOrEqual(
        structureDimensions.clientWidth + 1,
      );
      for (const row of structureDimensions.rows) {
        expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      }

      const firstStructureRow = structureRows.first();
      const structureInputs = [
        page.getByRole("spinbutton", {
          name: "Большой блайнд, Уровень 1",
          exact: true,
        }),
        page.getByRole("spinbutton", { name: "Анте, Уровень 1", exact: true }),
        page.getByRole("spinbutton", {
          name: "Длительность, Уровень 1",
          exact: true,
        }),
      ];
      for (const input of structureInputs) {
        await expect(input).toBeVisible();
        const [rowBounds, inputBounds] = await Promise.all([
          firstStructureRow.boundingBox(),
          input.boundingBox(),
        ]);
        if (!rowBounds || !inputBounds) {
          throw new Error("Поля уровня должны иметь видимую область");
        }
        expect(inputBounds.x).toBeGreaterThanOrEqual(rowBounds.x);
        expect(inputBounds.x + inputBounds.width).toBeLessThanOrEqual(
          rowBounds.x + rowBounds.width + 1,
        );
      }
    });
  }

  for (const viewport of viewports) {
    test(`диалог подтверждения не выходит за границы экрана и сохраняет клавиатурный фокус на ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/horse");
      await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
      await page
        .getByRole("spinbutton", { name: "Игроков за столом" })
        .fill("2");
      await page.getByRole("button", { name: "Начать кеш-игру" }).click();
      await page.getByRole("button", { name: /Раздача завершена/ }).click();

      const resetButton = page.getByRole("button", {
        name: "Сбросить",
        exact: true,
      });
      await resetButton.click();

      const dialog = page.getByRole("alertdialog");
      const panel = page.getByTestId("app-dialog-panel");
      const cancelButton = dialog.getByRole("button", { name: "Отмена" });
      const confirmButton = dialog.getByRole("button", {
        name: "Сбросить турнир",
      });

      await expect(dialog).toBeVisible();
      await expect(cancelButton).toBeFocused();
      await expectInsideViewport(panel, viewport.width);
      const panelDimensions = await panel.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(panelDimensions.scrollWidth).toBeLessThanOrEqual(
        panelDimensions.clientWidth + 1,
      );
      await expectInsideViewport(cancelButton, viewport.width);
      await expectInsideViewport(confirmButton, viewport.width);

      await page.keyboard.press("Shift+Tab");
      await expect(confirmButton).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(cancelButton).toBeFocused();
      await page.keyboard.press("Escape");

      await expect(dialog).toHaveCount(0);
      await expect(resetButton).toBeFocused();
    });
  }

  test("общая кнопка имеет заметные hover- и focus-состояния", async ({
    page,
  }) => {
    await page.goto("/backup");

    const button = page.getByRole("button", {
      name: "Скачать резервную копию",
    });
    const idleBackground = await button.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );

    await button.hover();
    await expect
      .poll(() =>
        button.evaluate((element) => getComputedStyle(element).backgroundColor),
      )
      .not.toBe(idleBackground);

    await button.focus();
    const focusStyle = await button.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: Number.parseFloat(style.outlineWidth),
      };
    });
    expect(focusStyle.outlineStyle).not.toBe("none");
    expect(focusStyle.outlineWidth).toBeGreaterThanOrEqual(2);
  });
});
