// Service worker — تخزين مؤقت للبرنامج نفسه (يشتغل بدون نت)
const CACHE = 'manahel-v7';
const SHELL = [
  './?v=1797931996',
  './index.html?v=1797931996',
  './css/fonts.css?v=1797931996',
  './css/styles.css?v=1797931996',
  './fonts/cairo-arabic.woff2?v=1797931996',
  './fonts/cairo-latin.woff2?v=1797931996',
  './fonts/cairo-latin-ext.woff2?v=1797931996',
  './js/app.js?v=1797931996',
  './js/util.js?v=1797931996',
  './js/db.js?v=1797931996',
  './js/state.js?v=1797931996',
  './js/ui.js?v=1797931996',
  './js/icons.js?v=1797931996',
  './js/barcode.js?v=1797931996',
  './js/scanner.js?v=1797931996',
  './js/weekly.js?v=1797931996',
  './js/messages.js?v=1797931996',
  './js/jsbarcode.min.js?v=1797931996',
  './js/firebase-config.js?v=1797931996',
  './js/screens/home.js?v=1797931996',
  './js/screens/sell.js?v=1797931996',
  './js/screens/stock.js?v=1797931996',
  './js/screens/customers.js?v=1797931996',
  './js/screens/expenses.js?v=1797931996',
  './js/screens/reports.js?v=1797931996',
  './js/screens/settings.js?v=1797931996',
  './js/screens/movements.js?v=1797931996',
  './js/screens/invoices.js?v=1797931996',
  './manifest.webmanifest?v=1797931996',
  './icons/icon-192.png?v=1797931996',
  './icons/icon-512.png?v=1797931996',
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
