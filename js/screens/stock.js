// المخزن
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, itemById } from '../state.js?v=1797891785';
import { add } from '../db.js?v=1797891785';
import { esc, EGP, num, toast, modal, fmtDate, fmtTime, uid, dayKey } from '../util.js?v=1797891785';
import { icon } from '../icons.js?v=1797891785';

const IN_REASONS = { production: 'إنتاج', purchase: 'شراء', sale_return: 'مرتجع بيع', adjust_in: 'تسوية زيادة', sale_cancel: 'إلغاء بيعة' };
const OUT_REASONS = { damage: 'تالف', gift: 'هدية', personal: 'استهلاك شخصي', adjust_out: 'تسوية نقص', sample: 'عينة' };
export const reasonLabel = (r) => IN_REASONS[r] || OUT_REASONS[r] || r || '';

let whId = null;

export function render(el) {
  const whs = activeWarehouses();
  if (!whId || !whs.some((w) => w.id === whId)) whId = mainWarehouse().id;
  const items = activeItems();
  const rows = items.map((it) => ({ it, q: stockOf(it.id, whId) }));
  const totalKg = rows.reduce((a, r) => a + r.q * num(r.it.weightKg || 1), 0);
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

    <div class="sec-title"><h2>الرصيد</h2><span class="hint">${Math.round(totalKg * 100) / 100} كيلو</span></div>
    <div class="list">
      ${rows.map(({ it, q }) => `
        <div class="list-row">
          <span class="grow">
            <span class="t">${esc(it.name)}</span>
            <span class="s">جملة ${EGP(it.wholesalePrice)} • قطاعي ${EGP(it.retailPrice)}</span>
          </span>
          <span class="end" style="color:${q <= 0 ? '#C0392B' : q <= 3 ? '#B4700F' : '#1F7A4D'}">${q} ${esc(it.unitLabel || '')}</span>
        </div>`).join('')}
    </div>

  `;

  el.querySelectorAll('#whSeg button').forEach((b) => { b.onclick = () => { whId = b.dataset.wh; render(el); }; });
  el.querySelector('#btnIn').onclick = () => movementModal('in', () => render(el));
  const mvBtn = el.querySelector('#mvLink');
  if (mvBtn) mvBtn.onclick = () => { location.hash = '#/movements'; };
  el.querySelector('#btnOut').onclick = () => movementModal('out', () => render(el));

}

export function movementModal(dir, after) {
  const items = activeItems();
  const reasons = dir === 'in' ? IN_REASONS : OUT_REASONS;
  const isIn = dir === 'in';
  const m = modal({
    title: isIn ? 'إضافة بضاعة' : 'خروج بضاعة',
    body: `
      <label class="field"><span>الصنف</span>
        <select class="input" id="mItem">
          ${items.map((i) => `<option value="${i.id}">${esc(i.name)} — الرصيد ${stockOf(i.id, whId)} ${esc(i.unitLabel || '')}</option>`).join('')}
          ${isIn ? '<option value="__new">+ صنف جديد</option>' : ''}
        </select>
      </label>
      ${isIn ? `
      <div id="newItemBox" hidden>
        <label class="field"><span>اسم الصنف</span><input class="input" id="niName" placeholder="عسل سدر — كيلو" /></label>
        <div class="grid2">
          <label class="field"><span>نوع العسل</span><input class="input" id="niType" placeholder="سدر" /></label>
          <label class="field"><span>الوحدة</span><input class="input" id="niUnit" value="كيلو" /></label>
        </div>
        <div class="grid2">
          <label class="field"><span>الوزن بالكيلو</span><input class="input" id="niWeight" inputmode="decimal" value="1" /></label>
          <label class="field"><span>حد التنبيه</span><input class="input" id="niMin" inputmode="decimal" value="5" /></label>
        </div>
        <div class="grid2">
          <label class="field"><span>سعر الجملة</span><input class="input" id="niWhole" inputmode="decimal" placeholder="0" /></label>
          <label class="field"><span>سعر القطاعي</span><input class="input" id="niRetail" inputmode="decimal" placeholder="0" /></label>
        </div>
      </div>` : ''}
      <label class="field"><span>السبب</span>
        <select class="input" id="mReason">${Object.entries(reasons).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      </label>
      <div class="grid2">
        <label class="field"><span>الكمية</span><input class="input" id="mQty" inputmode="decimal" placeholder="0" /></label>
        <label class="field"><span>التاريخ</span><input class="input" id="mDate" type="date" value="${dayKey(new Date())}" /></label>
      </div>
      <label class="field"><span>ملاحظة</span><input class="input" id="mNote" placeholder="اختياري" /></label>`,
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
              unitLabel: m.el.querySelector('#niUnit').value.trim() || 'كيلو',
              weightKg: num(m.el.querySelector('#niWeight').value) || 1,
              minStock: num(m.el.querySelector('#niMin').value),
              wholesalePrice: num(m.el.querySelector('#niWhole').value),
              retailPrice: num(m.el.querySelector('#niRetail').value),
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

  if (isIn) {
    const sel = m.el.querySelector('#mItem');
    const box = m.el.querySelector('#newItemBox');
    sel.onchange = () => { box.hidden = sel.value !== '__new'; };
  }
}
