const cacheName = "millebox-shell-dev";
const buildQuery = "";
const files = [
  "./",
  "./index.html",
  "./style.css",
  "./kit.svg",
  "./manifest.webmanifest",
  "./icone.svg",
  "./config.js",
  "./api.js",
  "./app.js",
  "./payments.js",
  "./logistics.js",
  "./data.js",
  "./sync.js",
  "./quote.js",
  "./sales.js",
  "./map-preview.js",
  "./prices.js",
  "./requests.js",
  "./parents.js",
  "./schools.js",
  "./shop-local.js", "./shop.js",
  "./account.js",
  "./product-image.js",
  "./variants.js",
  "./families.js",
  "./quote-controls.js",
  "./bank.js",
  "./smart.js",
  "./purchases.js",
  "./messages.js",
  "./bi.js",
  "./buyer.js",
  "./saas.js",
  "./invites.js",
  "./start.js",
];
if (buildQuery)
  files.push("./entrar.html", ...files.slice(2).map((f) => f + buildQuery));
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  );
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
