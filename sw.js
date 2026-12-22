// Service worker — تخزين مؤقت للبرنامج نفسه (يشتغل بدون نت)
const CACHE = 'manahel-v7';
const SHELL = [
  './?v=1797928859',
  './index.html?v=1797928859',
  './css/fonts.css?v=1797928859',
  './css/styles.css?v=1797928859',
  './fonts/cairo-arabic.woff2?v=1797928859',
  './fonts/cairo-latin.woff2?v=1797928859',
  './fonts/cairo-latin-ext.woff2?v=1797928859',
  './js/app.js?v=1797928859',
  './js/util.js?v=1797928859',
  './js/db.js?v=1797928859',
  './js/state.js?v=1797928859',
  './js/ui.js?v=1797928859',
  './js/icons.js?v=1797928859',
  './js/barcode.js?v=1797928859',
  './js/scanner.js?v=1797928859',
  './js/weekly.js?v=1797928859',
  './js/messages.js?v=1797928859',
  './js/jsbarcode.min.js?v=1797928859',
  './js/firebase-config.js?v=1797928859',
  './js/screens/home.js?v=1797928859',
  './js/screens/sell.js?v=1797928859',
  './js/screens/stock.js?v=1797928859',
  './js/screens/customers.js?v=1797928859',
  './js/screens/expenses.js?v=1797928859',
  './js/screens/reports.js?v=1797928859',
  './js/screens/settings.js?v=1797928859',
  './js/screens/movements.js?v=1797928859',
  './js/screens/invoices.js?v=1797928859',
  './manifest.webmanifest?v=1797928859',
  './icons/icon-192.png?v=1797928859',
  './icons/icon-512.png?v=1797928859',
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
