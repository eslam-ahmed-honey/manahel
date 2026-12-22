// تعديل الأسعار: زيادة كل الأسعار بنسبة واحدة مرة واحدة
import { S, activeItems } from '../state.js?v=1797965486';
import { add, update } from '../db.js?v=1797965486';
import { esc, EGP, num, toast, vibrate, fmtDate, fmtTime } from '../util.js?v=1797965486';
import { icon } from '../icons.js?v=1797965486';

const KEY = 'priceUndo.v1';
let pct = 10;
let scope = 'both'; // retail | wholesale | both
let snapshot = null;

function loadSnapshot() {
  if (snapshot) return snapshot;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.prices) || !s.prices.length) return null;
    snapshot = s;
    return s;
  } catch (e) { return null; }
}

const isGram = (it) => String((it && it.unitLabel) || '').trim() === 'جرام';

/* الجرام بخانتين عشريتين، والكيلو/الوحدة لأقرب جنيه */
function roundPrice(it, v) {
  const x = Number(v) || 0;
  return isGram(it) ? Math.round(x * 100) / 100 : Math.round(x);
}

function rows() {
  return activeItems().map((it) => {
    const oldR = num(it.retailPrice);
    const oldW = num(it.wholesalePrice);
    const newR = roundPrice(it, oldR * (1 + pct / 100));
    const newW = roundPrice(it, oldW * (1 + pct / 100));
    const rChanged = scope !== 'wholesale' && newR !== oldR;
    const wChanged = scope !== 'retail' && newW !== oldW;
    return { it, oldR, oldW, newR, newW, rChanged, wChanged, changed: rChanged || wChanged };
  });
}

export function render(el) {
  const list = rows();
  const changed = list.filter((r) => r.changed);
  const snap = loadSnapshot();
  const showR = scope !== 'wholesale';
  const showW = scope !== 'retail';

  el.innerHTML = `
    <div class="card" style="padding:14px">
      <div style="font-size:13px;color:var(--muted);font-weight:700;margin-bottom:8px">النسبة</div>
      <div class="row" style="gap:8px">
        <div class="seg" id="pctSeg" style="flex:1">
          ${[5, 10, 15].map((p) => `<button data-pct="${p}" class="${pct === p ? 'on' : ''}">${p}%</button>`).join('')}
        </div>
        <input class="input" id="pctIn" type="number" inputmode="decimal" min="0" step="0.5"
          value="${pct}" style="width:96px;text-align:center;font-weight:800" aria-label="نسبة الزيادة" />
      </div>
      <div style="font-size:13px;color:var(--muted);font-weight:700;margin:14px 0 8px">تطبق على</div>
      <div class="seg" id="scopeSeg">
        <button data-scope="both" class="${scope === 'both' ? 'on' : ''}">الاتنين</button>
        <button data-scope="retail" class="${scope === 'retail' ? 'on' : ''}">قطاعي</button>
        <button data-scope="wholesale" class="${scope === 'wholesale' ? 'on' : ''}">جملة</button>
      </div>
    </div>

    <div class="sec-title"><h2>المعاينة</h2><span class="hint">${changed.length} صنف هيتغير من ${list.length}</span></div>
    <div class="list">
      ${list.map((r) => `
        <div class="list-row" style="align-items:flex-start">
          <span class="grow">
            <span class="t">${esc(r.it.name)}</span>
            <span class="s" style="display:block;margin-top:4px;white-space:normal">
              ${showR ? `<span style="opacity:${r.rChanged ? 1 : 0.45}">قطاعي ${EGP(r.oldR)} ← <b style="color:${r.rChanged ? '#B4700F' : 'inherit'}">${EGP(r.newR)}</b></span>` : ''}
              ${showR && showW ? '<span style="color:var(--line)"> • </span>' : ''}
              ${showW ? `<span style="opacity:${r.wChanged ? 1 : 0.45}">جملة ${EGP(r.oldW)} ← <b style="color:${r.wChanged ? '#B4700F' : 'inherit'}">${EGP(r.newW)}</b></span>` : ''}
            </span>
          </span>
        </div>`).join('')}
    </div>

    <div class="row" style="gap:8px;margin:16px 0 8px">
      <button class="btn btn-primary btn-xl" id="applyBtn" style="flex:2" ${changed.length ? '' : 'disabled'}>
        ${icon('check', 'ic-sm')} طبّق على ${changed.length} صنف
      </button>
      ${snap ? `<button class="btn btn-ghost btn-xl" id="undoBtn" style="flex:1">تراجع</button>` : ''}
    </div>
    ${snap ? `<div class="hint" style="text-align:center;font-size:12px;color:var(--muted)">آخر تعديل: ${esc(String(snap.pct))}% — ${esc(fmtDate(snap.at))} ${esc(fmtTime(snap.at))}</div>` : ''}
    <div class="hint" style="margin-top:10px;font-size:12px;color:var(--muted);line-height:1.7">
      الفواتير القديمة مش بتتأثر — كل فاتورة محفوظة بسعرها اللي اتباعت بيه.
    </div>
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#pctSeg button').forEach((b) => {
    b.onclick = () => { pct = num(b.dataset.pct); render(el); };
  });
  const pin = el.querySelector('#pctIn');
  pin.onchange = () => {
    const v = Math.max(0, num(pin.value));
    pct = Math.round(v * 100) / 100;
    render(el);
  };
  pin.onfocus = () => pin.select();
  el.querySelectorAll('#scopeSeg button').forEach((b) => {
    b.onclick = () => { scope = b.dataset.scope; render(el); };
  });
  const applyBtn = el.querySelector('#applyBtn');
  if (applyBtn) applyBtn.onclick = () => doApply(el);
  const undoBtn = el.querySelector('#undoBtn');
  if (undoBtn) undoBtn.onclick = () => doUndo(el);
}

async function doApply(el) {
  const list = rows().filter((r) => r.changed);
  if (!list.length) { toast('مفيش حاجة هتتغير'); return; }
  const snap = {
    at: new Date().toISOString(),
    pct,
    scope,
    prices: activeItems().map((it) => ({
      id: it.id,
      retailPrice: num(it.retailPrice),
      wholesalePrice: num(it.wholesalePrice),
    })),
  };
  // النسخة الاحتياطية بتتحفظ قبل أي تعديل، عشان «تراجع» يشتغل حتى لو حصلت مشكلة في النص
  snapshot = snap;
  localStorage.setItem(KEY, JSON.stringify(snap));
  applyBtnBusy(el, true);
  try {
    await Promise.all(list.map((r) => {
      const patch = {};
      if (r.rChanged) patch.retailPrice = r.newR;
      if (r.wChanged) patch.wholesalePrice = r.newW;
      return update('items', r.it.id, patch);
    }));
    await add('movements', {
      itemId: '',
      warehouseId: '',
      dir: 'in',
      reason: 'price_change',
      qty: 0,
      date: new Date().toISOString(),
      note: 'تعديل أسعار ' + pct + '%',
    });
    vibrate(16);
    toast('اتغيرت أسعار ' + list.length + ' صنف', 'ok');
    render(el);
  } catch (e) {
    console.error(e);
    toast('حصلت مشكلة — جزء من الأسعار ممكن يكون اتغير', 'err');
    render(el);
  }
}

async function doUndo(el) {
  const s = loadSnapshot();
  if (!s) return;
  try {
    await Promise.all(s.prices.map((p) => update('items', p.id, { retailPrice: p.retailPrice, wholesalePrice: p.wholesalePrice })));
    await add('movements', {
      itemId: '',
      warehouseId: '',
      dir: 'in',
      reason: 'price_change',
      qty: 0,
      date: new Date().toISOString(),
      note: 'تراجع عن تعديل أسعار ' + s.pct + '%',
    });
    snapshot = null;
    localStorage.removeItem(KEY);
    vibrate(16);
    toast('رجعت الأسعار زي ما كانت', 'ok');
  } catch (e) {
    console.error(e);
    toast('مش قادر أرجّع الأسعار', 'err');
  }
  render(el);
}

function applyBtnBusy(el, busy) {
  const b = el.querySelector('#applyBtn');
  if (!b) return;
  b.disabled = busy;
  if (busy) b.textContent = 'بيطبق…';
}
