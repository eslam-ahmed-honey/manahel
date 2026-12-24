// المخزن
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, itemById, minStockOf } from '../state.js?v=1798147835';
import { add, update } from '../db.js?v=1798147835';
import { esc, EGP, num, qtyTxt, toast, modal, fmtDate, fmtTime, uid, dayKey, unitOptionsHtml, resolveUnit, vibrate } from '../util.js?v=1798147835';
import { icon } from '../icons.js?v=1798147835';
import { exportStock } from '../excel.js?v=1798147835';

const IN_REASONS = { production: 'إنتاج', purchase: 'شراء', sale_return: 'مرتجع بيع', adjust_in: 'تسوية زيادة', count_in: 'تسوية جرد', sale_cancel: 'إلغاء بيعة', sale_edit: 'تعديل فاتورة' };
const OUT_REASONS = { damage: 'تالف', gift: 'هدية', personal: 'استهلاك شخصي', adjust_out: 'تسوية نقص', count_out: 'تسوية جرد', sample: 'عينة', sale_edit: 'تعديل فاتورة' };
export const reasonLabel = (r) => IN_REASONS[r] || OUT_REASONS[r] || r || '';

let whId = null;

export function render(el) {
  const whs = activeWarehouses();
  if (!whId || !whs.some((w) => w.id === whId)) whId = mainWarehouse().id;
  const items = activeItems();
  const rows = items.map((it) => ({ it, q: stockOf(it.id, whId) }));
  const totalKg = rows.reduce((a, r) => a + (num(r.it.weightKg) > 0 ? r.q * num(r.it.weightKg) : 0), 0);
  const negatives = rows.filter((r) => r.q < 0);
  const moves = S.movements.filter((m) => m.warehouseId === whId && !m.canceled)
    .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 12);

  el.innerHTML = `
    ${whs.length > 1 ? `<div class="seg" id="whSeg" style="margin-bottom:12px">
      ${whs.map((w) => `<button data-wh="${w.id}" class="${w.id === whId ? 'on' : ''}">${esc(w.name)}</button>`).join('')}
    </div>` : ''}

    <div class="grid3 stock-actions" style="margin-bottom:12px">
      <button class="btn btn-ok" id="btnIn" style="grid-column:span 2">${icon('arrowIn', 'ic-sm')} إضافة بضاعة</button>
      <button class="btn btn-danger" id="btnOut">${icon('arrowOut', 'ic-sm')} خروج</button>
    </div>
    <button class="btn btn-ghost btn-block" id="mvLink" style="margin-bottom:12px">${icon('transfer', 'ic-sm')} آخر الحركات</button>
    <button class="btn btn-ghost btn-block" id="priceAdjLink" style="margin-bottom:12px">${icon('money', 'ic-sm')} تعديل الأسعار بنسبة</button>
    <button class="btn btn-ghost btn-block" id="stockXls" style="margin-bottom:12px">${icon('download', 'ic-sm')} تصدير جرد إكسيل</button>

    <div class="sec-title"><h2>الرصيد</h2><span class="hint">${qtyTxt(Math.round(totalKg * 100) / 100)} كيلو وزن إجمالي</span></div>
    ${negatives.length ? `<div class="card" style="background:var(--danger-soft);color:#C0392B;font-weight:800;font-size:13px;margin-bottom:10px">فيه رصيد بالسالب — راجعه${negatives.length > 1 ? ' (' + negatives.length + ' أصناف)' : ''}</div>` : ''}
    <div class="list">
      ${rows.map(({ it, q }) => `
        <div class="list-row stk-row" data-row="${it.id}">
          <span class="grow">
            <span class="t">${esc(it.name)}</span>
            <span class="s">${esc(it.unitLabel || '')} • قطاعي ${EGP(it.retailPrice)}</span>
          </span>
          <span class="stepper">
            <button data-act="minus" aria-label="أنقص">−</button>
            <input class="qty-in" data-stk inputmode="decimal" autocomplete="off" value="${qtyTxt(q)}" aria-label="الرصيد" />
            <button data-act="plus" aria-label="زود">+</button>
          </span>
        </div>`).join('')}
    </div>

  `;

  el.querySelectorAll('#whSeg button').forEach((b) => { b.onclick = () => { whId = b.dataset.wh; render(el); }; });
  el.querySelector('#btnIn').onclick = () => movementModal('in', () => render(el));
  bindQuickStock(el, rows);
  const mvBtn = el.querySelector('#mvLink');
  if (mvBtn) mvBtn.onclick = () => { location.hash = '#/movements'; };
  const paBtn = el.querySelector('#priceAdjLink');
  if (paBtn) paBtn.onclick = () => { location.hash = '#/priceadjust'; };
  const stockXls = el.querySelector('#stockXls');
  if (stockXls) stockXls.onclick = async () => {
    try { const r = await exportStock(); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
  el.querySelector('#btnOut').onclick = () => movementModal('out', () => render(el));

}

/* ---------- تعديل الرصيد على طول: «−» و«+» وخانة تتكتب بالإيد ----------
   كل تعديل بيتسجل حركة تسوية (زيادة/نقص) من غير أي نافذة تأكيد ولا اختيار سبب. */
const queues = new Map();

function colorFor(it, q) {
  return q < 0 ? '#B00020' : q === 0 ? '#8A8078' : q <= minStockOf(it) ? '#B4700F' : '#1F7A4D';
}

function setStock(it, target, el) {
  const id = it.id;
  const prev = queues.get(id) || Promise.resolve();
  const next = prev.then(async () => {
    const cur = stockOf(id, whId);
    const t = Math.round((Number(target) || 0) * 1000) / 1000;
    const diff = Math.round((t - cur) * 1000) / 1000;
    if (Math.abs(diff) < 0.0001) return;
    await add('movements', {
      itemId: id,
      warehouseId: whId,
      dir: diff > 0 ? 'in' : 'out',
      reason: diff > 0 ? 'adjust_in' : 'adjust_out',
      qty: Math.abs(diff),
      date: new Date().toISOString(),
      note: 'تسوية سريعة',
    });
  }).catch((e) => { console.error(e); toast('مش قادر أسجل التعديل', 'err'); });
  queues.set(id, next);
  return next;
}

function bindQuickStock(el, rows) {
  const byId = new Map(rows.map((r) => [r.it.id, r.it]));
  el.querySelectorAll('.stk-row').forEach((row) => {
    const id = row.dataset.row;
    const it = byId.get(id);
    const inp = row.querySelector('[data-stk]');
    const paint = () => {
      const q = stockOf(id, whId);
      if (document.activeElement !== inp) inp.value = qtyTxt(q);
      inp.style.color = colorFor(it, q);
      inp.style.fontWeight = q < 0 ? '900' : '800';
    };
    paint();
    const commit = (val) => {
      if (val === '' || val == null) { paint(); return; }
      const t = Math.max(0, Math.round((Number(val) || 0) * 1000) / 1000);
      setStock(it, t, el).then(() => { paint(); vibrate(8); });
    };
    row.querySelector('[data-act="plus"]').onclick = () => {
      const cur = stockOf(id, whId);
      const step = String(it.unitLabel || '').trim() === 'جرام' ? 10 : 1;
      inp.value = qtyTxt(Math.round((cur + step) * 1000) / 1000);
      commit(cur + step);
    };
    row.querySelector('[data-act="minus"]').onclick = () => {
      const cur = stockOf(id, whId);
      const step = String(it.unitLabel || '').trim() === 'جرام' ? 10 : 1;
      const t = Math.max(0, Math.round((cur - step) * 1000) / 1000);
      inp.value = qtyTxt(t);
      commit(t);
    };
    inp.onfocus = () => inp.select();
    inp.onpointerup = (e) => { if (document.activeElement === inp) { e.preventDefault(); inp.select(); } };
    inp.onblur = () => commit(inp.value);
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } };
  });
}

export function movementModal(dir, after, presetItemId) {
  const items = activeItems();
  const reasons = dir === 'in' ? IN_REASONS : OUT_REASONS;
  const isIn = dir === 'in';
  const m = modal({
    title: isIn ? 'إضافة بضاعة' : 'خروج بضاعة',
    body: `
      <label class="field"><span>الصنف</span>
        <select class="input" id="mItem">
          ${items.map((i) => `<option value="${i.id}"${presetItemId === i.id ? ' selected' : ''}>${esc(i.name)} — الرصيد ${qtyTxt(stockOf(i.id, whId))} ${esc(i.unitLabel || '')}</option>`).join('')}
          ${isIn ? '<option value="__new">+ صنف جديد</option>' : ''}
        </select>
      </label>
      ${isIn ? `
      <div id="newItemBox" hidden>
        <label class="field"><span>اسم الصنف</span><input class="input" id="niName" placeholder="عسل سدر — كيلو" /></label>
        <div class="grid2">
          <label class="field"><span>نوع العسل</span><input class="input" id="niType" placeholder="سدر" /></label>
          <label class="field"><span>الوحدة</span><select class="input" id="niUnit">${unitOptionsHtml('جرام')}</select></label>
        </div>
        <label class="field" id="niUnitOtherBox" hidden><span>اسم الوحدة</span><input class="input" id="niUnitOther" placeholder="مثلاً: علبة صغيرة" /></label>
        <div class="grid2">
          <label class="field"><span>سعر الجملة (للوحدة)</span><input class="input" id="niWhole" inputmode="decimal" placeholder="0" /></label>
          <label class="field"><span>سعر القطاعي (للوحدة)</span><input class="input" id="niRetail" inputmode="decimal" placeholder="0" /></label>
        </div>
        <div class="grid2">
          <label class="field"><span>تكلفة الوحدة (ج)</span><input class="input" id="niCost" inputmode="decimal" placeholder="اختياري" /></label>
          <label class="field"><span>حد التنبيه</span><input class="input" id="niMin" inputmode="decimal" value="5" /></label>
        </div>
      </div>` : ''}
      <label class="field"><span>السبب</span>
        <select class="input" id="mReason">${Object.entries(reasons).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      </label>
      <label class="field"><span>الكمية <span id="mQtyUnit" style="color:var(--muted);font-weight:400"></span></span><input class="input" id="mQty" inputmode="decimal" placeholder="0" style="font-size:20px;font-weight:800;text-align:center" /></label>
      <div class="grid2">
        <label class="field"><span>التاريخ</span><input class="input" id="mDate" type="date" value="${dayKey(new Date())}" /></label>
        <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="mNote" placeholder="—" /></label>
      </div>
      ${isIn ? `<label class="field" id="mCostBox"><span>تكلفة الوحدة (اختياري — بتحدّث تكلفة الصنف)</span><input class="input" id="mCost" inputmode="decimal" placeholder="مثلاً 91 للكيلو" /></label>` : ''}`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: isIn ? 'أضف للمخزن' : 'حفظ', cls: isIn ? 'btn-ok' : 'btn-primary', onClick: async () => {
          const selVal = m.el.querySelector('#mItem').value;
          const qty = num(m.el.querySelector('#mQty').value);
          const reason = m.el.querySelector('#mReason').value;
          const date = m.el.querySelector('#mDate').value || dayKey(new Date());
          const note = m.el.querySelector('#mNote').value.trim();
          if (qty <= 0) { toast('اكتب كمية صح', 'err'); return false; }

          let itemId = selVal;
          let unitLabel = '';
          let prev = 0;
          if (selVal === '__new') {
            const name = m.el.querySelector('#niName').value.trim();
            if (!name) { toast('اكتب اسم الصنف', 'err'); return false; }
            const newItem = {
              name,
              type: m.el.querySelector('#niType').value.trim(),
              ...resolveUnit(m.el.querySelector('#niUnit').value, (m.el.querySelector('#niUnitOther') || {}).value),
              minStock: num(m.el.querySelector('#niMin').value),
              wholesalePrice: num(m.el.querySelector('#niWhole').value),
              retailPrice: num(m.el.querySelector('#niRetail').value),
              costPerUnit: m.el.querySelector('#niCost').value.trim() === '' ? null : num(m.el.querySelector('#niCost').value),
              costPerKg: null,
              active: true,
              createdAt: new Date().toISOString(),
            };
            itemId = await add('items', newItem);
            unitLabel = newItem.unitLabel;
            prev = 0;
          } else {
            const it = items.find((i) => i.id === itemId);
            unitLabel = it ? (it.unitLabel || '') : '';
            prev = stockOf(itemId, whId);
          }

          await add('movements', {
            itemId, warehouseId: whId, dir, reason, qty,
            date: date + 'T' + new Date().toTimeString().slice(0, 8),
            note,
          });
          // لو كتب تكلفة الوحدة مع الإضافة: تتحدث على الصنف عشان الأرباح تتحسب صح
          const costInp = m.el.querySelector('#mCost');
          const costIn = costInp ? num(costInp.value) : 0;
          if (isIn && selVal !== '__new' && costIn > 0) {
            const it2 = itemById(itemId);
            const patch = { costPerUnit: Math.round(costIn * 100) / 100 };
            const w = num(it2 && it2.weightKg);
            if (w > 0) patch.costPerKg = Math.round((costIn / w) * 100) / 100;
            await update('items', itemId, patch);
          }
          const after2 = Math.round((prev + (isIn ? qty : -qty)) * 100) / 100;
          toast(isIn ? ('الرصيد بقى ' + after2 + ' ' + unitLabel) : ('اتسجل خروج ' + qty + ' ' + unitLabel), 'ok');
          after && after();
        }
      },
    ],
  });

  const sel = m.el.querySelector('#mItem');
  const qtyUnit = m.el.querySelector('#mQtyUnit');
  const niUnitSel = m.el.querySelector('#niUnit');
  const niOtherBox = m.el.querySelector('#niUnitOtherBox');
  const syncQtyUnit = () => {
    let label = '';
    if (sel.value === '__new') {
      label = niUnitSel && niUnitSel.value === '__other' ? ((m.el.querySelector('#niUnitOther') || {}).value || '') : (niUnitSel ? niUnitSel.value : '');
    } else {
      const it = itemById(sel.value);
      label = (it && it.unitLabel) || '';
    }
    if (qtyUnit) qtyUnit.textContent = label ? '(' + label + ')' : '';
  };
  sel.onchange = () => {
    if (isIn) m.el.querySelector('#newItemBox').hidden = sel.value !== '__new';
    const cb = m.el.querySelector('#mCostBox');
    if (cb) cb.hidden = sel.value === '__new';
    syncQtyUnit();
  };
  if (niUnitSel) niUnitSel.onchange = () => { if (niOtherBox) niOtherBox.hidden = niUnitSel.value !== '__other'; syncQtyUnit(); };
  const niOther = m.el.querySelector('#niUnitOther');
  if (niOther) niOther.oninput = syncQtyUnit;
  syncQtyUnit();
}
