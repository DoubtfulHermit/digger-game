// Vite fills these two values from the actual production build.
const CACHE = '__YARD_CACHE__';
const FILES = __YARD_FILES__;
const known = new Set(FILES);
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((path) => new Request(path, { cache: 'reload' })))),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key === 'digger-v1' || (key.startsWith('little-digger-') && key !== CACHE))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = request.mode === 'navigate' ? '/index.html' : url.pathname;
  if (!known.has(path)) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(path)) || fetch(request)));
});
