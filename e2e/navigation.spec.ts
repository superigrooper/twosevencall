import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

type BackupStorageSnapshot = {
  "poker-timer": string | null;
  "horse-mode": string | null;
  "raise-up-tournaments": string | null;
  "raise-up-saved-player-lists-v1": string | null;
};

function normalizeBackupStorageSnapshot(storage: BackupStorageSnapshot) {
  const snapshot = Object.fromEntries(
    Object.entries(storage).map(([key, value]) => [
      key,
      value === null ? null : JSON.parse(value),
    ]),
  ) as Record<string, unknown>;

  const pokerTimer = snapshot["poker-timer"] as {
    state?: Record<string, unknown>;
  } | null;
  if (pokerTimer?.state) {
    delete pokerTimer.state.timerUpdatedAt;
  }

  const tournamentStore = snapshot["raise-up-tournaments"] as {
    state?: {
      sessions?: Array<{
        updatedAt?: number;
        timer?: {
          secondsRemaining?: number;
          updatedAt?: number;
        };
      }>;
    };
  } | null;
  for (const session of tournamentStore?.state?.sessions ?? []) {
    delete session.updatedAt;
    if (session.timer) {
      delete session.timer.secondsRemaining;
      delete session.timer.updatedAt;
    }
  }

  return snapshot;
}

const mainRoutes = [
  {
    path: "/tournaments",
    heading: /Мои турниры/,
  },
  {
    path: "/timer",
    testId: "timer-level",
  },
  {
    path: "/horse",
    heading: "H.O.R.S.E.",
    exactHeading: true,
  },
  {
    path: "/tools",
    heading: "Инструменты",
    exactHeading: true,
  },
  {
    path: "/guide",
    heading: "О приложении",
    exactHeading: true,
  },
  {
    path: "/backup",
    heading: /Данные и резервные копии/,
  },
  {
    path: "/contacts",
    heading: "Контакты",
    exactHeading: true,
  },
] as const;

const rulePages = [
  {
    path: "/rules/holdem",
    link: "/rules/holdem",
    heading: /Безлимитный Техасский Холдем/,
  },
  {
    path: "/rules/omaha",
    link: "/rules/omaha",
    heading: /Пот-Лимит Омаха/,
  },
  {
    path: "/rules/stud",
    link: "/rules/stud",
    heading: /Семикарточный Стад/,
  },
  {
    path: "/rules/horse",
    link: "/rules/horse",
    heading: /H\.O\.R\.S\.E\. — смешанная игра/,
  },
] as const;

test.describe("Резервная копия данных", () => {
  test("восстанавливает данные и удаляет локальные записи, отсутствующие в файле", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("backup-test-seeded") === "true") return;
      sessionStorage.setItem("backup-test-seeded", "true");
      localStorage.setItem(
        "poker-timer",
        JSON.stringify({ state: { theme: "navy" }, version: 13 }),
      );
      localStorage.setItem(
        "horse-mode",
        JSON.stringify({ state: { isStarted: true }, version: 5 }),
      );
      localStorage.setItem(
        "raise-up-tournaments",
        JSON.stringify({
          state: { templates: [], sessions: [], activeSessionId: null },
          version: 1,
        }),
      );
      localStorage.setItem("raise-up-saved-player-lists-v1", "[]");
    });
    await page.goto("/backup");

    const incomingBackup = {
      app: "twosevencall",
      schemaVersion: 1,
      createdAt: "2026-12-15T12:00:00.000Z",
      data: {
        "poker-timer": { state: { theme: "light" }, version: 13 },
        "horse-mode": null,
        "raise-up-tournaments": null,
        "raise-up-saved-player-lists-v1": null,
      },
    };
    await page.getByTestId("backup-file-input").setInputFiles({
      name: "twosevencall-backup-test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(incomingBackup)),
    });

    await expect(page.getByTestId("backup-preview")).toContainText(
      "twosevencall-backup-test.json",
    );
    await expect(
      page.getByRole("button", { name: "Восстановить из файла" }),
    ).toBeEnabled();

    await page.getByRole("button", { name: "Восстановить из файла" }).click();
    const restoreDialog = page.getByRole("dialog");
    await expect(restoreDialog).toBeVisible();
    await restoreDialog.getByRole("button", { name: "Восстановить" }).click();

    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = localStorage.getItem("poker-timer");
          if (!raw) return null;
          return JSON.parse(raw).state.theme;
        }),
      )
      .toBe("light");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const readState = (key: string) => {
            const raw = localStorage.getItem(key);
            if (!raw) return null;
            return JSON.parse(raw).state as Record<string, unknown>;
          };
          const horse = readState("horse-mode");
          const tournaments = readState("raise-up-tournaments");
          return {
            horseStarted: horse?.isStarted ?? false,
            horseHistoryCount: Array.isArray(horse?.tournamentHistory)
              ? horse.tournamentHistory.length
              : 0,
            tournamentSessionCount: Array.isArray(tournaments?.sessions)
              ? tournaments.sessions.length
              : 0,
            tournamentTemplateCount: Array.isArray(tournaments?.templates)
              ? tournaments.templates.length
              : 0,
            playerLists: localStorage.getItem("raise-up-saved-player-lists-v1"),
          };
        }),
      )
      .toEqual({
        horseStarted: false,
        horseHistoryCount: 0,
        tournamentSessionCount: 0,
        tournamentTemplateCount: 0,
        playerLists: null,
      });
  });

  test("переносит полный набор данных через резервную копию в чистый профиль", async ({
    browser,
    page,
  }) => {
    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toBeVisible();
    await page.getByRole("button", { name: "Темно: темная тема" }).click();
    await expect(
      page.getByRole("button", { name: "Светло: светлая тема" }),
    ).toBeVisible();

    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: "H.O.R.S.E.", exact: true }),
    ).toBeVisible();
    await page.getByRole("spinbutton", { name: "Игроков за столом" }).fill("2");
    await page.getByRole("button", { name: "Начать турнир" }).click();
    await expect(
      page.getByRole("button", { name: /Раздача завершена/ }),
    ).toBeVisible();

    await page.goto("/tournaments/new");
    await page.getByPlaceholder("Имя игрока").fill("Анна");
    await page.getByRole("button", { name: "+ Добавить игрока" }).click();
    await page.getByPlaceholder("Имя игрока").fill("Борис");
    await page.getByRole("button", { name: "+ Добавить игрока" }).click();

    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("Резервная пятница");
    await page
      .getByRole("button", { name: "Сохранить список", exact: true })
      .click();
    await expect(page.getByTestId("saved-player-list-card")).toContainText(
      "Резервная пятница",
    );

    await page.getByRole("button", { name: "Далее: Блайнды" }).click();
    await page.getByRole("button", { name: "Далее: Ребаи и аддоны" }).click();
    await page.getByRole("button", { name: "Далее: Выплаты" }).click();
    await page.getByRole("button", { name: "Далее: Проверка" }).click();
    await page.getByRole("button", { name: "Начать турнир" }).click();
    await expect(page).toHaveURL(/\/tournaments\/session\?id=tournament-/);
    const sessionUrl = page.url();
    await expect(
      page.getByRole("heading", { name: "Участники" }),
    ).toBeVisible();

    await page.goto("/backup");
    await expect(page.getByTestId("backup-page")).toBeVisible();

    const sourceStorage = await page.evaluate(() => ({
      "poker-timer": window.localStorage.getItem("poker-timer"),
      "horse-mode": window.localStorage.getItem("horse-mode"),
      "raise-up-tournaments": window.localStorage.getItem(
        "raise-up-tournaments",
      ),
      "raise-up-saved-player-lists-v1": window.localStorage.getItem(
        "raise-up-saved-player-lists-v1",
      ),
    }));
    for (const value of Object.values(sourceStorage)) {
      expect(value).not.toBeNull();
    }

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Скачать резервную копию" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^twosevencall-backup-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const downloadPath = await download.path();
    if (!downloadPath) {
      throw new Error("Резервная копия не была сохранена Playwright.");
    }

    const exportedBackup = JSON.parse(await readFile(downloadPath, "utf8")) as {
      app: string;
      schemaVersion: number;
      data: Record<string, unknown>;
    };
    expect(exportedBackup.app).toBe("twosevencall");
    expect(exportedBackup.schemaVersion).toBe(1);

    for (const [key, rawValue] of Object.entries(sourceStorage)) {
      expect(exportedBackup.data[key]).toEqual(
        rawValue === null ? null : JSON.parse(rawValue),
      );
    }
    expect(exportedBackup.data["raise-up-tournaments"]).not.toBeNull();
    expect(exportedBackup.data["raise-up-saved-player-lists-v1"]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Резервная пятница" }),
      ]),
    );

    const restoredContext = await browser.newContext();
    try {
      const restoredPage = await restoredContext.newPage();
      await restoredPage.goto("/backup");
      await restoredPage.getByTestId("backup-file-input").setInputFiles({
        name: download.suggestedFilename(),
        mimeType: "application/json",
        buffer: await readFile(downloadPath),
      });
      await expect(restoredPage.getByTestId("backup-preview")).toContainText(
        download.suggestedFilename(),
      );
      await restoredPage
        .getByRole("button", { name: "Восстановить из файла" })
        .click();

      const restoreDialog = restoredPage.getByRole("dialog");
      await expect(restoreDialog).toBeVisible();
      await Promise.all([
        restoredPage.waitForNavigation({ waitUntil: "domcontentloaded" }),
        restoreDialog.getByRole("button", { name: "Восстановить" }).click(),
      ]);
      await expect(restoredPage.getByTestId("backup-page")).toBeVisible();

      const restoredStorage = await restoredPage.evaluate(() => ({
        "poker-timer": window.localStorage.getItem("poker-timer"),
        "horse-mode": window.localStorage.getItem("horse-mode"),
        "raise-up-tournaments": window.localStorage.getItem(
          "raise-up-tournaments",
        ),
        "raise-up-saved-player-lists-v1": window.localStorage.getItem(
          "raise-up-saved-player-lists-v1",
        ),
      }));
      expect(normalizeBackupStorageSnapshot(restoredStorage)).toEqual(
        normalizeBackupStorageSnapshot(sourceStorage),
      );

      const restoredTournament = JSON.parse(
        restoredStorage["raise-up-tournaments"] ?? "null",
      ) as {
        state?: {
          sessions?: Array<{
            status?: string;
            timer?: {
              isPaused?: boolean;
              secondsRemaining?: number;
            };
          }>;
        };
      } | null;
      const restoredSession = restoredTournament?.state?.sessions?.[0];
      expect(restoredSession?.status).toBe("running");
      expect(restoredSession?.timer?.isPaused).toBe(false);
      expect(restoredSession?.timer?.secondsRemaining).toBeGreaterThan(0);
      await expect(
        restoredPage.getByRole("button", { name: "Светло: светлая тема" }),
      ).toBeVisible();

      await restoredPage.goto("/horse");
      await expect(
        restoredPage.getByRole("button", { name: /Раздача завершена/ }),
      ).toBeVisible();

      await restoredPage.goto(sessionUrl);
      await expect(
        restoredPage.getByRole("heading", { name: "Новый турнир" }),
      ).toBeVisible();
      await expect(restoredPage.getByText("Анна")).toBeVisible();
      await expect(restoredPage.getByText("Борис")).toBeVisible();

      await restoredPage.goto("/tournaments/new");
      await expect(
        restoredPage.getByTestId("saved-player-list-card"),
      ).toContainText("Резервная пятница");
    } finally {
      await restoredContext.close();
    }
  });
});

test.describe("Навигация приложения", () => {
  test("главная страница показывает основные разделы без клиентского JavaScript", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });

    try {
      const page = await context.newPage();
      await page.goto("/");

      await expect(page.locator("main a[href]")).toHaveCount(7);
      await expect(page.locator('main a[href="/tournaments"]')).toBeVisible();
      await expect(page.locator('main a[href="/timer"]')).toContainText(
        "Быстрая игра",
      );
      await expect(page.locator('main a[href="/horse"]')).toBeVisible();
      await expect(page.locator('main a[href="/tools"]')).toBeVisible();
      await expect(page.locator('main a[href="/guide"]')).toBeVisible();
      await expect(page.locator('main a[href="/backup"]')).toBeVisible();
      await expect(page.locator('main a[href="/contacts"]')).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Темно: темная тема" }),
      ).toBeEnabled();
      await expect(
        page.getByRole("button", { name: "Светло: светлая тема" }),
      ).toBeEnabled();
      await expect(page.getByTestId("app-brand-link")).toHaveAttribute(
        "href",
        "/",
      );
      await expect(page.getByTestId("app-online-status")).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("переключатель темы работает до завершения гидратации", async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: "light" });

    try {
      const page = await context.newPage();
      // Leave the server-rendered inline theme handler in place, but prevent
      // Next.js client bundles from hydrating React before the click.
      await page.route("**/_next/static/**/*.js*", (route) => route.abort());
      await page.goto("/");

      const darkThemeButton = page.getByRole("button", {
        name: "Темно: темная тема",
      });
      await expect(darkThemeButton).toBeEnabled();
      await darkThemeButton.click();

      await expect(page.locator("html")).toHaveClass(/navy/);
      await expect
        .poll(() =>
          page
            .locator("#main-content > div")
            .evaluate((element) => getComputedStyle(element).backgroundColor),
        )
        .toBe("rgb(17, 24, 39)");
      await expect
        .poll(() =>
          darkThemeButton.evaluate(
            (button) => getComputedStyle(button).backgroundColor,
          ),
        )
        .toBe("rgb(134, 170, 168)");
      expect(
        await page.evaluate(
          () =>
            (window as Window & { __RAISE_UP_PENDING_THEME?: string })
              .__RAISE_UP_PENDING_THEME,
        ),
      ).toBe("navy");
    } finally {
      await context.close();
    }
  });

  test("переключатель темы работает при первом запуске", async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: "light" });

    try {
      const page = await context.newPage();
      await page.addInitScript(() => {
        localStorage.removeItem("poker-timer");
      });
      await page.goto("/");

      const darkThemeButton = page.getByRole("button", {
        name: "Темно: темная тема",
      });
      await expect(darkThemeButton).toBeEnabled();
      await darkThemeButton.click();
      await expect(page.locator("html")).toHaveClass(/navy/);
      await expect(darkThemeButton).toHaveAttribute("aria-pressed", "true");
      await expect
        .poll(() =>
          page
            .locator("#main-content > div")
            .evaluate((element) => getComputedStyle(element).backgroundColor),
        )
        .toBe("rgb(17, 24, 39)");
      await expect
        .poll(() =>
          page
            .locator("body")
            .evaluate((element) => getComputedStyle(element).backgroundColor),
        )
        .toBe("rgb(17, 24, 39)");

      const lightThemeButton = page.getByRole("button", {
        name: "Светло: светлая тема",
      });
      await lightThemeButton.click();
      await expect(page.locator("html")).toHaveClass(/light/);
      await expect(lightThemeButton).toHaveAttribute("aria-pressed", "true");
      await expect
        .poll(() =>
          page
            .locator("#main-content > div")
            .evaluate((element) => getComputedStyle(element).backgroundColor),
        )
        .toBe("rgb(243, 245, 247)");
      await expect
        .poll(() =>
          page
            .locator("body")
            .evaluate((element) => getComputedStyle(element).backgroundColor),
        )
        .toBe("rgb(243, 245, 247)");
    } finally {
      await context.close();
    }
  });

  test("главная страница показывает семь основных разделов", async ({
    page,
  }) => {
    await page.goto("/");

    const cards = page.locator("main a[href]");
    await expect(cards).toHaveCount(7);

    for (const route of [
      "/tournaments",
      "/timer",
      "/horse",
      "/tools",
      "/guide",
      "/backup",
      "/contacts",
    ]) {
      await expect(page.locator(`main a[href="${route}"]`)).toBeVisible();
    }

    await expect(page.locator('main a[href="/calculator"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/color-up"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/rules"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/info"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/handbook"]')).toHaveCount(0);
  });

  for (const route of mainRoutes) {
    test(`открывает раздел ${route.path} и возвращает на главную`, async ({
      page,
    }) => {
      await page.goto("/");

      await page.locator(`main a[href="${route.path}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${route.path}/?$`));

      if ("testId" in route) {
        await expect(page.getByTestId(route.testId)).toBeVisible();
      } else {
        await expect(
          page.getByRole("heading", {
            name: route.heading,
            exact: "exactHeading" in route && route.exactHeading,
          }),
        ).toBeVisible();
      }

      const homeLink = page.getByTestId("app-brand-link");
      await expect(homeLink).toBeVisible();
      await homeLink.click();

      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator('main a[href="/timer"]')).toBeVisible();
    });
  }

  test("мастер настройки создаёт и запускает турнир из черновика", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("raise-up-tournaments");
    });
    await page.goto("/tournaments");

    await page
      .getByRole("link", { name: /Создать турнир/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/tournaments\/new/);
    await expect(
      page.getByRole("heading", { name: "Создание турнира" }),
    ).toBeVisible();

    await page.getByPlaceholder("Имя игрока").fill("Анна");
    await page.getByRole("button", { name: "+ Добавить игрока" }).click();
    await page.getByPlaceholder("Имя игрока").fill("Борис");
    await page.getByRole("button", { name: "+ Добавить игрока" }).click();

    await page.getByRole("button", { name: "Далее: Блайнды" }).click();
    await page.getByRole("button", { name: "Далее: Ребаи и аддоны" }).click();
    await page.getByRole("button", { name: "Далее: Выплаты" }).click();
    await page.getByRole("button", { name: "Далее: Проверка" }).click();

    await expect(page.getByText("Призовой фонд сейчас").first()).toBeVisible();
    await page.getByRole("button", { name: "Начать турнир" }).click();

    await expect(page).toHaveURL(/\/tournaments\/session\?id=tournament-/);
    await expect(
      page.getByRole("heading", { name: "Новый турнир" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Участники" }),
    ).toBeVisible();
    await expect(page.getByText("Анна")).toBeVisible();
    await expect(page.getByText("Борис")).toBeVisible();
  });

  test("логотип верхней панели возвращает на главную", async ({ page }) => {
    await page.goto("/rules");

    const actions = page.getByTestId("app-top-bar-actions");
    await expect(actions.getByTestId("app-online-status")).toBeVisible();
    await expect(
      actions.getByRole("button", { name: "Темно: темная тема" }),
    ).toBeVisible();
    await expect(
      actions.getByRole("button", { name: "Светло: светлая тема" }),
    ).toBeVisible();
    await expect(actions.getByRole("link")).toHaveCount(0);
    await expect(
      actions.getByRole("button", {
        name: /Как установить TWOSEVENCALL|Установить TWOSEVENCALL/,
      }),
    ).toHaveCount(0);

    await page.getByTestId("app-brand-link").click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("ссылки в оглавлении О приложении ведут к существующим разделам", async ({
    page,
  }) => {
    const sections = [
      { label: "Начало работы", id: "start" },
      { label: "Быстрая игра", id: "timer" },
      { label: "Пресеты и структуры", id: "structures" },
      { label: "H.O.R.S.E.", id: "horse" },
      { label: "Инструменты и данные", id: "other" },
    ];

    await page.goto("/guide");

    const navigation = page.getByRole("navigation", {
      name: "Разделы руководства",
    });

    for (const section of sections) {
      const link = navigation.getByRole("link", {
        name: section.label,
        exact: true,
      });

      await expect(link).toHaveAttribute("href", `#${section.id}`);
      await link.click();

      await expect(page).toHaveURL(new RegExp(`#${section.id}$`));
      await expect(page.locator(`#${section.id}`)).toBeVisible();
    }
  });

  test("Инструменты объединяют ICM и разделение фишек", async ({ page }) => {
    await page.goto("/");
    await page.locator('main a[href="/tools"]').click();
    await expect(page).toHaveURL(/\\/tools\\/?$/);

    await expect(
      page.getByRole("heading", { name: "Инструменты", exact: true }),
    ).toBeVisible();
    await expect(page.locator('main a[href="/calculator"]')).toBeVisible();
    await expect(page.locator('main a[href="/color-up"]')).toBeVisible();

    await page.locator('main a[href="/calculator"]').click();
    await expect(page).toHaveURL(/\/calculator\/?$/);
    await expect(
      page.getByRole("heading", {
        name: /Покерный калькулятор|ICM-калькулятор/,
      }),
    ).toBeVisible();

    await page.goto("/tools");
    await page.locator('main a[href="/color-up"]').click();
    await expect(page).toHaveURL(/\/color-up\/?$/);
    await expect(
      page.getByRole("heading", { name: /Убрать мелкие фишки/ }),
    ).toBeVisible();
  });

  test("раздел О приложении посвящён функциям турнирного менеджера", async ({
    page,
  }) => {
    await page.goto("/");
    await page.locator('main a[href="/guide"]').click();

    await expect(
      page.getByRole("heading", { name: "О приложении", exact: true }),
    ).toBeVisible();
    for (const route of ["/tournaments", "/timer", "/horse", "/tools"]) {
      await expect(
        page.locator(`[data-testid="page-intro"] a[href="${route}"]`),
      ).toBeVisible();
    }
    await expect(page.locator('main a[href="/handbook"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/rules"]')).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Разделы руководства" }),
    ).toBeVisible();
    await expect(page.locator("#tournament-manager")).toContainText(
      "Турнирный менеджер",
    );
  });

  test("старый адрес /info перенаправляет на раздел О приложении", async ({
    page,
  }) => {
    await page.goto("/info");

    await expect(page).toHaveURL(/\/guide\/?$/);
    await expect(
      page.getByRole("heading", { name: "О приложении", exact: true }),
    ).toBeVisible();
  });

  test("футер и раздел О приложении показывают commit текущей сборки", async ({
    page,
  }) => {
    await page.goto("/guide");

    const footerCommit = page.getByTestId("app-footer-commit");
    await expect(footerCommit).toHaveText(/^[a-f0-9]{7}$/);
    const commitUrl = await footerCommit.getAttribute("href");
    expect(commitUrl).toMatch(
      /^https:\/\/github\.com\/superigrooper\/twosevencall\/commit\/[a-f0-9]{40}$/,
    );

    const buildDetails = page.getByTestId("app-build-details");
    await expect(buildDetails).toBeVisible();
    await expect(buildDetails).toContainText("Версия приложения");
    await expect(buildDetails).toContainText("Коммит сборки");
    await expect(buildDetails).toContainText("Дата сборки");
    await expect(buildDetails).toContainText(
      commitUrl?.split("/").at(-1) ?? "",
    );
  });

  test("раздел Контакты содержит ссылки на репозиторий и обратную связь", async ({
    page,
  }) => {
    await page.goto("/");
    await page.locator('main a[href="/contacts"]').click();

    await expect(page.getByRole("heading", { name: "Контакты" })).toBeVisible();
    await expect(
      page.locator('a[href="https://github.com/superigrooper/twosevencall"]'),
    ).toBeVisible();
    await expect(
      page.locator(
        'a[href="https://github.com/superigrooper/twosevencall/issues"]',
      ),
    ).toBeVisible();
  });

  for (const route of rulePages) {
    test(`раздел правил открывает ${route.path} и возвращает к списку`, async ({
      page,
    }) => {
      await page.goto("/rules");

      await page.locator(`main a[href="${route.link}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${route.path}/?$`));
      await expect(
        page.getByRole("heading", { name: route.heading }),
      ).toBeVisible();

      await page.getByRole("link", { name: /К списку/ }).click();
      await expect(page).toHaveURL(/\/rules\/?$/);
      await expect(
        page.getByRole("heading", { name: /Правила покера/ }),
      ).toBeVisible();
    });
  }
});
