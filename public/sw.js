// Offline support. App files: network first, fall back to cache (so updates
// show up right away when online). Library files from jsdelivr (Transformers.js
// and the ONNX runtime) are versioned, so cache first. The model weights are
// cached by Transformers.js itself in "transformers-cache".
const APP = "enew-app-v3";
const LIB = "enew-lib-v1";
const SHELL = ["/", "/index.html", "/style.css", "/app.js", "/foods.js", "/icons.js", "/exchange.js", "/vision.js",
  "/vision-worker.js", "/vision/labels.json", "/fonts/unifont-thai.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("enew-") && k !== APP && k !== LIB).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "cdn.jsdelivr.net") {
    e.respondWith(caches.open(LIB).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }

  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(APP).then((c) => c.put(req, copy)); }
    return res;
  }).catch(async () => (await caches.match(req)) || (req.mode === "navigate" ? caches.match("/index.html") : Response.error())));
});
