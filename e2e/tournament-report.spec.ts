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

  // Record an app action, then a matching remote-device action in the same
  // persisted event history, just as a pause on the manager is followed by a
  // resume from the mobile remote.
  await page.getByRole("button", { name: "Пауза" }).click();
  const sessionId = new URL(page.url()).searchParams.get("id");
  expect(sessionId).toBeTruthy();

  await page.evaluate((id) => {
    const storageKey = "raise-up-tournaments";
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) throw new Error("Сохранённое состояние турнира не найдено.");

    const persisted = JSON.parse(raw) as {
      state?: {
        sessions?: Array<{
          id: string;
          events: Array<{
            id: string;
            type: string;
            occurredAt: number;
            [key: string]: unknown;
          }>;
          timer: {
            currentRowIndex: number;
            secondsRemaining: number;
            isPaused: boolean;
            updatedAt: number;
          };
        }>;
      };
    };
    const session = persisted.state?.sessions?.find(
      (item) => item.id === id,
    );
    if (!session) throw new Error("Сессия для отчёта не найдена.");

    const occurredAt =
      Math.max(
        Date.now(),
        ...session.events.map((event) => event.occurredAt),
      ) + 1;
    session.events.push({
      id: "e2e-remote-resume-report",
      type: "timer-resumed",
      occurredAt,
      source: "remote",
      rowIndex: session.timer.currentRowIndex,
      secondsRemaining: session.timer.secondsRemaining,
      actor: {
        source: "remote",
        actorName: "Оператор мобильного пульта",
        deviceId: "remote-iphone-device-001",
        deviceLabel: "iPhone · Safari",
      },
    });
    session.timer = {
      ...session.timer,
      isPaused: false,
      updatedAt: occurredAt,
    };

    window.localStorage.setItem(storageKey, JSON.stringify(persisted));
  }, sessionId);

  await page.reload();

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
  const appPauseEvent = history.locator(
    '[data-event-type="timer-paused"]',
  );
  await expect(appPauseEvent).toContainText("Тестовый организатор");
  await expect(appPauseEvent).toContainText("Источник: Приложение");

  const remoteResumeEvent = history.locator(
    '[data-event-type="timer-resumed"]',
  );
  await expect(remoteResumeEvent).toContainText("Оператор мобильного пульта");
  await expect(remoteResumeEvent).toContainText(
    "Источник: Мобильный пульт",
  );
  await expect(remoteResumeEvent).toContainText("iPhone · Safari");
  await expect(remoteResumeEvent).toContainText("ID: remote-iphone");
  await expect(history).toContainText("Борис");
  await expect(history).toContainText(/10\s?000 → 9\s?000/);
  await expect(page.getByTestId("tournament-report-print")).toBeVisible();

  await page.getByTestId("tournament-report-print").click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-print-requested",
    "true",
  );
});
