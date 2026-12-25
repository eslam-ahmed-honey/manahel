// التقرير الأسبوعي: حسابات، نص واتساب، وطباعة PDF
import { S, invoicesIn, salesTotal, expensesIn, expensesTotal, lowStockItems, stockOf, totalDebt, customerDebt, cogsFor, paymentsIn, paymentsTotal, shippingIn, stagnantItems, returnsIn, returnsTotal } from './state.js?v=1798158000';
import { add } from './db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, fmtDate, dayKey, toast, modal } from './util.js?v=1798158000';
import { icon } from './icons.js?v=1798158000';

/* الأسبوع يبدأ السبت وينتهي الجمعة (عرف السوق في مصر) */
export function weekRange(d = new Date()) {
  const day = d.getDay(); // 0 = الأحد … 6 = السبت
  const back = (day + 1) % 7;
  const from = new Date(d);
  from.setDate(d.getDate() - back);
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(from.getDate() + 7);
  return [from, to];
}

export const weekKeyOf = (d = new Date()) => 'wk-' + dayKey(weekRange(d)[0]);

export function buildWeeklyReport(d = new Date()) {
  const [from, to] = weekRange(d);
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = salesTotal(invs);
  const expRows = expensesIn(from, to);
  const expenses = expensesTotal(expRows);
  const { cogs, estimated, missingNames } = cogsFor(invs);

  const items = new Map();
  invs.forEach((inv) => (inv.lines || []).forEach((l) => {
    const cur = items.get(l.itemId) || { name: l.name, qty: 0, total: 0 };
    cur.qty += num(l.qty);
    cur.total += num(l.total);
    items.set(l.itemId, cur);
  }));
  const topItems = [...items.values()].sort((a, b) => b.total - a.total).slice(0, 3);

  const collected = paymentsTotal(paymentsIn(from, to));
  const shipping = shippingIn(invs);
  const returns = returnsTotal(returnsIn(from, to));
  const stagnant = stagnantItems(30);

  const debtors = S.customers
    .map((c) => ({ id: c.id, name: c.name, amount: customerDebt(c.id) }))
    .filter((x) => x.amount > 0.5)
    .sort((a, b) => b.amount - a.amount);

  return {
    weekKey: weekKeyOf(d),
    from: from.toISOString(),
    to: to.toISOString(),
    sales,
    invoiceCount: invs.length,
    expenses,
    cogs,
    estimated: !!estimated,
    missingNames: missingNames || [],
    collected,
    shipping,
    returns,
    stagnantCount: stagnant.length,
    stagnantValue: Math.round(stagnant.reduce((a, x) => a + x.value, 0) * 100) / 100,
    profit: Math.round((sales - cogs - expenses - shipping - returns) * 100) / 100,
    lowItems: lowStockItems().map((it) => ({ name: it.name, stock: stockOf(it.id), min: it.minStock == null ? 5 : num(it.minStock), unit: it.unitLabel || '' })),
    debtTotal: totalDebt(),
    debtorCount: debtors.length,
    debtors: debtors.slice(0, 3),
    topItems,
  };
}

/* يتولّد تلقائي كل أسبوع: بيسجّل تقرير الأسبوع الحالي، وبيثبّت أرقام الأسبوع اللي فات النهائية */
export async function ensureWeeklyReport() {
  const now = new Date();
  const rep = buildWeeklyReport(now);
  const exists = (S.weeklyReports || []).some((r) => r.id === rep.weekKey);
  try {
    if (!exists) {
      await add('weeklyReports', Object.assign({}, rep, { id: rep.weekKey, createdAt: new Date().toISOString() }));
    }
    // الأسبوع اللي فات: نحدّث أرقامه النهائية بعد ما خلص
    const prevDate = new Date(now.getTime() - 7 * 86400000);
    const prev = buildWeeklyReport(prevDate);
    const prevDoc = (S.weeklyReports || []).find((r) => r.id === prev.weekKey);
    if (prevDoc) {
      const changed = prevDoc.sales !== prev.sales || prevDoc.expenses !== prev.expenses || prevDoc.profit !== prev.profit;
      if (changed) await add('weeklyReports', Object.assign({}, prev, { id: prev.weekKey, createdAt: prevDoc.createdAt || new Date().toISOString() }));
    }
  } catch (e) {
    console.error(e);
  }
  return rep;
}

/* الأرقام المعروضة دايمًا محدثة لحظيًا — المحفوظ في القاعدة هو أرشيف الأسابيع */
export function currentWeeklyReport() {
  return buildWeeklyReport();
}

const rangeLabel = (rep) => {
  const to = new Date(rep.to);
  to.setDate(to.getDate() - 1);
  return fmtDate(rep.from) + ' — ' + fmtDate(to);
};

export function weeklyText(rep) {
  const name = (S.settings && S.settings.businessName) || 'مناحل عزة الاسلام';
  const phone = (S.settings && S.settings.phone) || '01066247193';
  let t = `تقرير الأسبوع — ${name}\n${rangeLabel(rep)}\n\n`;
  t += `المبيعات: ${EGP(rep.sales)} (${rep.invoiceCount} فاتورة)\n`;
  t += `المحصّل: ${EGP(rep.collected || 0)}\n`;
  t += `المصاريف: ${EGP(rep.expenses)}\n`;
  if (num(rep.shipping) > 0) t += `نقل / شحن: ${EGP(rep.shipping)}\n`;
  if (num(rep.returns) > 0) t += `مرتجعات: ${EGP(rep.returns)}\n`;
  t += `الصافي${rep.estimated ? ' التقديري' : ''}: ${EGP(rep.profit)}\n`;
  if (rep.topItems && rep.topItems.length) {
    t += `\nأفضل الأصناف:\n` + rep.topItems.map((x, i) => `${i + 1}. ${x.name} — ${qtyTxt(x.qty)} × = ${EGP(x.total)}`).join('\n') + '\n';
  }
  t += `\nالمستحق لك: ${EGP(rep.debtTotal)}`;
  if (rep.debtorCount) t += ` (${rep.debtorCount} عميل)`;
  t += '\n';
  if (rep.debtors && rep.debtors.length) t += rep.debtors.map((d) => `• ${d.name}: ${EGP(d.amount)}`).join('\n') + '\n';
  if (rep.stagnantCount) t += `\nأصناف راكدة: ${rep.stagnantCount} (بقيمة ${EGP(rep.stagnantValue)})\n`;
  if (rep.lowItems && rep.lowItems.length) {
    t += `\nأصناف ناقصة:\n` + rep.lowItems.map((x) => `• ${x.name} — الرصيد ${qtyTxt(x.stock)} ${x.unit || ''}`.trimEnd()).join('\n') + '\n';
  }
  t += `\nواتساب: ${phone}`;
  return t;
}

export function whatsappWeekly(rep) {
  const url = 'https://wa.me/?text=' + encodeURIComponent(weeklyText(rep));
  const w = window.open(url, '_blank');
  if (!w) location.href = url;
}

export function printWeekly(rep) {
  const name = (S.settings && S.settings.businessName) || 'مناحل عزة الاسلام';
  const phone = (S.settings && S.settings.phone) || '01066247193';
  const rows = (list, render) => list.length ? list.map(render).join('') : '<tr><td colspan="3" style="text-align:center;color:#777">مفيش</td></tr>';
  const root = document.getElementById('printRoot');
  if (!root) return;
  root.innerHTML = `
    <div class="invoice-paper">
      <div class="ip-head">
        <div class="ip-logo">🐝</div>
        <h1>${esc(name)}</h1>
        <div class="ip-tag">تقرير الأسبوع</div>
        <div class="ip-phone">واتساب: ${esc(phone)}</div>
      </div>
      <div class="ip-box"><div><span>الفترة</span><b>${rangeLabel(rep)}</b></div><div><span>عدد الفواتير</span><b>${rep.invoiceCount}</b></div></div>
      <table>
        <tbody>
          <tr><td>المبيعات</td><td style="text-align:left"><b>${EGP(rep.sales)}</b></td></tr>
          <tr><td>المصاريف</td><td style="text-align:left"><b>${EGP(rep.expenses)}</b></td></tr>
          <tr><td>تكلفة البضاعة</td><td style="text-align:left"><b>${EGP(rep.cogs)}</b></td></tr>
          <tr><td>الربح ${rep.estimated ? '(تقديري)' : ''}</td><td style="text-align:left"><b>${EGP(rep.profit)}</b></td></tr>
          <tr><td>المستحق لك</td><td style="text-align:left"><b>${EGP(rep.debtTotal)}</b></td></tr>
        </tbody>
      </table>
      <h2 style="font-size:14px;margin:12px 0 6px">أفضل الأصناف</h2>
      <table><thead><tr><th>الصنف</th><th>الكمية</th><th>الإجمالي</th></tr></thead>
        <tbody>${rows(rep.topItems || [], (x) => `<tr><td>${esc(x.name)}</td><td>${qtyTxt(x.qty)}</td><td>${EGP(x.total)}</td></tr>`)}</tbody></table>
      <h2 style="font-size:14px;margin:12px 0 6px">المستحقات</h2>
      <table><thead><tr><th>العميل</th><th>المبلغ</th><th></th></tr></thead>
        <tbody>${rows(rep.debtors || [], (d) => `<tr><td>${esc(d.name)}</td><td>${EGP(d.amount)}</td><td></td></tr>`)}</tbody></table>
      <h2 style="font-size:14px;margin:12px 0 6px">أصناف ناقصة</h2>
      <table><thead><tr><th>الصنف</th><th>الرصيد</th><th>الحد</th></tr></thead>
        <tbody>${rows(rep.lowItems || [], (x) => `<tr><td>${esc(x.name)}</td><td>${qtyTxt(x.stock)} ${esc(x.unit || '')}</td><td>${qtyTxt(x.min)}</td></tr>`)}</tbody></table>
      ${rep.estimated && rep.missingNames && rep.missingNames.length ? `<div class="ip-note">الربح تقديري — تكلفة الكيلو مش مسجلة لـ: ${esc(rep.missingNames.join('، '))}</div>` : ''}
      <div class="ip-foot">${esc(name)} — ${esc(phone)}</div>
    </div>`;
  window.print();
}

export function showWeekly(rep) {
  const r = rep || currentWeeklyReport();
  const line = (k, v, cls) => `<div class="wk-line"><span>${esc(k)}</span><b class="${cls || ''}">${v}</b></div>`;
  const m = modal({
    title: 'تقرير الأسبوع',
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:8px">${rangeLabel(r)}</div>
      <div class="card" style="margin-bottom:10px">
        ${line('المبيعات', EGP(r.sales))}
        ${line('عدد الفواتير', r.invoiceCount)}
        ${line('المصاريف', EGP(r.expenses))}
        ${line('تكلفة البضاعة', EGP(r.cogs))}
        ${line('الربح ' + (r.estimated ? '(تقديري)' : ''), EGP(r.profit), r.profit >= 0 ? 'ok' : 'bad')}
      </div>
      <div class="sec-title" style="margin:6px 2px"><h2 style="font-size:16px">أفضل الأصناف</h2></div>
      ${(r.topItems && r.topItems.length) ? `<div class="list">${r.topItems.map((x, i) => `<div class="list-row"><span class="ico-box">${i + 1}</span><span class="grow"><span class="t">${esc(x.name)}</span><span class="s">${qtyTxt(x.qty)} كمية</span></span><span class="end">${EGP(x.total)}</span></div>`).join('')}</div>` : '<div class="empty">مفيش مبيعات الأسبوع ده</div>'}
      <div class="sec-title" style="margin:10px 2px"><h2 style="font-size:16px">المستحق لك</h2><span class="hint">${EGP(r.debtTotal)}</span></div>
      ${(r.debtors && r.debtors.length) ? `<div class="list">${r.debtors.map((d) => `<div class="list-row"><span class="grow"><span class="t">${esc(d.name)}</span></span><span class="end">${EGP(d.amount)}</span></div>`).join('')}</div>` : '<div class="empty">مفيش ديون</div>'}
      <div class="sec-title" style="margin:10px 2px"><h2 style="font-size:16px">أصناف ناقصة</h2><span class="hint">${(r.lowItems || []).length}</span></div>
      ${(r.lowItems && r.lowItems.length) ? `<div class="list">${r.lowItems.slice(0, 6).map((x) => `<div class="list-row"><span class="grow"><span class="t">${esc(x.name)}</span><span class="s">الحد ${qtyTxt(x.min)} ${esc(x.unit || '')}</span></span><span class="end" style="color:#C0392B">${qtyTxt(x.stock)} ${esc(x.unit || '')}</span></div>`).join('')}</div>` : '<div class="empty">كل الأصناف رصيدها كويس</div>'}
      <div class="row" style="margin-top:12px;gap:8px">
        <button class="btn btn-ok btn-sm" id="wkWa" style="flex:1">${icon('chat', 'ic-sm')} ابعته واتساب</button>
        <button class="btn btn-primary btn-sm" id="wkPdf" style="flex:1">${icon('print', 'ic-sm')} حفظ PDF</button>
      </div>`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });
  m.el.querySelector('#wkWa').onclick = () => whatsappWeekly(r);
  m.el.querySelector('#wkPdf').onclick = () => { m.close(); setTimeout(() => printWeekly(r), 120); };
  return m;
}
