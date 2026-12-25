import { expect, test } from "@playwright/test";

test("cleans a stale root service worker once in development mode", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const lookupCountKey = "pwa-dev-test:registration-lookups";
    const unregisterCountKey = "pwa-dev-test:unregister-count";
    const cacheNamesKey = "pwa-dev-test:cache-names";
    const deletedCacheNamesKey = "pwa-dev-test:deleted-cache-names";
    const appCacheName = "raise-up-pwa-v7-dev-test";

    if (!window.sessionStorage.getItem(cacheNamesKey)) {
      window.sessionStorage.setItem(
        cacheNamesKey,
        JSON.stringify([appCacheName, "unrelated-app-cache"]),
      );
    }

    const readCount = (key: string) =>
      Number(window.sessionStorage.getItem(key) ?? "0");
    const appWorker = { scriptURL: `${window.location.origin}/sw.js` };
    const registration = {
      scope: `${window.location.origin}/`,
      active: appWorker,
      waiting: null,
      installing: null,
      unregister: async () => {
        window.sessionStorage.setItem(
          unregisterCountKey,
          String(readCount(unregisterCountKey) + 1),
        );
        return true;
      },
    };
    const nativeServiceWorker = navigator.serviceWorker;
    const serviceWorkerContainer = new Proxy(nativeServiceWorker, {
      get(target, property) {
        if (property === "controller") {
          return readCount(unregisterCountKey) === 0 ? appWorker : null;
        }
        if (property === "getRegistrations") {
          return async () => {
            const lookupCount = readCount(lookupCountKey);
            window.sessionStorage.setItem(
              lookupCountKey,
              String(lookupCount + 1),
            );
            return lookupCount === 0 ? [registration] : [];
          };
        }

        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      get: () => serviceWorkerContainer,
    });

    const nativeCacheStorage = window.caches;
    const cacheStorage = new Proxy(nativeCacheStorage, {
      get(target, property) {
        if (property === "keys") {
          return async () =>
            JSON.parse(
              window.sessionStorage.getItem(cacheNamesKey) ?? "[]",
            ) as string[];
        }
        if (property === "delete") {
          return async (cacheName: string) => {
            const deletedCacheNames = JSON.parse(
              window.sessionStorage.getItem(deletedCacheNamesKey) ?? "[]",
            ) as string[];
            deletedCacheNames.push(cacheName);
            window.sessionStorage.setItem(
              deletedCacheNamesKey,
              JSON.stringify(deletedCacheNames),
            );

            const cacheNames = JSON.parse(
              window.sessionStorage.getItem(cacheNamesKey) ?? "[]",
            ) as string[];
            window.sessionStorage.setItem(
              cacheNamesKey,
              JSON.stringify(cacheNames.filter((name) => name !== cacheName)),
            );
            return true;
          };
        }

        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    Object.defineProperty(window, "caches", {
      configurable: true,
      get: () => cacheStorage,
    });
  });

  let documentLoadCount = 0;
  page.on("load", () => {
    documentLoadCount += 1;
  });

  await page.goto("/");
  await expect
    .poll(() => documentLoadCount, { timeout: 15_000 })
    .toBe(2);
  await expect(page.getByTestId("app-online-status")).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() =>
        window.sessionStorage.getItem("pwa-dev-test:registration-lookups"),
      ),
    )
    .toBe("2");
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.sessionStorage.getItem("pwa-dev-test:unregister-count"),
      ),
    )
    .toBe("1");

  const cleanupState = await page.evaluate(() => ({
    cacheNames: JSON.parse(
      window.sessionStorage.getItem("pwa-dev-test:cache-names") ?? "[]",
    ) as string[],
    deletedCacheNames: JSON.parse(
      window.sessionStorage.getItem("pwa-dev-test:deleted-cache-names") ?? "[]",
    ) as string[],
    reloadGuard: window.sessionStorage.getItem(
      "twosevencall:dev-service-worker-cleanup-reload",
    ),
  }));

  expect(cleanupState).toEqual({
    cacheNames: ["unrelated-app-cache"],
    deletedCacheNames: ["raise-up-pwa-v7-dev-test"],
    reloadGuard: null,
  });
});
