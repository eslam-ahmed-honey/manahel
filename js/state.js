// حالة التطبيق والحسابات المشتقة
import { watch, add, update, isCloud, dbState } from './db.js?v=1797885450';
import { num, dayKey, toDate, todayKey, uid } from './util.js?v=1797885450';

export const S = {
  items: [], warehouses: [], movements: [], invoices: [], customers: [],
  payments: [], expenses: [], recurring: [], settings: null, ready: false,
};

const COLLS = ['items', 'warehouses', 'movements', 'invoices', 'customers', 'payments', 'expenses', 'recurring', 'settings'];
const loaded = new Set();
let onChange = () => {};

export function startState(cb) {
  onChange = cb || (() => {});
  COLLS.forEach((coll) => {
    watch(coll, (rows) => {
      if (coll === 'settings') {
        S.settings = rows.find((r) => r.id === 'main') || null;
        if (!S.settings) S.settings = { id: 'main' };
      } else {
        S[coll] = rows;
      }
      loaded.add(coll);
      if (loaded.size === COLLS.length) {
        S.ready = true;
        ensureSeed().then(() => { onChange(); postDueRecurring(); });
      } else {
        onChange();
      }
    });
  });
}

/* ---------- بيانات البداية ---------- */
// أسعار إسلام الحقيقية (قطاعي). الجملة: برسيم 150 للكيلو، والباقي لسه محتاج تأكيد
const SEED = [
  { t: 'برسيم', w: 1, whole: 150, retail: 200, cost: 95 },
  { t: 'برسيم', w: 0.5, whole: 80, retail: 100, cost: 48 },
  { t: 'موالح', w: 1, whole: 300, retail: 300, cost: 0 },
  { t: 'موالح', w: 0.5, whole: 150, retail: 150, cost: 0 },
  { t: 'حبة البركة', w: 1, whole: 250, retail: 250, cost: 0 },
  { t: 'حبة البركة', w: 0.5, whole: 125, retail: 125, cost: 0 },
  { t: 'بالمكسرات', w: 1, whole: 250, retail: 250, cost: 0 },
  { t: 'بالمكسرات', w: 0.5, whole: 125, retail: 125, cost: 0 },
];
export async function ensureSeed() {
  if (!S.settings || S.settings.seeded) return;
  if (S.items.length === 0) {
    for (const it of SEED) {
      const isKilo = it.w === 1;
      await add('items', {
        name: 'عسل ' + it.t + ' — ' + (isKilo ? 'كيلو' : 'نص كيلو'),
        type: it.t, weightKg: it.w, unitLabel: isKilo ? 'كيلو' : 'نص كيلو',
        wholesalePrice: it.whole, retailPrice: it.retail, costPrice: it.cost, active: true,
      });
    }
  }
  if (S.warehouses.length === 0) {
    await add('warehouses', { name: 'المخزن الرئيسي', active: true });
  }
  await update('settings', 'main', {
    seeded: true,
    businessName: 'مناحل عزة الاسلام',
    phone: '',
    invoicePrefix: 'INV-',
    seasonStart: '2026-11-01',
    createdAt: new Date().toISOString(),
  });
}

/* ---------- المخزون ---------- */
export const activeWarehouses = () => S.warehouses.filter((w) => w.active !== false);
export const mainWarehouse = () => activeWarehouses()[0] || S.warehouses[0] || { id: 'none', name: 'المخزن' };

export function stockOf(itemId, warehouseId) {
  let n = 0;
  for (const m of S.movements) {
    if (m.itemId !== itemId) continue;
    if (warehouseId && m.warehouseId !== warehouseId) continue;
    const q = num(m.qty);
    if (m.dir === 'in') n += q; else n -= q;
  }
  return Math.round(n * 100) / 100;
}

export function totalStockKg() {
  let kg = 0;
  for (const it of S.items) kg += stockOf(it.id) * num(it.weightKg || 1);
  return Math.round(kg * 100) / 100;
}

export const activeItems = () => S.items.filter((i) => i.active !== false);
export const itemById = (id) => S.items.find((i) => i.id === id);
export const customerById = (id) => S.customers.find((c) => c.id === id);

/* ---------- الفواتير والديون ---------- */
export const invoiceTotal = (inv) => num(inv.total);

export function customerDebt(customerId) {
  let d = 0;
  for (const inv of S.invoices) {
    if (inv.customerId !== customerId) continue;
    d += num(inv.total) - num(inv.paidAmount);
  }
  for (const p of S.payments) {
    if (p.customerId === customerId) d -= num(p.amount);
  }
  return Math.round(d * 100) / 100;
}

export function totalDebt() {
  let d = 0;
  for (const c of S.customers) d += Math.max(0, customerDebt(c.id));
  return Math.round(d * 100) / 100;
}

export function invoicesIn(from, to) {
  return S.invoices.filter((inv) => {
    const d = toDate(inv.date);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}

export const salesTotal = (invs) => invs.reduce((a, i) => a + num(i.total), 0);
export const cogsTotal = (invs) => invs.reduce((a, i) => a + (i.lines || []).reduce((x, l) => x + num(l.qty) * num(l.unitCost), 0), 0);

export function expensesIn(from, to) {
  return S.expenses.filter((e) => {
    const d = toDate(e.date);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}
export const expensesTotal = (rows) => rows.reduce((a, e) => a + num(e.amount), 0);

/* ---------- الفواتير: أرقام ---------- */
export function nextInvoiceNumber() {
  const prefix = (S.settings && S.settings.invoicePrefix) || 'INV-';
  const year = new Date().getFullYear();
  const nums = S.invoices.map((i) => {
    const m = String(i.number || '').match(/(\d+)\s*$/);
    return m ? parseInt(m[1], 10) : 0;
  });
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return prefix + year + '-' + String(next).padStart(3, '0');
}

/* ---------- المصاريف الدورية ---------- */
export function recurringDue(rec, today = new Date()) {
  if (rec.active === false) return false;
  const due = toDate(rec.nextDue);
  if (!due) return false;
  return dayKey(due) <= dayKey(today);
}

export function advanceDue(dateStr, cycle) {
  const d = toDate(dateStr) || new Date();
  const n = new Date(d);
  if (cycle === 'weekly') n.setDate(n.getDate() + 7);
  else if (cycle === 'yearly') n.setFullYear(n.getFullYear() + 1);
  else n.setMonth(n.getMonth() + 1);
  return dayKey(n);
}

export async function postDueRecurring() {
  const today = new Date();
  for (const rec of S.recurring) {
    let guard = 0;
    while (recurringDue(rec, today) && guard < 24) {
      guard++;
      const dueKey = dayKey(rec.nextDue);
      const already = S.expenses.some((e) => e.recurringId === rec.id && e.dueKey === dueKey);
      if (!already) {
        await add('expenses', {
          category: rec.category || rec.name,
          amount: num(rec.amount),
          date: dueKey + 'T09:00:00',
          note: (rec.name || '') + ' (مصروف دوري)',
          recurringId: rec.id,
          dueKey,
          auto: true,
        });
      }
      const next = advanceDue(rec.nextDue, rec.cycle);
      await update('recurring', rec.id, { nextDue: next, lastPosted: dueKey });
      rec.nextDue = next;
    }
  }
}

export const cycleLabel = (c) => (c === 'weekly' ? 'كل أسبوع' : c === 'yearly' ? 'كل سنة' : 'كل شهر');
