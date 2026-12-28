import { expect, test } from "@playwright/test";

function getHorseNumberInput(
  page: import("@playwright/test").Page,
  name: string,
) {
  return page.getByRole("spinbutton", { name, exact: true });
}

const disciplines = [
  "Fixed Limit Hold’em",
  "Fixed Limit Omaha Hi-Lo",
  "Razz",
  "Seven Card Stud",
  "Stud Hi-Lo 8-or-Better",
];

async function applyCustomStructure(
  page: import("@playwright/test").Page,
  startSmallBet: number,
  levelCount: number,
  step: number,
) {
  await page.getByRole("button", { name: "Фиксированный шаг" }).click();
  await getHorseNumberInput(page, "Стартовый Small Bet").fill(
    String(startSmallBet),
  );
  await getHorseNumberInput(page, "Количество уровней").fill(
    String(levelCount),
  );
  await getHorseNumberInput(page, "Шаг Small Bet").fill(String(step));
  await page.getByRole("button", { name: "Сформировать черновик" }).click();
  await page
    .getByRole("button", { name: "Применить структуру и начать заново" })
    .click();
}

async function applySingleLevelStructure(
  page: import("@playwright/test").Page,
  startSmallBet = 2,
) {
  await applyCustomStructure(page, startSmallBet, 1, 1);
}

async function completeHands(
  page: import("@playwright/test").Page,
  count: number,
) {
  for (let index = 0; index < count; index += 1) {
    await page.getByRole("button", { name: /Раздача завершена/ }).click();
  }
}

async function registerHorsePlayers(
  page: import("@playwright/test").Page,
  count: number,
) {
  for (let index = 0; index < count; index += 1) {
    await page.getByLabel("Имя игрока").fill(`Игрок ${index + 1}`);
    await page
      .getByRole("button", { name: "Добавить игрока", exact: true })
      .click();
  }
}

test.describe("Самостоятельный режим H.O.R.S.E.", () => {
  test("проходит H → O → R → S → E, запускает перерыв и продолжает со следующего уровня", async ({
    page,
  }) => {
    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();

    await registerHorsePlayers(page, 2);
    await getHorseNumberInput(page, "Перерыв каждые N уровней").fill("1");
    await page.getByRole("button", { name: "Начать турнир" }).click();

    for (const [index, discipline] of disciplines.entries()) {
      await expect(
        page.getByRole("heading", { name: discipline, exact: true }),
      ).toBeVisible();

      if (index >= 2) {
        await expect(
          page.getByText("Bring-in: 1", { exact: true }),
        ).toBeVisible();
      } else {
        await expect(page.getByText(/Bring-in:/)).toHaveCount(0);
      }

      await page.getByRole("button", { name: /Раздача завершена/ }).click();
      await page.getByRole("button", { name: /Раздача завершена/ }).click();

      const progress = page.getByRole("progressbar", {
        name: "Прогресс раздач текущей дисциплины",
      });
      await expect(progress).toHaveAttribute("aria-valuenow", "2");
      await expect(progress).toHaveAttribute("aria-valuemax", "2");

      await page
        .getByRole("button", {
          name:
            index === disciplines.length - 1
              ? "Начать перерыв"
              : "Следующая дисциплина",
        })
        .click();
    }

    await expect(
      page.getByRole("heading", { name: "Перерыв после уровня 1" }),
    ).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText(/^\d{2}:\d{2}$/);
    await page.getByRole("button", { name: "Продолжить турнир" }).click();

    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("5 / 10", { exact: true })).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("5 / 10", { exact: true })).toBeVisible();
  });

  test("удерживает экран включённым во время активного турнира", async ({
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
    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await page
      .getByRole("button", { name: "Начать турнир", exact: true })
      .click();

    await expect(page.getByText("Экран не засыпает")).toBeVisible();
  });

  test("кеш-игра сохраняет лимит при смене всех пяти дисциплин и начинает новый круг с Hold’em", async ({
    page,
  }) => {
    await page.goto("/horse");
    await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
    await getHorseNumberInput(page, "Игроков за столом").fill("2");
    const cashSmallBet = getHorseNumberInput(page, "Small Bet кеш-игры");
    await cashSmallBet.fill("10");
    await cashSmallBet.blur();

    await expect(page.getByText("10 / 20", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Пресет H.O.R.S.E.")).toHaveCount(0);
    await page.getByRole("button", { name: "Начать кеш-игру" }).click();

    for (const [index, discipline] of disciplines.entries()) {
      await expect(
        page.getByRole("heading", { name: discipline, exact: true }),
      ).toBeVisible();
      await expect(page.getByText("10 / 20", { exact: true })).toBeVisible();

      await completeHands(page, 2);
      await page
        .getByRole("button", { name: "Следующая дисциплина", exact: true })
        .click();

      if (index < disciplines.length - 1) {
        await expect(
          page.getByRole("heading", {
            name: disciplines[index + 1],
            exact: true,
          }),
        ).toBeVisible();
      }
    }

    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("10 / 20", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Раздача завершена" }),
    ).toBeVisible();
  });

  test("редактор строит и проверяет лестницу, позволяет удалить и добавить уровень", async ({
    page,
  }) => {
    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await page.getByRole("button", { name: "Фиксированный шаг" }).click();

    await getHorseNumberInput(page, "Стартовый Small Bet").fill("4");
    await getHorseNumberInput(page, "Количество уровней").fill("3");
    await getHorseNumberInput(page, "Шаг Small Bet").fill("3");
    await page.getByRole("button", { name: "Сформировать черновик" }).click();

    const firstLevel = getHorseNumberInput(page, "Small Bet, уровень 1");
    const secondLevel = getHorseNumberInput(page, "Small Bet, уровень 2");
    const thirdLevel = getHorseNumberInput(page, "Small Bet, уровень 3");
    await expect(firstLevel).toHaveValue("4");
    await expect(secondLevel).toHaveValue("7");
    await expect(thirdLevel).toHaveValue("10");

    await secondLevel.fill("4");
    await secondLevel.blur();
    await expect(
      page.getByText(
        "Значения Small Bet должны строго возрастать сверху вниз.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Применить структуру и начать заново" }),
    ).toBeDisabled();

    await secondLevel.fill("9");
    await page.getByRole("button", { name: "Удалить уровень 3" }).click();
    await expect(getHorseNumberInput(page, "Small Bet, уровень 3")).toHaveCount(
      0,
    );

    await page.getByRole("button", { name: "+ Добавить уровень" }).click();
    await expect(getHorseNumberInput(page, "Small Bet, уровень 3")).toHaveValue(
      "14",
    );

    await page
      .getByRole("button", { name: "Применить структуру и начать заново" })
      .click();
    await expect(page.getByText("4 / 8", { exact: true })).toBeVisible();
    await expect(getHorseNumberInput(page, "Small Bet, уровень 2")).toHaveValue(
      "9",
    );
    await expect(getHorseNumberInput(page, "Small Bet, уровень 3")).toHaveValue(
      "14",
    );

    await page.reload();
    await expect(page.getByText("4 / 8", { exact: true })).toBeVisible();
    await expect(getHorseNumberInput(page, "Small Bet, уровень 1")).toHaveValue(
      "4",
    );
    await expect(getHorseNumberInput(page, "Small Bet, уровень 2")).toHaveValue(
      "9",
    );
    await expect(getHorseNumberInput(page, "Small Bet, уровень 3")).toHaveValue(
      "14",
    );
  });

  test("сброс незавершённой кеш-игры требует подтверждения и не добавляет запись в историю", async ({
    page,
  }) => {
    await page.goto("/horse");
    await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
    await getHorseNumberInput(page, "Игроков за столом").fill("2");
    await getHorseNumberInput(page, "Small Bet кеш-игры").fill("10");
    await page.getByRole("button", { name: "Начать кеш-игру" }).click();
    await page.getByRole("button", { name: /Раздача завершена/ }).click();

    const progress = page.getByRole("progressbar", {
      name: "Прогресс раздач текущей дисциплины",
    });
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    await page.getByRole("button", { name: "Сбросить" }).click();
    const confirmation = page.getByRole("alertdialog");
    await expect(
      confirmation.getByRole("heading", { name: "Сбросить турнир?" }),
    ).toBeVisible();
    await confirmation.getByRole("button", { name: "Отмена" }).click();

    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    await page.getByRole("button", { name: "Сбросить" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Сбросить турнир" })
      .click();

    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");
    await expect(
      page.getByRole("button", { name: "Начать кеш-игру" }),
    ).toBeVisible();
    await expect(page.getByTestId("horse-history-count")).toHaveText("0");
    await expect(page.getByText(/Пока нет завершённых турниров/)).toBeVisible();
  });

  test("сохраняет завершённый турнир после выбытия игрока и восстанавливает историю после перезагрузки", async ({
    page,
  }) => {
    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await applySingleLevelStructure(page);

    await expect(page.getByText("2 / 4", { exact: true })).toBeVisible();
    await expect(page.getByTestId("horse-history-count")).toHaveText("0");
    await page.getByRole("button", { name: "Начать турнир" }).click();

    for (const [index] of disciplines.entries()) {
      await completeHands(page, 2);
      await page
        .getByRole("button", {
          name:
            index === disciplines.length - 1
              ? "Следующий круг на последнем уровне"
              : "Следующая дисциплина",
        })
        .click();
    }

    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();

    const secondPlayer = page
      .getByTestId("horse-tournament-player")
      .filter({ hasText: "Игрок 2" });
    await secondPlayer.getByRole("button", { name: "Выбыл" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Подтвердить выбытие" })
      .click();

    await expect(
      page.locator(".horse-current-panel").getByText("Турнир завершён").first(),
    ).toBeVisible();
    await expect(page.getByTestId("horse-history-count")).toHaveText("1");
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText(
      "10",
    );
    await expect(page.getByTestId("horse-history-total-runs")).toHaveText("5");

    const historyEntry = page.getByTestId("horse-history-entry").first();
    await expect(historyEntry).toContainText("Турнирная структура");
    await expect(historyEntry).toContainText("10 раздач");
    await expect(historyEntry).toContainText("2 игроков");
    await historyEntry.locator("summary").click();
    await expect(
      historyEntry.getByText("2 раздач", { exact: true }),
    ).toHaveCount(5);
    await expect(
      historyEntry.getByText("1 отрезков", { exact: true }),
    ).toHaveCount(5);

    await page.reload();
    await expect(page.getByTestId("horse-history-count")).toHaveText("1");
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText(
      "10",
    );
    await expect(page.getByTestId("horse-history-total-runs")).toHaveText("5");
    await expect(page.getByTestId("horse-history-entry").first()).toContainText(
      "Турнирная структура",
    );
  });

  test("оставляет турнир на экране перерыва после 00:00 до ручного продолжения", async ({
    page,
  }) => {
    await page.clock.install({
      time: new Date("2026-01-01T12:00:00.000Z"),
    });
    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await getHorseNumberInput(page, "Перерыв каждые N уровней").fill("1");
    await getHorseNumberInput(page, "Длительность перерыва (мин)").fill("1");
    await applyCustomStructure(page, 2, 2, 1);
    await page.getByRole("button", { name: "Начать турнир" }).click();

    for (const [index, discipline] of disciplines.entries()) {
      await expect(
        page.getByRole("heading", { name: discipline, exact: true }),
      ).toBeVisible();
      await completeHands(page, 2);
      await page
        .getByRole("button", {
          name:
            index === disciplines.length - 1
              ? "Начать перерыв"
              : "Следующая дисциплина",
        })
        .click();
    }

    await expect(
      page.getByRole("heading", { name: "Перерыв после уровня 1" }),
    ).toBeVisible();
    const breakTimer = page.getByRole("timer");
    await expect(breakTimer).toHaveText("01:00");

    await page.clock.fastForward(60_000);

    await expect(breakTimer).toHaveText("00:00");
    await expect(breakTimer).toHaveAttribute("aria-label", "Перерыв завершён");
    await expect(
      page.getByRole("heading", { name: "Перерыв после уровня 1" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Продолжить турнир" }),
    ).toBeVisible();

    const persistedBreak = await page.evaluate(() => {
      const raw = window.localStorage.getItem("horse-mode");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persistedBreak?.state).toMatchObject({
      currentBlindLevelIndex: 0,
      isStarted: false,
      isOnBreak: true,
    });
    expect(persistedBreak?.state.breakEndsAt).toEqual(expect.any(Number));
    expect(persistedBreak?.state.breakEndsAt).toBeLessThanOrEqual(
      await page.evaluate(() => Date.now()),
    );

    await page.getByRole("button", { name: "Продолжить турнир" }).click();
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("3 / 6", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("progressbar", {
        name: "Прогресс раздач текущей дисциплины",
      }),
    ).toHaveAttribute("aria-valuemax", "2");
  });

  test("поздняя регистрация меняет цель со следующей дисциплины, не меняя текущую цель", async ({
    page,
  }) => {
    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await page.getByLabel("Поздняя регистрация").check();
    await page.getByRole("button", { name: "Начать турнир" }).click();

    const progress = page.getByRole("progressbar", {
      name: "Прогресс раздач текущей дисциплины",
    });
    await completeHands(page, 1);
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    await page.getByLabel("Имя нового игрока").fill("Игрок 3");
    await page
      .getByRole("button", { name: "Поздняя регистрация", exact: true })
      .click();
    await expect(page.getByTestId("horse-tournament-player")).toHaveCount(3);
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");
    await completeHands(page, 1);
    await expect(progress).toHaveAttribute("aria-valuenow", "2");

    await page.getByRole("button", { name: "Следующая дисциплина" }).click();
    await expect(
      page.getByRole("heading", { name: disciplines[1], exact: true }),
    ).toBeVisible();
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(progress).toHaveAttribute("aria-valuemax", "3");
    await expect(page.getByText("0 / 3", { exact: true })).toBeVisible();

    const persisted = await page.evaluate(() => {
      const raw = window.localStorage.getItem("horse-mode");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persisted?.state).toMatchObject({
      config: { playersCount: 3 },
      currentDisciplineIndex: 1,
      handsCompleted: 0,
      handsTarget: 3,
      isStarted: true,
    });
  });

  test("показывает Bring-in только в Razz и Stud, пересчитывая его по настройке", async ({
    page,
  }) => {
    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await getHorseNumberInput(page, "Bring-in (% Small Bet)").fill("40");
    await applyCustomStructure(page, 10, 1, 1);
    await page.getByRole("button", { name: "Начать турнир" }).click();

    await expect(page.getByText(/Bring-in:/)).toHaveCount(0);
    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();

    await expect(
      page.getByRole("heading", { name: disciplines[1], exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Bring-in:/)).toHaveCount(0);
    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();

    await expect(
      page.getByRole("heading", { name: disciplines[2], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Bring-in: 4", { exact: true })).toBeVisible();

    const bringIn = getHorseNumberInput(page, "Bring-in (% Small Bet)");
    await bringIn.fill("30");
    await bringIn.blur();
    await expect(page.getByText("Bring-in: 3", { exact: true })).toBeVisible();
    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();

    await expect(
      page.getByRole("heading", { name: disciplines[3], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Bring-in: 3", { exact: true })).toBeVisible();
    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();

    await expect(
      page.getByRole("heading", { name: disciplines[4], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Bring-in: 3", { exact: true })).toBeVisible();
  });

  test("ТВ-режим увеличивает игровой экран, скрывает настройки и сохраняет прогресс", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Element.prototype, "requestFullscreen", {
        configurable: true,
        value: () => Promise.reject(new Error("Fullscreen недоступен")),
      });
    });

    await page.goto("/horse");
    await registerHorsePlayers(page, 2);
    await getHorseNumberInput(page, "Bring-in (% Small Bet)").fill("40");
    await applyCustomStructure(page, 10, 1, 1);
    await page.getByRole("button", { name: "Начать турнир" }).click();

    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();
    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();
    await expect(page.getByText("Bring-in: 4", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "ТВ-режим" }).click();
    const horsePage = page.locator(".horse-page");
    await expect(horsePage).toHaveClass(/tv-mode/);
    await expect(
      page.getByRole("button", { name: "Выйти из ТВ-режима" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Настройки H.O.R.S.E." }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Сбросить", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Bring-in: 4", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("progressbar", {
        name: "Прогресс раздач текущей дисциплины",
      }),
    ).toHaveAttribute("aria-valuenow", "0");

    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }

    await completeHands(page, 2);
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();
    await expect(
      page.getByRole("heading", { name: disciplines[3], exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Выйти из ТВ-режима" }).click();
    await expect(horsePage).not.toHaveClass(/tv-mode/);
    await expect(
      page.getByRole("heading", { name: "Настройки H.O.R.S.E." }),
    ).toBeVisible();
    await expect(
      getHorseNumberInput(page, "Bring-in (% Small Bet)"),
    ).toHaveValue("40");

    const bringIn = getHorseNumberInput(page, "Bring-in (% Small Bet)");
    await bringIn.fill("30");
    await bringIn.blur();
    await expect(page.getByText("Bring-in: 3", { exact: true })).toBeVisible();
  });

  test("объединяет настройки Small Bet и сетку Small Bet / Big Bet в одной панели", async ({
    page,
  }) => {
    await page.goto("/horse");

    const editor = page.locator(".horse-structure-editor");
    await expect(
      editor.getByRole("heading", { name: "Структура ставок" }),
    ).toBeVisible();

    const settingsAndGrid = editor.locator(".horse-builder-panel");
    const settingsPanel = page.getByTestId("horse-bet-size-settings");
    const gridPanel = page.getByTestId("horse-blind-grid-panel");
    await expect(settingsPanel.getByText("Способ построения")).toBeVisible();
    await expect(
      gridPanel.getByRole("heading", {
        name: "Сетка Small Bet / Big Bet",
      }),
    ).toBeVisible();

    const structureTable = gridPanel.locator(".horse-structure-table");
    await expect(structureTable).toBeVisible();
    await expect(
      structureTable.locator(".horse-structure-table-header"),
    ).toContainText("Small Bet");
    await expect(
      structureTable.locator(".horse-structure-table-header"),
    ).toContainText("Big Bet");

    const isInSamePanel = await structureTable.evaluate(
      (element) => element.closest(".horse-builder-panel") !== null,
    );
    expect(isInSamePanel).toBe(true);

    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });

      const dimensions = await settingsAndGrid.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(
        dimensions.clientWidth + 1,
      );

      const [settingsBounds, gridBounds] = await Promise.all([
        settingsPanel.boundingBox(),
        gridPanel.boundingBox(),
      ]);
      if (!settingsBounds || !gridBounds) {
        throw new Error("Параметры ставок и сетка должны иметь размеры");
      }

      if (width >= 1280) {
        expect(gridBounds.x).toBeGreaterThanOrEqual(
          settingsBounds.x + settingsBounds.width - 1,
        );
        expect(Math.abs(gridBounds.y - settingsBounds.y)).toBeLessThanOrEqual(
          1,
        );
      } else {
        expect(gridBounds.y).toBeGreaterThan(settingsBounds.y);
      }
    }
  });

  test("сохраняет читаемую ширину Small Bet в мобильной сетке", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/horse");

    const firstRow = page.locator(".horse-structure-row").first();
    const smallBetInput = getHorseNumberInput(page, "Small Bet, уровень 1");
    const smallBetControl = smallBetInput.locator("xpath=..");

    await expect(firstRow).toBeVisible();
    await expect(firstRow.locator(".horse-big-bet-mobile")).toBeVisible();
    await expect(firstRow.locator(".horse-big-bet-desktop")).toBeHidden();

    const [controlBounds, inputBounds] = await Promise.all([
      smallBetControl.boundingBox(),
      smallBetInput.boundingBox(),
    ]);
    if (!controlBounds || !inputBounds) {
      throw new Error("Поле Small Bet должно иметь видимую область");
    }

    expect(controlBounds.width).toBeGreaterThanOrEqual(125);
    expect(inputBounds.width).toBeGreaterThanOrEqual(70);

    await page.setViewportSize({ width: 768, height: 900 });
    await expect(firstRow.locator(".horse-big-bet-mobile")).toBeHidden();
    await expect(firstRow.locator(".horse-big-bet-desktop")).toBeVisible();
  });

  test("использует собственную палитру в обеих темах и сохраняет мобильную ширину", async ({
    page,
  }) => {
    await page.goto("/horse");
    const horsePage = page.locator(".horse-page");
    await expect(horsePage).toBeVisible();

    const lightAccent = await horsePage.evaluate((element) =>
      getComputedStyle(element).getPropertyValue("--horse-accent").trim(),
    );
    expect(lightAccent).toBe("#705a35");

    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);

      if (width === 1280) {
        const controlWidths = await horsePage
          .locator(".horse-number-value")
          .evaluateAll((inputs) =>
            inputs.map(
              (input) =>
                input.parentElement?.getBoundingClientRect().width ?? 0,
            ),
          );
        expect(controlWidths.length).toBeGreaterThan(0);
        expect(Math.max(...controlWidths)).toBeLessThanOrEqual(191);
      }
    }

    await page.getByRole("button", { name: "Темно: темная тема" }).click();
    await expect(horsePage).toHaveClass(/navy/);

    const darkAccent = await horsePage.evaluate((element) =>
      getComputedStyle(element).getPropertyValue("--horse-accent").trim(),
    );
    expect(darkAccent).toBe("#c1a66f");
    expect(darkAccent).not.toBe(lightAccent);

    const darkOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(darkOverflow).toBe(false);
  });
});
