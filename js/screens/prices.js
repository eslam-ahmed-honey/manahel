// قايمة الأسعار
import { S, activeItems, stockOf } from '../state.js?v=1797949697';
import { esc, EGP, num, fmtDate } from '../util.js?v=1797949697';
import { icon } from '../icons.js?v=1797949697';
import { whatsappPreview, businessName, businessPhone, money } from '../messages.js?v=1797949697';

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

export function printPriceList() {
  document.getElementById('printRoot').innerHTML = priceSheetHtml();
  window.print();
}

export function render(el) {
  const rows = priceRows();
  const honey = rows.filter((r) => r.honey);
  const other = rows.filter((r) => !r.honey);
  const line = (r) => `<div class="list-row">
      <span class="grow"><span class="t">${esc(r.name)}</span><span class="s">${esc(r.unit)}${r.wholesale > 0 ? ' • جملة ' + EGP(r.wholesale) : ''}</span></span>
      <span class="end" lang="en">${r.retail > 0 ? EGP(r.retail) : '—'}</span>
    </div>`;

  el.innerHTML = `
    <div class="card" style="margin-bottom:12px;text-align:center">
      <div style="font-size:22px;line-height:1">🐝</div>
      <div style="font-weight:900;font-size:17px;margin-top:2px">${esc(businessName())}</div>
      <div class="s" style="color:#7A5A20;font-size:12px">قايمة الأسعار — ${esc(fmtDate(new Date()))}</div>
    </div>
    <div class="row" style="gap:8px;margin-bottom:12px">
      <button class="btn btn-ok" id="waBtn" style="flex:1">${icon('chat', 'ic-sm')} ابعت واتساب</button>
      <button class="btn btn-ghost" id="pdfBtn" style="flex:1">${icon('print', 'ic-sm')} حفظ PDF</button>
    </div>
    ${rows.length ? `
      ${honey.length ? `<div class="sec-title"><h2><span class="sec-num" lang="en">1</span> عسل</h2></div><div class="list">${honey.map(line).join('')}</div>` : ''}
      ${other.length ? `<div class="sec-title"><h2><span class="sec-num" lang="en">2</span> منتجات المنحل</h2></div><div class="list">${other.map(line).join('')}</div>` : ''}
    ` : '<div class="empty">مفيش أصناف مسعّرة — ضيف أسعار من الإعدادات</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelector('#waBtn').onclick = () => whatsappPreview('قايمة الأسعار', priceListText(), '');
  el.querySelector('#pdfBtn').onclick = () => printPriceList();
}
