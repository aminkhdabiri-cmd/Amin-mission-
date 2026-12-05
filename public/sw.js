const CACHE_NAME = "amin-mission-1406-v1";
const APP_SHELL = ["/", "/manifest.json", "/icon.svg"];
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

  const document = await cache.match("/");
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
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("amin-mission-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
          if (url.pathname === "/") await cache.put("/", response.clone());
        }
        return response;
      } catch {
        return (await cache.match(request)) || (await cache.match("/")) || Response.error();
      }
    })());
    return;
  }

  if (STATIC_ASSET.test(url.pathname) || url.pathname === "/manifest.json") {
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
