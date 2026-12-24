// الموردين — اللي بنشتري منهم، ورصيد كل واحد
import { S, supplierById, supplierDebt, totalSupplierDebt, supplierPurchases, supplierPaymentsOf, purchaseRemaining, activeWarehouses, mainWarehouse } from '../state.js?v=1798146400';
import { add, update } from '../db.js?v=1798146400';
import { esc, EGP, num, toast, modal, fmtDate, fmtTime, confirmBox, dayKey } from '../util.js?v=1798146400';
import { delBtn } from '../purge.js?v=1798146400';
import { icon } from '../icons.js?v=1798146400';
import { logEvent } from '../audit.js?v=1798146400';
import { whatsappPreview, money, businessName, dateTimeText } from '../messages.js?v=1798146400';
import { showPurchase, startPurchase } from './purchases.js?v=1798146400';

export const SUP_TYPES = [
  { id: 'beekeeper', label: 'نحّال' },
  { id: 'trader', label: 'تاجر عسل' },
  { id: 'supplies', label: 'محل مستلزمات' },
  { id: 'other', label: 'تاني' },
];
export const supTypeLabel = (id) => (SUP_TYPES.find((t) => t.id === id) || {}).label || '';
let supFilter = 'all';

export function render(el) {
  const all = (S.suppliers || []).slice().sort((a, b) => supplierDebt(b.id) - supplierDebt(a.id));
  const sups = supFilter === 'all' ? all : all.filter((s) => (s.type || 'other') === supFilter);
  const total = totalSupplierDebt();
  el.innerHTML = `
    <div class="stats" style="margin-bottom:12px">
      <div class="stat danger"><div class="k">عليك للموردين</div><div class="v">${EGP(total)}</div></div>
      <div class="stat"><div class="k">عدد الموردين</div><div class="v">${all.length}</div></div>
    </div>
    <div class="seg" id="supSeg" style="margin-bottom:12px">
      <button data-f="all" class="${supFilter === 'all' ? 'on' : ''}">الكل</button>
      ${SUP_TYPES.map((t) => `<button data-f="${t.id}" class="${supFilter === t.id ? 'on' : ''}">${t.label}</button>`).join('')}
    </div>
    <div class="row" style="gap:8px;margin-bottom:12px">
      <button class="btn btn-primary" id="addSup" style="flex:1">+ مورد جديد</button>
      <button class="btn btn-ghost" id="newPur" style="flex:1">${icon('arrowIn', 'ic-sm')} فاتورة شراء</button>
    </div>
    <div class="list">
      ${sups.map((s) => {
        const d = supplierDebt(s.id);
        const cnt = supplierPurchases(s.id).length;
        return `<div class="list-row" data-sid="${s.id}" style="cursor:pointer">
          <span class="ico-box">${icon('user')}</span>
          <span class="grow">
            <span class="t">${esc(s.name)}</span>
            <span class="s">${supTypeLabel(s.type) ? supTypeLabel(s.type) + ' • ' : ''}${s.phone ? esc(s.phone) + ' • ' : ''}${cnt === 0 ? 'مفيش مشتريات' : cnt === 1 ? 'فاتورة شراء واحدة' : cnt + ' فواتير شراء'}${d < 0 ? ' • ليه عندك ' + EGP(Math.abs(d)) : ''}</span>
          </span>
          <span class="end" style="color:${d > 0 ? '#C0392B' : d < 0 ? '#1F7A4D' : 'var(--muted)'}">${d > 0 ? EGP(d) : d < 0 ? '−' + EGP(Math.abs(d)) : '0 ج'}</span>
        </div>`;
      }).join('')}
    </div>
    ${sups.length === 0 ? '<div class="empty">مفيش موردين لسه — ضيف مورد أو سجل فاتورة شراء</div>' : ''}
    <div style="height:20px"></div>
  `;
  el.querySelectorAll('#supSeg button').forEach((b) => {
    b.onclick = () => { supFilter = b.dataset.f; render(el); };
  });
  el.querySelector('#addSup').onclick = () => supplierModal(() => render(el));
  el.querySelector('#newPur').onclick = () => { location.hash = '#/purchases/new'; };
  el.querySelectorAll('[data-sid]').forEach((row) => {
    row.onclick = () => supplierPage(row.dataset.sid, () => render(el));
  });
}

export function supplierModal(after, existing) {
  const s = existing || {};
  const m = modal({
    title: existing ? 'تعديل مورد' : 'مورد جديد',
    body: `
      <label class="field"><span>الاسم</span><input class="input" id="sName" value="${esc(s.name || '')}" placeholder="اسم المورد" /></label>
      <label class="field"><span>التليفون (اختياري)</span><input class="input" id="sPhone" inputmode="tel" value="${esc(s.phone || '')}" placeholder="01…" /></label>
      <label class="field"><span>نوع المورد</span>
        <select class="input" id="sType">
          ${SUP_TYPES.map((t) => `<option value="${t.id}" ${(s.type || 'trader') === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>رصيد افتتاحي (عليه كام)</span><input class="input" id="sOpen" inputmode="decimal" value="${s.openingBalance ? s.openingBalance : ''}" placeholder="0" /></label>
      <label class="field"><span>ملاحظات</span><input class="input" id="sNote" value="${esc(s.note || '')}" placeholder="اختياري" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#sName').value.trim();
          if (!name) { toast('اكتب اسم المورد', 'err'); return false; }
          const data = {
            name,
            phone: m.el.querySelector('#sPhone').value.trim(),
            openingBalance: num(m.el.querySelector('#sOpen').value),
            type: m.el.querySelector('#sType').value,
            note: m.el.querySelector('#sNote').value.trim(),
            active: true,
          };
          if (existing) await update('suppliers', existing.id, data);
          else await add('suppliers', { ...data, createdAt: new Date().toISOString() });
          logEvent(existing ? 'supplier_edit' : 'supplier_new', name, '');
          toast('اتحفظ', 'ok');
          after && after();
        },
      },
    ],
  });
  return m;
}

/* كشف حساب المورد */
export function supplierPage(sid, after) {
  const s = supplierById(sid);
  if (!s) return;
  const debt = supplierDebt(sid);
  const purs = supplierPurchases(sid).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  const pays = supplierPaymentsOf(sid).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  const events = [
    ...purs.map((p) => ({ date: p.date, kind: 'pur', p, amount: p.canceled ? 0 : num(p.total) })),
    ...pays.map((p) => ({ date: p.date, kind: 'pay', p, amount: -num(p.amount) })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  let run = num(s.openingBalance);
  const rows = events.map((e) => {
    run += e.amount;
    if (e.kind === 'pur') {
      return `<div class="list-row" data-pur="${e.p.id}" style="cursor:pointer">
        <span class="grow"><span class="t">شراء ${esc(e.p.number || '')}${e.p.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span>
          <span class="s">${fmtDate(e.date)} • ${e.p.payment === 'credit' ? 'آجل' : 'كاش'}${purchaseRemaining(e.p) > 0 ? ' • باقي ' + EGP(purchaseRemaining(e.p)) : ''}</span></span>
        <span class="end" style="${e.p.canceled ? 'text-decoration:line-through;color:var(--muted)' : 'color:#C0392B'}">+${EGP(num(e.p.total))}</span>
      </div>`;
    }
    return `<div class="list-row">
      <span class="grow"><span class="t">دفعة</span><span class="s">${fmtDate(e.date)} ${fmtTime(e.date)}${e.p.note ? ' • ' + esc(e.p.note) : ''}</span></span>
      <span class="end" style="color:#1F7A4D">−${EGP(num(e.p.amount))}</span>
      ${delBtn('supplierPayment', e.p.id, true)}
    </div>`;
  }).reverse().join('');

  const stmtText = () => {
    const lines = [
      'كشف حساب — ' + s.name,
      'التاريخ: ' + dateTimeText(new Date()),
      num(s.openingBalance) ? 'رصيد افتتاحي: ' + money(num(s.openingBalance)) : '',
      ...purs.filter((p) => !p.canceled).map((p) => 'شراء ' + (p.number || '') + ' — ' + fmtDate(p.date) + ': ' + money(num(p.total))),
      ...pays.map((p) => 'دفعة ' + fmtDate(p.date) + ': ' + money(num(p.amount))),
      'الباقي عليك: ' + money(Math.max(0, debt)),
      businessName(),
    ].filter(Boolean);
    return lines.join('\n');
  };

  const m = modal({
    title: s.name,
    body: `
      <div class="stats" style="margin-bottom:12px">
        <div class="stat ${debt > 0 ? 'danger' : 'ok'}"><div class="k">${debt < 0 ? 'ليه عندك' : 'الباقي عليه'}</div><div class="v">${EGP(Math.abs(debt))}</div></div>
        <div class="stat"><div class="k">فواتير الشراء</div><div class="v">${purs.length}</div></div>
      </div>
      <div class="s" style="color:var(--muted);margin:-4px 0 8px">${[supTypeLabel(s.type), s.phone, s.note].filter(Boolean).map((x) => esc(x)).join(' • ')}</div>
      <div class="row" style="gap:8px;margin-bottom:8px">
        <button class="btn btn-ok btn-sm" id="payBtn" style="flex:1">${icon('money', 'ic-sm')} دفعة للمورد</button>
        <button class="btn btn-ghost btn-sm" id="purBtn" style="flex:1">${icon('arrowIn', 'ic-sm')} فاتورة شراء</button>
      </div>
      <div class="row" style="gap:8px;margin-bottom:12px">
        <button class="btn btn-ghost btn-sm" id="waBtn" style="flex:1">${icon('chat', 'ic-sm')} ابعت كشف الحساب</button>
        <button class="btn btn-ghost btn-sm" id="editBtn" style="flex:1">${icon('edit', 'ic-sm')} تعديل البيانات</button>
      </div>
      <div class="sec-title" style="margin:8px 2px"><h2 style="font-size:16px">كشف الحساب</h2></div>
      ${num(s.openingBalance) ? `<div class="list-row" style="margin-bottom:6px"><span class="grow"><span class="t">رصيد افتتاحي</span></span><span class="end">${EGP(num(s.openingBalance))}</span></div>` : ''}
      ${rows || '<div class="empty">مفيش حركات</div>'}
    `,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });

  m.el.querySelector('#payBtn').onclick = () => {
    m.close();
    supplierPaymentModal(s, () => { after && after(); supplierPage(sid, after); });
  };
  m.el.querySelector('#purBtn').onclick = () => {
    m.close();
    startPurchase(sid);
  };
  m.el.querySelector('#waBtn').onclick = () => {
    whatsappPreview('كشف حساب مورد — ' + s.name, stmtText(), s.phone);
  };
  m.el.querySelector('#editBtn').onclick = () => {
    m.close();
    supplierModal(() => { after && after(); supplierPage(sid, after); }, s);
  };
  m.el.querySelectorAll('[data-pur]').forEach((row) => {
    row.onclick = () => {
      const p = (S.purchases || []).find((x) => x.id === row.dataset.pur);
      if (p) { m.close(); showPurchase(p, () => supplierPage(sid, after)); }
    };
  });
}

export function supplierPaymentModal(sup, after) {
  const debt = supplierDebt(sup.id);
  const m = modal({
    title: 'دفعة لمورد — ' + sup.name,
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:10px">الباقي عليه: <b>${EGP(Math.max(0, debt))}</b></div>
      <label class="field"><span>المبلغ</span><input class="input" id="spAmt" inputmode="decimal" value="${debt > 0 ? debt : ''}" placeholder="0" style="font-size:20px;font-weight:800;text-align:center" /></label>
      <label class="field"><span>التاريخ</span><input class="input" id="spDate" type="date" value="${dayKey(new Date())}" /></label>
      <label class="field"><span>ملاحظة</span><input class="input" id="spNote" placeholder="اختياري" /></label>
      <div class="s" style="color:var(--muted);font-size:12px">المبلغ ده هيخرج من الخزينة.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'تسجيل الدفعة', cls: 'btn-ok', onClick: async () => {
          const amount = num(m.el.querySelector('#spAmt').value);
          if (amount <= 0) { toast('اكتب مبلغ', 'err'); return false; }
          await add('supplierPayments', {
            supplierId: sup.id,
            amount,
            date: (m.el.querySelector('#spDate').value || dayKey(new Date())) + 'T12:00:00',
            note: m.el.querySelector('#spNote').value.trim(),
            createdAt: new Date().toISOString(),
          });
          logEvent('supplier_payment', sup.name, amount + ' ج');
          toast('اتسجلت الدفعة', 'ok');
          after && after();
        },
      },
    ],
  });
  return m;
}
