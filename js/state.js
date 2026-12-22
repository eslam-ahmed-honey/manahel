// حالة التطبيق والحسابات المشتقة
import { watch, add, update, isCloud, dbState } from './db.js?v=1797958488';
import { num, dayKey, toDate, todayKey, uid } from './util.js?v=1797958488';

export const S = {
  items: [], warehouses: [], movements: [], invoices: [], customers: [],
  payments: [], expenses: [], recurring: [], weeklyReports: [], hiveLogs: [], orders: [], settings: null, ready: false,
};

const COLLS = ['items', 'warehouses', 'movements', 'invoices', 'customers', 'payments', 'expenses', 'recurring', 'weeklyReports', 'hiveLogs', 'orders', 'settings'];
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
  { t: 'برسيم', w: 1, whole: 150, retail: 200, costKg: 91 },
  { t: 'برسيم', w: 0.5, whole: 80, retail: 100, costKg: 91 },
  { t: 'موالح', w: 1, whole: 300, retail: 300, costKg: null },
  { t: 'موالح', w: 0.5, whole: 150, retail: 150, costKg: null },
  { t: 'حبة البركة', w: 1, whole: 250, retail: 250, costKg: null },
  { t: 'حبة البركة', w: 0.5, whole: 125, retail: 125, costKg: null },
  { t: 'بالمكسرات', w: 1, whole: 250, retail: 250, costKg: null },
  { t: 'بالمكسرات', w: 0.5, whole: 125, retail: 125, costKg: null },
];
export async function ensureSeed() {
  if (!S.settings || S.settings.seeded) return;
  if (S.items.length === 0) {
    for (const it of SEED) {
      const isKilo = it.w === 1;
      await add('items', {
        name: 'عسل ' + it.t + ' — ' + (isKilo ? 'كيلو' : 'نص كيلو'),
        type: it.t, weightKg: it.w, unitLabel: isKilo ? 'كيلو' : 'نص كيلو',
        wholesalePrice: it.whole, retailPrice: it.retail,
        costPerKg: it.costKg, minStock: 5, active: true,
      });
    }
  }
  if (S.warehouses.length === 0) {
    await add('warehouses', { name: 'المخزن الرئيسي', active: true });
  }
  await update('settings', 'main', {
    seeded: true,
    businessName: 'مناحل عزة الاسلام',
    phone: '01066247193',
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
    if (m.canceled) continue;
    if (m.itemId !== itemId) continue;
    if (warehouseId && m.warehouseId !== warehouseId) continue;
    const q = num(m.qty);
    if (m.dir === 'in') n += q; else n -= q;
  }
  return Math.round(n * 1000) / 1000;
}

/* إجمالي الوزن بالكيلو — للأصناف اللي ليها وزن بس (كيلو/نص كيلو/جرام) */
export function totalStockKg() {
  let kg = 0;
  for (const it of S.items) {
    const w = num(it.weightKg);
    if (w > 0) kg += stockOf(it.id) * w;
  }
  return Math.round(kg * 1000) / 1000;
}
export const isWeightItem = (it) => num(it && it.weightKg) > 0;

export const activeItems = () => S.items.filter((i) => i.active !== false);
export const itemById = (id) => S.items.find((i) => i.id === id);
export const customerById = (id) => S.customers.find((c) => c.id === id);

/* ---------- الفواتير والديون ---------- */
export const invoiceTotal = (inv) => num(inv.total);
export const invoiceById = (id) => S.invoices.find((i) => i.id === id);

/* ---------- تخصيص الدفعات على الفواتير ---------- */
export const allocationsOf = (p) => (Array.isArray(p && p.allocations) ? p.allocations : []);

/* المبلغ المخصص لفاتورة معينة (الفواتير الملغية بتخرج من التوزيع) */
export function allocatedTo(invoiceId) {
  const inv = invoiceById(invoiceId);
  if (!inv || inv.canceled) return 0;
  let n = 0;
  for (const p of S.payments) {
    for (const a of allocationsOf(p)) {
      if (a.invoiceId === invoiceId) n += num(a.amount);
    }
  }
  return Math.round(n * 100) / 100;
}

/* الجزء غير المخصص من الدفعة */
export function paymentUnallocated(p) {
  let used = 0;
  for (const a of allocationsOf(p)) {
    const inv = invoiceById(a.invoiceId);
    if (!inv || inv.canceled) continue;
    used += num(a.amount);
  }
  return Math.round((num(p.amount) - used) * 100) / 100;
}

/* المدفوع على الفاتورة = المدفوع وقت البيع + الدفعات المخصصة ليها */
export const invoicePaid = (inv) => {
  if (!inv) return 0;
  return Math.round((num(inv.paidAmount) + allocatedTo(inv.id)) * 100) / 100;
};

/* الباقي على الفاتورة */
export function invoiceRemaining(inv) {
  if (!inv || inv.canceled) return 0;
  const r = num(inv.total) - num(inv.paidAmount) - allocatedTo(inv.id);
  return Math.max(0, Math.round(r * 100) / 100);
}

/* رصيد دائن للعميل (دفعات مش مربوطة بفواتير) */
export function customerCredit(customerId) {
  let c = 0;
  for (const p of S.payments) {
    if (p.customerId === customerId) c += paymentUnallocated(p);
  }
  return Math.round(c * 100) / 100;
}

/* الفواتير المفتوحة للعميل (الأقدم الأول) */
export function openInvoicesOf(customerId) {
  return S.invoices
    .filter((i) => i.customerId === customerId && !i.canceled && invoiceRemaining(i) > 0.5)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

export function customerDebt(customerId) {
  let d = 0;
  for (const inv of S.invoices) {
    if (inv.customerId !== customerId || inv.canceled) continue;
    d += invoiceRemaining(inv);
  }
  d -= customerCredit(customerId);
  return Math.round(d * 100) / 100;
}

export function paymentsIn(from, to) {
  return S.payments.filter((p) => {
    const d = toDate(p.date);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}
export const paymentsTotal = (rows) => rows.reduce((a, p) => a + num(p.amount), 0);

/* آخر دفعة للعميل (أو أقدم فاتورة آجل لسه مفتوحة لو مفيش دفعات) */
export function lastPaymentDate(customerId) {
  let last = null;
  for (const p of S.payments) {
    if (p.customerId !== customerId) continue;
    const d = toDate(p.date);
    if (d && (!last || d > last)) last = d;
  }
  return last;
}

export function daysSinceLastPayment(customerId) {
  let base = lastPaymentDate(customerId);
  if (!base) {
    const open = S.invoices
      .filter((i) => i.customerId === customerId && !i.canceled && (num(i.total) - num(i.paidAmount)) > 0.5)
      .map((i) => toDate(i.date))
      .filter(Boolean)
      .sort((a, b) => a - b);
    base = open[0] || null;
  }
  if (!base) return 0;
  return Math.max(0, Math.floor((Date.now() - base.getTime()) / 86400000));
}

export function debtorsList() {
  return S.customers
    .map((c) => ({ c, amount: customerDebt(c.id), days: daysSinceLastPayment(c.id) }))
    .filter((x) => x.amount > 0.5)
    .sort((a, b) => b.amount - a.amount);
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

/* التكلفة: تكلفة الكيلو لكل صنف — لو مش مسجلة، الربح تقديري */
export const costPerKgOf = (item) => {
  if (!item) return null;
  const v = item.costPerKg;
  if (v === null || v === undefined || v === '' || isNaN(Number(v)) || Number(v) <= 0) return null;
  return Number(v);
};
/* تكلفة الوحدة: المسجلة على الصنف، أو محسوبة من تكلفة الكيلو للأصناف القديمة */
export const costPerUnitOf = (item) => {
  if (!item) return null;
  const v = item.costPerUnit;
  if (!(v === null || v === undefined || v === '' || isNaN(Number(v)) || Number(v) <= 0)) return Number(v);
  const cpk = costPerKgOf(item);
  const w = num(item.weightKg);
  if (cpk === null || !(w > 0)) return null;
  return Math.round(cpk * w * 10000) / 10000;
};
export const minStockOf = (item) => {
  const v = item && item.minStock;
  return (v === null || v === undefined || v === '' || isNaN(Number(v))) ? 5 : Number(v);
};
export function cogsFor(invs) {
  let cogs = 0, missingQty = 0, missingNames = new Set();
  for (const inv of invs) {
    for (const l of inv.lines || []) {
      const it = itemById(l.itemId);
      const cpu = costPerUnitOf(it);
      if (cpu === null) {
        missingQty += num(l.qty);
        missingNames.add((it && it.name) || l.name);
      } else {
        cogs += num(l.qty) * cpu;
      }
    }
  }
  return { cogs: Math.round(cogs * 100) / 100, estimated: missingNames.size > 0, missingNames: [...missingNames] };
}
export const lowStockItems = () => activeItems().filter((it) => stockOf(it.id) <= minStockOf(it));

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
          id: 'rec-' + rec.id + '-' + dueKey,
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

/* ديون قديمة: أقدم فاتورة آجل غير مسددة أكتر من N يوم */
export function oldestUnpaidDays(customerId) {
  let oldest = null;
  for (const inv of S.invoices) {
    if (inv.canceled || inv.customerId !== customerId) continue;
    if (inv.payment !== 'credit') continue;
    if (invoiceRemaining(inv) <= 0.5) continue;
    const d = toDate(inv.date);
    if (!d) continue;
    if (!oldest || d < oldest) oldest = d;
  }
  if (!oldest) return 0;
  return Math.floor((Date.now() - oldest.getTime()) / 86400000);
}

export const cycleLabel = (c) => (c === 'weekly' ? 'كل أسبوع' : c === 'yearly' ? 'كل سنة' : 'كل شهر');

/* ---------- مصاريف الخلايا (مرتبطة بسجل الخلايا) ---------- */
export const warehouseById = (id) => (S.warehouses || []).find((w) => w.id === id) || null;
export const warehouseName = (id) => { const w = warehouseById(id); return w ? w.name : ''; };
/* مصروف جاي من سجل خلايا (مش مصروف مكتوب لوحده) */
export const isHiveExpense = (e) => !!(e && (e.source === 'hive' || e.hiveLogId));
export const hiveCostOf = (log) => Math.max(0, Math.round(num(log && log.cost) * 100) / 100);
export const hiveExpenseId = (logId) => 'hive-' + logId;
export const hiveExpenses = (rows) => (rows || S.expenses || []).filter(isHiveExpense);
export const hiveExpensesIn = (from, to) => hiveExpenses(expensesIn(from, to));
export const hiveExpensesTotal = (rows) => Math.round(expensesTotal(hiveExpenses(rows)) * 100) / 100;
/* متوسط تكلفة الخلية: على عدد الخلايا اللي في الإعدادات، وإلا متوسط العملية الواحدة */
export function hiveAvgCost() {
  const total = hiveExpensesTotal();
  const hives = num(S.settings && S.settings.hiveCount);
  const ops = (S.hiveLogs || []).filter((l) => hiveCostOf(l) > 0).length;
  if (hives > 0) return { value: Math.round((total / hives) * 100) / 100, basis: 'hives', hives, ops, total };
  if (ops > 0) return { value: Math.round((total / ops) * 100) / 100, basis: 'ops', hives: 0, ops, total };
  return { value: 0, basis: 'none', hives: 0, ops, total };
}

/* ---------- الخلايا ---------- */
export const hiveDue = () => {
  const t = todayKey();
  return (S.hiveLogs || [])
    .filter((l) => l.remindAt && !l.remindDone && l.remindAt <= t)
    .sort((a, b) => String(a.remindAt).localeCompare(String(b.remindAt)));
};
export const lastHiveOf = (type) => {
  const rows = (S.hiveLogs || []).filter((l) => l.type === type);
  if (!rows.length) return null;
  return rows.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || new Date(b.createdAt) - new Date(a.createdAt))[0];
};

/* ---------- الطلبيات ---------- */
export const openOrders = () => (S.orders || []).filter((o) => o.status !== 'done');
