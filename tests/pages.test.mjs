import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const basePath = "/Amin-mission-";

test("exported HTML references only existing project-scoped assets", async () => {
  const html = await readFile("docs/index.html", "utf8");
  assert.ok(html.includes("AMIN | MISSION 1406"));
  const references = [...html.matchAll(/(?:src|href)="([^"?]+)/g)].map((m) => m[1]);
  assert.ok(references.length > 0);
  for (const path of references.filter((p) => p.startsWith("/"))) {
    assert.ok(path.startsWith(`${basePath}/`), path);
    await access(`docs/${path.slice(basePath.length + 1)}`);
  }
  await access("docs/.nojekyll");
});

test("installable manifest is scoped relative to its deployment directory", async () => {
  const manifest = JSON.parse(await readFile("docs/manifest.json", "utf8"));
  for (const key of ["id", "scope", "start_url"]) assert.equal(manifest[key], "./");
  assert.equal(manifest.icons[0].src, "./icon.svg");
  await access("docs/icon.svg");
});

test("health document does not require a database server", async () => {
  const health = JSON.parse(await readFile("docs/api/health", "utf8"));
  assert.equal(health.ok, true);
  assert.equal(health.mode, "static");
  assert.equal(health.storage, "browser");
});

test("service worker precaches the scoped shell and restores it offline", async () => {
  const origin = "https://example.github.io";
  const root = `${origin}${basePath}/`;
  const events = new Map();
  const stores = new Map();
  const responses = new Map([
    [root, '<html><script src="/Amin-mission-/_next/static/app.js"></script></html>'],
    [`${root}manifest.json`, "{}"],
    [`${root}icon.svg`, "<svg/>"],
    [`${root}_next/static/app.js`, "console.log('app')"],
  ]);
  let online = true;
  const key = (request) => typeof request === "string" ? request : request.url;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const data = stores.get(name);
      return {
        async put(request, response) { data.set(key(request), response.clone()); },
        async match(request) { return data.get(key(request))?.clone(); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
  const oldOwnCache = `amin-mission-1406-${basePath}/-v1`;
  const otherProjectCache = "amin-mission-1406-/another-project/-v2";
  stores.set(oldOwnCache, new Map());
  stores.set(otherProjectCache, new Map());
  vm.runInNewContext(await readFile("public/sw.js", "utf8"), {
    URL, Response, caches,
    self: {
      location: { href: `${root}sw.js`, origin },
      addEventListener(name, handler) { events.set(name, handler); },
      async skipWaiting() {},
      clients: { async claim() {} },
    },
    async fetch(request) {
      if (!online) throw new Error("offline");
      const url = key(request);
      assert.ok(url.startsWith(root), `Unscoped request: ${url}`);
      assert.ok(responses.has(url), `Unexpected request: ${url}`);
      return new Response(responses.get(url));
    },
  });
  let completed;
  events.get("install")({ waitUntil(promise) { completed = promise; } });
  await completed;
  events.get("activate")({ waitUntil(promise) { completed = promise; } });
  await completed;
  assert.equal(stores.has(oldOwnCache), false);
  assert.equal(stores.has(otherProjectCache), true);
  online = false;
  let responsePromise;
  events.get("fetch")({
    request: { url: root, method: "GET", mode: "navigate" },
    respondWith(promise) { responsePromise = promise; },
  });
  assert.equal(await (await responsePromise).text(), responses.get(root));
  events.get("fetch")({
    request: { url: `${root}_next/static/app.js`, method: "GET" },
    respondWith(promise) { responsePromise = promise; },
  });
  assert.equal(await (await responsePromise).text(), responses.get(`${root}_next/static/app.js`));
  let intercepted = false;
  events.get("fetch")({
    request: { url: `${origin}/another-project/`, method: "GET", mode: "navigate" },
    respondWith() { intercepted = true; },
  });
  assert.equal(intercepted, false);
});
