// المخزن
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, itemById, minStockOf } from '../state.js?v=1797931791';
import { add } from '../db.js?v=1797931791';
import { esc, EGP, num, qtyTxt, toast, modal, fmtDate, fmtTime, uid, dayKey, unitOptionsHtml, resolveUnit } from '../util.js?v=1797931791';
import { icon } from '../icons.js?v=1797931791';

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

    <div class="sec-title"><h2>الرصيد</h2><span class="hint">${qtyTxt(Math.round(totalKg * 100) / 100)} كيلو وزن إجمالي</span></div>
    ${negatives.length ? `<div class="card" style="background:var(--danger-soft);color:#C0392B;font-weight:800;font-size:13px;margin-bottom:10px">فيه رصيد بالسالب — راجعه${negatives.length > 1 ? ' (' + negatives.length + ' أصناف)' : ''}</div>` : ''}
    <div class="list">
      ${rows.map(({ it, q }) => `
        <div class="list-row" data-add="${it.id}" style="cursor:pointer">
          <span class="grow">
            <span class="t">${esc(it.name)}</span>
            <span class="s">جملة ${EGP(it.wholesalePrice)} • قطاعي ${EGP(it.retailPrice)}</span>
          </span>
          <span class="end" style="color:${q < 0 ? '#B00020' : q === 0 ? '#8A8078' : q <= minStockOf(it) ? '#B4700F' : '#1F7A4D'};${q < 0 ? 'font-weight:900' : ''}">${qtyTxt(q)} ${esc(it.unitLabel || '')}</span>
        </div>`).join('')}
    </div>

  `;

  el.querySelectorAll('#whSeg button').forEach((b) => { b.onclick = () => { whId = b.dataset.wh; render(el); }; });
  el.querySelector('#btnIn').onclick = () => movementModal('in', () => render(el));
  el.querySelectorAll('[data-add]').forEach((row) => {
    row.onclick = () => movementModal('in', () => render(el), row.dataset.add);
  });
  const mvBtn = el.querySelector('#mvLink');
  if (mvBtn) mvBtn.onclick = () => { location.hash = '#/movements'; };
  el.querySelector('#btnOut').onclick = () => movementModal('out', () => render(el));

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
      </div>`,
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
    syncQtyUnit();
  };
  if (niUnitSel) niUnitSel.onchange = () => { if (niOtherBox) niOtherBox.hidden = niUnitSel.value !== '__other'; syncQtyUnit(); };
  const niOther = m.el.querySelector('#niUnitOther');
  if (niOther) niOther.oninput = syncQtyUnit;
  syncQtyUnit();
}
