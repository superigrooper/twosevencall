import { expect, type Page, test } from "@playwright/test";
import axe from "axe-core";

const axeRoutes = [
  { path: "/", label: "Главная" },
  { path: "/tools", label: "Инструменты" },
  { path: "/guide", label: "О приложении" },
  { path: "/contacts", label: "Контакты" },
  { path: "/backup", label: "Данные и резервные копии" },
  { path: "/timer", label: "Таймер", openSettings: true },
  {
    path: "/tournaments/new",
    label: "Создание турнира",
    waitForHydration: true,
  },
  { path: "/horse", label: "H.O.R.S.E." },
  { path: "/handbook", label: "Справочник", openDictionary: true },
  { path: "/rules/holdem", label: "Правила Холдема" },
  { path: "/calculator", label: "Калькулятор" },
  { path: "/rules", label: "Раздел правил" },
  { path: "/rules/horse", label: "Правила H.O.R.S.E." },
  { path: "/rules/omaha", label: "Правила Омахи" },
  { path: "/rules/stud", label: "Правила Стада" },
  { path: "/handbook/flush", label: "Комбинация Флеш" },
  { path: "/handbook/four-of-a-kind", label: "Комбинация Каре" },
  { path: "/handbook/full-house", label: "Комбинация Фулл-хаус" },
  { path: "/handbook/high-card", label: "Комбинация Старшая карта" },
  { path: "/handbook/one-pair", label: "Комбинация Пара" },
  { path: "/handbook/royal-flush", label: "Комбинация Роял-флеш" },
  { path: "/handbook/straight-flush", label: "Комбинация Стрит-флеш" },
  { path: "/handbook/straight", label: "Комбинация Стрит" },
  { path: "/handbook/three-of-a-kind", label: "Комбинация Сет" },
  { path: "/handbook/two-pair", label: "Комбинация Две пары" },
] as const;

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

type AxeViolation = {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{
    target: string[];
    failureSummary: string | null;
  }>;
};

type AxeWindow = Window & {
  axe?: {
    run: (
      context: Document,
      options: { runOnly: { type: "tag"; values: string[] } },
    ) => Promise<{ violations: AxeViolation[] }>;
  };
};

const headingRoutes = [
  "/",
  "/tools",
  "/info",
  "/contacts",
  "/backup",
  "/timer",
  "/tournaments/new",
  "/horse",
  "/handbook",
  "/guide",
  "/rules",
  "/rules/horse",
  "/rules/holdem",
  "/rules/omaha",
  "/rules/stud",
] as const;

async function expectNamedFormControls(page: Page) {
  const controls = page.locator('input:not([type="hidden"]), select, textarea');
  const count = await controls.count();

  expect(count).toBeGreaterThan(0);

  for (let index = 0; index < count; index += 1) {
    await expect(controls.nth(index)).toHaveAccessibleName(/.+/);
  }
}

async function expectNamedInteractiveElements(page: Page) {
  const controls = page.locator("a[href], button");
  const count = await controls.count();

  for (let index = 0; index < count; index += 1) {
    await expect(controls.nth(index)).toHaveAccessibleName(/.+/);
  }
}

test.describe("Доступность интерфейса", () => {
  test("ссылка пропуска к содержимому доступна с клавиатуры и имеет видимый фокус", async ({
    page,
  }) => {
    await page.goto("/handbook");
    await page.keyboard.press("Tab");

    const skipLink = page.getByRole("link", {
      name: "Перейти к содержимому",
    });
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeVisible();

    const focusStyle = await skipLink.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: Number.parseFloat(style.outlineWidth),
      };
    });

    expect(focusStyle.outlineStyle).not.toBe("none");
    expect(focusStyle.outlineWidth).toBeGreaterThanOrEqual(2);

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main-content$/);
    await expect(page.locator("#main-content")).toBeFocused();
  });

  test("серверная и клиентская отрисовка совпадают при сохранённой тёмной теме", async ({
    page,
  }) => {
    const hydrationErrors: string[] = [];

    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        /(hydration|hydrated|server rendered html|didn't match)/i.test(
          message.text(),
        )
      ) {
        hydrationErrors.push(message.text());
      }
    });

    await page.addInitScript(() => {
      window.localStorage.setItem(
        "poker-timer",
        JSON.stringify({ state: { theme: "navy" }, version: 13 }),
      );
    });

    await page.goto("/timer");
    await expect(page.getByTestId("timer-clock")).toBeVisible();

    // A full document navigation exercises SSR again with the same saved theme.
    await page.goto("/handbook");
    await expect(
      page.getByRole("heading", { name: "Справочник игрока" }),
    ).toBeVisible();

    expect(hydrationErrors).toEqual([]);
  });

  test("основные страницы имеют один главный заголовок", async ({ page }) => {
    for (const route of headingRoutes) {
      await page.goto(route);
      await expect(page.locator("h1")).toHaveCount(1);
    }
  });

  test("переключатель темы имеет понятное имя и работает с клавиатуры на мобильном экране", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/handbook");

    const themeGroup = page.getByRole("group", { name: "Выбор темы" });
    const darkTheme = themeGroup.getByRole("button", {
      name: "Темно: темная тема",
    });
    const lightTheme = themeGroup.getByRole("button", {
      name: "Светло: светлая тема",
    });

    await expect(darkTheme).toBeVisible();
    await expect(lightTheme).toBeVisible();

    await darkTheme.focus();
    await page.keyboard.press("Space");
    await expect(darkTheme).toHaveAttribute("aria-pressed", "true");
    await expect(lightTheme).toHaveAttribute("aria-pressed", "false");
  });

  test("поля настроек классического таймера имеют доступные названия", async ({
    page,
  }) => {
    await page.goto("/timer");
    await page.getByRole("button", { name: /Настройки/ }).click();

    await expectNamedFormControls(page);
    await expect(
      page.getByRole("button", {
        name: "Уменьшить значение поля Стартовый ББ",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Увеличить значение поля Стартовый ББ",
      }),
    ).toBeVisible();
  });

  test("поля H.O.R.S.E. и редактора структуры имеют доступные названия", async ({
    page,
  }) => {
    await page.goto("/horse");
    await expect(
      page.getByRole("heading", { name: "H.O.R.S.E.", exact: true }),
    ).toBeVisible();
    await expectNamedFormControls(page);

    await page.getByRole("button", { name: "Фиксированный шаг" }).click();
    await expectNamedFormControls(page);
    await expect(
      page.getByRole("spinbutton", { name: "Шаг Small Bet" }),
    ).toBeVisible();
  });

  test("поиск справочника имеет связанное текстовое название", async ({
    page,
  }) => {
    await page.goto("/handbook");

    await expectNamedFormControls(page);
    await expect(
      page.getByRole("searchbox", {
        name: "Поиск по термину или определению",
      }),
    ).toBeVisible();
  });

  test("логотип верхней панели доступен как ссылка на главную", async ({
    page,
  }) => {
    await page.goto("/");

    const brandLink = page.getByRole("link", {
      name: "TWOSEVENCALL — на главную",
    });
    await expect(brandLink).toHaveAttribute("href", "/");
    await expect(brandLink).toContainText("TWOSEVENCALL");
  });

  test("ссылки и кнопки основных разделов имеют доступные названия", async ({
    page,
  }) => {
    for (const route of [
      "/",
      "/tools",
      "/info",
      "/contacts",
      "/backup",
      "/timer",
      "/tournaments/new",
      "/horse",
      "/handbook",
      "/guide",
      "/rules",
      "/rules/horse",
      "/rules/holdem",
    ]) {
      await page.goto(route);
      await expectNamedInteractiveElements(page);
    }
  });

  test("кнопки перехода между уровнями имеют доступные названия и описания", async ({
    page,
  }) => {
    await page.goto("/timer");

    const previousLevelButton = page.getByRole("button", {
      name: "Предыдущий уровень",
    });
    await expect(previousLevelButton).toBeVisible();
    await expect(previousLevelButton).toBeDisabled();
    await expect(previousLevelButton).toHaveAttribute(
      "aria-description",
      "Возвращает к предыдущей строке структуры, включая перерыв",
    );

    const nextLevelButton = page.getByRole("button", {
      name: "След. Ур.",
      exact: true,
    });
    await expect(nextLevelButton).toBeVisible();
    await expect(nextLevelButton).toHaveAttribute(
      "aria-description",
      "Переходит к следующему уровню ставок",
    );
  });
});

for (const theme of [
  { id: "light", label: "светлой теме", button: "Светло: светлая тема" },
  { id: "navy", label: "тёмно-синей теме", button: "Темно: темная тема" },
]) {
  for (const route of axeRoutes) {
    test(`axe-core: ${route.label} в ${theme.label}`, async ({ page }) => {
      await page.goto(route.path);

      // Timer and handbook defer their page content until client hydration.
      // Wait for the page heading before interacting with route-specific controls.
      const needsHydration =
        ("openSettings" in route && route.openSettings) ||
        ("openDictionary" in route && route.openDictionary) ||
        ("waitForHydration" in route && route.waitForHydration);

      if (needsHydration) {
        await expect(page.locator("h1")).toHaveCount(1, {
          timeout: 15_000,
        });
      }

      // Accessibility checks must inspect stable colors, not an intermediate
      // frame of the theme transition triggered by the following click.
      await page.addStyleTag({
        content: `
          *,
          *::before,
          *::after {
            animation: none !important;
            transition: none !important;
            scroll-behavior: auto !important;
          }
        `,
      });

      await page
        .getByRole("button", { name: theme.button, exact: true })
        .click();

      if ("openSettings" in route && route.openSettings) {
        const settingsButton = page.getByRole("button", { name: /Настройки/ });
        await expect(settingsButton).toBeVisible({ timeout: 15_000 });
        await settingsButton.click();
      }

      if ("openDictionary" in route && route.openDictionary) {
        await expect(
          page.getByRole("searchbox", {
            name: "Поиск по термину или определению",
          }),
        ).toBeVisible({ timeout: 15_000 });
      }

      await page.addScriptTag({ content: axe.source });

      const violations = await page.evaluate(
        async (tags) => {
          const axeRunner = (window as AxeWindow).axe;
          if (!axeRunner) {
            throw new Error("axe-core не удалось загрузить на страницу");
          }

          const results = await axeRunner.run(document, {
            runOnly: { type: "tag", values: tags },
          });

          return results.violations.map((violation) => ({
            id: violation.id,
            impact: violation.impact,
            help: violation.help,
            nodes: violation.nodes.map((node) => ({
              target: node.target,
              failureSummary: node.failureSummary,
            })),
          }));
        },
        [...wcagTags],
      );

      expect(
        violations,
        `Нарушения WCAG A/AA на ${route.path} в ${theme.label}:
${JSON.stringify(violations, null, 2)}`,
      ).toEqual([]);
    });
  }
}
