const CACHE_PREFIX = 'dashpie-shell-';
const CACHE_NAME = 'dashpie-shell-v3';
const APP_BASE = new URL('./', self.location.href);
const INDEX_URL = new URL('index.html', APP_BASE).href;

// Replaced after Vite builds so every local JS, CSS, font, and imported asset
// is available before the app is first opened offline.
const BUILD_ASSETS = []; // @generated
const APP_SHELL = [
  new URL('', APP_BASE).href,
  INDEX_URL,
  new URL('manifest.webmanifest', APP_BASE).href,
  new URL('icon.svg', APP_BASE).href,
  ...BUILD_ASSETS.map((path) => new URL(path, self.location.origin).href),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // GitHub Pages shares an origin across repositories. Never read or write
  // caches for requests outside this app's own base path.
  if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_BASE.pathname)) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(INDEX_URL, response.clone()).catch(() => undefined);
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(INDEX_URL)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      try {
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') {
          await cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      } catch {
        // Do not return index.html for a missing script, stylesheet, or font.
        return Response.error();
      }
    })(),
  );
});
