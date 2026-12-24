// المشتريات — فواتير الشراء من الموردين
import { S, activeItems, activeWarehouses, mainWarehouse, itemById, supplierById, nextPurchaseNumber, purchaseRemaining, stockOf, costPerUnitOf } from '../state.js?v=1798147835';
import { add, update } from '../db.js?v=1798147835';
import { esc, EGP, num, qtyTxt, toast, dayKey, fmtDateShort, fmtDate, fmtTime, uid, modal, confirmBox, unitOptionsHtml, resolveUnit } from '../util.js?v=1798147835';
import { icon } from '../icons.js?v=1798147835';
import { delBtn, runDelete, selBox, selBar, bindSelection, recomputeCost } from '../purge.js?v=1798147835';
import { logEvent } from '../audit.js?v=1798147835';

const sel = new Set();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

let draft = null;

export function startPurchase(supplierId) {
  draft = {
    supplierId: supplierId || '',
    lines: new Map(),
    discount: 0,
    payment: 'cash',
    paid: '',
    warehouseId: mainWarehouse().id,
    note: '',
  };
  if (location.hash === '#/purchases/new') window.appGo && window.appGo('purchases/new');
  else location.hash = '#/purchases/new';
}

function ensureDraft() {
  if (!draft) draft = { supplierId: '', lines: new Map(), discount: 0, payment: 'cash', paid: '', warehouseId: mainWarehouse().id, note: '' };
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
          <span class="t">${esc(p.number || '')}${p.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span>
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

/* ---------- فاتورة شراء جديدة ---------- */
function renderForm(el) {
  const d = ensureDraft();
  const items = activeItems();
  const whs = activeWarehouses();
  const sups = (S.suppliers || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const lineRows = [...d.lines.entries()];

  el.innerHTML = `
    <div class="hub-back">
      <button id="backPur">‹ المشتريات</button>
      <h2>فاتورة شراء</h2>
    </div>

    <label class="field"><span>المورد</span>
      <select class="input" id="pSup">
        <option value="">— اختار مورد —</option>
        ${sups.map((s) => `<option value="${s.id}" ${s.id === d.supplierId ? 'selected' : ''}>${esc(s.name)}${s.phone ? ' — ' + esc(s.phone) : ''}</option>`).join('')}
        <option value="__new">+ مورد جديد</option>
      </select>
    </label>

    <div class="card" style="margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 8px"><h2 style="font-size:15px">ضيف صنف</h2></div>
      <label class="field"><span>الصنف</span>
        <div class="row" style="gap:8px;align-items:stretch">
          <select class="input" id="pItem" style="flex:1;min-width:0">
            <option value="">— اختار صنف —</option>
            ${items.map((it) => `<option value="${it.id}">${esc(it.name)} — رصيد ${qtyTxt(stockOf(it.id))}</option>`).join('')}
          </select>
          <button class="btn btn-ghost" id="pNewItem" type="button" style="flex:0 0 auto;white-space:nowrap;font-size:13px;padding:0 12px">+ صنف جديد</button>
        </div>
      </label>
      <div class="grid2">
        <label class="field"><span>الكمية</span><input class="input" id="pQty" inputmode="decimal" placeholder="0" /></label>
        <label class="field"><span>سعر الشراء للوحدة</span><input class="input" id="pCost" inputmode="decimal" placeholder="0" /></label>
      </div>
      <button class="btn btn-ok btn-block" id="addLine">+ ضيف للفاتورة</button>
    </div>

    ${lineRows.length ? `<div class="card" style="margin-bottom:12px">
      ${lineRows.map(([id, l]) => {
        const it = itemById(id);
        return `<div class="cart-line" data-lid="${id}">
          <span class="nm">${esc(String((it && it.name) || l.name || '').split('—')[0].trim())}
            <span class="unit-sm">${esc((it && it.unitLabel) || '')} • ${qtyTxt(l.qty)} × ${EGP(l.unitCost)}</span></span>
          <span class="end" style="min-width:70px;text-align:left">${EGP(r2(l.qty * l.unitCost))}</span>
          <button class="line-del" data-del="${id}" aria-label="مسح">${icon('trash', 'ic-sm')}</button>
        </div>`;
      }).join('')}
    </div>` : '<div class="empty" style="padding:14px 8px">الفاتورة فاضية — ضيف أصناف من فوق</div>'}

    <div class="grid2">
      <label class="field"><span>خصم</span><input class="input" id="pDisc" inputmode="decimal" value="${d.discount || ''}" placeholder="0" /></label>
      <label class="field"><span>المخزن</span>
        <select class="input" id="pWh">
          ${whs.map((w) => `<option value="${w.id}" ${w.id === d.warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select>
      </label>
    </div>

    <div class="seg" id="pPaySeg" style="margin:0 0 10px">
      <button data-pay="cash" class="${d.payment !== 'credit' ? 'on' : ''}">كاش</button>
      <button data-pay="credit" class="${d.payment === 'credit' ? 'on' : ''}">آجل</button>
    </div>
    <label class="field" id="pPaidField" ${d.payment === 'credit' ? '' : 'hidden'}><span>دفعة الآن (اختياري)</span>
      <input class="input" id="pPaid" inputmode="decimal" value="${d.paid || ''}" placeholder="0" />
    </label>
    <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="pNote" value="${esc(d.note || '')}" placeholder="أي ملاحظة" /></label>

    <div class="card" style="margin-bottom:12px">
      <div class="cart-line"><span class="nm">إجمالي الأصناف</span><span class="end" id="pSub">0 ج</span></div>
      <div class="cart-line"><span class="nm">بعد الخصم</span><span class="end" id="pTot" style="font-size:20px;font-weight:900">0 ج</span></div>
    </div>

    <button class="btn btn-primary btn-xl btn-block" id="savePur">حفظ فاتورة الشراء</button>
    <div style="height:24px"></div>
  `;

  const itemSel = el.querySelector('#pItem');
  const qtyInp = el.querySelector('#pQty');
  const costInp = el.querySelector('#pCost');
  itemSel.onchange = () => {
    const it = itemById(itemSel.value);
    if (!it) { costInp.value = ''; return; }
    const cpu = costPerUnitOf(it);
    costInp.value = cpu !== null ? String(cpu) : '';
    if (!qtyInp.value) qtyInp.value = '1';
  };

  const syncTotals = () => {
    d.discount = num(el.querySelector('#pDisc').value);
    let sub = 0;
    for (const l of d.lines.values()) sub += l.qty * l.unitCost;
    const tot = Math.max(0, r2(sub - d.discount));
    el.querySelector('#pSub').textContent = EGP(r2(sub));
    el.querySelector('#pTot').textContent = EGP(tot);
    return tot;
  };

  el.querySelector('#pNewItem').onclick = () => {
    // احفظ اللي في الفورم الأول عشان مفيش شغل يضيع
    const supVal = el.querySelector('#pSup').value;
    if (supVal && supVal !== '__new') draft.supplierId = supVal;
    draft.discount = num(el.querySelector('#pDisc').value);
    if (el.querySelector('#pPaid')) draft.paid = el.querySelector('#pPaid').value;
    draft.warehouseId = el.querySelector('#pWh').value;
    draft.note = el.querySelector('#pNote').value;
    const qtyNow = num(qtyInp.value);
    const costNow = num(costInp.value);
    newItemModal(async (newId, data, qty, cost) => {
      draft.lines.set(newId, { qty: r3(qty), unitCost: r2(cost), name: data.name });
      render(el, 'new');
    }, { qty: qtyNow > 0 ? qtyNow : 1, cost: costNow });
  };

  el.querySelector('#addLine').onclick = () => {
    const it = itemById(itemSel.value);
    if (!it) { toast('اختار صنف', 'err'); return; }
    const q = r3(num(qtyInp.value));
    const c = num(costInp.value);
    if (!(q > 0)) { toast('اكتب الكمية', 'err'); return; }
    const cur = d.lines.get(it.id);
    if (cur) d.lines.set(it.id, { qty: r3(cur.qty + q), unitCost: c > 0 ? c : cur.unitCost, name: it.name });
    else d.lines.set(it.id, { qty: q, unitCost: c > 0 ? c : 0, name: it.name });
    draft.note = el.querySelector('#pNote').value;
    draft.discount = num(el.querySelector('#pDisc').value);
    draft.warehouseId = el.querySelector('#pWh').value;
    draft.paid = el.querySelector('#pPaid').value;
    draft.supplierId = el.querySelector('#pSup').value === '__new' ? draft.supplierId : el.querySelector('#pSup').value;
    render(el, 'new');
  };

  el.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = () => {
      draft.note = el.querySelector('#pNote').value;
      draft.discount = num(el.querySelector('#pDisc').value);
      draft.paid = el.querySelector('#pPaid').value;
      d.lines.delete(b.dataset.del);
      render(el, 'new');
    };
  });

  const supSel = el.querySelector('#pSup');
  supSel.onchange = () => {
    if (supSel.value === '__new') {
      import('./suppliers.js?v=1798147835').then(({ supplierModal }) => {
        supplierModal(() => { render(el, 'new'); });
      });
      supSel.value = d.supplierId || '';
      return;
    }
    draft.supplierId = supSel.value;
  };
  el.querySelector('#pDisc').oninput = syncTotals;
  el.querySelector('#pWh').onchange = () => { draft.warehouseId = el.querySelector('#pWh').value; };
  el.querySelector('#pNote').oninput = () => { draft.note = el.querySelector('#pNote').value; };
  const paidInp = el.querySelector('#pPaid');
  if (paidInp) paidInp.oninput = () => { draft.paid = paidInp.value; };
  el.querySelectorAll('#pPaySeg button').forEach((b) => {
    b.onclick = () => {
      draft.payment = b.dataset.pay;
      el.querySelectorAll('#pPaySeg button').forEach((x) => x.classList.toggle('on', x === b));
      el.querySelector('#pPaidField').hidden = draft.payment !== 'credit';
    };
  });
  el.querySelector('#backPur').onclick = () => { draft = null; location.hash = '#/purchases'; };
  el.querySelector('#savePur').onclick = () => savePurchase(el);
  syncTotals();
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
  if (!d.supplierId) { toast('اختار المورد', 'err'); return; }
  if (!d.lines.size) { toast('ضيف صنف واحد على الأقل', 'err'); return; }
  const sup = supplierById(d.supplierId);
  const lines = [...d.lines.entries()].map(([itemId, l]) => {
    const it = itemById(itemId);
    return {
      itemId,
      name: (it && it.name) || l.name || '',
      qty: r3(l.qty),
      unitCost: r2(l.unitCost),
      total: r2(l.qty * l.unitCost),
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
    logEvent('purchase_new', 'شراء', (sup ? sup.name : '') + ' — ' + total + ' ج');
    toast('اتحفظت فاتورة الشراء', 'ok');
    location.hash = '#/purchases';
  } catch (e) {
    console.error(e);
    toast('مش قادر أحفظ الفاتورة', 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'حفظ فاتورة الشراء'; }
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
    <span class="grow"><span class="t">${esc(String(l.name || '').split('—')[0].trim())}</span><span class="s">${num(l.qty)} × ${EGP(l.unitCost)}</span></span>
    <span class="end">${EGP(l.total)}</span>
  </div>`).join('');
  const m = modal({
    title: 'فاتورة شراء ' + (p.number || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:8px">${fmtDate(p.date)} ${fmtTime(p.date)} • ${esc(p.supplierName || '')} • ${p.payment === 'credit' ? 'آجل' : 'كاش'}${p.canceled ? ' • <b style="color:#C0392B">ملغية</b>' : ''}</div>
      ${rows}
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm">الإجمالي</span><span class="end" style="font-size:19px">${EGP(p.total)}</span></div>
      ${num(p.discount) > 0 ? `<div class="cart-line"><span class="nm">الخصم</span><span class="end">−${EGP(p.discount)}</span></div>` : ''}
      ${(p.payment === 'credit' || allocatedToPurchase(p.id) > 0) ? `<div class="cart-line"><span class="nm">مدفوع</span><span class="end">${EGP(num(p.total) - purchaseRemaining(p))}</span></div>
      <div class="cart-line"><span class="nm">باقي</span><span class="end" style="color:${purchaseRemaining(p) > 0.5 ? '#C0392B' : '#1F7A4D'}">${EGP(purchaseRemaining(p))}</span></div>` : ''}
      ${p.note ? `<div class="s" style="color:var(--muted);margin-top:6px">ملاحظة: ${esc(p.note)}</div>` : ''}`,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost' },
      (!p.canceled && purchaseRemaining(p) > 0.5)
        ? { label: 'دفع للمورد', cls: 'btn-ok', onClick: () => { setTimeout(() => payPurchase(p, after), 60); } }
        : null,
      p.canceled ? null : {
        label: 'إلغاء الفاتورة', cls: 'btn-danger', onClick: () => { setTimeout(() => cancelPurchase(p, after), 60); },
      },
      { label: 'حذف نهائي', cls: 'btn-danger', onClick: () => { setTimeout(() => runDelete('purchase', p.id), 60); } },
    ].filter(Boolean),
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
