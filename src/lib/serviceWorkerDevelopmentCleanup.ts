const APP_SERVICE_WORKER_SCRIPT_PATH = "/sw.js";
const APP_SERVICE_WORKER_CACHE_PREFIX = "raise-up-pwa-";

export function isApplicationServiceWorker(
  worker: Pick<ServiceWorker, "scriptURL"> | null,
  origin: string,
): boolean {
  if (!worker) return false;

  try {
    const scriptUrl = new URL(worker.scriptURL);
    return (
      scriptUrl.origin === new URL(origin).origin &&
      scriptUrl.pathname === APP_SERVICE_WORKER_SCRIPT_PATH
    );
  } catch {
    return false;
  }
}

export async function cleanupDevelopmentServiceWorker(
  origin: string,
  serviceWorkerContainer: Pick<ServiceWorkerContainer, "getRegistrations">,
  cacheStorage: Pick<CacheStorage, "keys" | "delete">,
): Promise<{
  unregisteredCount: number;
  deletedCacheCount: number;
}> {
  const rootScope = new URL("/", origin).href;
  const registrations = await serviceWorkerContainer.getRegistrations();
  const appRegistrations = registrations.filter((registration) => {
    if (registration.scope !== rootScope) return false;

    return [
      registration.active,
      registration.waiting,
      registration.installing,
    ].some((worker) => isApplicationServiceWorker(worker, origin));
  });

  await Promise.all(
    appRegistrations.map((registration) => registration.unregister()),
  );

  const cacheNames = await cacheStorage.keys();
  const appCacheNames = cacheNames.filter((name) =>
    name.startsWith(APP_SERVICE_WORKER_CACHE_PREFIX),
  );
  await Promise.all(
    appCacheNames.map((cacheName) => cacheStorage.delete(cacheName)),
  );

  return {
    unregisteredCount: appRegistrations.length,
    deletedCacheCount: appCacheNames.length,
  };
}
