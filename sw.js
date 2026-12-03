// Network-first service worker: always tries the server so a new build shows up on the next
// open; falls back to the cache only when offline. Build files have hashed names, so old and
// new builds never collide. Old caches are dropped when a new worker activates.
const CACHE = "hollowgate-20261203-1222";
// AssetBundles (StreamingAssets/hgb/<nome>-<hash>.bundle, Scripts/Content.cs): nome com hash = conteúdo imutável, então cache-first
// num cache próprio que sobrevive às versões (só baixa de novo o que mudou). Ao ativar, apaga os que o build atual não lista (hgb/list.json).
const BUNDLES = "hollowgate-bundles";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE && key !== BUNDLES) await caches.delete(key);
    try {
      const r = await fetch("StreamingAssets/hgb/list.json", { cache: "no-store" });
      if (r.ok) {
        const keep = new Set(await r.json()), c = await caches.open(BUNDLES);
        for (const req of await c.keys()) if (!keep.has(req.url.split("/").pop().split("?")[0])) await c.delete(req);
      }
    } catch (e) { /* offline: limpa na próxima */ }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.url.includes("version.json")) return;          // always straight from the network
  if (req.url.includes("/Build/")) return;               // game binaries: leave them to the browser (Safari streams the wasm)
  if (req.url.includes("/StreamingAssets/hgb/") && req.url.endsWith(".bundle") && !req.headers.has("range")) {
    event.respondWith((async () => {
      const c = await caches.open(BUNDLES);
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.status === 200) event.waitUntil(c.put(req, res.clone()).catch(() => {}));   // grava em paralelo (o jogo vê o progresso); cota cheia: segue sem cache
      return res;
    })());
    return;
  }
  if (req.url.includes("/StreamingAssets/") || req.headers.has("range")) return; // videos use range requests (206 can't be cached)
  event.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.status === 200) (await caches.open(CACHE)).put(req, res.clone()).catch(() => {});
      return res;
    } catch (e) {
      const hit = await caches.match(req);
      if (hit) return hit;
      throw e;
    }
  })());
});
