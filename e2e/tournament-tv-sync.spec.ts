import { createHash } from "node:crypto";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { createClient } from "@redis/client";

const STREAM_ID = "S".repeat(32);
const VIEWER_TOKEN = "V".repeat(43);
const OWNER_TOKEN = "O".repeat(43);
const REMOTE_TOKEN = "R".repeat(43);
const REMOTE_SESSION_TOKEN = "M".repeat(43);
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

async function setupTournament(
  page: Page,
  options: { enableRebuys?: boolean } = {},
) {
  await page.goto("/tournaments/new");
  await page.getByLabel("Название турнира").fill("ТВ-турнир");
  const addPlayer = page.getByRole("button", { name: /Добавить игрока/ });
  await page.getByLabel("Имя нового игрока").fill("Анна");
  await addPlayer.click();
  await page.getByLabel("Имя нового игрока").fill("Борис");
  await addPlayer.click();

  await page.getByRole("button", { name: /Далее: Блайнды/ }).click();
  await page.getByRole("button", { name: /Далее: Ребаи и аддоны/ }).click();
  if (options.enableRebuys) {
    await page.getByRole("checkbox", { name: "Разрешить ребаи" }).check();
  }
  await page.getByRole("button", { name: /Далее: Выплаты/ }).click();
  await page.getByRole("button", { name: /Далее: Проверка/ }).click();
  await page.getByRole("button", { name: "Начать турнир" }).click();

  await expect(page.getByTestId("timer-card")).toBeVisible();
  await expect(page.getByTestId("tournament-tv-publisher")).toBeVisible();
}

function hasCookie(
  request: import("@playwright/test").Request,
  name: string,
  value: string,
): boolean {
  return (
    request
      .headers()
      .cookie?.split(";")
      .some((part) => part.trim() === `${name}=${value}`) ?? false
  );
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
    claimUnavailableOnce: boolean;
    viewerUnavailable: boolean;
    heartbeatUnauthorizedOnce: boolean;
    activeLeaseToken: string | null;
    leaseRequests: number;
    heartbeatRequests: number;
    snapshotRequests: number;
    viewerGetRequests: number;
    viewerClaimRequests: number;
    pendingRemoteCommands: unknown[];
    remoteCommandAcks: Record<string, { status: string; message?: string }>;
    remoteCommandPollRequests: number;
    remoteCommandAckAttempts: Record<string, number>;
    failRemoteAckOnce: boolean;
    remoteControlConnected?: boolean;
    remotePollFailure?: "http" | "network" | null;
    suspendRemoteCommandDelivery?: boolean;
    suspendRemoteCommandDeliveryOnAckFailure?: boolean;
    events?: string[];
    simulatePublisherLeaseRecoveryRace?: boolean;
    leaseMismatchRequests?: number;
    recoveryLeaseToken?: string | null;
    enforceSinglePublisherLease?: boolean;
    leaseConflictCount?: number;
    snapshotLeaseTokens?: string[];
    remotePhoneHeartbeatRequests?: number;
    remoteCommandPostRequests?: number;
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
      state.activeLeaseToken = PUBLISHER_LEASE_TOKEN;
      await route.fulfill({
        status: 201,
        headers: {
          "Set-Cookie": `tv_owner_${STREAM_ID}=${OWNER_TOKEN}; Path=${STREAM_PATH}/${STREAM_ID}; HttpOnly; SameSite=Strict; Max-Age=900`,
        },
        contentType: "application/json",
        body: JSON.stringify({
          streamId: STREAM_ID,
          viewerToken: VIEWER_TOKEN,
          publisherLeaseToken: PUBLISHER_LEASE_TOKEN,
          remoteToken: REMOTE_TOKEN,
          expiresInSeconds: 900,
        }),
      });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}/claim` && method === "POST") {
      state.viewerClaimRequests += 1;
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
      const isValidViewerToken = body.viewerToken === VIEWER_TOKEN;
      await route.fulfill({
        status: isValidViewerToken ? 200 : 401,
        ...(isValidViewerToken
          ? {
              headers: {
                "Set-Cookie": `tv_viewer_${STREAM_ID}=${VIEWER_TOKEN}; Path=${STREAM_PATH}/${STREAM_ID}; HttpOnly; SameSite=Strict; Max-Age=900`,
              },
            }
          : {}),
        contentType: "application/json",
        body: JSON.stringify(
          isValidViewerToken
            ? { status: "claimed" }
            : { error: "unauthorized" },
        ),
      });
      return;
    }

    if (
      pathname === `${STREAM_PATH}/${STREAM_ID}/remote/claim` &&
      method === "POST"
    ) {
      const body = request.postDataJSON() as { remoteToken?: string };
      const isValidRemoteToken = body.remoteToken === REMOTE_TOKEN;
      if (isValidRemoteToken) state.remoteControlConnected = true;
      await route.fulfill({
        status: isValidRemoteToken ? 200 : 401,
        ...(isValidRemoteToken
          ? {
              headers: {
                "Set-Cookie": `tv_remote_${STREAM_ID}=${REMOTE_SESSION_TOKEN}; Path=${STREAM_PATH}/${STREAM_ID}; HttpOnly; SameSite=Strict; Max-Age=900`,
              },
            }
          : {}),
        contentType: "application/json",
        body: JSON.stringify(
          isValidRemoteToken
            ? { status: "claimed" }
            : { error: "unauthorized" },
        ),
      });
      return;
    }

    if (
      pathname === `${STREAM_PATH}/${STREAM_ID}/remote/heartbeat` &&
      method === "POST"
    ) {
      state.remotePhoneHeartbeatRequests =
        (state.remotePhoneHeartbeatRequests ?? 0) + 1;
      const isValidRemoteSession = hasCookie(
        request,
        `tv_remote_${STREAM_ID}`,
        REMOTE_SESSION_TOKEN,
      );
      await route.fulfill({
        status: isValidRemoteSession ? 200 : 401,
        contentType: "application/json",
        body: JSON.stringify(
          isValidRemoteSession
            ? { status: "connected" }
            : { error: "unauthorized" },
        ),
      });
      return;
    }

    if (
      pathname === `${STREAM_PATH}/${STREAM_ID}/remote/commands` &&
      method === "POST"
    ) {
      state.remoteCommandPostRequests =
        (state.remoteCommandPostRequests ?? 0) + 1;
      if (!hasCookie(request, `tv_remote_${STREAM_ID}`, REMOTE_SESSION_TOKEN)) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: "unauthorized" }),
        });
        return;
      }

      const body = request.postDataJSON() as {
        commandId: string;
        createdAt: number;
        command: Record<string, unknown>;
        actor?: Record<string, unknown>;
      };
      const existing = state.pendingRemoteCommands.some(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          "commandId" in item &&
          item.commandId === body.commandId,
      );
      if (!existing) {
        state.pendingRemoteCommands.push({
          commandId: body.commandId,
          createdAt: body.createdAt,
          command: body.command,
          ...(body.actor ? { actor: body.actor } : {}),
        });
      }
      await route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({
          command: {
            commandId: body.commandId,
            status: "pending",
            createdAt: Date.now(),
            completedAt: null,
            message: null,
          },
        }),
      });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}/lease` && method === "POST") {
      state.leaseRequests += 1;
      const body = request.postDataJSON() as {
        publisherLeaseToken?: string;
      };
      if (
        !hasCookie(request, `tv_owner_${STREAM_ID}`, OWNER_TOKEN) ||
        typeof body.publisherLeaseToken !== "string"
      ) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: "unauthorized" }),
        });
        return;
      }
      if (
        state.simulatePublisherLeaseRecoveryRace &&
        state.recoveryLeaseToken
      ) {
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({ error: "publisher_lease_busy" }),
        });
        return;
      }
      if (
        state.enforceSinglePublisherLease &&
        state.activeLeaseToken &&
        state.activeLeaseToken !== body.publisherLeaseToken
      ) {
        state.leaseConflictCount = (state.leaseConflictCount ?? 0) + 1;
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({ error: "publisher_lease_busy" }),
        });
        return;
      }
      state.activeLeaseToken = body.publisherLeaseToken;
      if (state.simulatePublisherLeaseRecoveryRace) {
        state.recoveryLeaseToken = body.publisherLeaseToken;
      }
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
      state.heartbeatRequests += 1;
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

      if (!hasCookie(request, `tv_owner_${STREAM_ID}`, OWNER_TOKEN)) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: "unauthorized" }),
        });
        return;
      }
      if (
        request.headers()["x-tournament-tv-publisher-lease"] !==
        state.activeLeaseToken
      ) {
        if (state.simulatePublisherLeaseRecoveryRace) {
          state.leaseMismatchRequests = (state.leaseMismatchRequests ?? 0) + 1;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({ error: "publisher_lease_busy" }),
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
      pathname === `${STREAM_PATH}/${STREAM_ID}/remote/commands` &&
      method === "GET"
    ) {
      state.remoteCommandPollRequests += 1;
      if (state.stopped) {
        await route.fulfill({
          status: 410,
          contentType: "application/json",
          body: JSON.stringify({ error: "stream_unavailable" }),
        });
        return;
      }
      if (
        !hasCookie(request, `tv_owner_${STREAM_ID}`, OWNER_TOKEN) ||
        request.headers()["x-tournament-tv-publisher-lease"] !==
          state.activeLeaseToken
      ) {
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({ error: "publisher_lease_lost" }),
        });
        return;
      }

      if (state.remotePollFailure === "network") {
        await route.abort("failed");
        return;
      }
      if (state.remotePollFailure === "http") {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "service_unavailable" }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          commands: state.suspendRemoteCommandDelivery
            ? []
            : state.pendingRemoteCommands,
          remoteConnected: state.remoteControlConnected ?? false,
        }),
      });
      return;
    }

    const remoteAckPrefix = `${STREAM_PATH}/${STREAM_ID}/remote/commands/`;
    if (
      method === "POST" &&
      pathname.startsWith(remoteAckPrefix) &&
      pathname.endsWith("/ack")
    ) {
      const commandId = pathname.slice(remoteAckPrefix.length, -"/ack".length);
      state.remoteCommandAckAttempts[commandId] =
        (state.remoteCommandAckAttempts[commandId] ?? 0) + 1;
      if (state.stopped) {
        await route.fulfill({
          status: 410,
          contentType: "application/json",
          body: JSON.stringify({ error: "stream_unavailable" }),
        });
        return;
      }
      if (
        !hasCookie(request, `tv_owner_${STREAM_ID}`, OWNER_TOKEN) ||
        request.headers()["x-tournament-tv-publisher-lease"] !==
          state.activeLeaseToken
      ) {
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({ error: "publisher_lease_lost" }),
        });
        return;
      }

      if (state.failRemoteAckOnce) {
        state.failRemoteAckOnce = false;
        if (state.suspendRemoteCommandDeliveryOnAckFailure) {
          state.suspendRemoteCommandDelivery = true;
        }
        state.events?.push("command-ack-failed");
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "service_unavailable" }),
        });
        return;
      }

      const body = request.postDataJSON() as {
        status: "applied" | "rejected";
        message?: string;
      };
      state.remoteCommandAcks[commandId] = body;
      state.events?.push("command-acknowledged");
      state.pendingRemoteCommands = state.pendingRemoteCommands.filter(
        (item) =>
          typeof item !== "object" ||
          item === null ||
          !("commandId" in item) ||
          item.commandId !== commandId,
      );
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "acknowledged" }),
      });
      return;
    }

    if (
      method === "GET" &&
      pathname.startsWith(remoteAckPrefix) &&
      !pathname.endsWith("/ack")
    ) {
      const commandId = pathname.slice(remoteAckPrefix.length);
      const acknowledgement = state.remoteCommandAcks[commandId];
      const isValidRemoteSession = hasCookie(
        request,
        `tv_remote_${STREAM_ID}`,
        REMOTE_SESSION_TOKEN,
      );
      if (!isValidRemoteSession) {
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
        body: JSON.stringify({
          command: {
            commandId,
            status: acknowledgement?.status ?? "pending",
            createdAt: Date.now() - 1_000,
            completedAt: acknowledgement ? Date.now() : null,
            message: acknowledgement?.message ?? null,
          },
        }),
      });
      return;
    }

    if (
      pathname === `${STREAM_PATH}/${STREAM_ID}/snapshot` &&
      method === "PUT"
    ) {
      state.snapshotRequests += 1;
      if (!hasCookie(request, `tv_owner_${STREAM_ID}`, OWNER_TOKEN)) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ error: "unauthorized" }),
        });
        return;
      }
      if (
        request.headers()["x-tournament-tv-publisher-lease"] !==
        state.activeLeaseToken
      ) {
        if (state.simulatePublisherLeaseRecoveryRace) {
          state.leaseMismatchRequests = (state.leaseMismatchRequests ?? 0) + 1;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await route.fulfill({
          status: 423,
          contentType: "application/json",
          body: JSON.stringify({ error: "publisher_lease_busy" }),
        });
        return;
      }
      const acceptedLeaseToken =
        request.headers()["x-tournament-tv-publisher-lease"];
      if (acceptedLeaseToken) {
        state.snapshotLeaseTokens?.push(acceptedLeaseToken);
      }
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
      state.events?.push("stream-revoked");
      state.stopped = true;
      await route.fulfill({ status: 204 });
      return;
    }

    if (pathname === `${STREAM_PATH}/${STREAM_ID}` && method === "GET") {
      state.viewerGetRequests += 1;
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

      if (
        !hasCookie(request, `tv_viewer_${STREAM_ID}`, VIEWER_TOKEN) ||
        !state.latestPayload
      ) {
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
      claimUnavailableOnce: true,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [],
      remoteCommandAcks: {},
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {},
      failRemoteAckOnce: false,
      remoteControlConnected: false,
      remotePollFailure: null as "http" | "network" | null,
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
      const remotePresence = managerPage.getByTestId(
        "tournament-remote-presence",
      );
      await expect(remotePresence).toHaveText("Мобильный пульт не подключён");

      apiState.remoteControlConnected = true;
      await expect(remotePresence).toHaveText("Мобильный пульт подключён", {
        timeout: 10_000,
      });

      apiState.remotePollFailure = "http";
      await expect(remotePresence).toHaveText(
        "Не удалось проверить подключение мобильного пульта",
        { timeout: 10_000 },
      );
      apiState.remotePollFailure = null;
      await expect(remotePresence).toHaveText("Мобильный пульт подключён", {
        timeout: 10_000,
      });

      apiState.remotePollFailure = "network";
      await expect(remotePresence).toHaveText(
        "Не удалось проверить подключение мобильного пульта",
        { timeout: 10_000 },
      );
      apiState.remotePollFailure = null;
      await expect(remotePresence).toHaveText("Мобильный пульт подключён", {
        timeout: 10_000,
      });

      apiState.remoteControlConnected = false;
      await expect(remotePresence).toHaveText("Мобильный пульт не подключён", {
        timeout: 10_000,
      });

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

      // Verify that the last safe snapshot survives a TV browser reload offline.
      await viewerPage.reload();
      await expect(
        viewerPage.getByTestId("tournament-tv-connection-warning"),
      ).toContainText("ОФЛАЙН", { timeout: 10_000 });
      await expect(viewerPage.getByTestId("tournament-tv-name")).toHaveText(
        "ТВ-турнир",
      );
      await expect(
        viewerPage.getByText("Сохранённая копия", { exact: true }),
      ).toBeVisible();
      await expect(
        viewerPage
          .getByTestId("tournament-tv-participant")
          .filter({ hasText: "Анна" }),
      ).toContainText(/15\s?500/);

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

  test("восстанавливает publisher и ТВ-зрителя после закрытия браузерных контекстов", async ({
    browser,
  }) => {
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [],
      remoteCommandAcks: {},
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {},
      failRemoteAckOnce: false,
    };
    let managerContext: BrowserContext | null = await browser.newContext();
    let viewerContext: BrowserContext | null = await browser.newContext();
    let reopenedManagerContext: BrowserContext | null = null;
    let reopenedViewerContext: BrowserContext | null = null;

    try {
      const managerPage = await managerContext.newPage();
      const viewerPage = await viewerContext.newPage();
      await mockTournamentTvApi(managerContext, apiState);
      await mockTournamentTvApi(viewerContext, apiState);

      await setupTournament(managerPage);
      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      const shareInput = managerPage.getByTestId("tournament-tv-share-url");
      await expect(shareInput).toBeVisible();
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");
      const shareUrl = await shareInput.inputValue();
      const sessionUrl = managerPage.url();

      await viewerPage.goto(shareUrl);
      await expect(viewerPage.getByTestId("tournament-tv-name")).toHaveText(
        "ТВ-турнир",
      );
      await expect(
        viewerPage.getByTestId("tournament-tv-live-status"),
      ).toHaveText("В эфире");
      const viewerUrl = viewerPage.url();
      expect(new URL(viewerUrl).hash).toBe("");

      const managerStorageState = await managerContext.storageState();
      const viewerStorageState = await viewerContext.storageState();
      const managerStreamIdentity = managerStorageState.origins
        .flatMap((origin) => origin.localStorage)
        .find((entry) => entry.name.startsWith("twosevencall:tv-stream:v1:"));
      expect(managerStreamIdentity).toBeDefined();
      expect(JSON.parse(managerStreamIdentity?.value ?? "{}").remoteToken).toBe(
        REMOTE_TOKEN,
      );
      const leaseRequestsBeforeClose = apiState.leaseRequests;
      const snapshotRequestsBeforeClose = apiState.snapshotRequests;
      const heartbeatRequestsBeforeClose = apiState.heartbeatRequests;
      const viewerClaimsBeforeClose = apiState.viewerClaimRequests;
      const viewerGetsBeforeClose = apiState.viewerGetRequests;

      await managerContext.close();
      managerContext = null;
      await viewerContext.close();
      viewerContext = null;

      reopenedManagerContext = await browser.newContext({
        storageState: managerStorageState,
      });
      reopenedViewerContext = await browser.newContext({
        storageState: viewerStorageState,
      });
      await mockTournamentTvApi(reopenedManagerContext, apiState);
      await mockTournamentTvApi(reopenedViewerContext, apiState);

      const reopenedManagerPage = await reopenedManagerContext.newPage();
      await reopenedManagerPage.goto(sessionUrl);
      await expect(
        reopenedManagerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает", { timeout: 10_000 });
      await expect(
        reopenedManagerPage.getByTestId("tournament-tv-share-url"),
      ).toHaveValue(shareUrl);
      await expect
        .poll(() => apiState.heartbeatRequests)
        .toBeGreaterThan(heartbeatRequestsBeforeClose);
      await expect
        .poll(() => apiState.leaseRequests)
        .toBeGreaterThan(leaseRequestsBeforeClose);
      await expect
        .poll(() => apiState.snapshotRequests)
        .toBeGreaterThan(snapshotRequestsBeforeClose);
      expect(apiState.activeLeaseToken).not.toBe(PUBLISHER_LEASE_TOKEN);

      const reopenedViewerPage = await reopenedViewerContext.newPage();
      await reopenedViewerPage.goto(viewerUrl);
      await expect(
        reopenedViewerPage.getByTestId("tournament-tv-name"),
      ).toHaveText("ТВ-турнир");
      await expect(
        reopenedViewerPage.getByTestId("tournament-tv-live-status"),
      ).toHaveText("В эфире");
      await expect
        .poll(() => apiState.viewerGetRequests)
        .toBeGreaterThan(viewerGetsBeforeClose);
      expect(apiState.viewerClaimRequests).toBe(viewerClaimsBeforeClose);
      expect(new URL(reopenedViewerPage.url()).hash).toBe("");

      const participants = reopenedManagerPage.getByTestId(
        "tournament-participants-panel",
      );
      const annaRow = participants
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
      await reopenedManagerPage
        .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
        .fill("17700");
      await annaRow.getByRole("button", { name: "Сохранить стек" }).click();

      await expect
        .poll(
          () =>
            apiState.latestPayload?.participants.find(
              (participant) => participant.displayName === "Анна",
            )?.stack,
          { timeout: 10_000 },
        )
        .toBe(17_700);
      const annaOnTv = reopenedViewerPage
        .getByTestId("tournament-tv-participant")
        .filter({ hasText: "Анна" });
      await expect(annaOnTv).toContainText(/17\s?700/, { timeout: 10_000 });
    } finally {
      if (managerContext) await managerContext.close();
      if (viewerContext) await viewerContext.close();
      if (reopenedManagerContext) await reopenedManagerContext.close();
      if (reopenedViewerContext) await reopenedViewerContext.close();
    }
  });

  test("применяет удалённую команду один раз и повторяет только подтверждение", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: false,
    };

    await mockTournamentTvApi(context, apiState);

    try {
      await setupTournament(page);
      await page
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      await expect(page.getByTestId("tournament-tv-share-url")).toBeVisible();
      await expect
        .poll(() => apiState.latestPayload?.participants.length)
        .toBe(2);

      const participantId = apiState.latestPayload?.participants[0].id;
      expect(participantId).toBeTruthy();

      const commandId = "remote-manager-stack-command-001";
      apiState.pendingRemoteCommands.push({
        commandId,
        createdAt: Date.now(),
        command: {
          type: "participant.set-stack",
          participantId,
          stack: 12_000,
        },
      });
      apiState.failRemoteAckOnce = true;

      await expect
        .poll(
          () =>
            apiState.latestPayload?.participants.find(
              (participant) => participant.id === participantId,
            )?.stack,
          { timeout: 10_000 },
        )
        .toBe(12_000);

      await expect
        .poll(() => apiState.remoteCommandAckAttempts[commandId] ?? 0, {
          timeout: 10_000,
        })
        .toBeGreaterThanOrEqual(2);
      await expect
        .poll(() => apiState.remoteCommandAcks[commandId]?.status, {
          timeout: 10_000,
        })
        .toBe("applied");
      expect(apiState.pendingRemoteCommands).toEqual([]);

      const annaRow = page
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await expect(annaRow).toContainText(/12\s?000/);
      const borisRow = page
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Борис" });
      await expect(borisRow).toContainText(/8\s?000/);
    } finally {
      await context.close();
    }
  });

  test("не предлагает отмену удалённых операций таймера в истории турнира", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: false,
    };

    await mockTournamentTvApi(context, apiState);

    const submitRemoteCommand = async (
      commandId: string,
      command:
        | { type: "timer.pause" }
        | { type: "timer.set-level"; rowIndex: number }
        | { type: "timer.resume" },
    ) => {
      apiState.pendingRemoteCommands.push({
        commandId,
        createdAt: Date.now(),
        command,
      });
      await expect
        .poll(() => apiState.remoteCommandAcks[commandId]?.status, {
          timeout: 10_000,
        })
        .toBe("applied");
    };

    try {
      await setupTournament(page);
      await page
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      await expect(page.getByTestId("tournament-tv-share-url")).toBeVisible();
      await expect
        .poll(() => apiState.latestPayload?.participants.length)
        .toBe(2);

      await submitRemoteCommand("remote-manager-timer-pause-001", {
        type: "timer.pause",
      });
      await expect(page.getByTestId("tournament-session-status")).toContainText(
        "На паузе",
      );

      await submitRemoteCommand("remote-manager-timer-level-001", {
        type: "timer.set-level",
        rowIndex: 1,
      });
      await expect(page.getByTestId("timer-level")).toContainText("Уровень 2");

      await submitRemoteCommand("remote-manager-timer-resume-001", {
        type: "timer.resume",
      });
      await expect(
        page.getByRole("button", { name: "Пауза", exact: true }),
      ).toBeVisible();

      await page.getByTestId("tournament-history-toggle").click();
      const history = page.getByTestId("tournament-event-history");
      const pauseEvent = history.locator('[data-event-type="timer-paused"]');
      const levelEvent = history
        .locator('[data-event-type="timer-level-changed"]')
        .filter({ hasText: "с пульта" });
      const resumeEvent = history.locator('[data-event-type="timer-resumed"]');

      await expect(pauseEvent).toHaveCount(1);
      await expect(levelEvent).toHaveCount(1);
      await expect(resumeEvent).toHaveCount(1);
      await expect(
        pauseEvent.getByRole("button", {
          name: "Отменить паузу таймера",
        }),
      ).toHaveCount(0);
      await expect(
        levelEvent.getByRole("button", {
          name: "Отменить переход уровня таймера",
        }),
      ).toHaveCount(0);
      await expect(
        resumeEvent.getByRole("button", {
          name: "Отменить возобновление таймера",
        }),
      ).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("сохраняет атрибуцию действий организатора и мобильного пульта в отчёте", async ({
    browser,
  }) => {
    const managerContext = await browser.newContext();
    const remoteContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    const remotePage = await remoteContext.newPage();
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: false,
      remoteControlConnected: false,
      remotePollFailure: null as "http" | "network" | null,
    };

    await mockTournamentTvApi(managerContext, apiState);
    await mockTournamentTvApi(remoteContext, apiState);

    try {
      await setupTournament(managerPage);
      await managerPage
        .getByLabel("Имя оператора")
        .fill("Организатор в браузере");
      await expect
        .poll(() =>
          managerPage.evaluate(() =>
            window.localStorage.getItem("twosevencall:operator-name:v1"),
          ),
        )
        .toBe("Организатор в браузере");

      await managerPage.reload();
      await expect(managerPage.getByLabel("Имя оператора")).toHaveValue(
        "Организатор в браузере",
      );

      await managerPage
        .getByRole("button", { name: "Пауза", exact: true })
        .click();
      await expect(
        managerPage.getByTestId("tournament-session-status"),
      ).toContainText("На паузе");

      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      const remoteShareInput = managerPage.getByTestId(
        "tournament-remote-share-url",
      );
      await expect(remoteShareInput).toBeVisible();
      const remoteShareUrl = await remoteShareInput.inputValue();
      expect(new URL(remoteShareUrl).pathname).toBe("/tournaments/remote");

      await remotePage.setViewportSize({ width: 390, height: 844 });
      await remotePage.goto(remoteShareUrl);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toContainText("Пульт подключён");
      await remotePage.getByLabel("Имя оператора").fill("Оператор телефона");

      await remotePage
        .getByRole("button", { name: "Продолжить таймер", exact: true })
        .click();
      await expect(
        remotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Команда выполнена", { timeout: 10_000 });
      await expect(
        managerPage.getByRole("button", { name: "Пауза", exact: true }),
      ).toBeVisible({ timeout: 10_000 });

      const sessionId = new URL(managerPage.url()).searchParams.get("id");
      expect(sessionId).toBeTruthy();

      const persistedAuditEvents = await managerPage.evaluate(
        (currentSessionId) => {
          const raw = window.localStorage.getItem("raise-up-tournaments");
          if (!raw)
            throw new Error("Сохранённое состояние турнира не найдено.");

          const persisted = JSON.parse(raw) as {
            state?: {
              sessions?: Array<{
                id: string;
                events?: Array<{
                  type: string;
                  actor?: {
                    source?: string;
                    actorName?: string;
                    deviceId?: string;
                    deviceLabel?: string;
                  };
                }>;
              }>;
            };
          };
          const session = persisted.state?.sessions?.find(
            (item) => item.id === currentSessionId,
          );
          if (!session)
            throw new Error("Сессия для проверки атрибуции не найдена.");

          return (session.events ?? [])
            .filter(
              (event) =>
                event.type === "timer-paused" || event.type === "timer-resumed",
            )
            .map(({ type, actor }) => ({ type, actor }));
        },
        sessionId,
      );
      expect(persistedAuditEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: "timer-paused",
            actor: expect.objectContaining({
              source: "app",
              actorName: "Организатор в браузере",
            }),
          }),
          expect.objectContaining({
            type: "timer-resumed",
            actor: expect.objectContaining({
              source: "remote",
              actorName: "Оператор телефона",
              deviceId: expect.stringMatching(/^device-/),
              deviceLabel: expect.stringContaining("Chrome"),
            }),
          }),
        ]),
      );

      await managerPage.getByTestId("tournament-history-toggle").click();
      const sessionHistory = managerPage.getByTestId(
        "tournament-event-history",
      );
      await expect(
        sessionHistory.locator('[data-event-type="timer-paused"]'),
      ).toHaveCount(1);
      await expect(
        sessionHistory.locator('[data-event-type="timer-resumed"]'),
      ).toHaveCount(1);

      await managerPage.getByTestId("tournament-report-link").click();
      await expect(managerPage).toHaveURL(/\/tournaments\/report\?id=/);
      const reportHistory = managerPage.getByTestId(
        "tournament-report-operation-history",
      );
      const reportPauseEvent = reportHistory.locator(
        '[data-event-type="timer-paused"]',
      );
      const reportResumeEvent = reportHistory.locator(
        '[data-event-type="timer-resumed"]',
      );
      await expect(reportPauseEvent).toContainText("Организатор в браузере");
      await expect(reportPauseEvent).toContainText("Источник: Приложение");
      await expect(reportResumeEvent).toContainText("Оператор телефона");
      await expect(reportResumeEvent).toContainText(
        "Источник: Мобильный пульт",
      );
      await expect(reportResumeEvent).toContainText("Chrome");
      await expect(reportResumeEvent).toContainText(/ID: device-/);
    } finally {
      await managerContext.close();
      await remoteContext.close();
    }
  });

  test("передаёт подтверждение второму организатору через реальный Redis после потери publisher lease без повторного применения команды", async ({
    browser,
  }) => {
    test.skip(
      process.env.TOURNAMENT_TV_REDIS_E2E !== "1",
      "This browser-to-Redis scenario runs when the CI Redis service is enabled.",
    );
    test.setTimeout(45_000);

    const redisUrl =
      process.env.TOURNAMENT_TV_REDIS_URL ?? "redis://127.0.0.1:6379";
    const redisKeyPrefix =
      process.env.TOURNAMENT_TV_REDIS_KEY_PREFIX ?? "twosevencall:tv:e2e";
    const redis = createClient({
      url: redisUrl,
      socket: { connectTimeout: 5_000 },
    });
    redis.on("error", (error) => {
      process.stderr.write(`Redis E2E connection error: ${error.name}\n`);
    });

    let managerContext: BrowserContext | null = null;
    let remoteContext: BrowserContext | null = null;
    let reopenedManagerContext: BrowserContext | null = null;
    const cleanupKeys: string[] = [];

    try {
      await redis.connect();

      managerContext = await browser.newContext();
      remoteContext = await browser.newContext();
      const managerPage = await managerContext.newPage();
      const remotePage = await remoteContext.newPage();
      remotePage.setDefaultTimeout(10_000);

      await setupTournament(managerPage, { enableRebuys: true });
      const sessionUrl = managerPage.url();
      const sessionId = new URL(sessionUrl).searchParams.get("id");
      if (!sessionId) {
        throw new Error("The running tournament session ID is missing.");
      }

      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");
      await expect(
        managerPage.getByTestId("tournament-remote-share-url"),
      ).toBeVisible();

      const remoteShareUrl = await managerPage
        .getByTestId("tournament-remote-share-url")
        .inputValue();
      const streamId = new URL(remoteShareUrl).searchParams.get("id");
      if (!streamId) {
        throw new Error(
          "The created TV stream ID is missing from the remote URL.",
        );
      }

      const streamKey = `${redisKeyPrefix}:stream:${streamId}`;
      const publisherLeaseKey = `${streamKey}:publisher-lease`;
      const remoteLeaseKey = `${streamKey}:remote-control-lease`;
      const remoteQueueKey = `${streamKey}:remote:pending`;
      cleanupKeys.push(
        streamKey,
        publisherLeaseKey,
        remoteLeaseKey,
        remoteQueueKey,
      );

      const participantId = await managerPage.evaluate((currentSessionId) => {
        const raw = window.localStorage.getItem("raise-up-tournaments");
        if (!raw) return null;
        const persisted = JSON.parse(raw) as {
          state?: {
            sessions?: Array<{
              id: string;
              participants?: Array<{ id: string }>;
            }>;
          };
        };
        return (
          persisted.state?.sessions?.find(
            (item) => item.id === currentSessionId,
          )?.participants?.[0]?.id ?? null
        );
      }, sessionId);
      if (!participantId) {
        throw new Error("The first tournament participant ID is missing.");
      }

      const ackRoutePattern = `**/api/tournament-tv/streams/${streamId}/remote/commands/*/ack`;
      let firstAckIntercepted = false;
      let firstAckStatus: number | null = null;
      let commandId: string | null = null;
      let blockManagerSnapshots = false;
      const ackLeaseTokens: string[] = [];
      const ackPayloads: Array<{ status: string; message?: string }> = [];

      // Once the first command has been applied locally, expire the real Redis
      // publisher lease immediately before the ACK reaches the API.
      await managerPage.route(
        `**/api/tournament-tv/streams/${streamId}/snapshot`,
        async (route) => {
          if (blockManagerSnapshots) {
            await route.abort("failed");
            return;
          }
          await route.continue();
        },
      );
      await managerPage.route(ackRoutePattern, async (route) => {
        const request = route.request();
        ackLeaseTokens.push(
          request.headers()["x-tournament-tv-publisher-lease"] ?? "",
        );
        ackPayloads.push(
          request.postDataJSON() as { status: string; message?: string },
        );

        if (firstAckIntercepted) {
          await route.continue();
          return;
        }

        firstAckIntercepted = true;
        const pathParts = new URL(request.url()).pathname.split("/");
        commandId = pathParts[pathParts.length - 2] ?? null;
        if (!commandId) {
          throw new Error("The remote command ID is missing from its ACK URL.");
        }

        blockManagerSnapshots = true;
        await redis.del(publisherLeaseKey);
        const response = await route.fetch();
        firstAckStatus = response.status();
        await route.fulfill({ response });
      });

      await remotePage.setViewportSize({ width: 390, height: 844 });
      await remotePage.goto(remoteShareUrl);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toContainText("Пульт подключён");
      await remotePage
        .getByTestId("tournament-remote-player")
        .selectOption(participantId);
      await expect(
        remotePage.getByRole("button", { name: "Ребай", exact: true }),
      ).toBeEnabled();
      await remotePage
        .getByRole("button", { name: "Ребай", exact: true })
        .click();
      await remotePage
        .getByRole("button", { name: "Подтвердить ребай", exact: true })
        .click();

      await expect(
        remotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Ожидает подтверждения");
      await expect.poll(() => firstAckStatus, { timeout: 15_000 }).toBe(423);

      if (!commandId) {
        throw new Error("The first remote command was not acknowledged.");
      }

      const commandKey = `${streamKey}:remote:command:${commandId}`;
      const commandStatusKey = `${commandKey}:status`;
      cleanupKeys.push(commandKey, commandStatusKey);

      expect(ackLeaseTokens).toHaveLength(1);
      expect(ackLeaseTokens[0]).toBeTruthy();
      expect(ackPayloads).toEqual([{ status: "applied" }]);
      expect(await redis.get(publisherLeaseKey)).toBeNull();
      expect(await redis.lRange(remoteQueueKey, 0, -1)).toEqual([commandId]);

      const pendingStatusRaw = await redis.get(commandStatusKey);
      expect(pendingStatusRaw).not.toBeNull();
      expect(JSON.parse(pendingStatusRaw ?? "{}")).toMatchObject({
        commandId,
        status: "pending",
      });

      const readStoredRebuyState = (targetPage: Page) =>
        targetPage.evaluate(
          ({ currentSessionId, remoteCommandId, playerId }) => {
            const raw = window.localStorage.getItem("raise-up-tournaments");
            if (!raw) return null;
            const persisted = JSON.parse(raw) as {
              state?: {
                sessions?: Array<{
                  id: string;
                  participants?: Array<{
                    id: string;
                    entries?: Array<{ kind: string }>;
                  }>;
                  events?: Array<{
                    type: string;
                    participantId?: string;
                  }>;
                  processedRemoteCommands?: Array<{ commandId: string }>;
                }>;
              };
            };
            const session = persisted.state?.sessions?.find(
              (item) => item.id === currentSessionId,
            );
            if (!session) return null;
            const participant = session.participants?.find(
              (item) => item.id === playerId,
            );
            return {
              processedCommands:
                session.processedRemoteCommands?.filter(
                  (item) => item.commandId === remoteCommandId,
                ).length ?? 0,
              rebuyEntries:
                participant?.entries?.filter((item) => item.kind === "rebuy")
                  .length ?? 0,
              rebuyEvents:
                session.events?.filter(
                  (item) =>
                    item.type === "rebuy-purchased" &&
                    item.participantId === playerId,
                ).length ?? 0,
            };
          },
          {
            currentSessionId: sessionId,
            remoteCommandId: commandId,
            playerId: participantId,
          },
        );

      const expectedRebuyState = {
        processedCommands: 1,
        rebuyEntries: 1,
        rebuyEvents: 1,
      };
      await expect
        .poll(() => readStoredRebuyState(managerPage), { timeout: 10_000 })
        .toEqual(expectedRebuyState);

      const managerStorageState = await managerContext.storageState();
      await managerContext.close();
      managerContext = null;

      reopenedManagerContext = await browser.newContext({
        storageState: managerStorageState,
      });
      const reopenedPage = await reopenedManagerContext.newPage();
      await reopenedPage.route(ackRoutePattern, async (route) => {
        ackLeaseTokens.push(
          route.request().headers()["x-tournament-tv-publisher-lease"] ?? "",
        );
        ackPayloads.push(
          route.request().postDataJSON() as {
            status: string;
            message?: string;
          },
        );
        await route.continue();
      });
      await reopenedPage.goto(sessionUrl);

      await expect(
        reopenedPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает", { timeout: 10_000 });
      await expect(
        remotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Команда выполнена", { timeout: 15_000 });
      await expect
        .poll(async () => redis.lLen(remoteQueueKey), { timeout: 10_000 })
        .toBe(0);

      expect(ackLeaseTokens).toHaveLength(2);
      expect(ackLeaseTokens[1]).toBeTruthy();
      expect(ackLeaseTokens[1]).not.toBe(ackLeaseTokens[0]);
      expect(ackPayloads).toEqual([
        { status: "applied" },
        { status: "applied" },
      ]);

      const replacementLeaseHash = await redis.get(publisherLeaseKey);
      expect(replacementLeaseHash).toBe(
        createHash("sha256").update(ackLeaseTokens[1]).digest("hex"),
      );
      const appliedStatusRaw = await redis.get(commandStatusKey);
      expect(appliedStatusRaw).not.toBeNull();
      expect(JSON.parse(appliedStatusRaw ?? "{}")).toMatchObject({
        commandId,
        status: "applied",
      });

      await expect
        .poll(() => readStoredRebuyState(reopenedPage), { timeout: 10_000 })
        .toEqual(expectedRebuyState);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toContainText("Пульт подключён");
    } finally {
      if (managerContext) await managerContext.close();
      if (remoteContext) await remoteContext.close();
      if (reopenedManagerContext) await reopenedManagerContext.close();
      if (redis.isOpen) {
        try {
          if (cleanupKeys.length > 0) await redis.del(cleanupKeys);
        } finally {
          await redis.quit();
        }
      }
    }
  });

  test("не применяет повторно команду после перезапуска организатора до подтверждения", async ({
    browser,
  }) => {
    let context: BrowserContext | null = await browser.newContext();
    let reopenedContext: BrowserContext | null = null;
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: true,
      suspendRemoteCommandDelivery: false,
      suspendRemoteCommandDeliveryOnAckFailure: true,
      events: [] as string[],
    };

    try {
      const page = await context.newPage();
      await mockTournamentTvApi(context, apiState);
      await setupTournament(page, { enableRebuys: true });
      const sessionUrl = page.url();
      const sessionId = new URL(sessionUrl).searchParams.get("id") ?? "";
      expect(sessionId).not.toBe("");

      await page
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(page.getByTestId("tournament-tv-share-url")).toBeVisible();
      await expect
        .poll(() => apiState.latestPayload?.participants.length)
        .toBe(2);

      const participantId = apiState.latestPayload?.participants[0].id;
      expect(participantId).toBeTruthy();
      const commandId = "remote-manager-rebuy-restart-001";

      apiState.pendingRemoteCommands.push({
        commandId,
        createdAt: Date.now(),
        command: {
          type: "participant.rebuy",
          participantId,
        },
      });

      await expect
        .poll(() => apiState.events.includes("command-ack-failed"), {
          timeout: 15_000,
        })
        .toBe(true);
      expect(apiState.remoteCommandAckAttempts[commandId]).toBe(1);

      const readStoredRebuyState = (targetPage: Page) =>
        targetPage.evaluate(
          ({ sessionId, remoteCommandId, playerId }) => {
            const raw = window.localStorage.getItem("raise-up-tournaments");
            if (!raw) return null;
            const persisted = JSON.parse(raw) as {
              state?: {
                sessions?: Array<{
                  id: string;
                  participants?: Array<{
                    id: string;
                    entries?: Array<{ kind: string }>;
                  }>;
                  events?: Array<{
                    type: string;
                    participantId?: string;
                  }>;
                  processedRemoteCommands?: Array<{ commandId: string }>;
                }>;
              };
            };
            const session = persisted.state?.sessions?.find(
              (item) => item.id === sessionId,
            );
            if (!session) return null;
            const participant = session.participants?.find(
              (item) => item.id === playerId,
            );
            return {
              processedCommands:
                session.processedRemoteCommands?.filter(
                  (item) => item.commandId === remoteCommandId,
                ).length ?? 0,
              rebuyEntries:
                participant?.entries?.filter((item) => item.kind === "rebuy")
                  .length ?? 0,
              rebuyEvents:
                session.events?.filter(
                  (item) =>
                    item.type === "rebuy-purchased" &&
                    item.participantId === playerId,
                ).length ?? 0,
            };
          },
          { sessionId, remoteCommandId: commandId, playerId: participantId },
        );

      await expect
        .poll(() => readStoredRebuyState(page), { timeout: 10_000 })
        .toEqual({
          processedCommands: 1,
          rebuyEntries: 1,
          rebuyEvents: 1,
        });

      // The first acknowledgement failed. Keep the durable command in the mock
      // queue, but stop delivering it to the old page while its context closes.
      apiState.suspendRemoteCommandDelivery = true;
      const managerStorageState = await context.storageState();
      await context.close();
      context = null;

      reopenedContext = await browser.newContext({
        storageState: managerStorageState,
      });
      const reopenedPage = await reopenedContext.newPage();
      await mockTournamentTvApi(reopenedContext, apiState);
      apiState.suspendRemoteCommandDelivery = false;

      await reopenedPage.goto(sessionUrl);
      await expect(
        reopenedPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает", { timeout: 10_000 });

      await expect
        .poll(() => apiState.remoteCommandAckAttempts[commandId] ?? 0, {
          timeout: 15_000,
        })
        .toBe(2);
      await expect
        .poll(() => apiState.remoteCommandAcks[commandId]?.status, {
          timeout: 10_000,
        })
        .toBe("applied");
      await expect.poll(() => apiState.pendingRemoteCommands).toEqual([]);

      await expect
        .poll(() => readStoredRebuyState(reopenedPage), { timeout: 10_000 })
        .toEqual({
          processedCommands: 1,
          rebuyEntries: 1,
          rebuyEvents: 1,
        });
    } finally {
      if (context) await context.close();
      if (reopenedContext) await reopenedContext.close();
    }
  });

  test("не теряет publisher lease при параллельном восстановлении из heartbeat и snapshot", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-12-20T12:00:00.000Z") });
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [],
      remoteCommandAcks: {},
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {},
      failRemoteAckOnce: false,
      simulatePublisherLeaseRecoveryRace: false,
      leaseMismatchRequests: 0,
      recoveryLeaseToken: null as string | null,
    };

    await mockTournamentTvApi(page.context(), apiState);

    await setupTournament(page);
    await page.getByRole("button", { name: "Включить ТВ-трансляцию" }).click();

    await expect(page.getByTestId("tournament-tv-share-url")).toBeVisible();
    await expect(page.getByTestId("tournament-tv-publisher-status")).toHaveText(
      "Трансляция работает",
    );

    await page.clock.fastForward(19_800);
    apiState.simulatePublisherLeaseRecoveryRace = true;
    apiState.activeLeaseToken = "expired-publisher-lease";

    const leaseRequestsBeforeRecovery = apiState.leaseRequests;
    await page
      .getByRole("button", { name: "Следующий уровень", exact: true })
      .click();
    await page.clock.fastForward(200);

    await expect
      .poll(() => apiState.leaseMismatchRequests, { timeout: 10_000 })
      .toBe(2);
    await expect(page.getByTestId("tournament-tv-publisher-status")).toHaveText(
      "Трансляция работает",
      { timeout: 10_000 },
    );
    await expect
      .poll(() => apiState.leaseRequests, { timeout: 10_000 })
      .toBe(leaseRequestsBeforeRecovery + 1);
    await expect.poll(() => apiState.revision, { timeout: 10_000 }).toBe(2);

    expect(apiState.activeLeaseToken).toBe(apiState.recoveryLeaseToken);
    expect(apiState.activeLeaseToken).not.toBe("expired-publisher-lease");
  });

  test("подтверждает финальное выбытие до остановки трансляции", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: true,
      events: [] as string[],
    };

    await mockTournamentTvApi(context, apiState);

    try {
      await setupTournament(page);
      await page
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      await expect(page.getByTestId("tournament-tv-share-url")).toBeVisible();
      await expect
        .poll(() => apiState.latestPayload?.participants.length)
        .toBe(2);

      const participant = apiState.latestPayload?.participants.find(
        (item) => item.displayName === "Анна",
      );
      expect(participant?.id).toBeTruthy();

      const commandId = "remote-final-elimination-command-001";
      apiState.pendingRemoteCommands.push({
        commandId,
        createdAt: Date.now(),
        command: {
          type: "participant.eliminate",
          participantId: participant?.id,
        },
      });

      await expect
        .poll(() => apiState.remoteCommandAckAttempts[commandId] ?? 0, {
          timeout: 15_000,
        })
        .toBeGreaterThanOrEqual(2);
      await expect
        .poll(() => apiState.remoteCommandAcks[commandId]?.status, {
          timeout: 15_000,
        })
        .toBe("applied");
      await expect.poll(() => apiState.stopped, { timeout: 10_000 }).toBe(true);

      expect(apiState.pendingRemoteCommands).toEqual([]);
      expect(apiState.events).toEqual([
        "command-ack-failed",
        "command-acknowledged",
        "stream-revoked",
      ]);
    } finally {
      await context.close();
    }
  });

  test("не допускает публикацию из двух вкладок организатора и передаёт управление после освобождения lease", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const ownerPage = await context.newPage();
    const secondaryPage = await context.newPage();
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: false,
      enforceSinglePublisherLease: true,
      leaseConflictCount: 0,
      snapshotLeaseTokens: [] as string[],
    };

    await mockTournamentTvApi(context, apiState);

    try {
      await setupTournament(ownerPage);
      await ownerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();

      await expect(
        ownerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");

      const ownerAnnaRow = ownerPage
        .getByTestId("tournament-participants-panel")
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await ownerAnnaRow
        .getByRole("button", { name: "Изменить стек Анна" })
        .click();
      await ownerPage
        .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
        .fill("14900");
      await ownerAnnaRow
        .getByRole("button", { name: "Сохранить стек" })
        .click();

      await expect
        .poll(
          () =>
            apiState.latestPayload?.participants.find(
              (participant) => participant.displayName === "Анна",
            )?.stack,
          { timeout: 10_000 },
        )
        .toBe(14_900);
      await expect
        .poll(() => apiState.snapshotLeaseTokens.length)
        .toBeGreaterThan(0);
      expect(new Set(apiState.snapshotLeaseTokens)).toEqual(
        new Set([PUBLISHER_LEASE_TOKEN]),
      );
      const ownerSnapshotRequests = apiState.snapshotRequests;

      const managerUrl = ownerPage.url();
      await secondaryPage.goto(managerUrl);
      const secondaryStatus = secondaryPage.getByTestId(
        "tournament-tv-publisher-status",
      );
      await expect(secondaryStatus).toHaveText("Управление в другой вкладке", {
        timeout: 10_000,
      });
      await expect(
        secondaryPage.getByRole("button", { name: "Запросить управление" }),
      ).toBeVisible();

      const secondaryAnnaRow = secondaryPage
        .getByTestId("tournament-participants-panel")
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await secondaryAnnaRow
        .getByRole("button", { name: "Изменить стек Анна" })
        .click();
      await secondaryPage
        .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
        .fill("13900");
      await secondaryAnnaRow
        .getByRole("button", { name: "Сохранить стек" })
        .click();
      await expect(secondaryAnnaRow).toContainText(/13\s?900/);
      await expect(
        ownerPage.getByRole("alert").filter({
          hasText:
            "Другая вкладка изменила сохранённые данные активного режима",
        }),
      ).toBeVisible();
      await secondaryPage.waitForTimeout(400);
      expect(apiState.snapshotRequests).toBe(ownerSnapshotRequests);
      expect(
        apiState.latestPayload?.participants.find(
          (participant) => participant.displayName === "Анна",
        )?.stack,
      ).toBe(14_900);

      await secondaryPage
        .getByRole("button", { name: "Запросить управление" })
        .click();
      await expect(secondaryStatus).toHaveText("Управление в другой вкладке");
      await expect.poll(() => apiState.leaseConflictCount).toBeGreaterThan(0);
      expect(apiState.activeLeaseToken).toBe(PUBLISHER_LEASE_TOKEN);
      expect(apiState.snapshotRequests).toBe(ownerSnapshotRequests);
      expect(new Set(apiState.snapshotLeaseTokens)).toEqual(
        new Set([PUBLISHER_LEASE_TOKEN]),
      );

      await ownerPage.close();
      // Closing a tab does not release the Redis lease immediately. Simulate
      // its expiry so the remaining organizer tab can acquire a fresh token.
      apiState.activeLeaseToken = null;

      await secondaryPage
        .getByRole("button", { name: "Запросить управление" })
        .click();
      await expect(
        secondaryPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");
      const replacementLeaseToken = apiState.activeLeaseToken;
      expect(replacementLeaseToken).toBeTruthy();
      expect(replacementLeaseToken).not.toBe(PUBLISHER_LEASE_TOKEN);

      const annaRow = secondaryPage
        .getByTestId("tournament-participants-panel")
        .getByTestId("tournament-participant-row")
        .filter({ hasText: "Анна" });
      await annaRow.getByRole("button", { name: "Изменить стек Анна" }).click();
      await secondaryPage
        .getByRole("spinbutton", { name: "Стек игрока Анна", exact: true })
        .fill("14800");
      await annaRow.getByRole("button", { name: "Сохранить стек" }).click();

      await expect
        .poll(
          () =>
            apiState.latestPayload?.participants.find(
              (participant) => participant.displayName === "Анна",
            )?.stack,
          { timeout: 10_000 },
        )
        .toBe(14_800);
      await expect
        .poll(() =>
          apiState.snapshotLeaseTokens.includes(replacementLeaseToken ?? ""),
        )
        .toBe(true);
      expect(
        apiState.snapshotLeaseTokens.every(
          (token) =>
            token === PUBLISHER_LEASE_TOKEN || token === replacementLeaseToken,
        ),
      ).toBe(true);
    } finally {
      await context.close();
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
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: true,
      activeLeaseToken: null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [],
      remoteCommandAcks: {},
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {},
      failRemoteAckOnce: false,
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

  test("сохраняет мобильный пульт и применяет ожидающую команду после перезапуска организатора", async ({
    browser,
  }) => {
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: false,
      remoteControlConnected: false,
      remotePhoneHeartbeatRequests: 0,
      remoteCommandPostRequests: 0,
      enforceSinglePublisherLease: true,
      leaseConflictCount: 0,
      suspendRemoteCommandDelivery: true,
    };
    let managerContext: BrowserContext | null = await browser.newContext();
    const remoteContext = await browser.newContext();
    let reopenedManagerContext: BrowserContext | null = null;

    try {
      const managerPage = await managerContext.newPage();
      const remotePage = await remoteContext.newPage();
      remotePage.setDefaultTimeout(10_000);
      await mockTournamentTvApi(managerContext, apiState);
      await mockTournamentTvApi(remoteContext, apiState);

      await setupTournament(managerPage);
      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");

      const sessionUrl = managerPage.url();
      const remoteShareUrl = await managerPage
        .getByTestId("tournament-remote-share-url")
        .inputValue();
      const managerStorageState = await managerContext.storageState();

      await remotePage.setViewportSize({ width: 390, height: 844 });
      await remotePage.goto(remoteShareUrl);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toContainText("Пульт подключён");
      await expect(
        remotePage.getByRole("button", { name: "Поставить на паузу" }),
      ).toBeEnabled();
      await remotePage
        .getByLabel("Имя оператора")
        .fill("Оператор тестового пульта");

      await remotePage
        .getByRole("button", { name: "Поставить на паузу" })
        .click();
      const commandNotice = remotePage.getByTestId(
        "tournament-remote-command-status",
      );
      await expect(commandNotice).toContainText("Ожидает подтверждения");
      await expect.poll(() => apiState.remoteCommandPostRequests).toBe(1);
      await expect.poll(() => apiState.pendingRemoteCommands.length).toBe(1);
      const queuedCommand = apiState.pendingRemoteCommands[0] as {
        commandId: string;
        command: { type: string };
        actor?: {
          actorName?: string;
          deviceId?: string;
          deviceLabel?: string;
        };
      };
      expect(queuedCommand.command.type).toBe("timer.pause");
      expect(queuedCommand.actor).toMatchObject({
        actorName: "Оператор тестового пульта",
        deviceId: expect.stringMatching(/^device-/),
        deviceLabel: expect.stringContaining("Chrome"),
      });
      expect(
        apiState.remoteCommandAcks[queuedCommand.commandId],
      ).toBeUndefined();

      await managerContext.close();
      managerContext = null;

      reopenedManagerContext = await browser.newContext({
        storageState: managerStorageState,
      });
      await mockTournamentTvApi(reopenedManagerContext, apiState);
      const reopenedManagerPage = await reopenedManagerContext.newPage();
      await reopenedManagerPage.goto(sessionUrl);

      const publisherStatus = reopenedManagerPage.getByTestId(
        "tournament-tv-publisher-status",
      );
      await expect(publisherStatus).toHaveText("Управление в другой вкладке", {
        timeout: 10_000,
      });
      await expect(
        reopenedManagerPage.getByRole("button", {
          name: "Запросить управление",
        }),
      ).toBeVisible();
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toContainText("Пульт подключён");
      expect(apiState.remoteControlConnected).toBe(true);
      expect(apiState.activeLeaseToken).toBe(PUBLISHER_LEASE_TOKEN);
      expect(apiState.pendingRemoteCommands).toHaveLength(1);
      expect(
        apiState.remoteCommandAcks[queuedCommand.commandId],
      ).toBeUndefined();

      // The old publisher lease remains valid until its Redis TTL expires.
      // Keep the mobile remote lease alive while simulating that expiry.
      apiState.activeLeaseToken = null;
      apiState.suspendRemoteCommandDelivery = false;
      await reopenedManagerPage
        .getByRole("button", { name: "Запросить управление" })
        .click();

      await expect(publisherStatus).toHaveText("Трансляция работает");
      await expect(commandNotice).toContainText("Команда выполнена", {
        timeout: 10_000,
      });
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toContainText("Пульт подключён");
      await expect
        .poll(() => apiState.latestPayload?.timer.isPaused)
        .toBe(true);
      expect(apiState.remoteCommandPostRequests).toBe(1);
      expect(apiState.remoteCommandAckAttempts[queuedCommand.commandId]).toBe(
        1,
      );
      expect(apiState.remoteCommandAcks[queuedCommand.commandId]?.status).toBe(
        "applied",
      );
      expect(apiState.pendingRemoteCommands).toEqual([]);
      expect(apiState.remoteControlConnected).toBe(true);

      await reopenedManagerPage.getByTestId("tournament-report-link").click();
      await expect(reopenedManagerPage).toHaveURL(
        (url) =>
          url.pathname === "/tournaments/report" && url.searchParams.has("id"),
      );
      const remotePauseEvent = reopenedManagerPage
        .getByTestId("tournament-report-operation-history")
        .locator('[data-event-type="timer-paused"]');
      await expect(remotePauseEvent).toContainText("Оператор тестового пульта");
      await expect(remotePauseEvent).toContainText("Источник: Мобильный пульт");
      await expect(remotePauseEvent).toContainText(/Устройство:.*Chrome/);
      await expect(remotePauseEvent).toContainText(/ID: device-/);
    } finally {
      if (managerContext) await managerContext.close();
      await remoteContext.close();
      if (reopenedManagerContext) await reopenedManagerContext.close();
    }
  });

  test("останавливает мобильный пульт после выбытия последнего соперника", async ({
    browser,
  }) => {
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: false,
      remoteControlConnected: false,
      remotePhoneHeartbeatRequests: 0,
      remoteCommandPostRequests: 0,
      enforceSinglePublisherLease: true,
      leaseConflictCount: 0,
      events: [] as string[],
    };
    const managerContext = await browser.newContext();
    const remoteContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    const remotePage = await remoteContext.newPage();

    try {
      await mockTournamentTvApi(managerContext, apiState);
      await mockTournamentTvApi(remoteContext, apiState);

      await setupTournament(managerPage);
      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");

      await expect
        .poll(() => apiState.latestPayload?.participants.length)
        .toBe(2);
      const opponent = apiState.latestPayload?.participants.find(
        (participant) => participant.displayName === "Борис",
      );
      expect(opponent?.id).toBeTruthy();

      const remoteShareUrl = await managerPage
        .getByTestId("tournament-remote-share-url")
        .inputValue();
      await remotePage.setViewportSize({ width: 390, height: 844 });
      await remotePage.goto(remoteShareUrl);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toHaveText("Пульт подключён");
      await expect(
        remotePage.getByRole("button", { name: "Поставить на паузу" }),
      ).toBeEnabled();

      await remotePage
        .getByTestId("tournament-remote-player")
        .selectOption(opponent?.id ?? "");
      await remotePage
        .getByRole("button", { name: "Отметить выбытие" })
        .click();
      await remotePage
        .getByRole("button", { name: "Подтвердить выбытие" })
        .click();

      await expect.poll(() => apiState.remoteCommandPostRequests).toBe(1);
      const queuedCommand = apiState.pendingRemoteCommands[0] as {
        commandId: string;
        command: { type: string; participantId: string };
      };
      expect(queuedCommand.command).toEqual({
        type: "participant.eliminate",
        participantId: opponent?.id,
      });

      await expect
        .poll(
          () => apiState.remoteCommandAcks[queuedCommand.commandId]?.status,
          {
            timeout: 15_000,
          },
        )
        .toBe("applied");
      await expect.poll(() => apiState.stopped, { timeout: 15_000 }).toBe(true);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toHaveText("Трансляция остановлена", { timeout: 15_000 });
      await expect(
        remotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Команда выполнена");

      const remoteTimer = remotePage.getByTestId("tournament-remote-timer");
      const frozenTimer = await remoteTimer.innerText();
      await remotePage.waitForTimeout(1_500);
      await expect(remoteTimer).toHaveText(frozenTimer);
      await expect(
        remotePage.getByRole("button", { name: "Продолжить таймер" }),
      ).toBeDisabled();
      await expect(
        remotePage.getByRole("button", { name: "Отметить выбытие" }),
      ).toBeDisabled();
      await expect(
        remotePage.getByRole("button", { name: "Освободить пульт" }),
      ).toHaveCount(0);

      expect(apiState.remoteCommandAckAttempts[queuedCommand.commandId]).toBe(
        1,
      );
      expect(apiState.pendingRemoteCommands).toEqual([]);
      expect(apiState.events).toEqual([
        "command-acknowledged",
        "stream-revoked",
      ]);
    } finally {
      await managerContext.close();
      await remoteContext.close();
    }
  });

  test("повторяет подтверждение финального выбытия с мобильного пульта до остановки трансляции", async ({
    browser,
  }) => {
    const apiState = {
      latestPayload: null as SnapshotPayload | null,
      revision: 0,
      stopped: false,
      claimUnavailableOnce: false,
      viewerUnavailable: false,
      heartbeatUnauthorizedOnce: false,
      activeLeaseToken: null as string | null,
      leaseRequests: 0,
      heartbeatRequests: 0,
      snapshotRequests: 0,
      viewerGetRequests: 0,
      viewerClaimRequests: 0,
      pendingRemoteCommands: [] as unknown[],
      remoteCommandAcks: {} as Record<
        string,
        { status: string; message?: string }
      >,
      remoteCommandPollRequests: 0,
      remoteCommandAckAttempts: {} as Record<string, number>,
      failRemoteAckOnce: true,
      events: [] as string[],
      remoteControlConnected: false,
      remotePhoneHeartbeatRequests: 0,
      remoteCommandPostRequests: 0,
      enforceSinglePublisherLease: true,
      leaseConflictCount: 0,
    };
    const managerContext = await browser.newContext();
    const remoteContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    const remotePage = await remoteContext.newPage();

    try {
      await mockTournamentTvApi(managerContext, apiState);
      await mockTournamentTvApi(remoteContext, apiState);

      await setupTournament(managerPage);
      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");

      await expect
        .poll(() => apiState.latestPayload?.participants.length)
        .toBe(2);
      const opponent = apiState.latestPayload?.participants.find(
        (participant) => participant.displayName === "Борис",
      );
      expect(opponent?.id).toBeTruthy();

      const remoteShareUrl = await managerPage
        .getByTestId("tournament-remote-share-url")
        .inputValue();
      await remotePage.setViewportSize({ width: 390, height: 844 });
      await remotePage.goto(remoteShareUrl);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toHaveText("Пульт подключён");

      await remotePage
        .getByTestId("tournament-remote-player")
        .selectOption(opponent?.id ?? "");
      await remotePage
        .getByRole("button", { name: "Отметить выбытие" })
        .click();
      await remotePage
        .getByRole("button", { name: "Подтвердить выбытие" })
        .click();

      await expect.poll(() => apiState.remoteCommandPostRequests).toBe(1);
      const queuedCommand = apiState.pendingRemoteCommands[0] as {
        commandId: string;
        command: { type: string; participantId: string };
      };
      expect(queuedCommand.command).toEqual({
        type: "participant.eliminate",
        participantId: opponent?.id,
      });

      await expect
        .poll(
          () => apiState.remoteCommandAckAttempts[queuedCommand.commandId] ?? 0,
        )
        .toBe(1);
      expect(apiState.events).toEqual(["command-ack-failed"]);
      expect(
        apiState.remoteCommandAcks[queuedCommand.commandId],
      ).toBeUndefined();
      expect(apiState.pendingRemoteCommands).toHaveLength(1);
      expect(apiState.stopped).toBe(false);
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toHaveText("Пульт подключён");
      await expect(
        remotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Ожидает подтверждения");

      await expect
        .poll(
          () => apiState.remoteCommandAckAttempts[queuedCommand.commandId] ?? 0,
          { timeout: 15_000 },
        )
        .toBeGreaterThanOrEqual(2);
      await expect
        .poll(
          () => apiState.remoteCommandAcks[queuedCommand.commandId]?.status,
          {
            timeout: 15_000,
          },
        )
        .toBe("applied");
      await expect.poll(() => apiState.stopped, { timeout: 15_000 }).toBe(true);
      await expect(
        remotePage.getByTestId("tournament-remote-status"),
      ).toHaveText("Трансляция остановлена", { timeout: 15_000 });
      await expect(
        remotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Команда выполнена");

      const remoteTimer = remotePage.getByTestId("tournament-remote-timer");
      const frozenTimer = await remoteTimer.innerText();
      await remotePage.waitForTimeout(1_500);
      await expect(remoteTimer).toHaveText(frozenTimer);
      await expect(
        remotePage.getByRole("button", { name: "Продолжить таймер" }),
      ).toBeDisabled();
      await expect(
        remotePage.getByRole("button", { name: "Отметить выбытие" }),
      ).toBeDisabled();

      expect(apiState.remoteCommandPostRequests).toBe(1);
      expect(apiState.remoteCommandAckAttempts[queuedCommand.commandId]).toBe(
        2,
      );
      expect(apiState.pendingRemoteCommands).toEqual([]);
      expect(apiState.events).toEqual([
        "command-ack-failed",
        "command-acknowledged",
        "stream-revoked",
      ]);
    } finally {
      await managerContext.close();
      await remoteContext.close();
    }
  });

  test("передаёт мобильное управление новому телефону после истечения аренды старого", async ({
    browser,
  }) => {
    test.skip(
      process.env.TOURNAMENT_TV_REDIS_E2E !== "1",
      "This browser-to-Redis scenario runs when the CI Redis service is enabled.",
    );
    test.setTimeout(60_000);

    const redisUrl =
      process.env.TOURNAMENT_TV_REDIS_URL ?? "redis://127.0.0.1:6379";
    const redisKeyPrefix =
      process.env.TOURNAMENT_TV_REDIS_KEY_PREFIX ?? "twosevencall:tv:e2e";
    const redis = createClient({
      url: redisUrl,
      socket: { connectTimeout: 5_000 },
    });
    redis.on("error", (error) => {
      process.stderr.write(`Redis E2E connection error: ${error.name}\n`);
    });

    let managerContext: BrowserContext | null = null;
    let oldRemoteContext: BrowserContext | null = null;
    let newRemoteContext: BrowserContext | null = null;
    const cleanupKeys: string[] = [];

    try {
      await redis.connect();

      managerContext = await browser.newContext();
      oldRemoteContext = await browser.newContext();
      newRemoteContext = await browser.newContext();
      const managerPage = await managerContext.newPage();
      const oldRemotePage = await oldRemoteContext.newPage();
      const newRemotePage = await newRemoteContext.newPage();
      oldRemotePage.setDefaultTimeout(10_000);
      newRemotePage.setDefaultTimeout(10_000);

      await setupTournament(managerPage);
      const sessionId = new URL(managerPage.url()).searchParams.get("id");
      if (!sessionId) {
        throw new Error("The running tournament session ID is missing.");
      }

      await managerPage
        .getByRole("button", { name: "Включить ТВ-трансляцию" })
        .click();
      await expect(
        managerPage.getByTestId("tournament-tv-publisher-status"),
      ).toHaveText("Трансляция работает");

      const remoteShareUrl = await managerPage
        .getByTestId("tournament-remote-share-url")
        .inputValue();
      const streamId = new URL(remoteShareUrl).searchParams.get("id");
      if (!streamId) {
        throw new Error("The created mobile remote stream ID is missing.");
      }

      const streamKey = `${redisKeyPrefix}:stream:${streamId}`;
      const remoteLeaseKey = `${streamKey}:remote-control-lease`;
      const remoteQueueKey = `${streamKey}:remote:pending`;
      cleanupKeys.push(
        streamKey,
        `${streamKey}:publisher-lease`,
        remoteLeaseKey,
        remoteQueueKey,
      );

      await oldRemotePage.setViewportSize({ width: 390, height: 844 });
      await oldRemotePage.clock.install();
      await oldRemotePage.goto(remoteShareUrl);
      const oldRemoteStatus = oldRemotePage.getByTestId(
        "tournament-remote-status",
      );
      await expect(oldRemoteStatus).toContainText("Пульт подключён");

      const remoteCookieName = `tv_remote_${streamId}`;
      const oldRemoteCookie = (await oldRemoteContext.cookies()).find(
        (cookie) => cookie.name === remoteCookieName,
      );
      if (!oldRemoteCookie) {
        throw new Error("The first phone remote-session cookie is missing.");
      }

      const initialRemoteLeaseTtl = Number(
        await redis.sendCommand(["TTL", remoteLeaseKey]),
      );
      expect(initialRemoteLeaseTtl).toBeGreaterThan(0);
      expect(initialRemoteLeaseTtl).toBeLessThanOrEqual(45);

      // The first phone loses the network. The production remote lease is
      // 45 seconds; shorten its remaining Redis TTL to keep this E2E test fast.
      await oldRemoteContext.setOffline(true);
      await oldRemotePage.clock.fastForward(20_000);
      await expect(oldRemoteStatus).toContainText("Нет соединения");

      await expect(
        redis.sendCommand(["PEXPIRE", remoteLeaseKey, "100"]),
      ).resolves.toBe(1);
      await expect
        .poll(() => redis.get(remoteLeaseKey), { timeout: 5_000 })
        .toBeNull();

      await newRemotePage.setViewportSize({ width: 390, height: 844 });
      await newRemotePage.goto(remoteShareUrl);
      const newRemoteStatus = newRemotePage.getByTestId(
        "tournament-remote-status",
      );
      await expect(newRemoteStatus).toContainText("Пульт подключён");

      const newRemoteCookie = (await newRemoteContext.cookies()).find(
        (cookie) => cookie.name === remoteCookieName,
      );
      if (!newRemoteCookie) {
        throw new Error(
          "The replacement phone remote-session cookie is missing.",
        );
      }
      expect(newRemoteCookie.value).not.toBe(oldRemoteCookie.value);
      expect(await redis.get(remoteLeaseKey)).toBe(
        createHash("sha256").update(newRemoteCookie.value).digest("hex"),
      );

      const oldClaimStatuses: number[] = [];
      oldRemotePage.on("response", (response) => {
        if (
          response.request().method() === "POST" &&
          response.url().endsWith("/remote/claim")
        ) {
          oldClaimStatuses.push(response.status());
        }
      });

      await oldRemoteContext.setOffline(false);
      // Reloading makes the old device try its stored capability again. Redis
      // must reject that stale session now owned by the replacement phone.
      await oldRemotePage.reload();
      await expect(oldRemoteStatus).toContainText("Пульт уже используется");
      expect(oldClaimStatuses).toContain(423);

      const staleCommandStatus = await oldRemotePage.evaluate(
        async ({ currentStreamId, commandId, createdAt }) => {
          const response = await fetch(
            `/api/tournament-tv/streams/${currentStreamId}/remote/commands`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                commandId,
                createdAt,
                command: { type: "timer.pause" },
              }),
              credentials: "same-origin",
            },
          );
          return response.status;
        },
        {
          currentStreamId: streamId,
          commandId: "S".repeat(32),
          createdAt: Date.now(),
        },
      );
      expect(staleCommandStatus).toBe(401);
      expect(await redis.lLen(remoteQueueKey)).toBe(0);

      const staleRelease = await oldRemotePage.evaluate(
        async (currentStreamId) => {
          const response = await fetch(
            `/api/tournament-tv/streams/${currentStreamId}/remote/release`,
            {
              method: "POST",
              credentials: "same-origin",
            },
          );
          return {
            status: response.status,
            body: await response.json(),
          };
        },
        streamId,
      );
      expect(staleRelease).toEqual({
        status: 200,
        body: { status: "already-released" },
      });
      expect(await redis.get(remoteLeaseKey)).toBe(
        createHash("sha256").update(newRemoteCookie.value).digest("hex"),
      );

      const submittedCommandIds: string[] = [];
      newRemotePage.on("request", (request) => {
        if (
          request.method() === "POST" &&
          new URL(request.url()).pathname ===
            `/api/tournament-tv/streams/${streamId}/remote/commands`
        ) {
          const body = request.postDataJSON() as { commandId: string };
          submittedCommandIds.push(body.commandId);
        }
      });
      await newRemotePage
        .getByLabel("Имя оператора")
        .fill("Оператор нового телефона");
      await newRemotePage
        .getByRole("button", { name: "Поставить на паузу" })
        .click();
      await expect(
        newRemotePage.getByTestId("tournament-remote-command-status"),
      ).toContainText("Команда выполнена", { timeout: 15_000 });
      await expect(newRemoteStatus).toContainText("Пульт подключён");
      const uniqueSubmittedCommandIds = [...new Set(submittedCommandIds)];
      expect(uniqueSubmittedCommandIds).toHaveLength(1);

      const [commandId] = uniqueSubmittedCommandIds;
      if (!commandId) {
        throw new Error("The replacement phone command ID is missing.");
      }
      cleanupKeys.push(
        `${streamKey}:remote:command:${commandId}`,
        `${streamKey}:remote:command:${commandId}:status`,
      );

      const readAppliedCommandState = () =>
        managerPage.evaluate(
          ({ currentSessionId, remoteCommandId }) => {
            const raw = window.localStorage.getItem("raise-up-tournaments");
            if (!raw) return null;
            const persisted = JSON.parse(raw) as {
              state?: {
                sessions?: Array<{
                  id: string;
                  events?: Array<{ type: string }>;
                  processedRemoteCommands?: Array<{ commandId: string }>;
                }>;
              };
            };
            const session = persisted.state?.sessions?.find(
              (item) => item.id === currentSessionId,
            );
            if (!session) return null;
            return {
              processedCommandCount:
                session.processedRemoteCommands?.filter(
                  (item) => item.commandId === remoteCommandId,
                ).length ?? 0,
              timerPausedEventCount:
                session.events?.filter((item) => item.type === "timer-paused")
                  .length ?? 0,
            };
          },
          { currentSessionId: sessionId, remoteCommandId: commandId },
        );

      await expect.poll(readAppliedCommandState, { timeout: 10_000 }).toEqual({
        processedCommandCount: 1,
        timerPausedEventCount: 1,
      });
      await expect
        .poll(() => redis.lLen(remoteQueueKey), { timeout: 10_000 })
        .toBe(0);
      expect(await redis.get(remoteLeaseKey)).toBe(
        createHash("sha256").update(newRemoteCookie.value).digest("hex"),
      );
    } finally {
      if (managerContext) await managerContext.close();
      if (oldRemoteContext) await oldRemoteContext.close();
      if (newRemoteContext) await newRemoteContext.close();
      if (redis.isOpen) {
        try {
          if (cleanupKeys.length > 0) await redis.del(cleanupKeys);
        } finally {
          await redis.quit();
        }
      }
    }
  });
});
