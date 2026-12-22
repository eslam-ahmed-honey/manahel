/* مُرسل إشعارات مناحل عزة الاسلام — قراءة فقط من Firestore، بيبعت Web Push للأجهزة المشتركة */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';

const PROJECT = process.env.FB_PROJECT || 'manahel-azza';
const TZ = 'Africa/Cairo';
const DRY = process.env.PUSH_DRY_RUN === '1';
const STATE_FILE = process.env.STATE_FILE || path.join(process.env.STATE_DIR || '/tmp/push-state', 'state.json');
const SUB_FILE = process.env.TEST_SUB_FILE || '';
const FIXTURE = process.env.TEST_FIXTURE || '';
const APP_URL = process.env.APP_URL || 'https://eslam-ahmed-honey.github.io/manahel/index.html';

const log = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a);

/* ---------- المصادقة: Service Account → access token ---------- */
function loadSA() {
  if (process.env.GCP_SA_JSON) return JSON.parse(process.env.GCP_SA_JSON);
  const f = process.env.GCP_SA_FILE || '/tmp/sa.json';
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

async function getToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = b64({ alg: 'RS256', typ: 'JWT', kid: sa.private_key_id }) + '.' +
    b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: sa.token_uri, iat: now, exp: now + 3600 });
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const assertion = unsigned + '.' + signer.sign(sa.private_key).toString('base64url');
  const res = await fetch(sa.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) throw new Error('token ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return (await res.json()).access_token;
}

/* ---------- Firestore REST (قراءة فقط) ---------- */
function dec(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
  if ('mapValue' in v) {
    const o = {};
    for (const [k, x] of Object.entries(v.mapValue.fields || {})) o[k] = dec(x);
    return o;
  }
  return null;
}
const docObj = (d) => {
  const o = { id: (d.name || '').split('/').pop() };
  for (const [k, v] of Object.entries(d.fields || {})) o[k] = dec(v);
  return o;
};

async function listColl(token, coll) {
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 20; i++) {
    const url = new URL(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${coll}`);
    url.searchParams.set('pageSize', '300');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    if (res.status === 404) return out; // مجموعة فاضية
    if (!res.ok) throw new Error(coll + ' ' + res.status + ' ' + (await res.text()).slice(0, 160));
    const j = await res.json();
    for (const d of j.documents || []) out.push(docObj(d));
    pageToken = j.nextPageToken || '';
    if (!pageToken) break;
  }
  return out;
}

/* ---------- منطق الإشعارات (زي البرنامج بالظبط) ---------- */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const dayKey = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const todayKey = () => dayKey(Date.now());
const daysBetween = (a, b) => Math.floor((new Date(b) - new Date(a)) / 86400000);

function computeStock(D) {
  const out = [];
  for (const it of D.items) {
    if (it.active === false) continue;
    let n = 0;
    for (const m of D.movements) {
      if (m.canceled || m.itemId !== it.id) continue;
      n += m.dir === 'in' ? num(m.qty) : -num(m.qty);
    }
    n = Math.round(n * 1000) / 1000;
    const min = (it.minStock === null || it.minStock === undefined || it.minStock === '' || isNaN(Number(it.minStock))) ? 5 : Number(it.minStock);
    if (n <= min) out.push({ id: it.id, name: it.name || 'صنف', stock: n, min });
  }
  return out;
}

function computeHives(D) {
  const t = todayKey();
  return D.hiveLogs
    .filter((l) => l.remindAt && !l.remindDone && String(l.remindAt) <= t)
    .sort((a, b) => String(a.remindAt).localeCompare(String(b.remindAt)));
}

function computeDebtors(D) {
  const allocations = (p) => (Array.isArray(p.allocations) ? p.allocations : []);
  const invById = new Map(D.invoices.map((i) => [i.id, i]));
  const allocatedTo = (invId) => {
    const inv = invById.get(invId);
    if (!inv || inv.canceled) return 0;
    let n = 0;
    for (const p of D.payments) for (const a of allocations(p)) if (a.invoiceId === invId) n += num(a.amount);
    return Math.round(n * 100) / 100;
  };
  const credit = (cid) => {
    let c = 0;
    for (const p of D.payments) {
      if (p.customerId !== cid) continue;
      let used = 0;
      for (const a of allocations(p)) { const inv = invById.get(a.invoiceId); if (inv && !inv.canceled) used += num(a.amount); }
      c += num(p.amount) - used;
    }
    return Math.round(c * 100) / 100;
  };
  const rows = [];
  for (const c of D.customers) {
    let debt = 0;
    for (const inv of D.invoices) {
      if (inv.customerId !== c.id || inv.canceled) continue;
      debt += Math.max(0, Math.round((num(inv.total) - num(inv.paidAmount) - allocatedTo(inv.id)) * 100) / 100);
    }
    debt = Math.round((debt - credit(c.id)) * 100) / 100;
    if (!(debt > 0.5)) continue;
    let last = null;
    for (const p of D.payments) {
      if (p.customerId !== c.id) continue;
      const d = new Date(p.date);
      if (!isNaN(d) && (!last || d > last)) last = d;
    }
    if (!last) {
      const open = D.invoices
        .filter((i) => i.customerId === c.id && !i.canceled && (num(i.total) - num(i.paidAmount)) > 0.5)
        .map((i) => new Date(i.date)).filter((d) => !isNaN(d)).sort((a, b) => a - b);
      last = open[0] || null;
    }
    const days = last ? Math.max(0, daysBetween(last, Date.now())) : 0;
    rows.push({ id: c.id, name: c.name || 'عميل', debt, days });
  }
  return rows.filter((r) => r.days >= 30).sort((a, b) => b.debt - a.debt);
}

const EGP = (n) => new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(Math.round(n * 100) / 100) + ' ج';

function buildNotifications(D, prefs, state) {
  const notes = [];
  if (prefs.stock !== false) {
    const low = computeStock(D);
    const fresh = low.filter((x) => !(state.stock && state.stock[x.id]));
    if (fresh.length) {
      const names = fresh.slice(0, 3).map((x) => `${x.name} (${x.stock}/${x.min})`).join('، ');
      notes.push({
        key: 'stock',
        title: fresh.length === 1 ? 'رصيد قليل' : `رصيد قليل — ${fresh.length} أصناف`,
        body: names + (fresh.length > 3 ? ' وكمان ' + (fresh.length - 3) : ''),
        tag: 'manahel-stock',
        mark: () => { state.stock = state.stock || {}; fresh.forEach((x) => { state.stock[x.id] = todayKey(); }); },
      });
    }
    // الأصناف اللي رجعت فوق الحد الأدنى تتشال من الحالة عشان تنبّه تاني بعدين
    if (state.stock) {
      const lowIds = new Set(low.map((x) => x.id));
      for (const id of Object.keys(state.stock)) if (!lowIds.has(id)) delete state.stock[id];
    }
  }
  if (prefs.hives !== false) {
    const due = computeHives(D);
    const fresh = due.filter((l) => !(state.hives && state.hives[l.id]));
    if (fresh.length) {
      const T = { feed: 'تغذية', treat: 'علاج', merge: 'ضم', check: 'فحص', queens: 'ملكات' };
      const first = fresh[0];
      notes.push({
        key: 'hives',
        title: fresh.length === 1 ? `تذكير خلايا: ${T[first.type] || 'متابعة'}` : `تذكير خلايا — ${fresh.length}`,
        body: `${first.hives || ''} خلية — معاد ${T[first.type] || 'متابعة'} من ${first.remindAt}${fresh.length > 1 ? ' وكمان ' + (fresh.length - 1) : ''}`,
        tag: 'manahel-hives',
        mark: () => { state.hives = state.hives || {}; fresh.forEach((l) => { state.hives[l.id] = todayKey(); }); },
      });
    }
  }
  if (prefs.debt !== false) {
    const debtors = computeDebtors(D);
    const lastSent = state.debt && state.debt.lastSent;
    const weeklyOk = !lastSent || daysBetween(new Date(lastSent), Date.now()) >= 7;
    if (debtors.length && weeklyOk) {
      const total = debtors.reduce((a, d) => a + d.debt, 0);
      const top = debtors[0];
      notes.push({
        key: 'debt',
        title: debtors.length === 1 ? 'دين عدّى 30 يوم' : `${debtors.length} عملاء دينهم عدّى 30 يوم`,
        body: `${top.name}: ${EGP(top.debt)} (${top.days} يوم)${debtors.length > 1 ? ' — الإجمالي ' + EGP(total) : ''}`,
        tag: 'manahel-debt',
        mark: () => { state.debt = { lastSent: todayKey() }; },
      });
    }
  }
  return notes;
}

/* ---------- الإرسال ---------- */
async function loadSubs(token) {
  if (SUB_FILE) {
    const j = JSON.parse(fs.readFileSync(SUB_FILE, 'utf8'));
    const arr = Array.isArray(j) ? j : [j];
    return arr.map((s, i) => ({ id: 'test-' + i, endpoint: s.endpoint, keys: s.keys || {}, active: true }));
  }
  const subs = await listColl(token, 'pushSubs');
  return subs.filter((s) => s.active !== false && s.endpoint && s.keys && s.keys.p256dh && s.keys.auth);
}

async function sendOne(sub, payload, state) {
  const dead = new Set(state.dead || []);
  if (dead.has(sub.endpoint)) { log('skip dead', sub.id); return 'dead'; }
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 3600 });
      log('sent', sub.id, attempt, r.statusCode);
      return 'ok';
    } catch (e) {
      const code = e && e.statusCode;
      log('send error', sub.id, 'attempt', attempt, code || e.message);
      if (code === 410 || code === 404) {
        if (attempt === 1) { await new Promise((r) => setTimeout(r, 1200)); continue; }
        state.dead = [...dead, sub.endpoint].slice(-50);
        return 'dead';
      }
      if (attempt === 2) return 'fail';
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  return 'fail';
}

async function main() {
  const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
  let D;
  if (FIXTURE) {
    D = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
    log('fixture mode', FIXTURE);
  } else {
    const sa = loadSA();
    const token = await getToken(sa);
    const [items, movements, invoices, customers, payments, hiveLogs, settings] = await Promise.all([
      listColl(token, 'items'), listColl(token, 'movements'), listColl(token, 'invoices'),
      listColl(token, 'customers'), listColl(token, 'payments'), listColl(token, 'hiveLogs'), listColl(token, 'settings'),
    ]);
    const main = settings.find((s) => s.id === 'main') || {};
    D = { items, movements, invoices, customers, payments, hiveLogs, notif: main.notif || {} };
  }
  const prefs = { enabled: D.notif && D.notif.enabled === true, stock: !(D.notif && D.notif.stock === false), hives: !(D.notif && D.notif.hives === false), debt: !(D.notif && D.notif.debt === false) };
  log('prefs', JSON.stringify(prefs), 'items', D.items.length, 'invoices', D.invoices.length);

  if (!prefs.enabled && !FIXTURE && process.env.IGNORE_PREFS !== '1') { log('الإشعارات متقفلة من إعدادات البرنامج — مفيش إرسال'); save(state); return; }

  const notes = buildNotifications(D, prefs, state);
  log('notifications', notes.length, notes.map((n) => n.key).join(','));
  if (!notes.length) { save(state); return; }

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:hamomysoul@gmail.com', process.env.VAPID_PUBLIC || '', process.env.VAPID_PRIVATE || '');
  const subs = DRY ? [] : await loadSubs(SUB_FILE ? null : await getToken(loadSA()));
  log('subs', subs.length);

  for (const n of notes) {
    const payload = { title: n.title, body: n.body, tag: n.tag, url: APP_URL };
    if (DRY || !subs.length) { log('DRY', JSON.stringify(payload)); continue; }
    let ok = 0;
    for (const s of subs) {
      const r = await sendOne(s, payload, state);
      if (r === 'ok') ok++;
    }
    if (ok > 0) n.mark();
  }
  save(state);
  log('done');
}

function save(state) {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch (e) { log('state save failed', e.message); }
}

main().catch((e) => { console.error('FATAL', e && e.stack || e); process.exit(1); });
