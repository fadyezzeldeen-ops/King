// Service Worker — ملك الاسكرينات
// v98: تحديث كاش الواجهة بعد ما Escape بقى يشيل آخر سطر من الفاتورة بالترتيب الآمن.
// v97: تحديث كاش الواجهة بعد شيل زرار «بيع 1» من إجراءات الصنف ومراجعة شكل اللاب والتليفون.
// v96: تحديث كاش الواجهة بعد تثبيت Escape (بيقفل النوافذ بس) وتأكيد تفريغ الفاتورة.
// v95: تحديث كاش الواجهة بعد مراجعة شاملة للاب والتليفون (نفس إصلاحات v94 + تأكيد إن اللاب ما اتغيرش).
// v94: تحديث كاش الواجهة بعد منع زوم الموبايل (خط 16 لكل الخانات) وإصلاحات لمس وشريط الإجمالي.
// v93: تحديث كاش الواجهة بعد ما أرقام المخزون بتتحدث لوحدها بعد كل مزامنة من غير ما تلمس شغل المستخدم.
// v89: تحديث كاش الواجهة بعد ما التابات بقت صف واحد على اللاب وبيب سكانر عند إضافة صنف.
// v88: تحديث كاش الواجهة بعد إصلاح تخطيط اللاب (الهيدر، التابات، أزرار الدفع).
// v87: تحديث كاش الواجهة بعد تبسيط «شراء جديد» لتلات خانات (مورد + إجمالي + مدفوع).
// v86: تحديث كاش الواجهة بعد تبسيط «شراء جديد» وتاب الموردين.
// v85: تحديث كاش الواجهة بعد إضافة «تحصيل من زبون» في شاشة البيع وإصلاح خانة الإجماليات في الفاتورة.
// v84: تحديث كاش الواجهة بعد إضافة وضع البائع وصور التقارير.
// v83: المرتجع الجزئي والجرد.
// v82: تحديث كاش الواجهة بعد إضافة الموردين وفواتير الشراء.
// v81: تحديث كاش الواجهة بعد إضافة التعديل الجماعي للمخزن.
// v80: تحديث كاش الواجهة بعد إضافة الآجل (زباين ورصيد ومدفوعات).
// v79: تحديث كاش الواجهة بعد تثبيت المزامنة وحماية الباسورد.
// v78: تحديث كاش الواجهة بعد تغيير شاشة المخزن (سطر واحد لكل صنف + نافذة الموديلات).
// v77: صور الفاتورة كاملة في الكاش (الخلفية + اللوجو + التذييل) + الخط، عشان
// الفاتورة تشتغل أوفلاين بعد أول تحميل.
const CACHE_VERSION = 'v98-escape-undo';
const CACHE_NAME = `king-of-screens-${CACHE_VERSION}`;

// ملفات الفاتورة — أي ملف جديد في الفاتورة لازم يتضاف هنا.
const INVOICE_ASSETS = [
  './invoice.js',
  './invoice-bg.jpg',
  './invoice-footer.png',
  './logo-transparent.png'
];

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-180.png',
  './icon-192-clear.png',
  './icon-512-clear.png',
  './icon-maskable.png',
  './header-logo.png',
  './fb.js',
  './push-worker.js'
];

const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap';
const FIREBASE_ASSETS = ['app', 'firestore', 'auth']
  .map(n => `https://www.gstatic.com/firebasejs/10.12.5/firebase-${n}.js`);

const PRECACHE = [...SHELL_ASSETS, ...INVOICE_ASSETS, FONT_CSS, ...FIREBASE_ASSETS];

// تحميل كل ملف لوحده: لو ملف واحد فشل (نت مقطوع أو ملف مش موجود) الباقي بيتحفظ
// عادي، بدل ما الكاش كله يفضل فاضي.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && (res.ok || res.type === 'opaque')) await cache.put(url, res);
      } catch (e) { /* نكمّل باقي الملفات */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

function isNavigation(request) {
  return request.mode === 'navigate' ||
    (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(request, { ignoreSearch: false });
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    // مفيش نت ومفيش كاش: ندوّر على نفس الملف بدون أي باراميتر إضافي.
    const fallback = await cache.match(request, { ignoreSearch: true });
    if (fallback) return fallback;
    throw e;
  }
}

async function networkFirst(request, fallbackToShell) {
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE_NAME).then((c) => c.put(request, copy)).catch(() => {});
    }
    return res;
  } catch (e) {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    // صفحة التطبيق بس هي اللي بترجع index.html. أي صورة أو ملف JS بيرجع خطأ
    // بدل ما HTML يتحمّل مكان صورة (اللي كان بيخلي الفاتورة تفشل).
    if (fallbackToShell) {
      const shell = await cache.match('./index.html') || await cache.match('./');
      if (shell) return shell;
    }
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // الخطوط: كاش أولاً عشان الفاتورة تطلع بنفس الشكل أوفلاين.
  if (FONT_HOSTS.has(url.hostname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  // صور الفاتورة وأيقونات التطبيق: كاش أولاً (سرعة + أوفلاين).
  if (url.origin === location.origin && /\.(png|jpe?g|webp|gif|svg|woff2?|ttf|otf|css|js)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.origin === location.origin && isNavigation(request)) {
    event.respondWith(networkFirst(request, true));
    return;
  }
  if (url.origin === location.origin || url.hostname === 'www.gstatic.com') {
    event.respondWith(networkFirst(request, false));
  }
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING' || (event.data && event.data.type === 'SKIP_WAITING')) self.skipWaiting();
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
