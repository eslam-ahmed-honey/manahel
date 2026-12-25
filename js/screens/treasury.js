// الخزينة — كل الكاش الداخل والخارج ورصيدها
import { S, cashBalance, cashInRange, CASH_KINDS, customerById, supplierById } from '../state.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, toast, modal, fmtDateShort, dayKey, monthStart, fmtDate, fmtTime, confirmBox } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { logEvent } from '../audit.js?v=1798158000';
import { showInvoice } from '../ui.js?v=1798158000';
import { delBtn, runDelete, purgePayment, purgeSupplierPayment, purgeExpense } from '../purge.js?v=1798158000';
import { showPurchase, payMethodLabel } from './purchases.js?v=1798158000';
import { showReturn } from './returns.js?v=1798158000';

let period = 'month';

function rangeFor(p) {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (p === 'month') return [monthStart(now), to, 'الشهر ده'];
  if (p === 'week') { const f = new Date(to); f.setDate(f.getDate() - 6); f.setHours(0, 0, 0, 0); return [f, to, 'آخر 7 أيام']; }
  return [null, to, 'كل الفترة'];
}

export function render(el) {
  const [from, to, label] = rangeFor(period);
  const d = cashInRange(from, to);
  const balance = cashBalance();

  el.innerHTML = `
    <div class="hub-hero" style="margin-bottom:12px">
      <div class="hub-hero-t">${icon('money', 'ic-sm')} معاك في الخزينة</div>
      <div class="hub-hero-s" style="font-size:26px;font-weight:900">${EGP(balance)}</div>
      <div class="hub-hero-s">كاش في الدرج والحساب — بيتحسب لوحده من كل الحركات</div>
    </div>

    <div class="row" style="gap:8px;margin-bottom:12px">
      <button class="btn btn-ok" id="cashIn" style="flex:1">${icon('plus', 'ic-sm')} إيداع</button>
      <button class="btn btn-danger" id="cashOut" style="flex:1">${icon('minus', 'ic-sm')} سحب</button>
    </div>
    ${(S.cash || []).some((c) => c.kind === 'opening') ? '' : `<button class="btn btn-ghost btn-block" id="cashOpen" style="margin-bottom:12px">${icon('wallet', 'ic-sm')} تحديد رصيد افتتاحي</button>`}

    <div class="seg" id="cashSeg" style="margin-bottom:12px">
      <button data-p="month" class="${period === 'month' ? 'on' : ''}">الشهر ده</button>
      <button data-p="week" class="${period === 'week' ? 'on' : ''}">7 أيام</button>
      <button data-p="all" class="${period === 'all' ? 'on' : ''}">كل الفترة</button>
    </div>

    <div class="stats" style="margin-bottom:12px">
      <div class="stat"><div class="k">رصيد أول المدة</div><div class="v" style="font-size:19px">${EGP(d.opening)}</div></div>
      <div class="stat ok"><div class="k">داخل</div><div class="v" style="font-size:19px">${EGP(d.in)}</div></div>
      <div class="stat danger"><div class="k">خارج</div><div class="v" style="font-size:19px">${EGP(d.out)}</div></div>
      <div class="stat amber"><div class="k">رصيد آخر المدة (${esc(label)})</div><div class="v" style="font-size:19px">${EGP(d.closing)}</div></div>
    </div>

    <div class="sec-title"><h2>حركات الخزينة</h2><span class="hint">${d.rows.length}</span></div>
    ${d.rows.length ? `<div class="list">${d.rows.slice(0, 200).map((r) => `
      <div class="list-row" data-cash="${d.rows.indexOf(r)}" style="cursor:pointer">
        <span class="ico-box" style="color:${r.dir === 'in' ? '#1F7A4D' : '#C0392B'}">${icon(r.dir === 'in' ? 'arrowIn' : 'arrowOut')}</span>
        <span class="grow">
          <span class="t">${esc(r.label)}</span>
          <span class="s">${fmtDateShort(r.date)} • ${esc(CASH_KINDS[r.kind] || '')}${orphanNote(r) ? ' • <b style="color:#C0392B">مستندها اتشال</b>' : ''}</span>
        </span>
        <span class="end" style="color:${r.dir === 'in' ? '#1F7A4D' : '#C0392B'}">${r.dir === 'in' ? '+' : '−'}${EGP(r.amount)}</span>
      </div>`).join('')}</div>` : '<div class="empty">مفيش حركات في الفترة دي</div>'}
    ${d.rows.length > 200 ? `<div class="hint" style="text-align:center;margin-top:10px">بيظهر آخر 200 حركة</div>` : ''}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#cashSeg button').forEach((b) => {
    b.onclick = () => { period = b.dataset.p; render(el); };
  });
  el.querySelector('#cashIn').onclick = () => cashModal('in', () => render(el));
  el.querySelector('#cashOut').onclick = () => cashModal('out', () => render(el));
  const op = el.querySelector('#cashOpen');
  if (op) op.onclick = () => cashModal('in', () => render(el), 'opening');
  el.querySelectorAll('[data-cash]').forEach((row) => {
    row.onclick = () => {
      const r = d.rows[Number(row.dataset.cash)];
      if (r) cashRowSheet(r, () => render(el));
    };
  });
}

export function cashModal(dir, after, kind, existing) {
  const isOpening = kind === 'opening';
  const editing = !!existing;
  const title = editing ? 'تعديل حركة الخزينة' : (isOpening ? 'رصيد افتتاحي للخزينة' : dir === 'in' ? 'إيداع في الخزينة' : 'سحب من الخزينة');
  const m = modal({
    title,
    body: `
      ${isOpening ? '<div class="s" style="color:var(--muted);font-size:13px;margin-bottom:8px">الكاش اللي موجود معاك دلوقت قبل ما تبدأ تسجل. بيتحسب مرة واحدة.</div>' : ''}
      <label class="field"><span>المبلغ</span><input class="input" id="cAmt" inputmode="decimal" value="${editing ? num(existing.amount) : ''}" placeholder="0" style="font-size:22px;font-weight:800;text-align:center" /></label>
      <label class="field"><span>التاريخ</span><input class="input" id="cDate" type="date" value="${editing ? dayKey(existing.date || new Date()) : dayKey(new Date())}" /></label>
      <label class="field"><span>البيان</span><input class="input" id="cNote" value="${editing ? esc(existing.note || '') : ''}" placeholder="${dir === 'in' ? 'منين جاي الكاش؟' : 'راح فين؟'}" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: dir === 'in' ? 'btn-ok' : 'btn-danger', onClick: async () => {
          const amount = num(m.el.querySelector('#cAmt').value);
          if (amount <= 0) { toast('اكتب مبلغ', 'err'); return false; }
          const data = {
            dir: dir === 'out' ? 'out' : 'in',
            kind: isOpening ? 'opening' : 'manual',
            amount,
            date: (m.el.querySelector('#cDate').value || dayKey(new Date())) + 'T12:00:00',
            note: m.el.querySelector('#cNote').value.trim() || (isOpening ? 'رصيد افتتاحي' : dir === 'in' ? 'إيداع' : 'سحب'),
          };
          if (editing) {
            await update('cash', existing.id, data);
            logEvent('cash_edit', isOpening ? 'رصيد افتتاحي' : (dir === 'in' ? 'إيداع' : 'سحب'), amount + ' ج');
          } else {
            await add('cash', { ...data, createdAt: new Date().toISOString() });
            logEvent('cash_new', isOpening ? 'رصيد افتتاحي' : (dir === 'in' ? 'إيداع' : 'سحب'), amount + ' ج');
          }
          toast('اتحفظ', 'ok');
          after && after();
        },
      },
    ],
  });
  return m;
}


/* ---------- تفاصيل حركة الخزينة ---------- */
const PAY_TXT = { cash: 'كاش', vodafone: 'فودافون كاش', bank: 'تحويل بنكي', instapay: 'إنستاباي' };
const payTxt = (m) => PAY_TXT[m] || (m ? payMethodLabel(m) || m : '');

function cashDoc(r) {
  if (!r) return null;
  if (r.kind === 'collect') return (S.payments || []).find((x) => x.id === r.refId) || null;
  if (r.kind === 'supplier') return (S.supplierPayments || []).find((x) => x.id === r.refId) || null;
  if (r.kind === 'expense') return (S.expenses || []).find((x) => x.id === r.refId) || null;
  if (r.kind === 'sale' || r.kind === 'cancel') return (S.invoices || []).find((x) => x.id === r.refId) || null;
  if (r.kind === 'purchase') return (S.purchases || []).find((x) => x.id === r.refId) || null;
  if (r.kind === 'return') return (S.returns || []).find((x) => x.id === r.refId) || null;
  if (r.kind === 'manual' || r.kind === 'opening') return (S.cash || []).find((x) => x.id === r.refId) || null;
  return null;
}

/* هل الحركة مربوطة بفاتورة شراء اتشالت؟ */
function orphanNote(r) {
  const doc = cashDoc(r);
  if (r && r.kind === 'supplier' && doc && doc.purchaseId && !(S.purchases || []).some((p) => p.id === doc.purchaseId)) {
    return doc.note || 'الفاتورة المربوطة بيها اتشالت';
  }
  return '';
}

export function cashRowSheet(r, after) {
  if (!r) return;
  const doc = cashDoc(r);
  const meta = [
    { k: 'النوع', v: (r.dir === 'in' ? 'قبض (داخل)' : 'صرف (خارج)') + ' — ' + (CASH_KINDS[r.kind] || '') },
    { k: 'المبلغ', v: EGP(r.amount) },
    { k: 'التاريخ', v: fmtDate(r.date) + (String(r.date).includes('T12:00:00') ? '' : ' — ' + fmtTime(r.date)) },
    { k: 'البيان', v: r.label || '' },
  ];
  let source = 'حركة مسجلة في البرنامج';
  const facts = [];
  let openDoc = null;

  if (r.kind === 'manual' || r.kind === 'opening') {
    source = 'إيداع/سحب مسجل بإيدك';
    if (doc && doc.createdAt) facts.push('اتسجلت: ' + fmtDate(doc.createdAt) + ' — ' + fmtTime(doc.createdAt));
  } else if (r.kind === 'collect' && doc) {
    const c = customerById(doc.customerId);
    source = 'تحصيل من عميل — الحركة دي جاية من التحصيل نفسه';
    facts.push('العميل: ' + ((c && c.name) || 'عميل'));
    if (doc.method) facts.push('طريقة الدفع: ' + payTxt(doc.method));
    if (doc.note) facts.push('ملاحظة: ' + doc.note);
    if (doc.createdAt) facts.push('اتسجلت: ' + fmtDate(doc.createdAt) + ' — ' + fmtTime(doc.createdAt));
    openDoc = { label: 'افتح حساب العميل', run: () => { location.hash = '#/customers'; } };
  } else if (r.kind === 'supplier' && doc) {
    const sup = supplierById(doc.supplierId);
    source = 'دفعة لمورد — الحركة دي جاية من الدفعة نفسها';
    facts.push('المورد: ' + ((sup && sup.name) || 'مورد'));
    if (doc.method) facts.push('طريقة الدفع: ' + payTxt(doc.method));
    if (doc.note) facts.push('ملاحظة: ' + doc.note);
    if ((doc.allocations || []).length) facts.push('متخصصة على ' + doc.allocations.length + ' فاتورة شراء');
    if (doc.createdAt) facts.push('اتسجلت: ' + fmtDate(doc.createdAt) + ' — ' + fmtTime(doc.createdAt));
    const gone = doc.purchaseId && !(S.purchases || []).some((p) => p.id === doc.purchaseId);
    if (gone) facts.push('الفاتورة المربوطة بيها اتشالت — الدفعة فضلت لوحدها، ودي اللي مخليّة الخزينة ناقصة');
    openDoc = { label: 'افتح حساب المورد', run: () => { location.hash = '#/suppliers'; } };
  } else if (r.kind === 'expense' && doc) {
    source = 'مصروف — الحركة دي جاية من المصروف نفسه';
    facts.push('البند: ' + (doc.category || 'مصروف'));
    if (doc.note) facts.push('ملاحظة: ' + doc.note);
    if (doc.createdAt) facts.push('اتسجلت: ' + fmtDate(doc.createdAt) + ' — ' + fmtTime(doc.createdAt));
    openDoc = { label: 'افتح المصاريف', run: () => { location.hash = '#/expenses'; } };
  } else if (r.kind === 'sale' && doc) {
    source = 'بيعة — الحركة دي جاية من فاتورة البيع ' + (doc.number || '');
    facts.push('العميل: ' + (doc.customerName || 'عميل نقدي'));
    facts.push('الفاتورة: ' + (doc.number || ''));
    openDoc = { label: 'افتح الفاتورة', run: () => showInvoice(doc) };
  } else if (r.kind === 'purchase' && doc) {
    source = 'شراء — الحركة دي جاية من فاتورة الشراء ' + (doc.number || '');
    facts.push('المورد: ' + (doc.supplierName || ''));
    facts.push('الفاتورة: ' + (doc.number || ''));
    openDoc = { label: 'افتح فاتورة الشراء', run: () => showPurchase(doc, after) };
  } else if (r.kind === 'return' && doc) {
    source = 'مرتجع كاش — الحركة دي جاية من المرتجع ' + (doc.number || '');
    if (doc.customerName) facts.push('العميل: ' + doc.customerName);
    if (doc.invoiceNumber) facts.push('فاتورة: ' + doc.invoiceNumber);
    openDoc = { label: 'افتح المرتجع', run: () => showReturn(doc, after) };
  } else if (r.kind === 'cancel') {
    source = 'حركة عكسية — المستند ده ملغي';
  } else if (!doc) {
    source = 'مستند الحركة مش موجود';
  }

  const m = modal({
    title: 'حركة خزينة',
    body: `
      <div class="del-warn" style="margin-bottom:10px">
        ${meta.map((x) => `<div class="del-meta"><span>${esc(x.k)}</span><b>${esc(x.v)}</b></div>`).join('')}
      </div>
      <div class="s" style="color:var(--muted);font-size:12.5px;margin-bottom:8px">${esc(source)}</div>
      ${facts.length ? `<div class="del-facts">${facts.map((f) => `<div class="del-fact">${esc(f)}</div>`).join('')}</div>` : ''}
      ${(r.kind !== 'manual' && r.kind !== 'opening') ? '<div class="s" style="color:var(--muted);font-size:12px;margin-top:10px">الحركة دي مش متخزنة لوحدها — هي محسوبة من المستند اللي وراها. عشان تعدّلها أو تمسحها، لازم تتعدل من المستند نفسه، عشان الحسابات تفضل مطابقة.</div>' : ''}`,
    actions: (() => {
      const acts = [{ label: 'إغلاق', cls: 'btn-ghost' }];
      if (openDoc) acts.push({ label: openDoc.label, cls: 'btn-primary', onClick: () => { setTimeout(() => { m.close(); openDoc.run(); }, 60); } });
      if ((r.kind === 'manual' || r.kind === 'opening') && doc) {
        acts.push({ label: 'تعديل', cls: 'btn-ghost', onClick: () => { setTimeout(() => { m.close(); cashModal(r.dir, after, r.kind === 'opening' ? 'opening' : 'manual', doc); }, 60); } });
        acts.push({ label: 'مسح', cls: 'btn-danger', onClick: () => { setTimeout(async () => { m.close(); const ok = await runDelete('cash', doc.id); if (ok) after && after(); }, 60); } });
      }
      if (r.kind === 'collect' && doc) acts.push({ label: 'مسح التحصيل', cls: 'btn-danger', onClick: async () => { const ok = await purgePayment(doc.id); if (ok) { m.close(); after && after(); } return false; } });
      if (r.kind === 'supplier' && doc) acts.push({ label: 'مسح الدفعة', cls: 'btn-danger', onClick: async () => { const ok = await purgeSupplierPayment(doc.id); if (ok) { m.close(); after && after(); } return false; } });
      if (r.kind === 'expense' && doc) acts.push({ label: 'مسح المصروف', cls: 'btn-danger', onClick: async () => { const ok = await purgeExpense(doc.id); if (ok) { m.close(); after && after(); } return false; } });
      return acts;
    })(),
  });
  return m;
}
