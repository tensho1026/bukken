const name = "sumai-shell-v1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(name)
      .then((c) =>
        c.addAll([
          "/",
          "/home-192.png",
          "/home-512.png",
          "/manifest.webmanifest",
        ]),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== location.origin ||
    req.headers.has("RSC") ||
    !(
      url.pathname === "/" ||
      url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/home-") ||
      url.pathname === "/manifest.webmanifest"
    )
  )
    return;
  event.respondWith(
    (async () => {
      const c = await caches.open(name);
      try {
        const r = await fetch(req);
        if (r.ok) await c.put(req, r.clone()).catch(() => {});
        return r;
      } catch {
        return (await c.match(req)) || Response.error();
      }
    })(),
  );
});
