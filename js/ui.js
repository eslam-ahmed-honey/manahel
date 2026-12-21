// عناصر مشتركة: القائمة، الفاتورة، الطباعة، واتساب
import { S, itemById, customerById, stockOf } from './state.js?v=1797885450';
import { esc, EGP, fmtDate, fmtTime, num, modal, toast, confirmBox, vibrate } from './util.js?v=1797885450';
import { remove, update } from './db.js?v=1797885450';

export function showMoreMenu() {
  const m = modal({
    title: 'المزيد',
    body: `
      <div class="list">
        <button class="list-row" style="width:100%;text-align:right;cursor:pointer" onclick="location.hash='#/expenses';document.querySelector('.modal-back')?.remove()">
          <span style="font-size:22px">💸</span><span class="grow"><span class="t">المصاريف</span><span class="s">مصاريف عادية ودورية</span></span>
        </button>
        <button class="list-row" style="width:100%;text-align:right;cursor:pointer" onclick="location.hash='#/reports';document.querySelector('.modal-back')?.remove()">
          <span style="font-size:22px">📊</span><span class="grow"><span class="t">التقارير</span><span class="s">مبيعات، ربح، ديون، مخزون</span></span>
        </button>
        <button class="list-row" style="width:100%;text-align:right;cursor:pointer" onclick="location.hash='#/settings';document.querySelector('.modal-back')?.remove()">
          <span style="font-size:22px">⚙️</span><span class="grow"><span class="t">الإعدادات</span><span class="s">الأصناف، المخازن، نسخة احتياطية</span></span>
        </button>
      </div>`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });
  return m;
}

/* ---------- نص الفاتورة ---------- */
export function invoiceText(inv) {
  const name = (S.settings && S.settings.businessName) || 'مناحل عزة الاسلام';
  const lines = (inv.lines || []).map((l) => '• ' + l.name + ' × ' + l.qty + ' = ' + EGP(l.total)).join('\n');
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  let t = `${name}\nفاتورة رقم ${inv.number || ''}\n${fmtDate(inv.date)} — ${fmtTime(inv.date)}\n`;
  if (inv.customerName) t += `العميل: ${inv.customerName}\n`;
  t += `النوع: ${ch} / ${pay}\n\n${lines}\n\nالإجمالي: ${EGP(inv.total)}\n`;
  if (num(inv.paidAmount) < num(inv.total)) t += `المدفوع: ${EGP(inv.paidAmount)} — الباقي: ${EGP(num(inv.total) - num(inv.paidAmount))}\n`;
  t += `\nشكرًا لتعاملكم معنا 🐝`;
  return t;
}

export function whatsappInvoice(inv) {
  const text = encodeURIComponent(invoiceText(inv));
  const phone = String(inv.customerPhone || '').replace(/[^\d]/g, '');
  const url = phone ? `https://wa.me/${phone.length === 11 ? '2' + phone : phone}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(url, '_blank');
}

/* ---------- الطباعة ---------- */
export function printInvoice(inv) {
  const st = S.settings || {};
  const name = st.businessName || 'مناحل عزة الاسلام';
  const rows = (inv.lines || []).map((l, i) =>
    `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td>${l.qty}</td><td>${EGP(l.price)}</td><td>${EGP(l.total)}</td></tr>`
  ).join('');
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const rest = num(inv.total) - num(inv.paidAmount);
  document.getElementById('printRoot').innerHTML = `
    <div class="invoice-paper">
      <div class="ip-head">
        <h1>${esc(name)}</h1>
        <div>${esc(st.phone || '')} ${st.address ? ' — ' + esc(st.address) : ''}</div>
        <div style="font-size:11px">عسل طبيعي — جملة وقطاعي</div>
      </div>
      <div class="ip-meta">
        <span>فاتورة رقم: <b>${esc(inv.number || '')}</b></span>
        <span>التاريخ: ${fmtDate(inv.date)} ${fmtTime(inv.date)}</span>
      </div>
      <div class="ip-meta">
        <span>العميل: <b>${esc(inv.customerName || 'عميل نقدي')}</b></span>
        <span>${ch} / ${pay}</span>
      </div>
      <table>
        <thead><tr><th style="width:34px">#</th><th>الصنف</th><th style="width:60px">الكمية</th><th style="width:80px">السعر</th><th style="width:90px">الإجمالي</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="ip-total"><span>الإجمالي</span><span>${EGP(inv.total)}</span></div>
      ${rest > 0.5 ? `<div class="ip-meta"><span>المدفوع: ${EGP(inv.paidAmount)}</span><span>الباقي (آجل): ${EGP(rest)}</span></div>` : ''}
      <div class="ip-foot">شكرًا لتعاملكم معنا — ${esc(name)}<br>الفاتورة صادرة من برنامج المنحل</div>
    </div>`;
  window.print();
}

/* ---------- عرض الفاتورة ---------- */
export function showInvoice(inv) {
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const lines = (inv.lines || []).map((l) =>
    `<div class="cart-line"><span class="nm">${esc(l.name)}</span><span class="q">${l.qty}</span><span class="end">${EGP(l.total)}</span></div>`
  ).join('');
  const rest = num(inv.total) - num(inv.paidAmount);
  const m = modal({
    title: 'فاتورة ' + (inv.number || ''),
    body: `
      <div class="row" style="justify-content:space-between;margin-bottom:8px">
        <span class="badge ${inv.channel === 'wholesale' ? 'blue' : 'amber'}">${ch}</span>
        <span class="badge ${inv.payment === 'credit' ? 'danger' : 'ok'}">${pay}</span>
        <span class="s" style="color:#7A6E5F">${fmtDate(inv.date)} ${fmtTime(inv.date)}</span>
      </div>
      <div class="s" style="color:#7A6E5F;margin-bottom:6px">العميل: ${esc(inv.customerName || 'عميل نقدي')}</div>
      ${lines}
      <div class="cart-line" style="border-top:2px solid var(--line);margin-top:6px">
        <span class="nm" style="font-size:17px">الإجمالي</span><span class="end" style="font-size:20px">${EGP(inv.total)}</span>
      </div>
      ${rest > 0.5 ? `<div class="cart-line"><span class="nm">الباقي آجل</span><span class="end" style="color:#C0392B">${EGP(rest)}</span></div>` : ''}
      ${inv.note ? `<div class="s" style="color:#7A6E5F;margin-top:8px">ملاحظة: ${esc(inv.note)}</div>` : ''}`,
    actions: [
      { label: '🖨️ طباعة', cls: 'btn-ghost', onClick: () => { setTimeout(() => printInvoice(inv), 80); } },
      { label: '💬 واتساب', cls: 'btn-ok', onClick: () => { whatsappInvoice(inv); } },
    ],
  });
  return m;
}

/* ---------- حذف فاتورة (يرجّع المخزون) ---------- */
export async function deleteInvoice(inv) {
  const ok = await confirmBox('حذف الفاتورة', 'هتتحذف الفاتورة وترجع الكميات للمخزن. متأكد؟', 'احذف', true);
  if (!ok) return false;
  try {
    await update('invoices', inv.id, { canceled: true });
    for (const l of inv.lines || []) {
      await update('movements', 'mv-' + inv.id + '-' + l.itemId, { canceled: true });
    }
    toast('اتحذفت', 'ok');
    return true;
  } catch (e) {
    toast('مش قادر أحذف', 'err');
    return false;
  }
}
