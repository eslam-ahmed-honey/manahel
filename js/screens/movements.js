// آخر الحركات — كل دخول وخروج بضاعة في مكان واحد
import { S, itemById, stockOf } from '../state.js?v=1797967870';
import { esc, num, qtyTxt, fmtDateShort, fmtTime, toDate, toast, modal } from '../util.js?v=1797967870';
import { icon } from '../icons.js?v=1797967870';
import { update } from '../db.js?v=1797967870';
import { reasonLabel } from './stock.js?v=1797967870';

let filter = 'all';
let fromDate = '';
let untilDate = '';

const typeLabel = (m) => {
  if (m.reason === 'price_change') return 'تعديل أسعار';
  if (m.dir === 'in') {
    if (m.reason === 'sale_cancel') return 'إلغاء بيعة';
    if (m.reason === 'production') return 'إنتاج';
    if (m.reason === 'purchase') return 'شراء بضاعة';
    if (m.reason === 'sale_return') return 'مرتجع بيع';
    if (m.reason === 'sale_edit') return 'تعديل فاتورة';
    if (m.reason === 'adjust_in') return 'تسوية زيادة';
    return 'إضافة بضاعة';
  }
  if (m.reason === 'sale') return 'بيع';
  if (m.reason === 'sale_edit') return 'تعديل فاتورة';
  return 'خروج — ' + (reasonLabel(m.reason) || 'خروج');
};

/* رصيد الصنف بعد كل حركة (بالترتيب الزمني) */
function balances() {
  const map = new Map();
  const perItem = new Map();
  const sorted = S.movements.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const m of sorted) {
    if (m.canceled) continue;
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
  const live = rows.filter((m) => !m.canceled);
  const inTotal = live.filter((m) => m.dir === 'in').reduce((a, m) => a + num(m.qty), 0);
  const outTotal = live.filter((m) => m.dir !== 'in').reduce((a, m) => a + num(m.qty), 0);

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
      const unit = (it && it.unitLabel) || '';
      const isPrice = m.reason === 'price_change';
      const canCancel = isIn && !m.canceled && !isPrice;
      if (isPrice) {
        return `<div class="list-row mv-row">
          <span class="grow">
            <span class="t">الأسعار</span>
            <span class="s">${esc(m.note || 'تعديل أسعار')} • ${fmtDateShort(m.date)} — ${fmtTime(m.date)}</span>
          </span>
          <span class="mv-nums"><span class="bal">—</span></span>
        </div>`;
      }
      return `<div class="list-row mv-row" style="${m.canceled ? 'opacity:.55' : ''}">
        <span class="grow">
          <span class="t">${esc(it ? it.name : 'صنف محذوف')}${m.canceled ? ' <span class="badge danger" style="font-size:10px">محذوفة</span>' : ''}</span>
          <span class="s">${esc(typeLabel(m))} • ${fmtDateShort(m.date)} — ${fmtTime(m.date)}${m.note ? ' • ' + esc(m.note) : ''}</span>
        </span>
        <span class="mv-nums">
          <span class="q" style="color:${m.canceled ? '#8A8078' : (isIn ? '#1F7A4D' : '#C0392B')};${m.canceled ? 'text-decoration:line-through' : ''}">${isIn ? '+' : '−'}${qtyTxt(qty)}</span>
          <span class="bal">${m.canceled ? 'اتلغت — الرصيد رجع' : 'الرصيد ' + (b == null ? '—' : qtyTxt(b))}</span>
        </span>
        ${canCancel ? `<button class="btn btn-ghost mv-cancel" data-cancel="${esc(m.id)}" aria-label="إلغاء الإضافة" style="flex:0 0 auto;padding:8px 10px;min-height:38px;font-size:12px">${icon('trash', 'ic-sm')}</button>` : ''}
      </div>`;
    }).join('')}</div>` : '<div class="empty">مفيش حركات في الفترة دي</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#mvSeg button').forEach((b) => {
    b.onclick = () => { filter = b.dataset.f; render(el); };
  });
  el.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.onclick = async () => {
      const m = S.movements.find((x) => x.id === btn.dataset.cancel);
      if (!m) return;
      const it = itemById(m.itemId);
      const unit = (it && it.unitLabel) || '';
      const nm = String(it ? it.name : 'الصنف').split('—')[0].trim() || 'الصنف';
      const qty = num(m.qty);
      const avail = stockOf(m.itemId, m.warehouseId);
      const after = Math.round((avail - qty) * 1000) / 1000;
      const warn = after < 0
        ? `<p style="margin:8px 0 0;color:#8A8078;font-size:12px">هيخصم كمان ${qtyTxt(qty)} — الرصيد هيبقى ${qtyTxt(after)} بالسالب</p>`
        : '';
      const ok = await askCancel('هترجّع ' + qtyTxt(qty) + ' ' + unit + ' من ' + nm + ' — متأكد؟', warn);
      if (!ok) return;
      await update('movements', m.id, { canceled: true, canceledAt: new Date().toISOString() });
      toast('اتلغت الإضافة والرصيد اترجع', 'ok');
      render(el);
    };
  });
  const f = el.querySelector('#mvFrom');
  const t = el.querySelector('#mvTo');
  if (f) f.onchange = () => { fromDate = f.value; render(el); };
  if (t) t.onchange = () => { untilDate = t.value; render(el); };
}

/* تأكيد واحد بس: سطر + زرار «امسح» */
function askCancel(text, extra) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title: 'مسح الحركة',
      body: `<p style="margin:0;color:#5A4A33;font-size:15px">${esc(text)}</p>${extra || ''}`,
      actions: [
        { label: 'رجوع', cls: 'btn-ghost', onClick: () => { done = true; resolve(false); } },
        { label: 'امسح', cls: 'btn-danger', onClick: () => { done = true; resolve(true); } },
      ],
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el) && !done) { done = true; resolve(false); obs.disconnect(); } });
    obs.observe(document.getElementById('modalRoot'), { childList: true });
  });
}

function toDate0(v) { return toDate(v) || new Date(0); }
