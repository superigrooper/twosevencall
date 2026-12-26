import { expect, test } from "@playwright/test";

test("формирует полный печатный отчёт турнира с журналами и историей операций", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printRequested = "true";
    };
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/tournaments/new");

  const addPlayer = page.getByRole("button", { name: /Добавить игрока/ });
  await page.getByLabel("Имя нового игрока").fill("Анна");
  await addPlayer.click();
  await page.getByLabel("Имя нового игрока").fill("Борис");
  await addPlayer.click();

  await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
  await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();
  await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
  await page.getByRole("button", { name: /Далее: Проверка/ }).click();
  await page.getByRole("button", { name: "Начать турнир" }).click();
  await page.getByLabel("Имя оператора").fill("Тестовый организатор");

  const annaRow = page
    .getByTestId("tournament-participant-row")
    .filter({ hasText: "Анна" });
  await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
  await page
    .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
    .fill("11000");
  await annaRow.getByRole("button", { name: "Сохранить стек" }).click();

  await page.getByTestId("tournament-report-link").click();
  await expect(page).toHaveURL(/\/tournaments\/report\?id=/);
  await expect(
    page.getByRole("heading", { name: "Отчёт турнира", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByTestId("tournament-report-participants"),
  ).toContainText("Анна");
  await expect(
    page.getByTestId("tournament-report-financial-ledger"),
  ).toContainText("Бай-ин");
  const history = page.getByTestId("tournament-report-operation-history");
  await expect(history).toContainText("Турнир запущен");
  await expect(history).toContainText("Изменён стек игрока");
  await expect(history).toContainText("Тестовый организатор");
  await expect(history).toContainText("Источник: Приложение");
  await expect(
    history.getByTestId("tournament-report-event-attribution").first(),
  ).toContainText("Устройство:");
  await expect(history).toContainText("Борис");
  await expect(history).toContainText(/10\s?000 → 9\s?000/);
  await expect(page.getByTestId("tournament-report-print")).toBeVisible();

  await page.getByTestId("tournament-report-print").click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-print-requested",
    "true",
  );
});
