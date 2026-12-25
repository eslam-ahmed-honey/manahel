// رسائل واتساب الجاهزة (نص بس — مش API)
import { S, itemById, invoicePaid, invoiceRemaining, paymentUnallocated, returnsOfInvoice } from './state.js?v=1798158000';
import { EGP, esc, num, qtyTxt, fmtTime, toast, modal } from './util.js?v=1798158000';
import { icon } from './icons.js?v=1798158000';

export const businessName = () => (S.settings && S.settings.businessName) || 'مناحل عزة الاسلام';
export const businessPhone = () => (S.settings && S.settings.phone) || '01066247193';

/* أرقام إنجليزي + كلمة «جنيه» */
export const money = (n) => (Math.round((num(n)) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' جنيه';

export const dateTimeText = (d) => {
  const x = d ? new Date(d) : new Date();
  const day = String(x.getDate()).padStart(2, '0');
  const mon = String(x.getMonth() + 1).padStart(2, '0');
  return `${day}/${mon}/${x.getFullYear()} الساعة ${fmtTime(x)}`;
};

/* رسالة تحصيل دفعة */
export function paymentText({ customerName, before, paid, after, date }) {
  const lines = [
    `الأستاذ ${customerName}، تحية طيبة.`,
    `الحساب قبل الدفعة: ${money(before)}`,
    `المدفوع: ${money(paid)}`,
  ];
  if (num(after) <= 0.5) lines.push('الحساب خلص، الباقي صفر ✅');
  else lines.push(`الباقي: ${money(after)}`);
  lines.push(`التاريخ: ${dateTimeText(date)}`);
  lines.push(`شكرًا — ${businessName()}`);
  return lines.join('\n');
}

/* كشف حساب العميل */
export function statementText(customer, invoices, payments, debt) {
  const name = customer && customer.name ? customer.name : 'عميل';
  const lines = [`الأستاذ ${name}، تحية طيبة.`, `كشف حساب — ${businessName()}`, ''];
  const rows = [
    ...invoices.map((i) => ({ date: i.date, t: `فاتورة ${i.number || ''}${i.canceled ? ' (ملغية)' : ''}`, amount: i.canceled ? 0 : num(i.total) - num(i.paidAmount) - returnsOfInvoice(i.id).filter((r) => r.refund !== 'cash').reduce((a, r) => a + num(r.total), 0) })),
    ...payments.map((p) => ({ date: p.date, t: 'تحصيل دفعة', amount: -num(p.amount) })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  if (!rows.length) lines.push('مفيش حركات على الحساب.');
  rows.forEach((r) => {
    const d = new Date(r.date);
    const dd = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    lines.push(`${dd} — ${r.t}: ${r.amount >= 0 ? '+' : '−'}${money(Math.abs(r.amount))}`);
  });
  const credit = payments.reduce((a, p) => a + paymentUnallocated(p), 0);
  if (credit > 0.5) lines.push(`منها دفعات غير مخصصة لأي فاتورة: ${money(credit)}`);
  lines.push('');
  const d = num(debt);
  if (d < -0.5) lines.push(`الرصيد الحالي: له ${money(-d)} رصيد دائن`);
  else if (d <= 0.5) lines.push('الرصيد الحالي: صفر — الحساب خلص ✅');
  else lines.push(`الرصيد الحالي: ${money(d)}`);
  lines.push(`التاريخ: ${dateTimeText(new Date())}`);
  lines.push(`شكرًا — ${businessName()}`);
  return lines.join('\n');
}

/* كشف حساب فاتورة واحدة بالتفصيل */
export function invoiceStatementText(inv) {
  const name = inv.customerName || 'عميل';
  const total = num(inv.total);
  const lines = [
    `الأستاذ ${name}، تحية طيبة. كشف حساب الفاتورة ${inv.number || ''}`,
    `التاريخ: ${dateTimeText(inv.date)}`,
    '————',
  ];
  (inv.lines || []).forEach((l) => {
    const it = itemById(l.itemId);
    const unit = (it && it.unitLabel) || '';
    const nm = String(l.name || '');
    const unitTxt = unit ? ' ' + unit : '';
    lines.push(`${nm} — ${qtyTxt(l.qty)}${unitTxt} × ${money(l.price)} = ${money(l.total)}`);
  });
  lines.push('————');
  lines.push(`الإجمالي: ${money(total)}`);

  // المدفوع على الفاتورة: اللي اتدفع وقت البيع + الدفعات المخصصة ليها بالظبط
  const paidLines = [];
  if (num(inv.paidAmount) > 0) paidLines.push({ date: inv.date, amount: num(inv.paidAmount) });
  for (const p of S.payments || []) {
    for (const a of (Array.isArray(p.allocations) ? p.allocations : [])) {
      if (a.invoiceId === inv.id) paidLines.push({ date: p.date, amount: num(a.amount) });
    }
  }
  paidLines.sort((a, b) => new Date(a.date) - new Date(b.date));
  const paid = invoicePaid(inv);
  const rest = invoiceRemaining(inv);
  lines.push(`المدفوع: ${money(paid)}`);
  if (paidLines.length > 1) {
    paidLines.forEach((p) => {
      const d = new Date(p.date);
      const dd = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
      lines.push(`• دفعة ${dd}: ${money(p.amount)}`);
    });
  }
  if (rest <= 0.5) {
    lines.push('مدفوعة بالكامل ✅');
    lines.push('الباقي: صفر جنيه');
  } else {
    lines.push(`الباقي: ${money(rest)}`);
  }
  lines.push(`شكرًا — ${businessName()}`);
  return lines.join('\n');
}

/* تذكير بالباقي على فاتورة */
export function reminderText(inv) {
  const rest = invoiceRemaining(inv);
  const lines = [
    `الأستاذ ${inv.customerName || 'عميل'}، تحية طيبة.`,
    `تذكير بسيط بالباقي على فاتورة ${inv.number || ''}: ${money(rest)}`,
    `تاريخ الفاتورة: ${dateTimeText(inv.date)}`,
    `شكرًا — ${businessName()}`,
  ];
  return lines.join('\n');
}

/* رقم دولي صح: 01092258824 / 1092258824 / +20 109 225 8824 / 0020… كلهم يبقوا 201092258824 */
export function waNumber(phone) {
  let p = String(phone || '').replace(/[^\d]/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (!p) return '';
  if (p.startsWith('20')) return p;
  if (p.startsWith('0')) return '20' + p.slice(1);
  if (p.length === 10) return '20' + p;
  if (p.length === 11) return '20' + p;
  return p;
}

/* رابط واتساب جاهز — بيفتح واتساب التطبيق نفسه على الموبايل */
export function waUrl(phone, text) {
  const p = waNumber(phone);
  const t = encodeURIComponent(text || '');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent || '');
  if (!p) return 'https://wa.me/?text=' + t;
  return ios ? `whatsapp://send?phone=${p}&text=${t}` : `https://wa.me/${p}?text=${t}`;
}

export function sendWhatsApp(phone, text) {
  const url = waUrl(phone, text);
  if (/^whatsapp:/.test(url)) { location.href = url; return url; }
  const w = window.open(url, '_blank');
  if (!w) location.href = url;
  return url;
}

/* معاينة الرسالة قبل الإرسال */
export function whatsappPreview(title, text, phone) {
  const m = modal({
    title,
    body: `
      <div class="wa-preview">${esc(text)}</div>
      ${!String(phone || '').replace(/[^\d]/g, '') ? '<div class="s" style="color:var(--muted);margin-top:8px">العميل ملوش رقم مسجل — واتساب هيفتح تختار المحادثة بنفسك.</div>' : ''}`,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost' },
      { label: 'ابعت واتساب', cls: 'btn-ok', onClick: () => { sendWhatsApp(phone, text); } },
    ],
  });
  return m;
}
