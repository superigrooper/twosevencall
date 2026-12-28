import { expect, test } from "@playwright/test";

test.describe("Редактирование числовых полей", () => {
  test("NumberStepper позволяет очистить поле и ввести новое значение", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");

    const buyIn = page.getByRole("spinbutton", { name: "Бай-ин" });
    await expect(buyIn).toHaveValue("1000");
    await buyIn.fill("");
    await expect(buyIn).toHaveValue("");
    await buyIn.pressSequentially("1550");
    await buyIn.blur();
    await expect(buyIn).toHaveValue("1550");

    const startingStack = page.getByRole("spinbutton", {
      name: "Стартовый стек",
    });
    await startingStack.fill("");
    await expect(startingStack).toHaveValue("");
    await startingStack.pressSequentially("25050");
    await startingStack.blur();
    await expect(startingStack).toHaveValue("25050");
    await startingStack.fill("25050.5");
    await startingStack.blur();
    await expect(startingStack).toHaveValue("25050");
  });

  test("HorseNumberInput позволяет заменить значения настроек H.O.R.S.E.", async ({
    page,
  }) => {
    await page.goto("/horse");
    await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();

    const players = page.getByRole("spinbutton", { name: "Игроков за столом" });
    await players.fill("");
    await expect(players).toHaveValue("");
    await players.pressSequentially("3");
    await players.blur();
    await expect(players).toHaveValue("3");

    const bringIn = page.getByRole("spinbutton", {
      name: "Bring-in (% Small Bet)",
    });
    await bringIn.fill("");
    await expect(bringIn).toHaveValue("");
    await bringIn.pressSequentially("40");
    await bringIn.blur();
    await expect(bringIn).toHaveValue("40");
  });

  test("поля генерации структуры не восстанавливают старое значение во время ввода", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    await page.getByRole("button", { name: "Настроить сетку вручную" }).click();

    const growthRule = page.getByLabel("Правило роста ББ");
    await growthRule.selectOption("multiplier");
    const growthValue = page.getByRole("spinbutton", {
      name: "Параметр роста",
    });
    await expect(growthValue).toHaveValue("1.5");
    await growthValue.fill("");
    await expect(growthValue).toHaveValue("");
    await growthValue.pressSequentially("1.73");
    await growthValue.blur();
    await expect(growthValue).toHaveValue("1.73");
    expect(
      await growthValue.evaluate(
        (element: HTMLInputElement) => element.validity.stepMismatch,
      ),
    ).toBe(false);

    const levelCount = page.getByRole("spinbutton", {
      name: "Игровых уровней",
    });
    await levelCount.fill("");
    await expect(levelCount).toHaveValue("");
    await levelCount.pressSequentially("18");
    await levelCount.blur();
    await expect(levelCount).toHaveValue("18");

    const roundTo = page.getByRole("spinbutton", {
      name: "Округлять до",
    });
    await roundTo.fill("");
    await expect(roundTo).toHaveValue("");
    await roundTo.pressSequentially("25");
    await roundTo.blur();
    await expect(roundTo).toHaveValue("25");
  });

  test("счётчик фишек Color-up можно полностью заменить", async ({ page }) => {
    await page.goto("/color-up");

    const chipCount = page.getByRole("spinbutton", {
      name: "Количество фишек 5 у игрока 1",
    });
    await chipCount.fill("");
    await expect(chipCount).toHaveValue("");
    await chipCount.pressSequentially("3");
    await chipCount.blur();
    await expect(chipCount).toHaveValue("3");
    await chipCount.fill("3.5");
    await chipCount.blur();
    await expect(chipCount).toHaveValue("3");
    await expect(page.getByTestId("color-up-new-chips-player-1")).toHaveText(
      "0",
    );
  });

  test("ValidatedNumberInput в классических настройках позволяет заменить значение", async ({
    page,
  }) => {
    await page.goto("/timer");
    await page.getByRole("button", { name: /Настройки/ }).click();

    const duration = page.getByLabel("Время игрового отрезка (мин):");
    await duration.fill("");
    await expect(duration).toHaveValue("");
    await duration.pressSequentially("17");
    await duration.blur();
    await expect(duration).toHaveValue("17");
  });

  test("стек, выплаты и резерв в ICM-калькуляторе допускают полную замену", async ({
    page,
  }) => {
    await page.goto("/calculator");

    const stack = page.getByRole("spinbutton", { name: "Стек игрока 1" });
    await stack.fill("10000");
    await stack.fill("");
    await expect(stack).toHaveValue("");
    await stack.pressSequentially("8000");
    await stack.blur();
    await expect(stack).toHaveValue("8000");
    await stack.fill("8000.5");
    await stack.blur();
    await expect(stack).toHaveValue("8000");

    const payout = page.getByTestId("payout-input-1");
    await payout.fill("1500");
    await payout.fill("");
    await expect(payout).toHaveValue("");
    await payout.fill("1200.5");
    await payout.blur();
    await expect(payout).toHaveValue("1200.5");

    const reserve = page.getByRole("spinbutton", {
      name: "Резерв победителю",
    });
    await reserve.fill("100");
    await reserve.fill("");
    await expect(reserve).toHaveValue("");
    await reserve.fill("25.5");
    await reserve.blur();
    await expect(reserve).toHaveValue("25.5");
  });

  test("поля с локальным черновиком и текстовые поля также допускают замену", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");

    const name = page.getByLabel("Название турнира");
    await name.fill("");
    await expect(name).toHaveValue("");
    await name.fill("Sunday Home Game");
    await expect(name).toHaveValue("Sunday Home Game");

    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    await page.getByRole("button", { name: "Настроить сетку вручную" }).click();

    const bigBlind = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    await bigBlind.fill("");
    await expect(bigBlind).toHaveValue("");
    await bigBlind.fill("20");
    await bigBlind.blur();
    await expect(bigBlind).toHaveValue("20");
  });

  test("NumberStepper в настройках блайндов поддерживает очистку и последовательный ввод", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();

    const cases = [
      { label: "Начальный большой блайнд", value: "25" },
      { label: "Длительность уровня", value: "17" },
      { label: "Перерыв каждые уровни", value: "0" },
      { label: "Длительность перерыва", value: "7" },
      { label: "Начало анте с BB", value: "3" },
    ];

    for (const { label, value } of cases) {
      const field = page.getByRole("spinbutton", { name: label, exact: true });
      await field.fill("");
      await expect(field).toHaveValue("");
      await field.pressSequentially(value);
      await field.blur();
      await expect(field).toHaveValue(value);
    }
  });

  test("ValidatedNumberInput в редакторе структуры принимает дробный SB и длительность после очистки", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    await page.getByRole("button", { name: "Настроить сетку вручную" }).click();

    await page
      .getByRole("checkbox", {
        name: "Разрешить нестандартные значения блайндов",
      })
      .check();

    const bigBlind = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    await bigBlind.fill("");
    await bigBlind.pressSequentially("25");
    await bigBlind.blur();
    await expect(bigBlind).toHaveValue("25");

    const smallBlind = page.getByRole("spinbutton", {
      name: "Малый блайнд, Уровень 1",
      exact: true,
    });
    await smallBlind.fill("");
    await smallBlind.pressSequentially("1.5");
    await smallBlind.blur();
    await expect(smallBlind).toHaveValue("1.5");

    const duration = page.getByRole("spinbutton", {
      name: "Длительность, Уровень 1",
      exact: true,
    });
    await duration.fill("");
    await duration.pressSequentially("17");
    await duration.blur();
    await expect(duration).toHaveValue("17");

    await page
      .getByRole("button", { name: /Добавить перерыв после последнего блока/ })
      .click();
    const breakDuration = page.getByRole("spinbutton", {
      name: "Длительность, Перерыв 1",
      exact: true,
    });
    await breakDuration.fill("");
    await breakDuration.pressSequentially("7");
    await breakDuration.blur();
    await expect(breakDuration).toHaveValue("7");
  });

  test("ICM сохраняет десятичные выплаты и резерв при последовательном вводе", async ({
    page,
  }) => {
    await page.goto("/calculator");

    await page
      .getByRole("spinbutton", { name: "Стек игрока 1", exact: true })
      .fill("3000");
    await page
      .getByRole("spinbutton", { name: "Стек игрока 2", exact: true })
      .fill("1000");
    await page.getByTestId("payout-input-2").fill("20");

    const payout = page.getByTestId("payout-input-1");
    await payout.fill("");
    await payout.pressSequentially("80.5");
    await payout.blur();
    await expect(payout).toHaveValue("80.5");

    const reserve = page.getByRole("spinbutton", {
      name: "Резерв победителю",
    });
    await reserve.fill("");
    await reserve.pressSequentially("10.5");
    await reserve.blur();
    await expect(reserve).toHaveValue("10.5");
  });

  test("некорректное значение NumberStepper возвращает последнее подтверждённое число", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");

    const buyIn = page.getByRole("spinbutton", { name: "Бай-ин" });
    await buyIn.fill("");
    await buyIn.pressSequentially("1500");
    await buyIn.blur();
    await expect(buyIn).toHaveValue("1500");

    await buyIn.fill("-1");
    await buyIn.blur();
    await expect(buyIn).toHaveValue("1500");
  });

  test("все числовые поля используют кнопки изменения вместо стрелок браузера", async ({
    page,
  }) => {
    const routes = [
      { path: "/tournaments/new" },
      { path: "/timer", openSettings: true },
      { path: "/horse" },
      { path: "/calculator" },
      { path: "/color-up" },
    ] as const;

    for (const route of routes) {
      await page.goto(route.path);

      if ("openSettings" in route && route.openSettings) {
        await page.getByRole("button", { name: /Настройки/ }).click();
      }

      const numberInputs = page.locator('input[type="number"]');
      await expect(numberInputs.first()).toBeVisible();
      const controls = await numberInputs.evaluateAll((elements) =>
        (elements as HTMLInputElement[]).map((input) => ({
          appearance: window.getComputedStyle(input).appearance,
          hasStepperButtons:
            input.previousElementSibling instanceof HTMLButtonElement &&
            input.nextElementSibling instanceof HTMLButtonElement,
          decreaseLabel:
            input.previousElementSibling?.getAttribute("aria-label") ?? "",
          increaseLabel:
            input.nextElementSibling?.getAttribute("aria-label") ?? "",
        })),
      );

      expect(
        controls.length,
        `Числовые поля на странице ${route.path}`,
      ).toBeGreaterThan(0);

      for (const control of controls) {
        expect(control.appearance, route.path).toBe("textfield");
        expect(control.hasStepperButtons, route.path).toBe(true);
        expect(control.decreaseLabel).toMatch(/^Уменьшить значение поля /);
        expect(control.increaseLabel).toMatch(/^Увеличить значение поля /);
      }
    }
  });
});
