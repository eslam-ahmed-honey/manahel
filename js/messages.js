// رسائل واتساب الجاهزة (نص بس — مش API)
import { S, itemById } from './state.js?v=1797896180';
import { EGP, esc, num, fmtTime, toast, modal } from './util.js?v=1797896180';
import { icon } from './icons.js?v=1797896180';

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
    ...invoices.map((i) => ({ date: i.date, t: `فاتورة ${i.number || ''}${i.canceled ? ' (ملغية)' : ''}`, amount: i.canceled ? 0 : num(i.total) - num(i.paidAmount) })),
    ...payments.map((p) => ({ date: p.date, t: 'تحصيل دفعة', amount: -num(p.amount) })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));
  if (!rows.length) lines.push('مفيش حركات على الحساب.');
  rows.forEach((r) => {
    const d = new Date(r.date);
    const dd = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    lines.push(`${dd} — ${r.t}: ${r.amount >= 0 ? '+' : '−'}${money(Math.abs(r.amount))}`);
  });
  lines.push('');
  if (num(debt) <= 0.5) lines.push('الرصيد الحالي: صفر — الحساب خلص ✅');
  else lines.push(`الرصيد الحالي: ${money(debt)}`);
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
    const unitTxt = unit && !nm.includes(unit) ? ' ' + unit : '';
    lines.push(`${nm} — ${l.qty}${unitTxt} × ${money(l.price)} = ${money(l.total)}`);
  });
  lines.push('————');
  lines.push(`الإجمالي: ${money(total)}`);

  // المدفوع: دفعة الفاتورة نفسها + الدفعات اللي بعدها (بالترتيب، من غير ما نعدّي الإجمالي)
  let remaining = total - num(inv.paidAmount);
  const paidLines = [];
  if (num(inv.paidAmount) > 0) paidLines.push({ date: inv.date, amount: num(inv.paidAmount) });
  const later = (S.payments || [])
    .filter((p) => p.customerId && inv.customerId && p.customerId === inv.customerId)
    .filter((p) => new Date(p.date) >= new Date(inv.date))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const p of later) {
    if (remaining <= 0.5) break;
    const amt = Math.min(num(p.amount), remaining);
    if (amt <= 0) continue;
    paidLines.push({ date: p.date, amount: amt });
    remaining -= amt;
  }
  const paidTotal = Math.round((total - remaining) * 100) / 100;
  lines.push(`المدفوع: ${money(paidTotal)}`);
  if (paidLines.length > 1) {
    paidLines.forEach((p) => {
      const d = new Date(p.date);
      const dd = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
      lines.push(`• دفعة ${dd}: ${money(p.amount)}`);
    });
  }
  if (remaining <= 0.5) {
    lines.push('مدفوعة بالكامل ✅');
    lines.push('الباقي: صفر جنيه');
  } else {
    lines.push(`الباقي: ${money(remaining)}`);
  }
  lines.push(`شكرًا — ${businessName()}`);
  return lines.join('\n');
}

/* تذكير بالباقي على فاتورة */
export function reminderText(inv) {
  const rest = num(inv.total) - num(inv.paidAmount);
  const lines = [
    `الأستاذ ${inv.customerName || 'عميل'}، تحية طيبة.`,
    `تذكير بسيط بالباقي على فاتورة ${inv.number || ''}: ${money(rest)}`,
    `تاريخ الفاتورة: ${dateTimeText(inv.date)}`,
    `شكرًا — ${businessName()}`,
  ];
  return lines.join('\n');
}

export function sendWhatsApp(phone, text) {
  const p = String(phone || '').replace(/[^\d]/g, '');
  const url = p ? `https://wa.me/${p.length === 11 ? '2' + p : p}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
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
