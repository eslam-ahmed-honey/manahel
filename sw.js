// Service worker — تخزين مؤقت للبرنامج نفسه (يشتغل بدون نت) + إشعارات الموبايل
const CACHE = 'manahel-v60';
const SHELL = [
  './?v=1798158000',
  './index.html?v=1798158000',
  './css/fonts.css?v=1798158000',
  './css/styles.css?v=1798158000',
  './fonts/cairo-arabic.woff2?v=1798158000',
  './fonts/cairo-latin.woff2?v=1798158000',
  './fonts/cairo-latin-ext.woff2?v=1798158000',
  './js/app.js?v=1798158000',
  './js/util.js?v=1798158000',
  './js/db.js?v=1798158000',
  './js/state.js?v=1798158000',
  './js/ui.js?v=1798158000',
  './js/icons.js?v=1798158000',
  './js/barcode.js?v=1798158000',
  './js/scanner.js?v=1798158000',
  './js/weekly.js?v=1798158000',
  './js/messages.js?v=1798158000',
  './js/excel.js?v=1798158000',
  './js/push.js?v=1798158000',
  './js/jsbarcode.min.js?v=1798158000',
  './js/firebase-config.js?v=1798158000',
  './js/screens/home.js?v=1798158000',
  './js/screens/sell.js?v=1798158000',
  './js/screens/stock.js?v=1798158000',
  './js/screens/supply.js?v=1798158000',
  './js/screens/customers.js?v=1798158000',
  './js/screens/expenses.js?v=1798158000',
  './js/screens/reports.js?v=1798158000',
  './js/screens/reportsHub.js?v=1798158000',
  './js/screens/settings.js?v=1798158000',
  './js/screens/movements.js?v=1798158000',
  './js/screens/invoices.js?v=1798158000',
  './js/screens/backup.js?v=1798158000',
  './js/screens/prices.js?v=1798158000',
  './js/screens/count.js?v=1798158000',
  './js/screens/profits.js?v=1798158000',
  './js/screens/priceadjust.js?v=1798158000',
  './js/screens/hives.js?v=1798158000',
  './js/returnlog.js?v=1798158000',
  './js/screens/suppliers.js?v=1798158000',
  './js/screens/purchases.js?v=1798158000',
  './js/screens/treasury.js?v=1798158000',
  './js/screens/returns.js?v=1798158000',
  './js/screens/production.js?v=1798158000',
  './js/screens/consignments.js?v=1798158000',
  './js/audit.js?v=1798158000',
  './js/screens/opening.js?v=1798158000',
  './js/screens/log.js?v=1798158000',
  './js/screens/compare.js?v=1798158000',
  './js/screens/orders.js?v=1798158000',
  './js/screens/qrcards.js?v=1798158000',
  './js/screens/seasons.js?v=1798158000',
  './manifest.webmanifest?v=1798158000',
  './icons/icon-192.png?v=1798158000',
  './icons/icon-512.png?v=1798158000',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'manahel-push-log').map((k) => caches.delete(k))))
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

/* ---------- إشعارات الموبايل ---------- */
const LOG_CACHE = 'manahel-push-log';

function readPayload(e) {
  if (!e.data) return {};
  try { return e.data.json(); } catch (err) {
    try { return { body: e.data.text() }; } catch (e2) { return {}; }
  }
}

self.addEventListener('push', (e) => {
  const d = readPayload(e);
  const title = d.title || 'مناحل عزة الاسلام';
  const body = d.body || '';
  e.waitUntil((async () => {
    try {
      await self.registration.showNotification(title, {
        body,
        icon: './icons/icon-192.png?v=1798158000',
        badge: './icons/icon-192.png?v=1798158000',
        dir: 'rtl',
        lang: 'ar',
        tag: d.tag || 'manahel',
        renotify: true,
        data: { url: d.url || './index.html?v=1798158000', at: Date.now() },
      });
    } catch (err) { /* بعض المتصفحات بترفض الشكل ده — بنكمل عادي */ }
    try {
      const c = await caches.open(LOG_CACHE);
      await c.put('/__last-push', new Response(JSON.stringify({ at: new Date().toISOString(), title, body, tag: d.tag || '' }), { headers: { 'Content-Type': 'application/json' } }));
    } catch (err) {}
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || './index.html?v=1798158000';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.includes(location.origin) && 'focus' in c) { try { await c.focus(); return; } catch (err) {} }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
