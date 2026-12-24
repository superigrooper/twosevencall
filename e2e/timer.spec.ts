import { expect, test } from "@playwright/test";

function assertDefined<T>(value: T | null): asserts value is T {
  if (value === null) throw new Error("Ожидалось ненулевое значение");
}

test.describe("Классический таймер", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  });

  test("использует общие цвета темы и не создаёт горизонтальную прокрутку", async ({
    page,
  }) => {
    const timerCard = page.getByTestId("timer-card");
    const themeSelector = page.getByRole("group", { name: "Выбор темы" });

    for (const theme of [
      { name: "Темно: темная тема", className: "navy" },
      { name: "Светло: светлая тема", className: "light" },
    ]) {
      await themeSelector.getByRole("button", { name: theme.name }).click();
      await expect(page.locator("html")).toHaveClass(
        new RegExp(theme.className),
      );
      await expect(timerCard).toHaveClass(/bg-\[var\(--ru-color-surface\)\]/);
      await expect(timerCard).toHaveClass(
        /border-\[var\(--ru-color-border\)\]/,
      );

      for (const width of [320, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(scrollWidth).toBeLessThanOrEqual(width);
      }
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: "Настройки" }).click();
    const settingsPanel = page.getByTestId("timer-config-panel");
    await expect(settingsPanel).toBeVisible();
    await expect(settingsPanel.getByLabel("Стартовый ББ:")).toBeVisible();
    await expect(
      settingsPanel.getByRole("button", { name: /Применить настройки/ }),
    ).toBeVisible();

    await page.setViewportSize({ width: 320, height: 900 });
    const narrowScrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(narrowScrollWidth).toBeLessThanOrEqual(320);
  });

  test("подтверждает сброс прогресса при применении настроек", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Старт" }).click();
    await page.getByRole("button", { name: "Настройки" }).click();

    const applyButton = page.getByRole("button", {
      name: /Применить настройки и вернуться к таймеру/,
    });
    await applyButton.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(
      "Текущий игровой прогресс будет потерян.",
    );
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toHaveCount(0);

    await applyButton.click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Применить и сбросить" })
      .click();

    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  });

  test("подтверждает замену структуры после начала таймера", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Старт" }).click();
    await page.getByRole("button", { name: "Пресеты" }).click();
    await page.getByRole("button", { name: "Турбо", exact: true }).click();
    const selectPresetButton = page.getByRole("button", {
      name: "Выбрать пресет",
    });

    await selectPresetButton.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Сменить структуру и сбросить таймер?");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toHaveCount(0);

    await selectPresetButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Выбрать и сбросить" })
      .click();

    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  });

  test("выравнивает числовые поля настроек быстрой игры на разных ширинах", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Настройки" }).click();
    const settingsPanel = page.getByTestId("timer-config-panel");
    await expect(settingsPanel).toBeVisible();
    await page.getByLabel("Использовать анте:").check();

    const fieldLabels = [
      "Стартовый ББ:",
      "Время игрового отрезка (мин):",
      "Анте начиная с ББ ≥:",
      "Перерыв каждые (ур.):",
      "Длина перерыва (мин):",
    ];

    for (const width of [320, 375, 768, 1024, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });

      const rows = await Promise.all(
        fieldLabels.map(async (label) => {
          const input = settingsPanel.getByLabel(label);
          await expect(input).toBeVisible();
          const control = input.locator("xpath=..");
          const row = input.locator("xpath=../..");
          return {
            controlBounds: await control.boundingBox(),
            rowBounds: await row.boundingBox(),
            labelBounds: await row.locator("label").boundingBox(),
          };
        }),
      );

      const definedRows = rows.map((row) => {
        assertDefined(row.controlBounds);
        assertDefined(row.rowBounds);
        assertDefined(row.labelBounds);
        return row as {
          controlBounds: NonNullable<typeof row.controlBounds>;
          rowBounds: NonNullable<typeof row.rowBounds>;
          labelBounds: NonNullable<typeof row.labelBounds>;
        };
      });
      const reference = definedRows[0].controlBounds;

      for (const row of definedRows) {
        expect(Math.abs(row.controlBounds.x - reference.x)).toBeLessThanOrEqual(
          1,
        );
        expect(
          Math.abs(row.controlBounds.width - reference.width),
        ).toBeLessThanOrEqual(1);
        expect(row.labelBounds.x + row.labelBounds.width).toBeLessThanOrEqual(
          row.controlBounds.x,
        );
        expect(
          row.controlBounds.x + row.controlBounds.width,
        ).toBeLessThanOrEqual(width + 1);
      }

      const dimensions = await page.evaluate(() => ({
        viewportWidth: document.documentElement.clientWidth,
        documentWidth: Math.max(
          document.documentElement.scrollWidth,
          document.body.scrollWidth,
        ),
      }));
      expect(dimensions.documentWidth).toBeLessThanOrEqual(
        dimensions.viewportWidth + 1,
      );
    }
  });

  test("запускается, отсчитывает время и ставится на паузу", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-01-01T12:00:00") });

    const timerClock = page.getByTestId("timer-clock");
    const initialTime = (await timerClock.innerText()).trim();
    expect(initialTime).toMatch(/^\d{2}:\d{2}$/);

    await page.getByRole("button", { name: "Старт" }).click();
    await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();

    await page.clock.fastForward(1_200);
    await expect(timerClock).not.toHaveText(initialTime);

    await page.getByRole("button", { name: "Пауза" }).click();
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();

    const pausedTime = await timerClock.innerText();
    await page.clock.fastForward(3_000);
    await expect(timerClock).toHaveText(pausedTime);
  });

  test("сохраняет ход времени после ухода на главную и возвращения", async ({
    page,
  }) => {
    const startedAt = new Date("2026-01-01T12:00:00.000");
    await page.clock.setFixedTime(startedAt);
    await page.getByRole("button", { name: "Старт" }).click();

    await page.getByTestId("app-brand-link").click();
    await expect(page).toHaveURL(/\/$/);

    await page.clock.setFixedTime(
      new Date(startedAt.getTime() + 5 * 60 * 1000),
    );
    await page.locator('main a[href="/timer"]').click();

    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByTestId("timer-clock")).toHaveText("10:00");
  });

  test("пропускает уровни, полностью прошедшие во время сна устройства", async ({
    page,
  }) => {
    const startedAt = new Date("2026-01-01T12:00:00.000");
    await page.clock.setFixedTime(startedAt);
    await page.getByRole("button", { name: "Старт" }).click();

    await page.clock.setFixedTime(
      new Date(startedAt.getTime() + 20 * 60 * 1000),
    );

    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(page.getByTestId("timer-clock")).toHaveText("10:00");
  });

  test("возвращается на предыдущий уровень после случайного перехода вперёд", async ({
    page,
  }) => {
    const timerClock = page.getByTestId("timer-clock");
    const previousLevelButton = page.getByRole("button", {
      name: "Предыдущий уровень",
    });
    const initialTime = (await timerClock.innerText()).trim();

    await expect(previousLevelButton).toBeDisabled();
    await page.getByRole("button", { name: "След. Ур." }).click();
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(previousLevelButton).toBeEnabled();

    await previousLevelButton.click();

    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(timerClock).toHaveText(initialTime);
  });

  test("открывает отдельный режим для телевизора с крупными часами и блайндами", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(
      page.getByTestId("timer-control-buttons").getByRole("button"),
    ).toHaveCount(3);
    const displayActions = page.getByTestId("timer-display-actions");
    await expect(displayActions.getByRole("button")).toHaveCount(2);
    await expect(
      displayActions.getByRole("button", {
        name: "Перейти в полноэкранный режим",
      }),
    ).toHaveAttribute("title", "Открыть обычный полноэкранный режим");

    await page.getByRole("button", { name: "Режим для телевизора" }).click();
    await expect
      .poll(() =>
        page.getByTestId("timer-page").evaluate((element) => {
          return element === document.fullscreenElement;
        }),
      )
      .toBe(true);

    const tvCard = page.getByTestId("timer-tv-card");
    const tvClock = page.getByTestId("timer-tv-clock");
    await expect(tvCard).toBeVisible();
    await expect(
      tvCard.getByRole("group", { name: "Выбор темы" }),
    ).toBeVisible();
    await expect(
      page.getByTestId("timer-tv-controls").getByRole("button"),
    ).toHaveCount(3);
    await expect(tvClock).toHaveText(/^\d{2}:\d{2}$/);
    await expect(page.getByTestId("timer-tv-small-blind")).not.toBeEmpty();
    await expect(page.getByTestId("timer-tv-big-blind")).not.toBeEmpty();
    await expect(
      page.getByRole("button", { name: "Выйти из ТВ-режима" }),
    ).toBeVisible();

    await expect
      .poll(async () => (await tvCard.boundingBox())?.height ?? 0)
      .toBeGreaterThan(950);
    const cardBox = await tvCard.boundingBox();
    assertDefined(cardBox);
    expect(cardBox.width).toBeGreaterThan(1800);
    expect(cardBox.height).toBeGreaterThan(950);

    const clockFontSize = await tvClock.evaluate((element) =>
      Number.parseFloat(window.getComputedStyle(element).fontSize),
    );
    expect(clockFontSize).toBeGreaterThanOrEqual(250);

    await tvCard.getByRole("button", { name: "Темно: темная тема" }).click();
    await expect(page.locator("html")).toHaveClass(/navy/);
    await expect(tvCard).toBeVisible();

    await tvCard.getByRole("button", { name: "Светло: светлая тема" }).click();
    await expect(page.locator("html")).toHaveClass(/light/);
    await expect(tvCard).toBeVisible();

    const controlsBox = await page
      .getByTestId("timer-tv-controls")
      .boundingBox();
    const clockBox = await tvClock.boundingBox();
    assertDefined(controlsBox);
    assertDefined(clockBox);
    expect(clockBox.y + clockBox.height).toBeLessThan(controlsBox.y);

    await page.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Выйти из ТВ-режима" }).click();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(page.getByTestId("timer-tv-card")).toHaveCount(0);
  });

  test("масштабирует часы и блайнды с учётом высоты ТВ-экрана", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.evaluate(() => {
      Object.defineProperty(document, "fullscreenEnabled", {
        configurable: true,
        value: false,
      });
    });
    await page.getByRole("button", { name: "Режим для телевизора" }).click();

    const clock = page.getByTestId("timer-tv-clock");
    const smallBlind = page.getByTestId("timer-tv-small-blind");
    const readSizes = async () =>
      Promise.all(
        [clock, smallBlind].map((element) =>
          element.evaluate((node) =>
            Number.parseFloat(window.getComputedStyle(node).fontSize),
          ),
        ),
      );

    const sizesAt1080p = await readSizes();
    await page.setViewportSize({ width: 1920, height: 720 });
    const sizesAt720p = await readSizes();

    expect(sizesAt1080p[0]).toBeGreaterThan(sizesAt720p[0]);
    expect(sizesAt1080p[1]).toBeGreaterThan(sizesAt720p[1]);
  });

  test("не сдвигает содержимое ТВ-экрана при появлении и исчезновении Wake Lock", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "wakeLock", {
        configurable: true,
        value: {
          request: async () => {
            let released = false;
            const events = new EventTarget();
            return {
              get released() {
                return released;
              },
              addEventListener: events.addEventListener.bind(events),
              removeEventListener: events.removeEventListener.bind(events),
              release: async () => {
                released = true;
                events.dispatchEvent(new Event("release"));
              },
            };
          },
        },
      });
    });
    await page.reload();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.getByRole("button", { name: "Режим для телевизора" }).click();
    await expect
      .poll(() =>
        page.getByTestId("timer-page").evaluate((element) => {
          return element === document.fullscreenElement;
        }),
      )
      .toBe(true);

    const clock = page.getByTestId("timer-tv-clock");
    const indicator = page.getByTestId("timer-tv-wake-lock-indicator");
    await expect(indicator).toHaveCSS("visibility", "hidden");
    await expect
      .poll(
        async () =>
          (await page.getByTestId("timer-tv-card").boundingBox())?.height ?? 0,
      )
      .toBeGreaterThan(950);
    const initialBox = await clock.boundingBox();
    assertDefined(initialBox);

    await page.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(indicator).toBeVisible();
    const activeBox = await clock.boundingBox();
    assertDefined(activeBox);
    expect(Math.abs(activeBox.y - initialBox.y)).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await expect(indicator).toHaveCSS("visibility", "hidden");
    const pausedBox = await clock.boundingBox();
    assertDefined(pausedBox);
    expect(Math.abs(pausedBox.y - initialBox.y)).toBeLessThanOrEqual(1);
  });

  test("открывает справочник в новой вкладке, не покидая таймер", async ({
    page,
  }) => {
    const popupPromise = page.waitForEvent("popup");

    await page
      .getByRole("link", { name: /Открыть справочник в новой вкладке/ })
      .click();

    const handbook = await popupPromise;
    await expect(handbook).toHaveURL(/\/handbook\/?$/);
    await expect(
      handbook.getByRole("heading", { name: /Справочник игрока/ }),
    ).toBeVisible();

    await expect(page).toHaveURL(/\/timer\/?$/);
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
  });

  test("удерживает экран включённым при работе таймера и отпускает блокировку на паузе", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "wakeLock", {
        configurable: true,
        value: {
          request: async () => {
            let released = false;
            const events = new EventTarget();
            return {
              get released() {
                return released;
              },
              addEventListener: events.addEventListener.bind(events),
              removeEventListener: events.removeEventListener.bind(events),
              release: async () => {
                released = true;
                events.dispatchEvent(new Event("release"));
              },
            };
          },
        },
      });
    });
    await page.reload();

    await page.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(page.getByText("Экран не засыпает")).toBeVisible();

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await expect(page.getByTestId("timer-wake-lock-indicator")).toHaveCSS(
      "visibility",
      "hidden",
    );
  });

  test("растягивает карточку таймера на ТВ-разрешении 1920×1080", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page
      .getByRole("button", { name: "Перейти в полноэкранный режим" })
      .click();

    const card = page.getByTestId("timer-card");
    const clock = page.getByTestId("timer-clock");
    await expect(card).toBeVisible();
    await expect(clock).toBeVisible();
    await expect(page.getByTestId("timer-level")).toBeVisible();

    await expect
      .poll(async () => (await card.boundingBox())?.width ?? 0)
      .toBeGreaterThan(1800);
    await expect
      .poll(async () => (await card.boundingBox())?.height ?? 0)
      .toBeGreaterThan(900);

    const cardBox = await card.boundingBox();
    const clockBox = await clock.boundingBox();
    assertDefined(cardBox);
    assertDefined(clockBox);
    expect(clockBox.x).toBeGreaterThanOrEqual(cardBox.x);
    expect(clockBox.x + clockBox.width).toBeLessThanOrEqual(
      cardBox.x + cardBox.width,
    );
    expect(clockBox.y).toBeGreaterThanOrEqual(cardBox.y);
    expect(clockBox.y + clockBox.height).toBeLessThanOrEqual(
      cardBox.y + cardBox.height,
    );
  });

  test("сохраняет ссылку на справочник доступной в полноэкранном режиме", async ({
    page,
  }) => {
    await page
      .getByRole("button", { name: "Перейти в полноэкранный режим" })
      .click();

    await expect(
      page.getByRole("button", { name: /Выйти из полноэкранного режима/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Открыть справочник в новой вкладке/ }),
    ).toBeVisible();
  });
});
