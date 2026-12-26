// قايمة الأسعار
import { S, activeItems, stockOf } from '../state.js?v=1798158000';
import { esc, EGP, num, fmtDate, toast, modal, vibrate } from '../util.js?v=1798158000';
import { update } from '../db.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { whatsappPreview, businessName, businessPhone, money } from '../messages.js?v=1798158000';

const isHoney = (it) => {
  const n = String(it.name || '');
  return n.startsWith('عسل') || !!String(it.type || '').trim();
};

export function priceRows() {
  return activeItems()
    .filter((it) => num(it.retailPrice) > 0 || num(it.wholesalePrice) > 0)
    .map((it) => ({
      it,
      name: String(it.name || '').split('—')[0].trim() || it.name,
      unit: it.unitLabel || '',
      retail: num(it.retailPrice),
      wholesale: num(it.wholesalePrice),
      honey: isHoney(it),
    }));
}

export function priceListText() {
  const rows = priceRows();
  const lines = [businessName() + ' — قايمة الأسعار', fmtDate(new Date()), '————'];
  const group = (title, list) => {
    if (!list.length) return;
    lines.push(title + ':');
    list.forEach((r) => {
      const w = r.wholesale > 0 ? ' / جملة ' + money(r.wholesale) : '';
      lines.push('• ' + r.name + ' — ' + r.unit + ': ' + money(r.retail) + w);
    });
  };
  group('عسل', rows.filter((r) => r.honey));
  group('منتجات المنحل', rows.filter((r) => !r.honey));
  lines.push('————');
  lines.push('للطلب: ' + businessPhone());
  return lines.join('\n');
}

export function priceSheetHtml() {
  const rows = priceRows();
  const honey = rows.filter((r) => r.honey);
  const other = rows.filter((r) => !r.honey);
  const st = S.settings || {};
  const table = (list) => `<table>
      <thead><tr><th>الصنف</th><th>الوحدة</th><th>قطاعي</th><th>جملة</th></tr></thead>
      <tbody>${list.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.unit)}</td><td lang="en">${r.retail > 0 ? EGP(r.retail) : '—'}</td><td lang="en">${r.wholesale > 0 ? EGP(r.wholesale) : '—'}</td></tr>`).join('')}</tbody>
    </table>`;
  return `<div class="price-sheet">
    <div class="ip-head">
      <div class="ip-logo">🐝</div>
      <h1>${esc(st.businessName || 'مناحل عزة الاسلام')}</h1>
      <div class="ip-tag">قايمة الأسعار — ${esc(fmtDate(new Date()))}</div>
      <div class="ip-phone">واتساب: ${esc(st.phone || '01066247193')}${st.address ? ' — ' + esc(st.address) : ''}</div>
    </div>
    ${honey.length ? `<div class="ps-group"><span lang="en">1</span> عسل</div>${table(honey)}` : ''}
    ${other.length ? `<div class="ps-group"><span lang="en">2</span> منتجات المنحل</div>${table(other)}` : ''}
    <div class="ip-foot">الأسعار سارية بتاريخ ${esc(fmtDate(new Date()))} — ${esc(st.businessName || 'مناحل عزة الاسلام')}</div>
  </div>`;
}

function ensureStyles() {
  if (document.getElementById('psStyle')) return;
  const st = document.createElement('style');
  st.id = 'psStyle';
  st.textContent = '.ps-row{cursor:pointer}.ps-row:active{background:var(--card-2)}.ps-ed{display:inline-flex;align-items:center;color:var(--muted);margin-inline-start:6px}';
  document.head.appendChild(st);
}

/* تعديل سعر صنف واحد من القايمة نفسها */
function editPrice(itemId, after) {
  const it = S.items.find((i) => i.id === itemId);
  if (!it) return;
  const m = modal({
    title: 'سعر ' + (String(it.name || '').split('—')[0].trim() || it.name),
    body: `<div class="grid2">
        <label class="field"><span>سعر القطاعي</span><input class="input" id="epRetail" inputmode="decimal" value="${num(it.retailPrice)}" /></label>
        <label class="field"><span>سعر الجملة</span><input class="input" id="epWhole" inputmode="decimal" value="${num(it.wholesalePrice)}" /></label>
      </div>
      <div style="font-size:12px;color:var(--muted)">الوحدة: ${esc(it.unitLabel || '')} — التعديل بيتحفظ على الصنف على طول.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ السعر', cls: 'btn-primary', onClick: async () => {
          const r = num(m.el.querySelector('#epRetail').value);
          const w = num(m.el.querySelector('#epWhole').value);
          await update('items', itemId, { retailPrice: r, wholesalePrice: w });
          vibrate(12);
          toast('اتحفظ سعر ' + (it.name || ''), 'ok');
          after && after();
        }
      },
    ],
  });
  setTimeout(() => { const i = m.el.querySelector('#epRetail'); if (i) i.focus(); }, 90);
}

export function printPriceList() {
  document.getElementById('printRoot').innerHTML = priceSheetHtml();
  window.print();
}

export function render(el) {
  ensureStyles();
  const rows = priceRows();
  const honey = rows.filter((r) => r.honey);
  const other = rows.filter((r) => !r.honey);
  const line = (r) => `<div class="list-row ps-row" data-id="${esc(r.it.id)}" role="button" tabindex="0">
      <span class="grow"><span class="t">${esc(r.name)}</span><span class="s">${esc(r.unit)}${r.wholesale > 0 ? ' • جملة ' + EGP(r.wholesale) : ''}</span></span>
      <span class="end" lang="en">${r.retail > 0 ? EGP(r.retail) : '—'}</span>
      <span class="ps-ed">${icon('edit', 'ic-sm')}</span>
    </div>`;

  el.innerHTML = `
    <div class="card" style="margin-bottom:12px;text-align:center">
      <div style="font-size:22px;line-height:1">🐝</div>
      <div style="font-weight:900;font-size:17px;margin-top:2px">${esc(businessName())}</div>
      <div class="s" style="color:#7A5A20;font-size:12px">قايمة الأسعار — ${esc(fmtDate(new Date()))}</div>
    </div>
    <button class="btn btn-primary btn-block" id="editPricesBtn" style="margin-bottom:8px">${icon('edit', 'ic-sm')} عدّل الأسعار</button>
    <div class="row" style="gap:8px;margin-bottom:8px">
      <button class="btn btn-ok" id="waBtn" style="flex:1">${icon('chat', 'ic-sm')} ابعت واتساب</button>
      <button class="btn btn-ghost" id="pdfBtn" style="flex:1">${icon('print', 'ic-sm')} حفظ PDF</button>
    </div>
    <div style="font-size:12px;color:var(--muted);text-align:center;margin-bottom:10px">دوس على أي صنف تعدّل سعره — أو «عدّل الأسعار» لتغيير كل الأسعار بنسبة واحدة</div>
    ${rows.length ? `
      ${honey.length ? `<div class="sec-title"><h2><span class="sec-num" lang="en">1</span> عسل</h2></div><div class="list">${honey.map(line).join('')}</div>` : ''}
      ${other.length ? `<div class="sec-title"><h2><span class="sec-num" lang="en">2</span> منتجات المنحل</h2></div><div class="list">${other.map(line).join('')}</div>` : ''}
    ` : '<div class="empty">مفيش أصناف مسعّرة — ضيف أسعار من الإعدادات</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelector('#editPricesBtn').onclick = () => { location.hash = '#/priceadjust'; };
  el.querySelectorAll('.ps-row').forEach((row) => {
    const open = () => editPrice(row.dataset.id, () => render(el));
    row.onclick = open;
    row.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  });
  el.querySelector('#waBtn').onclick = () => whatsappPreview('قايمة الأسعار', priceListText(), '');
  el.querySelector('#pdfBtn').onclick = () => printPriceList();
}
