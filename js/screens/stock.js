// المخزن
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, itemById, minStockOf, costPerUnitOf } from '../state.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, toast, modal, fmtDate, fmtTime, uid, dayKey, unitOptionsHtml, resolveUnit, vibrate } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { exportStock } from '../excel.js?v=1798158000';

const IN_REASONS = { production: 'إنتاج', purchase: 'شراء', sale_return: 'مرتجع بيع', adjust_in: 'تسوية زيادة', count_in: 'تسوية جرد', sale_cancel: 'إلغاء بيعة', sale_edit: 'تعديل فاتورة' };
const OUT_REASONS = { damage: 'تالف', gift: 'هدية', personal: 'استهلاك شخصي', adjust_out: 'تسوية نقص', count_out: 'تسوية جرد', sample: 'عينة', sale_edit: 'تعديل فاتورة' };
export const reasonLabel = (r) => IN_REASONS[r] || OUT_REASONS[r] || r || '';

let whId = null;
let q = '';

const STOCK_CSS = `
.stk-search{display:flex;gap:8px;margin-bottom:12px}
.stk-search-box{position:relative;flex:1;min-width:0}
.stk-search-box input{width:100%;height:46px;border-radius:13px;border:1px solid var(--line);background:var(--card);
  font-family:inherit;font-size:15px;font-weight:700;color:var(--ink);padding:0 40px 0 12px}
.stk-search-box input:focus{outline:none;border-color:var(--honey)}
.stk-search-box .ic{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted);display:grid;place-items:center}
.stk-add{height:46px;padding:0 14px;border:0;border-radius:13px;font-family:inherit;font-size:14px;font-weight:900;color:#fff;
  background:linear-gradient(160deg,var(--honey-2),var(--honey));box-shadow:0 6px 16px color-mix(in srgb,var(--honey) 30%,transparent);white-space:nowrap}
.stk-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:349px){.stk-grid{grid-template-columns:minmax(0,1fr)}}
@media(min-width:760px){.stk-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.stk-card{position:relative;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:10px 10px 9px;
  box-shadow:var(--shadow-sm);display:flex;flex-direction:column;gap:7px;overflow:hidden}
.stk-card::before{content:"";position:absolute;top:0;right:0;left:0;height:3px;background:var(--ok)}
.stk-card.low::before{background:#B4700F}
.stk-card.out::before{background:#8A8078}
.stk-card.neg::before{background:var(--danger)}
.stk-card.neg{border-color:color-mix(in srgb,var(--danger) 35%,var(--line));background:color-mix(in srgb,var(--danger-soft) 45%,var(--card))}
.stk-nm{font-size:12.5px;font-weight:900;line-height:1.4;color:var(--ink);min-height:35px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.stk-mid{display:flex;align-items:baseline;gap:5px;flex-wrap:wrap}
.stk-badge{font-size:10px;font-weight:900;padding:3px 6px;border-radius:7px;white-space:nowrap;flex:0 0 auto}
.stk-card.low .stk-badge{background:color-mix(in srgb,#B4700F 14%,transparent);color:#8A5406}
.stk-card.out .stk-badge{background:color-mix(in srgb,#8A8078 16%,transparent);color:#6E6459}
.stk-card.neg .stk-badge{background:color-mix(in srgb,var(--danger) 14%,transparent);color:#8A2A20}
.stk-in{flex:0 0 auto;min-width:0;padding:0;border:0;background:none;font-family:inherit;font-size:25px;font-weight:900;
  color:var(--ink);font-variant-numeric:tabular-nums;padding:0;line-height:1.1}
.stk-in:focus{outline:none}
.stk-unit{font-size:12px;font-weight:800;color:var(--muted);white-space:nowrap}
.stk-prices{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11.5px;font-weight:700;color:var(--muted)}
.stk-prices b{font-weight:900;color:var(--ink-2)}
.stk-loss{color:#C0392B;font-weight:900}
.stk-step{display:flex;gap:6px;margin-top:auto}
.stk-step button{flex:1;height:38px;border:1px solid var(--line);border-radius:10px;background:var(--card-2);
  font-family:inherit;font-size:19px;font-weight:900;color:var(--ink-2);line-height:1}
.stk-step button:active{background:color-mix(in srgb,var(--honey) 12%,var(--card-2))}
.stk-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px}
.stk-tool{display:flex;align-items:center;justify-content:center;gap:5px;height:40px;border:1px solid var(--line);
  border-radius:11px;background:var(--card);font-family:inherit;font-size:12.5px;font-weight:800;color:var(--ink-2);padding:0 4px}
.stk-tool:active{background:var(--card-2)}
.stk-empty{grid-column:1/-1;text-align:center;padding:26px 10px;color:var(--muted);font-weight:700;font-size:14px}
`;

function ensureStyles() {
  let st = document.getElementById('stockStyles');
  if (!st) { st = document.createElement('style'); st.id = 'stockStyles'; document.head.appendChild(st); }
  st.textContent = STOCK_CSS;
}

export function render(el) {
  ensureStyles();
  const whs = activeWarehouses();
  if (!whId || !whs.some((w) => w.id === whId)) whId = mainWarehouse().id;
  const items = activeItems();
  const rows = items.map((it) => ({ it, q: stockOf(it.id, whId) }));
  const totalKg = rows.reduce((a, r) => a + (num(r.it.weightKg) > 0 ? r.q * num(r.it.weightKg) : 0), 0);
  const negatives = rows.filter((r) => r.q < 0);
  const nq = String(q || '').trim().toLowerCase();
  const shown = nq
    ? rows.filter((r) => String(r.it.name || '').toLowerCase().includes(nq) || String(r.it.type || '').toLowerCase().includes(nq))
    : rows;

  el.innerHTML = `
    ${whs.length > 1 ? `<div class="seg" id="whSeg" style="margin-bottom:10px">
      ${whs.map((w) => `<button data-wh="${w.id}" class="${w.id === whId ? 'on' : ''}">${esc(w.name)}</button>`).join('')}
    </div>` : ''}

    <div class="stk-search">
      <div class="stk-search-box">
        <input id="stkQ" placeholder="دوّر على صنف…" value="${esc(q)}" autocomplete="off" />
        <span class="ic">${icon('sell', 'ic-sm')}</span>
      </div>
      <button class="stk-add" id="stkAdd" type="button">+ صنف</button>
    </div>

    <div class="grid3 stock-actions" style="margin-bottom:10px">
      <button class="btn btn-ok" id="btnIn" style="grid-column:span 2">${icon('arrowIn', 'ic-sm')} إضافة بضاعة</button>
      <button class="btn btn-danger" id="btnOut">${icon('arrowOut', 'ic-sm')} خروج</button>
    </div>
    <button class="btn btn-primary btn-block" id="btnSupply" style="margin-bottom:10px">${icon('transfer', 'ic-sm')} توريد من مورد — البضاعة تدخل المخزن</button>
    <div class="stk-tools">
      <button class="stk-tool" id="mvLink">${icon('transfer', 'ic-sm')} الحركات</button>
      <button class="stk-tool" id="priceAdjLink">${icon('money', 'ic-sm')} الأسعار</button>
      <button class="stk-tool" id="stockXls">${icon('download', 'ic-sm')} إكسيل</button>
    </div>

    ${negatives.length ? `<div class="card" style="background:var(--danger-soft);color:#C0392B;font-weight:800;font-size:13px;margin-bottom:10px">فيه رصيد بالسالب — راجعه${negatives.length > 1 ? ' (' + negatives.length + ' أصناف)' : ''}</div>` : ''}

    <div class="sec-title"><h2>${nq ? 'نتيجة البحث' : 'الأصناف'}</h2><span class="hint">${shown.length} صنف • ${qtyTxt(Math.round(totalKg * 100) / 100)} كيلو</span></div>
    <div class="stk-grid">
      ${shown.length ? shown.map(({ it, q: qty }) => {
        const st = qty < 0 ? 'neg' : qty === 0 ? 'out' : qty <= minStockOf(it) ? 'low' : 'ok';
        const badge = st === 'neg' ? 'سالب' : st === 'out' ? 'خلص' : st === 'low' ? 'قرب يخلص' : '';
        return `<div class="stk-card stk-row ${st}" data-row="${it.id}">
          <div class="stk-nm">${esc(it.name)}</div>
          <div class="stk-mid">
            <input class="stk-in" data-stk inputmode="decimal" autocomplete="off" value="${qtyTxt(qty)}" style="width:${Math.max(1.6, String(qtyTxt(qty)).length * 0.66)}em" aria-label="رصيد ${esc(it.name)}" />
            <span class="stk-unit">${esc(it.unitLabel || '')}</span>
            ${badge ? `<span class="stk-badge">${badge}</span>` : ''}
          </div>
          <div class="stk-prices">
            <span>قطاعي <b>${EGP(it.retailPrice)}</b></span>
            ${num(it.wholesalePrice) > 0 ? `<span>جملة <b>${EGP(it.wholesalePrice)}</b></span>` : ''}
            ${(() => { const cpu = costPerUnitOf(it); const rp = num(it.retailPrice); return cpu !== null && rp > 0 && cpu >= rp ? `<span class="stk-loss">التكلفة أعلى من البيع</span>` : ''; })()}
          </div>
          <div class="stk-step">
            <button data-act="minus" type="button" aria-label="أنقص">−</button>
            <button data-act="plus" type="button" aria-label="زود">+</button>
          </div>
        </div>`;
      }).join('') : `<div class="stk-empty">مفيش صنف بالاسم ده</div>`}
    </div>
    <div style="height:16px"></div>
  `;

  el.querySelectorAll('#whSeg button').forEach((b) => { b.onclick = () => { whId = b.dataset.wh; render(el); }; });
  const search = el.querySelector('#stkQ');
  search.oninput = () => {
    q = search.value;
    const pos = search.selectionStart;
    render(el);
    const n = el.querySelector('#stkQ');
    if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} }
  };
  const addBtn = el.querySelector('#stkAdd');
  if (addBtn) addBtn.onclick = () => {
    movementModal('in', () => render(el));
    const sel = document.querySelector('#mItem');
    if (sel) { sel.value = '__new'; sel.dispatchEvent(new Event('change')); }
  };
  el.querySelector('#btnIn').onclick = () => movementModal('in', () => render(el));
  const supBtn = el.querySelector('#btnSupply');
  if (supBtn) supBtn.onclick = () => { location.hash = '#/supply'; };
  el.querySelector('#btnOut').onclick = () => movementModal('out', () => render(el));
  bindQuickStock(el, shown);
  const mvBtn = el.querySelector('#mvLink');
  if (mvBtn) mvBtn.onclick = () => { location.hash = '#/movements'; };
  const paBtn = el.querySelector('#priceAdjLink');
  if (paBtn) paBtn.onclick = () => { location.hash = '#/priceadjust'; };
  const stockXls = el.querySelector('#stockXls');
  if (stockXls) stockXls.onclick = async () => {
    try { const r = await exportStock(); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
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
