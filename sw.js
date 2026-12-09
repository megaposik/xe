// Офлайн-режим «Считалки углеводов», сборка 83.
// Страница: сначала сеть (новая сборка приходит сразу), без сети — сохранённая копия.
// Остальные файлы и шрифты: сначала сохранённая копия.
const CACHE = "xe-build-83";
const FILES = ["./", "./index.html", "./data.js?v=83", "./i18n.js?v=83", "./data-us.js?v=83", "./calc.js?v=83", "./lang-de.js?v=83", "./lang-en.js?v=83", "./lang-es.js?v=83", "./lang-pl.js?v=83", "./manifest.webmanifest", "./manifest-en.webmanifest", "./manifest-es.webmanifest", "./manifest-pl.webmanifest", "./manifest-de.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./icon-maskable.png"];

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
