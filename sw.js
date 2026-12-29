const CACHE_NAME = 'king-of-screens-v37-clear-icon';
const ASSETS = ['./', './index.html', './manifest.json', './icon-180.png', './icon-192-clear.png', './icon-512-clear.png', './icon-maskable.png', './logo-transparent.png', './header-logo.png',
  './fb.js', ...['app','firestore','auth'].map(n => `https://www.gstatic.com/firebasejs/10.12.5/firebase-${n}.js`)];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin && url.hostname !== 'www.gstatic.com') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(event.request).then((r) => r || caches.match('./index.html')))
  );
});
