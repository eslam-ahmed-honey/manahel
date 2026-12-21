// نقطة البداية
import { firebaseConfig } from './firebase-config.js?v=1797886753';
import { initDb, onAuth, signIn, signOutNow, dbState, isCloud } from './db.js?v=1797886753';
import { S, startState } from './state.js?v=1797886753';
import { esc, toast } from './util.js?v=1797886753';
import * as home from './screens/home.js?v=1797886753';
import * as sell from './screens/sell.js?v=1797886753';
import * as stock from './screens/stock.js?v=1797886753';
import * as customers from './screens/customers.js?v=1797886753';
import * as expenses from './screens/expenses.js?v=1797886753';
import * as reports from './screens/reports.js?v=1797886753';
import * as settings from './screens/settings.js?v=1797886753';

const SCREENS = { home, sell, stock, customers, expenses, reports, settings };
const NAV_MAP = { home: 'home', sell: 'sell', stock: 'stock', customers: 'customers', expenses: 'more', reports: 'more', settings: 'more' };
let currentRoute = 'home';

const $ = (id) => document.getElementById(id);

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
      <div class="logo">🐝</div>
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

function renderRoute() {
  const h = (location.hash || '#/home').replace('#/', '');
  const [name, param] = h.split('/');
  const key = SCREENS[name] ? name : 'home';
  currentRoute = key;
  const el = $('screen');
  if (!el) return;
  el.innerHTML = '';
  const navKey = NAV_MAP[key] || 'home';
  document.querySelectorAll('.nav-item').forEach((a) => {
    a.classList.toggle('on', a.dataset.route === navKey);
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
    await initDb(firebaseConfig);
  } catch (e) {
    console.error(e);
    toast('مشكلة في الاتصال بقاعدة البيانات', 'err');
  }
  onAuth((user) => {
    if (!user && isCloud()) { showAuth(); return; }
    startState(() => {
      if (S.ready) renderApp();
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
window.appSignOut = signOutNow;
boot();
