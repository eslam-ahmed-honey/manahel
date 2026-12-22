// التقارير — شاشات جوه شاشة «التقارير»
import { S, invoicesIn, salesTotal, cogsFor, expensesIn, expensesTotal, totalDebt, customerDebt, stockOf, activeItems, totalStockKg, hiveExpensesIn, hiveExpensesTotal, seasonsOverlapping, seasonReport, agedDebt, returnsIn, returnsTotal, realCostOfSeason, realCostByType, seasonAt, productionKg, productionsIn, stagnantItems, shippingIn, openingStockValue, openingMovements } from '../state.js?v=1797972688';
import { esc, EGP, num, qtyTxt, fmtDate, dayKey, monthStart, toDate, toast, seasonLabel } from '../util.js?v=1797972688';
import { icon } from '../icons.js?v=1797972688';
import { printReport } from '../ui.js?v=1797972688';
import { sendWhatsApp } from '../messages.js?v=1797972688';
import { exportMonthReport, exportInvoices, exportStock, exportOrders } from '../excel.js?v=1797972688';
import { showWeekly, currentWeeklyReport, buildWeeklyReport, weekKeyOf } from '../weekly.js?v=1797972688';

let period = 'month';
let repMonth = monthStart(new Date());
const TITLES = { month: 'التقرير الشهري', sales: 'تقرير المبيعات', debts: 'أعمار الديون', stock: 'تقرير المخزون', excel: 'تصدير إكسل', stagnant: 'الأصناف الراكدة' };
const SUBS = { month: 'مبيعات وربح ومصاريف الشهر', sales: 'مبيعات الفترة وأفضل الأصناف', debts: '0-30 و31-60 وأكتر من 60 يوم', stock: 'الكميات والرصيد القليل', excel: 'نزّل التقارير ملف Excel', stagnant: 'بضاعة عندك ومحصلش عليها بيع' };

const repLabel = (d) => d.toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });
function repRange(d) {
  return [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59)];
}
function reportData() {
  const [from, to] = repRange(repMonth);
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = salesTotal(invs);
  const costInfo = cogsFor(invs);
  const cogs = costInfo.cogs;
  const exp = expensesTotal(expensesIn(from, to));
  const hiveExp = hiveExpensesTotal(hiveExpensesIn(from, to));
  const ret = returnsTotal(returnsIn(from, to));
  const shipping = shippingIn(invs);
  const opening = openingStockValue();
  const net = sales - cogs - exp - ret - shipping;
  const season = seasonsOverlapping(from, to).map((s) => seasonReport(s)).sort((a, b) => b.sales - a.sales)[0] || null;
  const byItem = {};
  for (const inv of invs) for (const l of inv.lines || []) {
    const k = l.name || l.itemId;
    byItem[k] = byItem[k] || { qty: 0, total: 0 };
    byItem[k].qty += num(l.qty);
    byItem[k].total += num(l.total);
  }
  const top = Object.entries(byItem).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total).slice(0, 5);
  return { from, to, invs, sales, cogs, estimated: costInfo.estimated, missingNames: costInfo.missingNames, exp, hiveExp, returns: ret, shipping, opening, net, season, top, count: invs.length };
}

function reportWaText(d) {
  const lines = [
    'تقرير ' + repLabel(repMonth) + ' — ' + ((S.settings && S.settings.businessName) || 'مناحل عزة الاسلام'),
    'المبيعات: ' + EGP(d.sales),
    'المصاريف: ' + EGP(d.exp),
    'صافي الربح: ' + EGP(d.net) + (d.estimated ? ' (تقديري)' : ''),
  ];
  if (d.returns > 0) lines.push('مرتجعات: ' + EGP(d.returns));
  if (d.season) lines.push(seasonLabel(d.season.name) + ': إيراد ' + EGP(d.season.sales) + ' — صافي ' + EGP(d.season.net) + ' (حساب الموسم كامل)');
  if (d.top.length) lines.push('أعلى الأصناف: ' + d.top.slice(0, 3).map((t) => t.name + ' ' + qtyTxt(t.qty)).join('، '));
  return lines.join('\n');
}

function range() {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (period === 'today') return [new Date(now.getFullYear(), now.getMonth(), now.getDate()), to, 'اليوم'];
  if (period === 'week') { const f = new Date(to); f.setDate(f.getDate() - 6); f.setHours(0, 0, 0, 0); return [f, to, 'آخر 7 أيام']; }
  if (period === 'month') return [monthStart(now), to, 'الشهر ده'];
  if (period === 'season') {
    const s = toDate((S.settings && S.settings.seasonStart) || '2026-11-01') || monthStart(now);
    return [s, to, 'الموسم'];
  }
  return [null, to, 'كل الفترة'];
}

/* تفاصيل الفترة: مبيعات، أيام، أفضل الأصناف */
function periodData() {
  const [from, to, label] = range();
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = salesTotal(invs);
  const cash = invs.filter((i) => i.payment !== 'credit').reduce((a, i) => a + num(i.total), 0);
  const credit = invs.filter((i) => i.payment === 'credit').reduce((a, i) => a + num(i.total), 0);
  const byItem = {};
  for (const inv of invs) for (const l of inv.lines || []) {
    const k = l.name || l.itemId;
    const it = S.items.find((i) => i.id === l.itemId);
    byItem[k] = byItem[k] || { qty: 0, total: 0, unit: (it && it.unitLabel) || '' };
    byItem[k].qty += num(l.qty);
    byItem[k].total += num(l.total);
  }
  const top = Object.entries(byItem).sort((a, b) => b[1].total - a[1].total).slice(0, 5);
  const days = {};
  for (const inv of invs) { const k = dayKey(inv.date); days[k] = (days[k] || 0) + num(inv.total); }
  const dayRows = Object.entries(days).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 7);
  const maxDay = Math.max(1, ...dayRows.map((d) => d[1]));
  return { label, invs, sales, cash, credit, top, dayRows, maxDay };
}

const segHtml = () => `
  <div class="seg" style="margin-bottom:12px">
    <button data-p="today" class="${period === 'today' ? 'on' : ''}">اليوم</button>
    <button data-p="week" class="${period === 'week' ? 'on' : ''}">7 أيام</button>
    <button data-p="month" class="${period === 'month' ? 'on' : ''}">الشهر</button>
    <button data-p="season" class="${period === 'season' ? 'on' : ''}">الموسم</button>
  </div>`;

const daysHtml = (pd) => `
  <div class="sec-title"><h2>المبيعات بالأيام</h2></div>
  <div class="card">
    ${pd.dayRows.length ? pd.dayRows.map(([k, v]) => `
      <div style="margin-bottom:8px">
        <div class="row" style="justify-content:space-between;font-size:13px;color:#7A6E5F"><span>${k}</span><span>${EGP(v)}</span></div>
        <div style="height:10px;background:#F2EADC;border-radius:6px;overflow:hidden">
          <div style="height:100%;width:${Math.round((v / pd.maxDay) * 100)}%;background:linear-gradient(90deg,#E8A62A,#C77E12)"></div>
        </div>
      </div>`).join('') : '<div class="empty">مفيش مبيعات في الفترة دي</div>'}
  </div>`;

const topHtml = (pd) => `
  <div class="sec-title"><h2>أفضل الأصناف</h2></div>
  ${pd.top.length ? `<div class="list">${pd.top.map(([name, v]) => `
    <div class="list-row">
      <span class="grow"><span class="t">${esc(name)}</span><span class="s">${qtyTxt(v.qty)} ${esc(v.unit || 'وحدة')}</span></span>
      <span class="end">${EGP(v.total)}</span>
    </div>`).join('')}</div>` : '<div class="empty">مفيش بيانات</div>'}`;

export function render(el, section) {
  const sec = TITLES[section] ? section : 'month';
  const head = `
    <div class="hub-back">
      <button id="backHub">‹ التقارير</button>
      <h2>${TITLES[sec]}</h2>
    </div>`;

  if (sec === 'excel') { renderExcel(el, head); return; }
  if (sec === 'debts') { renderDebts(el, head); return; }
  if (sec === 'stock') { renderStock(el, head); return; }
  if (sec === 'sales') { renderSales(el, head); return; }
  if (sec === 'stagnant') { renderStagnant(el, head); return; }
  renderMonth(el, head);
}

function wireBack(el) {
  const b = el.querySelector('#backHub');
  if (b) b.onclick = () => { location.hash = '#/reports'; };
  el.querySelectorAll('.seg button').forEach((x) => { x.onclick = () => { period = x.dataset.p; render(el, location.hash.split('/')[2] || 'month'); }; });
}

/* التكلفة الحقيقية للكيلو */
function realCostCard() {
  const season = seasonAt(new Date());
  const rc = season ? realCostOfSeason(season) : null;
  const types = realCostByType().filter((t) => t.kg > 0);
  // الكارت ده للموسم بس — مش بيظهر غير لما يبقى فيه إنتاج مسجل
  if (!rc || !(rc.kg > 0)) return '';
  const rows = types.slice(0, 6).map((t) => `<div class="cart-line">
      <span class="nm" style="font-size:14px">${esc(t.type)} <span style="color:var(--muted);font-size:12px">(${qtyTxt(t.kg)} ك)</span></span>
      <span class="end" style="font-size:14px">${t.costPerKg === null ? '—' : EGP(t.costPerKg)}<span style="display:block;font-size:11px;color:var(--muted);font-weight:600">نصيبه من المشترك ${EGP(t.shared)}</span></span>
    </div>`).join('');
  return `
    <div class="card" style="margin-top:10px">
      <div class="sec-title" style="margin:0 0 6px"><h2 style="font-size:15px">حساب الموسم (منفصل)</h2><span class="hint">${esc(seasonLabel(rc.name))}</span></div>
      <div class="cart-line"><span class="nm">مصاريف الموسم</span><span class="end">${EGP(rc.expenses)}</span></div>
      <div class="cart-line"><span class="nm">مشتريات الموسم</span><span class="end">${EGP(rc.purchases)}</span></div>
      <div class="cart-line"><span class="nm">إجمالي المشترك</span><span class="end">${EGP(rc.total)}</span></div>
      <div class="cart-line"><span class="nm">الإنتاج</span><span class="end">${qtyTxt(rc.kg)} كيلو</span></div>
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm"><b>متوسط تكلفة الكيلو</b></span><span class="end" style="font-size:19px;color:${rc.costPerKg === null ? '#C0392B' : 'var(--honey)'}">${rc.costPerKg === null ? 'لسه' : EGP(rc.costPerKg)}</span></div>
      ${rows ? `<div class="sec-title" style="margin:10px 2px 4px"><h2 style="font-size:14px">نصيب كل نوع عسل</h2></div>${rows}` : ''}
      <div class="s" style="color:var(--muted);font-size:12px;margin-top:6px">ده حساب الموسم بس (مصاريف ومشتريات الموسم ÷ إنتاج الموسم)، ومنفصل تمامًا عن تكلفة الشراء. تكلفة وربح كل صنف في شاشة «الأرباح» بتتحسب من متوسط سعر الشراء في فواتير المشتريات.</div>
      ${rc.estimated ? '<div class="s" style="color:var(--muted);font-size:12px;margin-top:4px">موسم العصرة بيتسجل في مايو ويونيو — الأرقام دي بتظهر لما تتسجل عصرات الموسم.</div>' : ''}
    </div>`;
}

let stagnantDays = 30;

function renderStagnant(el, head) {
  const rows = stagnantItems(stagnantDays);
  const total = Math.round(rows.reduce((a, r) => a + r.value, 0) * 100) / 100;
  el.innerHTML = `
    ${head}
    <div class="seg" id="stgSeg" style="margin-bottom:12px">
      ${[30, 60, 90].map((d) => `<button data-d="${d}" class="${stagnantDays === d ? 'on' : ''}">${d} يوم</button>`).join('')}
    </div>
    <div class="stats" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">فلوس واقفة</div><div class="v">${EGP(total)}</div></div>
      <div class="stat"><div class="k">عدد الأصناف</div><div class="v">${rows.length}</div></div>
    </div>
    ${rows.length ? `<div class="list">${rows.map((r) => `
      <div class="list-row">
        <span class="ico-box">${icon('box')}</span>
        <span class="grow">
          <span class="t">${esc(r.item.name)}</span>
          <span class="s">${qtyTxt(r.stock)} ${esc(r.item.unitLabel || '')} • ${r.last ? 'آخر بيع من ' + r.days + ' يوم' : 'عمره ما اتباع'}${r.costKnown ? '' : ' • التكلفة غير معروفة'}</span>
        </span>
        <span class="end">${r.costKnown ? EGP(r.value) : '—'}</span>
      </div>`).join('')}</div>` : `<div class="empty">مفيش أصناف راكدة من ${stagnantDays} يوم — تمام</div>`}
    <div class="s" style="color:var(--muted);font-size:12px;margin-top:10px">الحساب: أصناف ليها رصيد ومحصلش عليها بيع في المدة المختارة. القيمة بتتحسب بتكلفة الشراء.</div>
    <div style="height:20px"></div>
  `;
  el.querySelectorAll('#stgSeg button').forEach((b) => {
    b.onclick = () => { stagnantDays = num(b.dataset.d); render(el, 'stagnant'); };
  });
}

function renderMonth(el, head) {
  const pd = periodData();
  const d = reportData();
  const wk = currentWeeklyReport();
  const pastWeeks = (S.weeklyReports || []).filter((r) => r.id !== weekKeyOf()).sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 4);
  const exp = d.exp;
  const gross = d.sales - d.cogs;

  el.innerHTML = `
    ${head}
    <div class="card wk-card" style="margin-bottom:12px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
        <div class="grow">
          <div class="wk-t">${icon('chart', 'ic-sm')} تقرير الأسبوع</div>
          <div class="wk-s">مبيعات ${EGP(wk.sales)} • ربح ${EGP(wk.profit)}${wk.estimated ? ' (تقديري)' : ''}</div>
        </div>
        <button class="btn btn-primary btn-sm" id="wkOpen">افتح التقرير</button>
      </div>
    </div>
    <div class="card" style="padding:12px;margin-bottom:12px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:8px">
        <b style="font-size:15px">تقرير شهري PDF</b>
        <span class="row" style="gap:6px;align-items:center">
          <button class="btn btn-ghost btn-sm" id="repPrev" aria-label="الشهر اللي فات" style="min-width:44px">‹</button>
          <b id="repMonth" style="font-size:14px;white-space:nowrap">${esc(repLabel(repMonth))}</b>
          <button class="btn btn-ghost btn-sm" id="repNext" aria-label="الشهر اللي جاي" style="min-width:44px">›</button>
        </span>
      </div>
      <div class="s" id="repLine" style="margin:8px 0 10px;color:var(--muted);font-size:12.5px">${EGP(d.sales)} مبيعات • صافي ${EGP(d.net)} • ${d.count === 1 ? 'فاتورة واحدة' : d.count === 2 ? 'فاتورتين' : d.count <= 10 ? d.count + ' فواتير' : d.count + ' فاتورة'}${d.season ? '<br>' + esc(seasonLabel(d.season.name)) + ': صافي ' + EGP(d.season.net) + ' (الموسم كامل)' : ''}</div>
      <div class="row" style="gap:8px">
        <button class="btn btn-primary" id="repPdf" style="flex:1.6">${icon('print', 'ic-sm')} PDF</button>
        <button class="btn btn-ghost" id="repXls" style="flex:1.3">${icon('download', 'ic-sm')} إكسيل</button>
        <button class="btn btn-ok" id="repWa" style="flex:1">${icon('chat', 'ic-sm')} واتساب</button>
      </div>
    </div>
    ${pastWeeks.length ? `<div class="list" style="margin-bottom:12px">${pastWeeks.map((r) => `
      <div class="list-row" data-wk="${r.id}" style="cursor:pointer">
        <span class="ico-box">${icon('calendar')}</span>
        <span class="grow"><span class="t">أسبوع ${fmtDate(r.from)}</span><span class="s">مبيعات ${EGP(r.sales)} • ربح ${EGP(r.profit)}</span></span>
        <span class="end">${EGP(r.sales)}</span>
      </div>`).join('')}</div>` : ''}

    ${segHtml()}

    <div class="sec-title"><h2>${pd.label}</h2><span class="hint">${pd.invs.length} فاتورة</span></div>
    <div class="stats">
      <div class="stat amber"><div class="k">المبيعات</div><div class="v">${EGP(pd.sales)}</div></div>
      <div class="stat"><div class="k">كاش</div><div class="v">${EGP(pd.cash)}</div></div>
      <div class="stat blue"><div class="k">آجل</div><div class="v">${EGP(pd.credit)}</div></div>
      <div class="stat"><div class="k">المصاريف</div><div class="v">${EGP(exp)}</div></div>
    </div>

    <div class="card" style="margin-top:10px">
      <div class="cart-line"><span class="nm">إجمالي المبيعات</span><span class="end">${EGP(d.sales)}</span></div>
      <div class="cart-line"><span class="nm">تكلفة البضاعة المباعة${d.estimated ? ' <span class="badge amber" style="font-size:11px">تقديري</span>' : ''}</span><span class="end">${EGP(d.cogs)}</span></div>
      <div class="cart-line"><span class="nm">مجمل الربح</span><span class="end" style="color:#1F7A4D">${EGP(gross)}</span></div>
      <div class="cart-line"><span class="nm">المصاريف</span><span class="end" style="color:#C0392B">${exp > 0 ? '−' : ''}${EGP(exp)}</span></div>
      ${d.shipping > 0 ? `<div class="cart-line"><span class="nm">نقل / شحن على الفواتير</span><span class="end" style="color:#C0392B">−${EGP(d.shipping)}</span></div>` : ''}
      ${d.opening > 0 ? `<div class="cart-line"><span class="nm" style="color:var(--muted);font-size:14px">رصيد أول المدة (مخزون)</span><span class="end" style="font-size:14px;color:var(--muted)">${EGP(d.opening)}</span></div>` : ''}
      ${d.hiveExp > 0 ? `<div class="cart-line" style="opacity:.9"><span class="nm" style="font-size:14px;color:var(--muted)">منها مصاريف خلايا</span><span class="end" style="font-size:14px;color:var(--muted)">${EGP(d.hiveExp)}</span></div>` : ''}
      ${d.returns > 0 ? `<div class="cart-line"><span class="nm">مرتجعات <span class="badge amber" style="font-size:11px">مش مبيعات</span></span><span class="end" style="color:#C0392B">−${EGP(d.returns)}</span></div>` : ''}
      ${d.estimated ? `<div class="s" style="color:#8A5A08;background:var(--amber-soft);border-radius:12px;padding:8px 10px;margin:6px 0;font-size:13px">التكلفة غير معروفة لـ ${esc(d.missingNames.slice(0, 3).join('، '))}${d.missingNames.length > 3 ? ' وغيرها' : ''} — مفيش فاتورة شراء مسجلة للصنف، فالربح مش محسوب عليهم. سجّل فاتورة شراء أو سعر التكلفة من الإعدادات → الأصناف.</div>` : ''}
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm" style="font-size:17px"><b>صافي الربح${d.estimated ? ' (تقديري)' : ''}</b></span><span class="end" style="font-size:20px;color:${d.net >= 0 ? '#1F7A4D' : '#C0392B'}">${EGP(d.net)}</span></div>
    </div>

    ${realCostCard()}
    ${daysHtml(pd)}
    ${topHtml(pd)}
    <div style="height:20px"></div>
  `;

  wireBack(el);
  const thisMonth = monthStart(new Date());
  el.querySelector('#repPrev').onclick = () => { repMonth = new Date(repMonth.getFullYear(), repMonth.getMonth() - 1, 1); render(el, 'month'); };
  const nextBtn = el.querySelector('#repNext');
  const canNext = repMonth.getFullYear() < thisMonth.getFullYear() || repMonth.getMonth() < thisMonth.getMonth();
  nextBtn.disabled = !canNext;
  nextBtn.onclick = () => { if (!canNext) return; repMonth = new Date(repMonth.getFullYear(), repMonth.getMonth() + 1, 1); render(el, 'month'); };
  el.querySelector('#repPdf').onclick = () => { setTimeout(() => printReport(reportData()), 60); };
  el.querySelector('#repXls').onclick = async () => {
    try { const r = await exportMonthReport(reportData()); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
  el.querySelector('#repWa').onclick = () => { const dd = reportData(); sendWhatsApp('', reportWaText(dd)); };
  const wkOpen = el.querySelector('#wkOpen');
  if (wkOpen) wkOpen.onclick = () => showWeekly(wk);
  el.querySelectorAll('[data-wk]').forEach((row) => {
    row.onclick = () => {
      const rep = (S.weeklyReports || []).find((r) => r.id === row.dataset.wk);
      if (rep) showWeekly(rep);
    };
  });
}

function renderSales(el, head) {
  const pd = periodData();
  el.innerHTML = `
    ${head}
    ${segHtml()}
    <div class="sec-title"><h2>${pd.label}</h2><span class="hint">${pd.invs.length} فاتورة</span></div>
    <div class="stats stats3">
      <div class="stat amber"><div class="k">المبيعات</div><div class="v">${EGP(pd.sales)}</div></div>
      <div class="stat"><div class="k">كاش</div><div class="v">${EGP(pd.cash)}</div></div>
      <div class="stat blue"><div class="k">آجل</div><div class="v">${EGP(pd.credit)}</div></div>
    </div>
    ${daysHtml(pd)}
    ${topHtml(pd)}
    <div style="height:20px"></div>
  `;
  wireBack(el);
}

function renderDebts(el, head) {
  const debtors = S.customers.map((c) => ({ c, d: customerDebt(c.id) })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d);
  const aged = agedDebt();
  el.innerHTML = `
    ${head}
    <div class="sec-title"><h2>الديون</h2><span class="hint">الإجمالي ${EGP(totalDebt())}</span></div>
    ${debtors.length ? `<div class="list">${debtors.map(({ c, d }) => `
      <div class="list-row">
        <span class="grow"><span class="t">${esc(c.name)}</span><span class="s">${esc(c.phone || '')}</span></span>
        <span class="end" style="color:#C0392B">${EGP(d)}</span>
      </div>`).join('')}</div>` : '<div class="empty">مفيش ديون 👍</div>'}

    <div class="sec-title"><h2>أعمار الديون</h2><span class="hint">${EGP(aged.total)}</span></div>
    <div class="stats stats3" style="margin-bottom:10px">
      ${aged.rows.map((b, i) => `<div class="stat ${i === 0 ? 'ok' : i === 1 ? 'amber' : 'danger'}">
        <div class="k">${esc(b.label)}</div><div class="v">${EGP(b.amount)}</div>
        <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">${b.count ? b.count + ' عميل' : 'مفيش'}${b.invoices ? ' • ' + b.invoices + ' فاتورة' : ''}</div>
      </div>`).join('')}
    </div>
    ${aged.oldList.length ? `<div class="list">
      ${aged.oldList.map((r) => `<div class="list-row" style="cursor:default">
        <span class="ico-box">${icon('alert')}</span>
        <span class="grow"><span class="t">${esc(r.name)}</span><span class="s">متأخر ${r.days} يوم • ${r.invoices} فاتورة</span></span>
        <span class="end" style="color:#C0392B">${EGP(r.amount)}</span>
      </div>`).join('')}
    </div>` : '<div class="empty">مفيش ديون أقدم من ٦٠ يوم 👍</div>'}
    <div style="height:20px"></div>
  `;
  wireBack(el);
}

function renderStock(el, head) {
  const rows = activeItems().map((it) => ({ it, q: stockOf(it.id), min: (it.minStock ?? 5) }));
  const low = rows.filter((r) => r.q <= Number(r.min));
  const kg = Math.round(totalStockKg() * 100) / 100;
  el.innerHTML = `
    ${head}
    <div class="stats stats3" style="margin-bottom:10px">
      <div class="stat amber"><div class="k">وزن المخزون</div><div class="v">${qtyTxt(kg)} كجم</div></div>
      <div class="stat"><div class="k">عدد الأصناف</div><div class="v">${rows.length}</div></div>
      <div class="stat ${low.length ? 'danger' : 'ok'}"><div class="k">رصيد قليل</div><div class="v">${low.length}</div></div>
    </div>
    <div class="row" style="gap:8px;margin-bottom:12px">
      <button class="btn btn-ghost" id="stockXls" style="flex:1">${icon('download', 'ic-sm')} إكسيل المخزون</button>
      <button class="btn btn-primary" id="stockGo" style="flex:1">${icon('box', 'ic-sm')} افتح المخزن</button>
    </div>
    <div class="sec-title"><h2>الأصناف</h2><span class="hint">${low.length ? low.length + ' محتاج تعبئة' : 'كله تمام'}</span></div>
    <div class="list">
      ${rows.map(({ it, q, min }) => `<div class="list-row">
        <span class="grow"><span class="t">${esc(it.name)}</span><span class="s">الحد الأدنى ${qtyTxt(min)} ${esc(it.unitLabel || '')}</span></span>
        <span class="end" style="color:${q <= Number(min) ? '#C0392B' : 'inherit'}">${qtyTxt(q)} ${esc(it.unitLabel || '')}</span>
      </div>`).join('')}
    </div>
    <div style="height:20px"></div>
  `;
  wireBack(el);
  el.querySelector('#stockGo').onclick = () => { location.hash = '#/stock'; };
  el.querySelector('#stockXls').onclick = async () => {
    try { const r = await exportStock(); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
}

function renderExcel(el, head) {
  const btn = (id, t, s, ic) => `
    <button class="list-row" id="${id}" style="width:100%;text-align:right;cursor:pointer">
      <span class="ico-box">${icon(ic)}</span>
      <span class="grow"><span class="t">${t}</span><span class="s">${s}</span></span>
      <span class="end">${icon('download', 'ic-sm')}</span>
    </button>`;
  el.innerHTML = `
    ${head}
    <div class="card" style="padding:10px">
      <div class="list">
        ${btn('exMonth', 'التقرير الشهري', 'مبيعات ومصاريف وأرباح الشهر الحالي', 'chart')}
        ${btn('exInvoices', 'الفواتير', 'كل الفواتير بالتفاصيل', 'sell')}
        ${btn('exStock', 'المخزون', 'الكميات والأسعار والتكلفة', 'box')}
        ${btn('exOrders', 'الطلبيات', 'الطلبيات وحالتها', 'transfer')}
      </div>
      <div class="s" style="font-size:12px;color:var(--muted);padding:8px 6px 2px">تصدير المواسم موجود جوه «تقرير المواسم».</div>
    </div>
    <div style="height:20px"></div>
  `;
  wireBack(el);
  const run = (id, fn, label) => {
    const b = el.querySelector('#' + id);
    if (b) b.onclick = async () => {
      try { const r = await fn(); toast('اتحمّل ' + (r && r.filename ? r.filename : label), 'ok'); }
      catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
    };
  };
  run('exMonth', () => exportMonthReport(reportData()), 'التقرير الشهري');
  run('exInvoices', () => exportInvoices(), 'الفواتير');
  run('exStock', () => exportStock(), 'المخزون');
  run('exOrders', () => exportOrders(), 'الطلبيات');
}
