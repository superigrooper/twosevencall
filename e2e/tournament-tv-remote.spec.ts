import { expect, test } from "@playwright/test";

const streamId = "remote_stream_id_123456789012";
const remoteToken = "r".repeat(43);
const viewerToken = "v".repeat(43);

const snapshot = {
  schemaVersion: 1,
  capturedAt: Date.now(),
  currentRowIndex: 0,
  levelCount: 2,
  tournament: {
    name: "Тестовый турнир",
    status: "running" as const,
  },
  timer: {
    isPaused: false,
    remainingSecondsAtCapture: 180,
  },
  currentLevel: {
    label: "Уровень 1",
    levelNumber: 1,
    isBreak: false,
    smallBlind: 10,
    bigBlind: 20,
    ante: 2,
    durationMinutes: 15,
  },
  nextLevel: {
    label: "Уровень 2",
    levelNumber: 2,
    isBreak: false,
    smallBlind: 20,
    bigBlind: 40,
    ante: 4,
    durationMinutes: 15,
  },
  participants: [
    {
      id: "player-1",
      displayName: "Анна",
      status: "active" as "active" | "eliminated",
      stack: 5_000,
      finishPlace: null as number | null,
    },
  ],
  stats: {
    activePlayers: 1,
    registeredPlayers: 1,
    averageStack: 5_000,
    averageStackInBigBlinds: 250,
  },
};

test("замораживает мобильный таймер после остановки ТВ-трансляции", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let streamRevoked = false;

  await page.route("**/api/tournament-tv/streams/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const basePath = `/api/tournament-tv/streams/${streamId}`;

    if (
      request.method() === "POST" &&
      (url.pathname === `${basePath}/remote/claim` ||
        url.pathname === `${basePath}/claim`)
    ) {
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/heartbeat`
    ) {
      await route.fulfill({ json: { status: "connected" } });
      return;
    }

    if (request.method() === "GET" && url.pathname === basePath) {
      if (streamRevoked) {
        await route.fulfill({
          status: 410,
          json: { error: "stream_unavailable" },
        });
        return;
      }

      const serverNow = Date.now();
      await route.fulfill({
        json: {
          snapshot: {
            ...snapshot,
            revision: 1,
            publishedAt: serverNow,
            serverDeadlineAt: serverNow + 60_000,
          },
          serverNow,
          lastHeartbeatAt: serverNow,
          connectionStatus: "online",
        },
      });
      return;
    }

    await route.fulfill({
      status: 404,
      json: { error: "not_found" },
    });
  });

  await page.goto(
    `/tournaments/remote?id=${streamId}#remote=${remoteToken}&viewer=${viewerToken}`,
  );

  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  const timer = page.getByTestId("tournament-remote-timer");
  await expect(timer).toHaveText("01:00");

  streamRevoked = true;
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Трансляция остановлена",
    { timeout: 5_000 },
  );

  const stoppedTime = await timer.textContent();
  await page.waitForTimeout(1_200);
  await expect(timer).toHaveText(stoppedTime ?? "");
});

test("mobile remote claims its tokens and sends acknowledged manager commands", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const submittedCommands: Array<Record<string, unknown>> = [];
  const submittedCommandIds: string[] = [];
  const submittedCommandActors: Array<{
    commandId: string;
    actor?: Record<string, unknown>;
  }> = [];
  const submittedCommandTimestamps: Array<{
    commandId: string;
    createdAt: number;
  }> = [];
  const commandStatusReads = new Map<string, number>();
  let dropFirstCommandResponse = true;
  let droppedRebuyCommandId: string | null = null;
  let remoteClaimCount = 0;
  let remoteHeartbeatCount = 0;
  let remoteReleaseCount = 0;
  let holdRemoteRelease = false;
  let acknowledgeInitialPauseCommand = false;
  let notifyRemoteReleaseStarted: () => void = () => {};
  let resolveHeldRemoteRelease: () => void = () => {};
  const remoteReleaseStarted = new Promise<void>((resolve) => {
    notifyRemoteReleaseStarted = resolve;
  });
  const heldRemoteRelease = new Promise<void>((resolve) => {
    resolveHeldRemoteRelease = resolve;
  });
  let snapshotUnavailable = false;

  await page.route("**/api/tournament-tv/streams/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const basePath = `/api/tournament-tv/streams/${streamId}`;
    const path = url.pathname;

    if (request.method() === "POST" && path === `${basePath}/remote/claim`) {
      remoteClaimCount += 1;
      if (remoteClaimCount === 2) {
        await route.fulfill({
          status: 423,
          json: { error: "remote_control_busy" },
        });
        return;
      }
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (request.method() === "POST" && path === `${basePath}/claim`) {
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (request.method() === "POST" && path === `${basePath}/remote/release`) {
      remoteReleaseCount += 1;
      if (holdRemoteRelease) {
        notifyRemoteReleaseStarted?.();
        await heldRemoteRelease;
      }
      await route.fulfill({ json: { status: "released" } });
      return;
    }

    if (
      request.method() === "POST" &&
      path === `${basePath}/remote/heartbeat`
    ) {
      remoteHeartbeatCount += 1;
      await route.fulfill({
        status: remoteHeartbeatCount === 1 ? 423 : 200,
        json: { status: "connected" },
      });
      return;
    }

    if (request.method() === "POST" && path === `${basePath}/remote/commands`) {
      const body = request.postDataJSON() as {
        commandId: string;
        command: Record<string, unknown>;
        createdAt: number;
        actor?: Record<string, unknown>;
      };
      submittedCommandIds.push(body.commandId);
      submittedCommandActors.push({
        commandId: body.commandId,
        actor: body.actor,
      });
      submittedCommandTimestamps.push({
        commandId: body.commandId,
        createdAt: body.createdAt,
      });
      expect(Number.isSafeInteger(body.createdAt)).toBe(true);
      expect(body.createdAt).toBeGreaterThan(0);
      if (dropFirstCommandResponse) {
        dropFirstCommandResponse = false;
        submittedCommands.push(body.command);
        // Simulate Redis accepting the command while the response is lost.
        await route.abort("failed");
        return;
      }
      if (
        body.command.type === "participant.rebuy" &&
        droppedRebuyCommandId === null
      ) {
        // Simulate a request that never reached the queue. The client must retry
        // the identical command ID after the status endpoint returns 404.
        droppedRebuyCommandId = body.commandId;
        await route.abort("failed");
        return;
      }
      submittedCommands.push(body.command);
      await route.fulfill({
        status: 202,
        json: {
          command: {
            commandId: body.commandId,
            status: "pending",
            createdAt: Date.now(),
            completedAt: null,
            message: null,
          },
        },
      });
      return;
    }

    if (
      request.method() === "GET" &&
      path.startsWith(`${basePath}/remote/commands/`)
    ) {
      const commandId = path.slice(`${basePath}/remote/commands/`.length);
      const readCount = (commandStatusReads.get(commandId) ?? 0) + 1;
      commandStatusReads.set(commandId, readCount);
      if (commandId === droppedRebuyCommandId && readCount === 1) {
        await route.fulfill({
          status: 404,
          json: { error: "remote_command_not_found" },
        });
        return;
      }
      const isInitialPauseCommand = commandId === submittedCommandIds[0];
      const status = isInitialPauseCommand
        ? acknowledgeInitialPauseCommand
          ? "applied"
          : "pending"
        : readCount <= (commandId === droppedRebuyCommandId ? 2 : 1)
          ? "pending"
          : "applied";
      await route.fulfill({
        json: {
          command: {
            commandId,
            status,
            createdAt: Date.now() - 1_000,
            completedAt: status === "pending" ? null : Date.now(),
            message: status === "pending" ? null : "Изменение принято.",
          },
        },
      });
      return;
    }

    if (request.method() === "GET" && path === basePath) {
      if (snapshotUnavailable) {
        await route.fulfill({
          status: 503,
          json: { error: "service_unavailable" },
        });
        return;
      }
      await route.fulfill({
        json: {
          snapshot: {
            ...snapshot,
            revision: 1,
            publishedAt: Date.now(),
            serverDeadlineAt: Date.now() + 180_000,
          },
          serverNow: Date.now(),
          lastHeartbeatAt: Date.now(),
          connectionStatus: "online",
        },
      });
      return;
    }

    await route.fulfill({
      status: 404,
      json: { error: "not_found", message: "Unexpected test request." },
    });
  });

  await page.goto(
    `/tournaments/remote?id=${streamId}#remote=${remoteToken}&viewer=${viewerToken}`,
  );

  await expect(
    page.getByRole("heading", { name: "Мобильный пульт" }),
  ).toBeVisible();
  await expect(page.getByText("Тестовый турнир")).toBeVisible();
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/tournaments/remote" &&
      url.searchParams.get("id") === streamId &&
      url.hash === "",
  );

  await page.reload();
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  await page.getByLabel("Имя оператора").fill("Тестовый оператор пульта");
  expect(remoteClaimCount).toBe(3);
  expect(remoteHeartbeatCount).toBe(1);

  await page.getByRole("button", { name: "Поставить на паузу" }).click();
  await expect(
    page.getByRole("button", { name: "Поставить на паузу" }),
  ).toBeDisabled();
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Ожидает подтверждения");

  acknowledgeInitialPauseCommand = true;
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Команда выполнена");
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Пауза");
  expect(submittedCommandIds).toHaveLength(1);
  expect(submittedCommandIds[0]).toMatch(/^[a-f0-9]{48}$/);
  const initialPauseActors = submittedCommandActors.filter(
    (item) => item.commandId === submittedCommandIds[0],
  );
  expect(initialPauseActors.length).toBeGreaterThan(0);
  expect(initialPauseActors[0].actor).toMatchObject({
    actorName: "Тестовый оператор пульта",
    deviceId: expect.stringMatching(/^device-/),
    deviceLabel: expect.stringContaining("Chrome"),
  });
  expect(
    initialPauseActors.every(
      (item) =>
        JSON.stringify(item.actor) ===
        JSON.stringify(initialPauseActors[0].actor),
    ),
  ).toBe(true);

  await page.getByRole("button", { name: "Ребай" }).click();
  const rebuyDialog = page.getByRole("alertdialog");
  await expect(rebuyDialog).toContainText("Подтвердить ребай?");
  await expect(rebuyDialog).toContainText("Анна");
  await rebuyDialog.getByRole("button", { name: "Отмена" }).click();
  expect(submittedCommands).toEqual([{ type: "timer.pause" }]);

  await page.getByRole("button", { name: "Ребай" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Подтвердить ребай" })
    .click();
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Команда выполнена");
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Ребай: Анна");

  await page.getByRole("button", { name: "Аддон" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Подтвердить аддон" })
    .click();
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Команда выполнена");
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Аддон: Анна");

  expect(submittedCommands).toEqual([
    { type: "timer.pause" },
    { type: "participant.rebuy", participantId: "player-1" },
    { type: "participant.addon", participantId: "player-1" },
  ]);
  expect(submittedCommandIds).toHaveLength(4);
  expect(submittedCommandIds[1]).toBe(submittedCommandIds[2]);
  expect(new Set(submittedCommandIds).size).toBe(3);
  const retriedRebuyTimestamps = submittedCommandTimestamps.filter(
    (item) => item.commandId === droppedRebuyCommandId,
  );
  expect(retriedRebuyTimestamps).toHaveLength(2);
  expect(retriedRebuyTimestamps[0].createdAt).toBe(
    retriedRebuyTimestamps[1].createdAt,
  );
  snapshot.participants[0].status = "eliminated";
  snapshot.participants[0].finishPlace = 2;
  snapshot.stats.activePlayers = 0;
  const reinstateButton = page.getByRole("button", {
    name: "Вернуть в игру",
    exact: true,
  });
  await expect(reinstateButton).toBeVisible({ timeout: 5_000 });
  await reinstateButton.click();
  const reinstateDialog = page.getByRole("alertdialog");
  await expect(reinstateDialog).toContainText(
    "Места выбывших участников могут измениться.",
  );
  await reinstateDialog.getByRole("button", { name: "Отмена" }).click();
  expect(submittedCommands).toHaveLength(3);

  await reinstateButton.click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Вернуть в игру" })
    .click();
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Команда выполнена");
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Возврат: Анна");
  expect(submittedCommands[3]).toEqual({
    type: "participant.reinstate",
    participantId: "player-1",
  });

  snapshotUnavailable = true;
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Нет соединения",
  );
  const retryButton = page.getByTestId("tournament-remote-retry");
  await expect(retryButton).toBeVisible();

  await page.getByRole("button", { name: "Поставить на паузу" }).click();
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("В очереди на телефоне");
  const locallyQueued = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw
      ? (JSON.parse(raw) as {
          commandId: string;
          command: { type: string };
          createdAt: number;
          deliveryState: string;
        })
      : null;
  }, `twosevencall:tv-remote-command:v2:${streamId}`);
  expect(locallyQueued).toMatchObject({
    command: { type: "timer.pause" },
    deliveryState: "local",
  });
  expect(typeof locallyQueued?.createdAt).toBe("number");
  expect(submittedCommands).toEqual([
    { type: "timer.pause" },
    { type: "participant.rebuy", participantId: "player-1" },
    { type: "participant.addon", participantId: "player-1" },
    { type: "participant.reinstate", participantId: "player-1" },
  ]);

  // A local pause survives a full reload without being sent while offline.
  await page.reload();
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Нет соединения",
  );
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("В очереди на телефоне");
  const restoredQueued = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as { commandId: string }) : null;
  }, `twosevencall:tv-remote-command:v2:${streamId}`);
  expect(restoredQueued?.commandId).toBe(locallyQueued?.commandId);
  expect(submittedCommands).toHaveLength(4);

  snapshotUnavailable = false;
  await retryButton.click();
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Команда выполнена");
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Пауза");
  await expect.poll(() => submittedCommands.length).toBe(5);
  expect(submittedCommands[4]).toEqual({ type: "timer.pause" });
  expect(submittedCommandIds[5]).toBe(locallyQueued?.commandId);
  const queuedPauseSubmissions = submittedCommandTimestamps.filter(
    (item) => item.commandId === locallyQueued?.commandId,
  );
  expect(queuedPauseSubmissions).toHaveLength(1);
  expect(queuedPauseSubmissions[0].createdAt).toBe(locallyQueued?.createdAt);

  holdRemoteRelease = true;
  await page.getByRole("button", { name: "Освободить пульт" }).click();
  await remoteReleaseStarted;
  await expect(
    page.getByRole("button", { name: "Поставить на паузу" }),
  ).toBeDisabled();
  resolveHeldRemoteRelease();
  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт отключён",
  );
  await expect(
    page.getByText(
      "Управление освобождено. Теперь можно подключить другое устройство.",
    ),
  ).toBeVisible();
  expect(remoteReleaseCount).toBe(1);
  await expect(
    page.getByRole("button", { name: "Освободить пульт" }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => window.sessionStorage.getItem(key),
        `twosevencall:tv-remote-session:v1:${streamId}`,
      ),
    )
    .toBeNull();
});

test("does not re-enqueue an expired state-dependent command after reconnect", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const commandId = "a".repeat(48);
  const localStorageKey = `twosevencall:tv-remote-command:v2:${streamId}`;
  const createdAt = Date.now() - 31_000;
  let commandPostCount = 0;

  await page.addInitScript(
    ({ key, pending }) => {
      window.localStorage.setItem(key, JSON.stringify(pending));
    },
    {
      key: localStorageKey,
      pending: {
        commandId,
        command: { type: "participant.rebuy", participantId: "player-1" },
        label: "Ребай: Анна",
        createdAt,
        deliveryState: "sending",
      },
    },
  );

  await page.route("**/api/tournament-tv/streams/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const basePath = `/api/tournament-tv/streams/${streamId}`;

    if (
      request.method() === "POST" &&
      (url.pathname === `${basePath}/remote/claim` ||
        url.pathname === `${basePath}/claim` ||
        url.pathname === `${basePath}/remote/heartbeat`)
    ) {
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (request.method() === "GET" && url.pathname === basePath) {
      const serverNow = Date.now();
      await route.fulfill({
        json: {
          snapshot: {
            ...snapshot,
            revision: 1,
            publishedAt: serverNow,
            serverDeadlineAt: serverNow + 180_000,
          },
          serverNow,
          lastHeartbeatAt: serverNow,
          connectionStatus: "online",
        },
      });
      return;
    }

    if (
      request.method() === "GET" &&
      url.pathname === `${basePath}/remote/commands/${commandId}`
    ) {
      await route.fulfill({
        status: 404,
        json: { error: "remote_command_not_found" },
      });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/commands`
    ) {
      commandPostCount += 1;
      await route.fulfill({
        status: 202,
        json: {
          command: {
            commandId,
            status: "pending",
            createdAt: Date.now(),
            completedAt: null,
            message: null,
          },
        },
      });
      return;
    }

    await route.fulfill({ status: 404, json: { error: "not_found" } });
  });

  await page.goto(
    `/tournaments/remote?id=${streamId}#remote=${remoteToken}&viewer=${viewerToken}`,
  );

  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  const commandStatus = page.getByTestId("tournament-remote-command-status");
  await expect(commandStatus).toContainText("Команда отклонена");
  await expect(commandStatus).toContainText("Команда устарела");
  expect(commandPostCount).toBe(0);
  expect(
    await page.evaluate(
      (key) => window.localStorage.getItem(key),
      localStorageKey,
    ),
  ).toBeNull();
});

test("не возобновляет таймер по снимку, ответившему после остановки трансляции", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixedNow = Date.parse("2026-12-21T07:00:00.000Z");
  await page.clock.install({ time: new Date(fixedNow) });

  let snapshotReads = 0;
  let remoteHeartbeatCount = 0;
  let releasePendingSnapshot: () => void = () => {};
  let finishPendingSnapshot: (() => void) | null = null;
  let notifyPendingSnapshotStarted: (() => void) | null = null;

  const pendingSnapshotStarted = new Promise<void>((resolve) => {
    notifyPendingSnapshotStarted = resolve;
  });
  const pendingSnapshotFinished = new Promise<void>((resolve) => {
    finishPendingSnapshot = resolve;
  });

  await page.route("**/api/tournament-tv/streams/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const basePath = `/api/tournament-tv/streams/${streamId}`;

    if (
      request.method() === "POST" &&
      (url.pathname === `${basePath}/remote/claim` ||
        url.pathname === `${basePath}/claim`)
    ) {
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/heartbeat`
    ) {
      remoteHeartbeatCount += 1;
      await route.fulfill({
        status: 410,
        json: { error: "stream_unavailable" },
      });
      return;
    }

    if (request.method() === "GET" && url.pathname === basePath) {
      snapshotReads += 1;
      const responseServerNow = fixedNow;
      const responseBody = {
        snapshot: {
          ...snapshot,
          revision: snapshotReads,
          publishedAt: responseServerNow,
          serverDeadlineAt: responseServerNow + 60_000,
        },
        serverNow: responseServerNow,
        lastHeartbeatAt: responseServerNow,
        connectionStatus: "online",
      };

      if (snapshotReads === 2) {
        notifyPendingSnapshotStarted?.();
        await new Promise<void>((resolve) => {
          releasePendingSnapshot = resolve;
        });
      }

      await route.fulfill({ json: responseBody });
      if (snapshotReads === 2) finishPendingSnapshot?.();
      return;
    }

    await route.fulfill({
      status: 404,
      json: { error: "not_found" },
    });
  });

  await page.goto(
    `/tournaments/remote?id=${streamId}#remote=${remoteToken}&viewer=${viewerToken}`,
  );

  const status = page.getByTestId("tournament-remote-status");
  const timer = page.getByTestId("tournament-remote-timer");
  await expect(status).toContainText("Пульт подключён");
  // The timer is live while the page finishes connecting, so its first
  // rendered value may already be a few seconds below the captured deadline.
  await expect(timer).toHaveText(/^00:\d{2}$/);

  await page.clock.fastForward(2_500);
  await pendingSnapshotStarted;
  await page.clock.fastForward(17_500);

  await expect.poll(() => remoteHeartbeatCount).toBe(1);
  await expect(status).toContainText("Трансляция остановлена");
  const stoppedTime = await timer.textContent();
  expect(stoppedTime).toMatch(/^00:\d{2}$/);

  releasePendingSnapshot();
  await pendingSnapshotFinished;
  await page.clock.fastForward(3_000);

  await expect(status).toContainText("Трансляция остановлена");
  await expect(timer).toHaveText(stoppedTime ?? "");
});

test("восстанавливает мобильное управление после потери связи и истечения аренды", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixedNow = Date.parse("2026-12-21T07:30:00.000Z");
  await page.clock.install({ time: new Date(fixedNow) });

  let remoteClaimCount = 0;
  let remoteHeartbeatCount = 0;
  let commandPostCount = 0;
  let networkAvailable = true;

  await page.route("**/api/tournament-tv/streams/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const basePath = `/api/tournament-tv/streams/${streamId}`;

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/claim`
    ) {
      remoteClaimCount += 1;
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (request.method() === "POST" && url.pathname === `${basePath}/claim`) {
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/heartbeat`
    ) {
      remoteHeartbeatCount += 1;
      if (remoteHeartbeatCount <= 2) {
        // The phone is offline long enough for the server-side lease to expire.
        await route.abort("failed");
        return;
      }
      await route.fulfill({
        status: 423,
        json: { error: "remote_control_busy" },
      });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/commands`
    ) {
      const body = request.postDataJSON() as { commandId: string };
      commandPostCount += 1;
      await route.fulfill({
        status: 202,
        json: {
          command: {
            commandId: body.commandId,
            status: "pending",
            createdAt: Date.now(),
            completedAt: null,
            message: null,
          },
        },
      });
      return;
    }

    if (
      request.method() === "GET" &&
      url.pathname.startsWith(`${basePath}/remote/commands/`)
    ) {
      const commandId = url.pathname.slice(
        `${basePath}/remote/commands/`.length,
      );
      await route.fulfill({
        json: {
          command: {
            commandId,
            status: "applied",
            createdAt: Date.now() - 1_000,
            completedAt: Date.now(),
            message: "Изменение принято.",
          },
        },
      });
      return;
    }

    if (request.method() === "GET" && url.pathname === basePath) {
      if (!networkAvailable) {
        await route.abort("failed");
        return;
      }
      const serverNow = Date.now();
      await route.fulfill({
        json: {
          snapshot: {
            ...snapshot,
            revision: 1,
            publishedAt: serverNow,
            serverDeadlineAt: serverNow + 180_000,
          },
          serverNow,
          lastHeartbeatAt: serverNow,
          connectionStatus: "online",
        },
      });
      return;
    }

    await route.fulfill({
      status: 404,
      json: { error: "not_found" },
    });
  });

  await page.goto(
    `/tournaments/remote?id=${streamId}#remote=${remoteToken}&viewer=${viewerToken}`,
  );

  const status = page.getByTestId("tournament-remote-status");
  await expect(status).toContainText("Пульт подключён");
  networkAvailable = false;

  await page.clock.fastForward(20_000);
  await expect.poll(() => remoteHeartbeatCount).toBe(1);
  await expect(status).toContainText("Нет соединения");

  await page.clock.fastForward(20_000);
  await expect.poll(() => remoteHeartbeatCount).toBe(2);
  await expect(status).toContainText("Нет соединения");

  networkAvailable = true;
  await page.clock.fastForward(20_000);
  await expect.poll(() => remoteHeartbeatCount).toBe(3);
  await expect(status).toContainText("Пульт уже используется");

  const retryButton = page.getByTestId("tournament-remote-retry");
  await expect(retryButton).toBeVisible();
  await retryButton.click();

  await expect(status).toContainText("Пульт подключён");
  expect(remoteClaimCount).toBe(2);
  expect(remoteHeartbeatCount).toBe(3);

  await page.getByRole("button", { name: "Поставить на паузу" }).click();
  await expect(
    page.getByTestId("tournament-remote-command-status"),
  ).toContainText("Команда выполнена");
  expect(commandPostCount).toBe(1);
});

test("восстанавливает ожидающую команду после перезагрузки телефона без повторной отправки", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let commandPostCount = 0;
  let commandStatusReads = 0;
  let commandApplied = false;
  let submittedCommandId: string | null = null;

  await page.route("**/api/tournament-tv/streams/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const basePath = `/api/tournament-tv/streams/${streamId}`;

    if (
      request.method() === "POST" &&
      (url.pathname === `${basePath}/remote/claim` ||
        url.pathname === `${basePath}/claim`)
    ) {
      await route.fulfill({ json: { status: "claimed" } });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/heartbeat`
    ) {
      await route.fulfill({ json: { status: "connected" } });
      return;
    }

    if (request.method() === "GET" && url.pathname === basePath) {
      const serverNow = Date.now();
      await route.fulfill({
        json: {
          snapshot: {
            ...snapshot,
            revision: 1,
            publishedAt: serverNow,
            serverDeadlineAt: serverNow + 180_000,
          },
          serverNow,
          lastHeartbeatAt: serverNow,
          connectionStatus: "online",
        },
      });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `${basePath}/remote/commands`
    ) {
      const body = request.postDataJSON() as { commandId: string };
      commandPostCount += 1;
      submittedCommandId = body.commandId;
      await route.fulfill({
        status: 202,
        json: {
          command: {
            commandId: body.commandId,
            status: "pending",
            createdAt: Date.now(),
            completedAt: null,
            message: null,
          },
        },
      });
      return;
    }

    if (
      request.method() === "GET" &&
      url.pathname.startsWith(`${basePath}/remote/commands/`)
    ) {
      commandStatusReads += 1;
      await route.fulfill({
        json: {
          command: {
            commandId: submittedCommandId,
            status: commandApplied ? "applied" : "pending",
            createdAt: Date.now() - 1_000,
            completedAt: commandApplied ? Date.now() : null,
            message: commandApplied ? "Изменение принято." : null,
          },
        },
      });
      return;
    }

    await route.fulfill({
      status: 404,
      json: { error: "not_found" },
    });
  });

  await page.goto(
    `/tournaments/remote?id=${streamId}#remote=${remoteToken}&viewer=${viewerToken}`,
  );

  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  await page.getByRole("button", { name: "Поставить на паузу" }).click();

  const commandStatus = page.getByTestId("tournament-remote-command-status");
  await expect(commandStatus).toContainText("Ожидает подтверждения");
  await expect(commandStatus).toContainText("Пауза");
  await expect.poll(() => commandPostCount).toBe(1);

  const statusReadsBeforeReload = commandStatusReads;
  await page.reload();

  await expect(page.getByTestId("tournament-remote-status")).toContainText(
    "Пульт подключён",
  );
  await expect(commandStatus).toContainText("Ожидает подтверждения");
  expect(commandPostCount).toBe(1);
  expect(submittedCommandId).toMatch(/^[a-f0-9]{48}$/);

  await expect
    .poll(() => commandStatusReads)
    .toBeGreaterThan(statusReadsBeforeReload);
  commandApplied = true;

  await expect(commandStatus).toContainText("Команда выполнена", {
    timeout: 5_000,
  });
  await expect(commandStatus).toContainText("Изменение принято.");
  expect(commandPostCount).toBe(1);
});
