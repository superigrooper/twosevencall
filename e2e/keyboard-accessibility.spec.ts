import { expect, test } from "@playwright/test";

async function openTournamentStructureEditor(
  page: import("@playwright/test").Page,
) {
  await page.goto("/tournaments/new");

  const nextStepButton = page.getByRole("button", {
    name: /Далее: Блайнды/,
  });
  await nextStepButton.focus();
  await page.keyboard.press("Enter");

  const editorToggle = page.getByRole("button", {
    name: "Настроить сетку вручную",
  });
  await editorToggle.focus();
  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("heading", {
      name: "Ручная настройка структуры",
      exact: true,
    }),
  ).toBeVisible();
}

function getHorseNumberInput(
  page: import("@playwright/test").Page,
  name: string,
) {
  return page.getByRole("spinbutton", { name, exact: true });
}

test.describe("Клавиатурное управление сеткой турнира и таймером", () => {
  test("добавляет уровень, редактирует длительность и удаляет строку с клавиатуры", async ({
    page,
  }) => {
    await openTournamentStructureEditor(page);

    const rows = page.getByTestId("tournament-structure-row");
    const initialCount = await rows.count();

    const addLevelButton = page.getByRole("button", {
      name: "Добавить уровень перед первым блоком",
    });
    await addLevelButton.focus();
    await page.keyboard.press("Enter");

    await expect(rows).toHaveCount(initialCount + 1);
    const bigBlindInput = page.getByRole("spinbutton", {
      name: "Большой блайнд, Уровень 1",
      exact: true,
    });
    await expect(bigBlindInput).toBeFocused();
    await expect(bigBlindInput).toHaveCSS("outline-width", "1px");
    await expect(bigBlindInput).toHaveCSS("outline-offset", "1px");

    const durationInput = page.getByRole("spinbutton", {
      name: "Длительность, Уровень 1",
      exact: true,
    });
    const increaseDurationButton = page.getByRole("button", {
      name: "Увеличить значение поля Длительность, Уровень 1",
      exact: true,
    });
    const originalDuration = Number(await durationInput.inputValue());
    await increaseDurationButton.focus();
    await page.keyboard.press("Enter");
    await expect(durationInput).toHaveValue(String(originalDuration + 1));

    const initialBreakCount = await page
      .locator('[data-row-kind="break"]')
      .count();
    const addBreakButton = page.getByRole("button", {
      name: "Добавить перерыв после последнего блока",
    });
    await addBreakButton.focus();
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(initialCount + 2);

    const insertedBreakNumber = initialBreakCount + 1;
    const appendedBreakRow = rows.last();
    const removeBreakButton = appendedBreakRow.getByRole("button", {
      name: `Удалить перерыв ${insertedBreakNumber}`,
      exact: true,
    });
    await expect(removeBreakButton).toBeVisible();
    await removeBreakButton.focus();
    await page.keyboard.press("Enter");

    await expect(rows).toHaveCount(initialCount + 1);
    await expect(
      page.getByRole("button", { name: /Удалить строку Уровень/ }).last(),
    ).toBeFocused();
  });

  test("открывает мобильное меню вставки и добавляет перерыв клавиатурой", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTournamentStructureEditor(page);

    const rows = page.getByTestId("tournament-structure-row");
    const initialCount = await rows.count();
    const openInsertionMenu = page.getByRole("button", {
      name: "+ Добавить уровень или перерыв перед первым блоком",
      exact: true,
    });

    await expect(openInsertionMenu).toBeVisible();
    await openInsertionMenu.focus();
    await page.keyboard.press("Enter");
    await expect(openInsertionMenu).toHaveAttribute("aria-expanded", "true");

    const addLevelButton = page.getByRole("button", {
      name: "Добавить уровень перед первым блоком",
      exact: true,
    });
    const addBreakButton = page.getByRole("button", {
      name: "Добавить перерыв перед первым блоком",
      exact: true,
    });
    await expect(addLevelButton).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(addBreakButton).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(rows).toHaveCount(initialCount + 1);
    await expect(
      page.getByRole("spinbutton", {
        name: "Длительность, Перерыв 1",
        exact: true,
      }),
    ).toBeFocused();
  });

  test("изменяет числовые поля H.O.R.S.E. кнопками плюс и минус", async ({
    page,
  }) => {
    await page.goto("/horse");
    await page.getByRole("button", { name: "Кеш-игра", exact: true }).click();

    const playersInput = page.getByRole("spinbutton", {
      name: "Игроков за столом",
    });
    await playersInput.fill("5");

    const increasePlayers = page.getByRole("button", {
      name: "Увеличить значение поля Игроков за столом",
    });
    await increasePlayers.focus();
    await page.keyboard.press("Enter");
    await expect(playersInput).toHaveValue("6");

    const decreasePlayers = page.getByRole("button", {
      name: "Уменьшить значение поля Игроков за столом",
    });
    await decreasePlayers.focus();
    await page.keyboard.press("Enter");
    await expect(playersInput).toHaveValue("5");

    await page.getByRole("button", { name: "Турнир", exact: true }).click();
    await page.getByRole("button", { name: "Фиксированный шаг" }).click();
    const stepInput = getHorseNumberInput(page, "Шаг Small Bet");
    const increaseStep = page.getByRole("button", {
      name: "Увеличить значение поля Шаг Small Bet",
    });
    await increaseStep.focus();
    await page.keyboard.press("Enter");
    await expect(stepInput).toHaveValue("6");

    await page.getByRole("button", { name: "Сформировать черновик" }).click();
    const firstLevel = getHorseNumberInput(page, "Small Bet, уровень 1");
    const originalSmallBet = Number(await firstLevel.inputValue());
    const increaseSmallBet = page.getByRole("button", {
      name: "Увеличить значение поля Small Bet, уровень 1",
      exact: true,
    });
    await increaseSmallBet.focus();
    await page.keyboard.press("Enter");
    await expect(firstLevel).toHaveValue(String(originalSmallBet + 1));
  });

  test("открывает настройки клавишей Enter и возвращает фокус на кнопку", async ({
    page,
  }) => {
    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");

    const settingsButton = page.getByRole("button", { name: /Настройки/ });
    await settingsButton.focus();
    await page.keyboard.press("Enter");

    await expect(settingsButton).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("heading", { name: "Настройки турнира" }),
    ).toBeVisible();

    const closeButton = page.getByRole("button", { name: "← К таймеру" });
    await page.keyboard.press("Tab");
    await expect(closeButton).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(settingsButton).toHaveAttribute("aria-pressed", "false");
    await expect(settingsButton).toBeFocused();
  });

  test("открывает пресеты клавишей Space и возвращает фокус на кнопку", async ({
    page,
  }) => {
    await page.goto("/timer");
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");

    const presetsButton = page.getByRole("button", { name: /Пресеты/ });
    await presetsButton.focus();
    await page.keyboard.press("Space");

    await expect(presetsButton).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("heading", { name: "Выбор пресета" }),
    ).toBeVisible();

    const closeButton = page.getByRole("button", { name: "← К таймеру" });
    await closeButton.focus();
    await page.keyboard.press("Enter");

    await expect(presetsButton).toHaveAttribute("aria-pressed", "false");
    await expect(presetsButton).toBeFocused();
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  });

  test("отменяет и подтверждает удаление пользовательского пресета с клавиатуры", async ({
    page,
  }) => {
    const presetName = "E2E: структура для удаления";

    await openTournamentStructureEditor(page);

    const presetNameInput = page.getByLabel(/Сохранить структуру в/);
    await presetNameInput.focus();
    await presetNameInput.pressSequentially(presetName);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText(
      `Структура «${presetName}» сохранена.`,
    );

    await page.goto("/timer");

    const presetsButton = page.getByRole("button", { name: /Пресеты/ });
    await presetsButton.focus();
    await page.keyboard.press("Enter");

    const myStructuresTab = page.getByRole("button", { name: /Мои структуры/ });
    await myStructuresTab.focus();
    await page.keyboard.press("Space");

    const deleteButton = page.getByRole("button", { name: "Удалить" });
    await expect(deleteButton).toBeVisible();
    await deleteButton.focus();
    await page.keyboard.press("Enter");

    const confirmation = page.getByRole("alertdialog", {
      name: `Удалить структуру «${presetName}»?`,
    });
    await expect(confirmation).toBeVisible();

    const cancelButton = confirmation.getByRole("button", {
      name: "Отмена",
    });
    const confirmButton = confirmation.getByRole("button", {
      name: "Удалить",
    });
    await expect(cancelButton).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(confirmation).toHaveCount(0);
    await expect(deleteButton).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(cancelButton).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(confirmButton).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(cancelButton).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(confirmButton).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("button", { name: presetName, exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Пока нет сохранённых структур")).toBeVisible();
    await expect(myStructuresTab).toBeFocused();
  });

  test("создаёт и переименовывает пользовательский пресет с клавиатуры", async ({
    page,
  }) => {
    const originalName = "E2E: клавиатурная структура";
    const renamedName = "E2E: новое клавиатурное имя";

    await openTournamentStructureEditor(page);

    const presetNameInput = page.getByLabel(/Сохранить структуру в/);
    await presetNameInput.focus();
    await presetNameInput.pressSequentially(originalName);
    await page.keyboard.press("Enter");

    await expect(page.getByRole("status")).toContainText(
      "Структура «E2E: клавиатурная структура» сохранена.",
    );

    await page.goto("/timer");

    const presetsButton = page.getByRole("button", { name: /Пресеты/ });
    await presetsButton.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /Мои структуры/ }).focus();
    await page.keyboard.press("Space");

    const renameButton = page.getByRole("button", { name: "Переименовать" });
    await expect(renameButton).toBeVisible();
    await renameButton.focus();
    await page.keyboard.press("Enter");

    const renameInput = page.getByRole("textbox", {
      name: "Название структуры «E2E: клавиатурная структура»",
    });
    await expect(renameInput).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(renameInput).toHaveCount(0);
    await expect(renameButton).toBeFocused();

    await page.keyboard.press("Enter");
    const reopenedRenameInput = page.getByRole("textbox", {
      name: "Название структуры «E2E: клавиатурная структура»",
    });
    await expect(reopenedRenameInput).toBeFocused();
    await reopenedRenameInput.press("ControlOrMeta+A");
    await reopenedRenameInput.pressSequentially(renamedName);
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("heading", { name: renamedName, exact: true }),
    ).toBeVisible();
    const renamedButton = page.getByRole("button", { name: "Переименовать" });
    await expect(renamedButton).toBeFocused();
  });
});
