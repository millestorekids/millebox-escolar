const cacheName = "millebox-shell-2.0.1";
const files = [
  "./",
  "./index.html",
  "./style.css",
  "./kit.svg",
  "./api.js",
  "./app.js",
  "./data.js",
  "./quote.js",
  "./sales.js",
  "./start.js",
];
self.oninstall = (e) =>
  e.waitUntil(caches.open(cacheName).then((c) => c.addAll(files)));
self.onactivate = (e) => e.waitUntil(self.clients.claim());
self.onfetch = (e) => {
  if (
    e.request.method === "GET" &&
    files.some((f) => new URL(f, self.location).href === e.request.url)
  )
    e.respondWith(
      caches
        .open(cacheName)
        .then((c) => c.match(e.request))
        .then((r) => r || fetch(e.request)),
    );
};
