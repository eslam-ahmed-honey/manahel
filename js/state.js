// حالة التطبيق والحسابات المشتقة
import { watch, add, update, isCloud, dbState } from './db.js?v=1798157000';
import { num, dayKey, toDate, todayKey, uid } from './util.js?v=1798157000';

export const S = {
  items: [], warehouses: [], movements: [], invoices: [], customers: [],
  payments: [], expenses: [], recurring: [], weeklyReports: [], hiveLogs: [], orders: [], seasons: [], settings: null, ready: false,
  suppliers: [], purchases: [], supplierPayments: [], cash: [], returns: [], supplierReturns: [], productions: [], consignments: [], auditLog: [],
};

export const COLLS = ['items', 'warehouses', 'movements', 'invoices', 'customers', 'payments', 'expenses', 'recurring', 'weeklyReports', 'hiveLogs', 'orders', 'seasons', 'settings',
  'suppliers', 'purchases', 'supplierPayments', 'cash', 'returns', 'supplierReturns', 'productions', 'consignments', 'auditLog'];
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
        ensureSeed()
          .then(() => { onChange(); postDueRecurring(); return ensureSeasons(); })
          .then(() => onChange())
          .catch((e) => console.error(e));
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
  const r = num(inv.total) - num(inv.paidAmount) - allocatedTo(inv.id) - invoiceReturned(inv);
  return Math.max(0, Math.round(r * 100) / 100);
}

/* رصيد دائن للعميل (دفعات مش مربوطة بفواتير) */
export function customerCredit(customerId) {
  let c = 0;
  for (const p of S.payments) {
    if (p.customerId === customerId) c += paymentUnallocated(p);
  }
  c += returnsSurplus(customerId);
  return Math.round(c * 100) / 100;
}

/* الفواتير المفتوحة للعميل (الأقدم الأول) */
export function openInvoicesOf(customerId) {
  return S.invoices
    .filter((i) => i.customerId === customerId && !i.canceled && invoiceRemaining(i) > 0.5)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

export function customerDebt(customerId) {
  const cust = customerById(customerId);
  let d = cust ? num(cust.openingBalance) : 0;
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

/* ---------- المواسم ---------- */
/* افتراضي تقريبي لموسم النحل في مصر — كله قابل للتعديل والإضافة والحذف من الإعدادات */
export const DEFAULT_SEASONS = [
  { name: 'موسم الراحة والتغذية', start: '2026-11-01', end: '2027-01-31' },
  { name: 'موسم الموالح', start: '2027-02-01', end: '2027-03-31' },
  { name: 'موسم البرسيم', start: '2027-04-01', end: '2027-06-10' },
  { name: 'موسم حبة البركة', start: '2027-06-11', end: '2027-08-10' },
];
export async function ensureSeasons() {
  if (!S.settings) return;
  if (S.settings.seasonsSeeded) return;
  if ((S.seasons || []).length) { await update('settings', 'main', { seasonsSeeded: true }); return; }
  for (const s of DEFAULT_SEASONS) await add('seasons', { ...s, auto: true });
  await update('settings', 'main', { seasonsSeeded: true });
}

export const seasonsSorted = () => (S.seasons || []).slice().sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
export const seasonById = (id) => (S.seasons || []).find((s) => s.id === id) || null;
export function seasonRange(s) {
  const f = toDate(s && s.start);
  const t = toDate(s && s.end);
  if (!f || !t) return [null, null];
  const end = new Date(t); end.setHours(23, 59, 59, 999);
  return [f, end];
}
export function seasonAt(date = new Date()) {
  const d = toDate(date) || new Date();
  for (const s of seasonsSorted()) {
    const [f, t] = seasonRange(s);
    if (f && t && d >= f && d <= t) return s;
  }
  return null;
}
export function seasonsOverlapping(from, to) {
  if (!from || !to) return [];
  return seasonsSorted().filter((s) => {
    const [f, t] = seasonRange(s);
    return f && t && f <= to && t >= from;
  });
}
export function seasonStatus(s, today = new Date()) {
  const [f, t] = seasonRange(s);
  if (!f || !t) return '';
  if (today < f) return 'جاي';
  if (today > t) return 'خلص';
  return 'جاري';
}
/* نفس الموسم في سنة تانية (للمقارنة) */
export function shiftSeasonYear(s, delta) {
  const [f, t] = seasonRange(s);
  if (!f || !t) return null;
  const f2 = new Date(f); f2.setFullYear(f2.getFullYear() + delta);
  const t2 = new Date(t); t2.setFullYear(t2.getFullYear() + delta);
  return { start: dayKey(f2), end: dayKey(t2) };
}

/* الإنتاج المسجل في الفترة (حركات «إنتاج») */
export function productionIn(from, to) {
  const map = new Map();
  for (const m of S.movements) {
    if (m.canceled || m.dir !== 'in' || m.reason !== 'production') continue;
    const d = toDate(m.date);
    if (!d || (from && d < from) || (to && d > to)) continue;
    const it = itemById(m.itemId);
    const w = num(it && it.weightKg);
    const r = map.get(m.itemId) || { itemId: m.itemId, name: it ? it.name : 'صنف محذوف', unit: (it && it.unitLabel) || '', qty: 0, kg: 0 };
    r.qty += num(m.qty);
    r.kg += num(m.qty) * (w > 0 ? w : 0);
    map.set(m.itemId, r);
  }
  return [...map.values()].map((r) => ({ ...r, qty: Math.round(r.qty * 1000) / 1000, kg: Math.round(r.kg * 1000) / 1000 }));
}

/* تقرير موسم: إنتاج وإيراد ومصروف وصافي ربح وعدد فواتير */
export function seasonReport(s) {
  const [from, to] = seasonRange(s);
  if (!from || !to) return null;
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = Math.round(salesTotal(invs) * 100) / 100;
  const costInfo = cogsFor(invs);
  const cogs = Math.round(costInfo.cogs * 100) / 100;
  const exp = Math.round(expensesTotal(expensesIn(from, to)) * 100) / 100;
  const hiveExp = hiveExpensesTotal(hiveExpensesIn(from, to));
  const net = Math.round((sales - cogs - exp) * 100) / 100;
  const prod = productionIn(from, to);
  const prodKg = Math.round(prod.reduce((a, r) => a + r.kg, 0) * 1000) / 1000;
  const cash = invs.filter((i) => i.payment !== 'credit').reduce((a, i) => a + num(i.total), 0);
  const credit = invs.filter((i) => i.payment === 'credit').reduce((a, i) => a + num(i.total), 0);
  return {
    id: s.id, name: s.name, start: s.start, end: s.end, from, to,
    sales, cogs, estimated: costInfo.estimated, exp, hiveExp, net,
    count: invs.length, prod, prodKg, cash, credit,
    margin: sales > 0 ? Math.round((net / sales) * 1000) / 10 : null,
  };
}
export const seasonHasData = (r) => !!(r && (r.count > 0 || r.exp > 0 || r.prod.length > 0));

/* ---------- أعمار الديون ---------- */
export function agedDebt(today = new Date()) {
  const buckets = [
    { key: 'b0', label: '0 — 30 يوم', amount: 0, customers: new Set(), invoices: 0 },
    { key: 'b30', label: '31 — 60 يوم', amount: 0, customers: new Set(), invoices: 0 },
    { key: 'b60', label: 'أكتر من 60 يوم', amount: 0, customers: new Set(), invoices: 0 },
  ];
  const old = [];
  for (const inv of S.invoices) {
    if (inv.canceled) continue;
    const rem = invoiceRemaining(inv);
    if (rem <= 0.5) continue;
    const d = toDate(inv.date);
    if (!d) continue;
    const days = Math.max(0, Math.floor((today.getTime() - d.getTime()) / 86400000));
    const b = days <= 30 ? buckets[0] : days <= 60 ? buckets[1] : buckets[2];
    b.amount += rem;
    b.invoices += 1;
    if (inv.customerId) b.customers.add(inv.customerId);
    if (days > 60) old.push({ name: inv.customerName || (customerById(inv.customerId) || {}).name || 'عميل', amount: rem, days, number: inv.number || '' });
  }
  const rows = buckets.map((b) => ({ key: b.key, label: b.label, amount: Math.round(b.amount * 100) / 100, count: b.customers.size, invoices: b.invoices }));
  const oldList = old
    .sort((a, b) => b.amount - a.amount)
    .reduce((acc, r) => {
      const found = acc.find((x) => x.name === r.name);
      if (found) { found.amount = Math.round((found.amount + r.amount) * 100) / 100; found.days = Math.max(found.days, r.days); found.invoices += 1; }
      else acc.push({ ...r, invoices: 1 });
      return acc;
    }, []);
  const total = Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100) / 100;
  return { rows, oldList, total };
}

/* ==================================================================
   الموردين والمشتريات
   ================================================================== */
const r2n = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const supplierById = (id) => (S.suppliers || []).find((s) => s.id === id);
export const purchaseById = (id) => (S.purchases || []).find((p) => p.id === id);

/* المبلغ المخصص لفاتورة شراء من الدفعات */
export function allocatedToPurchase(purchaseId) {
  let n = 0;
  for (const pay of S.supplierPayments || []) {
    for (const a of (pay.allocations || [])) {
      if (a.purchaseId === purchaseId) n += num(a.amount);
    }
  }
  return r2n(n);
}

/* الجزء غير المخصص من دفعة المورد */
export function supplierPaymentUnallocated(pay) {
  let used = 0;
  for (const a of (pay.allocations || [])) {
    const pur = purchaseById(a.purchaseId);
    if (!pur || pur.canceled) continue;
    used += num(a.amount);
  }
  return r2n(num(pay.amount) - used);
}

/* توزيع الدفعات القديمة اللي مش متخصصة على فاتورة: الأقدم أول (من غير أي كتابة في البيانات) */
export function supplierFifo(supplierId) {
  let pool = 0;
  for (const pay of S.supplierPayments || []) {
    if (pay.supplierId !== supplierId) continue;
    if ((pay.allocations || []).length) continue;
    pool += num(pay.amount);
  }
  const per = {};
  if (pool > 0.004) {
    const purs = (S.purchases || [])
      .filter((p) => p.supplierId === supplierId && !p.canceled)
      .sort((a, b) => (toDate(a.date) || 0) - (toDate(b.date) || 0));
    for (const p of purs) {
      if (pool <= 0.004) break;
      const cap = Math.max(0, num(p.total) - num(p.paidAmount) - allocatedToPurchase(p.id));
      const take = Math.min(pool, cap);
      if (take > 0.004) { per[p.id] = r2n(take); pool = r2n(pool - take); }
    }
  }
  return { leftover: r2n(pool), per };
}

/* الباقي على فاتورة شراء = الإجمالي − المدفوع وقت الشراء − الدفعات المتخصصة − نصيبها من الدفعات القديمة */
export function purchaseRemaining(p) {
  if (!p || p.canceled) return 0;
  const fifo = p.supplierId ? supplierFifo(p.supplierId) : { per: {} };
  const share = num((fifo.per || {})[p.id]);
  return Math.max(0, r2n(num(p.total) - num(p.paidAmount) - allocatedToPurchase(p.id) - share));
}

/* اللي عليه للمورد: رصيد افتتاحي + باقي فواتير الشراء − الفايض من الدفعات (زيادة عن الفواتير) */
export function supplierDebt(id) {
  const sup = supplierById(id);
  let d = sup ? num(sup.openingBalance) : 0;
  for (const p of S.purchases || []) {
    if (p.supplierId !== id) continue;
    d += purchaseRemaining(p);
  }
  const fifo = supplierFifo(id);
  d -= num(fifo.leftover);
  // الدفعات المتخصصة على فواتير ملغية ترجع رصيد
  for (const pay of S.supplierPayments || []) {
    if (pay.supplierId !== id) continue;
    for (const a of (pay.allocations || [])) {
      const pur = purchaseById(a.purchaseId);
      if (!pur || pur.canceled) d -= num(a.amount);
    }
  }
  return r2n(d);
}

/* أقدم فاتورة شراء لسه عليها باقي (بالأيام) */
export function oldestOpenPurchaseDays(supplierId) {
  let oldest = null;
  for (const p of S.purchases || []) {
    if (p.supplierId !== supplierId) continue;
    if (purchaseRemaining(p) <= 0.5) continue;
    const d = toDate(p.date);
    if (d && (!oldest || d < oldest)) oldest = d;
  }
  if (!oldest) return null;
  return Math.max(0, Math.floor((Date.now() - oldest.getTime()) / 86400000));
}
export const totalSupplierDebt = () => r2n((S.suppliers || []).reduce((a, s) => a + Math.max(0, supplierDebt(s.id)), 0));
export const supplierPurchases = (id) => (S.purchases || []).filter((p) => p.supplierId === id);
export const supplierPaymentsOf = (id) => (S.supplierPayments || []).filter((p) => p.supplierId === id);

function nextSeq(coll, prefix) {
  const year = new Date().getFullYear();
  const nums = (S[coll] || []).map((x) => {
    const m = String(x.number || '').match(/(\d+)\s*$/);
    return m ? parseInt(m[1], 10) : 0;
  });
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return prefix + '-' + year + '-' + String(next).padStart(3, '0');
}
export const nextPurchaseNumber = () => nextSeq('purchases', 'PUR');
export const nextReturnNumber = () => nextSeq('returns', 'RET');
export const nextSupplierReturnNumber = () => nextSeq('supplierReturns', 'SRT');
/* مرتجعات فاتورة شراء معينة */
export const supplierReturnsOf = (purchaseId) => (S.supplierReturns || []).filter((r) => r.purchaseId === purchaseId && !r.canceled);
export function purchaseReturnedTotal(p) {
  if (!p) return 0;
  return r2n(supplierReturnsOf(p.id).reduce((a, r) => a + num(r.total), 0));
}
export function supplierReturnedQty(purchaseId, itemId) {
  let n = 0;
  for (const r of supplierReturnsOf(purchaseId)) {
    for (const l of r.lines || []) if (l.itemId === itemId) n += num(l.qty);
  }
  return Math.round(n * 1000) / 1000;
}

/* ==================================================================
   المرتجعات
   ================================================================== */
export const returnsOfInvoice = (invoiceId) => (S.returns || []).filter((r) => r.invoiceId === invoiceId && !r.canceled);

/* قيمة اللي رجع من فاتورة */
export function invoiceReturned(inv) {
  if (!inv) return 0;
  return r2n(returnsOfInvoice(inv.id).reduce((a, r) => a + num(r.total), 0));
}

/* لو المرتجع أكبر من الباقي على الفاتورة، الزيادة تبقى رصيد دائن للعميل */
export function returnsSurplus(customerId) {
  let c = 0;
  for (const inv of S.invoices || []) {
    if (inv.customerId !== customerId || inv.canceled) continue;
    const ret = invoiceReturned(inv);
    if (ret <= 0) continue;
    const base = Math.max(0, num(inv.total) - num(inv.paidAmount) - allocatedTo(inv.id));
    if (ret > base) c += ret - base;
  }
  return r2n(c);
}

export function returnsIn(from, to) {
  return (S.returns || []).filter((r) => {
    const d = toDate(r.date);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return !r.canceled;
  });
}
export const returnsTotal = (rows) => r2n((rows || []).reduce((a, r) => a + num(r.total), 0));

/* كمية الصنف اللي اتقالعت قبل كده من فاتورة معينة */
export function returnedQtyOf(invoiceId, itemId) {
  let q = 0;
  for (const r of returnsOfInvoice(invoiceId)) {
    for (const l of r.lines || []) {
      if (l.itemId === itemId) q += num(l.qty);
    }
  }
  return Math.round(q * 1000) / 1000;
}

/* ==================================================================
   الخزينة — كل حركة كاش في البرنامج
   ================================================================== */
export const CASH_KINDS = {
  sale: 'مبيعات',
  collect: 'تحصيل',
  expense: 'مصاريف',
  purchase: 'مشتريات',
  supplier: 'دفعات موردين',
  return: 'مرتجعات',
  manual: 'إيداع / سحب',
  opening: 'رصيد افتتاحي',
  cancel: 'إلغاء',
};

/* كل حركة كاش مشتقة من المستندات + الإيداع والسحب اليدوي */
export function cashRows() {
  const rows = [];
  const push = (o) => { if (o.amount > 0.004) rows.push(o); };

  for (const inv of S.invoices || []) {
    const total = num(inv.total);
    const taken = inv.payment === 'credit' ? num(inv.paidAmount) : total;
    if (taken > 0) {
      push({ date: inv.date, dir: 'in', amount: r2n(taken), kind: 'sale', label: 'بيعة ' + (inv.payment === 'credit' ? 'آجل — دفعة' : 'كاش') + ' ' + (inv.number || ''), refId: inv.id, route: 'invoice' });
    }
    if (inv.canceled && taken > 0) {
      push({ date: inv.canceledAt || inv.date, dir: 'out', amount: r2n(taken), kind: 'cancel', label: 'إلغاء فاتورة ' + (inv.number || ''), refId: inv.id });
    }
  }
  for (const p of S.payments || []) {
    push({ date: p.date, dir: 'in', amount: num(p.amount), kind: 'collect', label: 'تحصيل من ' + ((customerById(p.customerId) || {}).name || 'عميل'), refId: p.id });
  }
  for (const e of S.expenses || []) {
    push({ date: e.date, dir: 'out', amount: num(e.amount), kind: 'expense', label: 'مصروف — ' + (e.category || e.note || '') , refId: e.id });
  }
  for (const p of S.purchases || []) {
    const total = num(p.total);
    const taken = p.payment === 'credit' ? num(p.paidAmount) : total;
    if (taken > 0) {
      push({ date: p.date, dir: 'out', amount: r2n(taken), kind: 'purchase', label: 'شراء ' + (p.number || '') + (p.supplierName ? ' — ' + p.supplierName : ''), refId: p.id });
    }
    if (p.canceled && taken > 0) {
      push({ date: p.canceledAt || p.date, dir: 'in', amount: r2n(taken), kind: 'cancel', label: 'إلغاء شراء ' + (p.number || ''), refId: p.id });
    }
  }
  for (const p of S.supplierPayments || []) {
    push({ date: p.date, dir: 'out', amount: num(p.amount), kind: 'supplier', label: 'دفعة لمورد — ' + ((supplierById(p.supplierId) || {}).name || ''), refId: p.id });
  }
  for (const r of S.returns || []) {
    if (r.refund !== 'cash') continue;
    if (!r.canceled) {
      push({ date: r.date, dir: 'out', amount: num(r.total), kind: 'return', label: 'مرتجع كاش ' + (r.number || ''), refId: r.id });
    } else {
      push({ date: r.date, dir: 'out', amount: num(r.total), kind: 'return', label: 'مرتجع كاش ' + (r.number || ''), refId: r.id });
      push({ date: r.canceledAt || r.date, dir: 'in', amount: num(r.total), kind: 'cancel', label: 'إلغاء مرتجع ' + (r.number || '') });
    }
  }
  for (const c of S.cash || []) {
    push({ date: c.date, dir: c.dir === 'out' ? 'out' : 'in', amount: num(c.amount), kind: c.kind === 'opening' ? 'opening' : 'manual', label: c.note || (c.dir === 'out' ? 'سحب' : 'إيداع'), refId: c.id });
  }
  return rows.sort((a, b) => (toDate(a.date) || 0) - (toDate(b.date) || 0));
}

export function cashBalance() {
  return r2n(cashRows().reduce((a, r) => a + (r.dir === 'in' ? r.amount : -r.amount), 0));
}

/* حركة الخزينة في فترة: رصيد أول المدة، الحركات، رصيد آخر المدة */
export function cashInRange(from, to) {
  const all = cashRows();
  let opening = 0;
  const rows = [];
  for (const r of all) {
    const d = toDate(r.date);
    if (!d) continue;
    if (from && d < from) { opening += r.dir === 'in' ? r.amount : -r.amount; continue; }
    if (to && d > to) continue;
    rows.push(r);
  }
  let inn = 0, out = 0;
  for (const r of rows) { if (r.dir === 'in') inn += r.amount; else out += r.amount; }
  return {
    rows: rows.slice().reverse(),
    opening: r2n(opening),
    closing: r2n(opening + inn - out),
    in: r2n(inn),
    out: r2n(out),
  };
}

/* ==================================================================
   الإنتاج (العصرة) والتكلفة الحقيقية
   ================================================================== */
export const productionsIn = (from, to) => (S.productions || []).filter((p) => {
  const d = toDate(p.date);
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return !p.canceled;
});
export const productionKg = (rows) => r2n((rows || []).reduce((a, p) => a + num(p.qtyKg), 0));

/* أنواع العسل من الأصناف */
export function honeyTypes() {
  const set = [];
  for (const it of activeItems()) {
    const t = String(it.type || '').trim();
    if (t && !set.includes(t)) set.push(t);
  }
  return set;
}
/* الصنف اللي بيتضاف عليه الإنتاج: صنف الكيلو من النوع ده، وإلا أي صنف من نفس النوع */
export function itemForHoneyType(type) {
  const list = activeItems().filter((it) => String(it.type || '').trim() === String(type || '').trim());
  if (!list.length) return null;
  return list.find((it) => num(it.weightKg) === 1) || list[0];
}

/* إنتاج كل منحل (مخزن) بالكيلو */
export function productionByWarehouse(rows) {
  const map = new Map();
  for (const p of rows || S.productions || []) {
    if (p.canceled) continue;
    const k = p.warehouseId || '';
    map.set(k, r2n((map.get(k) || 0) + num(p.qtyKg)));
  }
  return map;
}

/* مصاريف فترة مقسمة: على المناحل + العامة */
export function expensesSplit(from, to) {
  const rows = expensesIn(from, to);
  const byWh = new Map();
  let general = 0;
  for (const e of rows) {
    const k = e.warehouseId || '';
    if (!k) { general += num(e.amount); continue; }
    byWh.set(k, r2n((byWh.get(k) || 0) + num(e.amount)));
  }
  return { byWh, general: r2n(general), total: r2n(rows.reduce((a, e) => a + num(e.amount), 0)) };
}

/* اقتصاد منحل واحد في فترة: إنتاج، قيمة، مصاريف، نصيب من العام، صافي */
export function warehouseEconomy(warehouseId, from, to) {
  const prods = productionsIn(from, to).filter((p) => (p.warehouseId || '') === (warehouseId || ''));
  const kg = productionKg(prods);
  let value = 0;
  for (const p of prods) {
    const it = itemForHoneyType(p.type);
    const w = num(it && it.weightKg) || 1;
    const price = num(it && it.retailPrice) / w;
    value += num(p.qtyKg) * price;
  }
  const split = expensesSplit(from, to);
  const whs = activeWarehouses();
  const share = whs.length ? r2n(split.general / whs.length) : 0;
  const own = split.byWh.get(warehouseId || '') || 0;
  const exp = r2n(own + share);
  return {
    kg, value: r2n(value), ownExpenses: r2n(own), generalShare: share,
    expenses: exp, net: r2n(value - exp),
    costPerKg: kg > 0 ? r2n(exp / kg) : null,
  };
}

/* مصاريف موسم كامل (كل المصاريف + المشتريات) */
export function seasonExpenses(season) {
  if (!season) return { total: 0, from: null, to: null };
  const [from, to] = seasonRange(season);
  if (!from || !to) return { total: 0, from: null, to: null };
  const exp = r2n(expensesTotal(expensesIn(from, to)));
  const pur = r2n((S.purchases || []).filter((p) => !p.canceled && toDate(p.date) >= from && toDate(p.date) <= to).reduce((a, p) => a + num(p.total), 0));
  return { total: r2n(exp + pur), expenses: exp, purchases: pur, from, to };
}

/* التكلفة الحقيقية للكيلو في موسم: (مصاريف + مشتريات) ÷ الإنتاج */
export function realCostOfSeason(season) {
  const se = seasonExpenses(season);
  if (!se.from) return null;
  const kg = productionKg(productionsIn(se.from, se.to));
  return {
    seasonId: season.id, name: season.name, from: se.from, to: se.to,
    kg, expenses: se.expenses, purchases: se.purchases, total: se.total,
    costPerKg: kg > 0 ? r2n(se.total / kg) : null,
    estimated: kg <= 0,
  };
}

/* التكلفة الحقيقية لكل نوع عسل — من غير تكرار المصاريف المشتركة:
   متوسط الموسم = (المصاريف + المشتريات) ÷ إجمالي إنتاج الموسم.
   وكل نوع بياخد نصيبه من المشترك حسب كيلوه (مرة واحدة بس)، + مصاريفه المباشرة لو فيه. */
export function realCostByType() {
  const seasonKg = new Map(); // seasonId -> kg
  const typeSeason = new Map(); // type -> Map(seasonId -> kg)
  for (const p of S.productions || []) {
    if (p.canceled) continue;
    const type = String(p.type || '').trim() || 'غير محدد';
    const sid = p.seasonId || ((seasonAt(p.date) || {}).id) || 'none';
    seasonKg.set(sid, r2n((seasonKg.get(sid) || 0) + num(p.qtyKg)));
    if (!typeSeason.has(type)) typeSeason.set(type, new Map());
    const m = typeSeason.get(type);
    m.set(sid, r2n((m.get(sid) || 0) + num(p.qtyKg)));
  }
  const seasonShared = new Map(); // seasonId -> مصاريف مشتركة
  for (const sid of seasonKg.keys()) {
    if (sid === 'none') continue;
    const s = seasonById(sid);
    const se = s ? seasonExpenses(s) : null;
    seasonShared.set(sid, se ? se.total : 0);
  }
  const rows = [];
  for (const [type, m] of typeSeason.entries()) {
    let kg = 0, share = 0, direct = 0;
    for (const [sid, kgT] of m.entries()) {
      kg += kgT;
      const tot = seasonKg.get(sid) || 0;
      const shared = seasonShared.get(sid) || 0;
      if (tot > 0 && shared > 0) share += shared * (kgT / tot);
    }
    kg = r2n(kg); share = r2n(share);
    rows.push({
      type, kg, direct: r2n(direct), shared: share,
      total: r2n(share + direct),
      costPerKg: kg > 0 && (share + direct) > 0 ? r2n((share + direct) / kg) : null,
      estimated: kg <= 0 || (share + direct) <= 0,
    });
  }
  return rows.sort((a, b) => b.kg - a.kg);
}

/* ==================================================================
   الأرصدة الافتتاحية
   ================================================================== */
export const openingMovements = () => (S.movements || []).filter((m) => !m.canceled && m.reason === 'opening');
export const hasOpeningStock = () => openingMovements().length > 0;
export const customerOpening = (c) => num(c && c.openingBalance);
export const supplierOpening = (s) => num(s && s.openingBalance);

/* قيمة المخزون الافتتاحي بتكلفة الشراء */
export function openingStockValue() {
  let v = 0;
  for (const m of openingMovements()) {
    const it = itemById(m.itemId);
    const cpu = costPerUnitOf(it);
    v += num(m.qty) * (cpu === null ? num(m.unitCost) : cpu);
  }
  return r2n(v);
}
export const openingStockQty = (itemId) => r2n(openingMovements().filter((m) => m.itemId === itemId).reduce((a, m) => a + num(m.qty), 0));

/* ==================================================================
   الأصناف الراكدة
   ================================================================== */
export function lastSaleDateOf(itemId) {
  let last = null;
  for (const inv of S.invoices || []) {
    if (inv.canceled) continue;
    if (!(inv.lines || []).some((l) => l.itemId === itemId)) continue;
    const d = toDate(inv.date);
    if (d && (!last || d > last)) last = d;
  }
  return last;
}

export function stagnantItems(days = 30) {
  const limit = Date.now() - num(days) * 86400000;
  const out = [];
  for (const it of activeItems()) {
    const st = stockOf(it.id);
    if (st <= 0.0001) continue;
    const last = lastSaleDateOf(it.id);
    if (last && last.getTime() >= limit) continue;
    const cpu = costPerUnitOf(it);
    out.push({
      item: it,
      stock: st,
      last,
      days: last ? Math.floor((Date.now() - last.getTime()) / 86400000) : null,
      value: r2n(st * (cpu === null ? 0 : cpu)),
      costKnown: cpu !== null,
    });
  }
  return out.sort((a, b) => b.value - a.value);
}

/* ==================================================================
   مصاريف الشحن على الفواتير
   ================================================================== */
export const shippingOf = (inv) => r2n(num(inv && inv.shipping));
export const shippingIn = (invs) => r2n((invs || []).reduce((a, i) => a + shippingOf(i), 0));

/* ==================================================================
   سجل التعديلات
   ================================================================== */
export const AUDIT_ACTIONS = {
  invoice_new: 'فاتورة بيع',
  invoice_edit: 'تعديل فاتورة',
  invoice_cancel: 'إلغاء فاتورة',
  invoice_delete: 'حذف فاتورة نهائي',
  invoice_collect: 'تحصيل فاتورة',
  return_new: 'مرتجع',
  return_cancel: 'إلغاء مرتجع',
  return_delete: 'حذف مرتجع نهائي',
  purchase_new: 'فاتورة شراء',
  purchase_cancel: 'إلغاء شراء',
  purchase_delete: 'حذف شراء نهائي',
  purchase_return: 'مرتجع شراء',
  purchase_return_delete: 'حذف مرتجع شراء',
  supplier_new: 'مورد جديد',
  supplier_edit: 'تعديل مورد',
  supplier_payment: 'دفعة لمورد',
  supplier_payment_delete: 'حذف دفعة مورد',
  customer_new: 'عميل جديد',
  customer_payment: 'تحصيل من عميل',
  payment_delete: 'حذف تحصيل',
  expense_new: 'مصروف',
  expense_edit: 'تعديل مصروف',
  expense_delete: 'حذف مصروف',
  item_edit: 'تعديل صنف',
  opening_save: 'أرصدة افتتاحية',
  cash_new: 'حركة خزينة',
  cash_edit: 'تعديل حركة خزينة',
  cons_new: 'تسليم أمانة',
  cons_sell: 'بيع من أمانة',
  cons_return: 'رجوع أمانة',
  cons_payment: 'تحصيل أمانة',
  production_new: 'عصرة',
  production_cancel: 'إلغاء عصرة',
};
