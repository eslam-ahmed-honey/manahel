// الحذف النهائي — تحذير واضح، وبعدين بيعكس كل آثار المستند ويمسحه خلاص
import { S, invoiceById, customerById, supplierById, itemById, customerDebt, supplierDebt, purchaseRemaining, invoiceRemaining, allocatedTo, cashBalance } from './state.js?v=1798149776';
import { update, remove } from './db.js?v=1798149776';
import { num, esc, EGP, toast, modal, qtyTxt, fmtDate } from './util.js?v=1798149776';
import { icon } from './icons.js?v=1798149776';
import { logEvent } from './audit.js?v=1798149776';

const r2 = (n) => Math.round(num(n) * 100) / 100;
const r3 = (n) => Math.round(num(n) * 1000) / 1000;
const byId = (coll, id) => (S[coll] || []).find((x) => x && x.id === id) || null;

/* زرار الحذف النهائي — بيتحط في أي شاشة أو مودال */
export const delBtn = (kind, id, small) => `<button class="btn-del${small ? ' sm' : ''}" data-del-kind="${esc(kind)}" data-del-id="${esc(id)}" title="حذف نهائي" aria-label="حذف نهائي">${icon('trash', 'ic-sm')}</button>`;

/* وزن البضاعة بالكيلو لو الأصناف ليها وزن، وإلا عدد الوحدات */
function qtyText(lines) {
  let kg = 0, units = 0, known = true;
  for (const l of lines || []) {
    const it = itemById(l.itemId);
    const w = num(it && it.weightKg);
    units += num(l.qty);
    if (w > 0) kg += num(l.qty) * w; else known = false;
  }
  if (kg > 0 && known) return qtyTxt(r3(kg)) + ' كيلو';
  if (kg > 0) return qtyTxt(r3(units)) + ' وحدة (' + qtyTxt(r3(kg)) + ' كيلو)';
  return qtyTxt(r3(units)) + ' وحدة';
}

/* نافذة التحذير قبل الحذف: المستند + «مش هينفع ترجع» + اللي هيتصلح */
function askDelete({ meta, facts, warn }) {
  return new Promise((resolve) => {
    let done = false;
    const body = `
      <div class="del-warn">
        ${meta.map((x) => `<div class="del-meta"><span>${esc(x.k)}</span><b>${esc(x.v)}</b></div>`).join('')}
        <div class="del-danger">${esc(warn || 'هتتشال خالص ومش هينفع ترجع.')}</div>
        <div class="del-facts">
          <div class="del-facts-h">اللي هيتصلح لو حذفت:</div>
          ${facts.map((f) => `<div class="del-fact">${esc(f)}</div>`).join('')}
        </div>
      </div>`;
    const m = modal({
      title: 'تأكيد الحذف النهائي',
      body,
      actions: [
        { label: 'إلغاء', cls: 'btn-ghost', onClick: () => { done = true; resolve(false); } },
        { label: 'تأكيد الحذف', cls: 'btn-danger', onClick: () => { done = true; resolve(true); } },
      ],
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el) && !done) { done = true; resolve(false); obs.disconnect(); } });
    obs.observe(document.getElementById('modalRoot'), { childList: true });
  });
}

/* مسح كل حركات المخزون المربوطة بمستند */
async function dropMovements(refType, refId) {
  const rows = (S.movements || []).filter((m) => m.refType === refType && m.refId === refId);
  for (const m of rows) await remove('movements', m.id);
  return rows.length;
}

/* إعادة حساب تكلفة الصنف من فواتير الشراء الباقية (متوسط مرجّح) */
export async function recomputeCost(itemId) {
  const rows = [];
  for (const p of S.purchases || []) {
    if (p.canceled) continue;
    for (const l of p.lines || []) {
      if (l.itemId === itemId) rows.push({ date: new Date(p.date).getTime() || 0, qty: num(l.qty), cost: num(l.unitCost) });
    }
  }
  if (!rows.length) return false;
  rows.sort((a, b) => a.date - b.date);
  let q = 0, c = 0;
  for (const l of rows) { q += l.qty; c += l.qty * l.cost; }
  if (!(q > 0)) return false;
  const it = itemById(itemId);
  if (!it) return false;
  const cpu = r2(c / q);
  const patch = { costPerUnit: cpu };
  const w = num(it.weightKg);
  if (w > 0) patch.costPerKg = r2(cpu / w);
  await update('items', itemId, patch);
  return true;
}

/* ---------- فاتورة بيع ---------- */
export async function purgeInvoice(id, opts) {
  const silent = !!(opts && opts.silent);
  const inv = byId('invoices', id);
  if (!inv) { toast('الفاتورة مش موجودة — يمكن اتحذفت قبل كده', 'err'); return false; }
  const lines = inv.lines || [];
  const rets = (S.returns || []).filter((r) => r.invoiceId === inv.id);
  const pays = (S.payments || []).filter((p) => (p.allocations || []).some((a) => a.invoiceId === inv.id));
  const cash = inv.payment === 'credit' ? num(inv.paidAmount) : num(inv.total);
  const cons = inv.fromConsignment ? byId('consignments', inv.fromConsignment) : null;
  const orders = (S.orders || []).filter((o) => o.invoiceId === inv.id);
  const cust = inv.customerId ? customerById(inv.customerId) : null;

  const facts = ['البضاعة هترجع المخزن: ' + qtyText(lines) + ' (' + lines.length + ' صنف)'];
  facts.push(cash > 0 ? 'الخزينة: هتتخصم ' + EGP(cash) + ' (كانت دخلت من الفاتورة)' : 'الخزينة: مفيش كاش مسجل على الفاتورة');
  if (cust) {
    const after = r2(customerDebt(cust.id) - invoiceRemaining(inv) - allocatedTo(inv.id));
    facts.push('رصيد ' + cust.name + ' بعد الحذف: ' + EGP(Math.max(0, after)) + (after < 0 ? ' (ليه عنده)' : ''));
  }
  if (rets.length) facts.push(rets.length + ' مرتجع مربوط بالفاتورة هيتشال كمان');
  if (pays.length) facts.push(pays.length + ' دفعة كانت متوزعة عليها هتفضل في حساب العميل كرصيد');
  if (cons) facts.push('البضاعة هترجع أمانة عند ' + cons.shopName);
  if (orders.length) facts.push('الطلبية اللي عملتها هترجع «مفتوحة» تاني');
  facts.push('هتختفي من التقارير والأرباح والراكد وسجل الحركات');

  if (!silent) {
  const ok = await askDelete({
    meta: [
      { k: 'الفاتورة', v: inv.number || '' },
      { k: 'المبلغ', v: EGP(inv.total) },
      { k: 'التاريخ', v: fmtDate(inv.date) },
      { k: 'العميل', v: inv.customerName || 'عميل نقدي' },
    ],
    facts,
  });
  if (!ok) return false;
  }
  try {
    for (const r of rets) {
      await dropMovements('return', r.id);
      await remove('returns', r.id);
    }
    await dropMovements('invoice', inv.id);
    for (const p of pays) {
      await update('payments', p.id, { allocations: (p.allocations || []).filter((a) => a.invoiceId !== inv.id) });
    }
    if (cons) {
      const newLines = (cons.lines || []).map((l) => {
        const hit = lines.find((x) => x.itemId === l.itemId);
        return hit ? { ...l, soldQty: Math.max(0, r3(num(l.soldQty) - num(hit.qty))) } : l;
      });
      await update('consignments', cons.id, { lines: newLines, invoiceIds: (cons.invoiceIds || []).filter((x) => x !== inv.id) });
    }
    for (const o of orders) {
      await update('orders', o.id, { status: 'open', invoiceId: '', invoiceNumber: '', doneAt: '' });
    }
    await remove('invoices', inv.id);
    logEvent('invoice_delete', inv.number || '', (inv.customerName || '') + ' — ' + EGP(inv.total));
    toast('اتحذفت نهائي ورجعت للمخزن', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر أحذف الفاتورة', 'err');
    return false;
  }
}

/* ---------- فاتورة شراء ---------- */
export async function purgePurchase(id, opts) {
  const silent = !!(opts && opts.silent);
  const p = byId('purchases', id);
  if (!p) { toast('فاتورة الشراء مش موجودة — يمكن اتحذفت قبل كده', 'err'); return false; }
  const lines = p.lines || [];
  const cash = p.payment === 'credit' ? num(p.paidAmount) : num(p.total);
  const sup = p.supplierId ? supplierById(p.supplierId) : null;

  const facts = ['البضاعة هتتشال من المخزن: ' + qtyText(lines) + ' (' + lines.length + ' صنف)'];
  facts.push(cash > 0 ? 'الخزينة: هترجع +' + EGP(cash) : 'الخزينة: مفيش كاش مسجل على الفاتورة');
  if (sup) {
    const after = r2(supplierDebt(sup.id) - purchaseRemaining(p));
    facts.push('حساب ' + sup.name + ' بعد الحذف: ' + EGP(Math.max(0, after)));
  }
  facts.push('تكلفة الأصناف هتتحسب من جديد على فواتير الشراء الباقية');
  facts.push('هتختفي من التقارير والأرباح وسجل الحركات');

  if (!silent) {
  const ok = await askDelete({
    meta: [
      { k: 'فاتورة الشراء', v: p.number || '' },
      { k: 'المبلغ', v: EGP(p.total) },
      { k: 'التاريخ', v: fmtDate(p.date) },
      { k: 'المورد', v: p.supplierName || '' },
    ],
    facts,
  });
  if (!ok) return false;
  }
  try {
    await dropMovements('purchase', p.id);
    await remove('purchases', p.id);
    for (const pay of (S.supplierPayments || [])) {
      if ((pay.allocations || []).some((a) => a.purchaseId === p.id)) {
        await update('supplierPayments', pay.id, { allocations: (pay.allocations || []).filter((a) => a.purchaseId !== p.id) });
      }
    }
    for (const l of lines) await recomputeCost(l.itemId);
    logEvent('purchase_delete', p.number || '', (p.supplierName || '') + ' — ' + EGP(p.total));
    toast('اتحذفت نهائي', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر أحذف فاتورة الشراء', 'err');
    return false;
  }
}

/* ---------- مرتجع ---------- */
export async function purgeReturn(id, opts) {
  const silent = !!(opts && opts.silent);
  const r = byId('returns', id);
  if (!r) { toast('المرتجع مش موجود — يمكن اتحذف قبل كده', 'err'); return false; }
  const lines = r.lines || [];
  const cust = r.customerId ? customerById(r.customerId) : null;
  const facts = ['البضاعة هتخرج من المخزن تاني: ' + qtyText(lines)];
  if (r.refund === 'cash') {
    facts.push('الخزينة: هترجع +' + EGP(r.total));
  } else {
    facts.push('رصيد ' + ((cust && cust.name) || r.customerName || 'العميل') + ' هيتصلح (المرتجع كان مخفّض الدين)');
  }
  facts.push('هيتشال من التقارير والأرباح وسجل الحركات');

  if (!silent) {
  const ok = await askDelete({
    meta: [
      { k: 'المرتجع', v: r.number || '' },
      { k: 'المبلغ', v: EGP(r.total) },
      { k: 'التاريخ', v: fmtDate(r.date) },
      { k: 'العميل', v: r.customerName || 'عميل نقدي' },
      { k: 'فاتورة', v: r.invoiceNumber || '' },
    ],
    facts,
  });
  if (!ok) return false;
  }
  try {
    await dropMovements('return', r.id);
    await remove('returns', r.id);
    logEvent('return_delete', r.number || '', 'فاتورة ' + (r.invoiceNumber || '') + ' — ' + EGP(r.total));
    toast('اتحذف نهائي', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر أحذف المرتجع', 'err');
    return false;
  }
}

/* ---------- مصروف ---------- */
export async function purgeExpense(id, opts) {
  const silent = !!(opts && opts.silent);
  const e = byId('expenses', id);
  if (!e) { toast('المصروف مش موجود — يمكن اتحذف قبل كده', 'err'); return false; }
  if (!silent) {
  const ok = await askDelete({
    meta: [
      { k: 'المصروف', v: e.category || 'مصروف' },
      { k: 'المبلغ', v: EGP(e.amount) },
      { k: 'التاريخ', v: fmtDate(e.date) },
    ],
    facts: [
      'الخزينة: هترجع +' + EGP(e.amount),
      'هيتشال من الأرباح والتقارير وسجل الحركات',
    ],
  });
  if (!ok) return false;
  }
  try {
    await remove('expenses', e.id);
    logEvent('expense_delete', e.category || '', EGP(e.amount));
    toast('اتحذف نهائي', 'ok');
    return true;
  } catch (err) {
    console.error(err);
    toast('مش قادر أحذف المصروف', 'err');
    return false;
  }
}

/* ---------- تحصيل من عميل ---------- */
export async function purgePayment(id, opts) {
  const silent = !!(opts && opts.silent);
  const p = byId('payments', id);
  if (!p) { toast('الدفعة مش موجودة — يمكن اتحذفت قبل كده', 'err'); return false; }
  const c = customerById(p.customerId);
  const after = c ? r2(customerDebt(c.id) + num(p.amount)) : null;
  const facts = ['الخزينة: هتتخصم ' + EGP(p.amount) + ' (الفلوس كانت اتحصلت)'];
  if (c) facts.push('رصيد ' + c.name + ' بعد الحذف: ' + EGP(Math.max(0, after)));
  if ((p.allocations || []).length) facts.push('التوزيع على ' + p.allocations.length + ' فاتورة هيتشال');
  facts.push('هتتشال من التقارير وسجل الحركات');
  if (!silent) {
  const ok = await askDelete({
    meta: [
      { k: 'تحصيل', v: EGP(p.amount) },
      { k: 'التاريخ', v: fmtDate(p.date) },
      { k: 'العميل', v: (c && c.name) || '' },
    ],
    facts,
  });
  if (!ok) return false;
  }
  try {
    await remove('payments', p.id);
    logEvent('payment_delete', (c && c.name) || '', EGP(p.amount));
    toast('اتحذفت نهائي', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر أحذف الدفعة', 'err');
    return false;
  }
}

/* ---------- دفعة لمورد ---------- */
export async function purgeSupplierPayment(id, opts) {
  const silent = !!(opts && opts.silent);
  const p = byId('supplierPayments', id);
  if (!p) { toast('الدفعة مش موجودة — يمكن اتحذفت قبل كده', 'err'); return false; }
  const s = supplierById(p.supplierId);
  const facts = ['الخزينة: هترجع +' + EGP(p.amount)];
  if (s) facts.push('حساب ' + s.name + ' بعد الحذف: ' + EGP(Math.max(0, r2(supplierDebt(s.id) + num(p.amount)))));
  facts.push('هتتشال من التقارير وسجل الحركات');
  if (!silent) {
  const ok = await askDelete({
    meta: [
      { k: 'دفعة لمورد', v: EGP(p.amount) },
      { k: 'التاريخ', v: fmtDate(p.date) },
      { k: 'المورد', v: (s && s.name) || '' },
    ],
    facts,
  });
  if (!ok) return false;
  }
  try {
    await remove('supplierPayments', p.id);
    logEvent('supplier_payment_delete', (s && s.name) || '', EGP(p.amount));
    toast('اتحذفت نهائي', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر أحذف الدفعة', 'err');
    return false;
  }
}

/* ---------- تحديد متعدد وحذف جماعي ---------- */
const KIND_LABEL = {
  invoice: 'فاتورة بيع', purchase: 'فاتورة شراء', return: 'مرتجع', expense: 'مصروف',
  payment: 'تحصيل', supplierPayment: 'دفعة لمورد',
};

const labelOf = (kind, d) => {
  if (!d) return '';
  if (kind === 'expense') return (d.category || 'مصروف') + ' — ' + EGP(d.amount);
  if (kind === 'payment' || kind === 'supplierPayment') return EGP(d.amount) + ' — ' + fmtDate(d.date);
  return (d.number || '') + ' — ' + EGP(d.total);
};

function sumQty(lines) {
  let kg = 0, units = 0, known = true;
  for (const l of lines || []) {
    const it = itemById(l.itemId);
    const w = num(it && it.weightKg);
    units += num(l.qty);
    if (w > 0) kg += num(l.qty) * w; else known = false;
  }
  if (kg > 0 && known) return qtyTxt(r3(kg)) + ' كيلو';
  if (kg > 0) return qtyTxt(r3(units)) + ' وحدة (' + qtyTxt(r3(kg)) + ' كيلو)';
  return qtyTxt(r3(units)) + ' وحدة';
}

function bulkFacts(kind, list) {
  const facts = [];
  const total = list.reduce((a, d) => a + num(d.total != null ? d.total : d.amount), 0);
  if (kind === 'invoice') {
    const lines = list.flatMap((d) => d.lines || []);
    const cash = list.reduce((a, d) => a + (d.payment === 'credit' ? num(d.paidAmount) : num(d.total)), 0);
    const custs = new Set(list.map((d) => d.customerId).filter(Boolean));
    const rets = (S.returns || []).filter((r) => list.some((d) => d.id === r.invoiceId)).length;
    facts.push('البضاعة هترجع المخزن: ' + sumQty(lines));
    facts.push('الخزينة: هتتخصم ' + EGP(cash) + ' (كاش الفواتير)');
    if (custs.size) facts.push('أرصدة ' + custs.size + ' عميل هتتصلح');
    if (rets) facts.push(rets + ' مرتجع مربوط هيتشال كمان');
  } else if (kind === 'purchase') {
    const lines = list.flatMap((d) => d.lines || []);
    const cash = list.reduce((a, d) => a + (d.payment === 'credit' ? num(d.paidAmount) : num(d.total)), 0);
    const sups = new Set(list.map((d) => d.supplierId).filter(Boolean));
    facts.push('البضاعة هتتشال من المخزن: ' + sumQty(lines));
    facts.push('الخزينة: هترجع +' + EGP(cash));
    if (sups.size) facts.push('حسابات ' + sups.size + ' مورد هتتصلح');
    facts.push('تكلفة الأصناف هتتحسب من جديد');
  } else if (kind === 'return') {
    const lines = list.flatMap((d) => d.lines || []);
    const cash = list.filter((d) => d.refund === 'cash').reduce((a, d) => a + num(d.total), 0);
    const custs = new Set(list.filter((d) => d.refund !== 'cash').map((d) => d.customerId).filter(Boolean));
    facts.push('البضاعة هتخرج من المخزن تاني: ' + sumQty(lines));
    if (cash > 0) facts.push('الخزينة: هترجع +' + EGP(cash));
    if (custs.size) facts.push('أرصدة ' + custs.size + ' عميل هتتصلح');
  } else if (kind === 'expense') {
    facts.push('الخزينة: هترجع +' + EGP(total));
  }
  facts.push('الإجمالي ' + EGP(total) + ' — هيتشالوا من التقارير والأرباح وسجل الحركات');
  return facts;
}

export async function bulkDelete(kind, docs) {
  const list = (docs || []).filter(Boolean);
  if (!list.length) { toast('مفيش حاجة محددة', 'err'); return false; }
  const total = list.reduce((a, d) => a + num(d.total != null ? d.total : d.amount), 0);
  const ok = await askDelete({
    meta: [
      { k: 'النوع', v: KIND_LABEL[kind] || '' },
      { k: 'عدد المستندات', v: String(list.length) },
      { k: 'إجمالي المبالغ', v: EGP(total) },
    ],
    facts: bulkFacts(kind, list),
    warn: 'هيتشالوا خالص ومش هينفع يرجعلوا.',
  });
  if (!ok) return false;
  const failed = [];
  let done = 0;
  for (const d of list) {
    let one = false;
    try { one = await runDelete(kind, d.id, { silent: true }); } catch (e) { console.error(e); one = false; }
    if (one) done++; else failed.push(labelOf(kind, d));
  }
  toast('اتحذف ' + done + ' من ' + list.length, failed.length ? 'err' : 'ok');
  if (failed.length) {
    modal({
      title: 'مش قادر أحذف ' + failed.length,
      body: '<div class="del-facts">' + failed.map((f) => '<div class="del-fact">' + esc(f) + '</div>').join('') + '</div>',
      actions: [{ label: 'تمام', cls: 'btn-ghost' }],
    });
  }
  return { done, failed };
}

/* مربع التحديد اللي على كل صف */
export const selBox = (id, on) => `<button class="sel-box${on ? ' on' : ''}" data-selbox="${esc(id)}" aria-label="تحديد">${on ? icon('check', 'ic-sm') : ''}</button>`;

/* شريط التحديد أعلى القايمة */
export const selBar = (count, total) => `<div class="sel-bar${count ? ' on' : ''}">
  <span class="sel-count">${count ? count + ' محدد' + (total ? ' — ' + EGP(total) : '') : 'تحديد أكتر من مستند'}</span>
  <button class="btn-sel" data-selall="1">تحديد الكل</button>
  ${count ? `<button class="btn-sel" data-selclear="1">إلغاء التحديد</button><button class="btn-sel danger" data-seldel="1">حذف المحدد</button>` : ''}
</div>`;

/* ربط التحديد المتعدد بأي شاشة */
export function bindSelection(el, sel, { kind, allIds, docsOf, rerender }) {
  el.querySelectorAll('[data-selbox]').forEach((b) => {
    b.onclick = (ev) => {
      ev.stopPropagation(); ev.preventDefault();
      const id = b.dataset.selbox;
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      rerender();
    };
  });
  const all = el.querySelector('[data-selall]');
  if (all) all.onclick = (ev) => { ev.stopPropagation(); (allIds() || []).forEach((id) => sel.add(id)); rerender(); };
  const clr = el.querySelector('[data-selclear]');
  if (clr) clr.onclick = (ev) => { ev.stopPropagation(); sel.clear(); rerender(); };
  const del = el.querySelector('[data-seldel]');
  if (del) del.onclick = async (ev) => {
    ev.stopPropagation();
    const ids = [...sel];
    const res = await bulkDelete(kind, docsOf(ids));
    if (res) { sel.clear(); rerender(); }
  };
}

/* ---------- الموجّه: أي زرار فيه data-del-kind ---------- */
const KINDS = {
  invoice: purgeInvoice,
  purchase: purgePurchase,
  return: purgeReturn,
  expense: purgeExpense,
  payment: purgePayment,
  supplierPayment: purgeSupplierPayment,
};

export async function runDelete(kind, id, opts) {
  const fn = KINDS[kind];
  if (!fn) return false;
  return await fn(id, opts);
}

export function bindDeleteClicks() {
  document.addEventListener('click', async (ev) => {
    const t = ev.target;
    const b = t && t.closest ? t.closest('[data-del-kind]') : null;
    if (!b) return;
    ev.preventDefault();
    ev.stopPropagation();
    const back = b.closest('.modal-back');
    const ok = await runDelete(b.dataset.delKind, b.dataset.delId);
    if (ok && back && document.body.contains(back)) back.remove();
  }, true);
}
