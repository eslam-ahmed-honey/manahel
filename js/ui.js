// عناصر مشتركة: القائمة، الفاتورة، الطباعة، واتساب
import { S, itemById, customerById, stockOf, invoicePaid, invoiceRemaining } from './state.js?v=1797930546';
import { esc, EGP, fmtDate, fmtTime, num, qtyTxt, modal, toast, confirmBox, vibrate } from './util.js?v=1797930546';
import { remove, update, add } from './db.js?v=1797930546';
import { icon } from './icons.js?v=1797930546';
import { reminderText, whatsappPreview, invoiceStatementText } from './messages.js?v=1797930546';

export function showMoreMenu() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const item = (route, ic, title, sub) => `
    <button class="list-row" style="width:100%;text-align:right;cursor:pointer" onclick="location.hash='#/${route}';document.querySelector('.modal-back')?.remove()">
      <span class="ico-box">${icon(ic)}</span>
      <span class="grow"><span class="t">${title}</span><span class="s">${sub}</span></span>
    </button>`;
  const m = modal({
    title: 'المزيد',
    body: `
      <div class="list">
        ${item('invoices', 'sell', 'الفواتير', 'أرشيف كل الفواتير والبحث فيها')}
        ${item('movements', 'transfer', 'آخر الحركات', 'كل دخول وخروج بضاعة بالتاريخ')}
        ${item('profits', 'chart', 'الأرباح', 'كسبت كام بعد التكلفة والمصاريف')}
        ${item('expenses', 'wallet', 'المصاريف', 'مصاريف عادية ودورية')}
        ${item('reports', 'chart', 'التقارير', 'مبيعات، ربح، ديون، مخزون')}
        ${item('prices', 'money', 'قايمة الأسعار', 'أسعار قطاعي وجملة جاهزة للإرسال')}
        ${item('count', 'box', 'جرد', 'عدّ البضاعة وتسوية الفرق')}
        ${item('backup', 'download', 'نسخة احتياطية', 'احفظ أو رجّع نسخة من بياناتك')}
        ${item('settings', 'settings', 'الإعدادات', 'الأصناف والمخازن')}
        <button class="list-row" id="themeRow" style="width:100%;text-align:right;cursor:pointer">
          <span class="ico-box">${icon(dark ? 'sun' : 'moon')}</span>
          <span class="grow"><span class="t">${dark ? 'الوضع النهاري' : 'الوضع الليلي'}</span><span class="s">تغيير شكل البرنامج</span></span>
        </button>
      </div>`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });
  const row = m.el.querySelector('#themeRow');
  if (row) row.onclick = () => { window.appToggleTheme && window.appToggleTheme(); m.close(); setTimeout(() => window.appGo && window.appGo(location.hash.replace('#/', '') || 'home'), 30); };
  return m;
}

/* ---------- نص الفاتورة ---------- */
export function invoiceText(inv) {
  const name = (S.settings && S.settings.businessName) || 'مناحل عزة الاسلام';
  const lines = (inv.lines || []).map((l) => '• ' + l.name + ' × ' + qtyTxt(l.qty) + ' = ' + EGP(l.total)).join('\n');
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const phone = (S.settings && S.settings.phone) || '01066247193';
  let t = `${name}\nواتساب: ${phone}\nفاتورة رقم ${inv.number || ''}\n${fmtDate(inv.date)} — ${fmtTime(inv.date)}\n`;
  if (inv.customerName) t += `العميل: ${inv.customerName}\n`;
  t += `النوع: ${ch} / ${pay}\n\n${lines}\n\nالإجمالي: ${EGP(inv.total)}\n`;
  if (invoiceRemaining(inv) > 0.5) t += `المدفوع: ${EGP(invoicePaid(inv))} — الباقي: ${EGP(invoiceRemaining(inv))}\n`;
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
export function invoicePaper(inv) {
  const st = S.settings || {};
  const name = st.businessName || 'مناحل عزة الاسلام';
  const phone = st.phone || '01066247193';
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const rest = invoiceRemaining(inv);
  const rows = (inv.lines || []).map((l, i) => {
    const it = itemById(l.itemId);
    const unit = (it && it.unitLabel) || '';
    return `<tr><td style="width:26px">${i + 1}</td><td>${esc(String(l.name || '').split('—')[0].trim())}</td><td style="width:44px">${esc(unit)}</td><td style="width:52px">${qtyTxt(l.qty)}</td><td style="width:70px">${EGP(l.price)}</td><td style="width:80px">${EGP(l.total)}</td></tr>`;
  }).join('');
  return `<div class="invoice-paper">
    <div class="ip-head">
      <div class="ip-logo">🐝</div>
      <h1>${esc(name)}</h1>
      <div class="ip-tag">عسل طبيعي — جملة وقطاعي</div>
      <div class="ip-phone">واتساب: ${esc(phone)}${st.address ? ' — ' + esc(st.address) : ''}</div>
    </div>
    <div class="ip-box">
      <div><span>فاتورة رقم</span><b>${esc(inv.number || '')}</b></div>
      <div><span>التاريخ</span><b>${fmtDate(inv.date)} — ${fmtTime(inv.date)}</b></div>
    </div>
    <div class="ip-box">
      <div><span>العميل</span><b>${esc(inv.customerName || 'عميل نقدي')}</b></div>
      <div><span>النوع</span><b>${ch} / ${pay}</b></div>
    </div>
    <table>
      <thead><tr><th>#</th><th>الصنف</th><th>الوحدة</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="ip-totals">
      ${num(inv.discount) > 0 ? `<div class="row-line"><span>الخصم</span><b>−${EGP(inv.discount)}</b></div>` : ''}
      <div class="row-line"><span>الإجمالي</span><b>${EGP(inv.total)}</b></div>
      <div class="row-line"><span>المدفوع</span><b>${EGP(invoicePaid(inv))}</b></div>
      ${rest > 0.5 ? `<div class="row-line rest"><span>الباقي (آجل)</span><b>${EGP(rest)}</b></div>` : `<div class="row-line"><span>الحالة</span><b>مدفوعة بالكامل ✅</b></div>`}
    </div>
    ${inv.note ? `<div class="ip-note">ملاحظة: ${esc(inv.note)}</div>` : ''}
    ${inv.canceled ? '<div class="ip-note" style="color:#C0392B;font-weight:800">فاتورة ملغية</div>' : ''}
    <div class="ip-sign">
      <div class="ip-sign-line">توقيع المستلم</div>
    </div>
    <div class="ip-foot">شكرًا لتعاملكم معنا 🐝<br>${esc(name)} — ${esc(phone)}</div>
  </div>`;
}

export function printInvoice(inv) {
  document.getElementById('printRoot').innerHTML = invoicePaper(inv);
  window.print();
}

/* ---------- عرض الفاتورة ---------- */
export function showInvoice(inv) {
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const rest = invoiceRemaining(inv);
  const actionsList = [
    { label: 'طباعة', cls: 'btn-ghost', onClick: () => { setTimeout(() => printInvoice(inv), 80); } },
    { label: 'حفظ PDF', cls: 'btn-ghost', onClick: () => { setTimeout(() => printInvoice(inv), 80); } },
    { label: 'واتساب', cls: 'btn-ok', onClick: () => { whatsappInvoice(inv); } },
    { label: 'ابعت كشف حساب', cls: 'btn-ghost', onClick: () => { setTimeout(() => whatsappPreview('كشف حساب الفاتورة ' + (inv.number || ''), invoiceStatementText(inv), inv.customerPhone), 60); } },
    (inv.payment === 'credit' && invoiceRemaining(inv) > 0.5)
      ? { label: 'ابعت تذكير بالمتبقي', cls: 'btn-ghost', onClick: () => { setTimeout(() => whatsappPreview('تذكير بالمتبقي — ' + (inv.customerName || ''), reminderText(inv), inv.customerPhone), 60); } }
      : null,
    inv.canceled
      ? { label: 'الفاتورة ملغية بالفعل', cls: 'btn-ghost', onClick: () => { toast('الفاتورة ملغية بالفعل', 'err'); return false; } }
      : { label: 'إلغاء الفاتورة', cls: 'btn-danger', onClick: () => { setTimeout(() => cancelInvoice(inv), 60); } },
  ].filter(Boolean);

  const m = modal({
    title: 'فاتورة ' + (inv.number || ''),
    body: `<div class="paper-wrap">${invoicePaper(inv)}</div>`,
    actions: actionsList,
  });
  return m;
}

/* ---------- إلغاء فاتورة محفوظة (يرجّع الكميات للمخزن) ----------
   استثناء واحد مبرر لقاعدة «مفيش زيادة رصيد إلا من زرار إضافة بضاعة في المخزن»:
   البضاعة اللي خرجت بفاتورة واتلغت ما اتبعتتش، فبترجع بنفس الكمية بالظبط.
   ممنوع أي زيادة رصيد تانية من أي مكان تاني في البرنامج. */
export async function cancelInvoice(inv) {
  if (inv.canceled) { toast('الفاتورة ملغية بالفعل', 'err'); return false; }
  const ok = await confirmBox('إلغاء الفاتورة', 'الفاتورة هتتحول لـ«ملغية» وترجع الكميات للمخزن، ولو آجل هيتشال من ديون العميل. متأكد؟', 'الغي الفاتورة', true);
  if (!ok) return false;
  try {
    const now = new Date().toISOString();
    for (const l of inv.lines || []) {
      await add('movements', {
        id: 'mvc-' + inv.id + '-' + l.itemId,
        itemId: l.itemId,
        warehouseId: inv.warehouseId,
        dir: 'in',
        reason: 'sale_cancel',
        qty: num(l.qty),
        date: now,
        refType: 'invoice',
        refId: inv.id,
        note: 'إلغاء فاتورة ' + (inv.number || ''),
      });
    }
    await update('invoices', inv.id, { canceled: true, canceledAt: now });
    toast('اتلغت ورجعت للمخزن', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر ألغي الفاتورة', 'err');
    return false;
  }
}

export const deleteInvoice = cancelInvoice;
