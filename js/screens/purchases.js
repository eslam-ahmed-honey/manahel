// المشتريات — فواتير الشراء من الموردين
import { S, activeItems, activeWarehouses, mainWarehouse, itemById, supplierById, supplierDebt, supplierPurchases, nextPurchaseNumber, purchaseRemaining, stockOf, costPerUnitOf, allocatedToPurchase, nextSupplierReturnNumber, supplierReturnsOf, supplierReturnedQty, purchaseReturnedTotal } from '../state.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, toast, dayKey, fmtDateShort, fmtDate, fmtTime, uid, modal, confirmBox, unitOptionsHtml, resolveUnit } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { delBtn, runDelete, selBox, selBar, bindSelection, recomputeCost } from '../purge.js?v=1798158000';
import { logEvent } from '../audit.js?v=1798158000';
import { itemSearch } from '../itemPick.js?v=1798158000';
import { setDirty, clearDirty } from '../nav.js?v=1798158000';

const sel = new Set();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

let draft = null;

export function startPurchase(supplierId) {
  draft = {
    supplierId: supplierId || '',
    rows: [],
    discount: 0,
    payment: 'cash',
    paid: '',
    warehouseId: mainWarehouse().id,
    note: '',
    supplierInvNo: '',
    supplierInvDate: '',
  };
  if (location.hash === '#/purchases/new') window.appGo && window.appGo('purchases/new');
  else location.hash = '#/purchases/new';
}

/* تعديل فاتورة شراء محفوظة — نفس شاشة الإدخال محمّلة بالبنود القديمة */
export function startEditPurchase(p) {
  if (!p) return;
  if (p.canceled) { toast('الفاتورة ملغية — مينفعش تتعدل', 'err'); return; }
  draft = {
    editId: p.id,
    editNumber: p.number || '',
    supplierId: p.supplierId || '',
    rows: (p.lines || []).map((l) => newRow({ itemId: l.itemId, qty: l.qty, unitCost: l.unitCost })),
    discount: num(p.discount),
    payment: p.payment === 'credit' ? 'credit' : 'cash',
    paid: p.payment === 'credit' ? (num(p.paidAmount) ? String(num(p.paidAmount)) : '') : '',
    warehouseId: p.warehouseId || mainWarehouse().id,
    note: p.note || '',
    date: p.date,
    supplierInvNo: p.supplierInvNo || '',
    supplierInvDate: p.supplierInvDate || '',
  };
  if (location.hash === '#/purchases/new') { if (window.appGo) window.appGo('purchases/new'); }
  else location.hash = '#/purchases/new';
}

function ensureDraft() {
  if (!draft) draft = { supplierId: '', rows: [], discount: 0, payment: 'cash', paid: '', warehouseId: mainWarehouse().id, note: '', supplierInvNo: '', supplierInvDate: '' };
  return draft;
}

export function render(el, param) {
  if (param === 'new') { renderForm(el); return; }
  renderList(el);
}

/* ---------- أرشيف فواتير الشراء ---------- */
function renderList(el) {
  const rows = (S.purchases || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  const active = rows.filter((p) => !p.canceled);
  const total = active.reduce((a, p) => a + num(p.total), 0);
  const owed = active.reduce((a, p) => a + purchaseRemaining(p), 0);

  el.innerHTML = `
    <div class="stats" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">إجمالي المشتريات</div><div class="v">${EGP(total)}</div></div>
      <div class="stat danger"><div class="k">باقي عليك</div><div class="v">${EGP(owed)}</div></div>
    </div>
    <button class="btn btn-primary btn-block" id="newPur" style="margin-bottom:12px">+ فاتورة شراء جديدة</button>
    ${selBar(rows.filter((p) => sel.has(p.id)).length, rows.filter((p) => sel.has(p.id)).reduce((a, p) => a + num(p.total), 0))}
    ${rows.length ? `<div class="list">${rows.map((p) => `
      <div class="list-row" data-pur="${p.id}" style="cursor:pointer">
        ${selBox(p.id, sel.has(p.id))}
        <span class="ico-box">${icon('arrowIn')}</span>
        <span class="grow">
          <span class="t">${esc(p.number || '')}${p.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}${p.editedAt && !p.canceled ? ' <span class="badge" style="font-size:10px;background:var(--honey-soft);color:var(--honey)">معدّلة</span>' : ''}</span>
          <span class="s">${fmtDateShort(p.date)} • ${esc(p.supplierName || 'مورد')} • ${p.payment === 'credit' ? 'آجل' : 'كاش'}${purchaseRemaining(p) > 0 ? ' • باقي ' + EGP(purchaseRemaining(p)) : ''}</span>
        </span>
        <span class="end" style="${p.canceled ? 'text-decoration:line-through;color:var(--muted)' : ''}">${EGP(p.total)}</span>
        ${delBtn('purchase', p.id, true)}
      </div>`).join('')}</div>` : '<div class="empty">مفيش فواتير شراء — اضغط «فاتورة شراء جديدة»</div>'}
    <div style="height:20px"></div>
  `;
  el.querySelector('#newPur').onclick = () => startPurchase();
  el.querySelectorAll('[data-pur]').forEach((row) => {
    row.onclick = () => {
      const p = (S.purchases || []).find((x) => x.id === row.dataset.pur);
      if (p) showPurchase(p, () => render(el));
    };
  });
  bindSelection(el, sel, {
    kind: 'purchase',
    allIds: () => rows.map((p) => p.id),
    docsOf: (ids) => ids.map((id) => (S.purchases || []).find((x) => x.id === id)).filter(Boolean),
    rerender: () => render(el),
  });
}

/* نافذة صنف جديد من جوه الفاتورة — الصنف يتضاف للمخزن وينزل سطره في الفاتورة */
function newItemModal(after, pre) {
  const m = modal({
    title: 'صنف جديد',
    body: `
      <label class="field"><span>اسم الصنف</span><input class="input" id="niName" placeholder="مثلاً: جينسنج — جرام" /></label>
      <div class="grid2">
        <label class="field"><span>الوحدة</span><select class="input" id="niUnit">${unitOptionsHtml('كيلو')}</select></label>
        <label class="field"><span>سعر الشراء للوحدة</span><input class="input" id="niCost" inputmode="decimal" value="${pre && pre.cost ? pre.cost : ''}" placeholder="0" /></label>
      </div>
      <div class="grid2">
        <label class="field"><span>الكمية</span><input class="input" id="niQty" inputmode="decimal" value="${pre && pre.qty ? pre.qty : 1}" /></label>
        <label class="field"><span>حد التنبيه (اختياري)</span><input class="input" id="niMin" inputmode="decimal" placeholder="اختياري" /></label>
      </div>
      <div class="s" style="font-size:12px;color:var(--muted)">الصنف هيتضاف للمخزن وينزل سطره في الفاتورة على طول.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'ضيف للفاتورة', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#niName').value.trim();
          if (!name) { toast('اكتب اسم الصنف', 'err'); return false; }
          const unitPick = resolveUnit(m.el.querySelector('#niUnit').value, '');
          const cost = num(m.el.querySelector('#niCost').value);
          const qty = num(m.el.querySelector('#niQty').value);
          if (!(qty > 0)) { toast('اكتب الكمية', 'err'); return false; }
          const minRaw = m.el.querySelector('#niMin').value.trim();
          const data = {
            name,
            type: '',
            ...unitPick,
            costPerUnit: cost > 0 ? cost : null,
            costPerKg: (unitPick.weightKg && cost > 0) ? Math.round((cost / unitPick.weightKg) * 10000) / 10000 : null,
            minStock: minRaw === '' ? 0 : num(minRaw),
            wholesalePrice: 0,
            retailPrice: 0,
            active: true,
          };
          const newId = await add('items', data);
          toast('اتضاف الصنف: ' + name, 'ok');
          after(newId, data, qty, cost);
        }
      },
    ],
  });
}

/* ---------- فاتورة شراء جديدة: جدول بنود قابل للتعديل ---------- */
function newRow(pre) {
  return { key: uid('row'), itemId: (pre && pre.itemId) || '', qty: pre && pre.qty != null ? String(pre.qty) : '', unitCost: pre && pre.unitCost != null ? String(pre.unitCost) : '' };
}

/* آخر سعر اشترى بيه الصنف ده (من غير الفاتورة اللي بتتعدل) */
function lastPurchaseCost(itemId, excludeId) {
  let best = null;
  for (const p of S.purchases || []) {
    if (p.canceled || p.id === excludeId) continue;
    for (const l of p.lines || []) {
      if (l.itemId !== itemId) continue;
      const t = new Date(p.date).getTime() || 0;
      if (!best || t > best.t) best = { t, cost: num(l.unitCost) };
    }
  }
  return best ? best.cost : null;
}

function renderForm(el) {
  const d = ensureDraft();
  if (!d.rows.length) d.rows.push(newRow());
  const items = activeItems();
  const whs = activeWarehouses();
  const sups = (S.suppliers || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const rowHtml = (r, i) => {
    const sel = r.itemId ? itemById(r.itemId) : null;
    return `
    <div class="pur-row" data-row="${i}">
      <div class="c-item"><span class="pur-lb">الصنف</span>
        <div class="ipick">
          <input class="input" data-f="search" placeholder="اكتب اسم الصنف…" autocomplete="off" value="${sel ? esc(sel.name) : ''}" />
          <div class="ipick-box" hidden></div>
        </div>
        <div class="ipick-hint">${sel ? 'رصيد ' + qtyTxt(stockOf(sel.id)) + (sel.unitLabel ? ' ' + esc(sel.unitLabel) : '') : ''}</div>
      </div>
      <label><span class="pur-lb">الكمية</span><input class="input" data-f="qty" inputmode="decimal" value="${esc(r.qty)}" placeholder="0" /></label>
      <label><span class="pur-lb">سعر الوحدة</span><input class="input" data-f="cost" inputmode="decimal" value="${esc(r.unitCost)}" placeholder="0" />
        <div class="price-alert" data-alert="${i}" hidden></div></label>
      <div class="c-tot"><span class="pur-lb">الإجمالي</span><b class="pur-line-tot" data-tot="${i}">0 ج</b></div>
      <button class="line-del" data-delrow="${i}" aria-label="مسح السطر">${icon('trash', 'ic-sm')}</button>
    </div>`; };

  el.innerHTML = `
    <div class="hub-back">
      <button id="backPur">‹ المشتريات</button>
      <h2>${d.editId ? 'تعديل ' + esc(d.editNumber || 'فاتورة شراء') : 'فاتورة شراء'}</h2>
    </div>
    ${d.editId ? `<div class="pur-edit-note">بتعدّل فاتورة محفوظة — المخزون ورصيد المورد هيتظبطوا على الفرق بس.</div>` : ''}

    <label class="field"><span>المورد</span>
      <select class="input" id="pSup">
        <option value="">— اختار مورد —</option>
        ${sups.map((s) => `<option value="${s.id}" ${s.id === d.supplierId ? 'selected' : ''}>${esc(s.name)}${s.phone ? ' — ' + esc(s.phone) : ''}</option>`).join('')}
        <option value="__new">+ مورد جديد</option>
      </select>
    </label>

    <div class="grid2">
      <label class="field"><span>رقم فاتورة المورد (اختياري)</span><input class="input" id="pSupInvNo" value="${esc(d.supplierInvNo || '')}" placeholder="مثلاً 4521" /></label>
      <label class="field"><span>تاريخ فاتورة المورد (اختياري)</span><input class="input" id="pSupInvDate" type="date" value="${esc(d.supplierInvDate || '')}" /></label>
    </div>

    <div class="pur-head"><span>الصنف</span><span>الكمية</span><span>سعر الوحدة</span><span>الإجمالي</span><span></span></div>
    <div id="purRows">${d.rows.map(rowHtml).join('')}</div>

    <div class="row" style="gap:8px;margin:10px 0 14px">
      <button class="btn btn-ghost" id="addRow" style="flex:1">+ إضافة سطر</button>
      <button class="btn btn-ghost" id="pNewItem" style="flex:1">+ صنف جديد</button>
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="pur-tot">
        <div class="pur-tline"><span>إجمالي الأصناف</span><b id="pSub">0 ج</b></div>
        <label class="pur-tfield"><span>خصم</span><input class="input" id="pDisc" inputmode="decimal" value="${d.discount ? esc(d.discount) : ''}" placeholder="0" /></label>
        <div class="pur-tline"><span>بعد الخصم</span><b class="pur-big" id="pTot">0 ج</b></div>
        <div class="pur-tfield"><span>طريقة الدفع</span>
          <div class="seg" id="pPaySeg">
            <button data-pay="cash" class="${d.payment !== 'credit' ? 'on' : ''}">كاش</button>
            <button data-pay="credit" class="${d.payment === 'credit' ? 'on' : ''}">آجل</button>
          </div>
        </div>
        <label class="pur-tfield" id="pPaidField" ${d.payment === 'credit' ? '' : 'hidden'}><span>المدفوع الآن</span><input class="input" id="pPaid" inputmode="decimal" value="${esc(d.paid || '')}" placeholder="0" /></label>
        <div class="pur-tline"><span>المتبقي</span><b class="pur-big" id="pLeft">0 ج</b></div>
      </div>
    </div>

    <div class="grid2">
      <label class="field"><span>المخزن</span>
        <select class="input" id="pWh">
          ${whs.map((w) => `<option value="${w.id}" ${w.id === d.warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="pNote" value="${esc(d.note || '')}" placeholder="أي ملاحظة" /></label>
    </div>

    <div class="pur-sum" id="pSum">لسه مفيش أصناف</div>
    <button class="btn btn-primary btn-xl btn-block" id="savePur">${d.editId ? 'حفظ التعديلات' : 'حفظ فاتورة الشراء'}</button>
    <div style="height:24px"></div>
  `;

  const rowsEl = el.querySelector('#purRows');
  const subEl = el.querySelector('#pSub');
  const totEl = el.querySelector('#pTot');
  const leftEl = el.querySelector('#pLeft');
  const sumEl = el.querySelector('#pSum');
  const discEl = el.querySelector('#pDisc');
  const paidEl = el.querySelector('#pPaid');

  const recalc = () => {
    let sub = 0;
    d.rows.forEach((r, i) => {
      const t = r.itemId ? r2(num(r.qty) * num(r.unitCost)) : 0;
      sub += t;
      const cell = rowsEl.querySelector('[data-tot="' + i + '"]');
      if (cell) cell.textContent = EGP(t);
    });
    const disc = Math.min(sub, num(discEl.value));
    const tot = Math.max(0, r2(sub - disc));
    const paidNow = d.payment === 'credit' ? Math.min(tot, num(paidEl ? paidEl.value : d.paid)) : tot;
    subEl.textContent = EGP(r2(sub));
    totEl.textContent = EGP(tot);
    leftEl.textContent = EGP(r2(tot - paidNow));
    const n = d.rows.filter((r) => r.itemId && num(r.qty) > 0).length;
    sumEl.textContent = n ? (n + (n === 1 ? ' صنف' : ' أصناف') + ' — الإجمالي ' + EGP(tot)) : 'لسه مفيش أصناف';
    // تنبيه السعر: أعلى من آخر شراء أو من متوسط التكلفة
    d.rows.forEach((r, i) => {
      const al = rowsEl.querySelector('[data-alert="' + i + '"]');
      if (!al) return;
      const it = r.itemId ? itemById(r.itemId) : null;
      const nowCost = num(r.unitCost);
      if (!it || !(nowCost > 0)) { al.hidden = true; al.textContent = ''; return; }
      const last = lastPurchaseCost(r.itemId, d.editId);
      const avgRaw = costPerUnitOf(it);
      const avg = (avgRaw === null || avgRaw === undefined || avgRaw === '') ? null : num(avgRaw);
      const ref = last !== null ? last : avg;
      if (ref !== null && nowCost > ref + 0.004) {
        al.hidden = false;
        al.textContent = (last !== null ? 'آخر مرة اشتريت بـ' : 'متوسط التكلفة ') + EGP(ref) + ' — النهاردة ' + EGP(nowCost);
      } else { al.hidden = true; al.textContent = ''; }
    });
  };

  rowsEl.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (f !== 'qty' && f !== 'cost') return;
    const rowEl = e.target.closest('[data-row]');
    const r = d.rows[Number(rowEl.dataset.row)];
    if (!r) return;
    if (f === 'qty') r.qty = e.target.value;
    if (f === 'cost') r.unitCost = e.target.value;
    recalc();
  });

  rowsEl.querySelectorAll('.pur-row').forEach((rowEl) => {
    const idx = Number(rowEl.dataset.row);
    const r = d.rows[idx];
    const inp = rowEl.querySelector('[data-f="search"]');
    const box = rowEl.querySelector('.ipick-box');
    const hint = rowEl.querySelector('.ipick-hint');
    const setHint = (it) => { if (hint) hint.textContent = it ? ('رصيد ' + qtyTxt(stockOf(it.id)) + (it.unitLabel ? ' ' + esc(it.unitLabel) : '')) : ''; };
    itemSearch({
      input: inp,
      box,
      items,
      meta: (it) => 'رصيد ' + qtyTxt(stockOf(it.id)) + (it.unitLabel ? ' • ' + it.unitLabel : ''),
      onPick: (it) => {
        const dup = d.rows.findIndex((x, j) => j !== idx && x.itemId === it.id);
        if (dup > -1) { toast('الصنف ده موجود في سطر تاني', 'err'); r.itemId = ''; inp.value = ''; setHint(null); recalc(); return; }
        r.itemId = it.id;
        inp.value = it.name;
        setHint(it);
        const costInp = rowEl.querySelector('[data-f="cost"]');
        if (!String(r.unitCost || '').trim()) {
          const cpu = costPerUnitOf(it);
          if (cpu !== null && cpu !== undefined && cpu !== '') { r.unitCost = String(cpu); costInp.value = String(cpu); }
        }
        const qtyInp = rowEl.querySelector('[data-f="qty"]');
        if (!String(r.qty || '').trim()) { r.qty = '1'; qtyInp.value = '1'; }
        recalc();
      },
      onNew: () => el.querySelector('#pNewItem').click(),
    });
    inp.addEventListener('input', () => {
      if (inp.value.trim()) return;
      r.itemId = '';
      setHint(null);
      recalc();
    });
  });

  rowsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-delrow]');
    if (!b) return;
    e.preventDefault();
    const supVal = el.querySelector('#pSup').value;
    if (supVal && supVal !== '__new') d.supplierId = supVal;
    d.rows.splice(Number(b.dataset.delrow), 1);
    if (!d.rows.length) d.rows.push(newRow());
    render(el, 'new');
  });

  el.querySelector('#addRow').onclick = () => {
    const supVal = el.querySelector('#pSup').value;
    if (supVal && supVal !== '__new') d.supplierId = supVal;
    d.rows.push(newRow());
    render(el, 'new');
  };

  el.querySelector('#pNewItem').onclick = () => {
    const supVal = el.querySelector('#pSup').value;
    if (supVal && supVal !== '__new') d.supplierId = supVal;
    const last = [...d.rows].reverse().find((r) => r.qty);
    newItemModal(async (newId, data, qty, cost) => {
      d.rows.push(newRow({ itemId: newId, qty, unitCost: cost }));
      render(el, 'new');
    }, { qty: last ? last.qty : 1, cost: '' });
  };

  discEl.oninput = () => { d.discount = num(discEl.value); recalc(); };
  el.querySelector('#pWh').onchange = () => { d.warehouseId = el.querySelector('#pWh').value; };
  el.querySelector('#pNote').oninput = () => { d.note = el.querySelector('#pNote').value; };
  const invNoEl = el.querySelector('#pSupInvNo');
  if (invNoEl) invNoEl.oninput = () => { d.supplierInvNo = invNoEl.value; };
  const invDateEl = el.querySelector('#pSupInvDate');
  if (invDateEl) invDateEl.onchange = () => { d.supplierInvDate = invDateEl.value; };
  if (paidEl) paidEl.oninput = () => { d.paid = paidEl.value; recalc(); };

  const supSel = el.querySelector('#pSup');
  supSel.onchange = () => {
    if (supSel.value === '__new') {
      import('./suppliers.js?v=1798158000').then(({ supplierModal }) => {
        supplierModal(() => { render(el, 'new'); });
      });
      supSel.value = d.supplierId || '';
      return;
    }
    d.supplierId = supSel.value;
  };

  el.querySelectorAll('#pPaySeg button').forEach((b) => {
    b.onclick = () => {
      d.payment = b.dataset.pay;
      el.querySelectorAll('#pPaySeg button').forEach((x) => x.classList.toggle('on', x === b));
      el.querySelector('#pPaidField').hidden = d.payment !== 'credit';
      recalc();
    };
  });

  el.querySelector('#backPur').onclick = () => {
    if (window.__manahelGoBack) window.__manahelGoBack();
    else { draft = null; location.hash = '#/purchases'; }
  };
  el.querySelector('#savePur').onclick = () => savePurchase(el);
  recalc();
  // حماية: فيه تعديلات مش محفوظة؟
  setDirty(() => {
    const dd = draft;
    if (!dd) return false;
    if (dd.editId) return true;
    if (dd.supplierId || num(dd.discount) > 0 || String(dd.note || '').trim() || String(dd.supplierInvNo || '').trim() || dd.supplierInvDate) return true;
    return (dd.rows || []).some((r) => r.itemId || num(r.qty) > 0 || num(r.unitCost) > 0);
  }, () => { draft = null; });
}

async function savePurchase(el) {
  const d = ensureDraft();
  // اقرأ اللي على الشاشة قبل الحفظ (المورد والخصم والدفعة والملاحظة)
  const dom = (sel) => el.querySelector(sel);
  const supEl = dom('#pSup'); if (supEl && supEl.value && supEl.value !== '__new') d.supplierId = supEl.value;
  const discEl = dom('#pDisc'); if (discEl) d.discount = num(discEl.value);
  const paidEl = dom('#pPaid'); if (paidEl) d.paid = paidEl.value;
  const whEl = dom('#pWh'); if (whEl) d.warehouseId = whEl.value;
  const noteEl = dom('#pNote'); if (noteEl) d.note = noteEl.value;
  const invNoEl = dom('#pSupInvNo'); if (invNoEl) d.supplierInvNo = invNoEl.value;
  const invDateEl = dom('#pSupInvDate'); if (invDateEl) d.supplierInvDate = invDateEl.value;
  if (!d.supplierId) { toast('اختار المورد', 'err'); return; }
  const usable = d.rows.filter((r) => r.itemId && num(r.qty) > 0);
  if (!usable.length) { toast('ضيف صنف واحد على الأقل', 'err'); return; }
  const sup = supplierById(d.supplierId);
  const lines = usable.map((r) => {
    const it = itemById(r.itemId);
    return {
      itemId: r.itemId,
      name: (it && it.name) || '',
      qty: r3(num(r.qty)),
      unitCost: r2(num(r.unitCost)),
      total: r2(num(r.qty) * num(r.unitCost)),
      unitLabel: (it && it.unitLabel) || '',
      weightKg: num(it && it.weightKg),
    };
  });
  const subtotal = r2(lines.reduce((a, l) => a + l.total, 0));
  const discount = Math.min(subtotal, num(d.discount));
  const total = r2(subtotal - discount);
  const paidAmount = d.payment === 'credit' ? Math.min(total, num(d.paid)) : total;
  const warehouseId = d.warehouseId || mainWarehouse().id;
  const id = uid('pur');
  const now = new Date().toISOString();
  const btn = el.querySelector('#savePur');

  if (d.editId) {
    await applyPurchaseEdit(el, d, {
      lines,
      subtotal,
      discount,
      total,
      paidAmount,
      warehouseId,
      supplierId: d.supplierId,
      supplierName: sup ? sup.name : '',
      payment: d.payment === 'credit' ? 'credit' : 'cash',
      note: (d.note || '').trim(),
      supplierInvNo: (d.supplierInvNo || '').trim(),
      supplierInvDate: d.supplierInvDate || '',
    }, btn);
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }

  // متوسط التكلفة بيتحسب على الرصيد الحالي قبل إضافة الكمية الجديدة
  const before = lines.map((l) => ({ itemId: l.itemId, qty: stockOf(l.itemId), oldCost: costPerUnitOf(itemById(l.itemId)) }));

  try {
    await add('purchases', {
      id,
      number: nextPurchaseNumber(),
      date: now,
      supplierId: d.supplierId,
      supplierName: sup ? sup.name : '',
      lines,
      subtotal,
      discount,
      total,
      payment: d.payment === 'credit' ? 'credit' : 'cash',
      paidAmount,
      warehouseId,
      note: (d.note || '').trim(),
      supplierInvNo: (d.supplierInvNo || '').trim(),
      supplierInvDate: d.supplierInvDate || '',
      createdAt: now,
    });
    for (const l of lines) {
      await add('movements', {
        id: 'mvp-' + id + '-' + l.itemId,
        itemId: l.itemId,
        warehouseId,
        dir: 'in',
        reason: 'purchase',
        qty: l.qty,
        unitCost: l.unitCost,
        date: now,
        refType: 'purchase',
        refId: id,
        note: 'شراء',
      });
    }
    // تحديث تكلفة الصنف بمتوسط مرجّح
    for (const l of lines) {
      const b = before.find((x) => x.itemId === l.itemId);
      const it = itemById(l.itemId);
      if (!it) continue;
      const oldQty = b && b.qty > 0 ? b.qty : 0;
      const oldCost = b && b.oldCost !== null ? b.oldCost : l.unitCost;
      const newCost = oldQty > 0 ? (oldQty * oldCost + l.qty * l.unitCost) / (oldQty + l.qty) : l.unitCost;
      const patch = { costPerUnit: r2(newCost) };
      const w = num(it.weightKg);
      if (w > 0) patch.costPerKg = r2(newCost / w);
      await update('items', it.id, patch);
    }
    draft = null;
    clearDirty();
    logEvent('purchase_new', 'شراء', (sup ? sup.name : '') + ' — ' + total + ' ج');
    toast('اتحفظت فاتورة الشراء', 'ok');
    location.hash = '#/purchases';
  } catch (e) {
    console.error(e);
    toast('مش قادر أحفظ الفاتورة', 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'حفظ فاتورة الشراء'; }
  }
}


/* حفظ تعديل فاتورة شراء: المخزون بيتظبط بالفرق، والتكلفة بتتحسب من جديد */
async function applyPurchaseEdit(el, d, next, btn) {
  const p = (S.purchases || []).find((x) => x.id === d.editId);
  if (!p) { toast('الفاتورة مش موجودة — يمكن اتحذفت', 'err'); return; }
  if (p.canceled) { toast('الفاتورة ملغية — مينفعش تتعدل', 'err'); return; }

  const oldWh = p.warehouseId || mainWarehouse().id;
  const whChanged = oldWh !== next.warehouseId;
  const oldQty = {}, newQty = {};
  for (const l of p.lines || []) oldQty[l.itemId] = r3((oldQty[l.itemId] || 0) + num(l.qty));
  for (const l of next.lines) newQty[l.itemId] = r3((newQty[l.itemId] || 0) + num(l.qty));

  const diffs = [];
  if (!whChanged) {
    for (const id of new Set([...Object.keys(oldQty), ...Object.keys(newQty)])) {
      const delta = r3((newQty[id] || 0) - (oldQty[id] || 0));
      if (Math.abs(delta) < 0.0005) continue;
      diffs.push({ itemId: id, delta });
    }
  }

  const retTotal = purchaseReturnedTotal(p);
  const netTotal = Math.max(0, r2(next.total - retTotal));
  const diffText = whChanged
    ? 'المخزن اتغير — الكميات هتتنقل من المخزن القديم للجديد.'
    : (diffs.length
      ? diffs.map((x) => {
        const it = itemById(x.itemId);
        return ((it && it.name) || 'صنف') + ': ' + (x.delta > 0 ? '+' : '−') + qtyTxt(Math.abs(x.delta));
      }).join(' • ')
      : 'الكميات زي ما هي — التغيير في الأسعار/الخصم بس.');
  const money = 'الإجمالي بقى ' + EGP(netTotal) + (retTotal > 0 ? ' (بعد مرتجع ' + EGP(retTotal) + ')' : '') + ' (كان ' + EGP(num(p.total)) + ')، والمتبقي على الفاتورة ' + EGP(Math.max(0, r2(netTotal - next.paidAmount - allocatedToPurchase(p.id)))) + '.';
  const ok = await confirmBox('تعديل فاتورة شراء', 'المخزون هيتظبط على الفرق:\n' + diffText + '\n' + money + '\nمتأكد؟', 'احفظ التعديل');
  if (!ok) return;

  if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }
  const now = new Date().toISOString();
  const label = 'تعديل شراء ' + (p.number || '');
  try {
    if (whChanged) {
      for (const l of p.lines || []) {
        await add('movements', {
          id: 'mvpe-' + p.id + '-' + l.itemId + '-' + Date.now() + '-o',
          itemId: l.itemId, warehouseId: oldWh, dir: 'out', reason: 'purchase_edit',
          qty: num(l.qty), date: now, refType: 'purchase', refId: p.id, note: label,
        });
      }
      for (const l of next.lines) {
        await add('movements', {
          id: 'mvpe-' + p.id + '-' + l.itemId + '-' + Date.now() + '-i',
          itemId: l.itemId, warehouseId: next.warehouseId, dir: 'in', reason: 'purchase_edit',
          qty: l.qty, unitCost: l.unitCost, date: now, refType: 'purchase', refId: p.id, note: label,
        });
      }
    } else {
      for (const x of diffs) {
        await add('movements', {
          id: 'mvpe-' + p.id + '-' + x.itemId + '-' + Date.now(),
          itemId: x.itemId, warehouseId: next.warehouseId,
          dir: x.delta > 0 ? 'in' : 'out',
          reason: 'purchase_edit',
          qty: Math.abs(x.delta),
          date: now, refType: 'purchase', refId: p.id, note: label,
        });
      }
    }

    await update('purchases', p.id, {
      lines: next.lines,
      subtotal: next.subtotal,
      discount: next.discount,
      total: netTotal,
      payment: next.payment,
      paidAmount: next.paidAmount,
      warehouseId: next.warehouseId,
      supplierId: next.supplierId,
      supplierName: next.supplierName,
      note: next.note,
      supplierInvNo: next.supplierInvNo || '',
      supplierInvDate: next.supplierInvDate || '',
      editedAt: now,
      editCount: num(p.editCount) + 1,
    });

    for (const id of new Set([...Object.keys(oldQty), ...Object.keys(newQty)])) await recomputeCost(id);
    logEvent('purchase_edit', p.number || '', (next.supplierName || '') + ' — ' + next.total + ' ج');
    toast('اتحفظ التعديل', 'ok');
    draft = null;
    clearDirty();
    location.hash = '#/purchases';
  } catch (e) {
    console.error(e);
    toast('مش قادر أحفظ التعديل', 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'حفظ التعديلات'; }
  }
}

/* ---------- دفع للمورد على فاتورة شراء ---------- */
const PAY_METHODS = { cash: 'كاش', vodafone: 'فودافون كاش', bank: 'تحويل بنكي', instapay: 'إنستاباي' };
export const payMethodLabel = (k) => PAY_METHODS[k] || '';

export function payPurchase(p, after) {
  const cur = (S.purchases || []).find((x) => x.id === p.id) || p;
  if (cur.canceled) { toast('فاتورة الشراء ملغية — مينفعش تدفع عليها', 'err'); return; }
  const rest = purchaseRemaining(cur);
  if (rest <= 0.5) { toast('الفاتورة مدفوعة بالكامل', 'ok'); return; }
  const sup = supplierById(cur.supplierId);
  const now = new Date();
  const dk = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  let method = 'cash';
  const m = modal({
    title: 'دفع للمورد — ' + (cur.number || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:10px">${esc((sup && sup.name) || cur.supplierName || 'مورد')} • إجمالي الفاتورة ${EGP(cur.total)} • الباقي <b style="color:var(--danger)">${EGP(rest)}</b></div>
      <label class="field"><span>المبلغ المدفوع</span><input class="input" id="ppAmt" inputmode="decimal" value="${rest}" style="font-size:20px;font-weight:800;text-align:center" /></label>
      <label class="field"><span>التاريخ</span><input class="input" id="ppDate" type="date" value="${dk}" /></label>
      <div class="field"><span>طريقة الدفع</span>
        <div class="chips" id="ppMethod">
          ${Object.entries(PAY_METHODS).map(([k, v]) => `<button type="button" class="chip${k === 'cash' ? ' on' : ''}" data-m="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <label class="field"><span>ملاحظة</span><input class="input" id="ppNote" placeholder="اختياري" /></label>
      <div class="s" style="color:var(--muted);font-size:12px">المبلغ بينزل من المتبقي على الفاتورة دي، وبيخرج من الخزينة، وبيبان في كشف حساب المورد.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'تسجيل الدفع', cls: 'btn-ok', onClick: async () => {
          const amount = Math.round(num(m.el.querySelector('#ppAmt').value) * 100) / 100;
          if (!(amount > 0)) { toast('اكتب مبلغ', 'err'); return false; }
          if (amount > rest + 0.01) { toast('المبلغ أكبر من الباقي على الفاتورة', 'err'); return false; }
          const dateIso = (m.el.querySelector('#ppDate').value || dk) + 'T12:00:00';
          const note = (m.el.querySelector('#ppNote').value || '').trim();
          try {
            await add('supplierPayments', {
              supplierId: cur.supplierId || null,
              amount,
              date: dateIso,
              method,
              note: note || ('دفعة على فاتورة شراء ' + (cur.number || '')),
              purchaseId: cur.id,
              allocations: [{ purchaseId: cur.id, amount }],
              createdAt: new Date().toISOString(),
            });
            logEvent('supplier_payment', (sup && sup.name) || cur.supplierName || '', amount + ' ج — ' + (PAY_METHODS[method] || ''));
            toast('اتسجل الدفع', 'ok');
            setTimeout(() => {
              m.close();
              if (after) after();
              const fresh = (S.purchases || []).find((x) => x.id === cur.id);
              if (fresh) showPurchase(fresh, after);
            }, 350);
          } catch (e) {
            console.error(e);
            toast('مش قادر أسجل الدفع', 'err');
            return false;
          }
        },
      },
    ],
  });
  m.el.querySelectorAll('#ppMethod .chip').forEach((b) => {
    b.onclick = () => {
      method = b.dataset.m;
      m.el.querySelectorAll('#ppMethod .chip').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  return m;
}

/* عرض فاتورة شراء */
export function showPurchase(p, after) {
  if (!p) return;
  const rows = (p.lines || []).map((l, i) => `<div class="list-row" style="margin-bottom:6px">
    <span class="grow"><span class="t">${esc(String(l.name || '').split('—')[0].trim())}</span><span class="s">${num(l.qty)} × ${EGP(num(l.unitCost) || num(l.cost))}</span></span>
    <span class="end">${EGP(l.total)}</span>
  </div>`).join('');
  /* المورد: بالمعرّف، ولو مش موجود بالاسم (فواتير قديمة) */
  const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const sup = (p.supplierId && supplierById(p.supplierId))
    || (S.suppliers || []).find((x) => norm(x.name) && norm(x.name) === norm(p.supplierName))
    || (S.suppliers || []).find((x) => norm(x.name) && norm(p.supplierName) && (norm(p.supplierName).includes(norm(x.name)) || norm(x.name).includes(norm(p.supplierName))))
    || null;
  const supId = sup ? sup.id : (p.supplierId || '');
  const supDebt = supId ? supplierDebt(supId) : 0;
  const supOthers = supId
    ? supplierPurchases(supId).filter((x) => x.id !== p.id)
        .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 4)
    : [];
  const m = modal({
    title: 'فاتورة شراء ' + (p.number || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:8px">${fmtDate(p.date)} ${fmtTime(p.date)} • ${esc(p.supplierName || '')} • ${p.payment === 'credit' ? 'آجل' : 'كاش'}${p.canceled ? ' • <b style="color:#C0392B">ملغية</b>' : ''}${p.editedAt ? ' • <b style="color:var(--honey)">معدّلة ' + fmtDateShort(p.editedAt) + '</b>' : ''}</div>
      ${(p.supplierInvNo || p.supplierInvDate) ? `<div class="s" style="color:var(--muted);margin:-4px 0 8px">فاتورة المورد: ${esc(p.supplierInvNo || '—')}${p.supplierInvDate ? ' • ' + fmtDate(p.supplierInvDate) : ''}</div>` : ''}
      ${rows}
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm">الإجمالي</span><span class="end" style="font-size:19px">${EGP(p.total)}</span></div>
      ${num(p.discount) > 0 ? `<div class="cart-line"><span class="nm">الخصم</span><span class="end">−${EGP(p.discount)}</span></div>` : ''}
      ${purchaseReturnedTotal(p) > 0 ? `<div class="cart-line"><span class="nm">مرتجع</span><span class="end" style="color:#C0392B">−${EGP(purchaseReturnedTotal(p))}</span></div>` : ''}
      ${(p.payment === 'credit' || allocatedToPurchase(p.id) > 0) ? `<div class="cart-line"><span class="nm">مدفوع</span><span class="end">${EGP(num(p.total) - purchaseRemaining(p))}</span></div>
      <div class="cart-line"><span class="nm">باقي</span><span class="end" style="color:${purchaseRemaining(p) > 0.5 ? '#C0392B' : '#1F7A4D'}">${EGP(purchaseRemaining(p))}</span></div>` : ''}
      ${p.note ? `<div class="s" style="color:var(--muted);margin-top:6px">ملاحظة: ${esc(p.note)}</div>` : ''}
      ${sup ? `<div class="cart-line" style="border-top:2px solid var(--line);margin-top:10px">
        <span class="nm">حساب ${esc(sup.name)}</span>
        <span class="end" style="font-weight:900;color:${supDebt > 0 ? '#C0392B' : '#1F7A4D'}">${supDebt > 0 ? 'عليك له ' + EGP(supDebt) : supDebt < 0 ? 'ليه عندك ' + EGP(Math.abs(supDebt)) : 'الحساب مصفّر'}</span>
      </div>` : ''}
      ${sup && supOthers.length ? `<div class="sec-title" style="margin:10px 2px 6px"><h2 style="font-size:15px">آخر فواتير ${esc(sup.name)}</h2></div>
        ${supOthers.map((o) => `<div class="list-row" data-other="${esc(o.id)}" style="cursor:pointer;margin-bottom:4px">
          <span class="grow"><span class="t">${esc(o.number || '')}${o.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span>
            <span class="s">${fmtDate(o.date)} • ${EGP(num(o.total))}</span></span>
          <span class="end" style="color:${purchaseRemaining(o) > 0.5 ? '#C0392B' : '#1F7A4D'}">${purchaseRemaining(o) > 0.5 ? 'باقي ' + EGP(purchaseRemaining(o)) : 'مدفوعة'}</span>
        </div>`).join('')}` : ''}`,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost' },
      (!p.canceled && purchaseRemaining(p) > 0.5)
        ? { label: 'دفع للمورد', cls: 'btn-ok', onClick: () => { setTimeout(() => payPurchase(p, after), 60); } }
        : null,
      (!p.canceled && (p.lines || []).some((l) => supplierReturnedQty(p.id, l.itemId) < num(l.qty) - 0.0005)) ? {
        label: 'مرتجع', cls: 'btn-ghost', onClick: () => { setTimeout(() => { m.close(); supplierReturnModal(p, after); }, 60); },
      } : null,
      supId ? {
        label: 'كشف حساب المورد', cls: 'btn-ok', onClick: () => {
          setTimeout(async () => {
            m.close();
            try {
              const mod = await import('./suppliers.js?v=1798161800');
              mod.supplierPage(supId, after);
            } catch (e) { console.error(e); }
          }, 60);
        },
      } : null,
      p.canceled ? null : {
        label: 'تعديل الفاتورة', cls: 'btn-primary', onClick: () => { setTimeout(() => { m.close(); startEditPurchase(p); }, 60); },
      },
      p.canceled ? null : {
        label: 'إلغاء الفاتورة', cls: 'btn-danger', onClick: () => { setTimeout(() => cancelPurchase(p, after), 60); },
      },
      { label: 'حذف نهائي', cls: 'btn-danger', onClick: () => { setTimeout(() => runDelete('purchase', p.id), 60); } },
    ].filter(Boolean),
  });
  m.el.querySelectorAll('[data-other]').forEach((row) => {
    row.onclick = () => {
      const o = (S.purchases || []).find((x) => x.id === row.dataset.other);
      if (o) { m.close(); showPurchase(o, after); }
    };
  });
  return m;
}

/* إلغاء فاتورة شراء: البضاعة تخرج من المخزن */
export async function cancelPurchase(p, after) {
  if (!p || p.canceled) return false;
  const ok = await confirmBox('إلغاء فاتورة الشراء', 'البضاعة هتخرج من المخزن تاني، ولو آجل هيتشال من حساب المورد. متأكد؟', 'الغي الفاتورة', true);
  if (!ok) return false;
  try {
    const now = new Date().toISOString();
    for (const l of p.lines || []) {
      await add('movements', {
        id: 'mvpc-' + p.id + '-' + l.itemId,
        itemId: l.itemId,
        warehouseId: p.warehouseId || mainWarehouse().id,
        dir: 'out',
        reason: 'purchase_cancel',
        qty: num(l.qty),
        date: now,
        refType: 'purchase',
        refId: p.id,
        note: 'إلغاء شراء ' + (p.number || ''),
      });
    }
    await update('purchases', p.id, { canceled: true, canceledAt: now });
    for (const l of p.lines || []) await recomputeCost(l.itemId);
    logEvent('purchase_cancel', p.number || '', p.supplierName || '');
    toast('اتلغت فاتورة الشراء', 'ok');
    after && after();
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر ألغي الفاتورة', 'err');
    return false;
  }
}


/* ---------- مرتجع للمورد من نفس فاتورة الشراء ---------- */
export function supplierReturnModal(p, after) {
  const cur = (S.purchases || []).find((x) => x.id === p.id) || p;
  if (!cur) return;
  if (cur.canceled) { toast('الفاتورة ملغية — مينفعش ترجع منها', 'err'); return; }
  const rows = (cur.lines || []).map((l, i) => {
    const back = supplierReturnedQty(cur.id, l.itemId);
    const max = Math.max(0, r3(num(l.qty) - back));
    const it = itemById(l.itemId);
    const unit = (it && it.unitLabel) || l.unitLabel || '';
    return { i, l, back, max, unit };
  });
  if (!rows.some((r) => r.max > 0.0005)) { toast('كل الكميات اترجعت قبل كده', 'err'); return; }

  const m = modal({
    title: 'مرتجع للمورد — ' + (cur.number || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:10px">${esc(cur.supplierName || 'مورد')} • إجمالي الفاتورة ${EGP(cur.total)}${purchaseReturnedTotal(cur) > 0 ? ' • مرتجع قبل كده ' + EGP(purchaseReturnedTotal(cur)) : ''}</div>
      ${rows.map((r) => `
        <div class="list-row" style="margin-bottom:8px;align-items:flex-start">
          <span class="grow">
            <span class="t">${esc(String(r.l.name || '').split('—')[0].trim())}</span>
            <span class="s">اتشرى ${qtyTxt(num(r.l.qty))}${r.unit ? ' ' + esc(r.unit) : ''} • اترجع ${qtyTxt(r.back)} • سعر ${EGP(r.l.unitCost)}</span>
            ${r.max > 0.0005 ? `<input class="input" data-rq="${r.i}" inputmode="decimal" placeholder="0" style="margin-top:6px" />
            <span class="s" style="font-size:11.5px">أقصى كمية ترجع: ${qtyTxt(r.max)}</span>` : '<span class="s" style="font-size:11.5px;color:var(--muted)">اترجعت بالكامل</span>'}
          </span>
        </div>`).join('')}
      <label class="field" style="margin-top:8px"><span>سبب المرتجع (اختياري)</span><input class="input" id="sretReason" placeholder="مثلاً: بضاعة بايظة" /></label>
      <div class="s" style="color:var(--muted);font-size:12px">المخزون هينقص بالكميات دي، وإجمالي الفاتورة والمتبقي للمورد هيتظبطوا، وتتسجل حركة مرتجع مربوطة بالفاتورة.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'سجّل المرتجع', cls: 'btn-danger', onClick: async () => {
          const out = [];
          for (const r of rows) {
            const inp = m.el.querySelector('[data-rq="' + r.i + '"]');
            if (!inp) continue;
            const q = r3(num(inp.value));
            if (!(q > 0)) continue;
            if (q > r.max + 0.0005) { toast('الكمية أكبر من المسموح في ' + String(r.l.name || '').split('—')[0].trim(), 'err'); return false; }
            out.push({ itemId: r.l.itemId, name: r.l.name || '', qty: q, unitCost: r2(num(r.l.unitCost)), total: r2(q * num(r.l.unitCost)), unitLabel: r.l.unitLabel || '', weightKg: num(r.l.weightKg) });
          }
          if (!out.length) { toast('حدد كمية مرتجعة', 'err'); return false; }
          const total = r2(out.reduce((a, l) => a + l.total, 0));
          const newTotal = Math.max(0, r2(num(cur.total) - total));
          const newRem = Math.max(0, r2(newTotal - num(cur.paidAmount) - allocatedToPurchase(cur.id)));
          const ok = await confirmBox(
            'تسجيل مرتجع للمورد',
            'المخزون هينقص:\n' + out.map((l) => '• ' + String(l.name || '').split('—')[0].trim() + ': −' + qtyTxt(l.qty)).join('\n')
              + '\nإجمالي الفاتورة هيبقى ' + EGP(newTotal) + ' (كان ' + EGP(num(cur.total)) + ')، والمتبقي للمورد ' + EGP(newRem) + '.\nمتأكد؟',
            'سجّل المرتجع',
            true,
          );
          if (!ok) return false;
          const btn = m.el.querySelector('.modal-foot .btn-danger') || null;
          if (btn) { btn.disabled = true; btn.textContent = 'بيسجل…'; }
          const id = uid('sret');
          const now = new Date().toISOString();
          const reason = (m.el.querySelector('#sretReason').value || '').trim();
          try {
            await add('supplierReturns', {
              id,
              number: nextSupplierReturnNumber(),
              date: now,
              supplierId: cur.supplierId || '',
              supplierName: cur.supplierName || '',
              purchaseId: cur.id,
              purchaseNumber: cur.number || '',
              lines: out,
              total,
              reason,
              createdAt: now,
            });
            for (const l of out) {
              await add('movements', {
                id: 'mvret-' + id + '-' + l.itemId,
                itemId: l.itemId,
                warehouseId: cur.warehouseId || mainWarehouse().id,
                dir: 'out',
                reason: 'purchase_return',
                qty: l.qty,
                date: now,
                refType: 'purchase',
                refId: cur.id,
                note: 'مرتجع شراء ' + (cur.number || ''),
              });
            }
            await update('purchases', cur.id, {
              returnedTotal: r2(num(cur.returnedTotal) + total),
              total: newTotal,
            });
            for (const l of out) await recomputeCost(l.itemId);
            logEvent('purchase_return', cur.number || '', (cur.supplierName || '') + ' — ' + total + ' ج');
            toast('اتسجل المرتجع', 'ok');
            setTimeout(() => { m.close(); after && after(); }, 300);
          } catch (e) {
            console.error(e);
            toast('مش قادر أسجل المرتجع', 'err');
            if (btn) { btn.disabled = false; btn.textContent = 'سجّل المرتجع'; }
            return false;
          }
        },
      },
    ],
  });
  return m;
}
