/* Don't Trust Your Brain — offline service worker.
 * Network-first for page navigations (so updates arrive), cache-first for
 * hashed build assets. The app shell loads offline; playing needs the backend. */
const CACHE_NAME = 'dtby-cache-v3';
const APP_SHELL = ['./', './index.html', './assets/icons/logo.svg'];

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
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Never cache API calls: questions, scores and auth always come live from the backend.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only the game page is the offline shell; about.html, guides etc. are kept under their own URL.
          if (response.ok) {
            const copy = response.clone();
            const isShell = url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
            caches.open(CACHE_NAME).then((cache) => cache.put(isShell ? './index.html' : request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html'))),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
