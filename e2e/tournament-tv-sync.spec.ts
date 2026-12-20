import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const STREAM_ID = "S".repeat(32);
const VIEWER_TOKEN = "V".repeat(43);
const PUBLISHER_LEASE_TOKEN = "L".repeat(43);
const STREAM_PATH = "/api/tournament-tv/streams";

interface SnapshotPayload {
  schemaVersion: 1;
  capturedAt: number;
  tournament: { name: string; status: "running" };
  timer: { isPaused: boolean; remainingSecondsAtCapture: number };
  currentLevel: unknown;
  nextLevel: unknown;
  participants: Array<{
    id: string;
    displayName: string;
    status: "active" | "eliminated";
    stack: number | null;
    finishPlace: number | null;
  }>;
  stats: {
    activePlayers: number;
    registeredPlayers: number;
    averageStack: number | null;
    averageStackInBigBlinds: number | null;
  };
}

async function setupTournament(page: Page) {
  await page.goto("/tournaments/new");
  await page.getByLabel("Название турнира").fill("ТВ-турнир");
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

  await expect(page.getByTestId("timer-card")).toBeVisible();
  await expect(page.getByTestId("tournament-tv-publisher")).toBeVisible();
}

function createServerEnvelope(payload: SnapshotPayload, revision: number) {
  const publishedAt = Date.now();
  return {
    snapshot: {
      ...payload,
      revision,
      publishedAt,
      serverDeadlineAt: payload.timer.isPaused
        ? null
        : publishedAt + payload.timer.remainingSecondsAtCapture * 1000,
    },
    serverNow: publishedAt,
    lastHeartbeatAt: publishedAt,
    connectionStatus: "online" as const,
  };
}

async function mockTournamentTvApi(
  context: BrowserContext,
  state: {
    latestPayload: SnapshotPayload | null;
    revision: number;
    stopped: boolean;
    viewerClaimed: boolean;
    claimUnavailableOnce: boolean;
    viewerUnavailable: boolean;
    heartbeatUnauthorizedOnce: boolean;
  },
) {
  await context.route(`**${STREAM_PATH}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const method = request.method();

    if (pathname === STREAM_PATH && method === "POST") {
      state.latestPayload = request.postDataJSON() as SnapshotPayload;
      state.revision = 1;
      state.stopped = false;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          streamId: STREAM_ID,
          viewerToken: VIEWER_TOKEN,
          publisherLeaseToken: PUBLISHER_LEASE_TOKEN,
          expiresInSeconds: 900,
        }),
      });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}/claim` && method === "POST") {
      const body = request.postDataJSON() as { viewerToken?: string };
      if (state.claimUnavailableOnce) {
        state.claimUnavailableOnce = false;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "service_unavailable" }),
        });
        return;
      }
      state.viewerClaimed = body.viewerToken === VIEWER_TOKEN;
      await route.fulfill({
        status: state.viewerClaimed ? 200 : 401,
        contentType: "application/json",
        body: JSON.stringify(
          state.viewerClaimed
            ? { status: "claimed" }
            : { error: "unauthorized" },
        ),
      });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}/lease` && method === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "acquired" }),
      });
      return;
    }

    if (
      pathname === `${STREAM_PATH}/${STREAM_ID}/heartbeat` &&
      method === "POST"
    ) {
      if (state.heartbeatUnauthorizedOnce) {
        state.heartbeatUnauthorizedOnce = false;
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            error: "unauthorized",
            message: "Недостаточно прав для выполнения операции.",
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "refreshed",
          lastHeartbeatAt: Date.now(),
        }),
      });
      return;
    }

    if (
      pathname === `${STREAM_PATH}/${STREAM_ID}/snapshot` &&
      method === "PUT"
    ) {
      state.latestPayload = request.postDataJSON() as SnapshotPayload;
      state.revision += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          snapshot: createServerEnvelope(state.latestPayload, state.revision)
            .snapshot,
        }),
      });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}` && method === "DELETE") {
      state.stopped = true;
      await route.fulfill({ status: 204 });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}` && method === "GET") {
      if (state.stopped) {
        await route.fulfill({
          status: 410,
          contentType: "application/json",
          body: JSON.stringify({
            error: "stream_unavailable",
            message: "Трансляция остановлена.",
          }),
        });
        return;
      }

      if (state.viewerUnavailable) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "service_unavailable" }),
        });
        return;
      }

      if (!state.viewerClaimed || !state.latestPayload) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: "unauthorized" }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          createServerEnvelope(state.latestPayload, state.revision),
        ),
      });
      return;
    }

    await route.continue();
  });
}

test.describe("Удалённая ТВ-трансляция турнира", () => {
  test("подключает отдельный read-only экран, передаёт изменения и отзывает доступ", async ({
    browser,
  }) => {
    const managerContext = await browser.newContext();
    const viewerContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    const viewerPage = await viewerContext.newPage();

    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      viewerClaimed: false,
      claimUnavailableOnce: true,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
    };

    await mockTournamentTvApi(managerContext, apiState);
    await mockTournamentTvApi(viewerContext, apiState);

    try {
      await setupTournament(managerPage);

      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      const shareInput = managerPage.getByTestId("tournament-tv-share-url");
      await expect(shareInput).toBeVisible();
      await expect(managerPage.getByTestId("tournament-tv-qr")).toBeVisible();

      const shareUrl = await shareInput.inputValue();
      const parsedShareUrl = new URL(shareUrl);
      expect(parsedShareUrl.pathname).toBe("/tournaments/tv");
      expect(parsedShareUrl.searchParams.get("id")).toBe(STREAM_ID);
      expect(parsedShareUrl.hash.slice(1)).toBe(VIEWER_TOKEN);
      expect(parsedShareUrl.search).not.toContain(VIEWER_TOKEN);

      await viewerPage.goto(shareUrl);
      await expect(viewerPage.getByTestId("tournament-tv-name")).toHaveText(
        "ТВ-турнир",
      );
      await expect(viewerPage.getByTestId("tournament-tv-clock")).toHaveText(
        /^\d{2}:\d{2}$/,
      );
      await expect(
        viewerPage.getByTestId("tournament-tv-small-blind"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-big-blind"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-current-ante"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-next-level-panel"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-next-blinds"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-average-stack"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-players-count"),
      ).toBeVisible();
      await expect(
        viewerPage.getByTestId("tournament-tv-participant"),
      ).toHaveCount(2);

      await viewerPage.setViewportSize({ width: 390, height: 844 });
      const hasHorizontalOverflow = await viewerPage.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(hasHorizontalOverflow).toBe(false);
      await viewerPage.setViewportSize({ width: 1920, height: 1080 });
      await expect(viewerPage).toHaveURL(/\/tournaments\/tv\?id=/);
      expect(new URL(viewerPage.url()).hash).toBe("");
      await expect(viewerPage.getByTestId("app-top-bar")).toHaveCount(0);
      await expect(
        viewerPage.getByRole("button", { name: "Пауза", exact: true }),
      ).toHaveCount(0);

      const participants = managerPage.getByTestId(
        "tournament-participants-panel",
      );
      const annaRow = participants
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
      await managerPage
        .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
        .fill("15500");
      await annaRow.getByRole("button", { name: "Сохранить стек" }).click();

      await expect
        .poll(
          () =>
            apiState.latestPayload?.participants.find(
              (participant) => participant.displayName === "Анна",
            )?.stack,
          { timeout: 10_000 },
        )
        .toBe(15_500);

      const annaOnTv = viewerPage
        .getByTestId("tournament-tv-participant")
        .filter({ hasText: "Анна" });
      await expect(annaOnTv).toContainText(/15\s?500/, { timeout: 10_000 });

      apiState.viewerUnavailable = true;
      await expect(
        viewerPage.getByTestId("tournament-tv-connection-warning"),
      ).toBeVisible({ timeout: 10_000 });
      await expect(viewerPage.getByTestId("tournament-tv-name")).toHaveText(
        "ТВ-турнир",
      );
      await expect(annaOnTv).toContainText(/15\s?500/);

      apiState.viewerUnavailable = false;
      await expect(
        viewerPage.getByTestId("tournament-tv-connection-warning"),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect(
        viewerPage.getByTestId("tournament-tv-live-status"),
      ).toHaveText("В эфире");

      await managerPage
        .getByRole("button", { name: "Остановить трансляцию" })
        .click();
      await managerPage
        .getByRole("button", { name: "Остановить трансляцию", exact: true })
        .last()
        .click();

      await expect(
        viewerPage.getByRole("heading", { name: "Трансляция остановлена" }),
      ).toBeVisible({ timeout: 10_000 });
    } finally {
      await managerContext.close();
      await viewerContext.close();
    }
  });

  test("сбрасывает сохранённое подключение после истечения сессии организатора", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      viewerClaimed: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: true,
    };

    await mockTournamentTvApi(context, apiState);

    try {
      await setupTournament(page);
      await page
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      await expect(
        page.getByTestId("tournament-tv-publisher-notice"),
      ).toContainText("Сессия организатора истекла или потеряна");
      await expect(page.getByTestId("tournament-tv-share-url")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Включить ТВ-трансляцию" }),
      ).toBeVisible();

      await page
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(page.getByTestId("tournament-tv-share-url")).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
