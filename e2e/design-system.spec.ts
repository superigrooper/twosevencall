import { expect, test } from "@playwright/test";

const themeCases = [
  {
    id: "light",
    button: "Светло: светлая тема",
    label: "светлой",
    tokens: {
      background: "rgb(243, 245, 247)",
      surface: "rgb(255, 255, 255)",
      accent: "rgb(49, 93, 99)",
      border: "rgb(216, 222, 231)",
    },
  },
  {
    id: "navy",
    button: "Темно: темная тема",
    label: "тёмной",
    tokens: {
      background: "rgb(17, 24, 39)",
      surface: "rgb(31, 41, 55)",
      accent: "rgb(134, 170, 168)",
      border: "rgb(55, 65, 81)",
    },
  },
] as const;

test.describe("Базовая дизайн-система", () => {
  for (const theme of themeCases) {
    test(`токены новой палитры доступны в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.goto("/");
      await page.getByRole("button", { name: theme.button }).click();
      await expect(page.locator("html")).toHaveClass(new RegExp(theme.id));

      const tokens = await page.evaluate(() => {
        const styles = getComputedStyle(document.documentElement);
        const toRgb = (value: string) => {
          const probe = document.createElement("span");
          probe.style.color = value;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };
        return {
          background: toRgb(
            styles.getPropertyValue("--ru-color-app-bg").trim(),
          ),
          surface: toRgb(styles.getPropertyValue("--ru-color-surface").trim()),
          accent: toRgb(styles.getPropertyValue("--ru-color-accent").trim()),
          border: toRgb(styles.getPropertyValue("--ru-color-border").trim()),
        };
      });

      expect(tokens).toEqual(theme.tokens);
    });
  }

  test("общая оболочка использует широкую рабочую область и единую кнопку возврата", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/");

    await expect(page.getByTestId("app-top-bar")).toHaveCSS(
      "position",
      "sticky",
    );
    const homeContainer = page.getByTestId("app-content-container");
    await expect(homeContainer).toBeVisible();
    await expect(homeContainer).toHaveCSS("max-width", "1920px");

    await page.goto("/tournaments/new");
    const setupContainer = page.getByTestId("app-content-container");
    await expect(setupContainer).toBeVisible();
    await expect(setupContainer).toHaveCSS("max-width", "1920px");

    const setupHeader = page.getByTestId("tournament-setup-header");
    const heading = setupHeader.getByRole("heading", {
      name: "Создание турнира",
    });
    const backLink = setupHeader.getByTestId("back-to-list-link");
    await expect(backLink).toHaveAccessibleName("К списку турниров");
    const headingBounds = await heading.boundingBox();
    const backLinkBounds = await backLink.boundingBox();
    if (!headingBounds || !backLinkBounds) {
      throw new Error("Заголовок и ссылка возврата должны быть видимы");
    }
    expect(backLinkBounds.x).toBeGreaterThan(headingBounds.x);

    await page.goto("/calculator");
    await expect(page.getByTestId("back-to-list-link")).toHaveAccessibleName(
      "К списку турниров",
    );

    await page.goto("/color-up");
    await expect(page.getByTestId("back-to-list-link")).toHaveAccessibleName(
      "К списку турниров",
    );
  });

  for (const theme of themeCases) {
    test(`всплывающее меню структуры использует токены в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.goto("/tournaments/new");
      await page.getByRole("button", { name: theme.button }).click();

      await page
        .getByRole("textbox", { name: "Имя нового игрока" })
        .fill("Проверка стилей");
      await page.getByRole("button", { name: /Добавить игрока/ }).click();
      await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
      await page
        .getByRole("button", { name: "Настроить сетку вручную" })
        .click();

      const menuTrigger = page
        .getByTestId("tournament-structure-insert-trigger")
        .first();
      await menuTrigger.click();

      const menu = page.getByTestId("tournament-structure-insertion-menu");
      await expect(menu).toBeVisible();

      const menuColors = await menu.evaluate((element) => {
        const styles = getComputedStyle(element);
        const root = getComputedStyle(document.documentElement);
        const resolveColor = (value: string) => {
          const probe = document.createElement("span");
          probe.style.color = value.trim();
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };

        return {
          background: styles.backgroundColor,
          surface: resolveColor(root.getPropertyValue("--ru-color-surface")),
          border: styles.borderTopColor,
          borderToken: resolveColor(root.getPropertyValue("--ru-color-border")),
        };
      });

      expect(menuColors.background).toBe(menuColors.surface);
      expect(menuColors.border).toBe(menuColors.borderToken);

      const levelAction = menu.getByRole("button", {
        name: /Добавить уровень перед первым блоком/,
      });
      const hoverTokens = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const resolveColor = (value: string) => {
          const probe = document.createElement("span");
          probe.style.color = value.trim();
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };

        return {
          surfaceMuted: resolveColor(
            root.getPropertyValue("--ru-color-surface-muted"),
          ),
          accent: resolveColor(root.getPropertyValue("--ru-color-accent")),
        };
      });

      await levelAction.hover();
      await expect(levelAction).toHaveCSS(
        "background-color",
        hoverTokens.surfaceMuted,
      );
      await expect(levelAction).toHaveCSS("color", hoverTokens.accent);
    });
  }

  test("главная и внутренние хабы используют единые карточки разделов", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const homeIntro = page.getByTestId("page-intro");
    await expect(homeIntro).toHaveCSS("border-bottom-style", "solid");
    await expect(homeIntro).toHaveCSS("border-radius", "0px");
    await expect(homeIntro).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

    const homeCards = page.getByTestId("section-navigation-card");
    await expect(homeCards).toHaveCount(7);
    const featuredHomeCardMinHeight = await homeCards
      .first()
      .evaluate((element) => getComputedStyle(element).minHeight);
    const homeCardStyle = await homeCards.nth(1).evaluate((element) => {
      const styles = getComputedStyle(element);
      return {
        borderRadius: styles.borderRadius,
        minHeight: styles.minHeight,
        backgroundColor: styles.backgroundColor,
        borderColor: styles.borderTopColor,
      };
    });
    expect(Number.parseFloat(featuredHomeCardMinHeight)).toBeGreaterThan(
      Number.parseFloat(homeCardStyle.minHeight),
    );

    await page.goto("/tools");
    const toolsIntro = page.getByTestId("page-intro");
    await expect(toolsIntro).toHaveCSS("border-bottom-style", "solid");
    await expect(toolsIntro).toHaveCSS("border-radius", "0px");
    const toolsIntroBackground = await toolsIntro.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    expect(toolsIntroBackground).toBe("rgba(0, 0, 0, 0)");

    const toolCards = page.getByTestId("section-navigation-card");
    await expect(toolCards).toHaveCount(2);
    const toolCardStyle = await toolCards.first().evaluate((element) => {
      const styles = getComputedStyle(element);
      return {
        borderRadius: styles.borderRadius,
        minHeight: styles.minHeight,
        backgroundColor: styles.backgroundColor,
        borderColor: styles.borderTopColor,
      };
    });
    expect(toolCardStyle).toEqual(homeCardStyle);

    await page.goto("/contacts");
    const externalCards = page.getByTestId("section-navigation-card");
    await expect(externalCards).toHaveCount(2);
    await expect(externalCards.first()).toHaveAttribute("target", "_blank");
    await expect(externalCards.first()).toHaveAttribute("rel", "noreferrer");
  });

  test("основные разделы не содержат эмодзи в тексте или атрибутах интерфейса", async ({
    page,
  }) => {
    const routes = [
      "/",
      "/tournaments",
      "/tournaments/new",
      "/timer",
      "/horse",
      "/tools",
      "/info",
      "/contacts",
      "/backup",
      "/calculator",
      "/color-up",
      "/guide",
      "/rules",
    ];

    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible();

      const emojiText = await page.evaluate(() => {
        const emojiPattern =
          /(?:\p{Emoji_Presentation}(?!\uFE0E)|\p{Extended_Pictographic}\uFE0F)/u;
        const visibleText = document.body.innerText;
        const attributeText = Array.from(
          document.querySelectorAll<HTMLElement>("*"),
        )
          .flatMap((element) =>
            Array.from(element.attributes, (attribute) => attribute.value),
          )
          .join(" ");
        return [visibleText, attributeText].find((text) =>
          emojiPattern.test(text),
        );
      });

      expect(emojiText, `Найдено эмодзи на странице ${route}`).toBeUndefined();
    }
  });

  for (const theme of themeCases) {
    test(`общая оболочка и числовой ввод используют токены в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.goto("/");
      await page.getByRole("button", { name: theme.button }).click();

      const shellTokens = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const resolveColor = (tokenName: string) => {
          const value = root.getPropertyValue(tokenName).trim();
          const probe = document.createElement("span");
          probe.style.color = value;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };

        return {
          accent: resolveColor("--ru-color-accent"),
          surface: resolveColor("--ru-color-surface"),
          text: resolveColor("--ru-color-text"),
          textMuted: resolveColor("--ru-color-text-muted"),
        };
      });

      const skipLink = page.getByRole("link", {
        name: "Перейти к содержимому",
      });
      await skipLink.focus();
      await expect(skipLink).toBeVisible();
      await expect(skipLink).toHaveCSS("border-top-color", shellTokens.accent);
      await expect(skipLink).toHaveCSS("background-color", shellTokens.surface);
      await expect(skipLink).toHaveCSS("color", shellTokens.text);

      const footer = page.getByTestId("app-footer");
      await expect(footer).toHaveCSS("color", shellTokens.textMuted);
      await expect(footer).toContainText(/v \d+\.\d+\.\d+/);

      await page.goto("/timer");
      const hasSelectedTheme = await page
        .locator("html")
        .evaluate(
          (element, themeId) => element.classList.contains(themeId),
          theme.id,
        );
      if (!hasSelectedTheme) {
        await page.getByRole("button", { name: theme.button }).click();
      }

      await page.getByRole("button", { name: /Настройки/ }).click();
      const stepperTokens = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const resolveColor = (tokenName: string) => {
          const value = root.getPropertyValue(tokenName).trim();
          const probe = document.createElement("span");
          probe.style.color = value;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };

        return {
          surfaceMuted: resolveColor("--ru-color-surface-muted"),
          textMuted: resolveColor("--ru-color-text-muted"),
          border: resolveColor("--ru-color-border"),
        };
      });

      const increaseButton = page
        .getByRole("button", { name: /Увеличить значение поля/ })
        .first();
      await expect(increaseButton).toBeVisible();
      await expect(increaseButton).toHaveCSS(
        "background-color",
        stepperTokens.surfaceMuted,
      );
      await expect(increaseButton).toHaveCSS(
        "border-top-color",
        stepperTokens.border,
      );
      await expect(increaseButton).toHaveCSS("color", stepperTokens.textMuted);
    });
  }

  test("логотип ведёт на главную, а верхняя панель содержит только статус и тему", async ({
    page,
  }) => {
    await page.goto("/");
    const brand = page.getByTestId("app-top-bar-primary");
    const brandLink = page.getByTestId("app-brand-link");
    await expect(brandLink).toHaveAttribute("href", "/");
    await expect(brandLink).toHaveAccessibleName("TWOSEVENCALL — на главную");
    await expect(
      brand.locator("span").getByText("TWOSEVENCALL", { exact: true }),
    ).toBeVisible();
    await expect(brand.locator("svg").first()).toBeVisible();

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
  });

  for (const theme of themeCases) {
    test(`кнопка ТВ-режима использует акцент темы при наведении в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.goto("/timer");
      await page.getByRole("button", { name: theme.button }).click();

      const tvModeButton = page.getByRole("button", {
        name: "Режим для телевизора",
      });
      await expect(tvModeButton).toBeVisible();

      const accent = await page.evaluate(() => {
        const value = getComputedStyle(document.documentElement)
          .getPropertyValue("--ru-color-accent")
          .trim();
        const probe = document.createElement("span");
        probe.style.color = value;
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });

      await tvModeButton.hover();
      await expect(tvModeButton).toHaveCSS("border-top-color", accent);
      await expect(tvModeButton).toHaveCSS("color", accent);
    });

    test(`кнопки перехода уровня в ТВ-режиме имеют заметный hover в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/timer");
      await page.getByRole("button", { name: theme.button }).click();
      await page.getByRole("button", { name: "Режим для телевизора" }).click();

      await expect(page.getByTestId("timer-tv-card")).toBeVisible();

      const accent = await page.evaluate(() => {
        const value = getComputedStyle(document.documentElement)
          .getPropertyValue("--ru-color-accent")
          .trim();
        const probe = document.createElement("span");
        probe.style.color = value;
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });

      const nextLevel = page.getByRole("button", {
        name: "Следующий уровень",
      });
      await expect(nextLevel).toBeEnabled();
      await nextLevel.hover();
      await expect(nextLevel).toHaveCSS("border-top-color", accent);
      await expect(nextLevel).toHaveCSS("color", accent);

      await nextLevel.click();
      const previousLevel = page.getByRole("button", {
        name: "Предыдущий уровень",
      });
      await expect(previousLevel).toBeEnabled();
      await previousLevel.hover();
      await expect(previousLevel).toHaveCSS("border-top-color", accent);
      await expect(previousLevel).toHaveCSS("color", accent);
    });
  }

  for (const theme of themeCases) {
    test(`подтверждение сброса H.O.R.S.E. использует основной акцент в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.goto("/horse");
      await page.getByRole("button", { name: theme.button }).click();
      await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();
      await page.getByRole("button", { name: "Сбросить", exact: true }).click();

      const confirmation = page.getByRole("alertdialog");
      await expect(confirmation).toBeVisible();
      const confirmButton = confirmation.getByRole("button", {
        name: "Сбросить турнир",
      });
      await expect(confirmButton).toBeVisible();

      const colors = await page.evaluate(() => {
        const horsePage = document.querySelector(".horse-page");
        if (!horsePage) {
          throw new Error("H.O.R.S.E. theme root is missing");
        }

        const horseTheme = getComputedStyle(horsePage);
        const resolveColor = (value: string) => {
          const probe = document.createElement("span");
          probe.style.color = value.trim();
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };

        return {
          accent: resolveColor(
            horseTheme.getPropertyValue("--ru-color-accent"),
          ),
          onAccent: resolveColor(
            horseTheme.getPropertyValue("--ru-color-on-accent"),
          ),
        };
      });

      await expect(confirmButton).toHaveCSS("background-color", colors.accent);
      await expect(confirmButton).toHaveCSS("color", colors.onAccent);
    });
  }

  test("устаревшие красные hover-рамки используют фирменный акцент", async ({
    page,
  }) => {
    await page.goto("/timer");

    await page.evaluate(() => {
      const probe = document.createElement("button");
      probe.type = "button";
      probe.textContent = "Проверка рамки";
      probe.className =
        "hover:border-red-500 border-[#e94560] hover:border-[#e94560]";
      probe.style.borderWidth = "1px";
      probe.style.borderStyle = "solid";
      probe.style.padding = "8px";
      document.body.append(probe);
    });

    const probe = page.getByRole("button", { name: "Проверка рамки" });
    const accent = await page.evaluate(() => {
      const value = getComputedStyle(document.documentElement)
        .getPropertyValue("--ru-color-accent")
        .trim();
      const element = document.createElement("span");
      element.style.color = value;
      document.body.append(element);
      const color = getComputedStyle(element).color;
      element.remove();
      return color;
    });

    await probe.hover();
    await expect(probe).toHaveCSS("border-top-color", accent);
  });

  test("числовые поля классического таймера не показывают стрелки браузера и имеют кнопки − / +", async ({
    page,
  }) => {
    await page.goto("/timer");
    await page.getByRole("button", { name: /Настройки/ }).click();

    const durationInput = page.getByRole("spinbutton", {
      name: "Время игрового отрезка (мин):",
    });
    await expect(durationInput).toBeVisible();

    const numberInputs = page.locator('input[type="number"]');
    const inputCount = await numberInputs.count();
    expect(inputCount).toBeGreaterThan(0);

    for (let index = 0; index < inputCount; index += 1) {
      const input = numberInputs.nth(index);
      const appearance = await input.evaluate(
        (element) => getComputedStyle(element).appearance,
      );
      expect(appearance).toBe("textfield");

      const stepperButtons = input.locator("xpath=..").getByRole("button");
      await expect(stepperButtons).toHaveCount(2);
      await expect(stepperButtons.nth(0)).toHaveAccessibleName(
        /^Уменьшить значение поля /,
      );
      await expect(stepperButtons.nth(1)).toHaveAccessibleName(
        /^Увеличить значение поля /,
      );
    }

    await durationInput.fill("17");
    await durationInput.press("Tab");
    await expect(durationInput).toHaveValue("17");

    const stepperButtons = durationInput
      .locator("xpath=..")
      .getByRole("button");
    await stepperButtons.nth(1).click();
    await expect(durationInput).toHaveValue("18");
    await stepperButtons.nth(0).click();
    await expect(durationInput).toHaveValue("17");
  });

  for (const theme of themeCases) {
    test(`страница инструкции использует токены темы в ${theme.label} теме`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto("/guide");
      await page.getByRole("button", { name: theme.button }).click();

      const intro = page.getByTestId("page-intro");
      await expect(intro).toBeVisible();
      await expect(intro).toHaveCSS("border-bottom-color", theme.tokens.border);
      await expect(intro).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

      const startSection = page.locator("#start");
      await expect(startSection).toHaveCSS(
        "background-color",
        theme.tokens.surface,
      );

      const quickPlayLink = page.getByTestId("page-intro").getByRole("link", {
        name: "Быстрая игра",
      });
      await quickPlayLink.hover();
      await expect(quickPlayLink).toHaveCSS(
        "border-top-color",
        theme.tokens.accent,
      );
      await expect(quickPlayLink).toHaveCSS("color", theme.tokens.accent);

      const legacyClasses = await page
        .getByTestId("app-content-container")
        .locator("[class]")
        .evaluateAll((elements) =>
          elements
            .flatMap((element) =>
              (element.getAttribute("class") ?? "").split(/\s+/),
            )
            .filter((className) =>
              /(?:^|:)(?:bg|border|text)-(?:red|rose|pink|violet|indigo|cyan)-|#e94560/i.test(
                className,
              ),
            ),
        );
      expect(legacyClasses).toEqual([]);

      for (const width of [320, 768, 1280]) {
        await page.setViewportSize({ width, height: 1000 });
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        );
        expect(overflow).toBe(false);
      }
    });
  }
});
