/* Generated from public/sw.template.js by scripts/generate-service-worker.mjs. */
const CACHE_PREFIX = "raise-up-pwa-";
const CACHE_SCHEMA_VERSION = "v7";
const APP_VERSION = "2.7.1";
const SW_BUILD_ID = "source-20261223";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_SCHEMA_VERSION}-${APP_VERSION}-${SW_BUILD_ID}`;
const APP_ROUTES = [
  "/",
  "/backup",
  "/calculator",
  "/color-up",
  "/contacts",
  "/guide",
  "/handbook",
  "/handbook/flush",
  "/handbook/four-of-a-kind",
  "/handbook/full-house",
  "/handbook/high-card",
  "/handbook/one-pair",
  "/handbook/royal-flush",
  "/handbook/straight",
  "/handbook/straight-flush",
  "/handbook/three-of-a-kind",
  "/handbook/two-pair",
  "/horse",
  "/info",
  "/rules",
  "/rules/holdem",
  "/rules/horse",
  "/rules/omaha",
  "/rules/stud",
  "/timer",
  "/timer/constructor",
  "/tools",
  "/tournaments",
  "/tournaments/new",
  "/tournaments/remote",
  "/tournaments/session",
  "/tournaments/tv",
];
const STATIC_PREFIX = "/_next/static/";
const REQUEST_TIMEOUT_MS = 3500;
const PRECACHE_MAX_ATTEMPTS = 3;
const PRECACHE_RETRY_BASE_DELAY_MS = 500;
const PRECACHE_ROUTE_CONCURRENCY = 4;

function makeCacheableHtml(html, response) {
  const headers = new Headers(response.headers);
  headers.delete("vary");
  headers.delete("set-cookie");
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.set("cache-control", "no-cache");

  return new Response(html, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function fetchWithTimeout(resource, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(resource, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchForPrecache(resource, options = {}) {
  for (let attempt = 0; attempt < PRECACHE_MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchWithTimeout(resource, options);
      if (response.ok || (response.status < 500 && response.status !== 429)) {
        return response;
      }
    } catch {
      // Retry transient network errors and timeouts during installation.
    }

    if (attempt < PRECACHE_MAX_ATTEMPTS - 1) {
      const delay = PRECACHE_RETRY_BASE_DELAY_MS * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return null;
}

function getLocalStaticPath(rawUrl, baseUrl) {
  try {
    const url = new URL(rawUrl, baseUrl);
    if (url.origin !== self.location.origin) return null;
    if (!url.pathname.startsWith(STATIC_PREFIX)) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

async function cacheStaticAsset(cache, rawUrl, visitedAssets) {
  const url = new URL(rawUrl, self.location.origin);
  const cacheKey = url.pathname + url.search;
  if (visitedAssets.has(cacheKey)) return true;
  visitedAssets.add(cacheKey);

  try {
    const response = await fetchForPrecache(url.href, { cache: "reload" });
    if (!response || !response.ok) return false;

    if (url.pathname.endsWith(".css")) {
      const css = await response.clone().text();
      await cache.put(url.href, response.clone());

      const dependencies = [];
      const expression = /url\((?:["']?)([^"')]+)(?:["']?)\)/g;
      for (const match of css.matchAll(expression)) {
        const dependency = getLocalStaticPath(match[1], url.href);
        if (dependency) dependencies.push(dependency);
      }

      const dependencyResults = await Promise.all(
        dependencies.map((dependency) =>
          cacheStaticAsset(cache, dependency, visitedAssets),
        ),
      );
      return dependencyResults.every(Boolean);
    }

    await cache.put(url.href, response.clone());
    return true;
  } catch {
    return false;
  }
}

async function cachePage(cache, route, visitedAssets) {
  const routeUrl = new URL(route, self.location.origin);
  try {
    const response = await fetchForPrecache(routeUrl.href, {
      cache: "reload",
      headers: { Accept: "text/html" },
    });
    if (!response || !response.ok) return false;

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return false;

    const html = await response.text();
    await cache.put(routeUrl.href, makeCacheableHtml(html, response));

    const references = html.matchAll(/(?:src|href)=["']([^"']+)["']/g);
    const assets = new Set();
    for (const reference of references) {
      const path = getLocalStaticPath(reference[1], self.location.origin);
      if (path) assets.add(path);
    }

    const assetResults = await Promise.all(
      Array.from(assets).map((path) =>
        cacheStaticAsset(cache, path, visitedAssets),
      ),
    );
    return assetResults.every(Boolean);
  } catch {
    return false;
  }
}

async function cacheAppRoutes(cache, visitedAssets) {
  let nextRouteIndex = 0;
  const failedRoutes = new Set();
  const workerCount = Math.min(PRECACHE_ROUTE_CONCURRENCY, APP_ROUTES.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextRouteIndex < APP_ROUTES.length) {
      const route = APP_ROUTES[nextRouteIndex];
      nextRouteIndex += 1;
      const cached = await cachePage(cache, route, visitedAssets);
      if (!cached) failedRoutes.add(route);
    }
  });
  await Promise.all(workers);
  return [...failedRoutes];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // CACHE_NAME contains a build-unique ID. A failed install can therefore
      // delete only its own incomplete cache, never the active worker's cache.
      const cache = await caches.open(CACHE_NAME);
      const visitedAssets = new Set();
      const requiredAssetPaths = [
        "/offline.html",
        "/early-init.js",
        "/icons/icon-192.png",
        "/icons/icon-512.png",
        "/icons/icon-512-maskable.png",
        "/icons/icon-512.svg",
        "/icons/apple-touch-icon.png",
      ];

      try {
        const requiredAssetResults = await Promise.all(
          requiredAssetPaths.map((path) =>
            cacheStaticAsset(cache, path, visitedAssets),
          ),
        );
        const failedRequiredAssets = requiredAssetPaths.filter(
          (_path, index) => !requiredAssetResults[index],
        );
        const failedRoutes = await cacheAppRoutes(cache, visitedAssets);

        if (failedRequiredAssets.length > 0 || failedRoutes.length > 0) {
          throw new Error(
            `Pre-cache incomplete. Assets: ${failedRequiredAssets.join(", ")}. Routes: ${failedRoutes.join(", ")}.`,
          );
        }

        // Do not replace the active worker until all required pages and assets
        // are available in this new cache.
        await self.skipWaiting();
      } catch (error) {
        await caches.delete(CACHE_NAME);
        throw error;
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function getOfflineResponse(cache, pageKey) {
  const cachedPage = await cache.match(pageKey, {
    ignoreSearch: true,
    ignoreVary: true,
  });
  if (cachedPage) return cachedPage;

  const offlinePage = await cache.match(
    new URL("/offline.html", self.location.origin).href,
  );
  if (offlinePage) return offlinePage;

  return new Response("Нет подключения к интернету.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

async function handleNavigation(request) {
  const url = new URL(request.url);
  const pageKey = new URL(url.pathname, self.location.origin).href;
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetchWithTimeout(request);
    const contentType = response.headers.get("content-type") || "";
    if (response.ok && contentType.includes("text/html")) {
      const html = await response.clone().text();
      await cache.put(pageKey, makeCacheableHtml(html, response));
    }
    return response;
  } catch {
    return getOfflineResponse(cache, pageKey);
  }
}

async function handleStaticRequest(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;

  try {
    const response = await fetchWithTimeout(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (
    url.pathname.startsWith(STATIC_PREFIX) ||
    ["script", "style", "font", "image"].includes(request.destination)
  ) {
    event.respondWith(handleStaticRequest(request));
  }
});
