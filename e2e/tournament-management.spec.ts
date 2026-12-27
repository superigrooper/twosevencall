import { expect, type Locator, type Page, test } from "@playwright/test";

async function getThemeTokenColor(page: Page, tokenName: string) {
  return page.evaluate((token) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, tokenName);
}

async function expectTextTokenColor(
  page: Page,
  locator: Locator,
  tokenName: string,
) {
  await expect(locator).toHaveCSS(
    "color",
    await getThemeTokenColor(page, tokenName),
  );
}

async function createTournament(
  page: Page,
  addonLevel?: number,
  rebuyLevel?: number,
  lateRegistrationThroughLevel?: number,
  additionalPlayers = 0,
  renameFirstParticipant?: string,
  renameTournamentName?: string,
) {
  await page.goto("/tournaments/new");

  const addPlayer = page.getByRole("button", { name: /Добавить игрока/ });
  await page.getByLabel("Имя нового игрока").fill("Анна");
  await addPlayer.click();
  await page.getByLabel("Имя нового игрока").fill("Борис");
  await addPlayer.click();
  for (let index = 0; index < additionalPlayers; index += 1) {
    await page.getByLabel("Имя нового игрока").fill(`Игрок ${index + 3}`);
    await addPlayer.click();
  }

  if (renameFirstParticipant) {
    const firstParticipantInput = page.getByLabel("Имя игрока 1");
    await firstParticipantInput.fill(renameFirstParticipant);
    await firstParticipantInput.blur();
  }
  if (renameTournamentName) {
    const tournamentNameInput = page.getByLabel("Название турнира");
    await tournamentNameInput.fill(renameTournamentName);
    await tournamentNameInput.blur();
  }
  await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
  await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();

  if (rebuyLevel !== undefined) {
    await page.getByRole("checkbox", { name: "Разрешить ребаи" }).check();
    await page
      .getByLabel("Ребаи доступны до уровня")
      .selectOption(String(rebuyLevel));
  }

  if (addonLevel !== undefined) {
    await page.getByRole("checkbox", { name: "Разрешить аддон" }).check();
    await page
      .getByLabel("Аддон в перерыве после уровня")
      .selectOption(String(addonLevel));
  }

  if (lateRegistrationThroughLevel !== undefined) {
    await page
      .getByRole("checkbox", { name: "Разрешить позднюю регистрацию" })
      .check();
    await page
      .getByLabel("Регистрация открыта до уровня")
      .selectOption(String(lateRegistrationThroughLevel));
  }

  await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
  await page.getByRole("button", { name: /Далее: Проверка/ }).click();

  if (addonLevel !== undefined) {
    await expect(
      page.getByText(`В перерыве после ${addonLevel}`, { exact: false }),
    ).toBeVisible();
  }

  await page.getByRole("button", { name: "Начать турнир" }).click();
  await expect(page.getByTestId("timer-card")).toBeVisible();
  await expect(page.getByTestId("timer-clock")).toHaveText(/^\d{2}:\d{2}$/);
}

async function confirmParticipantAction(page: Page, confirmLabel: string) {
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: confirmLabel }).click();
  await expect(dialog).toHaveCount(0);
}

async function expectNoHorizontalOverflow(page: Page, routeName: string) {
  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: Math.max(
      document.documentElement.scrollWidth,
      document.body.scrollWidth,
    ),
  }));

  expect(
    dimensions.documentWidth,
    `Горизонтальное переполнение на странице ${routeName}: документ ${dimensions.documentWidth}px, окно ${dimensions.viewportWidth}px`,
  ).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
}

async function expectInsideViewport(locator: Locator, viewportWidth: number) {
  const bounds = await locator.boundingBox();

  if (!bounds) {
    throw new Error("Элемент должен иметь видимую область");
  }

  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewportWidth + 1);
}

test.describe("Восстановление участника в черновике", () => {
  test("восстанавливает последнего удалённого игрока с исходным бай-ином после перезагрузки", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/tournaments/new");

    const addPlayer = page.getByRole("button", { name: /Добавить игрока/ });
    await page.getByLabel("Имя нового игрока").fill("Анна");
    await addPlayer.click();
    await page.getByLabel("Имя нового игрока").fill("Борис");
    await addPlayer.click();
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");

    const originalBoris = await page.evaluate(() => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) throw new Error("Хранилище турниров не найдено.");
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            status: string;
            participants: Array<{
              id: string;
              name: string;
              entries: Array<{
                id: string;
                kind: string;
                amount: number;
                chips: number;
                createdAt: number;
                levelNumber: number | null;
              }>;
            }>;
          }>;
        };
      };
      const session = persisted.state?.sessions?.find(
        (item) =>
          item.status === "draft" &&
          item.participants.some((participant) => participant.name === "Борис"),
      );
      const participant = session?.participants.find(
        (item) => item.name === "Борис",
      );
      return participant
        ? {
            id: participant.id,
            entries: participant.entries.map(
              ({ id, kind, amount, chips, createdAt, levelNumber }) => ({
                id,
                kind,
                amount,
                chips,
                createdAt,
                levelNumber,
              }),
            ),
          }
        : null;
    });
    expect(originalBoris).not.toBeNull();
    expect(originalBoris?.entries).toHaveLength(1);
    expect(originalBoris?.entries[0]?.kind).toBe("buy-in");

    await page.getByRole("button", { name: "Удалить игрока Борис" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("стартовый бай-ин");
    await dialog.getByRole("button", { name: "Удалить игрока" }).click();

    const restorePanel = page.getByTestId("draft-removed-participant");
    await expect(restorePanel).toContainText(
      "Последний удалённый игрок: Борис",
    );

    // Resume the draft through the same list action used by tournament managers.
    await page.goto("/tournaments");
    const draftCard = page
      .getByTestId("tournament-session-list")
      .getByRole("article")
      .filter({ hasText: "Новый турнир" });
    await expect(draftCard).toHaveCount(1);
    await draftCard.getByRole("link", { name: "Продолжить" }).click();
    await expect(page).toHaveURL(/\/tournaments\/new\?draft=/);

    // The removed-player snapshot must remain available after reopening the draft.
    await page.reload();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveCount(0);
    await expect(restorePanel).toContainText(
      "Последний удалённый игрок: Борис",
    );

    await restorePanel
      .getByRole("button", { name: "Восстановить игрока Борис" })
      .click();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");
    await expect(restorePanel).toHaveCount(0);

    const restoredDraft = await page.evaluate(() => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) throw new Error("Хранилище турниров не найдено.");
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            status: string;
            participants: Array<{
              id: string;
              name: string;
              entries: Array<{
                id: string;
                kind: string;
                amount: number;
                chips: number;
                createdAt: number;
                levelNumber: number | null;
              }>;
            }>;
            events: Array<{
              id: string;
              type: string;
              participantId?: string;
              participantSnapshot?: {
                id: string;
                entries: Array<{
                  id: string;
                  kind: string;
                  amount: number;
                  chips: number;
                  createdAt: number;
                  levelNumber: number | null;
                }>;
              };
              undoesEventId?: string;
            }>;
          }>;
        };
      };
      const session = persisted.state?.sessions?.find(
        (item) =>
          item.status === "draft" &&
          item.participants.some((participant) => participant.name === "Борис"),
      );
      const participant = session?.participants.find(
        (item) => item.name === "Борис",
      );
      if (!session || !participant) return null;
      const removalEvent = session.events.find(
        (event) =>
          event.type === "participant-removed" &&
          event.participantId === participant.id,
      );
      const restorationEvent = session.events.find(
        (event) =>
          event.type === "participant-removal-undone" &&
          event.undoesEventId === removalEvent?.id,
      );
      return {
        participantNames: session.participants.map((item) => item.name),
        participant: {
          id: participant.id,
          entries: participant.entries.map(
            ({ id, kind, amount, chips, createdAt, levelNumber }) => ({
              id,
              kind,
              amount,
              chips,
              createdAt,
              levelNumber,
            }),
          ),
        },
        removedSnapshot: removalEvent?.participantSnapshot
          ? {
              id: removalEvent.participantSnapshot.id,
              entries: removalEvent.participantSnapshot.entries,
            }
          : null,
        removalEventId: removalEvent?.id,
        restorationEventType: restorationEvent?.type,
        restorationUndoesEventId: restorationEvent?.undoesEventId,
      };
    });
    expect(restoredDraft?.participantNames).toEqual(["Анна", "Борис"]);
    expect(restoredDraft?.participant).toEqual(originalBoris);
    expect(restoredDraft?.removedSnapshot).toEqual(originalBoris);
    expect(restoredDraft?.restorationEventType).toBe(
      "participant-removal-undone",
    );
    expect(restoredDraft?.restorationUndoesEventId).toBe(
      restoredDraft?.removalEventId,
    );

    await page.reload();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");
    await expect(restorePanel).toHaveCount(0);

    await page.getByRole("button", { name: "Светло: светлая тема" }).click();
    await expect(page.locator("html")).toHaveClass(/light/);
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoHorizontalOverflow(
        page,
        `восстановление участника / светлая тема / ${width}px`,
      );
    }

    await page.getByRole("button", { name: "Темно: темная тема" }).click();
    await expect(page.locator("html")).toHaveClass(/navy/);
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoHorizontalOverflow(
        page,
        `восстановление участника / тёмная тема / ${width}px`,
      );
    }
  });
});

test.describe("Редактирование названия турнира", () => {
  test("позволяет менять первую букву слова и полностью очищать название", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");

    const nameInput = page.getByLabel("Название турнира");
    await expect(nameInput).toHaveValue("Новый турнир");
    await nameInput.fill("Домашний турнир на вылет");

    await nameInput.evaluate((element) => {
      const input = element as HTMLInputElement;
      const wordStart = input.value.indexOf("турнир");
      input.setSelectionRange(wordStart, wordStart + 1);
    });
    await nameInput.press("Backspace");
    await expect(nameInput).toHaveValue("Домашний урнир на вылет");
    await expect
      .poll(() =>
        nameInput.evaluate(
          (element) => (element as HTMLInputElement).selectionStart,
        ),
      )
      .toBe("Домашний ".length);

    await nameInput.pressSequentially("т");
    await expect(nameInput).toHaveValue("Домашний турнир на вылет");

    await nameInput.press("ControlOrMeta+A");
    await nameInput.press("Backspace");
    await expect(nameInput).toHaveValue("");

    await nameInput.fill("Пятничный турнир");
    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    await expect(page.getByRole("heading", { name: "Блайнды" })).toBeVisible();

    const savedName = await page.evaluate(() => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) return null;
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{ status: string; name: string }>;
        };
      };
      return (
        persisted.state?.sessions?.find((session) => session.status === "draft")
          ?.name ?? null
      );
    });
    expect(savedName).toBe("Пятничный турнир");
  });
});

test.describe("Страница «Мои турниры»", () => {
  for (const width of [320, 375, 768, 1280]) {
    test(`список турниров адаптируется к экрану ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/tournaments");

      await expect(page.getByTestId("my-tournaments-header")).toContainText(
        "Мои турниры",
      );
      await expect(page.getByTestId("tournament-list-section")).toBeVisible();
      await expect(page.getByTestId("tournament-list-empty")).toBeVisible();
      await expect(
        page.getByTestId("tournament-template-section"),
      ).toBeVisible();
      await expect(
        page.getByTestId("tournament-templates-empty"),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Создать турнир" }),
      ).toHaveAttribute("href", "/tournaments/new");
      await expectNoHorizontalOverflow(page, "список турниров");
    });
  }
});

test.describe("Адаптивность турнирного менеджера", () => {
  for (const width of [320, 375, 768]) {
    test(`мастер создания турнира удобен на экране ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/tournaments/new");

      const stepNavigation = page.getByRole("navigation", {
        name: "Этапы создания турнира",
      });
      const stepButtons = stepNavigation.getByRole("button");
      await expect(page.getByTestId("tournament-setup-header")).toContainText(
        "Создание турнира",
      );
      await expect(page.getByTestId("tournament-setup-progress")).toBeVisible();
      await expect(page.getByText("Этап 1 из 5")).toBeVisible();
      await expect(stepButtons).toHaveCount(5);
      await expect(stepButtons.nth(0)).toHaveAttribute("aria-current", "step");
      for (let index = 0; index < 5; index += 1) {
        const button = stepButtons.nth(index);
        await expect(button).toBeVisible();
        const bounds = await button.boundingBox();
        if (!bounds) throw new Error("Кнопка этапа должна иметь размеры");
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        await expectInsideViewport(button, width);
      }
      await expectNoHorizontalOverflow(page, "создание турнира · игроки");

      const addPlayer = page.getByRole("button", {
        name: /Добавить игрока/,
      });
      await page.getByLabel("Имя нового игрока").fill("Анна");
      await addPlayer.click();
      await page.getByLabel("Имя нового игрока").fill("Борис");
      await addPlayer.click();

      await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
      await expect(
        page.getByRole("heading", { name: "Блайнды" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Настроить сетку вручную" }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page, "создание турнира · блайнды");

      await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();
      await expect(page.getByLabel("Ребаи доступны до уровня")).toBeVisible();
      await expect(
        page.getByLabel("Аддон в перерыве после уровня"),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page, "создание турнира · ребаи");

      await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
      const payoutInput = page.getByRole("spinbutton", {
        name: "Процент 1 места",
      });
      await expect(payoutInput).toBeVisible();
      await expectInsideViewport(payoutInput, width);
      const payoutControlBounds = await payoutInput
        .locator("xpath=..")
        .boundingBox();
      if (!payoutControlBounds) {
        throw new Error("Поле процента выплаты должно иметь видимую область");
      }
      expect(payoutControlBounds.width).toBeGreaterThanOrEqual(160);
      const payoutRow = payoutInput.locator(
        "xpath=ancestor::div[contains(@class,'rounded-xl')][1]",
      );
      const payoutRowDimensions = await payoutRow.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(payoutRowDimensions.scrollWidth).toBeLessThanOrEqual(
        payoutRowDimensions.clientWidth + 1,
      );
      await expectNoHorizontalOverflow(page, "создание турнира · выплаты");

      await page.getByRole("button", { name: /Далее: Проверка/ }).click();
      await expect(
        page.getByRole("button", { name: "Начать турнир" }),
      ).toBeEnabled();
      await expectNoHorizontalOverflow(page, "создание турнира · проверка");
    });

    test(`экран запущенного турнира показывает управление на ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await createTournament(page, 3, 3, 1);

      await expect(page.getByTestId("tournament-session-status")).toContainText(
        "Турнир идёт",
      );
      await expect(page.getByTestId("back-to-list-link")).toBeVisible();

      const timer = page.getByTestId("timer-card");
      const sidebar = page.getByTestId("tournament-management-sidebar");
      await expect(sidebar).toBeVisible();
      await expect(page.getByTestId("tournament-summary-stats")).toBeVisible();
      await expect(page.getByTestId("tournament-payouts-panel")).toBeVisible();
      await expect(
        page.getByTestId("tournament-participants-panel"),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page, "управление турниром");

      const [timerBox, sidebarBox] = await Promise.all([
        timer.boundingBox(),
        sidebar.boundingBox(),
      ]);
      if (!timerBox || !sidebarBox) {
        throw new Error("Таймер и панель управления должны иметь размеры");
      }
      expect(sidebarBox.y).toBeGreaterThan(timerBox.y + timerBox.height - 1);

      const timerControls = page.getByTestId("timer-control-buttons");
      const timerControlButtons = timerControls.getByRole("button");
      for (const button of await timerControlButtons.all()) {
        const bounds = await button.boundingBox();
        if (!bounds) throw new Error("Кнопка таймера должна иметь размеры");
        expect(bounds.width).toBeLessThanOrEqual(width < 640 ? 120 : 160);
      }
      const backLink = page.getByTestId("back-to-list-link");
      const initialBorderColor = await backLink.evaluate(
        (element) => getComputedStyle(element).borderTopColor,
      );
      await backLink.hover();
      await expect
        .poll(() =>
          backLink.evaluate(
            (element) => getComputedStyle(element).borderTopColor,
          ),
        )
        .not.toBe(initialBorderColor);

      const pauseButton = timerControls.getByRole("button", {
        name: "Пауза",
        exact: true,
      });
      await expectInsideViewport(pauseButton, width);

      const lateRegistrationInput = page.getByLabel("Имя нового игрока");
      await expect(lateRegistrationInput).toBeVisible();
      await expectInsideViewport(lateRegistrationInput, width);
      await lateRegistrationInput.fill("Вера");
      await lateRegistrationInput.press("Enter");
      const participants = page.getByTestId("tournament-participants-panel");
      await expect(participants).toContainText("3 зарегистрировано");

      const annaRow = participants.locator("div.divide-y > div").filter({
        hasText: "Анна",
      });
      const rebuyButton = annaRow.getByRole("button", { name: "+ Ребай" });
      await expect(rebuyButton).toBeVisible();
      const rebuyBounds = await rebuyButton.boundingBox();
      if (!rebuyBounds) throw new Error("Кнопка ребая должна иметь размеры");
      expect(rebuyBounds.height).toBeGreaterThanOrEqual(40);
      await expectInsideViewport(rebuyButton, width);
      await rebuyButton.click();
      await confirmParticipantAction(page, "Записать ребай");
      await expect(annaRow).toContainText("Ребаи: 1 · Аддон: нет");
    });
  }
});

test.describe("Статистика турнира и учёт стеков", () => {
  test("показывает базовые показатели и позволяет обновить стек игрока", async ({
    page,
  }) => {
    await createTournament(page);

    const stats = page.getByTestId("tournament-summary-stats");
    await expect(stats).toContainText("Осталось игроков");
    await expect(stats).toContainText("Средний стек");
    const averageStackCard = page.getByTestId("tournament-average-stack");
    await expect(averageStackCard).toContainText("фишек");
    await expect(averageStackCard).toContainText("BB");
    const averageM = page.getByTestId("tournament-average-m-ratio");
    await expect(averageM).not.toHaveText("—");
    await expect(averageM).not.toContainText(",");
    const averageMColor = await averageM.evaluate(
      (element) => getComputedStyle(element).color,
    );
    const mZoneColors = await Promise.all(
      ["--ru-color-success", "--ru-color-warning", "--ru-color-danger"].map(
        (token) => getThemeTokenColor(page, token),
      ),
    );
    expect(mZoneColors).toContain(averageMColor);
    await expect(page.getByTestId("tournament-m-guidance")).toHaveCount(0);
    await expect(
      page.getByTestId("tournament-average-effective-m"),
    ).toHaveCount(0);
    await expect(stats).not.toContainText("Оплачивается мест");
    await expect(
      page.getByTestId("tournament-final-table-indicator"),
    ).toBeVisible();

    const participants = page.getByTestId("tournament-participants-panel");
    const annaRow = participants
      .locator("div.divide-y > div")
      .filter({ hasText: "Анна" });
    await expect(annaRow).toContainText("Стек: 10 000");
    await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
    const stackInput = page.getByRole("spinbutton", {
      name: "Стек игрока Анна",
      exact: true,
    });
    const stackControlBounds = await stackInput
      .locator("xpath=..")
      .boundingBox();
    if (!stackControlBounds) {
      throw new Error("Поле стека игрока должно иметь видимую область");
    }
    expect(stackControlBounds.width).toBeGreaterThanOrEqual(207);
    await stackInput.fill("");
    await expect(stackInput).toHaveValue("");
    await stackInput.pressSequentially("12500");
    await annaRow.getByRole("button", { name: "Сохранить стек" }).click();
    await expect(annaRow).toContainText("Стек: 12 500");
    await expect(stats).toContainText("10 000");
    const annaM = annaRow.locator('[data-testid^="participant-m-stats-"]');
    await expect(annaM).toContainText(/^M\s*\d/);
    await expect(annaM).not.toContainText(",");
    await expect(annaM).not.toContainText("Mэфф.");
  });
});

test.describe("История операций", () => {
  test("предлагает отмену последнего ребая и поздней регистрации", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, 2, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const participantRows = participants.getByTestId(
      "tournament-participant-row",
    );
    const annaRow = participantRows.filter({ hasText: "Анна" });
    await annaRow.getByRole("button", { name: "+ Ребай" }).click();
    await confirmParticipantAction(page, "Записать ребай");

    const lateRegistrationInput = page.getByLabel("Имя нового игрока");
    await lateRegistrationInput.fill("Вера");
    await lateRegistrationInput.press("Enter");
    await expect(participants).toContainText("Вера");

    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const rebuyEvent = history.locator('[data-event-type="rebuy-purchased"]');
    const registrationEvent = history.locator(
      '[data-event-type="participant-registered"][data-event-target-name="Вера"]',
    );
    await expect(rebuyEvent).toHaveCount(1);
    await expect(registrationEvent).toHaveCount(1);
    await expect(
      rebuyEvent.getByRole("button", { name: /Отменить покупку ребая/ }),
    ).toBeVisible();
    await expect(
      registrationEvent.getByRole("button", {
        name: /Отменить позднюю регистрацию/,
      }),
    ).toBeVisible();

    await registrationEvent
      .getByRole("button", { name: /Отменить позднюю регистрацию/ })
      .click();
    const registrationUndoDialog = page.getByRole("alertdialog");
    await expect(registrationUndoDialog).toBeVisible();
    await registrationUndoDialog
      .getByRole("button", { name: "Отменить регистрацию" })
      .click();
    await expect(registrationEvent).toHaveAttribute("data-undone", "true");
    await expect(participantRows.filter({ hasText: "Вера" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(participants).not.toContainText("Вера");
    await page.getByTestId("tournament-history-toggle").click();

    const restoredRegistrationEvent = page
      .getByTestId("tournament-event-history")
      .locator(
        '[data-event-type="participant-registered"][data-event-target-name="Вера"]',
      );
    await expect(restoredRegistrationEvent).toHaveAttribute(
      "data-undone",
      "true",
    );
    await expect(
      page
        .getByTestId("tournament-event-history")
        .locator('[data-event-type="participant-registration-undone"]'),
    ).toBeVisible();

    await rebuyEvent
      .getByRole("button", { name: /Отменить покупку ребая/ })
      .click();
    const rebuyUndoDialog = page.getByRole("alertdialog");
    await expect(rebuyUndoDialog).toBeVisible();
    await rebuyUndoDialog
      .getByRole("button", { name: "Отменить ребай" })
      .click();
    await expect(rebuyEvent).toHaveAttribute("data-undone", "true");
    await expect(annaRow).toContainText("Стек: 10 000");
    await expectNoHorizontalOverflow(
      page,
      "компенсация финансовых операций / 320px",
    );
  });

  test("сохраняет отмену покупки ребая после перезагрузки", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const annaRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });

    await annaRow.getByRole("button", { name: "+ Ребай" }).click();
    await confirmParticipantAction(page, "Записать ребай");
    await expect(annaRow).toContainText("Стек: 20 000");
    await expect(annaRow).toContainText("Ребаи: 1 · Аддон: нет");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const rebuyEvent = history.locator('[data-event-type="rebuy-purchased"]');
    await expect(rebuyEvent).toHaveCount(1);
    await rebuyEvent
      .getByRole("button", { name: /Отменить покупку ребая/ })
      .click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Отменить покупку ребая?");
    await dialog.getByRole("button", { name: "Отменить ребай" }).click();

    await expect(rebuyEvent).toHaveAttribute("data-undone", "true");
    await expect(rebuyEvent.getByRole("button")).toHaveCount(0);
    await expect(annaRow).toContainText("Стек: 10 000");
    await expect(annaRow).toContainText("Ребаи: 0 · Аддон: нет");

    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();

    const restoredParticipants = page.getByTestId(
      "tournament-participants-panel",
    );
    const restoredAnnaRow = restoredParticipants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });
    await expect(restoredAnnaRow).toContainText("Стек: 10 000");
    await expect(restoredAnnaRow).toContainText("Ребаи: 0 · Аддон: нет");

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    const restoredRebuyEvent = restoredHistory.locator(
      '[data-event-type="rebuy-purchased"]',
    );
    await expect(restoredRebuyEvent).toHaveAttribute("data-undone", "true");
    await expect(restoredRebuyEvent.getByRole("button")).toHaveCount(0);
    await expect(
      restoredHistory.locator('[data-event-type="entry-purchase-undone"]'),
    ).toHaveCount(1);
    await expect(restoredHistory).toContainText("Отмена покупки ребая");
    await expectNoHorizontalOverflow(
      page,
      "отмена покупки ребая после reload / 320px",
    );
  });

  test("отменяет последнюю покупку аддона и восстанавливает стек после перезагрузки", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, 1);

    const annaRow = page
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });

    await page.getByRole("button", { name: "Следующий уровень" }).click();
    await expect(page.getByTestId("timer-level")).toContainText(
      "СЕЙЧАС ПЕРЕРЫВ",
    );
    await annaRow.getByRole("button", { name: "+ Аддон" }).click();
    await confirmParticipantAction(page, "Записать аддон");
    await expect(annaRow).toContainText("Стек: 25 000");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const addonEvent = history.locator('[data-event-type="addon-purchased"]');
    const undoButton = addonEvent.getByRole("button", {
      name: /Отменить покупку аддона/,
    });
    await expect(undoButton).toBeVisible();
    await undoButton.click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Отменить покупку аддона?");
    await expect(dialog).toContainText("Взнос будет вычтен из призового фонда");
    await dialog.getByRole("button", { name: "Отменить аддон" }).click();

    await expect(addonEvent).toHaveAttribute("data-undone", "true");
    await expect(addonEvent.getByRole("button")).toHaveCount(0);
    await expect(annaRow).toContainText("Стек: 10 000");
    await expect(
      page.getByText("Покупка аддона отменена.", { exact: false }),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(annaRow).toContainText("Стек: 10 000");
    await page.getByTestId("tournament-history-toggle").click();

    const restoredAddonEvent = page
      .getByTestId("tournament-event-history")
      .locator('[data-event-type="addon-purchased"]');
    await expect(restoredAddonEvent).toHaveAttribute("data-undone", "true");
    await expect(restoredAddonEvent.getByRole("button")).toHaveCount(0);
    await expect(page.getByTestId("tournament-event-history")).toContainText(
      "Отмена покупки аддона",
    );
    await expectNoHorizontalOverflow(page, "отмена покупки аддона / 320px");
  });

  test("сохраняет отмену после перезагрузки и остаётся адаптивной в обеих темах", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    const participants = page.getByTestId("tournament-participants-panel");
    const annaRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });
    await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
    await page
      .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
      .fill("12500");
    await annaRow.getByRole("button", { name: "Сохранить стек" }).click();
    await expect(annaRow).toContainText("Стек: 12 500");

    const historyToggle = page.getByTestId("tournament-history-toggle");
    await expect(historyToggle).toContainText("История операций");
    await historyToggle.click();

    const history = page.getByTestId("tournament-event-history");
    await expect(history).toContainText("Изменён стек игрока");
    await expect(history).toContainText("10 000 → 12 500");

    await history
      .getByRole("button", { name: "Отменить изменение стека Анна" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("исходная останется без изменений");
    await dialog.getByRole("button", { name: "Отменить изменение" }).click();

    await expect(annaRow).toContainText("Стек: 10 000");
    await expect(history).toContainText("Отмена изменения стека");
    await expect(history.locator('[data-undone="true"]')).toHaveCount(1);
    await expect(
      history.getByRole("button", {
        name: "Отменить изменение стека Анна",
      }),
    ).toHaveCount(0);

    const historyPanel = page.getByTestId("tournament-history-panel");
    await page.getByRole("button", { name: "Светло: светлая тема" }).click();
    await expect(page.locator("html")).toHaveClass(/light/);
    await expect(historyPanel).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );

    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoHorizontalOverflow(
        page,
        `история операций / светлая тема / ${width}px`,
      );
    }

    await page.getByRole("button", { name: "Темно: темная тема" }).click();
    await expect(page.locator("html")).toHaveClass(/navy/);
    await expect(historyPanel).toHaveCSS("background-color", "rgb(31, 41, 55)");

    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoHorizontalOverflow(
        page,
        `история операций / тёмная тема / ${width}px`,
      );
    }

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/navy/);

    const restoredParticipants = page.getByTestId(
      "tournament-participants-panel",
    );
    const restoredAnnaRow = restoredParticipants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });
    await expect(restoredAnnaRow).toContainText("Стек: 10 000");

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(restoredHistory).toContainText("Отмена изменения стека");
    await expect(restoredHistory.locator('[data-undone="true"]')).toHaveCount(
      1,
    );
    await expect(
      restoredHistory.getByRole("button", {
        name: "Отменить изменение стека Анна",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(page, "история операций после reload");
  });

  test("скрывает отмену изменения стека после операции с тем же игроком", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const annaRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });
    await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
    await page
      .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
      .fill("12500");
    await annaRow.getByRole("button", { name: "Сохранить стек" }).click();
    await expect(annaRow).toContainText("Стек: 12 500");

    const historyToggle = page.getByTestId("tournament-history-toggle");
    await historyToggle.click();
    const history = page.getByTestId("tournament-event-history");
    const stackEvent = history.locator(
      '[data-event-type="participant-stack-updated"]',
    );
    const undoButton = { name: "Отменить изменение стека Анна" };
    await expect(stackEvent).toHaveCount(1);
    await expect(stackEvent.getByRole("button", undoButton)).toBeVisible();

    await historyToggle.click();
    await annaRow.getByRole("button", { name: "+ Ребай" }).click();
    await confirmParticipantAction(page, "Записать ребай");
    await expect(annaRow).toContainText("Ребаи: 1 · Аддон: нет");

    await historyToggle.click();
    await expect(stackEvent).toHaveCount(1);
    await expect(stackEvent.getByRole("button", undoButton)).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после ребая того же игрока / 320px",
    );
  });

  test("скрывает отмену возобновления после повторной паузы таймера", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-12-15T10:00:00.000Z") });
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    const pauseButton = page.getByRole("button", {
      name: "Пауза",
      exact: true,
    });
    const resumeButton = page.getByRole("button", {
      name: "Старт",
      exact: true,
    });

    await pauseButton.click();
    await expect(resumeButton).toBeVisible();
    await resumeButton.click();
    await expect(pauseButton).toBeVisible();
    await pauseButton.click();
    await expect(resumeButton).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const pauseEvents = history.locator('[data-event-type="timer-paused"]');
    const resumeEvent = history.locator('[data-event-type="timer-resumed"]');
    await expect(pauseEvents).toHaveCount(2);
    await expect(resumeEvent).toHaveCount(1);
    await expect(
      pauseEvents.last().getByRole("button", {
        name: "Отменить паузу таймера",
      }),
    ).toHaveCount(0);
    await expect(
      resumeEvent.getByRole("button", {
        name: "Отменить возобновление таймера",
      }),
    ).toHaveCount(0);
    await expect(
      pauseEvents.first().getByRole("button", {
        name: "Отменить паузу таймера",
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(
      page,
      "история после повторной паузы таймера / 320px",
    );
  });

  test("оставляет отмену только у последнего события нескольких циклов таймера", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-12-15T10:00:00.000Z") });
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    const pauseButton = page.getByRole("button", {
      name: "Пауза",
      exact: true,
    });
    const resumeButton = page.getByRole("button", {
      name: "Старт",
      exact: true,
    });

    await pauseButton.click();
    await resumeButton.click();
    await pauseButton.click();
    await resumeButton.click();
    await expect(pauseButton).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const pauseEvents = history.locator('[data-event-type="timer-paused"]');
    const resumeEvents = history.locator('[data-event-type="timer-resumed"]');
    await expect(pauseEvents).toHaveCount(2);
    await expect(resumeEvents).toHaveCount(2);

    const pauseUndoName = { name: "Отменить паузу таймера" };
    const resumeUndoName = { name: "Отменить возобновление таймера" };
    await expect(
      pauseEvents.first().getByRole("button", pauseUndoName),
    ).toHaveCount(0);
    await expect(
      pauseEvents.last().getByRole("button", pauseUndoName),
    ).toHaveCount(0);
    await expect(
      resumeEvents.last().getByRole("button", resumeUndoName),
    ).toHaveCount(0);
    await expect(
      resumeEvents.first().getByRole("button", resumeUndoName),
    ).toBeVisible();
    await expectNoHorizontalOverflow(
      page,
      "история после нескольких циклов таймера / 320px",
    );
  });

  test("скрывает отмену паузы после последующего возобновления таймера", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Старт", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const pauseEvent = history.locator('[data-event-type="timer-paused"]');
    const resumeEvent = history.locator('[data-event-type="timer-resumed"]');
    await expect(pauseEvent).toHaveCount(1);
    await expect(resumeEvent).toHaveCount(1);
    await expect(
      pauseEvent.getByRole("button", { name: "Отменить паузу таймера" }),
    ).toHaveCount(0);
    await expect(
      resumeEvent.getByRole("button", {
        name: "Отменить возобновление таймера",
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(
      page,
      "история после возобновления таймера / 320px",
    );
  });

  test("сохраняет отмену паузы таймера после перезагрузки", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-12-15T10:00:00.000Z") });
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Старт", exact: true }),
    ).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const pauseEvent = history.locator('[data-event-type="timer-paused"]');
    await expect(pauseEvent).toHaveCount(1);
    await pauseEvent
      .getByRole("button", { name: "Отменить паузу таймера" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Возобновить таймер");
    await dialog.getByRole("button", { name: "Отменить паузу" }).click();
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    const restoredPauseEvent = restoredHistory.locator(
      '[data-event-type="timer-paused"]',
    );
    await expect(restoredPauseEvent).toHaveCount(1);
    await expect(restoredPauseEvent).toHaveAttribute("data-undone", "true");
    await expect(restoredHistory).toContainText("Отмена паузы таймера");
    await expect(
      restoredPauseEvent.getByRole("button", {
        name: "Отменить паузу таймера",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после перезагрузки и отмены паузы / 320px",
    );
  });

  test("сохраняет отмену паузы и возобновления таймера после перезагрузки", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const pauseEvent = history
      .locator('[data-event-type="timer-paused"]')
      .last();
    await expect(pauseEvent).toContainText("Таймер приостановлен");
    await pauseEvent
      .getByRole("button", { name: "Отменить паузу таймера" })
      .click();
    const pauseDialog = page.getByRole("alertdialog");
    await expect(pauseDialog).toContainText("Возобновить таймер");
    await pauseDialog.getByRole("button", { name: "Отменить паузу" }).click();
    await expect(
      page.getByRole("button", { name: "Пауза", exact: true }),
    ).toBeVisible();
    await expect(history).toContainText("Отмена паузы таймера");

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Старт", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Старт", exact: true }).click();
    const resumeEvent = history
      .locator('[data-event-type="timer-resumed"]')
      .first();
    await expect(resumeEvent).toHaveAttribute("data-undone", "false");
    await expect(resumeEvent).toContainText("Таймер возобновлён");
    await resumeEvent
      .getByRole("button", { name: "Отменить возобновление таймера" })
      .click();
    const resumeDialog = page.getByRole("alertdialog");
    await expect(resumeDialog).toContainText("не будет возвращено");
    await resumeDialog
      .getByRole("button", { name: "Отменить возобновление" })
      .click();
    await expect(
      page.getByRole("button", { name: "Старт", exact: true }),
    ).toBeVisible();
    await expect(history).toContainText("Отмена возобновления таймера");
    const pausedTime = await page.getByTestId("timer-clock").innerText();

    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(page.getByTestId("tournament-session-status")).toContainText(
      "На паузе",
    );
    await expect(
      page.getByRole("button", { name: "Старт", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("timer-clock")).toHaveText(pausedTime);

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    const restoredResumeEvent = restoredHistory
      .locator('[data-event-type="timer-resumed"]')
      .first();
    await expect(restoredResumeEvent).toHaveAttribute("data-undone", "true");
    await expect(restoredResumeEvent).toContainText("Таймер возобновлён");
    await expect(restoredHistory).toContainText("Отмена паузы таймера");
    await expect(restoredHistory).toContainText("Отмена возобновления таймера");
    await expect(
      restoredHistory
        .locator('[data-event-type="timer-paused"][data-undone="false"]')
        .filter({ hasText: "Отмена возобновления таймера" }),
    ).toHaveCount(1);
    await expect(
      restoredResumeEvent.getByRole("button", {
        name: "Отменить возобновление таймера",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "отмена возобновления таймера после reload / 320px",
    );
  });
  test("возвращает случайно запущенный турнир в сохранённый черновик", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    const sessionId = new URL(page.url()).searchParams.get("id");
    if (!sessionId) {
      throw new Error("ID запущенного турнира не найден в адресе страницы.");
    }

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const startEvent = history.locator(
      '[data-event-type="tournament-started"]',
    );
    await expect(startEvent).toHaveCount(1);
    await expect(startEvent.first()).toContainText("Турнир запущен");
    await startEvent
      .getByRole("button", { name: "Отменить запуск турнира" })
      .click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Вернуть турнир");
    await dialog.getByRole("button", { name: "Вернуть в черновик" }).click();

    const expectDraftRoute = async () => {
      await expect
        .poll(() => new URL(page.url()).searchParams.get("draft"))
        .toBe(sessionId);
    };
    await expectDraftRoute();
    const tournamentName = page.getByLabel("Название турнира");
    await expect(tournamentName).toHaveValue("Новый турнир");
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");

    await page.reload();
    await expectDraftRoute();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");
    await expectNoHorizontalOverflow(page, "возврат к черновику / 320px");

    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();
    await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
    await page.getByRole("button", { name: /Далее: Проверка/ }).click();
    await page.getByRole("button", { name: "Начать турнир" }).click();
    await expect(page.getByTestId("timer-card")).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(restoredHistory).toContainText("Отмена запуска турнира");
    const startEvents = restoredHistory.locator(
      '[data-event-type="tournament-started"]',
    );
    await expect(startEvents).toHaveCount(2);
    await expect(startEvents.last()).toHaveAttribute("data-undone", "true");
  });

  test("скрывает отмену запуска после последующей операции с участником", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    const historyToggle = page.getByTestId("tournament-history-toggle");
    await historyToggle.click();
    const history = page.getByTestId("tournament-event-history");
    const startEvent = history.locator(
      '[data-event-type="tournament-started"]',
    );
    const undoButton = { name: "Отменить запуск турнира" };
    await expect(startEvent).toHaveCount(1);
    await expect(startEvent).toContainText("Турнир запущен");
    await expect(startEvent.getByRole("button", undoButton)).toBeVisible();

    await historyToggle.click();
    const participants = page.getByTestId("tournament-participants-panel");
    const annaRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна" });
    await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
    await page
      .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
      .fill("12500");
    await annaRow.getByRole("button", { name: "Сохранить стек" }).click();
    await expect(annaRow).toContainText("Стек: 12 500");

    await historyToggle.click();
    await expect(startEvent).toHaveCount(1);
    const stackEvent = history.locator(
      '[data-event-type="participant-stack-updated"]',
    );
    await expect(stackEvent).toHaveCount(1);
    await expect(startEvent.getByRole("button", undoButton)).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после изменения стека / 320px",
    );
  });

  test("скрывает отмену запуска после истечения первого уровня", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-12-15T10:00:00.000Z") });
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page);

    const historyToggle = page.getByTestId("tournament-history-toggle");
    await historyToggle.click();
    const history = page.getByTestId("tournament-event-history");
    const startEvent = history.locator(
      '[data-event-type="tournament-started"]',
    );
    const undoButton = { name: "Отменить запуск турнира" };
    await expect(startEvent).toHaveCount(1);
    await expect(startEvent.getByRole("button", undoButton)).toBeVisible();

    await historyToggle.click();
    const firstLevelDuration = await page.evaluate(() => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) throw new Error("Хранилище турниров не найдено.");
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            status: string;
            settings: {
              blindStructure: { rows: Array<{ duration: number }> };
            };
          }>;
        };
      };
      const session = persisted.state?.sessions?.find(
        (item) => item.status === "running",
      );
      const firstRow = session?.settings.blindStructure.rows[0];
      if (!firstRow || !Number.isSafeInteger(firstRow.duration)) {
        throw new Error("Длительность первого уровня не найдена.");
      }
      return firstRow.duration * 60_000;
    });

    await page.clock.fastForward(firstLevelDuration + 1_000);
    await page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");

    await historyToggle.click();
    await expect(startEvent).toHaveCount(1);
    await expect(startEvent.getByRole("button", undoButton)).toHaveCount(0);

    const automaticTransitionEvent = history
      .locator('[data-event-type="timer-level-changed"]')
      .filter({ hasText: "автоматически" });
    await expect(automaticTransitionEvent).toHaveCount(1);
    await expect(
      automaticTransitionEvent.getByRole("button", {
        name: "Отменить переход уровня таймера",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после автоматического перехода уровня / 320px",
    );
  });

  test("отменяет переименование участника, сохраняя исходную запись в истории", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(
      page,
      undefined,
      undefined,
      undefined,
      0,
      "Анна Иванова",
    );

    const historyToggle = page.getByTestId("tournament-history-toggle");
    await historyToggle.click();
    const history = page.getByTestId("tournament-event-history");
    const renameEvents = history.locator(
      '[data-event-type="participant-renamed"]',
    );
    await expect(renameEvents).toHaveCount(1);
    await expect(renameEvents.first()).toContainText("Анна → Анна Иванова");

    await history
      .getByRole("button", {
        name: "Отменить переименование игрока Анна Иванова",
      })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("прежнее имя «Анна»");
    await dialog
      .getByRole("button", { name: "Отменить переименование" })
      .click();

    const participants = page.getByTestId("tournament-participants-panel");
    await expect(participants).toContainText("Анна");
    await expect(participants).not.toContainText("Анна Иванова");
    await expect(history).toContainText("Отмена переименования участника");
    await expect(renameEvents.first()).toHaveAttribute("data-undone", "true");
    await expect(
      history.getByRole("button", {
        name: "Отменить переименование игрока Анна Иванова",
      }),
    ).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByTestId("tournament-participants-panel"),
    ).toContainText("Анна");
    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(restoredHistory).toContainText(
      "Отмена переименования участника",
    );
    await expect(
      restoredHistory
        .locator('[data-event-type="participant-renamed"]')
        .first(),
    ).toHaveAttribute("data-undone", "true");
    await expectNoHorizontalOverflow(page, "отмена переименования / 320px");
  });
  test("скрывает отмену переименования игрока после изменения его стека", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(
      page,
      undefined,
      undefined,
      undefined,
      0,
      "Анна Иванова",
    );

    const participants = page.getByTestId("tournament-participants-panel");
    const annaRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Анна Иванова" });

    await annaRow
      .getByRole("button", { name: "Изменить стек Анна Иванова" })
      .click();
    await page
      .getByRole("spinbutton", {
        name: "Стек игрока Анна Иванова",
        exact: true,
      })
      .fill("12000");
    await annaRow.getByRole("button", { name: "Сохранить стек" }).click();
    await expect(annaRow).toContainText("Стек: 12 000");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const renameEvent = history.locator(
      '[data-event-type="participant-renamed"]',
    );
    await expect(renameEvent).toHaveCount(1);
    await expect(renameEvent).toContainText("Анна → Анна Иванова");
    await expect(
      renameEvent.getByRole("button", {
        name: "Отменить переименование игрока Анна Иванова",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после изменения стека переименованного игрока / 320px",
    );
  });

  test("отменяет переименование турнира и сохраняет исходную запись", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(
      page,
      undefined,
      undefined,
      undefined,
      0,
      undefined,
      "Friday Poker Open",
    );

    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toContainText("Friday Poker Open");
    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const renameEvents = history.locator(
      '[data-event-type="tournament-renamed"]',
    );
    await expect(renameEvents).toHaveCount(1);
    await expect(renameEvents.first()).toContainText("Friday Poker Open");
    await history
      .getByRole("button", {
        name: "Отменить переименование турнира Friday Poker Open",
      })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("вместо «Friday Poker Open»");
    await dialog
      .getByRole("button", { name: "Отменить переименование" })
      .click();

    await expect(title).not.toContainText("Friday Poker Open");
    await expect(history).toContainText("Отмена переименования турнира");
    await expect(renameEvents.first()).toHaveAttribute("data-undone", "true");

    await page.reload();
    const restoredTitle = page.getByRole("heading", { level: 1 });
    await expect(restoredTitle).not.toContainText("Friday Poker Open");
    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(restoredHistory).toContainText(
      "Отмена переименования турнира",
    );
    await expectNoHorizontalOverflow(
      page,
      "отмена переименования турнира / 320px",
    );
  });
  test("скрывает отмену прежнего названия турнира после повторного переименования", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/tournaments/new");

    const addPlayer = page.getByRole("button", { name: /Добавить игрока/ });
    await page.getByLabel("Имя нового игрока").fill("Анна");
    await addPlayer.click();
    await page.getByLabel("Имя нового игрока").fill("Борис");
    await addPlayer.click();

    const nameInput = page.getByLabel("Название турнира");
    await nameInput.fill("Friday Poker A");
    await nameInput.blur();

    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    const stepNavigation = page.getByRole("navigation", {
      name: "Этапы создания турнира",
    });
    await stepNavigation.getByRole("button").nth(0).click();

    await nameInput.fill("Friday Poker B");
    await nameInput.blur();

    await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
    await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();
    await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
    await page.getByRole("button", { name: /Далее: Проверка/ }).click();
    await page.getByRole("button", { name: "Начать турнир" }).click();
    await expect(page.getByTestId("timer-card")).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const renameEvents = history.locator(
      '[data-event-type="tournament-renamed"]',
    );
    await expect(renameEvents).toHaveCount(2);
    await expect(renameEvents.first()).toContainText(
      "Friday Poker A → Friday Poker B",
    );
    await expect(renameEvents.last()).toContainText(
      "Новый турнир → Friday Poker A",
    );
    await expect(
      renameEvents.last().getByRole("button", {
        name: "Отменить переименование турнира Friday Poker A",
      }),
    ).toHaveCount(0);
    await expect(
      renameEvents.first().getByRole("button", {
        name: "Отменить переименование турнира Friday Poker B",
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(
      page,
      "история после повторного переименования турнира / 320px",
    );
  });

  test("отменяет возвращение игрока и восстанавливает прежние места после перезагрузки", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, undefined, undefined, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const findRow = (name: string) =>
      participants
        .getByTestId("tournament-participant-row")
        .filter({ hasText: name });

    const fourthPlaceRow = findRow("Игрок 4");
    const thirdPlaceRow = findRow("Игрок 3");

    await fourthPlaceRow.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(fourthPlaceRow).toContainText("Выбыл · 4 место");

    await thirdPlaceRow.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(thirdPlaceRow).toContainText("Выбыл · 3 место");

    await fourthPlaceRow.getByRole("button", { name: "Вернуть" }).click();
    await confirmParticipantAction(page, "Вернуть в игру");
    await expect(fourthPlaceRow).toContainText("В игре");
    await expect(thirdPlaceRow).toContainText("Выбыл · 4 место");

    // The reinstatement snapshot and shifted places must survive a reload.
    await page.reload();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );
    await expect(fourthPlaceRow).toContainText("В игре");
    await expect(thirdPlaceRow).toContainText("Выбыл · 4 место");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const reinstatementEvent = history.locator(
      '[data-event-type="participant-reinstated"]',
    );
    await expect(history).toContainText("Возвращение игрока в игру");
    await expect(reinstatementEvent).toBeVisible();

    await reinstatementEvent
      .getByRole("button", {
        name: "Отменить возвращение игрока Игрок 4",
      })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("восстановить места участников");
    await dialog.getByRole("button", { name: "Отменить возвращение" }).click();

    await expect(fourthPlaceRow).toContainText("Выбыл · 4 место");
    await expect(thirdPlaceRow).toContainText("Выбыл · 3 место");
    await expect(history).toContainText("Отмена возвращения игрока");
    await expect(reinstatementEvent).toHaveAttribute("data-undone", "true");
    await expect(
      history.locator('[data-event-type="participant-reinstatement-undone"]'),
    ).toBeVisible();
    await expect(history.locator('[data-undone="true"]')).toHaveCount(1);
    await expect(
      reinstatementEvent.getByRole("button", {
        name: "Отменить возвращение игрока Игрок 4",
      }),
    ).toHaveCount(0);

    // Both restored placements and the compensating event must persist too.
    await page.reload();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );
    await expect(fourthPlaceRow).toContainText("Выбыл · 4 место");
    await expect(thirdPlaceRow).toContainText("Выбыл · 3 место");

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(
      restoredHistory.locator('[data-event-type="participant-reinstated"]'),
    ).toHaveAttribute("data-undone", "true");
    await expect(
      restoredHistory.locator(
        '[data-event-type="participant-reinstatement-undone"]',
      ),
    ).toBeVisible();
    await expect(restoredHistory.locator('[data-undone="true"]')).toHaveCount(
      1,
    );
    await expect(
      restoredHistory.getByRole("button", {
        name: "Отменить возвращение игрока Игрок 4",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(page, "отмена возвращения игрока / 320px");
  });

  test("скрывает отмену возвращения после изменения стека игрока", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, undefined, undefined, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const fourthPlaceRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Игрок 4" });
    const thirdPlaceRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Игрок 3" });

    await fourthPlaceRow.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await thirdPlaceRow.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");

    await fourthPlaceRow.getByRole("button", { name: "Вернуть" }).click();
    await confirmParticipantAction(page, "Вернуть в игру");
    await expect(fourthPlaceRow).toContainText("В игре");
    await expect(thirdPlaceRow).toContainText("Выбыл · 4 место");

    await fourthPlaceRow
      .getByRole("button", { name: "Изменить стек Игрок 4" })
      .click();
    await page
      .getByRole("spinbutton", { name: "Стек игрока Игрок 4", exact: true })
      .fill("9000");
    await fourthPlaceRow
      .getByRole("button", { name: "Сохранить стек" })
      .click();
    await expect(fourthPlaceRow).toContainText("Стек: 9 000");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const reinstatementEvent = history.locator(
      '[data-event-type="participant-reinstated"]',
    );
    await expect(reinstatementEvent).toHaveCount(1);
    await expect(
      reinstatementEvent.getByRole("button", {
        name: "Отменить возвращение игрока Игрок 4",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после изменения стека возвращённого игрока / 320px",
    );
  });

  test("отменяет последнее выбытие игрока через историю операций", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, undefined, undefined, 1);

    const participants = page.getByTestId("tournament-participants-panel");
    const playerRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Игрок 3" });
    const annaRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ has: page.getByText("Анна", { exact: true }) });
    const borisRow = participants
      .getByTestId("tournament-participant-row")
      .filter({ has: page.getByText("Борис", { exact: true }) });

    await playerRow.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(playerRow).toContainText("Выбыл · 3 место");
    await expect(playerRow).toContainText("Стек: 0");
    await expect(annaRow).toContainText("Стек: 15 000");
    await expect(borisRow).toContainText("Стек: 15 000");

    // The elimination event and chip redistribution must survive a reload.
    await page.reload();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );
    await expect(playerRow).toContainText("Выбыл · 3 место");
    await expect(playerRow).toContainText("Стек: 0");
    await expect(annaRow).toContainText("Стек: 15 000");
    await expect(borisRow).toContainText("Стек: 15 000");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const eliminationEvent = history.locator(
      '[data-event-type="participant-eliminated"]',
    );
    await expect(history).toContainText("Выбытие игрока");
    await expect(eliminationEvent).toBeVisible();

    await history
      .getByRole("button", {
        name: "Отменить выбытие игрока Игрок 3",
      })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("последнее выбытие");
    await dialog.getByRole("button", { name: "Отменить выбытие" }).click();

    await expect(playerRow).toContainText("В игре");
    await expect(playerRow).toContainText("Стек: 10 000");
    await expect(annaRow).toContainText("Стек: 10 000");
    await expect(borisRow).toContainText("Стек: 10 000");
    await expect(history).toContainText("Отмена выбытия игрока");
    await expect(eliminationEvent).toHaveAttribute("data-undone", "true");
    await expect(
      history.locator('[data-event-type="participant-elimination-undone"]'),
    ).toBeVisible();
    await expect(history.locator('[data-undone="true"]')).toHaveCount(1);
    await expect(
      history.getByRole("button", {
        name: "Отменить выбытие игрока Игрок 3",
      }),
    ).toHaveCount(0);

    // The restored stacks and compensating history entry must also persist.
    await page.reload();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );
    await expect(playerRow).toContainText("В игре");
    await expect(playerRow).toContainText("Стек: 10 000");
    await expect(annaRow).toContainText("Стек: 10 000");
    await expect(borisRow).toContainText("Стек: 10 000");

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(
      restoredHistory.locator('[data-event-type="participant-eliminated"]'),
    ).toHaveAttribute("data-undone", "true");
    await expect(
      restoredHistory.locator(
        '[data-event-type="participant-elimination-undone"]',
      ),
    ).toBeVisible();
    await expect(restoredHistory.locator('[data-undone="true"]')).toHaveCount(
      1,
    );
    await expect(
      restoredHistory.getByRole("button", {
        name: "Отменить выбытие игрока Игрок 3",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(page, "отмена последнего выбытия / 320px");
  });

  test("скрывает отмену прежнего выбытия после следующего выбытия", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, undefined, undefined, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const findParticipant = (name: string) =>
      participants
        .getByTestId("tournament-participant-row")
        .filter({ hasText: name });
    const fourthPlayer = findParticipant("Игрок 4");
    const thirdPlayer = findParticipant("Игрок 3");

    await fourthPlayer.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(fourthPlayer).toContainText("Выбыл · 4 место");

    await thirdPlayer.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(thirdPlayer).toContainText("Выбыл · 3 место");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const fourthPlaceEvent = history.locator(
      '[data-event-type="participant-eliminated"][data-event-target-name="Игрок 4"]',
    );
    const thirdPlaceEvent = history.locator(
      '[data-event-type="participant-eliminated"][data-event-target-name="Игрок 3"]',
    );

    await expect(fourthPlaceEvent).toHaveCount(1);
    await expect(thirdPlaceEvent).toHaveCount(1);
    await expect(
      fourthPlaceEvent.getByRole("button", {
        name: "Отменить выбытие игрока Игрок 4",
      }),
    ).toHaveCount(0);
    await expect(
      thirdPlaceEvent.getByRole("button", {
        name: "Отменить выбытие игрока Игрок 3",
      }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(
      page,
      "история после следующего выбытия / 320px",
    );
  });

  test("скрывает отмену выбытия после поздней регистрации", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await createTournament(page, undefined, undefined, 2, 1);

    const participants = page.getByTestId("tournament-participants-panel");
    const thirdPlayer = participants
      .getByTestId("tournament-participant-row")
      .filter({ hasText: "Игрок 3" });

    await thirdPlayer.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(thirdPlayer).toContainText("Выбыл · 3 место");

    const lateRegistrationInput = page.getByLabel("Имя нового игрока");
    await lateRegistrationInput.fill("Вера");
    await lateRegistrationInput.press("Enter");
    await expect(participants).toContainText("Вера");

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const eliminationEvent = history
      .locator('[data-event-type="participant-eliminated"]')
      .filter({ hasText: "Игрок 3" });

    await expect(eliminationEvent).toHaveCount(1);
    await expect(
      eliminationEvent.getByRole("button", {
        name: "Отменить выбытие игрока Игрок 3",
      }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(
      page,
      "история после поздней регистрации / 320px",
    );
  });
});

test("сохраняет отмену ручного перехода уровня таймера после перезагрузки", async ({
  page,
}) => {
  const startedAt = new Date("2026-12-27T10:00:00.000Z");
  await page.clock.install({ time: startedAt });
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  const timerClock = page.getByTestId("timer-clock");
  const initialLevelTime = await timerClock.innerText();
  // Move the running timer forward and compare against its actual start value.
  // This avoids assuming when the tournament setup finished on the fixed clock.
  await page.clock.setFixedTime(new Date(startedAt.getTime() + 2 * 60 * 1000));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(timerClock).not.toHaveText(initialLevelTime);
  const previousLevelTime = await timerClock.innerText();

  const timerControls = page.getByTestId("timer-control-buttons");
  await timerControls.getByRole("button", { name: "Пауза" }).click();
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();

  await timerControls
    .getByRole("button", { name: "Следующий уровень" })
    .click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
  const nextLevelTime = await timerClock.innerText();
  expect(nextLevelTime).not.toBe(previousLevelTime);

  // The new level and its paused timer state must survive the first reload.
  await page.reload();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  await expect(timerClock).toHaveText(nextLevelTime);

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const levelEvents = history.locator(
    '[data-event-type="timer-level-changed"]',
  );
  const originalLevelEvent = levelEvents.filter({
    hasText: "Уровень 1 → Уровень 2",
  });
  await expect(originalLevelEvent).toHaveCount(1);
  await expect(originalLevelEvent).toBeVisible();
  await expect(
    originalLevelEvent.getByRole("button", {
      name: "Отменить переход уровня таймера",
    }),
  ).toBeVisible();

  await originalLevelEvent
    .getByRole("button", { name: "Отменить переход уровня таймера" })
    .click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("таймер на паузе");
  await dialog.getByRole("button", { name: "Отменить переход" }).click();

  await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  await expect(timerClock).toHaveText(previousLevelTime);
  await expect(originalLevelEvent).toHaveAttribute("data-undone", "true");
  await expect(history).toContainText("Отмена перехода уровня таймера");
  await expect(
    levelEvents.filter({ hasText: "Уровень 2 → Уровень 1" }),
  ).toBeVisible();
  await expect(
    history.getByRole("button", {
      name: "Отменить переход уровня таймера",
    }),
  ).toHaveCount(0);

  // The restored row, exact remaining time, pause state and history must persist.
  await page.reload();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  await expect(timerClock).toHaveText(previousLevelTime);

  await page.getByTestId("tournament-history-toggle").click();
  const restoredHistory = page.getByTestId("tournament-event-history");
  const restoredLevelEvents = restoredHistory.locator(
    '[data-event-type="timer-level-changed"]',
  );
  await expect(
    restoredLevelEvents.filter({ hasText: "Уровень 1 → Уровень 2" }),
  ).toHaveAttribute("data-undone", "true");
  await expect(
    restoredLevelEvents.filter({ hasText: "Уровень 2 → Уровень 1" }),
  ).toBeVisible();
  await expect(restoredHistory).toContainText("Отмена перехода уровня таймера");
  await expect(
    restoredHistory.getByRole("button", {
      name: "Отменить переход уровня таймера",
    }),
  ).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "отмена перехода таймера / 320px");
});

test("отменяет ручной возврат на предыдущий уровень на паузе", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  const timerControls = page.getByTestId("timer-control-buttons");
  await timerControls.getByRole("button", { name: "Пауза" }).click();
  await timerControls
    .getByRole("button", { name: "Следующий уровень" })
    .click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");

  await timerControls
    .getByRole("button", { name: "Предыдущий уровень" })
    .click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const levelEvents = history.locator(
    '[data-event-type="timer-level-changed"]',
  );
  const undoButton = { name: "Отменить переход уровня таймера" };
  await expect(levelEvents).toHaveCount(2);
  const previousLevelEvent = levelEvents.filter({
    hasText: "Уровень 2 → Уровень 1",
  });
  await expect(previousLevelEvent).toHaveCount(1);
  await expect(
    previousLevelEvent.getByRole("button", undoButton),
  ).toBeVisible();
  await expect(levelEvents.last().getByRole("button", undoButton)).toHaveCount(
    0,
  );

  await previousLevelEvent.getByRole("button", undoButton).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("таймер на паузе");
  await dialog.getByRole("button", { name: "Отменить переход" }).click();

  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(history).toContainText("Отмена перехода уровня таймера");
  await expect(previousLevelEvent).toHaveAttribute("data-undone", "true");
  await expect(
    history.getByRole("button", { name: "Отменить переход уровня таймера" }),
  ).toHaveCount(0);
  await expectNoHorizontalOverflow(
    page,
    "отмена возврата на предыдущий уровень / 320px",
  );
});

test("отменяет ручной переход на перерыв, сохраняя таймер на паузе", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page, 1, 1, 1);

  const timerControls = page.getByTestId("timer-control-buttons");
  await timerControls.getByRole("button", { name: "Пауза" }).click();
  await timerControls
    .getByRole("button", { name: "Следующий уровень" })
    .click();
  await expect(page.getByTestId("timer-level")).toContainText("СЕЙЧАС ПЕРЕРЫВ");

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const breakEvent = history
    .locator('[data-event-type="timer-level-changed"]')
    .filter({ hasText: "Уровень 1 → перерыв" });

  await expect(breakEvent).toHaveCount(1);
  await expect(
    breakEvent.getByRole("button", {
      name: "Отменить переход уровня таймера",
    }),
  ).toBeVisible();

  await breakEvent
    .getByRole("button", { name: "Отменить переход уровня таймера" })
    .click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("таймер на паузе");
  await dialog.getByRole("button", { name: "Отменить переход" }).click();

  await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(breakEvent).toHaveAttribute("data-undone", "true");
  await expect(history).toContainText("Отмена перехода уровня таймера");
  await expectNoHorizontalOverflow(page, "отмена перехода на перерыв / 320px");
});

test("предлагает отмену только для последней операции игрока и автоматического завершения", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page, 1, 1, 1);

  const participants = page.getByTestId("tournament-participants-panel");
  const rows = participants.locator("div.divide-y > div");
  const annaRow = rows.filter({ hasText: "Анна" }).first();

  await page.getByLabel("Имя нового игрока").fill("Вера");
  await page.getByLabel("Имя нового игрока").press("Enter");
  await expect(participants).toContainText("3 зарегистрировано");
  const veraRow = rows.filter({ hasText: "Вера" }).first();

  await annaRow.getByRole("button", { name: "+ Ребай" }).click();
  await confirmParticipantAction(page, "Записать ребай");

  await page.getByRole("button", { name: "Следующий уровень" }).click();
  await expect(page.getByTestId("timer-level")).toContainText("СЕЙЧАС ПЕРЕРЫВ");
  await annaRow.getByRole("button", { name: "+ Аддон" }).click();
  await confirmParticipantAction(page, "Записать аддон");

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const registrationEvent = history.locator(
    '[data-event-type="participant-registered"][data-event-target-name="Вера"]',
  );
  const rebuyEvent = history.locator('[data-event-type="rebuy-purchased"]');
  const addonEvent = history.locator('[data-event-type="addon-purchased"]');

  await expect(registrationEvent).toBeVisible();
  await expect(
    registrationEvent.getByRole("button", {
      name: /Отменить позднюю регистрацию/,
    }),
  ).toBeVisible();
  await expect(rebuyEvent).toBeVisible();
  await expect(rebuyEvent.getByRole("button")).toHaveCount(0);
  await expect(addonEvent).toBeVisible();
  await expect(
    addonEvent.getByRole("button", { name: /Отменить покупку аддона/ }),
  ).toBeVisible();

  await annaRow.getByRole("button", { name: "Выбыл", exact: true }).click();
  await confirmParticipantAction(page, "Подтвердить выбытие");
  await veraRow.getByRole("button", { name: "Выбыл", exact: true }).click();
  await confirmParticipantAction(page, "Подтвердить выбытие");
  await expect(page.getByTestId("tournament-page-header")).toContainText(
    "Турнир завершён",
  );

  const completionEvent = history.locator(
    '[data-event-type="tournament-completed"]',
  );
  await expect(completionEvent).toBeVisible();
  await expect(
    completionEvent.getByRole("button", {
      name: "Отменить завершение турнира",
    }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(
    page,
    "история финансовых компенсаций / 320px",
  );
});

test("скрывает отмену прежнего перехода после следующей операции таймера", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  await page.getByRole("button", { name: "Пауза", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Старт", exact: true }),
  ).toBeVisible();

  const nextLevelButton = page.getByRole("button", {
    name: "Следующий уровень",
  });
  await nextLevelButton.click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const levelEvents = history.locator(
    '[data-event-type="timer-level-changed"]',
  );
  const undoButton = { name: "Отменить переход уровня таймера" };

  await expect(levelEvents).toHaveCount(1);
  await expect(
    levelEvents.first().getByRole("button", undoButton),
  ).toBeVisible();

  await nextLevelButton.click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 3");
  await expect(levelEvents).toHaveCount(2);

  await expect(
    levelEvents.first().getByRole("button", undoButton),
  ).toBeVisible();
  await expect(levelEvents.last().getByRole("button")).toHaveCount(0);
  await expectNoHorizontalOverflow(
    page,
    "история после повторного перехода уровня / 320px",
  );
});

test("не предлагает отмену ручного перехода уровня при работающем таймере", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Следующий уровень" }).click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");

  await page.getByTestId("tournament-history-toggle").click();

  const history = page.getByTestId("tournament-event-history");
  const levelEvent = history
    .locator('[data-event-type="timer-level-changed"]')
    .filter({ hasText: "Уровень 1 → Уровень 2" });

  await expect(levelEvent).toHaveCount(1);
  await expect(
    levelEvent.getByRole("button", {
      name: "Отменить переход уровня таймера",
    }),
  ).toHaveCount(0);

  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();

  await expectNoHorizontalOverflow(
    page,
    "история перехода работающего таймера / 320px",
  );
});

test("оставляет отмену перехода таймера доступной после изменения стека участника", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  const timerControls = page.getByTestId("timer-control-buttons");
  await timerControls.getByRole("button", { name: "Пауза" }).click();
  await timerControls
    .getByRole("button", { name: "Следующий уровень" })
    .click();
  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");

  const participants = page.getByTestId("tournament-participants-panel");
  const annaRow = participants
    .getByTestId("tournament-participant-row")
    .filter({ hasText: "Анна" });
  await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
  await page
    .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
    .fill("12500");
  await annaRow.getByRole("button", { name: "Сохранить стек" }).click();
  await expect(annaRow).toContainText("Стек: 12 500");

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const levelEvent = history
    .locator('[data-event-type="timer-level-changed"]')
    .filter({ hasText: "Уровень 1 → Уровень 2" });
  await expect(levelEvent).toHaveCount(1);
  await expect(
    levelEvent.getByRole("button", {
      name: "Отменить переход уровня таймера",
    }),
  ).toBeVisible();

  await levelEvent
    .getByRole("button", { name: "Отменить переход уровня таймера" })
    .click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("таймер на паузе");
  await dialog.getByRole("button", { name: "Отменить переход" }).click();

  await expect(page.getByTestId("timer-level")).toContainText("Уровень 1");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );
  await expect(annaRow).toContainText("Стек: 12 500");
  await expect(levelEvent).toHaveAttribute("data-undone", "true");
  await expect(history).toContainText("Отмена перехода уровня таймера");
  await expectNoHorizontalOverflow(
    page,
    "отмена перехода после изменения стека / 320px",
  );
});

test("не предлагает отмену автоматического перехода уровня после истечения времени", async ({
  page,
}) => {
  const startedAt = new Date("2026-12-25T10:00:00.000Z");
  await page.clock.setFixedTime(startedAt);
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  await page.clock.setFixedTime(new Date(startedAt.getTime() + 16 * 60 * 1000));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");
  await expect(
    page.getByRole("button", { name: "Пауза", exact: true }),
  ).toBeVisible();

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const levelEvent = history
    .locator('[data-event-type="timer-level-changed"]')
    .filter({ hasText: "Уровень 1 → Уровень 2" });

  await expect(levelEvent).toHaveCount(1);
  await expect(levelEvent).toContainText("автоматически");
  await expect(levelEvent.getByRole("button")).toHaveCount(0);
  await expectNoHorizontalOverflow(
    page,
    "история автоматического перехода уровня / 320px",
  );
});

test("не предлагает отмену после завершения структуры блайндов", async ({
  page,
}) => {
  const startedAt = new Date("2026-12-25T10:00:00.000Z");
  await page.clock.setFixedTime(startedAt);
  await page.setViewportSize({ width: 320, height: 900 });
  await createTournament(page);

  const fullStructureElapsedTime = new Date(
    startedAt.getTime() + 24 * 60 * 60 * 1000,
  );
  await page.clock.setFixedTime(fullStructureElapsedTime);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  await expect(page.getByTestId("timer-clock")).toHaveText("00:00");
  await expect(page.getByTestId("tournament-session-status")).toContainText(
    "На паузе",
  );

  await page.getByTestId("tournament-history-toggle").click();
  const history = page.getByTestId("tournament-event-history");
  const finishedEvent = history.locator('[data-event-type="timer-finished"]');

  await expect(finishedEvent).toHaveCount(1);
  await expect(finishedEvent).toContainText("Структура блайндов завершена");
  await expect(finishedEvent.getByRole("button")).toHaveCount(0);
  await expectNoHorizontalOverflow(
    page,
    "история завершения структуры блайндов / 320px",
  );
});

test.describe("Сортировка списка участников", () => {
  test("сортирует действующих игроков по стеку, а выбывших переносит вниз", async ({
    page,
  }) => {
    await createTournament(page, undefined, undefined, undefined, 1);

    const participants = page.getByTestId("tournament-participants-panel");
    const rows = participants.getByTestId("tournament-participant-row");
    const findRow = (name: string) =>
      rows.filter({
        has: page.getByText(name, { exact: true }),
      });

    const setStack = async (name: string, value: string) => {
      const row = findRow(name);
      await row.getByRole("button", { name: `Изменить стек ${name}` }).click();
      await page
        .getByRole("spinbutton", { name: `Стек игрока ${name}`, exact: true })
        .fill(value);
      await row.getByRole("button", { name: "Сохранить стек" }).click();
    };

    await setStack("Анна", "5000");
    await setStack("Борис", "11000");
    await setStack("Игрок 3", "15000");

    await expect(rows).toHaveCount(3);
    await expect(findRow("Анна")).toContainText("Стек: 4 875");
    await expect(findRow("Борис")).toContainText("Стек: 10 125");
    await expect(findRow("Игрок 3")).toContainText("Стек: 15 000");
    await expect(rows.nth(0)).toHaveAttribute("data-player-name", "Игрок 3");
    await expect(rows.nth(1)).toHaveAttribute("data-player-name", "Борис");
    await expect(rows.nth(2)).toHaveAttribute("data-player-name", "Анна");

    await findRow("Борис").getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");

    await expect(findRow("Анна")).toContainText("Стек: 9 937");
    await expect(findRow("Игрок 3")).toContainText("Стек: 20 063");
    await expect(findRow("Борис")).toContainText("Стек: 0");
    await expect(rows.nth(0)).toHaveAttribute("data-player-name", "Игрок 3");
    await expect(rows.nth(1)).toHaveAttribute("data-player-name", "Анна");
    await expect(rows.nth(2)).toHaveAttribute("data-player-name", "Борис");
  });
});

test.describe("Поправка M для короткого стола", () => {
  test("пересчитывает M после перераспределения стека при выбытии игрока", async ({
    page,
  }) => {
    await createTournament(page, undefined, undefined, undefined, 1);

    const participants = page.getByTestId("tournament-participants-panel");
    const findRow = (name: string) =>
      participants
        .getByTestId("tournament-participant-row")
        .filter({ has: page.getByText(name, { exact: true }) });
    const annaRow = findRow("Анна");

    await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
    await page
      .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
      .fill("200");
    await annaRow.getByRole("button", { name: "Сохранить стек" }).click();

    await expect(annaRow).toContainText("Стек: 200");
    await expect(findRow("Борис")).toContainText("Стек: 14 900");
    await expect(findRow("Игрок 3")).toContainText("Стек: 14 900");

    const annaM = annaRow.locator('[data-testid^="participant-m-stats-"]');
    const initialM = await annaM.innerText();
    await expectTextTokenColor(page, annaM, "--ru-color-success");

    await findRow("Борис").getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");

    await expect(annaRow).toContainText("Стек: 7 650");
    await expect(findRow("Игрок 3")).toContainText("Стек: 22 350");
    await expect(findRow("Борис")).toContainText("Стек: 0");
    await expect(annaM).not.toHaveText(initialM);
    await expectTextTokenColor(page, annaM, "--ru-color-success");
  });
});

test.describe("Экран запущенного турнира", () => {
  test("располагает панель управления под таймером на мобильных экранах и справа на десктопе", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1023, height: 900 });
    await createTournament(page);

    const timer = page.getByTestId("timer-card");
    const sidebar = page.getByTestId("tournament-management-sidebar");
    await expect(timer).toBeVisible();
    await expect(page.getByTestId("timer-clock")).toBeVisible();
    await expect(page.getByTestId("timer-wide-small-blind")).toBeHidden();
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId("tournament-payouts-panel")).toBeVisible();
    await expect(
      page.getByTestId("tournament-participants-panel"),
    ).toBeVisible();

    const mobileTimerBox = await timer.boundingBox();
    const mobileSidebarBox = await sidebar.boundingBox();
    if (!mobileTimerBox || !mobileSidebarBox) {
      throw new Error("Таймер и панель управления должны иметь размеры");
    }
    expect(mobileSidebarBox.y).toBeGreaterThan(
      mobileTimerBox.y + mobileTimerBox.height - 1,
    );

    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId("timer-wide-small-blind")).toBeHidden();

    const desktopTimerBox = await timer.boundingBox();
    const desktopSidebarBox = await sidebar.boundingBox();
    if (!desktopTimerBox || !desktopSidebarBox) {
      throw new Error("Таймер и панель управления должны иметь размеры");
    }
    expect(desktopSidebarBox.x).toBeGreaterThan(
      desktopTimerBox.x + desktopTimerBox.width - 1,
    );

    await page.setViewportSize({ width: 1536, height: 900 });
    await expect(page.getByTestId("timer-wide-small-blind")).toBeVisible();
  });

  test("на широком экране совмещает ТВ-компоновку таймера с информацией о турнире", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await createTournament(page);

    await expect(page.getByTestId("timer-wide-small-blind")).toBeVisible();
    await expect(page.getByTestId("timer-wide-big-blind")).toBeVisible();
    await expect(page.getByTestId("timer-clock")).toBeVisible();

    const sidebar = page.getByTestId("tournament-management-sidebar");
    const summary = page.getByTestId("tournament-summary-stats");
    const payouts = page.getByTestId("tournament-payouts-panel");
    const participants = page.getByTestId("tournament-participants-panel");

    await expect(summary).toBeVisible();
    await expect(payouts).toBeVisible();
    await expect(participants).toBeVisible();

    const summaryBox = await summary.boundingBox();
    const payoutsBox = await payouts.boundingBox();
    const participantsBox = await participants.boundingBox();
    if (!summaryBox || !payoutsBox || !participantsBox) {
      throw new Error("Блоки турнирной информации должны иметь размеры");
    }

    expect(payoutsBox.y).toBeGreaterThan(summaryBox.y + summaryBox.height - 1);
    expect(participantsBox.y).toBeGreaterThan(
      payoutsBox.y + payoutsBox.height - 1,
    );
    await expect(
      sidebar.getByRole("button", {
        name: "Завершить турнир",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: "Завершить турнир",
        exact: true,
      }),
    ).toHaveCount(1);
  });

  test("показывает статусы ребаев и аддона и закрывает их после установленного уровня", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createTournament(page, 3, 3);

    await expect(page.getByTestId("timer-rebuy-status")).toContainText(
      "РЕБАИ ДОСТУПНЫ ДО УРОВНЯ 3",
    );
    await expect(page.getByTestId("timer-addon-status")).toContainText(
      "АДДОН В ПЕРЕРЫВЕ ПОСЛЕ УРОВНЯ 3",
    );

    const currentLevel = page.getByTestId("timer-level");
    const nextLevelButton = page.getByRole("button", {
      name: "Следующий уровень",
    });

    for (let index = 0; index < 20; index += 1) {
      if ((await currentLevel.textContent())?.includes("Уровень 3")) break;
      await nextLevelButton.click();
    }
    await expect(currentLevel).toContainText("Уровень 3");

    await nextLevelButton.click();
    await expect(currentLevel).toContainText("СЕЙЧАС ПЕРЕРЫВ");
    await expect(page.getByTestId("timer-addon-status")).toContainText(
      "АДДОН ДОСТУПЕН",
    );
    const addonButton = page
      .getByTestId("tournament-management-sidebar")
      .getByRole("button", { name: "+ Аддон" })
      .first();
    await expect(addonButton).toBeVisible();
    await addonButton.click();
    await confirmParticipantAction(page, "Записать аддон");
    await expect(
      page.getByTestId("tournament-management-sidebar").getByText("Аддон: да"),
    ).toBeVisible();

    await nextLevelButton.click();
    await expect(currentLevel).toContainText("Уровень 4");
    await expect(page.getByTestId("timer-rebuy-status")).toContainText(
      "РЕБАЕВ НЕТ",
    );
    await expect(page.getByTestId("timer-addon-status")).toContainText(
      "АДДОН УЖЕ НЕДОСТУПЕН",
    );
  });

  test("переключает таймер пробелом и не перехватывает ввод в поле", async ({
    page,
  }) => {
    await createTournament(page, undefined, undefined, 3);

    const timerControls = page.getByTestId("timer-control-buttons");
    const pauseButton = timerControls.getByRole("button", {
      name: "Пауза",
      exact: true,
    });
    const startButton = timerControls.getByRole("button", {
      name: "Старт",
      exact: true,
    });

    await expect(pauseButton).toBeVisible();
    await page.getByTestId("timer-clock").click();
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await page.keyboard.press("Space");
    await expect(startButton).toBeVisible();

    await page.keyboard.press("Space");
    await expect(pauseButton).toBeVisible();

    const playerNameInput = page.getByLabel("Имя нового игрока");
    await playerNameInput.focus();
    await page.keyboard.press("Space");
    await expect(playerNameInput).toHaveValue(" ");
    await expect(pauseButton).toBeVisible();
  });

  test("открывает ТВ-режим и показывает панель участников на Full HD", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await createTournament(page);

    await page.getByRole("button", { name: "Режим для телевизора" }).click();

    await expect(page.getByTestId("timer-card")).toHaveAttribute(
      "data-tv-mode",
      "true",
    );
    const sidebar = page.getByTestId("tournament-management-sidebar");
    await expect(sidebar).toBeVisible();
    await expect(
      page.getByTestId("tournament-participants-panel"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Выйти из ТВ-режима" }),
    ).toBeVisible();
    const clock = page.getByTestId("timer-clock");
    await expect(clock).toBeVisible();
    const nextLevel = page.getByTestId("timer-next-level");
    await expect(nextLevel).toBeVisible();

    const clockLetterSpacing = await clock.evaluate((element) =>
      Number.parseFloat(window.getComputedStyle(element).letterSpacing),
    );
    const currentLevelFontSize = await page
      .getByTestId("timer-level")
      .evaluate((element) =>
        Number.parseFloat(window.getComputedStyle(element).fontSize),
      );
    const nextLevelLabelFontSize = await nextLevel
      .locator("div")
      .first()
      .locator("span")
      .first()
      .evaluate((element) =>
        Number.parseFloat(window.getComputedStyle(element).fontSize),
      );
    const nextLevelValueFontSize = await nextLevel
      .locator("div")
      .first()
      .locator("span")
      .nth(1)
      .evaluate((element) =>
        Number.parseFloat(window.getComputedStyle(element).fontSize),
      );
    const rebuyTextSizes = await page
      .getByTestId("timer-rebuy-status")
      .locator("p")
      .evaluateAll((elements) =>
        elements.map((element) =>
          Number.parseFloat(window.getComputedStyle(element).fontSize),
        ),
      );
    const addonTextSizes = await page
      .getByTestId("timer-addon-status")
      .locator("p")
      .evaluateAll((elements) =>
        elements.map((element) =>
          Number.parseFloat(window.getComputedStyle(element).fontSize),
        ),
      );

    expect(clockLetterSpacing).toBeGreaterThan(0);
    expect(currentLevelFontSize).toBeGreaterThanOrEqual(24);
    expect(nextLevelLabelFontSize).toBeGreaterThanOrEqual(18);
    expect(nextLevelValueFontSize).toBeGreaterThanOrEqual(28);
    expect(rebuyTextSizes[0]).toBeGreaterThanOrEqual(18);
    expect(rebuyTextSizes[1]).toBeGreaterThanOrEqual(16);
    expect(addonTextSizes[0]).toBeGreaterThanOrEqual(18);
    expect(addonTextSizes[1]).toBeGreaterThanOrEqual(16);

    await page.getByRole("button", { name: "Выйти из ТВ-режима" }).click();
    await expect(page.getByTestId("timer-card")).toHaveAttribute(
      "data-tv-mode",
      "false",
    );
    await expect(
      page.getByTestId("tournament-management-sidebar"),
    ).toBeVisible();
  });

  test("масштабирует блайнды и часы в ТВ-режиме по высоте экрана", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await createTournament(page);
    await page.evaluate(() => {
      Object.defineProperty(document, "fullscreenEnabled", {
        configurable: true,
        value: false,
      });
    });
    await page.getByRole("button", { name: "Режим для телевизора" }).click();

    const clock = page.getByTestId("timer-clock");
    const smallBlind = page
      .getByTestId("timer-wide-small-blind")
      .locator("span")
      .nth(1);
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

  test("догоняет пропущенные уровни после пробуждения страницы", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-12-15T10:00:00.000Z") });
    await createTournament(page);

    const sleepDuration = 40 * 60 * 1000;
    const expectedTimer = await page.evaluate((duration) => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) throw new Error("Хранилище турниров не найдено.");
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            status: string;
            timer: {
              currentRowIndex: number;
              secondsRemaining: number;
              updatedAt: number;
            };
            settings: {
              blindStructure: { rows: Array<{ duration: number }> };
            };
          }>;
        };
      };
      const session = persisted.state?.sessions?.find(
        (item) => item.status === "running",
      );
      if (!session) throw new Error("Активная сессия не найдена.");

      const rows = session.settings.blindStructure.rows;
      let currentRowIndex = session.timer.currentRowIndex;
      let secondsRemaining =
        session.timer.secondsRemaining -
        Math.floor((Date.now() + duration - session.timer.updatedAt) / 1000);
      while (secondsRemaining <= 0 && currentRowIndex < rows.length - 1) {
        currentRowIndex += 1;
        secondsRemaining += rows[currentRowIndex].duration * 60;
      }
      if (secondsRemaining <= 0) secondsRemaining = 0;
      return { currentRowIndex, secondsRemaining };
    }, sleepDuration);

    await page.clock.fastForward(sleepDuration);
    await page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });

    await expect
      .poll(() =>
        page.evaluate(() => {
          const serialized = localStorage.getItem("raise-up-tournaments");
          if (!serialized) return null;
          const persisted = JSON.parse(serialized) as {
            state?: {
              sessions?: Array<{
                status: string;
                timer: { currentRowIndex: number; secondsRemaining: number };
              }>;
            };
          };
          const session = persisted.state?.sessions?.find(
            (item) => item.status === "running",
          );
          return session
            ? {
                currentRowIndex: session.timer.currentRowIndex,
                secondsRemaining: session.timer.secondsRemaining,
              }
            : null;
        }),
      )
      .toEqual(expectedTimer);
  });

  test("не двигает часы при изменении цифр", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await createTournament(page);

    const clock = page.getByTestId("timer-clock");
    await expect(clock).toHaveCSS("font-variant-numeric", "tabular-nums");

    const originalText = await clock.textContent();
    await clock.evaluate((element) => {
      element.textContent = "11:11";
    });
    const firstBox = await clock.boundingBox();
    await clock.evaluate((element) => {
      element.textContent = "88:88";
    });
    const secondBox = await clock.boundingBox();

    if (!firstBox || !secondBox) {
      throw new Error("Часы должны быть видимы и иметь размеры");
    }

    expect(secondBox.width).toBe(firstBox.width);
    expect(secondBox.x).toBe(firstBox.x);

    await clock.evaluate((element, value) => {
      element.textContent = value ?? "";
    }, originalText);
  });

  test("в ТВ-режиме на экране 4K показывает информацию о турнире справа", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 3840, height: 2160 });
    await createTournament(page, undefined, undefined, undefined, 7);

    await page.getByRole("button", { name: "Режим для телевизора" }).click();

    await expect(page.getByTestId("timer-card")).toHaveAttribute(
      "data-tv-mode",
      "true",
    );
    const sidebar = page.getByTestId("tournament-management-sidebar");
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId("tournament-summary-stats")).toBeVisible();
    await expect(page.getByTestId("tournament-payouts-panel")).toBeVisible();
    await expect(
      page.getByTestId("tournament-participants-panel"),
    ).toBeVisible();

    const participantList = page.getByTestId("tournament-participants-list");
    await expect(
      participantList.getByTestId("tournament-participant-row"),
    ).toHaveCount(9);
    const participantListHeight = await participantList.evaluate(
      (element) => element.clientHeight,
    );
    expect(participantListHeight).toBeGreaterThan(2160 * 0.42);

    const timerBox = await page.getByTestId("timer-card").boundingBox();
    const sidebarBox = await sidebar.boundingBox();
    if (!timerBox || !sidebarBox) {
      throw new Error("Таймер и панель турнира должны иметь размеры");
    }

    expect(sidebarBox.x).toBeGreaterThan(timerBox.x + timerBox.width - 1);
    expect(sidebarBox.width).toBeGreaterThan(500);
  });

  test("подстраивает ТВ-режим под ширину и высоту экрана", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(document, "fullscreenEnabled", {
        configurable: true,
        get: () => false,
      });
    });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await createTournament(page, undefined, undefined, undefined, 7);
    await page.getByRole("button", { name: "Режим для телевизора" }).click();

    const sidebar = page.getByTestId("tournament-management-sidebar");
    await expect(sidebar).toBeVisible();
    const participantList = page.getByTestId("tournament-participants-list");
    const listHeight = await participantList.evaluate(
      (element) => element.clientHeight,
    );
    expect(listHeight).toBeGreaterThan(300);

    const clock = page.getByTestId("timer-clock");
    const fullHdFontSize = await clock.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize),
    );

    await page.setViewportSize({ width: 1920, height: 720 });
    const shortScreenFontSize = await clock.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize),
    );
    expect(shortScreenFontSize).toBeLessThan(fullHdFontSize);

    await page.setViewportSize({ width: 3840, height: 2160 });
    const fourKFontSize = await clock.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize),
    );
    expect(fourKFontSize).toBeGreaterThan(fullHdFontSize);
  });

  test("окно завершения удобно читается на мобильном и широком экране", async ({
    page,
  }) => {
    await createTournament(page);
    await page
      .getByRole("button", { name: "Завершить турнир", exact: true })
      .click();

    const panel = page.getByTestId("app-dialog-panel");
    const actions = panel.getByTestId("app-dialog-actions");
    const buttons = actions.getByRole("button");
    await expect(buttons).toHaveCount(3);
    await expect(actions).toHaveCSS("display", "grid");

    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(panel).toBeVisible();

      const [panelBounds, ...buttonBounds] = await Promise.all([
        panel.boundingBox(),
        ...(await buttons.all()).map((button) => button.boundingBox()),
      ]);
      if (!panelBounds || buttonBounds.some((bounds) => bounds === null)) {
        throw new Error("Диалог и все его действия должны иметь размеры");
      }

      expect(panelBounds.x).toBeGreaterThanOrEqual(0);
      expect(panelBounds.x + panelBounds.width).toBeLessThanOrEqual(width + 1);
      expect(panelBounds.width).toBeLessThanOrEqual(576);
      const measuredButtons = buttonBounds.filter(
        (bounds): bounds is NonNullable<typeof bounds> => bounds !== null,
      );
      expect(measuredButtons).toHaveLength(3);
      for (let index = 0; index < measuredButtons.length; index += 1) {
        expect(measuredButtons[index].width).toBeGreaterThan(200);
        expect(measuredButtons[index].width).toBeLessThanOrEqual(
          panelBounds.width - 40 + 1,
        );
        if (index > 0) {
          expect(measuredButtons[index].y).toBeGreaterThan(
            measuredButtons[index - 1].y,
          );
        }
      }

      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: Math.max(
          document.documentElement.scrollWidth,
          document.body.scrollWidth,
        ),
      }));
      expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  });

  test("возвращает к игре из окна завершения турнира", async ({ page }) => {
    await createTournament(page);

    await page
      .getByRole("button", { name: "Завершить турнир", exact: true })
      .click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button")).toHaveCount(3);
    await expect(
      dialog.getByRole("button", { name: "Вернуться в игру" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", {
        name: "Пауза и выйти в меню турниров",
      }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Рассчитать выигрыш по ICM" }),
    ).toBeVisible();

    await dialog.getByRole("button", { name: "Вернуться в игру" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();
  });

  test("ставит турнир на паузу и возвращает в меню турниров", async ({
    page,
  }) => {
    await createTournament(page);

    await page
      .getByRole("button", { name: "Завершить турнир", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Пауза и выйти в меню турниров" })
      .click();

    await expect(page).toHaveURL(/\/tournaments$/);
    const tournamentCard = page.getByRole("article").first();
    await expect(tournamentCard).toContainText("На паузе");

    const persistedSession = await page.evaluate(() => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) return null;
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            status: string;
            timer: { isPaused: boolean };
          }>;
        };
      };
      return persisted.state?.sessions?.[0] ?? null;
    });
    expect(persistedSession).toMatchObject({
      status: "running",
      timer: { isPaused: true },
    });

    await tournamentCard.getByRole("link", { name: "Открыть" }).click();
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
  });

  test("учитывает уже занятое призовое место и сохраняет ICM-сделку", async ({
    page,
  }) => {
    await createTournament(page, undefined, undefined, undefined, 7);

    const participantRows = page.getByTestId("tournament-participant-row");
    const findRow = (name: string) =>
      participantRows.filter({
        has: page.getByText(name, { exact: true }),
      });
    const setStack = async (name: string, value: string) => {
      const row = findRow(name);
      await row.getByRole("button", { name: `Изменить стек ${name}` }).click();
      await page
        .getByRole("spinbutton", { name: `Стек игрока ${name}`, exact: true })
        .fill(value);
      await row.getByRole("button", { name: "Сохранить стек" }).click();
    };

    await setStack("Анна", "15000");
    await setStack("Борис", "5000");

    // У девятерых участников три призовых места. Последний выбывший
    // занимает третье место, поэтому ICM должен распределить только 1-е и 2-е.
    for (let index = 3; index <= 9; index += 1) {
      await findRow(`Игрок ${index}`)
        .getByRole("button", { name: "Выбыл", exact: true })
        .click();
      await confirmParticipantAction(page, "Подтвердить выбытие");
    }

    await page
      .getByRole("button", { name: "Завершить турнир", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Рассчитать выигрыш по ICM" })
      .click();

    await expect(page).toHaveURL(/\/calculator\?tournamentId=/);
    await expect(
      page.getByRole("heading", { name: "ICM-калькулятор" }),
    ).toBeVisible();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");
    const annaStack = Number(
      await page
        .getByRole("spinbutton", { name: "Стек игрока 1", exact: true })
        .inputValue(),
    );
    const borisStack = Number(
      await page
        .getByRole("spinbutton", { name: "Стек игрока 2", exact: true })
        .inputValue(),
    );
    expect(annaStack).toBeGreaterThan(0);
    expect(borisStack).toBeGreaterThan(0);
    expect(annaStack + borisStack).toBe(90_000);
    const expectedAnnaPayout = 2_700 + (1_800 * annaStack) / 90_000;
    const expectedBorisPayout = 7_200 - expectedAnnaPayout;
    const formatMoney = (amount: number) =>
      new Intl.NumberFormat("ru-RU", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount);
    const formatPayout = (amount: number) =>
      new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: 0,
      }).format(amount);
    await expect(page.getByTestId("payout-input-1")).toHaveValue("4500");
    await expect(page.getByTestId("payout-input-2")).toHaveValue("2700");
    await expect(page.getByTestId("payout-input-3")).toHaveCount(0);
    await expect(page.getByTestId("icm-total-prize-pool")).toHaveText(
      "7 200,00",
    );

    const annaCalculationRow = page
      .locator("tbody tr")
      .filter({ has: page.getByText("Анна", { exact: true }) });
    const borisCalculationRow = page
      .locator("tbody tr")
      .filter({ has: page.getByText("Борис", { exact: true }) });
    await expect(
      annaCalculationRow.locator('[data-testid^="icm-result-"]'),
    ).toHaveText(formatMoney(expectedAnnaPayout));
    await expect(
      borisCalculationRow.locator('[data-testid^="icm-result-"]'),
    ).toHaveText(formatMoney(expectedBorisPayout));

    await expect(
      page.getByRole("link", { name: "Вернуться к турниру" }),
    ).toBeVisible();

    const pausedSession = await page.evaluate(() => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) return null;
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            status: string;
            timer: { isPaused: boolean };
            icmSettlement?: unknown;
          }>;
        };
      };
      const session = persisted.state?.sessions?.[0];
      return session
        ? {
            status: session.status,
            isPaused: session.timer.isPaused,
            hasSettlement: Boolean(session.icmSettlement),
          }
        : null;
    });
    expect(pausedSession).toEqual({
      status: "running",
      isPaused: true,
      hasSettlement: false,
    });

    const reserve = page.getByRole("spinbutton", {
      name: "Резерв победителю",
    });
    const settleTournamentButton = page.getByTestId("icm-settle-tournament");
    await reserve.fill("100");
    await reserve.blur();
    await expect(settleTournamentButton).toBeDisabled();
    await reserve.fill("0");
    await reserve.blur();
    await expect(settleTournamentButton).toBeEnabled();

    await page.getByTestId("icm-settle-tournament").click();
    await expect(page).toHaveURL(/\/tournaments\/session\?id=/);
    await expect(page.getByTestId("tournament-results-panel")).toBeVisible();
    await expect(
      page.getByTestId("tournament-icm-settlement-summary"),
    ).toContainText("Сделка по ICM");
    await expect(
      page.getByTestId("tournament-icm-settlement-summary"),
    ).toContainText("7 200");

    const resultRows = page.getByTestId("tournament-result-row");
    const annaResult = resultRows.filter({
      has: page.getByText("Анна", { exact: true }),
    });
    const borisResult = resultRows.filter({
      has: page.getByText("Борис", { exact: true }),
    });
    const thirdPlaceResult = resultRows.filter({
      has: page.getByText("Игрок 9", { exact: true }),
    });
    await expect(annaResult).toContainText("ICM");
    await expect(annaResult).toContainText(formatPayout(expectedAnnaPayout));
    await expect(borisResult).toContainText("ICM");
    await expect(borisResult).toContainText(formatPayout(expectedBorisPayout));
    await expect(thirdPlaceResult).toContainText("3 место");
    await expect(thirdPlaceResult).toContainText("1 800");

    await page.reload();
    await expect(page.getByTestId("tournament-results-panel")).toBeVisible();
    await expect(
      page.getByTestId("tournament-icm-settlement-summary"),
    ).toContainText("7 200");
    await expect(
      page
        .getByTestId("tournament-result-row")
        .filter({ has: page.getByText("Анна", { exact: true }) }),
    ).toContainText(formatPayout(expectedAnnaPayout));

    await page.getByTestId("tournament-history-toggle").click();
    const history = page.getByTestId("tournament-event-history");
    const completionEvent = history.locator(
      '[data-event-type="tournament-completed"]',
    );
    const undoCompletionButton = completionEvent.getByRole("button", {
      name: "Отменить завершение турнира",
    });
    await expect(undoCompletionButton).toBeVisible();
    await undoCompletionButton.click();

    const undoDialog = page.getByRole("alertdialog");
    await expect(undoDialog).toContainText("Отменить сделку по ICM");
    await undoDialog
      .getByRole("button", { name: "Отменить завершение" })
      .click();

    await expect(completionEvent).toHaveAttribute("data-undone", "true");
    await expect(
      page.getByTestId("tournament-icm-settlement-summary"),
    ).toHaveCount(0);
    await expect(findRow("Анна")).toContainText("В игре");
    await expect(findRow("Борис")).toContainText("В игре");
    await expect(page.getByTestId("tournament-session-status")).toContainText(
      "На паузе",
    );
    await expect(
      history.locator('[data-event-type="tournament-completion-undone"]'),
    ).toBeVisible();
    await expect(
      history.getByRole("button", { name: "Отменить завершение турнира" }),
    ).toHaveCount(0);

    // The manual completion undo and its compensation event must survive reload.
    await page.reload();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "На паузе",
    );
    await expect(page.getByTestId("tournament-results-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("tournament-icm-settlement-summary"),
    ).toHaveCount(0);
    await expect(findRow("Анна")).toContainText("В игре");
    await expect(findRow("Борис")).toContainText("В игре");
    await expect(page.getByTestId("tournament-session-status")).toContainText(
      "На паузе",
    );
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();

    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(
      restoredHistory.locator('[data-event-type="tournament-completed"]'),
    ).toHaveAttribute("data-undone", "true");
    await expect(
      restoredHistory.locator(
        '[data-event-type="tournament-completion-undone"]',
      ),
    ).toBeVisible();
    await expect(
      restoredHistory.getByRole("button", {
        name: "Отменить завершение турнира",
      }),
    ).toHaveCount(0);
  });

  test("позволяет вручную скорректировать стеки всех игроков перед завершением по ICM", async ({
    page,
  }) => {
    await createTournament(page);

    const sessionId = new URL(page.url()).searchParams.get("id");
    if (!sessionId) throw new Error("ID турнира не найден.");

    await page
      .getByRole("button", { name: "Завершить турнир", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Рассчитать выигрыш по ICM" })
      .click();

    await expect(page).toHaveURL(/\/calculator\?tournamentId=/);
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");

    const firstStack = page.getByRole("spinbutton", {
      name: "Стек игрока 1",
      exact: true,
    });
    const secondStack = page.getByRole("spinbutton", {
      name: "Стек игрока 2",
      exact: true,
    });
    const initialFirstStack = Number(await firstStack.inputValue());
    const initialSecondStack = Number(await secondStack.inputValue());
    expect(initialFirstStack).toBeGreaterThan(500);
    expect(initialSecondStack).toBeGreaterThan(500);

    const firstIcmResult = page
      .locator('tbody [data-testid^="icm-result-"]')
      .first();
    const initialIcmResult = await firstIcmResult.innerText();

    await firstStack.fill(String(initialFirstStack + 500));
    await firstStack.blur();
    await secondStack.fill(String(initialSecondStack - 500));
    await secondStack.blur();

    await expect(firstStack).toHaveValue(String(initialFirstStack + 500));
    await expect(secondStack).toHaveValue(String(initialSecondStack - 500));
    await expect(firstIcmResult).not.toHaveText(initialIcmResult);
    await expect(page.getByTestId("icm-restore-imported-stacks")).toBeVisible();

    await page.getByTestId("icm-restore-imported-stacks").click();
    await expect(firstStack).toHaveValue(String(initialFirstStack));
    await expect(secondStack).toHaveValue(String(initialSecondStack));

    await firstStack.fill(String(initialFirstStack + 500));
    await firstStack.blur();
    await secondStack.fill(String(initialSecondStack - 500));
    await secondStack.blur();

    await expect(page.getByTestId("icm-settlement-block-reason")).toHaveCount(
      0,
    );
    const settleButton = page.getByTestId("icm-settle-tournament");
    await expect(settleButton).toBeEnabled();
    await settleButton.click();

    await expect(page).toHaveURL(/\/tournaments\/session\?id=/);
    await expect(page.getByTestId("tournament-results-panel")).toBeVisible();

    const settlementSnapshot = await page.evaluate((id) => {
      const serialized = localStorage.getItem("raise-up-tournaments");
      if (!serialized) throw new Error("Хранилище турниров не найдено.");
      const persisted = JSON.parse(serialized) as {
        state?: {
          sessions?: Array<{
            id: string;
            status: string;
            participants: Array<{
              id: string;
              currentStack?: number;
            }>;
            icmSettlement?: {
              stacks?: Array<{ participantId: string; stack: number }>;
            };
            events: Array<{
              type: string;
              stackChanges?: Array<{
                participantId: string;
                previousStack: number;
                stack: number;
              }>;
            }>;
          }>;
        };
      };
      const session = persisted.state?.sessions?.find((item) => item.id === id);
      if (!session) throw new Error("Сохранённый турнир не найден.");
      const completionEvent = session.events.at(-1);
      return {
        status: session.status,
        participants: session.participants.map((participant) => ({
          id: participant.id,
          stack: participant.currentStack,
        })),
        stacks: session.icmSettlement?.stacks,
        completionEvent,
      };
    }, sessionId);

    expect(settlementSnapshot.status).toBe("completed");
    expect(
      settlementSnapshot.participants.map((participant) => participant.stack),
    ).toEqual([initialFirstStack + 500, initialSecondStack - 500]);
    expect(settlementSnapshot.stacks?.map((item) => item.stack)).toEqual([
      initialFirstStack + 500,
      initialSecondStack - 500,
    ]);
    expect(settlementSnapshot.completionEvent).toMatchObject({
      type: "tournament-completed",
      stackChanges: [
        {
          previousStack: initialFirstStack,
          stack: initialFirstStack + 500,
        },
        {
          previousStack: initialSecondStack,
          stack: initialSecondStack - 500,
        },
      ],
    });
  });

  test("проходит полный сценарий турнира от регистрации до завершения", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createTournament(page, 3, 3, 1);

    const participants = page.getByTestId("tournament-participants-panel");
    const playerRows = participants.locator("div.divide-y > div");
    const annaRow = playerRows.filter({ hasText: "Анна" }).first();
    const borisRow = playerRows.filter({ hasText: "Борис" }).first();

    await page.getByLabel("Имя нового игрока").fill("Вера");
    await page.getByLabel("Имя нового игрока").press("Enter");
    await expect(participants).toContainText("3 зарегистрировано");
    const veraRow = playerRows.filter({ hasText: "Вера" }).first();
    await expect(veraRow).toContainText("В игре");

    await annaRow.getByRole("button", { name: "+ Ребай" }).click();
    const rebuyDialog = page.getByRole("alertdialog");
    await expect(rebuyDialog).toContainText("Подтвердить ребай?");
    await rebuyDialog.getByRole("button", { name: "Отмена" }).click();
    await expect(annaRow).toContainText("Ребаи: 0 · Аддон: нет");
    await annaRow.getByRole("button", { name: "+ Ребай" }).click();
    await confirmParticipantAction(page, "Записать ребай");
    await expect(annaRow).toContainText("Ребаи: 1 · Аддон: нет");

    await borisRow.getByRole("button", { name: "Выбыл" }).click();
    const eliminateDialog = page.getByRole("alertdialog");
    await expect(eliminateDialog).toContainText("Подтвердить выбытие игрока?");
    await eliminateDialog.getByRole("button", { name: "Отмена" }).click();
    await expect(borisRow).toContainText("В игре");
    await borisRow.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(borisRow).toContainText("Выбыл · 3 место");
    await borisRow.getByRole("button", { name: "Вернуть" }).click();
    const reinstateDialog = page.getByRole("alertdialog");
    await expect(reinstateDialog).toContainText(
      "Места уже выбывших участников будут пересчитаны.",
    );
    await reinstateDialog.getByRole("button", { name: "Отмена" }).click();
    await expect(borisRow).toContainText("Выбыл · 3 место");
    await borisRow.getByRole("button", { name: "Вернуть" }).click();
    await confirmParticipantAction(page, "Вернуть в игру");
    await expect(borisRow).toContainText("В игре");

    // Активный таймер и записи игроков должны пережить перезагрузку страницы.
    await page.reload();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();

    const reloadedParticipants = page.getByTestId(
      "tournament-participants-panel",
    );
    const reloadedRows = reloadedParticipants.locator("div.divide-y > div");
    const reloadedAnna = reloadedRows.filter({ hasText: "Анна" }).first();
    await expect(reloadedParticipants).toContainText("3 зарегистрировано");
    await expect(reloadedAnna).toContainText("Ребаи: 1 · Аддон: нет");

    await page.getByRole("button", { name: "Пауза" }).click();
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Старт" })).toBeVisible();
    await page.getByRole("button", { name: "Старт" }).click();
    await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();

    const currentLevel = page.getByTestId("timer-level");
    const nextLevelButton = page.getByRole("button", {
      name: "Следующий уровень",
    });
    await nextLevelButton.click();
    await expect(currentLevel).toContainText("Уровень 2");
    await expect(page.getByLabel("Имя нового игрока")).toHaveCount(0);

    for (let index = 0; index < 20; index += 1) {
      if ((await currentLevel.textContent())?.includes("Уровень 3")) break;
      await nextLevelButton.click();
    }
    await expect(currentLevel).toContainText("Уровень 3");
    await nextLevelButton.click();
    await expect(currentLevel).toContainText("СЕЙЧАС ПЕРЕРЫВ");

    const addonButton = reloadedParticipants
      .locator("div.divide-y > div")
      .filter({ hasText: "Анна" })
      .getByRole("button", { name: "+ Аддон" });
    await expect(addonButton).toBeVisible();
    await addonButton.click();
    await confirmParticipantAction(page, "Записать аддон");
    await expect(
      reloadedParticipants
        .locator("div.divide-y > div")
        .filter({ hasText: "Анна" }),
    ).toContainText("Ребаи: 1 · Аддон: да");
    await expect(page.getByTestId("tournament-summary-stats")).toContainText(
      "5 000",
    );

    await nextLevelButton.click();
    await expect(currentLevel).toContainText("Уровень 4");
    await expect(page.getByTestId("timer-rebuy-status")).toContainText(
      "РЕБАЕВ НЕТ",
    );
    await expect(page.getByLabel("Имя нового игрока")).toHaveCount(0);

    const tournamentName = (await page.locator("h1").textContent())?.trim();
    if (!tournamentName) throw new Error("У турнира должно быть название.");

    await page
      .getByRole("button", { name: "Завершить турнир", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByRole("button")).toHaveCount(3);
    await page.getByRole("button", { name: "Вернуться в игру" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );

    await page.getByRole("button", { name: "Пауза", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Старт", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Предыдущий уровень" }).click();
    await expect(currentLevel).toContainText("СЕЙЧАС ПЕРЕРЫВ");
    await expect(page.getByTestId("timer-current-blinds")).toHaveText("ОТДЫХ");
    await page.getByRole("button", { name: "Старт", exact: true }).click();

    const lateRegisteredVeraRow = reloadedRows
      .filter({ hasText: "Вера" })
      .first();
    await reloadedAnna
      .getByRole("button", { name: "Выбыл", exact: true })
      .click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await lateRegisteredVeraRow
      .getByRole("button", { name: "Выбыл", exact: true })
      .click();
    const finalEliminationDialog = page.getByRole("alertdialog");
    await expect(finalEliminationDialog).toContainText(
      "Если это последнее выбытие из двух оставшихся игроков, весь стек перейдёт победителю, а турнир завершится автоматически.",
    );
    await finalEliminationDialog
      .getByRole("button", { name: "Подтвердить выбытие" })
      .click();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир завершён",
    );
    await expect(currentLevel).toHaveText("ТУРНИР ЗАВЕРШЁН");
    await expect(page.getByTestId("timer-current-blinds")).toBeHidden();
    await expect(page.getByTestId("timer-clock")).toHaveText("ТУРНИР ЗАВЕРШЁН");
    await expect(page.getByTestId("timer-next-level")).toBeHidden();
    await expect(page.getByTestId("tournament-winner")).toContainText("Борис");

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.getByRole("button", { name: "Режим для телевизора" }).click();
    await expect(page.getByTestId("timer-card")).toHaveAttribute(
      "data-tv-mode",
      "true",
    );
    await expect(page.getByTestId("timer-clock")).toHaveText("ТУРНИР ЗАВЕРШЁН");
    await page.getByRole("button", { name: "Выйти из ТВ-режима" }).click();
    await page.goto("/tournaments");

    const completedTournament = page
      .getByRole("article")
      .filter({ hasText: tournamentName });
    await expect(completedTournament).toContainText("Завершён");
    await expect(completedTournament).toContainText("Игроков: 3");
    await completedTournament.getByRole("link", { name: "Результаты" }).click();

    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир завершён",
    );
    await expect(
      page.getByTestId("tournament-results-panel"),
    ).not.toContainText("Место не определено");
    await expect(
      page.getByRole("button", {
        name: "Завершить турнир",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("tournament-participants-panel").getByRole("button", {
        name: "+ Ребай",
      }),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("tournament-participants-panel").getByRole("button", {
        name: "+ Аддон",
      }),
    ).toHaveCount(0);
  });

  test("автоматически завершает турнир, когда остаётся один игрок", async ({
    page,
  }) => {
    await createTournament(page);

    const participants = page.getByTestId("tournament-participants-panel");
    const participantRows = participants.locator("div.divide-y > div");
    const annaRow = participantRows.filter({ hasText: "Анна" }).first();
    const borisRow = participantRows.filter({ hasText: "Борис" }).first();

    await annaRow.getByRole("button", { name: "Выбыл", exact: true }).click();
    const finalEliminationDialog = page.getByRole("alertdialog");
    await expect(finalEliminationDialog).toContainText(
      "Если это последнее выбытие из двух оставшихся игроков, весь стек перейдёт победителю, а турнир завершится автоматически.",
    );
    await finalEliminationDialog
      .getByRole("button", { name: "Подтвердить выбытие" })
      .click();

    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир завершён",
    );
    await expect(annaRow).toContainText("Выбыл · 2 место");
    await expect(borisRow).toContainText("Победитель · 1 место");
    await expect(page.getByTestId("tournament-winner")).toContainText("Борис");
    await expect(
      page
        .getByTestId("tournament-results-panel")
        .getByTestId("tournament-result-row"),
    ).toHaveCount(2);
    await expect(
      page
        .getByTestId("tournament-results-panel")
        .getByTestId("tournament-result-row")
        .filter({ hasText: "Анна" }),
    ).toContainText("2 место");
    await expect(
      page
        .getByTestId("tournament-results-panel")
        .getByTestId("tournament-result-row")
        .filter({ hasText: "Борис" }),
    ).toContainText("1 место");
    await expect(
      page.getByRole("button", { name: "Завершить турнир", exact: true }),
    ).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("tournament-results-panel")).toBeVisible();
    await expect(page.getByTestId("tournament-winner")).toContainText("Борис");

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("tournament-results-export").click();
    const download = await downloadPromise;
    await expect(page.locator('[data-file-download="true"]')).toHaveAttribute(
      "download",
      /-results\.csv$/,
    );
    // Legacy Chromium may report a generic suggested name; the link attribute above is authoritative.
    expect(download.suggestedFilename()).toMatch(/-results\.csv$|^download$/);

    await page.goto("/tournaments");
    const completedCard = page
      .getByRole("article")
      .filter({ hasText: "Победитель: Борис" });
    await expect(completedCard).toContainText("Призовой фонд: 2 000");
    await completedCard.getByRole("link", { name: "Результаты" }).click();
    await expect(page.getByTestId("tournament-winner")).toContainText("Борис");
  });

  test("отменяет автоматическое завершение и последнее выбытие с восстановлением после reload", async ({
    page,
  }) => {
    await createTournament(page);

    const participants = page.getByTestId("tournament-participants-panel");
    const participantRows = participants.locator("div.divide-y > div");
    const annaRow = participantRows.filter({ hasText: "Анна" }).first();
    const borisRow = participantRows.filter({ hasText: "Борис" }).first();

    await annaRow.getByRole("button", { name: "Выбыл", exact: true }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир завершён",
    );

    // The automatic-completion snapshot must survive a browser hydration cycle.
    await page.reload();
    await expect(page.getByTestId("tournament-results-panel")).toBeVisible();
    await page.getByTestId("tournament-history-toggle").click();

    const history = page.getByTestId("tournament-event-history");
    const eliminationEvent = history.locator(
      '[data-event-type="participant-eliminated"]',
    );
    const completionEvent = history.locator(
      '[data-event-type="tournament-completed"]',
    );
    const undoButton = completionEvent.getByRole("button", {
      name: "Отменить завершение турнира",
    });
    await expect(undoButton).toBeVisible();
    await undoButton.click();

    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toContainText(
      "Отменить последнее выбытие и автоматическое завершение турнира?",
    );
    await confirmation
      .getByRole("button", { name: "Отменить завершение" })
      .click();

    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );
    await expect(annaRow).toContainText("В игре");
    await expect(borisRow).toContainText("В игре");
    await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();
    await expect(completionEvent).toHaveAttribute("data-undone", "true");
    await expect(eliminationEvent).toHaveAttribute("data-undone", "true");

    // Compensating events must also survive hydration and remain linked to both
    // the automatic completion and the final elimination.
    await page.reload();
    await expect(page.getByTestId("tournament-page-header")).toContainText(
      "Турнир идёт",
    );
    await page.getByTestId("tournament-history-toggle").click();
    const restoredHistory = page.getByTestId("tournament-event-history");
    await expect(
      restoredHistory.locator('[data-event-type="tournament-completed"]'),
    ).toHaveAttribute("data-undone", "true");
    await expect(
      restoredHistory.locator('[data-event-type="participant-eliminated"]'),
    ).toHaveAttribute("data-undone", "true");
    await expect(
      restoredHistory.locator(
        '[data-event-type="tournament-completion-undone"]',
      ),
    ).toBeVisible();
    await expect(
      restoredHistory.locator(
        '[data-event-type="participant-elimination-undone"]',
      ),
    ).toBeVisible();
  });

  test("не показывает валюту в настройке и управлении новым турниром", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await expect(page.getByText("Валюта", { exact: true })).toHaveCount(0);
    await createTournament(page);
    await expect(page.getByText("₽", { exact: true })).toHaveCount(0);
    await expect(
      page.getByTestId("tournament-management-sidebar"),
    ).toBeVisible();
  });
  test("сохраняет уникальные места после возвращения выбывшего игрока", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createTournament(page, undefined, undefined, undefined, 2);

    const participants = page.getByTestId("tournament-participants-panel");
    const findParticipant = (name: string) =>
      participants
        .getByTestId("tournament-participant-row")
        .filter({ has: page.getByText(name, { exact: true }) });
    const anna = findParticipant("Анна");
    const boris = findParticipant("Борис");
    const thirdPlayer = findParticipant("Игрок 3");
    const fourthPlayer = findParticipant("Игрок 4");

    await anna.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(anna).toContainText("Выбыл · 4 место");

    await boris.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(boris).toContainText("Выбыл · 3 место");

    await anna.getByRole("button", { name: "Вернуть" }).click();
    await confirmParticipantAction(page, "Вернуть в игру");
    await expect(anna).toContainText("В игре");
    await expect(boris).toContainText("Выбыл · 4 место");

    await thirdPlayer.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(thirdPlayer).toContainText("Выбыл · 3 место");

    await anna.getByRole("button", { name: "Выбыл" }).click();
    await confirmParticipantAction(page, "Подтвердить выбытие");
    await expect(anna).toContainText("Выбыл · 2 место");
    await expect(fourthPlayer).toContainText("Победитель · 1 место");

    const resultRows = page.getByTestId("tournament-result-row");
    await expect(resultRows).toHaveCount(4);
    const findResult = (name: string) =>
      resultRows.filter({ has: page.getByText(name, { exact: true }) });
    await expect(findResult("Игрок 4")).toContainText("1 место");
    await expect(findResult("Анна")).toContainText("2 место");
    await expect(findResult("Игрок 3")).toContainText("3 место");
    await expect(findResult("Борис")).toContainText("4 место");

    await page.reload();
    await expect(page.getByTestId("tournament-results-panel")).toBeVisible();
    await expect(resultRows).toHaveCount(4);
    await expect(findResult("Анна")).toContainText("2 место");
    await expect(findResult("Борис")).toContainText("4 место");
  });
});
