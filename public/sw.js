const cache = "krik-1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches.open(cache).then(async (c) => {
      let r = await fetch("/");
      let html = await r.clone().text();
      await c.addAll([
        "/ball.svg",
        "/manifest.json",
        ...Array.from(
          html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
          (x) => x[1],
        ),
      ]);
      await c.put("/", r);
      await self.skipWaiting();
    }),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  let u = new URL(e.request.url);
  if (
    u.origin !== location.origin ||
    u.pathname.startsWith("/api") ||
    e.request.method !== "GET"
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) await (await caches.open(cache)).put(e.request, r.clone());
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
self.addEventListener("push", (e) => {
  let m = e.data.json();
  e.waitUntil(
    self.registration.showNotification(m.title, {
      body: m.body,
      icon: "/ball.svg",
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
