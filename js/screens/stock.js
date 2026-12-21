// المخزن
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, itemById } from '../state.js?v=1797889268';
import { add } from '../db.js?v=1797889268';
import { esc, EGP, num, toast, modal, fmtDate, fmtTime, uid, dayKey } from '../util.js?v=1797889268';
import { icon } from '../icons.js?v=1797889268';

const IN_REASONS = { production: 'إنتاج', purchase: 'شراء', sale_return: 'مرتجع بيع', adjust_in: 'تسوية زيادة' };
const OUT_REASONS = { damage: 'تالف', gift: 'هدية', personal: 'استهلاك شخصي', adjust_out: 'تسوية نقص', sample: 'عينة' };
export const reasonLabel = (r) => IN_REASONS[r] || OUT_REASONS[r] || r || '';

let whId = null;

export function render(el, param) {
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
      <button class="btn btn-ok" id="btnIn">${icon('arrowIn', 'ic-sm')} دخول</button>
      <button class="btn btn-danger" id="btnOut">${icon('arrowOut', 'ic-sm')} خروج</button>
      <button class="btn btn-ghost" id="btnMove">${icon('transfer', 'ic-sm')} تحويل</button>
    </div>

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

    <div class="sec-title"><h2>آخر الحركات</h2></div>
    ${moves.length ? `<div class="list">${moves.map((m) => {
      const it = itemById(m.itemId);
      const isIn = m.dir === 'in';
      return `<div class="list-row">
        <span class="ico-box" style="color:${isIn ? 'var(--ok)' : 'var(--danger)'}">${icon(isIn ? 'arrowIn' : 'arrowOut')}</span>
        <span class="grow">
          <span class="t">${esc(it ? it.name : 'صنف محذوف')}</span>
          <span class="s">${esc(reasonLabel(m.reason))} • ${fmtDate(m.date)} ${fmtTime(m.date)}${m.note ? ' • ' + esc(m.note) : ''}</span>
        </span>
        <span class="end" style="color:${isIn ? '#1F7A4D' : '#C0392B'}">${isIn ? '+' : '−'}${m.qty}</span>
      </div>`;
    }).join('')}</div>` : '<div class="empty">مفيش حركات لسه</div>'}
  `;

  el.querySelectorAll('#whSeg button').forEach((b) => { b.onclick = () => { whId = b.dataset.wh; render(el); }; });
  el.querySelector('#btnIn').onclick = () => movementModal('in', () => render(el));
  el.querySelector('#btnOut').onclick = () => movementModal('out', () => render(el));
  el.querySelector('#btnMove').onclick = () => transferModal(() => render(el));
  if (param === 'in') {
    history.replaceState(null, '', '#/stock');
    movementModal('in', () => render(el));
  }
}

export function openInFor(itemId, after) { movementModal('in', after, itemId); }

export function movementModal(dir, after, presetItemId) {
  const items = activeItems();
  const reasons = dir === 'in' ? IN_REASONS : OUT_REASONS;
  const m = modal({
    title: dir === 'in' ? 'دخول بضاعة' : 'خروج بضاعة',
    body: `
      <label class="field"><span>الصنف</span>
        <select class="input" id="mItem">${items.map((i) => `<option value="${i.id}">${esc(i.name)} (رصيد ${stockOf(i.id, whId)})</option>`).join('')}</select>
      </label>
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
        label: 'حفظ', cls: dir === 'in' ? 'btn-ok' : 'btn-primary', onClick: async () => {
          const itemId = m.el.querySelector('#mItem').value;
          const qty = num(m.el.querySelector('#mQty').value);
          const reason = m.el.querySelector('#mReason').value;
          const date = m.el.querySelector('#mDate').value || dayKey(new Date());
          if (!itemId || qty <= 0) { toast('اكتب كمية صح', 'err'); return false; }
          await add('movements', {
            itemId, warehouseId: whId, dir, reason, qty,
            date: date + 'T' + new Date().toTimeString().slice(0, 8),
            note: m.el.querySelector('#mNote').value.trim(),
          });
          toast('اتسجلت الحركة', 'ok');
          after && after();
        }
      },
    ],
  });
  if (presetItemId) {
    const sel = m.el.querySelector('#mItem');
    if (sel) sel.value = presetItemId;
    const qty = m.el.querySelector('#mQty');
    if (qty) setTimeout(() => { try { qty.focus(); } catch (e) {} }, 120);
  }
}

export function transferModal(after) {
  const whs = activeWarehouses();
  const items = activeItems();
  if (whs.length < 2) {
    toast('محتاج أكتر من مخزن للتحويل — ضيف مخزن من الإعدادات', 'err');
    return;
  }
  const m = modal({
    title: 'تحويل بين المخازن',
    body: `
      <label class="field"><span>من مخزن</span>
        <select class="input" id="tFrom">${whs.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
      </label>
      <label class="field"><span>إلى مخزن</span>
        <select class="input" id="tTo">${whs.map((w) => `<option value="${w.id}" ${w.id !== whs[0].id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select>
      </label>
      <label class="field"><span>الصنف</span>
        <select class="input" id="tItem">${items.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select>
      </label>
      <label class="field"><span>الكمية</span><input class="input" id="tQty" inputmode="decimal" placeholder="0" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'تحويل', cls: 'btn-primary', onClick: async () => {
          const from = m.el.querySelector('#tFrom').value;
          const to = m.el.querySelector('#tTo').value;
          const itemId = m.el.querySelector('#tItem').value;
          const qty = num(m.el.querySelector('#tQty').value);
          if (from === to) { toast('اختار مخزنين مختلفين', 'err'); return false; }
          if (qty <= 0) { toast('اكتب كمية', 'err'); return false; }
          const tid = uid('tr');
          const now = new Date().toISOString();
          await add('movements', { id: tid + '-out', itemId, warehouseId: from, dir: 'out', reason: 'transfer', qty, date: now, transferId: tid, note: 'تحويل مخزن' });
          await add('movements', { id: tid + '-in', itemId, warehouseId: to, dir: 'in', reason: 'transfer', qty, date: now, transferId: tid, note: 'تحويل مخزن' });
          toast('اتحولت', 'ok');
          after && after();
        }
      },
    ],
  });
}
