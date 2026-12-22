// نقطة البداية
import { firebaseConfig } from './firebase-config.js?v=1797965010';
import { initDb, onAuth, signIn, signOutNow, dbState, isCloud } from './db.js?v=1797965010';
import { S, startState } from './state.js?v=1797965010';
import { esc, toast } from './util.js?v=1797965010';
import * as home from './screens/home.js?v=1797965010';
import * as sell from './screens/sell.js?v=1797965010';
import * as stock from './screens/stock.js?v=1797965010';
import * as customers from './screens/customers.js?v=1797965010';
import * as expenses from './screens/expenses.js?v=1797965010';
import * as reports from './screens/reports.js?v=1797965010';
import * as reportsHub from './screens/reportsHub.js?v=1797965010';
import * as settings from './screens/settings.js?v=1797965010';
import * as movements from './screens/movements.js?v=1797965010';
import * as invoices from './screens/invoices.js?v=1797965010';
import * as backup from './screens/backup.js?v=1797965010';
import * as prices from './screens/prices.js?v=1797965010';
import * as count from './screens/count.js?v=1797965010';
import * as profits from './screens/profits.js?v=1797965010';
import * as priceadjust from './screens/priceadjust.js?v=1797965010';
import * as hives from './screens/hives.js?v=1797965010';
import * as orders from './screens/orders.js?v=1797965010';
import * as qrcards from './screens/qrcards.js?v=1797965010';
import * as seasons from './screens/seasons.js?v=1797965010';
import { ensureWeeklyReport } from './weekly.js?v=1797965010';

const SCREENS = { home, sell, stock, customers, expenses, reports: reportsHub, report: reports, settings, movements, invoices, backup, prices, count, profits, priceadjust, hives, orders, qrcards, seasons };
const NAV_MAP = { home: 'home', sell: 'sell', stock: 'stock', customers: 'customers', reports: 'reports', report: 'reports', seasons: 'reports', profits: 'reports', expenses: 'reports', settings: '', movements: '', invoices: '', backup: '', prices: '', count: '', priceadjust: '', hives: '', orders: '', qrcards: '' };
let currentRoute = 'home';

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
  renderRoute();
}

function go(route) {
  if (location.hash === '#/' + route) renderRoute();
  else location.hash = '#/' + route;
}

export function openMenu() {
  import('./ui.js').then(({ showMoreMenu }) => showMoreMenu());
}

window.addEventListener('hashchange', () => { if (S.ready) renderRoute(); });
window.addEventListener('online', () => { setNet(); toast('رجع الاتصال — جاري المزامنة', 'ok'); });
window.addEventListener('offline', () => { setNet(); toast('بدون إنترنت — الشغل بيتسجل على الجهاز'); });

function layoutNav() {
  const nav = document.getElementById('bottomNav');
  const app = document.getElementById('app');
  const screen = document.getElementById('screen');
  if (!nav || !app || !screen) return;
  const desktop = window.innerWidth >= 900;
  if (desktop && nav.nextElementSibling !== screen) app.insertBefore(nav, screen);
  else if (!desktop && nav.previousElementSibling !== screen) app.appendChild(nav);
}

async function boot() {
  setNet();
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
  layoutNav();
  window.addEventListener('resize', layoutNav);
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
