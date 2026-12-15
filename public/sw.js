/**
 * Water Wizard Studio Service Worker
 * - Network-first for HTML navigations so users get fresh deploys fast (with offline fallback)
 * - Cache-first for static /assets/, /sprites/, and full 200 /audio/ responses (saves hosting bandwidth!)
 * - Skips 206 Partial Content range requests safely (no Cache API errors on HTML5 <audio>)
 * - Supports instant one-click updates via SKIP_WAITING message + cleans old versioned caches on activate
 */

const CACHE_VERSION = '__WWS_BUILD_VERSION__';
const CACHE_NAME = `wws-cache-${CACHE_VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['./', './index.html'])).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('wws-cache-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache sw.js itself
  if (url.pathname.endsWith('/sw.js')) return;

  // Let browser HTTP cache handle 206 Range requests for audio streaming cleanly
  if (req.headers.has('range')) return;

  // Network-first for HTML navigations so updates are always picked up immediately
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for static assets, sprites, and full audio files (drastically cuts repeat bandwidth!)
  const isStaticAsset =
    url.pathname.includes('/assets/') ||
    url.pathname.includes('/sprites/') ||
    url.pathname.includes('/audio/');

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});
