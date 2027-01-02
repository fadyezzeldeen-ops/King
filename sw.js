const CACHE_NAME = 'king-of-screens-v76-reference-invoice';
const ASSETS = ['./', './index.html', './manifest.json', './icon-180.png', './icon-192-clear.png', './icon-512-clear.png', './icon-maskable.png', './logo-transparent.png', './header-logo.png',
  './fb.js', './invoice.js', './invoice-bg.jpg', ...['app','firestore','auth'].map(n => `https://www.gstatic.com/firebasejs/10.12.5/firebase-${n}.js`)];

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


// استقبال Push من مزود الإشعارات عند إعداد Firebase Cloud Messaging وربط مفتاح VAPID.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    data = { title: 'ملك الاسكرينات', body: event.data ? event.data.text() : 'لديك إشعار جديد' };
  }
  const title = data.title || (data.notification && data.notification.title) || 'ملك الاسكرينات';
  const body = data.body || (data.notification && data.notification.body) || 'لديك تحديث جديد على السيستم';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: './icon-192-clear.png',
    badge: './icon-192-clear.png',
    data: { url: data.url || './index.html' },
    tag: data.tag || ('king-push-' + Date.now())
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ('focus' in client) { client.navigate(target); return client.focus(); }
    }
    return clients.openWindow(target);
  }));
});
