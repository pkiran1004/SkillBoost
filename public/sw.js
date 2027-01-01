const revision = new URL(self.location.href).searchParams.get("rev") || "1";
const key = "brand-" + revision;
const assets = ["/logo.webp", "/icon-192.png", "/icon-512.png"];
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      await cache.addAll(
        assets.map((a) => new Request(a, { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("brand-") && k !== key) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method === "GET" &&
    url.origin === self.location.origin &&
    assets.includes(url.pathname)
  )
    e.respondWith(
      caches
        .match(e.request, { cacheName: key })
        .then((r) => r || fetch(e.request)),
    );
});
