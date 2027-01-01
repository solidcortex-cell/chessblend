/*
 * ChessBlend service worker.
 * Caches the app shell, the hashed build files and the local engine assets so
 * the installed mobile app opens offline after the first online load.
 */
const CACHE_NAME = 'chessblend-shell-v1';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

async function cacheAppShell(cache) {
  await Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)));

  // Cache the hashed JS and CSS files named in index.html, so the first
  // install is usable offline without a second online visit.
  try {
    const response = await fetch('./index.html', { cache: 'reload' });
    if (!response.ok) return;
    const html = await response.text();
    const assets = new Set();
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const url = match[1];
      if (/(^|\/)assets\//.test(url)) assets.add(url);
    }
    await Promise.allSettled([...assets].map((url) => cache.add(url)));
  } catch {
    // The online app still works if this optional pre-cache fails.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cacheAppShell)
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

function isCacheable(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.endsWith('/sw.js')) return false;
  // The 80 MB single-file build and the mobile packages are user downloads; never store them in Cache Storage.
  if (url.pathname.endsWith('/chessblend-standalone.html')) return false;
  if (url.pathname.includes('/downloads/')) return false;
  if (request.headers.has('range')) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!isCacheable(request)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('./index.html', copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => (await caches.match('./index.html')) || (await caches.match('./')) || Response.error()),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
        }
        return response;
      });
    }),
  );
});
