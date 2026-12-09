// Offline cache for the demo: after the first visit the page loads without a
// network. Network first (so updates always show up when online), falling back
// to the cache when the network fails or hangs on bad conference wifi.
const CACHE = "nca-live-demo-v1";
const ASSETS = ["./", "./index.html", "./nca-weights.js", "./sw.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const network = Promise.race([
    fetch(req),
    new Promise((_, reject) => setTimeout(() => reject(new Error("network timeout")), 2500)),
  ]);
  e.respondWith(
    network
      .then((res) => {
        // same-origin only: a captive portal's login page must never land in the cache
        if (res.ok && res.type === "basic") caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html")))
  );
});
