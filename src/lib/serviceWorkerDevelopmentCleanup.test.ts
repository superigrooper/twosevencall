import { describe, expect, it, vi } from "vitest";
import {
  cleanupDevelopmentServiceWorker,
  isApplicationServiceWorker,
} from "@/lib/serviceWorkerDevelopmentCleanup";

const ORIGIN = "http://localhost:3000";

function createWorker(scriptURL: string): ServiceWorker {
  return { scriptURL } as ServiceWorker;
}

function createRegistration({
  scope,
  active,
  waiting,
  installing,
}: {
  scope: string;
  active?: string;
  waiting?: string;
  installing?: string;
}): ServiceWorkerRegistration {
  return {
    scope,
    active: active ? createWorker(active) : null,
    waiting: waiting ? createWorker(waiting) : null,
    installing: installing ? createWorker(installing) : null,
    unregister: vi.fn().mockResolvedValue(true),
  } as unknown as ServiceWorkerRegistration;
}

describe("development Service Worker cleanup", () => {
  it("recognizes only the app worker on the current origin", () => {
    expect(
      isApplicationServiceWorker(createWorker(`${ORIGIN}/sw.js`), ORIGIN),
    ).toBe(true);
    expect(
      isApplicationServiceWorker(
        createWorker("https://example.com/sw.js"),
        ORIGIN,
      ),
    ).toBe(false);
    expect(
      isApplicationServiceWorker(
        createWorker(`${ORIGIN}/other-sw.js`),
        ORIGIN,
      ),
    ).toBe(false);
    expect(isApplicationServiceWorker(null, ORIGIN)).toBe(false);
  });

  it("unregisters only the root app worker and clears only app caches", async () => {
    const appRegistration = createRegistration({
      scope: `${ORIGIN}/`,
      active: `${ORIGIN}/sw.js`,
    });
    const nestedRegistration = createRegistration({
      scope: `${ORIGIN}/handbook/`,
      active: `${ORIGIN}/handbook/sw.js`,
    });
    const unrelatedRegistration = createRegistration({
      scope: `${ORIGIN}/`,
      active: `${ORIGIN}/another-worker.js`,
    });
    const serviceWorkerContainer = {
      getRegistrations: vi
        .fn()
        .mockResolvedValue([
          appRegistration,
          nestedRegistration,
          unrelatedRegistration,
        ]),
    } as unknown as Pick<ServiceWorkerContainer, "getRegistrations">;
    const cacheStorage = {
      keys: vi
        .fn()
        .mockResolvedValue([
          "raise-up-pwa-v7-2.7.1-build-1",
          "raise-up-pwa-v7-2.7.1-build-2",
          "other-app-cache",
        ]),
      delete: vi.fn().mockResolvedValue(true),
    } as unknown as Pick<CacheStorage, "keys" | "delete">;

    const result = await cleanupDevelopmentServiceWorker(
      ORIGIN,
      serviceWorkerContainer,
      cacheStorage,
    );

    expect(result).toEqual({ unregisteredCount: 1, deletedCacheCount: 2 });
    expect(appRegistration.unregister).toHaveBeenCalledOnce();
    expect(nestedRegistration.unregister).not.toHaveBeenCalled();
    expect(unrelatedRegistration.unregister).not.toHaveBeenCalled();
    expect(cacheStorage.delete).toHaveBeenCalledTimes(2);
    expect(cacheStorage.delete).toHaveBeenCalledWith(
      "raise-up-pwa-v7-2.7.1-build-1",
    );
    expect(cacheStorage.delete).toHaveBeenCalledWith(
      "raise-up-pwa-v7-2.7.1-build-2",
    );
  });

  it("clears orphaned app caches even when its registration is already gone", async () => {
    const serviceWorkerContainer = {
      getRegistrations: vi.fn().mockResolvedValue([]),
    } as unknown as Pick<ServiceWorkerContainer, "getRegistrations">;
    const cacheStorage = {
      keys: vi.fn().mockResolvedValue(["raise-up-pwa-v7-orphan", "next-cache"]),
      delete: vi.fn().mockResolvedValue(true),
    } as unknown as Pick<CacheStorage, "keys" | "delete">;

    const result = await cleanupDevelopmentServiceWorker(
      ORIGIN,
      serviceWorkerContainer,
      cacheStorage,
    );

    expect(result).toEqual({ unregisteredCount: 0, deletedCacheCount: 1 });
    expect(cacheStorage.delete).toHaveBeenCalledTimes(1);
    expect(cacheStorage.delete).toHaveBeenCalledWith("raise-up-pwa-v7-orphan");
  });
});
