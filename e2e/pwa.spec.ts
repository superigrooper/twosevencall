import { expect, test } from "@playwright/test";
import packageJson from "../package.json" with { type: "json" };

test.describe("PWA resources", () => {
  test("protects the app from being embedded in third-party frames", async ({
    request,
  }) => {
    const response = await request.get("/");
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(response.headers()["x-frame-options"]).toBe("DENY");
  });

  test("serves a valid app manifest and install icons", async ({ request }) => {
    const manifestResponse = await request.get("/manifest.webmanifest");

    expect(manifestResponse.ok()).toBeTruthy();
    expect(manifestResponse.headers()["content-type"] ?? "").toContain(
      "application/manifest+json",
    );

    const manifest = await manifestResponse.json();
    expect(manifest.name).toContain("TWOSEVENCALL");
    expect(manifest.short_name).toBe("TWOSEVENCALL");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.prefer_related_applications).not.toBe(true);
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        }),
        expect.objectContaining({
          src: "/icons/icon-512.svg",
          sizes: "512x512",
          type: "image/svg+xml",
          purpose: "any",
        }),
      ]),
    );

    const rasterIconResponse = await request.get("/icons/icon-192.png");
    const rasterIcon = await rasterIconResponse.body();
    expect(rasterIconResponse.ok()).toBeTruthy();
    expect(rasterIcon.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(rasterIcon.readUInt32BE(16)).toBe(192);
    expect(rasterIcon.readUInt32BE(20)).toBe(192);

    const vectorIconResponse = await request.get("/icons/icon-512.svg");
    expect(vectorIconResponse.ok()).toBeTruthy();
    expect(vectorIconResponse.headers()["content-type"] ?? "").toContain(
      "image/svg+xml",
    );
    const vectorIcon = await vectorIconResponse.text();
    expect(vectorIcon).toContain("<svg");
    expect(vectorIcon).toContain("#A63D52");

    for (const icon of manifest.icons) {
      const iconResponse = await request.get(icon.src);
      expect(iconResponse.ok()).toBeTruthy();
    }
  });

  test("serves the offline fallback and generated service worker", async ({
    request,
    page,
  }) => {
    const [
      offlineResponse,
      serviceWorkerResponse,
      appleIconResponse,
      earlyInitResponse,
      appIconResponse,
    ] = await Promise.all([
      request.get("/offline.html"),
      request.get("/sw.js"),
      request.get("/icons/apple-touch-icon.png"),
      request.get("/early-init.js"),
      request.get("/icon.svg"),
    ]);

    expect(offlineResponse.ok()).toBeTruthy();
    const offlinePage = await offlineResponse.text();
    expect(offlinePage).toContain("TWOSEVENCALL");
    expect(offlinePage).toContain("<svg");
    expect(serviceWorkerResponse.ok()).toBeTruthy();
    expect(appleIconResponse.ok()).toBeTruthy();
    expect(earlyInitResponse.ok()).toBeTruthy();
    expect(appIconResponse.ok()).toBeTruthy();
    expect(appIconResponse.headers()["content-type"] ?? "").toContain(
      "image/svg+xml",
    );
    expect(await appIconResponse.text()).toContain("#A63D52");
    const earlyInitScript = await earlyInitResponse.text();
    expect(earlyInitScript).toContain("beforeinstallprompt");
    expect(earlyInitScript).toContain("[data-theme-choice]");
    expect(appleIconResponse.headers()["content-type"] ?? "").toContain(
      "image/png",
    );

    const worker = await serviceWorkerResponse.text();
    expect(worker).toContain("raise-up-pwa-");
    expect(worker).toContain('const CACHE_SCHEMA_VERSION = "v7";');
    expect(worker).toContain(`const APP_VERSION = "${packageJson.version}";`);
    expect(worker).toMatch(/const SW_BUILD_ID = "[^"]+";/);
    expect(worker).toMatch(
      /const CACHE_NAME = `\$\{CACHE_PREFIX\}\$\{CACHE_SCHEMA_VERSION\}-\$\{APP_VERSION\}-\$\{SW_BUILD_ID\}`;/,
    );
    expect(worker).toContain("const failedRequiredAssets =");
    expect(worker).toContain("const failedRoutes = await cacheAppRoutes");
    expect(worker).toContain("await caches.delete(CACHE_NAME)");
    expect(worker).toContain("await self.skipWaiting()");
    expect(worker).toContain("3500");
    expect(worker).toContain("const PRECACHE_MAX_ATTEMPTS = 3;");
    expect(worker).toContain("async function fetchForPrecache");
    expect(worker).toContain("async function cacheAppRoutes");
    expect(worker).toContain("const requiredAssetPaths = [");
    expect(worker).toContain('"/early-init.js"');

    await page.goto("/guide");
    await expect(page.getByTestId("app-footer")).toContainText(
      `v ${packageJson.version}`,
    );
    for (const route of [
      "/tools",
      "/guide",
      "/contacts",
      "/color-up",
      "/timer/constructor",
      "/tournaments",
      "/tournaments/new",
      "/tournaments/session",
      "/tournaments/remote",
      "/tournaments/tv",
      "/rules/holdem",
      "/rules/omaha",
      "/rules/stud",
      "/rules/horse",
      "/handbook/royal-flush",
      "/handbook/straight-flush",
      "/handbook/four-of-a-kind",
      "/handbook/full-house",
      "/handbook/flush",
      "/handbook/straight",
      "/handbook/three-of-a-kind",
      "/handbook/two-pair",
      "/handbook/one-pair",
      "/handbook/high-card",
    ]) {
      expect(worker).toContain(`"${route}"`);
    }
  });

  test("pre-caches an unvisited nested route for offline navigation", async ({
    page,
    context,
  }) => {
    await page.goto("/");

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() =>
        page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
      )
      .toBe(true);

    // /rules/omaha has not been opened online in this test. It must come
    // from the installation pre-cache, not from a previous page visit.
    await context.setOffline(true);
    await page.goto("/rules/omaha", { waitUntil: "domcontentloaded" });

    await expect(
      page.getByRole("heading", {
        name: "Правила Пот-Лимитной Омахи (PLO)",
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/rules\/omaha$/);

    // The tournament setup wizard must also be available offline on first visit.
    await page.goto("/tournaments/new", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Создание турнира" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/tournaments\/new$/);

    // /color-up must also be available offline before it has been visited online.
    await page.goto("/color-up", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Убрать мелкие фишки" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/color-up$/);

    await page.goto("/tools", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Инструменты" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/tools$/);

    await page.goto("/guide", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "О приложении" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/guide$/);

    await page.goto("/contacts", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Контакты" })).toBeVisible();
    await expect(page).toHaveURL(/\/contacts$/);
  });
  test("reopens an active tournament session offline through the static URL", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() =>
        page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
      )
      .toBe(true);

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

    await expect(page).toHaveURL(/\/tournaments\/session\?id=/);
    const sessionUrl = page.url();
    await expect(page.getByTestId("timer-card")).toBeVisible();

    await context.setOffline(true);
    await page.goto(sessionUrl, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(
      page.getByTestId("tournament-participants-panel"),
    ).toContainText("2 зарегистрировано");
  });
});

test.describe("PWA installation controls", () => {
  test("не показывает кнопку установки на стартовой странице", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("button", {
        name: /Как установить TWOSEVENCALL|Установить TWOSEVENCALL/,
      }),
    ).toHaveCount(0);
  });

  test("captures an install event before React hydration", async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const event = new Event("beforeinstallprompt", { cancelable: true });
        Object.defineProperties(event, {
          prompt: { value: async () => undefined },
          userChoice: {
            value: Promise.resolve({ outcome: "dismissed", platform: "web" }),
          },
        });
        window.dispatchEvent(event);
      });
    });

    await page.goto("/guide");
    await expect(
      page.getByRole("button", { name: "Установить" }),
    ).toBeVisible();
  });

  test("shows manual installation help when no prompt event is available", async ({
    page,
  }) => {
    await page.goto("/guide");
    const installButton = page.getByRole("button", { name: "Как установить" });

    await expect(installButton).toBeVisible();
    await installButton.click();
    const helpDialog = page.getByRole("dialog", {
      name: "Как установить TWOSEVENCALL",
    });
    await expect(helpDialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(helpDialog).toHaveCount(0);
    await expect(installButton).toBeFocused();
  });

  test("centers mobile help and anchors desktop help below the install button", async ({
    page,
  }) => {
    for (const width of [320, 767, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/guide");

      const installButton = page.getByRole("button", {
        name: "Как установить",
      });
      await installButton.click();

      const dialog = page.getByRole("dialog", {
        name: "Как установить TWOSEVENCALL",
      });
      await expect(dialog).toBeVisible();

      const [dialogBounds, buttonBounds] = await Promise.all([
        dialog.boundingBox(),
        installButton.boundingBox(),
      ]);

      expect(dialogBounds).not.toBeNull();
      expect(buttonBounds).not.toBeNull();
      if (!dialogBounds || !buttonBounds) {
        throw new Error("Окно подсказки и кнопка должны иметь размеры");
      }

      expect(dialogBounds.x).toBeGreaterThanOrEqual(0);
      expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(width);

      if (width < 768) {
        expect(
          Math.abs(dialogBounds.x + dialogBounds.width / 2 - width / 2),
        ).toBeLessThanOrEqual(1);
      } else {
        expect(
          Math.abs(
            dialogBounds.x +
              dialogBounds.width -
              (buttonBounds.x + buttonBounds.width),
          ),
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(dialogBounds.y - (buttonBounds.y + buttonBounds.height + 8)),
        ).toBeLessThanOrEqual(1);
      }
    }
  });
});
