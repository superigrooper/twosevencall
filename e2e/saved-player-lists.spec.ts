import { expect, type Page, test } from "@playwright/test";

test.describe("Сохранённые списки игроков", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => {
      localStorage.removeItem("raise-up-tournaments");
      localStorage.removeItem("raise-up-saved-player-lists-v1");
    });
  });

  async function addPlayer(page: Page, name: string) {
    await page.getByLabel("Имя нового игрока").fill(name);
    await page.getByRole("button", { name: "+ Добавить игрока" }).click();
  }

  test("сохраняет состав и загружает его в новый черновик турнира", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await addPlayer(page, "Анна");
    await addPlayer(page, "Борис");

    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("Пятничная игра");
    await page
      .getByRole("button", { name: "Сохранить список", exact: true })
      .click();

    const savedCard = page.getByTestId("saved-player-list-card");
    await expect(savedCard).toHaveCount(1);
    await expect(savedCard).toContainText("Пятничная игра");
    await expect(savedCard).toContainText("Анна · Борис");

    await page.goto("/tournaments/new");
    await addPlayer(page, "Вера");
    const loadListButton = page.getByRole("button", {
      name: "Загрузить «Пятничная игра»",
    });
    await loadListButton.click();
    const replaceDialog = page.getByRole("alertdialog");
    await expect(replaceDialog).toContainText("Заменить текущий состав");
    await replaceDialog.getByRole("button", { name: "Отмена" }).click();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Вера");

    await loadListButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Заменить состав" })
      .click();

    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");
    await expect(page.getByLabel("Имя игрока 2")).toHaveValue("Борис");
    await expect(
      page.getByText(
        "Загружен список «Пятничная игра». Текущий состав заменён.",
      ),
    ).toBeVisible();
  });

  test("подтверждает удаление участника из черновика турнира", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await addPlayer(page, "Анна");

    await page.getByRole("button", { name: "Удалить игрока Анна" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Удалить игрока «Анна» из турнира?");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(page.getByLabel("Имя игрока 1")).toHaveValue("Анна");

    await page.getByRole("button", { name: "Удалить игрока Анна" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Удалить игрока" })
      .click();
    await expect(page.getByLabel("Имя игрока 1")).toHaveCount(0);
  });


  test("подтверждает перезапись сохранённого состава и сохраняет старую версию при отмене", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await addPlayer(page, "Анна");
    await addPlayer(page, "Борис");

    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("Пятничная игра");
    await page
      .getByRole("button", { name: "Сохранить список", exact: true })
      .click();

    await page.getByLabel("Имя игрока 2").fill("Вера");
    const updateButton = page.getByRole("button", {
      name: "Обновить список",
      exact: true,
    });
    await updateButton.click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Прежняя версия списка будет потеряна.");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(page.getByTestId("saved-player-list-card")).toContainText(
      "Анна · Борис",
    );

    await updateButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Обновить список" })
      .click();
    await expect(page.getByTestId("saved-player-list-card")).toContainText(
      "Анна · Вера",
    );
  });


  test("подтверждает перезапись списка при сохранении под существующим названием", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await addPlayer(page, "Анна");
    await addPlayer(page, "Борис");

    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("Пятничная игра");
    await page
      .getByRole("button", { name: "Сохранить список", exact: true })
      .click();

    await page.getByLabel("Имя игрока 2").fill("Вера");
    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("пятничная игра");
    const saveButton = page.getByRole("button", {
      name: "Сохранить список",
      exact: true,
    });

    await saveButton.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText(
      "Перезаписать сохранённый список «пятничная игра»?",
    );
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(page.getByTestId("saved-player-list-card")).toContainText(
      "Анна · Борис",
    );

    await saveButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Перезаписать список" })
      .click();
    await expect(page.getByTestId("saved-player-list-card")).toContainText(
      "Анна · Вера",
    );
    await expect(page.getByTestId("saved-player-list-card")).toHaveCount(1);
  });

  test("контраст действий в тёмной теме", async ({ page }) => {
    await page.goto("/tournaments/new");
    await page.getByRole("button", { name: "Темно: темная тема" }).click();

    const addPlayerButton = page.getByRole("button", {
      name: /Добавить игрока/,
    });
    await expect(addPlayerButton).toHaveCSS("color", "rgb(203, 213, 225)");
    await expect(addPlayerButton).toHaveCSS(
      "background-color",
      "rgb(39, 52, 73)",
    );
    await page.getByLabel("Имя нового игрока").fill("Анна");
    await expect(addPlayerButton).toHaveCSS("color", "rgb(17, 24, 39)");
    await expect(addPlayerButton).toHaveCSS(
      "background-color",
      "rgb(134, 170, 168)",
    );
    await addPlayerButton.click();

    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("Контроль контраста");

    const saveListButton = page.getByRole("button", {
      name: "Сохранить список",
      exact: true,
    });
    await expect(saveListButton).toHaveCSS("color", "rgb(17, 24, 39)");
    await saveListButton.click();

    const loadListButton = page.getByRole("button", {
      name: "Загрузить «Контроль контраста»",
    });
    await expect(loadListButton).toHaveCSS("color", "rgb(17, 24, 39)");
    await expect(loadListButton).toHaveCSS(
      "background-color",
      "rgb(134, 170, 168)",
    );

    const deleteListButton = page.getByRole("button", {
      name: "Удалить «Контроль контраста»",
    });
    await expect(deleteListButton).toHaveCSS("color", "rgb(253, 164, 175)");

    const backLink = page.getByRole("link", { name: /К списку турниров/ });
    await backLink.hover();
    await expect(backLink).toHaveCSS("color", "rgb(134, 170, 168)");
  });

  test("позволяет переименовать, отредактировать и удалить сохранённый состав", async ({
    page,
  }) => {
    await page.goto("/tournaments/new");
    await addPlayer(page, "Анна");
    await addPlayer(page, "Борис");

    await page
      .getByRole("button", { name: "Сохранить список игроков" })
      .click();
    await page.getByLabel("Название списка игроков").fill("Пятничная игра");
    await page
      .getByRole("button", { name: "Сохранить список", exact: true })
      .click();

    await page
      .getByRole("button", { name: "Редактировать «Пятничная игра»" })
      .click();
    await page
      .getByLabel("Название списка игроков для редактирования")
      .fill("Вечер пятницы");
    await page.getByLabel("Имя игрока в списке 1").fill("Анна Маркова");
    await page.getByRole("button", { name: "Сохранить изменения" }).click();

    const savedCard = page.getByTestId("saved-player-list-card");
    await expect(savedCard).toContainText("Вечер пятницы");
    await expect(savedCard).toContainText("Анна Маркова · Борис");

    await page.getByRole("button", { name: "Удалить «Вечер пятницы»" }).click();
    const dialog = page.getByRole("dialog", {
      name: "Удалить список «Вечер пятницы»?",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Удалить" }).click();
    await expect(page.getByTestId("saved-player-list-card")).toHaveCount(0);
  });
  test("создаёт recovery-копию перед очисткой частично повреждённого списка", async ({
    page,
  }) => {
    const rawValue = JSON.stringify([
      {
        id: "valid-list",
        name: "Пятничная игра",
        players: [{ id: "player-1", name: "Анна" }],
        updatedAt: 123,
      },
      {
        id: "damaged-list",
        name: "Повреждённый список",
        players: [{ name: 7 }],
      },
    ]);
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key: "raise-up-saved-player-lists-v1",
      value: rawValue,
    });

    await page.goto("/tournaments/new");

    await expect(page.getByTestId("saved-player-list-card")).toHaveCount(1);
    await expect(page.getByTestId("saved-player-list-card")).toContainText(
      "Пятничная игра",
    );
    await expect(page.getByTestId("saved-player-lists-readonly")).toHaveCount(
      0,
    );

    const recovered = await page.evaluate(() => {
      const storageKey = "raise-up-saved-player-lists-v1";
      const recoveryEntries = Object.keys(localStorage)
        .filter((key) => key.startsWith("twosevencall:recovery:"))
        .map((key) => localStorage.getItem(key));
      return {
        savedLists: localStorage.getItem(storageKey),
        recoveryEntries,
      };
    });

    expect(recovered.recoveryEntries).toContain(rawValue);
    expect(JSON.parse(recovered.savedLists ?? "null")).toMatchObject([
      {
        id: "valid-list",
        name: "Пятничная игра",
        players: [{ id: "player-1", name: "Анна" }],
        updatedAt: 123,
      },
    ]);
  });

  test("не перезаписывает повреждённый список, если recovery-копию создать нельзя", async ({
    page,
  }) => {
    const rawValue = "{broken-json";
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key: "raise-up-saved-player-lists-v1",
      value: rawValue,
    });
    await page.addInitScript(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("twosevencall:recovery:")) {
          throw new Error("storage quota exceeded");
        }
        originalSetItem.call(this, key, value);
      };
    });

    await page.goto("/tournaments/new");

    await expect(page.getByTestId("saved-player-lists-readonly")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Сохранить список игроков" }),
    ).toBeDisabled();

    const persisted = await page.evaluate(() => ({
      value: localStorage.getItem("raise-up-saved-player-lists-v1"),
      recoveryKeys: Object.keys(localStorage).filter((key) =>
        key.startsWith("twosevencall:recovery:"),
      ),
    }));
    expect(persisted.value).toBe(rawValue);
    expect(persisted.recoveryKeys).toHaveLength(0);
  });
});
