// نقطة البداية
import { firebaseConfig } from './firebase-config.js?v=1798158000';
import { initDb, onAuth, signIn, signOutNow, dbState, isCloud } from './db.js?v=1798158000';
import { S, startState } from './state.js?v=1798158000';
import { esc, toast, confirmBox } from './util.js?v=1798158000';
import { bindDeleteClicks } from './purge.js?v=1798158000';
import { isDirty, runCleanup, clearDirty } from './nav.js?v=1798158000';
import * as home from './screens/home.js?v=1798158000';
import * as sell from './screens/sell.js?v=1798159200';
import * as stock from './screens/stock.js?v=1798159200';
import * as supply from './screens/supply.js?v=1798159200';
import * as customers from './screens/customers.js?v=1798158000';
import * as expenses from './screens/expenses.js?v=1798158000';
import * as reports from './screens/reports.js?v=1798158000';
import * as reportsHub from './screens/reportsHub.js?v=1798158000';
import * as settings from './screens/settings.js?v=1798158000';
import * as movements from './screens/movements.js?v=1798158000';
import * as invoices from './screens/invoices.js?v=1798158000';
import * as backup from './screens/backup.js?v=1798158000';
import * as prices from './screens/prices.js?v=1798159800';
import * as count from './screens/count.js?v=1798158000';
import * as profits from './screens/profits.js?v=1798159200';
import * as priceadjust from './screens/priceadjust.js?v=1798158000';
import * as hives from './screens/hives.js?v=1798158000';
import * as orders from './screens/orders.js?v=1798158000';
import * as qrcards from './screens/qrcards.js?v=1798158000';
import * as seasons from './screens/seasons.js?v=1798158000';
import * as suppliers from './screens/suppliers.js?v=1798161800';
import * as treasury from './screens/treasury.js?v=1798158000';
import * as returns from './screens/returns.js?v=1798158000';
import * as production from './screens/production.js?v=1798158000';
import * as consignments from './screens/consignments.js?v=1798158000';
import * as opening from './screens/opening.js?v=1798158000';
import * as auditlog from './screens/log.js?v=1798158000';
import * as compare from './screens/compare.js?v=1798158000';
import { ensureWeeklyReport } from './weekly.js?v=1798158000';
import { MORE_ITEMS, MENU_GROUPS } from './menu.js?v=1798158000';
import { icon } from './icons.js?v=1798158000';

const suppliersList = { render: (el) => { suppliers.setTab('list'); suppliers.render(el); } };
const suppliersBills = { render: (el) => { suppliers.setTab('bills'); suppliers.render(el); } };
const SCREENS = { home, sell, stock, supply, customers, expenses, reports: reportsHub, report: reports, settings, movements, invoices, backup, prices, count, profits, priceadjust, hives, orders, qrcards, seasons, suppliers: suppliersList, bills: suppliersBills, purchases: supply, treasury, returns, production, consignments, opening, log: auditlog, compare };
const NAV_MAP = { home: 'home', sell: 'sell', stock: 'stock', supply: 'stock', customers: 'customers', reports: 'reports', report: 'reports', seasons: 'reports', profits: 'reports', expenses: 'reports', settings: '', movements: '', invoices: '', backup: '', prices: '', count: '', priceadjust: '', hives: '', orders: '', qrcards: '', suppliers: '', bills: '', purchases: '', treasury: '', returns: '', production: '', consignments: '', opening: '', log: '', compare: '' };
let currentRoute = 'home';

/* ---------- الرجوع: تاريخ حقيقي جوه البرنامج ---------- */
const NAV_KEY = 'manahel-nav';
const navStack = () => { try { return JSON.parse(sessionStorage.getItem(NAV_KEY) || '[]'); } catch (e) { return []; } };
const saveNav = (a) => { try { sessionStorage.setItem(NAV_KEY, JSON.stringify(a.slice(-50))); } catch (e) {} };
let backNav = false;      // إحنا اللي طالبين الرجوع
let leavingOk = false;    // وافقنا نسيب التعديلات — مفيش سؤال تاني
let lastHash = location.hash || '#/home';

async function askLeaveDirty() {
  const ok = await confirmBox('فيه تعديلات مش محفوظة', 'اللي كتبته في الشاشة دي لسه ما اتحفظش. تحب تسيبه؟', 'سيبها واخرج', true);
  if (ok) runCleanup();
  return ok;
}

function goBackNow() {
  const st = navStack();
  const prev = st.length > 1 ? st[st.length - 2] : 'home';
  if (st.length) st.pop();
  saveNav(st);
  const target = '#/' + prev;
  leavingOk = true;
  if ((location.hash || '#/home') === target) { backNav = false; renderRoute(); }
  else { backNav = true; location.hash = target; }
  setTimeout(() => { backNav = false; leavingOk = false; }, 700);
}

/* زرار الرجوع اللي في الهيدر */
export async function goBack() {
  if (isDirty()) {
    const ok = await askLeaveDirty();
    if (!ok) return false;
  }
  goBackNow();
  return true;
}
window.__manahelGoBack = goBack;

/* أي تغيير في العنوان (زرار رجوع الأندرويد أو المتصفح): لو فيه تعديلات مش محفوظة نسأل الأول */
window.addEventListener('hashchange', async () => {
  if (!S.ready) return;
  const next = location.hash || '#/home';
  if (isDirty() && !leavingOk) {
    try { history.replaceState(null, '', lastHash || '#/home'); } catch (e) {}
    const ok = await askLeaveDirty();
    if (!ok) return;
    leavingOk = true;
    location.hash = next;
    return;
  }
  leavingOk = false;
  renderFromHash();
});

const $ = (id) => document.getElementById(id);

export function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('manahel-theme', next); } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  return next;
}

function setNet() {
  const dot = $('netDot');
  if (!dot) return;
  const on = navigator.onLine;
  dot.className = 'net-dot' + (on ? '' : ' off');
  dot.title = on ? 'متصل' : 'بدون إنترنت — بيتسجل على الجهاز وهيتزامن لما يرجع';
}

function showAuth() {
  document.getElementById('app').hidden = true;
  const b = document.getElementById('boot');
  b.hidden = false;
  b.innerHTML = `
    <div class="auth">
      <div class="logo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5 20 7v10l-8 4.5L4 17V7l8-4.5Z"/><path d="M12 8.2c1.6 1.6 2.6 2.8 2.6 4.1a2.6 2.6 0 0 1-5.2 0c0-1.3 1-2.5 2.6-4.1Z"/></svg>
      </div>
      <h1>مناحل عزة الاسلام</h1>
      <p>برنامج التجارة — سجّل الدخول</p>
      <label class="field"><span>الإيميل</span>
        <input class="input" id="authEmail" type="email" inputmode="email" autocomplete="username" placeholder="example@gmail.com" />
      </label>
      <label class="field"><span>الباسورد</span>
        <input class="input" id="authPass" type="password" autocomplete="current-password" placeholder="••••••••" />
      </label>
      <button class="btn btn-primary btn-xl btn-block" id="authBtn">دخول</button>
      <div id="authErr" style="color:#C0392B;text-align:center;margin-top:10px;font-size:14px"></div>
      <p style="margin-top:18px;font-size:12px">البيانات على حسابك الخاص في Firebase — محدش يشوفها غيرك.</p>
    </div>`;
  $('authBtn').onclick = async () => {
    const email = $('authEmail').value.trim();
    const pass = $('authPass').value;
    if (!email || !pass) { $('authErr').textContent = 'اكتب الإيميل والباسورد'; return; }
    $('authBtn').disabled = true;
    $('authBtn').textContent = 'بيدخل…';
    try {
      await signIn(email, pass);
    } catch (e) {
      $('authErr').textContent = 'الإيميل أو الباسورد غلط';
      $('authBtn').disabled = false;
      $('authBtn').textContent = 'دخول';
    }
  };
  $('authPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('authBtn').click(); });
}

let weeklyChecked = false;

function buildSidebar() {
  const el = document.getElementById('sidebar');
  if (!el || el.dataset.built === '1') return;
  const dark = currentTheme() === 'dark';
  el.innerHTML = `
    <div class="side-head">${icon('menu', 'ic-sm')}<span>القائمة</span></div>
    <div class="side-list">
      ${MENU_GROUPS.map((g) => {
        const items = MORE_ITEMS.filter((x) => x.g === g.id);
        if (!items.length) return '';
        return `<div class="side-group">
          <div class="side-gt">${g.t}</div>
          ${items.map((x) => `
            <button class="side-item" data-side="${x.r}" title="${x.t}">
              ${icon(x.ic, 'ic-sm')}<span>${x.t}</span>
            </button>`).join('')}
        </div>`;
      }).join('')}
      <div class="side-group">
        <div class="side-gt">الشكل</div>
        <button class="side-item" id="sideTheme">
          ${icon(dark ? 'sun' : 'moon', 'ic-sm')}<span>${dark ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
        </button>
      </div>
    </div>`;
  /* أي عنصر مالوش قسم يظهر في الآخر */
  const rest = MORE_ITEMS.filter((x) => !MENU_GROUPS.some((g) => g.id === x.g));
  if (rest.length) {
    const list = el.querySelector('.side-list');
    const box = document.createElement('div');
    box.className = 'side-group';
    box.innerHTML = `<div class="side-gt">المزيد</div>` + rest.map((x) => `
      <button class="side-item" data-side="${x.r}" title="${x.t}">${icon(x.ic, 'ic-sm')}<span>${x.t}</span></button>`).join('');
    list.insertBefore(box, list.lastElementChild);
    box.querySelectorAll('[data-side]').forEach((b) => { b.onclick = () => { location.hash = '#/' + b.dataset.side; }; });
  }
  el.dataset.built = '1';
  el.querySelectorAll('[data-side]').forEach((b) => {
    b.onclick = () => { location.hash = '#/' + b.dataset.side; };
  });
  const th = el.querySelector('#sideTheme');
  if (th) th.onclick = () => { toggleTheme(); buildSidebarRefresh(); };
}

function buildSidebarRefresh() {
  const el = document.getElementById('sidebar');
  if (!el) return;
  const dark = currentTheme() === 'dark';
  const btn = el.querySelector('#sideTheme');
  if (btn) btn.innerHTML = `${icon(dark ? 'sun' : 'moon', 'ic-sm')}<span>${dark ? 'الوضع النهاري' : 'الوضع الليلي'}</span>`;
}

function markSidebar(route) {
  document.querySelectorAll('.side-item[data-side]').forEach((b) => {
    b.classList.toggle('on', b.dataset.side === route);
  });
}

function renderFromHash() {
  const h = (location.hash || '#/home').replace('#/', '');
  lastHash = location.hash || '#/home';
  const st = navStack();
  if (backNav) { backNav = false; }
  else if (st[st.length - 1] !== h) { st.push(h); saveNav(st); }
  renderRoute();
}

function renderRoute() {
  const h = (location.hash || '#/home').replace('#/', '');
  const [name, param] = h.split('/');
  const key = SCREENS[name] ? name : 'home';
  currentRoute = key;
  const el = $('screen');
  if (!el) return;
  el.innerHTML = '';
  const navKey = NAV_MAP[key] ?? 'home';
  document.querySelectorAll('.nav-item').forEach((a) => {
    a.classList.toggle('on', !!navKey && a.dataset.route === navKey);
  });
  markSidebar(key);
  clearDirty();
  const bb = $('backBtn');
  if (bb) bb.hidden = key === 'home';
  try {
    SCREENS[key].render(el, param);
  } catch (e) {
    console.error(e);
    el.innerHTML = '<div class="empty">حصل خطأ في العرض: ' + esc(e.message) + '</div>';
  }
  window.scrollTo(0, 0);
}

function renderApp() {
  const boot = $('boot');
  if (boot) boot.hidden = true;
  $('app').hidden = false;
  if (S.settings && S.settings.businessName) $('brandName').textContent = S.settings.businessName;
  $('brandSub').textContent = isCloud() ? 'البيانات متزامنة' : 'وضع المعاينة';
  buildSidebar();
  const bb = $('backBtn');
  if (bb) bb.onclick = () => { goBack(); };
  renderFromHash();
}

function go(route) {
  if (location.hash === '#/' + route) renderRoute();
  else location.hash = '#/' + route;
}

export function openMenu() {
  import('./ui.js').then(({ showMoreMenu }) => showMoreMenu());
}

/* (الرجوع بيتعامل معاه فوق في hashchange) */
window.addEventListener('online', () => { setNet(); toast('رجع الاتصال — جاري المزامنة', 'ok'); });
window.addEventListener('offline', () => { setNet(); toast('بدون إنترنت — الشغل بيتسجل على الجهاز'); });

function layoutNav() {
  // شريط التنقل جوه .app-main: ثابت تحت على الموبايل، صف فوق المحتوى على الديسكتوب (CSS)
}

async function boot() {
  setNet();
  bindDeleteClicks();
  try {
    // وضع التجربة: ?test=1 يشغّل مخزن محلي منفصل (مش بيانات إسلام الحقيقية)
    if (location.search.includes('test=1')) { window.__MANAHEL_TEST__ = true; }
    await initDb(window.__MANAHEL_TEST__ ? null : firebaseConfig);
  } catch (e) {
    console.error(e);
    toast('مشكلة في الاتصال بقاعدة البيانات', 'err');
  }
  onAuth((user) => {
    if (!user && isCloud()) { showAuth(); return; }
    startState(() => {
      if (S.ready) renderApp();
      if (S.ready && !weeklyChecked) {
        weeklyChecked = true;
        ensureWeeklyReport().then(() => { if (S.ready) renderRoute(); }).catch(() => {});
      }
    });
  });
  document.querySelectorAll('.nav-item').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const r = a.dataset.route;
      if (r === 'more') { openMenu(); return; }
      go(r);
    });
  });
  const menuBtn = $('menuBtn');
  if (menuBtn) menuBtn.onclick = () => openMenu();
  if (navigator.serviceWorker) {
    if (location.search.includes('nosw')) {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
      caches && caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
    } else {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }
}

window.appGo = go;
window.appToggleTheme = toggleTheme;
window.appCurrentTheme = currentTheme;
window.appSignOut = signOutNow;
boot();
