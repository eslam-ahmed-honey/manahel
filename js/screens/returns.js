// المرتجعات — أرشيف البضاعة اللي رجعت من العملاء
import { S, returnsTotal, invoiceById } from '../state.js?v=1798154200';
import { esc, EGP, num, qtyTxt, fmtDate, fmtTime, modal } from '../util.js?v=1798154200';
import { icon } from '../icons.js?v=1798154200';
import { cancelReturn } from '../returnlog.js?v=1798154200';
import { showInvoice } from '../ui.js?v=1798154200';
import { delBtn, runDelete, selBox, selBar, bindSelection } from '../purge.js?v=1798154200';

const sel = new Set();

export function render(el) {
  const all = (S.returns || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  const live = all.filter((r) => !r.canceled);
  const total = returnsTotal(live);

  el.innerHTML = `
    <div class="stats" style="margin-bottom:12px">
      <div class="stat danger"><div class="k">إجمالي المرتجعات</div><div class="v">${EGP(total)}</div></div>
      <div class="stat"><div class="k">عدد المرتجعات</div><div class="v">${live.length}</div></div>
    </div>
    <div class="s" style="color:var(--muted);font-size:12.5px;margin:-4px 2px 12px">المرتجع بيتعمل من جوه الفاتورة نفسها (زرار «مرتجع»)، ومبيتحسبش مبيعات.</div>
    ${selBar(all.filter((r) => sel.has(r.id)).length, all.filter((r) => sel.has(r.id)).reduce((a, r) => a + num(r.total), 0))}
    ${all.length ? `<div class="list">${all.slice(0, 200).map((r) => `
      <div class="list-row" data-ret="${r.id}" style="cursor:pointer">
        ${selBox(r.id, sel.has(r.id))}
        <span class="ico-box">${icon('arrowOut')}</span>
        <span class="grow">
          <span class="t">مرتجع ${esc(r.number || '')}${r.canceled ? ' <span class="badge danger" style="font-size:10px">ملغي</span>' : ''}</span>
          <span class="s">${fmtDate(r.date)} • فاتورة ${esc(r.invoiceNumber || '')} • ${esc(r.customerName || 'عميل نقدي')} • ${r.refund === 'cash' ? 'كاش' : 'خصم من الحساب'}</span>
        </span>
        <span class="end" style="${r.canceled ? 'text-decoration:line-through;color:var(--muted)' : 'color:#C0392B'}">${EGP(r.total)}</span>
        ${delBtn('return', r.id, true)}
      </div>`).join('')}</div>` : '<div class="empty">مفيش مرتجعات لسه</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('[data-ret]').forEach((row) => {
    row.onclick = () => showReturn((S.returns || []).find((r) => r.id === row.dataset.ret), () => render(el));
  });
  bindSelection(el, sel, {
    kind: 'return',
    allIds: () => all.map((r) => r.id),
    docsOf: (ids) => ids.map((id) => (S.returns || []).find((x) => x.id === id)).filter(Boolean),
    rerender: () => render(el),
  });
}

export function showReturn(ret, after) {
  if (!ret) return;
  const rows = (ret.lines || []).map((l) => `<div class="list-row" style="margin-bottom:6px">
    <span class="grow"><span class="t">${esc(String(l.name || '').split('—')[0].trim())}</span><span class="s">${qtyTxt(l.qty)} × ${EGP(l.price)}</span></span>
    <span class="end">${EGP(l.total)}</span>
  </div>`).join('');
  const inv = invoiceById(ret.invoiceId);
  const m = modal({
    title: 'مرتجع ' + (ret.number || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:8px">${fmtDate(ret.date)} ${fmtTime(ret.date)} • فاتورة ${esc(ret.invoiceNumber || '')} • ${ret.refund === 'cash' ? 'المبلغ خرج كاش من الخزينة' : 'المبلغ اتخصم من رصيد العميل'}${ret.canceled ? ' • <b style="color:#C0392B">ملغي</b>' : ''}</div>
      ${rows}
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm">إجمالي المرتجع</span><span class="end" style="font-size:19px">${EGP(ret.total)}</span></div>
      ${ret.note ? `<div class="s" style="color:var(--muted);margin-top:6px">ملاحظة: ${esc(ret.note)}</div>` : ''}`,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost' },
      inv ? { label: 'افتح الفاتورة', cls: 'btn-ghost', onClick: () => { setTimeout(() => showInvoice(inv), 60); } } : null,
      ret.canceled ? null : { label: 'إلغاء المرتجع', cls: 'btn-danger', onClick: () => { setTimeout(async () => { const ok = await cancelReturn(ret); if (ok && after) after(); }, 60); } },
      { label: 'حذف نهائي', cls: 'btn-danger', onClick: () => { setTimeout(() => runDelete('return', ret.id), 60); } },
    ].filter(Boolean),
  });
  return m;
}
