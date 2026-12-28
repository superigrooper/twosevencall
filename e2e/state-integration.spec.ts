import { expect, test } from "@playwright/test";

const disciplines = ["Fixed Limit Hold’em", "Fixed Limit Omaha Hi-Lo"];

test.describe("Интеграция интерфейса и сохранённого состояния", () => {
  test("классический таймер применяет настройки, запускается, ставится на паузу и восстанавливает следующий уровень", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");

    await page.getByRole("button", { name: /Настройки/ }).click();
    await page.getByLabel("Стартовый ББ:").fill("10");
    await page.getByLabel("Время игрового отрезка (мин):").fill("1");
    await page
      .getByRole("button", {
        name: "Применить настройки и вернуться к таймеру",
      })
      .click();

    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByText("10 / 20", { exact: true })).toBeVisible();
    await expect(page.getByTestId("timer-clock")).toHaveText("01:00");

    await page.clock.install({ time: new Date("2026-01-01T12:00:00.000Z") });
    const timerClock = page.getByTestId("timer-clock");

    await page.getByRole("button", { name: "Старт" }).click();
    await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();
    await page.clock.fastForward(1_200);

    await expect(timerClock).not.toHaveText("01:00");
    await page.getByRole("button", { name: "Пауза" }).click();
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();

    const pausedClock = (await timerClock.innerText()).trim();
    await page.clock.fastForward(3_000);
    await expect(timerClock).toHaveText(pausedClock);

    await page.getByRole("button", { name: "След. Ур." }).click();
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(page.getByText("15 / 30", { exact: true })).toBeVisible();
    await expect(timerClock).toHaveText("01:00");
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(page.getByText("15 / 30", { exact: true })).toBeVisible();
    await expect(page.getByTestId("timer-clock")).toHaveText("01:00");
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();

    const persisted = await page.evaluate(() => {
      const raw = window.localStorage.getItem("poker-timer");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persisted?.version).toBe(15);
    expect(persisted?.state).toMatchObject({
      config: {
        startBB: 10,
        levelDuration: 1,
      },
      currentIndex: 1,
      secondsLeft: 60,
      isPaused: true,
    });
    expect(pageErrors).toEqual([]);
  });

  test("H.O.R.S.E. сохраняет прогресс раздач и выбранную дисциплину после перезагрузки", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
    await page.getByRole("spinbutton", { name: "Игроков за столом" }).fill("2");
    await page.getByRole("button", { name: "Начать кеш-игру" }).click();
    await page.getByRole("button", { name: /Раздача завершена/ }).click();

    const progress = page.getByRole("progressbar", {
      name: "Прогресс раздач текущей дисциплины",
    });
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    await page.reload();
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    const persistedDuringDiscipline = await page.evaluate(() => {
      const raw = window.localStorage.getItem("horse-mode");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persistedDuringDiscipline?.version).toBe(6);
    expect(persistedDuringDiscipline?.state).toMatchObject({
      mode: "cash",
      config: { playersCount: 2 },
      currentDisciplineIndex: 0,
      handsCompleted: 1,
      handsTarget: 2,
      isStarted: true,
      isAwaitingNextDiscipline: false,
    });

    await page.getByRole("button", { name: /Раздача завершена/ }).click();
    await expect(progress).toHaveAttribute("aria-valuenow", "2");
    await page.getByRole("button", { name: "Следующая дисциплина" }).click();

    await expect(
      page.getByRole("heading", { name: disciplines[1], exact: true }),
    ).toBeVisible();
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    await page.reload();
    await expect(
      page.getByRole("heading", { name: disciplines[1], exact: true }),
    ).toBeVisible();
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");

    const persistedAfterTransition = await page.evaluate(() => {
      const raw = window.localStorage.getItem("horse-mode");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persistedAfterTransition?.state).toMatchObject({
      currentDisciplineIndex: 1,
      handsCompleted: 0,
      handsTarget: 2,
      isStarted: true,
      isAwaitingNextDiscipline: false,
    });
    expect(pageErrors).toEqual([]);
  });
});
