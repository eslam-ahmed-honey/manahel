// Service worker — تخزين مؤقت للبرنامج نفسه (يشتغل بدون نت)
const CACHE = 'manahel-v1';
const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/util.js',
  './js/db.js',
  './js/state.js',
  './js/ui.js',
  './js/firebase-config.js',
  './js/screens/home.js',
  './js/screens/sell.js',
  './js/screens/stock.js',
  './js/screens/customers.js',
  './js/screens/expenses.js',
  './js/screens/reports.js',
  './js/screens/settings.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isShell = url.origin === location.origin;
  const isFirebase = /gstatic\.com|googleapis\.com/.test(url.hostname);

  if (isShell || isFirebase) {
    e.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && (isShell || isFirebase)) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => hit || Response.error());
      })
    );
    return;
  }
  // باقي الطلبات (Firestore) على الشبكة عادي
});
