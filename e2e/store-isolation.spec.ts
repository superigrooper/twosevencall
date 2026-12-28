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

async function applySingleLevelStructure(
  page: import("@playwright/test").Page,
) {
  await page.getByRole("button", { name: "Фиксированный шаг" }).click();
  await getHorseNumberInput(page, "Стартовый Small Bet").fill("2");
  await getHorseNumberInput(page, "Количество уровней").fill("1");
  await getHorseNumberInput(page, "Шаг Small Bet").fill("1");
  await page.getByRole("button", { name: "Сформировать черновик" }).click();
  await page
    .getByRole("button", { name: "Применить структуру и начать заново" })
    .click();
}

async function registerHorsePlayers(page: import("@playwright/test").Page) {
  for (const name of ["Игрок 1", "Игрок 2"]) {
    await page.getByLabel("Имя игрока").fill(name);
    await page
      .getByRole("button", { name: "Добавить игрока", exact: true })
      .click();
  }
}

async function completeShortHorseTournament(
  page: import("@playwright/test").Page,
) {
  await page.getByRole("button", { name: "Начать турнир" }).click();

  for (const [index] of disciplines.entries()) {
    await page.getByRole("button", { name: /Раздача завершена/ }).click();
    await page.getByRole("button", { name: /Раздача завершена/ }).click();

    await page
      .getByRole("button", {
        name:
          index === disciplines.length - 1
            ? "Следующий круг на последнем уровне"
            : "Следующая дисциплина",
      })
      .click();
  }

  const lastPlayer = page
    .getByTestId("horse-tournament-player")
    .filter({ hasText: "Игрок 2" });
  await lastPlayer.getByRole("button", { name: "Выбыл" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Подтвердить выбытие" })
    .click();
  await expect(
    page.locator(".horse-current-panel").getByText("Турнир завершён").first(),
  ).toBeVisible();
  await expect(page.getByTestId("horse-history-count")).toHaveText("1");
}

test.describe("Изоляция состояния игровых режимов", () => {
  test("настройки классического таймера не изменяют прогресс и настройки H.O.R.S.E.", async ({
    page,
  }) => {
    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
    await page.getByRole("spinbutton", { name: "Игроков за столом" }).fill("2");
    await getHorseNumberInput(page, "Bring-in (% Small Bet)").fill("35");
    await page.getByRole("button", { name: "Начать кеш-игру" }).click();
    await page.getByRole("button", { name: /Раздача завершена/ }).click();

    const horseProgress = page.getByRole("progressbar", {
      name: "Прогресс раздач текущей дисциплины",
    });
    await expect(horseProgress).toHaveAttribute("aria-valuenow", "1");
    await expect(horseProgress).toHaveAttribute("aria-valuemax", "2");

    const horseStorageBefore = await page.evaluate(() =>
      window.localStorage.getItem("horse-mode"),
    );
    expect(horseStorageBefore).not.toBeNull();

    const horseStateBefore = JSON.parse(horseStorageBefore ?? "{}").state;
    expect(horseStateBefore.config.playersCount).toBe(2);
    expect(horseStateBefore.config.bringInPercent).toBe(35);
    expect(horseStateBefore.handsCompleted).toBe(1);
    expect(horseStateBefore.handsTarget).toBe(2);
    expect(horseStateBefore.isStarted).toBe(true);
    expect(horseStateBefore).not.toHaveProperty("grid");

    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await page.getByRole("button", { name: /Настройки/ }).click();
    await page.getByLabel("Стартовый ББ:").fill("10");
    await page
      .getByRole("button", {
        name: "Применить настройки и вернуться к таймеру",
      })
      .click();

    await expect(page.getByText("5 / 10", { exact: true })).toBeVisible();

    const pokerStorage = await page.evaluate(() =>
      window.localStorage.getItem("poker-timer"),
    );
    expect(pokerStorage).not.toBeNull();
    const pokerState = JSON.parse(pokerStorage ?? "{}").state;
    expect(pokerState.config.startBB).toBe(10);
    expect(pokerState).not.toHaveProperty("handsCompleted");

    await expect
      .poll(() =>
        page.evaluate(() => window.localStorage.getItem("horse-mode")),
      )
      .toBe(horseStorageBefore);

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("spinbutton", { name: "Игроков за столом" }),
    ).toHaveValue("2");
    await expect(
      getHorseNumberInput(page, "Bring-in (% Small Bet)"),
    ).toHaveValue("35");
    await expect(
      page.getByRole("progressbar", {
        name: "Прогресс раздач текущей дисциплины",
      }),
    ).toHaveAttribute("aria-valuenow", "1");
    await expect(
      page.getByRole("progressbar", {
        name: "Прогресс раздач текущей дисциплины",
      }),
    ).toHaveAttribute("aria-valuemax", "2");
  });

  test("история H.O.R.S.E. не изменяет настройки и позицию классического таймера", async ({
    page,
  }) => {
    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await page.getByRole("button", { name: /Настройки/ }).click();
    await page.getByLabel("Стартовый ББ:").fill("10");
    await page
      .getByRole("button", {
        name: "Применить настройки и вернуться к таймеру",
      })
      .click();
    await expect(page.getByText("5 / 10", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "След. Ур." }).click();
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(page.getByText("10 / 20", { exact: true })).toBeVisible();

    const pokerStorageBefore = await page.evaluate(() =>
      window.localStorage.getItem("poker-timer"),
    );
    expect(pokerStorageBefore).not.toBeNull();

    const pokerStateBefore = JSON.parse(pokerStorageBefore ?? "{}").state;
    expect(pokerStateBefore.config.startBB).toBe(10);
    expect(pokerStateBefore.currentIndex).toBe(1);
    expect(pokerStateBefore.isPaused).toBe(true);
    expect(pokerStateBefore).not.toHaveProperty("tournamentHistory");

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await registerHorsePlayers(page);
    await applySingleLevelStructure(page);

    await expect(page.getByText("2 / 4", { exact: true })).toBeVisible();
    await completeShortHorseTournament(page);
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText(
      "10",
    );
    await expect(page.getByTestId("horse-history-total-runs")).toHaveText("5");

    const horseStorage = await page.evaluate(() =>
      window.localStorage.getItem("horse-mode"),
    );
    expect(horseStorage).not.toBeNull();

    const horseState = JSON.parse(horseStorage ?? "{}").state;
    expect(horseState.tournamentHistory).toHaveLength(1);
    expect(horseState.tournamentHistory[0].totalHands).toBe(10);
    expect(horseState.tournamentHistory[0].smallBetLevels).toEqual([2]);
    expect(horseState).not.toHaveProperty("grid");

    const pokerStorageAfterHorse = await page.evaluate(() =>
      window.localStorage.getItem("poker-timer"),
    );
    expect(pokerStorageAfterHorse).not.toBeNull();

    const pokerStateAfterHorse = JSON.parse(
      pokerStorageAfterHorse ?? "{}",
    ).state;
    expect(pokerStateAfterHorse.config).toEqual(pokerStateBefore.config);
    expect(pokerStateAfterHorse.activePresetId).toBe(
      pokerStateBefore.activePresetId,
    );
    expect(pokerStateAfterHorse.grid).toEqual(pokerStateBefore.grid);
    expect(pokerStateAfterHorse.currentIndex).toBe(
      pokerStateBefore.currentIndex,
    );
    expect(pokerStateAfterHorse.secondsLeft).toBe(pokerStateBefore.secondsLeft);
    expect(pokerStateAfterHorse.isPaused).toBe(pokerStateBefore.isPaused);
    // Root hydration refreshes this timestamp through restoreTimerState().
    expect(pokerStateAfterHorse.timerUpdatedAt).toBeGreaterThanOrEqual(
      pokerStateBefore.timerUpdatedAt,
    );

    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(page.getByText("10 / 20", { exact: true })).toBeVisible();

    await expect
      .poll(() =>
        page.evaluate(() => window.localStorage.getItem("horse-mode")),
      )
      .toBe(horseStorage);

    await page.goto("/horse");
    await expect(page.getByTestId("horse-history-count")).toHaveText("1");
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText(
      "10",
    );
    await expect(page.getByTestId("horse-history-total-runs")).toHaveText("5");
  });
});
