// Auto-updating Service Worker for 《老板来一卷》 (V8.2 Browser Playtest UX & Visual Polish)
const CACHE_NAME = 'boss-one-wrap-pwa-v8-2-1';
const CORE_ICONS = [
  '/favicon.svg?v=451fa95f',
  '/favicon.ico?v=451fa95f',
  '/icons/apple-touch-icon.png?v=451fa95f',
  '/icons/icon-192.png?v=451fa95f',
  '/icons/icon-512.png?v=451fa95f',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ICONS)).catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('boss-one-wrap-pwa-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API calls, manifest, or service worker — always fetch fresh so PWA icons & scores stay current!
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/sw.js'
  ) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // Network-first for HTML navigation so updated index.html / favicon links take effect immediately
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Stale-while-revalidate strictly scoped to CURRENT CACHE_NAME (never return stale sprites from older cache buckets!)
  if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req)
            .then((res) => {
              if (res && res.ok) {
                cache.put(req, res.clone()).catch(() => undefined);
              }
              return res;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
  }
});
