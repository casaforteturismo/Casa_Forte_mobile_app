const cacheName = "casa-forte-shell-v2";
const cacheable = (url) => url.origin === self.location.origin && (url.pathname === "/" || url.pathname.startsWith("/assets/"));
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("casa-forte-shell-") && name !== cacheName) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("message", (event) => {
  if (event.data?.type !== "CACHE_SHELL" || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      const urls = [...new Set(["/", ...event.data.urls])].map((value) => new URL(value, self.location.origin)).filter(cacheable);
      await Promise.all(urls.map(async (url) => {
        const response = await fetch(url.href, { credentials: "omit" });
        if (!response.ok) throw new Error("Application resource unavailable");
        await cache.put(url.href, response);
      }));
      event.ports[0]?.postMessage({ success: true });
    } catch { event.ports[0]?.postMessage({ success: false }); }
  })());
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request);
        if (response.ok && response.headers.get("content-type")?.includes("text/html")) await (await caches.open(cacheName)).put(new URL("/", self.location.origin).href, response.clone());
        return response;
      } catch {
        const saved = await (await caches.open(cacheName)).match(new URL("/", self.location.origin).href, { ignoreVary: true });
        return saved || new Response("Abra o portal com conexão e salve sua viagem para uso offline.", { status: 503, headers: { "content-type": "text/plain;charset=utf-8" } });
      }
    })());
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      // Only public, hashed application assets are cached. A browser's module
      // request can send Origin while the explicit prefetch does not.
      const saved = await cache.match(event.request, { ignoreVary: true });
      if (saved) return saved;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    })());
  }
  // Authenticated JSON responses, signed document URLs and API requests are never cached here.
});
