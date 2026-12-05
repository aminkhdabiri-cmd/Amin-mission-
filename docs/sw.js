// Resolve from the worker's own directory, not the account-wide domain root.
const APP_ROOT = new URL("./", self.location.href);
const APP_PATH = APP_ROOT.pathname;
const CACHE_NAME = `amin-mission-1406-${APP_PATH}-v2`;
const CACHE_PREFIX = `amin-mission-1406-${APP_PATH}-`;
const appUrl = (path = "") => new URL(path, APP_ROOT).href;
const APP_SHELL = [appUrl(), appUrl("manifest.json"), appUrl("icon.svg")];
const STATIC_ASSET = /\/_next\/static\/|\.(?:css|js|svg|png|jpg|jpeg|webp|woff2?)$/i;

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(APP_SHELL.map(async (path) => {
    try {
      const response = await fetch(path, { cache: "reload" });
      if (response.ok) await cache.put(path, response.clone());
    } catch {
      // Continue installing if an optional shell asset is unavailable.
    }
  }));

  const document = await cache.match(appUrl());
  if (!document) return;
  const html = await document.clone().text();
  const assets = [...html.matchAll(/(?:src|href)=["']([^"']*\/_next\/static\/[^"']+)["']/g)]
    .map((match) => new URL(match[1], self.location.origin).href);

  await Promise.all([...new Set(assets)].map(async (assetUrl) => {
    try {
      const response = await fetch(assetUrl, { credentials: "same-origin" });
      if (response.ok) await cache.put(assetUrl, response.clone());
    } catch {
      // A single optional chunk must not prevent installation of the app shell.
    }
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAppShell().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_PATH)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
          if (url.pathname === APP_PATH) await cache.put(appUrl(), response.clone());
        }
        return response;
      } catch {
        return (await cache.match(request)) || (await cache.match(appUrl())) || Response.error();
      }
    })());
    return;
  }

  if (STATIC_ASSET.test(url.pathname) || url.href === appUrl("manifest.json")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return Response.error();
      }
    })());
  }
});
