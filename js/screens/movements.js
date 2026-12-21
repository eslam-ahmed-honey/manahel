// آخر الحركات — كل دخول وخروج بضاعة في مكان واحد
import { S, itemById } from '../state.js?v=1797889820';
import { esc, num, fmtDate, fmtTime, toDate } from '../util.js?v=1797889820';
import { icon } from '../icons.js?v=1797889820';
import { reasonLabel } from './stock.js?v=1797889820';

let filter = 'all';
let fromDate = '';
let untilDate = '';

const typeLabel = (m) => {
  if (m.dir === 'in') {
    if (m.reason === 'production') return 'إنتاج';
    if (m.reason === 'purchase') return 'شراء بضاعة';
    if (m.reason === 'sale_return') return 'مرتجع بيع';
    if (m.reason === 'adjust_in') return 'تسوية زيادة';
    return 'إضافة بضاعة';
  }
  if (m.reason === 'sale') return 'بيع';
  return 'خروج — ' + (reasonLabel(m.reason) || 'خروج');
};

/* رصيد الصنف بعد كل حركة (بالترتيب الزمني) */
function balances() {
  const map = new Map();
  const perItem = new Map();
  const sorted = S.movements.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const m of sorted) {
    const cur = perItem.get(m.itemId) || 0;
    const next = cur + (m.dir === 'in' ? num(m.qty) : -num(m.qty));
    perItem.set(m.itemId, next);
    map.set(m.id || (m.itemId + m.date), Math.round(next * 100) / 100);
  }
  return map;
}

export function render(el) {
  const bal = balances();
  let rows = S.movements.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  if (filter === 'in') rows = rows.filter((m) => m.dir === 'in');
  if (filter === 'out') rows = rows.filter((m) => m.dir !== 'in');
  if (fromDate) { const f = new Date(fromDate + 'T00:00:00'); rows = rows.filter((m) => (toDate0(m.date) >= f)); }
  if (untilDate) { const t = new Date(untilDate + 'T23:59:59'); rows = rows.filter((m) => (toDate0(m.date) <= t)); }

  const shown = rows.slice(0, 200);
  const inTotal = rows.filter((m) => m.dir === 'in').reduce((a, m) => a + num(m.qty), 0);
  const outTotal = rows.filter((m) => m.dir !== 'in').reduce((a, m) => a + num(m.qty), 0);

  el.innerHTML = `
    <div class="seg" id="mvSeg" style="margin-bottom:10px">
      <button data-f="all" class="${filter === 'all' ? 'on' : ''}">الكل</button>
      <button data-f="in" class="${filter === 'in' ? 'on' : ''}">دخول</button>
      <button data-f="out" class="${filter === 'out' ? 'on' : ''}">خروج</button>
    </div>
    <div class="grid2" style="margin-bottom:12px">
      <label class="field"><span>من تاريخ</span><input class="input" id="mvFrom" type="date" value="${esc(fromDate)}" /></label>
      <label class="field"><span>إلى تاريخ</span><input class="input" id="mvTo" type="date" value="${esc(untilDate)}" /></label>
    </div>
    <div class="stats" style="margin-bottom:12px">
      <div class="stat ok"><div class="k">إجمالي الداخل</div><div class="v">${Math.round(inTotal * 100) / 100}</div></div>
      <div class="stat danger"><div class="k">إجمالي الخارج</div><div class="v">${Math.round(outTotal * 100) / 100}</div></div>
    </div>
    ${shown.length ? `<div class="list">${shown.map((m) => {
      const it = itemById(m.itemId);
      const isIn = m.dir === 'in';
      const qty = num(m.qty);
      const b = bal.get(m.id || (m.itemId + m.date));
      return `<div class="list-row mv-row">
        <span class="ico-box" style="color:${isIn ? 'var(--ok)' : 'var(--danger)'}">${icon(isIn ? 'arrowIn' : 'arrowOut')}</span>
        <span class="grow">
          <span class="t">${esc(it ? it.name : 'صنف محذوف')}</span>
          <span class="s">${esc(typeLabel(m))} • ${fmtDate(m.date)} ${fmtTime(m.date)}${m.note ? ' • ' + esc(m.note) : ''}</span>
        </span>
        <span class="mv-nums">
          <span class="q" style="color:${isIn ? '#1F7A4D' : '#C0392B'}">${isIn ? '+' : '−'}${qty}</span>
          <span class="bal">الرصيد ${b == null ? '—' : b}</span>
        </span>
      </div>`;
    }).join('')}</div>` : '<div class="empty">مفيش حركات في الفترة دي</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#mvSeg button').forEach((b) => {
    b.onclick = () => { filter = b.dataset.f; render(el); };
  });
  const f = el.querySelector('#mvFrom');
  const t = el.querySelector('#mvTo');
  if (f) f.onchange = () => { fromDate = f.value; render(el); };
  if (t) t.onchange = () => { untilDate = t.value; render(el); };
}

function toDate0(v) { return toDate(v) || new Date(0); }
