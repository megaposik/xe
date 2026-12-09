// Офлайн-режим «Считалки углеводов», сборка 87.
// Страница: сначала сеть (новая сборка приходит сразу), без сети — сохранённая копия.
// Остальные файлы и шрифты: сначала сохранённая копия.
const CACHE = "xe-build-87";
const FILES = ["./", "./index.html", "./data.js?v=87", "./i18n.js?v=87", "./data-us.js?v=87", "./calc.js?v=87", "./barcode.js?v=87", "./lang-de.js?v=87", "./lang-en.js?v=87", "./lang-es.js?v=87", "./lang-pl.js?v=87", "./manifest.webmanifest", "./manifest-en.webmanifest", "./manifest-es.webmanifest", "./manifest-pl.webmanifest", "./manifest-de.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./icon-maskable.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  // Ответы Open Food Facts (поиск по штрихкоду) не сохраняем: данные о продукте должны быть свежими.
  if (req.url.includes("openfoodfacts.org")) return;
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put("./index.html", copy)); return res; })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === "opaque")) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }))
  );
});
