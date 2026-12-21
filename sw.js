// Service worker — تخزين مؤقت للبرنامج نفسه (يشتغل بدون نت)
const CACHE = 'manahel-v3';
const SHELL = [
  './?v=1797887657',
  './index.html?v=1797887657',
  './css/fonts.css?v=1797887657',
  './css/styles.css?v=1797887657',
  './fonts/cairo-arabic.woff2?v=1797887657',
  './fonts/cairo-latin.woff2?v=1797887657',
  './fonts/cairo-latin-ext.woff2?v=1797887657',
  './js/app.js?v=1797887657',
  './js/util.js?v=1797887657',
  './js/db.js?v=1797887657',
  './js/state.js?v=1797887657',
  './js/ui.js?v=1797887657',
  './js/icons.js?v=1797887657',
  './js/firebase-config.js?v=1797887657',
  './js/screens/home.js?v=1797887657',
  './js/screens/sell.js?v=1797887657',
  './js/screens/stock.js?v=1797887657',
  './js/screens/customers.js?v=1797887657',
  './js/screens/expenses.js?v=1797887657',
  './js/screens/reports.js?v=1797887657',
  './js/screens/settings.js?v=1797887657',
  './manifest.webmanifest?v=1797887657',
  './icons/icon-192.png?v=1797887657',
  './icons/icon-512.png?v=1797887657',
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
  const sameOrigin = url.origin === location.origin;
  const isLib = /gstatic\.com|googleapis\.com/.test(url.hostname);
  if (!sameOrigin && !isLib) return; // Firestore وغيرة على الشبكة

  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || Response.error()))
  );
});
