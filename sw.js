// Offline support: serve from cache first, refresh the cache in the background.
// Do not edit: the deploy workflow replaces this with '<brand>-<version>' (version from the git tag),
// so every published build gets its own cache and phones pick up the new files.
const CACHE = 'app-dev';
// Apps on the same website share their caches: only clean up the ones of this brand.
const PREFIX = CACHE.slice(0, CACHE.indexOf('-') + 1);
const ASSETS = [
  './',
  'index.html',
  'style.css',
  'i18n.js',
  'qr.js',
  'app.js',
  'brand/brand.js',
  'brand/manifest.webmanifest',
  'brand/icons/favicon.ico',
  'brand/icons/favicon.svg',
  'brand/icons/apple-touch-icon.png',
  'brand/icons/icon-192.png',
  'brand/icons/icon-512.png',
  'brand/icons/icon-maskable-192.png',
  'brand/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.startsWith(PREFIX)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const refresh = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || refresh;
    })
  );
});
