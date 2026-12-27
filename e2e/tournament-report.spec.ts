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
    const session = persisted.state?.sessions?.find((item) => item.id === id);
    if (!session) throw new Error("Сессия для отчёта не найдена.");

    const occurredAt =
      Math.max(Date.now(), ...session.events.map((event) => event.occurredAt)) +
      1;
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
  const appPauseEvent = history.locator('[data-event-type="timer-paused"]');
  await expect(appPauseEvent).toContainText("Тестовый организатор");
  await expect(appPauseEvent).toContainText("Источник: Приложение");

  const remoteResumeEvent = history.locator(
    '[data-event-type="timer-resumed"]',
  );
  await expect(remoteResumeEvent).toContainText("Оператор мобильного пульта");
  await expect(remoteResumeEvent).toContainText("Источник: Мобильный пульт");
  await expect(remoteResumeEvent).toContainText("iPhone · Safari");
  await expect(remoteResumeEvent).toContainText("ID: remote-iphon");
  await expect(history).toContainText("Борис");
  await expect(history).toContainText(/10\s?000 → 9\s?000/);
  await expect(page.getByTestId("tournament-report-print")).toBeVisible();

  await page.getByTestId("tournament-report-print").click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-print-requested",
    "true",
  );
});

test("включает полные финансовые результаты и хронологию в PDF-отчёт", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printRequested = "true";
    };
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/tournaments/new");
  await page.getByLabel("Название турнира").fill("Полный отчёт · ICM");

  const addPlayer = page.getByRole("button", { name: /Добавить игрока/ });
  for (const name of ["Анна", "Борис", "Вера"]) {
    await page.getByLabel("Имя нового игрока").fill(name);
    await addPlayer.click();
  }

  await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
  await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();
  await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
  await page.getByRole("button", { name: /Далее: Проверка/ }).click();
  await page.getByRole("button", { name: "Начать турнир" }).click();
  await expect(page.getByTestId("timer-card")).toBeVisible();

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
          name: string;
          status: string;
          createdAt: number;
          updatedAt: number;
          startedAt: number | null;
          completedAt: number | null;
          settings: {
            buyIn: { price: number; startingStack: number };
            rebuy: {
              enabled: boolean;
              price: number;
              chips: number;
              availableThroughLevel: number | null;
              maxPerPlayer: number | null;
            };
            addon: {
              enabled: boolean;
              price: number;
              chips: number;
              availableDuringBreakAfterLevel: number | null;
            };
            payouts: {
              rows: Array<{ place: number; percentage: number }>;
            };
          };
          participants: Array<{
            id: string;
            name: string;
            status: "active" | "eliminated";
            entries: Array<{
              id: string;
              kind: "buy-in" | "rebuy" | "addon";
              amount: number;
              chips: number;
              levelNumber: number | null;
              createdAt: number;
            }>;
            currentStack?: number;
            registeredAt: number;
            eliminatedAtLevel: number | null;
            finishPlace: number | null;
          }>;
          timer: {
            currentRowIndex: number;
            secondsRemaining: number;
            isPaused: boolean;
            updatedAt: number;
          };
          events: Array<Record<string, unknown>>;
          icmSettlement?: unknown;
        }>;
      };
    };
    const session = persisted.state?.sessions?.find((item) => item.id === id);
    if (session?.participants.length !== 3) {
      throw new Error("Турнир с тремя участниками не найден.");
    }

    const anna = session.participants[0];
    const boris = session.participants[1];
    const vera = session.participants[2];
    if (!anna || !boris || !vera) {
      throw new Error("Не удалось получить всех участников тестового турнира.");
    }

    const baseTime = Date.now() - 60 * 60 * 1000;
    const minute = 60 * 1000;
    const makeEntry = (
      entryId: string,
      kind: "buy-in" | "rebuy" | "addon",
      amount: number,
      chips: number,
      levelNumber: number | null,
      createdAt: number,
    ) => ({
      id: entryId,
      kind,
      amount,
      chips,
      levelNumber,
      createdAt,
    });
    const annaBuyIn = makeEntry(
      "report-entry-anna-buy-in",
      "buy-in",
      100,
      10_000,
      null,
      baseTime,
    );
    const annaRebuy = makeEntry(
      "report-entry-anna-rebuy",
      "rebuy",
      50,
      10_000,
      1,
      baseTime + 4 * minute,
    );
    const annaAddon = makeEntry(
      "report-entry-anna-addon",
      "addon",
      50,
      5_000,
      2,
      baseTime + 5 * minute,
    );
    const borisBuyIn = makeEntry(
      "report-entry-boris-buy-in",
      "buy-in",
      100,
      10_000,
      null,
      baseTime + minute,
    );
    const veraBuyIn = makeEntry(
      "report-entry-vera-buy-in",
      "buy-in",
      100,
      10_000,
      null,
      baseTime + 2 * minute,
    );

    anna.entries = [annaBuyIn, annaRebuy, annaAddon];
    anna.status = "active";
    anna.currentStack = 30_000;
    anna.registeredAt = annaBuyIn.createdAt;
    anna.eliminatedAtLevel = null;
    anna.finishPlace = null;

    boris.entries = [borisBuyIn];
    boris.status = "active";
    boris.currentStack = 15_000;
    boris.registeredAt = borisBuyIn.createdAt;
    boris.eliminatedAtLevel = null;
    boris.finishPlace = null;

    vera.entries = [veraBuyIn];
    vera.status = "eliminated";
    vera.currentStack = 0;
    vera.registeredAt = veraBuyIn.createdAt;
    vera.eliminatedAtLevel = 3;
    vera.finishPlace = 3;

    session.name = "Полный отчёт · ICM";
    session.status = "completed";
    session.createdAt = baseTime;
    session.startedAt = baseTime + 3 * minute;
    session.completedAt = baseTime + 9 * minute;
    session.updatedAt = session.completedAt;
    session.settings.buyIn = { price: 100, startingStack: 10_000 };
    session.settings.rebuy = {
      ...session.settings.rebuy,
      enabled: true,
      price: 50,
      chips: 10_000,
      availableThroughLevel: 3,
      maxPerPlayer: 1,
    };
    session.settings.addon = {
      ...session.settings.addon,
      enabled: true,
      price: 50,
      chips: 5_000,
      availableDuringBreakAfterLevel: 2,
    };
    session.settings.payouts.rows = [
      { place: 1, percentage: 60 },
      { place: 2, percentage: 30 },
      { place: 3, percentage: 10 },
    ];
    session.timer = {
      currentRowIndex: 2,
      secondsRemaining: 1_200,
      isPaused: true,
      updatedAt: session.completedAt,
    };
    session.icmSettlement = {
      type: "icm",
      settledAt: session.completedAt,
      totalPayout: 360,
      payouts: [
        { participantId: anna.id, amount: 245 },
        { participantId: boris.id, amount: 115 },
      ],
      stacks: [
        { participantId: anna.id, stack: 30_000 },
        { participantId: boris.id, stack: 15_000 },
      ],
    };

    const appActor = {
      source: "app",
      actorName: "Организатор отчёта",
      deviceId: "manager-mac-report-001",
      deviceLabel: "Mac · Chrome",
    };
    const remoteActor = {
      source: "remote",
      actorName: "Оператор мобильного пульта",
      deviceId: "remote-iphone-report-001",
      deviceLabel: "iPhone · Safari",
    };
    const registrationEvent = (
      eventId: string,
      participant: (typeof session.participants)[number],
      entry: (typeof participant.entries)[number],
      occurredAt: number,
    ) => ({
      id: eventId,
      type: "participant-registered",
      occurredAt,
      actor: appActor,
      participantId: participant.id,
      participantName: participant.name,
      entryId: entry.id,
      registrationSource: "draft",
      amount: entry.amount,
      chips: entry.chips,
    });

    session.events = [
      registrationEvent(
        "report-event-registration-anna",
        anna,
        annaBuyIn,
        baseTime,
      ),
      registrationEvent(
        "report-event-registration-boris",
        boris,
        borisBuyIn,
        baseTime + minute,
      ),
      registrationEvent(
        "report-event-registration-vera",
        vera,
        veraBuyIn,
        baseTime + 2 * minute,
      ),
      {
        id: "report-event-started",
        type: "tournament-started",
        occurredAt: baseTime + 3 * minute,
        actor: appActor,
      },
      {
        id: "report-event-rebuy",
        type: "rebuy-purchased",
        occurredAt: annaRebuy.createdAt,
        actor: appActor,
        participantId: anna.id,
        participantName: anna.name,
        entryId: annaRebuy.id,
        levelNumber: 1,
        amount: annaRebuy.amount,
        chips: annaRebuy.chips,
      },
      {
        id: "report-event-addon",
        type: "addon-purchased",
        occurredAt: annaAddon.createdAt,
        actor: remoteActor,
        participantId: anna.id,
        participantName: anna.name,
        entryId: annaAddon.id,
        levelNumber: 2,
        amount: annaAddon.amount,
        chips: annaAddon.chips,
      },
      {
        id: "report-event-stack-adjustment",
        type: "participant-stack-updated",
        occurredAt: baseTime + 6 * minute,
        actor: appActor,
        participantId: anna.id,
        participantName: anna.name,
        previousStack: 25_000,
        stack: 23_000,
        stackChanges: [
          {
            participantId: anna.id,
            participantName: anna.name,
            previousStack: 25_000,
            stack: 23_000,
          },
          {
            participantId: boris.id,
            participantName: boris.name,
            previousStack: 10_000,
            stack: 12_000,
          },
        ],
      },
      {
        id: "report-event-stack-adjustment-undone",
        type: "participant-stack-updated",
        occurredAt: baseTime + 7 * minute,
        actor: appActor,
        participantId: anna.id,
        participantName: anna.name,
        previousStack: 23_000,
        stack: 25_000,
        stackChanges: [
          {
            participantId: anna.id,
            participantName: anna.name,
            previousStack: 23_000,
            stack: 25_000,
          },
          {
            participantId: boris.id,
            participantName: boris.name,
            previousStack: 12_000,
            stack: 10_000,
          },
        ],
        undoesEventId: "report-event-stack-adjustment",
      },
      {
        id: "report-event-vera-eliminated",
        type: "participant-eliminated",
        occurredAt: baseTime + 8 * minute,
        actor: appActor,
        participantId: vera.id,
        participantName: vera.name,
        levelNumber: 3,
        finishPlace: 3,
        stackChanges: [
          {
            participantId: anna.id,
            participantName: anna.name,
            previousStack: 25_000,
            stack: 30_000,
          },
          {
            participantId: boris.id,
            participantName: boris.name,
            previousStack: 10_000,
            stack: 15_000,
          },
          {
            participantId: vera.id,
            participantName: vera.name,
            previousStack: 10_000,
            stack: 0,
          },
        ],
      },
      {
        id: "report-event-completed",
        type: "tournament-completed",
        occurredAt: session.completedAt,
        actor: appActor,
        method: "icm",
      },
    ];

    window.localStorage.setItem(storageKey, JSON.stringify(persisted));
  }, sessionId);

  await page.reload();
  await page.getByTestId("tournament-report-link").click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/tournaments/report" && url.searchParams.has("id"),
  );

  const report = page.getByTestId("tournament-report-page");
  await expect(
    report.getByRole("heading", { name: "Отчёт турнира" }),
  ).toBeVisible();
  await expect(report).toContainText("Полный отчёт · ICM");
  await expect(report).toContainText("Завершён");
  await expect(report).toContainText("Создан");
  await expect(report).toContainText("Запущен");
  await expect(report).toContainText("Завершён");
  await expect(report).toContainText("ID турнира");

  const summary = report
    .getByRole("heading", { name: "Сводка турнира" })
    .locator("xpath=ancestor::section[1]");
  await expect(summary).toContainText("3");
  await expect(summary).toContainText("400,00");
  await expect(summary).toContainText("45 000");
  await expect(summary).toContainText("Продолжительность");
  await expect(summary).toContainText("6 мин.");
  await expect(summary).toContainText("Завершён на уровне");
  await expect(summary).toContainText("Уровень 3");

  const participants = page.getByTestId("tournament-report-participants");
  const participantRows = participants.locator("tbody tr");
  const annaRow = participantRows.filter({ hasText: "Анна" });
  const borisRow = participantRows.filter({ hasText: "Борис" });
  const veraRow = participantRows.filter({ hasText: "Вера" });
  await expect(annaRow).toContainText("ICM");
  await expect(annaRow).toContainText("30 000");
  await expect(annaRow).toContainText("1");
  await expect(annaRow).toContainText("245,00");
  await expect(annaRow).toContainText("+45,00");
  await expect(borisRow).toContainText("15 000");
  await expect(borisRow).toContainText("115,00");
  await expect(borisRow).toContainText("+15,00");
  await expect(veraRow).toContainText("3");
  await expect(veraRow).toContainText("Выбыл");
  await expect(veraRow).toContainText("40,00");
  await expect(veraRow).toContainText("-60,00");

  const ledger = page.getByTestId("tournament-report-financial-ledger");
  await expect(
    ledger.getByRole("heading", { name: "Финансовый журнал" }),
  ).toBeVisible();
  await expect(ledger.locator("tbody tr")).toHaveCount(5);
  await expect(ledger).toContainText("Бай-ин");
  await expect(ledger).toContainText("Ребай");
  await expect(ledger).toContainText("Аддон");
  await expect(ledger).toContainText("Анна");
  await expect(ledger).toContainText("Борис");
  await expect(ledger).toContainText("Вера");
  await expect(ledger).toContainText("Итого");
  await expect(ledger).toContainText("400,00");
  await expect(ledger).toContainText("45 000");

  const structure = report
    .getByRole("heading", { name: "Структура турнира" })
    .locator("xpath=ancestor::section[1]");
  await expect(structure).toContainText("Малый блайнд");
  await expect(structure).toContainText("Большой блайнд");
  await expect(structure).toContainText("Анте");
  await expect(structure).toContainText("Длительность");
  await expect(structure).toContainText("Статус");

  const blindProgressRows = structure.getByTestId(
    "tournament-report-blind-row",
  );
  await expect(blindProgressRows.nth(0)).toHaveAttribute(
    "data-blind-status",
    "played",
  );
  await expect(blindProgressRows.nth(0)).toContainText("Сыгран");
  await expect(blindProgressRows.nth(1)).toHaveAttribute(
    "data-blind-status",
    "played",
  );
  await expect(blindProgressRows.nth(2)).toHaveAttribute(
    "data-blind-status",
    "completion",
  );
  await expect(blindProgressRows.nth(2)).toContainText(
    "Завершение турнира",
  );
  await expect(blindProgressRows.nth(3)).toHaveAttribute(
    "data-blind-status",
    "not-reached",
  );
  await expect(blindProgressRows.nth(3)).toContainText("Не достигнут");

  await expect(structure).toContainText("Сетка выплат");
  await expect(structure).toContainText("60%");
  await expect(structure).toContainText("30%");
  await expect(structure).toContainText("10%");

  const icm = report
    .getByRole("heading", { name: "Сделка по ICM" })
    .locator("xpath=ancestor::section[1]");
  await expect(icm).toContainText("360,00");
  await expect(icm).toContainText("30 000");
  await expect(icm).toContainText("15 000");
  await expect(icm).toContainText("245,00");
  await expect(icm).toContainText("115,00");

  const history = page.getByTestId("tournament-report-operation-history");
  const eventRows = history.getByTestId("tournament-report-event");
  await expect(eventRows).toHaveCount(10);
  const eventTypes = await eventRows.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-event-type")),
  );
  expect(eventTypes).toEqual([
    "participant-registered",
    "participant-registered",
    "participant-registered",
    "tournament-started",
    "rebuy-purchased",
    "addon-purchased",
    "participant-stack-updated",
    "participant-stack-updated",
    "participant-eliminated",
    "tournament-completed",
  ]);

  const remoteAddonEvent = eventRows.nth(5);
  await expect(remoteAddonEvent).toContainText("Покупка аддона");
  await expect(remoteAddonEvent).toContainText("Оператор мобильного пульта");
  await expect(remoteAddonEvent).toContainText("Источник: Мобильный пульт");
  await expect(remoteAddonEvent).toContainText("iPhone · Safari");
  await expect(remoteAddonEvent).toContainText("ID: remote-iphon");

  const originalStackEvent = eventRows.nth(6);
  await expect(originalStackEvent).toContainText("25 000");
  await expect(originalStackEvent).toContainText("23 000");
  await expect(originalStackEvent).toContainText(
    "Отменено компенсирующей записью",
  );
  const undoStackEvent = eventRows.nth(7);
  await expect(undoStackEvent).toContainText("Отмена изменения стека");
  await expect(undoStackEvent).toContainText("Компенсирующая запись");
  await expect(undoStackEvent).toContainText("report-event-stack-adjustment");
  const eliminationEvent = eventRows.nth(8);
  await expect(eliminationEvent).toContainText("Выбытие игрока");
  await expect(eliminationEvent).toContainText("распределение стеков");
  await expect(eliminationEvent).toContainText("Вера");
  await expect(eliminationEvent).toContainText("0");
  await expect(eventRows.nth(9)).toContainText("по соглашению ICM");

  await page.getByTestId("tournament-report-print").click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-print-requested",
    "true",
  );

  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("tournament-report-print")).toBeHidden();
  await expect(
    report.getByTestId("tournament-report-participants"),
  ).toBeVisible();
  await expect(ledger).toBeVisible();
  await expect(structure).toBeVisible();
  await expect(icm).toBeVisible();
  await expect(history).toBeVisible();

  const printStyles = await report.evaluate((element) => ({
    pageBackground: getComputedStyle(element).backgroundColor,
    controlsDisplay: getComputedStyle(
      element.querySelector(".tournament-report-screen-only") as HTMLElement,
    ).display,
    cardBackground: getComputedStyle(
      element.querySelector(".report-card") as HTMLElement,
    ).backgroundColor,
  }));
  expect(printStyles.pageBackground).toBe("rgb(255, 255, 255)");
  expect(printStyles.controlsDisplay).toBe("none");
  expect(printStyles.cardBackground).toBe("rgb(255, 255, 255)");
});
