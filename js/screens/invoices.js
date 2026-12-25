// أرشيف الفواتير — كل بيعة فاتورة مستقلة، وترجع لأي فاتورة في أي وقت
import { S, invoiceRemaining } from '../state.js?v=1798158000';
import { esc, EGP, num, fmtDateShort, fmtTime, toDate, toast } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { showInvoice, collectInvoice } from '../ui.js?v=1798158000';
import { exportInvoices } from '../excel.js?v=1798158000';
import { delBtn, selBox, selBar, bindSelection } from '../purge.js?v=1798158000';

let q = '';
let fromDate = '';
let untilDate = '';
let type = 'all';
let status = 'all';
const sel = new Set();

export function render(el) {
  const all = S.invoices.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  let rows = all;
  if (type !== 'all') rows = rows.filter((i) => (i.channel || 'retail') === type);
  if (status === 'saved') rows = rows.filter((i) => !i.canceled);
  if (status === 'canceled') rows = rows.filter((i) => i.canceled);
  if (fromDate) { const f = new Date(fromDate + 'T00:00:00'); rows = rows.filter((i) => (toDate(i.date) || new Date(0)) >= f); }
  if (untilDate) { const t = new Date(untilDate + 'T23:59:59'); rows = rows.filter((i) => (toDate(i.date) || new Date(0)) <= t); }
  if (q.trim()) {
    const s = q.trim().toLowerCase();
    rows = rows.filter((i) => String(i.number || '').toLowerCase().includes(s) || String(i.customerName || '').toLowerCase().includes(s));
  }

  const shown = rows.slice(0, 300);
  const savedTotal = rows.filter((i) => !i.canceled).reduce((a, i) => a + num(i.total), 0);

  el.innerHTML = `
    <div style="position:relative;margin-bottom:10px">
      <input class="input" id="invQ" placeholder="دوّر برقم الفاتورة أو اسم العميل…" value="${esc(q)}" style="padding-left:44px" />
      <span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--muted);display:grid;place-items:center">${icon('sell', 'ic-sm')}</span>
    </div>
    <div class="seg" id="invType" style="margin-bottom:8px">
      <button data-t="all" class="${type === 'all' ? 'on' : ''}">كل الأنواع</button>
      <button data-t="retail" class="${type === 'retail' ? 'on' : ''}">قطاعي</button>
      <button data-t="wholesale" class="${type === 'wholesale' ? 'on' : ''}">جملة</button>
    </div>
    <div class="seg" id="invStatus" style="margin-bottom:10px">
      <button data-s="all" class="${status === 'all' ? 'on' : ''}">الكل</button>
      <button data-s="saved" class="${status === 'saved' ? 'on' : ''}">محفوظة</button>
      <button data-s="canceled" class="${status === 'canceled' ? 'on' : ''}">ملغية</button>
    </div>
    <div class="grid2" style="margin-bottom:12px">
      <label class="field"><span>من تاريخ</span><input class="input" id="invFrom" type="date" value="${esc(fromDate)}" /></label>
      <label class="field"><span>إلى تاريخ</span><input class="input" id="invTo" type="date" value="${esc(untilDate)}" /></label>
    </div>

    <div class="stats" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">عدد الفواتير</div><div class="v">${rows.length}</div></div>
      <div class="stat ok"><div class="k">إجمالي المحفوظة</div><div class="v">${EGP(savedTotal)}</div></div>
    </div>

    <button class="btn btn-ghost btn-block" id="invXls" style="margin-bottom:12px">${icon('download', 'ic-sm')} تصدير إكسيل</button>

    ${selBar(shown.filter((i) => sel.has(i.id)).length, shown.filter((i) => sel.has(i.id)).reduce((a, i) => a + num(i.total), 0))}

    ${shown.length ? `<div class="list">${shown.map((inv) => {
      const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
      const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
      return `<div class="list-row inv-row" data-inv="${inv.id}" style="cursor:pointer;flex-wrap:wrap">
        ${selBox(inv.id, sel.has(inv.id))}
        <span class="grow">
          <span class="t">${esc(inv.number || '')}${inv.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span>
          <span class="s">${fmtDateShort(inv.date)} ${fmtTime(inv.date)} • ${esc(inv.customerName || 'عميل نقدي')} • ${ch} / ${pay}</span>
        </span>
        <span class="end" style="${inv.canceled ? 'text-decoration:line-through;color:var(--muted)' : ''}">${EGP(inv.total)}</span>
        ${delBtn('invoice', inv.id, true)}
        ${(!inv.canceled && inv.payment === 'credit' && invoiceRemaining(inv) > 0.5) ? `<div style="flex:0 0 100%;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;padding-top:7px;border-top:1px dashed var(--line)">
          <span style="font-size:13.5px;font-weight:900;color:var(--danger)">فاضل ${EGP(invoiceRemaining(inv))}</span>
          <button class="btn btn-ok btn-sm" data-collect="${inv.id}" type="button">تحصيل</button>
        </div>` : ''}
      </div>`;
    }).join('')}</div>` : '<div class="empty">مفيش فواتير بالفلتر ده</div>'}
    ${rows.length > shown.length ? `<div class="hint" style="text-align:center;margin-top:10px">بيظهر أول ${shown.length} فاتورة — استخدم الفلتر لو عايز توصل لفاتورة أقدم</div>` : ''}
    <div style="height:20px"></div>
  `;

  el.querySelector('#invXls').onclick = async () => {
    try { const r = await exportInvoices(); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
  const search = el.querySelector('#invQ');
  search.oninput = () => {
    q = search.value;
    const pos = search.selectionStart;
    render(el);
    const n = el.querySelector('#invQ');
    if (n) { n.focus(); n.setSelectionRange(pos, pos); }
  };

  el.querySelectorAll('#invType button').forEach((b) => { b.onclick = () => { type = b.dataset.t; render(el); }; });
  el.querySelectorAll('#invStatus button').forEach((b) => { b.onclick = () => { status = b.dataset.s; render(el); }; });
  const f = el.querySelector('#invFrom');
  const t = el.querySelector('#invTo');
  if (f) f.onchange = () => { fromDate = f.value; render(el); };
  if (t) t.onchange = () => { untilDate = t.value; render(el); };

  el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => {
      const inv = S.invoices.find((i) => i.id === row.dataset.inv);
      if (inv) showInvoice(inv);
    };
  });
  el.querySelectorAll('[data-collect]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const inv = S.invoices.find((i) => i.id === b.dataset.collect);
      if (inv) collectInvoice(inv, () => render(el));
    };
  });
  bindSelection(el, sel, {
    kind: 'invoice',
    allIds: () => shown.map((i) => i.id),
    docsOf: (ids) => ids.map((id) => S.invoices.find((x) => x.id === id)).filter(Boolean),
    rerender: () => render(el),
  });
}
