import { readFile } from "node:fs/promises";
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

function parseClock(value: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    throw new Error(`Unexpected timer value: "${value}"`);
  }

  return Number(match[1]) * 60 + Number(match[2]);
}

type TournamentSessionSnapshot = {
  id: string;
  name: string;
  status: string;
  participants: Array<{
    id: string;
    name: string;
    status: string;
    currentStack: number;
  }>;
  eventTypes: string[];
  rows: Array<{ duration: number; isBreak: boolean }>;
  timer: {
    currentRowIndex: number;
    secondsRemaining: number;
    isPaused: boolean;
    updatedAt: number;
  };
};

async function readTournamentSessionSnapshot(
  page: import("@playwright/test").Page,
  sessionId: string,
): Promise<TournamentSessionSnapshot> {
  return page.evaluate((id) => {
    const serialized = localStorage.getItem("raise-up-tournaments");
    if (!serialized) {
      throw new Error("Хранилище турниров не найдено.");
    }
    const persisted = JSON.parse(serialized) as {
      state?: {
        sessions?: Array<{
          id: string;
          name: string;
          status: string;
          participants: Array<{
            id: string;
            name: string;
            status: string;
            currentStack: number;
          }>;
          events: Array<{ type: string }>;
          settings: {
            blindStructure: {
              rows: Array<{ duration: number; isBreak: boolean }>;
            };
          };
          timer: {
            currentRowIndex: number;
            secondsRemaining: number;
            isPaused: boolean;
            updatedAt: number;
          };
        }>;
      };
    };
    const session = persisted.state?.sessions?.find((item) => item.id === id);
    if (!session) {
      throw new Error("Сессия турнира не найдена в хранилище.");
    }
    return {
      id: session.id,
      name: session.name,
      status: session.status,
      participants: session.participants,
      eventTypes: session.events.map((event) => event.type),
      rows: session.settings.blindStructure.rows.map((row) => ({
        duration: row.duration,
        isBreak: row.isBreak,
      })),
      timer: session.timer,
    };
  }, sessionId);
}

async function startHorseBreak(page: import("@playwright/test").Page) {
  await page.goto("/horse");
  await expect(
    page.getByRole("heading", { name: disciplines[0], exact: true }),
  ).toBeVisible();

  for (const name of ["Игрок 1", "Игрок 2"]) {
    await page.getByLabel("Имя игрока").fill(name);
    await page
      .getByRole("button", { name: "Добавить игрока", exact: true })
      .click();
  }
  await getHorseNumberInput(page, "Перерыв каждые N уровней").fill("1");
  await getHorseNumberInput(page, "Длительность перерыва (мин)").fill("1");
  await page.getByRole("button", { name: "Начать турнир" }).click();

  for (const [index, discipline] of disciplines.entries()) {
    await expect(
      page.getByRole("heading", { name: discipline, exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: /Раздача завершена/ }).click();
    await page.getByRole("button", { name: /Раздача завершена/ }).click();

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
  await expect(page.getByRole("timer")).toHaveText("01:00");
}

test.describe("Постоянное хранилище браузера", () => {
  test("запрашивает защиту хранилища при запуске и не повторяет запрос после отказа", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          persisted: async () => false,
          persist: async () => {
            const key = "test-persistence-request-count";
            const count = Number(window.localStorage.getItem(key) ?? "0");
            window.localStorage.setItem(key, String(count + 1));
            return false;
          },
        },
      });
    });

    await page.goto("/");
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("test-persistence-request-count"),
        ),
      )
      .toBe("1");

    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("test-persistence-request-count"),
        ),
      )
      .toBe("1");
  });

  test("позволяет вручную повторить запрос после автоматического отказа", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      let requestCount = 0;
      let isPersisted = false;
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          persisted: async () => isPersisted,
          persist: async () => {
            requestCount += 1;
            window.localStorage.setItem(
              "test-persistence-manual-count",
              String(requestCount),
            );
            isPersisted = requestCount > 1;
            return isPersisted;
          },
        },
      });
    });

    await page.goto("/backup");
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("test-persistence-manual-count"),
        ),
      )
      .toBe("1");

    const status = page.getByTestId("storage-persistence-status");
    await expect(status).toContainText(
      "Браузер поддерживает запрос постоянного хранилища",
    );

    const requestButton = page
      .getByTestId("backup-persistence-panel")
      .getByRole("button");
    await expect(requestButton).toBeEnabled();
    await requestButton.click();

    await expect(status).toHaveText(
      "Браузер предоставил постоянное хранилище для данных сайта.",
    );
    await expect(requestButton).toHaveText(
      "Постоянное хранилище предоставлено",
    );
    await expect(requestButton).toBeDisabled();
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("test-persistence-manual-count"),
        ),
      )
      .toBe("2");
  });

  test("не запрашивает постоянное хранилище повторно, если оно уже предоставлено", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          persisted: async () => true,
          persist: async () => {
            window.localStorage.setItem(
              "test-persistence-unexpected-request",
              "called",
            );
            return true;
          },
        },
      });
    });

    await page.goto("/");
    await page.waitForFunction(
      () =>
        (window as Window & { __RAISE_UP_HYDRATED?: boolean })
          .__RAISE_UP_HYDRATED === true,
    );

    expect(
      await page.evaluate(() =>
        window.localStorage.getItem("test-persistence-unexpected-request"),
      ),
    ).toBeNull();
  });

  test("показывает понятное состояние, если браузер не поддерживает постоянное хранилище", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {},
      });
    });

    await page.goto("/backup");

    await expect(page.getByTestId("storage-persistence-status")).toHaveText(
      "Этот браузер не поддерживает запрос постоянного хранилища. Регулярно сохраняйте резервные копии.",
    );
    await expect(
      page.getByRole("button", { name: "Запросить постоянное хранилище" }),
    ).toBeDisabled();
  });
});

test.describe("Восстановление после закрытия браузерного сеанса", () => {
  test("запускает классический таймер с чистого состояния при повреждённом JSON", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.addInitScript(() => {
      window.localStorage.setItem("poker-timer", "{ this is not valid JSON");
    });

    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByTestId("timer-clock")).toHaveText("15:00");

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem("poker-timer");
          if (!raw) return null;
          try {
            return JSON.parse(raw).version;
          } catch {
            return "invalid";
          }
        }),
      )
      .toBe(15);
    expect(pageErrors).toEqual([]);
  });

  test("нормализует частично повреждённое сохранение классического таймера", async ({
    page,
  }) => {
    const partialStorage = {
      version: 13,
      state: {
        config: {
          startBB: 10,
          levelDuration: "invalid",
          useAnte: true,
          anteMode: "unknown",
        },
        customPresets: "not-an-array",
        customBlindValues: "yes",
        theme: "unknown",
        grid: [
          null,
          {
            isBreak: false,
            levelNum: 1,
            labelText: "Повреждённый уровень",
            sb: "bad",
            bb: 10,
            ante: 0,
            duration: 15,
          },
        ],
        isCustomGrid: true,
        currentIndex: 99,
        secondsLeft: -30,
        isPaused: "false",
        timerUpdatedAt: "yesterday",
      },
    };
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.addInitScript((storageValue) => {
      window.localStorage.setItem("poker-timer", JSON.stringify(storageValue));
    }, partialStorage);

    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
    await expect(page.getByTestId("timer-clock")).toHaveText("15:00");

    const persistedValue = await page.evaluate(() => {
      const raw = window.localStorage.getItem("poker-timer");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persistedValue?.version).toBe(15);
    expect(persistedValue?.state).toMatchObject({
      config: {
        startBB: 10,
        levelDuration: 15,
        useAnte: true,
        anteMode: "standard",
      },
      customPresets: [],
      customBlindValues: false,
      grid: expect.any(Array),
      isCustomGrid: false,
      currentIndex: 0,
      secondsLeft: 900,
      isPaused: true,
    });
    expect(persistedValue.state.grid.length).toBeGreaterThan(0);
    expect(pageErrors).toEqual([]);
  });

  test("открывает H.O.R.S.E. с чистым состоянием при повреждённом JSON", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.addInitScript(() => {
      window.localStorage.setItem("horse-mode", "{ malformed JSON");
    });

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("horse-history-count")).toHaveText("0");
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText("0");

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem("horse-mode");
          if (!raw) return null;
          try {
            return JSON.parse(raw).version;
          } catch {
            return "invalid";
          }
        }),
      )
      .toBe(6);
    expect(pageErrors).toEqual([]);
  });

  test("нормализует частично повреждённые настройки и историю H.O.R.S.E.", async ({
    page,
  }) => {
    const partialStorage = {
      version: 5,
      state: {
        config: {
          playersCount: 3,
          bringInPercent: 150,
          breakDurationMinutes: 7,
          smallBetLevels: "not-an-array",
        },
        activePresetId: 123,
        currentDisciplineIndex: 99,
        currentBlindLevelIndex: 99,
        completedCyclesAtBlindLevel: -2,
        handsCompleted: "one",
        handsTarget: 1,
        isStarted: "yes",
        isOnBreak: false,
        disciplineStats: {
          holdem: { hands: "many", completedRuns: -1 },
        },
        tournamentHistory: "not-an-array",
        isFinished: false,
      },
    };
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.addInitScript((storageValue) => {
      window.localStorage.setItem("horse-mode", JSON.stringify(storageValue));
    }, partialStorage);

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: disciplines[0], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("2 / 4", { exact: true })).toBeVisible();
    await expect(page.getByTestId("horse-history-count")).toHaveText("0");
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText("0");

    const persistedValue = await page.evaluate(() => {
      const raw = window.localStorage.getItem("horse-mode");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persistedValue?.version).toBe(6);
    expect(persistedValue?.state).toMatchObject({
      config: {
        playersCount: 3,
        bringInPercent: 50,
        breakDurationMinutes: 7,
      },
      activePresetId: "regular",
      currentDisciplineIndex: 0,
      currentBlindLevelIndex: 0,
      completedCyclesAtBlindLevel: 0,
      handsCompleted: 0,
      handsTarget: 2,
      isStarted: false,
      isOnBreak: false,
      disciplineStats: {
        holdem: { hands: 0, completedRuns: 0 },
        razz: { hands: 0, completedRuns: 0 },
      },
      tournamentHistory: [],
    });
    expect(persistedValue.state.config.smallBetLevels).toEqual(
      expect.arrayContaining([2, 5, 10]),
    );
    expect(pageErrors).toEqual([]);
  });

  test("мигрирует сохранённую структуру классического таймера с версии 12 на 15", async ({
    page,
  }) => {
    const config = {
      startBB: 11,
      levelDuration: 12,
      useAnte: true,
      anteMode: "bb",
      anteStartBB: 20,
      breakEvery: 3,
      breakDuration: 7,
      warningTime: 20,
    };
    const grid = [
      {
        isBreak: false,
        levelNum: 1,
        labelText: "Уровень 1",
        sb: 5,
        bb: 10,
        ante: 0,
        duration: 12,
      },
      {
        isBreak: false,
        levelNum: 2,
        labelText: "Уровень 2",
        sb: 10,
        bb: 20,
        ante: 2,
        duration: 12,
      },
    ];
    const customPreset = {
      id: "user-legacy-v12",
      name: "Структура из версии 12",
      config,
      grid,
      customBlindValues: true,
    };
    const legacyStorage = {
      version: 12,
      state: {
        config,
        activePresetId: "user:user-legacy-v12",
        customPresets: [customPreset],
        customBlindValues: true,
        theme: "navy",
        grid,
        isCustomGrid: true,
        currentIndex: 1,
        secondsLeft: 321,
        isPaused: true,
        timerUpdatedAt: Date.now() - 60_000,
      },
    };

    await page.addInitScript((storageValue) => {
      window.localStorage.setItem("poker-timer", JSON.stringify(storageValue));
    }, legacyStorage);

    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
    await expect(page.getByTestId("timer-clock")).toHaveText("05:21");

    const persistedValue = await page.evaluate(() => {
      const raw = window.localStorage.getItem("poker-timer");
      return raw ? JSON.parse(raw) : null;
    });

    expect(persistedValue?.version).toBe(15);
    expect(persistedValue?.state).toMatchObject({
      config,
      activePresetId: "user:user-legacy-v12",
      customPresets: [customPreset],
      customBlindValues: true,
      theme: "navy",
      grid,
      isCustomGrid: true,
      currentIndex: 1,
      secondsLeft: 321,
      isPaused: true,
    });
  });

  test("восстанавливает работающий классический таймер и продолжает отсчёт", async ({
    browser,
  }) => {
    const firstContext = await browser.newContext();
    const firstPage = await firstContext.newPage();

    await firstPage.goto("/timer");
    await expect(firstPage.getByTestId("timer-level")).toContainText(
      "Уровень 1",
    );

    const firstClock = firstPage.getByTestId("timer-clock");
    await firstPage.getByRole("button", { name: "Старт" }).click();
    await expect(
      firstPage.getByRole("button", { name: "Пауза" }),
    ).toBeVisible();

    await expect
      .poll(async () => parseClock(await firstClock.innerText()))
      .toBeLessThan(15 * 60);

    const clockBeforeClose = parseClock(await firstClock.innerText());
    const pokerStorageBeforeClose = await firstPage.evaluate(() =>
      window.localStorage.getItem("poker-timer"),
    );
    expect(pokerStorageBeforeClose).not.toBeNull();

    const pokerStateBeforeClose = JSON.parse(
      pokerStorageBeforeClose ?? "{}",
    ).state;
    expect(pokerStateBeforeClose.isPaused).toBe(false);
    expect(pokerStateBeforeClose.currentIndex).toBe(0);
    expect(pokerStateBeforeClose.timerUpdatedAt).toBeGreaterThan(0);

    const storageState = await firstContext.storageState();
    await firstContext.close();

    const reopenedContext = await browser.newContext({ storageState });
    const reopenedPage = await reopenedContext.newPage();

    try {
      await reopenedPage.goto("/timer");
      await expect(reopenedPage.getByTestId("timer-level")).toContainText(
        "Уровень 1",
      );
      await expect(
        reopenedPage.getByRole("button", { name: "Пауза" }),
      ).toBeVisible();

      const reopenedClock = reopenedPage.getByTestId("timer-clock");
      const clockAfterReopen = parseClock(await reopenedClock.innerText());
      expect(clockAfterReopen).toBeLessThanOrEqual(clockBeforeClose);

      await expect
        .poll(async () => parseClock(await reopenedClock.innerText()))
        .toBeLessThan(clockAfterReopen);

      const pokerStorageAfterReopen = await reopenedPage.evaluate(() =>
        window.localStorage.getItem("poker-timer"),
      );
      expect(pokerStorageAfterReopen).not.toBeNull();
      const pokerStateAfterReopen = JSON.parse(
        pokerStorageAfterReopen ?? "{}",
      ).state;
      expect(pokerStateAfterReopen.isPaused).toBe(false);
      expect(pokerStateAfterReopen.currentIndex).toBe(0);
      expect(pokerStateAfterReopen.secondsLeft).toBeLessThanOrEqual(
        pokerStateBeforeClose.secondsLeft,
      );
    } finally {
      await reopenedContext.close();
    }
  });

  test("восстанавливает активный турнир после закрытия браузерного сеанса", async ({
    browser,
  }) => {
    const startedAt = new Date("2026-12-18T10:00:00.000Z");
    const elapsedWhileClosedSeconds = 16 * 60;
    const firstContext = await browser.newContext();
    let recoveryData: {
      sessionUrl: string;
      storageState: Awaited<ReturnType<typeof firstContext.storageState>>;
      sessionBeforeClose: TournamentSessionSnapshot;
    } | null = null;

    try {
      const firstPage = await firstContext.newPage();
      await firstPage.clock.install({ time: startedAt });
      await firstPage.goto("/tournaments/new");

      const addPlayer = firstPage.getByRole("button", {
        name: /Добавить игрока/,
      });
      await firstPage.getByLabel("Имя нового игрока").fill("Анна");
      await addPlayer.click();
      await firstPage.getByLabel("Имя нового игрока").fill("Борис");
      await addPlayer.click();
      await firstPage.getByLabel("Имя нового игрока").fill("Вера");
      await addPlayer.click();

      await firstPage.getByRole("button", { name: /Далее: Блайнды/ }).click();
      await firstPage
        .getByRole("button", { name: /Далее: Ребаи и аддоны/ })
        .click();
      await firstPage.getByRole("button", { name: /Далее: Выплаты/ }).click();
      await firstPage.getByRole("button", { name: /Далее: Проверка/ }).click();
      await firstPage.getByRole("button", { name: "Начать турнир" }).click();

      await expect(firstPage).toHaveURL(/\/tournaments\/session\?id=/);
      await expect(firstPage.getByTestId("timer-card")).toBeVisible();
      const sessionUrl = firstPage.url();
      const sessionId = new URL(sessionUrl).searchParams.get("id");
      if (!sessionId) {
        throw new Error("В URL активного турнира отсутствует id.");
      }

      const participantsPanel = firstPage.getByTestId(
        "tournament-participants-panel",
      );
      const annaRow = participantsPanel
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
      await firstPage
        .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
        .fill("15500");
      await annaRow.getByRole("button", { name: "Сохранить стек" }).click();

      const borisRow = participantsPanel
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Борис" });
      await borisRow.getByRole("button", { name: "Выбыл" }).click();
      const eliminationDialog = firstPage.getByRole("alertdialog");
      await expect(eliminationDialog).toBeVisible();
      await eliminationDialog
        .getByRole("button", { name: "Подтвердить выбытие" })
        .click();
      await expect(borisRow).toContainText("Выбыл");

      const sessionBeforeClose = await readTournamentSessionSnapshot(
        firstPage,
        sessionId,
      );
      expect(sessionBeforeClose.status).toBe("running");
      expect(sessionBeforeClose.timer.isPaused).toBe(false);
      expect(
        sessionBeforeClose.participants.map((player) => player.name),
      ).toEqual(["Анна", "Борис", "Вера"]);
      expect(sessionBeforeClose.participants).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "Анна",
            status: "active",
            currentStack: 19_125,
          }),
          expect.objectContaining({
            name: "Борис",
            status: "eliminated",
            currentStack: 0,
          }),
          expect.objectContaining({
            name: "Вера",
            status: "active",
            currentStack: 10_875,
          }),
        ]),
      );
      expect(sessionBeforeClose.eventTypes).toContain("tournament-started");
      expect(sessionBeforeClose.eventTypes).toContain("participant-eliminated");

      recoveryData = {
        sessionUrl,
        storageState: await firstContext.storageState(),
        sessionBeforeClose,
      };
    } finally {
      await firstContext.close();
    }

    if (!recoveryData) {
      throw new Error("Не удалось сохранить состояние активного турнира.");
    }

    const { sessionUrl, storageState, sessionBeforeClose } = recoveryData;
    const reopenedAt = new Date(
      startedAt.getTime() + elapsedWhileClosedSeconds * 1000,
    );
    const elapsedSinceLastSaveSeconds = Math.max(
      0,
      Math.floor(
        (reopenedAt.getTime() - sessionBeforeClose.timer.updatedAt) / 1000,
      ),
    );
    let expectedCurrentRowIndex = sessionBeforeClose.timer.currentRowIndex;
    let expectedSecondsRemaining =
      sessionBeforeClose.timer.secondsRemaining - elapsedSinceLastSaveSeconds;

    while (
      expectedSecondsRemaining <= 0 &&
      expectedCurrentRowIndex < sessionBeforeClose.rows.length - 1
    ) {
      expectedCurrentRowIndex += 1;
      expectedSecondsRemaining +=
        sessionBeforeClose.rows[expectedCurrentRowIndex].duration * 60;
    }

    if (expectedSecondsRemaining <= 0) expectedSecondsRemaining = 0;
    const expectedEventTypes = [...sessionBeforeClose.eventTypes];
    if (expectedCurrentRowIndex !== sessionBeforeClose.timer.currentRowIndex) {
      expectedEventTypes.push("timer-level-changed");
    }
    if (expectedSecondsRemaining === 0) {
      expectedEventTypes.push("timer-finished");
    }

    const reopenedContext = await browser.newContext({ storageState });
    try {
      const reopenedPage = await reopenedContext.newPage();
      const pageErrors: string[] = [];
      reopenedPage.on("pageerror", (error) => pageErrors.push(error.message));
      // Keep Date.now fixed at the intended reopen time while the page hydrates.
      await reopenedPage.clock.setFixedTime(reopenedAt);
      await reopenedPage.goto(sessionUrl);

      await expect(reopenedPage.getByTestId("timer-card")).toBeVisible();
      await expect(reopenedPage.getByTestId("timer-level")).toContainText(
        "Уровень 2",
      );
      await expect(
        reopenedPage.getByTestId("tournament-participants-panel"),
      ).toContainText("3 зарегистрировано");

      const reopenedSession = await readTournamentSessionSnapshot(
        reopenedPage,
        sessionBeforeClose.id,
      );
      expect(reopenedSession).toMatchObject({
        id: sessionBeforeClose.id,
        name: sessionBeforeClose.name,
        status: "running",
        participants: sessionBeforeClose.participants,
        eventTypes: expectedEventTypes,
        timer: {
          currentRowIndex: expectedCurrentRowIndex,
          secondsRemaining: expectedSecondsRemaining,
          isPaused: expectedSecondsRemaining === 0,
        },
      });
      await expect
        .poll(async () =>
          Math.abs(
            parseClock(
              await reopenedPage.getByTestId("timer-clock").innerText(),
            ) - reopenedSession.timer.secondsRemaining,
          ),
        )
        .toBeLessThanOrEqual(1);
      expect(pageErrors).toEqual([]);
    } finally {
      await reopenedContext.close();
    }
  });

  test("мигрирует настройки, прогресс и историю H.O.R.S.E. с версии 4 на 6", async ({
    page,
  }) => {
    const config = {
      playersCount: 3,
      bringInPercent: 40,
      cyclesPerBlindLevel: 2,
      breakEveryLevels: 3,
      breakDurationMinutes: 7,
      smallBetLevels: [4, 8, 16],
    };
    const stats = {
      holdem: { hands: 2, completedRuns: 1 },
      omahaHiLo: { hands: 2, completedRuns: 1 },
      razz: { hands: 2, completedRuns: 1 },
      stud: { hands: 2, completedRuns: 1 },
      studHiLo: { hands: 2, completedRuns: 1 },
    };
    const historyEntry = {
      id: "legacy-history",
      startedAt: Date.now() - 600_000,
      completedAt: Date.now() - 100_000,
      durationMs: 500_000,
      presetId: "custom",
      presetName: "Старая пользовательская структура",
      playersCountAtStart: 3,
      cyclesPerBlindLevel: 2,
      smallBetLevels: [4, 8, 16],
      totalHands: 10,
      disciplineStats: stats,
    };
    const legacyStorage = {
      version: 4,
      state: {
        config,
        activePresetId: "custom",
        currentDisciplineIndex: 2,
        currentBlindLevelIndex: 1,
        completedCyclesAtBlindLevel: 1,
        handsCompleted: 1,
        handsTarget: 3,
        isAwaitingNextDiscipline: false,
        isStarted: true,
        isOnBreak: false,
        breakEndsAt: null,
        tournamentStartedAt: Date.now() - 60_000,
        tournamentPlayersCount: 3,
        disciplineStats: stats,
        tournamentHistory: [historyEntry],
        isFinished: false,
      },
    };

    await page.addInitScript((storageValue) => {
      window.localStorage.setItem("horse-mode", JSON.stringify(storageValue));
    }, legacyStorage);

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: "Razz", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("8 / 16", { exact: true })).toBeVisible();

    const progress = page.getByRole("progressbar", {
      name: "Прогресс раздач текущей дисциплины",
    });
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(progress).toHaveAttribute("aria-valuemax", "3");

    await expect(page.getByTestId("horse-history-count")).toHaveText("1");
    await expect(page.getByTestId("horse-history-total-hands")).toHaveText(
      "10",
    );
    await expect(page.getByTestId("horse-history-total-runs")).toHaveText("5");
    await expect(page.getByTestId("horse-history-entry").first()).toContainText(
      "Старая пользовательская структура",
    );

    const persistedValue = await page.evaluate(() => {
      const raw = window.localStorage.getItem("horse-mode");
      return raw ? JSON.parse(raw) : null;
    });
    expect(persistedValue?.version).toBe(6);
    expect(persistedValue?.state).toMatchObject({
      config: { ...config, playersCount: 2 },
      activePresetId: "custom",
      currentDisciplineIndex: 2,
      currentBlindLevelIndex: 1,
      completedCyclesAtBlindLevel: 1,
      handsCompleted: 1,
      handsTarget: 3,
      isStarted: true,
      isOnBreak: false,
      tournamentPlayersCount: 3,
      disciplineStats: stats,
      tournamentHistory: [historyEntry],
      isFinished: false,
    });
  });

  test("восстанавливает активный перерыв H.O.R.S.E. без перезапуска отсчёта", async ({
    browser,
  }) => {
    const firstContext = await browser.newContext();
    const firstPage = await firstContext.newPage();

    await startHorseBreak(firstPage);

    const firstBreakTimer = firstPage.getByRole("timer");
    await expect
      .poll(async () => parseClock(await firstBreakTimer.innerText()))
      .toBeLessThan(60);

    const breakSecondsBeforeClose = parseClock(
      await firstBreakTimer.innerText(),
    );
    const horseStorageBeforeClose = await firstPage.evaluate(() =>
      window.localStorage.getItem("horse-mode"),
    );
    expect(horseStorageBeforeClose).not.toBeNull();

    const horseStateBeforeClose = JSON.parse(
      horseStorageBeforeClose ?? "{}",
    ).state;
    expect(horseStateBeforeClose.isOnBreak).toBe(true);
    expect(horseStateBeforeClose.isStarted).toBe(false);
    expect(horseStateBeforeClose.currentBlindLevelIndex).toBe(0);
    expect(horseStateBeforeClose.breakEndsAt).toBeGreaterThan(Date.now());

    const breakEndsAtBeforeClose = horseStateBeforeClose.breakEndsAt;
    const storageState = await firstContext.storageState();
    await firstContext.close();

    const reopenedContext = await browser.newContext({ storageState });
    const reopenedPage = await reopenedContext.newPage();

    try {
      await reopenedPage.goto("/horse");
      await expect(
        reopenedPage.getByRole("heading", {
          name: "Перерыв после уровня 1",
        }),
      ).toBeVisible();

      const reopenedBreakTimer = reopenedPage.getByRole("timer");
      const breakSecondsAfterReopen = parseClock(
        await reopenedBreakTimer.innerText(),
      );
      expect(breakSecondsAfterReopen).toBeLessThanOrEqual(
        breakSecondsBeforeClose,
      );

      const horseStorageAfterReopen = await reopenedPage.evaluate(() =>
        window.localStorage.getItem("horse-mode"),
      );
      expect(horseStorageAfterReopen).not.toBeNull();
      const horseStateAfterReopen = JSON.parse(
        horseStorageAfterReopen ?? "{}",
      ).state;
      expect(horseStateAfterReopen.isOnBreak).toBe(true);
      expect(horseStateAfterReopen.breakEndsAt).toBe(breakEndsAtBeforeClose);

      await expect
        .poll(async () => parseClock(await reopenedBreakTimer.innerText()))
        .toBeLessThan(breakSecondsAfterReopen);

      await reopenedPage
        .getByRole("button", { name: "Продолжить турнир" })
        .click();

      await expect(
        reopenedPage.getByRole("heading", {
          name: disciplines[0],
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        reopenedPage.getByText("5 / 10", { exact: true }),
      ).toBeVisible();
      await expect(reopenedPage.getByRole("timer")).toHaveCount(0);

      await reopenedPage.reload();
      await expect(
        reopenedPage.getByRole("heading", {
          name: disciplines[0],
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        reopenedPage.getByText("5 / 10", { exact: true }),
      ).toBeVisible();

      const horseStorageAfterContinue = await reopenedPage.evaluate(() =>
        window.localStorage.getItem("horse-mode"),
      );
      expect(horseStorageAfterContinue).not.toBeNull();
      const horseStateAfterContinue = JSON.parse(
        horseStorageAfterContinue ?? "{}",
      ).state;
      expect(horseStateAfterContinue.isOnBreak).toBe(false);
      expect(horseStateAfterContinue.breakEndsAt).toBeNull();
      expect(horseStateAfterContinue.currentBlindLevelIndex).toBe(1);
      expect(horseStateAfterContinue.isStarted).toBe(true);
    } finally {
      await reopenedContext.close();
    }
  });
  test("предупреждает о переполнении хранилища и позволяет восстановить запись", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const storageWindow = window as Window & {
        __failPokerStorageWrites?: boolean;
      };
      storageWindow.__failPokerStorageWrites = false;

      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === "poker-timer" && storageWindow.__failPokerStorageWrites) {
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }

        originalSetItem.call(this, name, value);
      };
    });

    await page.goto("/timer");
    await page.waitForFunction(
      () =>
        (window as Window & { __RAISE_UP_HYDRATED?: boolean })
          .__RAISE_UP_HYDRATED === true,
    );

    const selectedTheme = page.locator(
      '[data-theme-choice][aria-pressed="true"]',
    );
    const initialTheme = await selectedTheme.getAttribute("data-theme-choice");
    if (initialTheme !== "navy" && initialTheme !== "light") {
      throw new Error("Не удалось определить исходную тему приложения.");
    }

    const failedTheme = initialTheme === "navy" ? "light" : "navy";
    await page.evaluate(() => {
      (
        window as Window & { __failPokerStorageWrites?: boolean }
      ).__failPokerStorageWrites = true;
    });

    await page.locator(`[data-theme-choice="${failedTheme}"]`).click();

    const recoveryNotice = page
      .getByRole("alert")
      .filter({ hasText: "Не удалось безопасно сохранить данные" });
    await expect(recoveryNotice).toContainText(
      "Не удалось безопасно сохранить данные",
    );
    await expect(recoveryNotice).toContainText(
      "Браузер не смог сохранить последние изменения",
    );
    await expect(page.locator("html")).toHaveClass(
      new RegExp(`(?:^|\\s)${failedTheme}(?:\\s|$)`),
    );

    const downloadPromise = page.waitForEvent("download");
    await recoveryNotice.getByRole("button", { name: "Скачать копию" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^twosevencall-recovery-poker-timer-\d+\.json$/,
    );

    const downloadPath = await download.path();
    if (!downloadPath) {
      throw new Error("Не удалось получить аварийную копию сохранения.");
    }

    const recoveryCopy = JSON.parse(await readFile(downloadPath, "utf8")) as {
      application: string;
      storeName: string;
      issue: string;
      rawValue: string;
    };
    expect(recoveryCopy).toMatchObject({
      application: "TWOSEVENCALL",
      storeName: "poker-timer",
      issue: "write-failed",
    });
    expect(JSON.parse(recoveryCopy.rawValue).state.theme).toBe(failedTheme);

    await page.evaluate(() => {
      (
        window as Window & { __failPokerStorageWrites?: boolean }
      ).__failPokerStorageWrites = false;
    });
    await recoveryNotice
      .getByRole("button", { name: "Закрыть уведомление о сохранении" })
      .click();

    await page.locator(`[data-theme-choice="${initialTheme}"]`).click();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem("poker-timer");
          return raw ? JSON.parse(raw).state?.theme : null;
        }),
      )
      .toBe(initialTheme);

    await page.reload();
    await expect(
      page.locator(`[data-theme-choice="${initialTheme}"]`),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(recoveryNotice).toHaveCount(0);
  });

  test("подтверждает восстановление резервной копии через AppDialog", async ({
    page,
  }) => {
    await page.goto("/backup");
    await page.evaluate(() => {
      window.localStorage.setItem("restore-dialog-test", "keep");
    });

    const backup = {
      app: "raise-up",
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      data: {
        "poker-timer": null,
        "horse-mode": null,
        "raise-up-tournaments": null,
        "raise-up-saved-player-lists-v1": null,
      },
    };

    await page.getByTestId("backup-file-input").setInputFiles({
      name: "test-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await expect(page.getByTestId("backup-preview")).toBeVisible();

    await page.getByRole("button", { name: "Восстановить из файла" }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", {
        name: "Восстановить резервную копию?",
      }),
    ).toBeVisible();
    await expect(dialog).toContainText("test-backup.json");

    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => window.localStorage.getItem("restore-dialog-test")),
      )
      .toBe("keep");
  });
});
