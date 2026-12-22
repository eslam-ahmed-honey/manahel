// التقارير
import { S, invoicesIn, salesTotal, cogsFor, expensesIn, expensesTotal, totalDebt, customerDebt, stockOf, activeItems, totalStockKg, hiveExpensesIn, hiveExpensesTotal, seasonsOverlapping, seasonReport, agedDebt } from '../state.js?v=1797959758';
import { esc, EGP, num, qtyTxt, fmtDate, dayKey, monthStart, toDate, toast, seasonLabel } from '../util.js?v=1797959758';
import { icon } from '../icons.js?v=1797959758';
import { printReport } from '../ui.js?v=1797959758';
import { sendWhatsApp } from '../messages.js?v=1797959758';
import { exportMonthReport } from '../excel.js?v=1797959758';
import { showWeekly, currentWeeklyReport, buildWeeklyReport, weekKeyOf } from '../weekly.js?v=1797959758';

let period = 'month';
let repMonth = monthStart(new Date());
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
  const net = sales - cogs - exp;
  const margin = sales > 0 ? Math.round((net / sales) * 1000) / 10 : null;
  const cash = invs.filter((i) => i.payment !== 'credit').reduce((a, i) => a + num(i.total), 0);
  const credit = invs.filter((i) => i.payment === 'credit').reduce((a, i) => a + num(i.total), 0);
  const byItem = {};
  for (const inv of invs) for (const l of inv.lines || []) {
    const k = String(l.name || l.itemId || '');
    const it = S.items.find((i) => i.id === l.itemId);
    byItem[k] = byItem[k] || { name: String(l.name || '').split('—')[0].trim(), qty: 0, total: 0, unit: (it && it.unitLabel) || '' };
    byItem[k].qty += num(l.qty);
    byItem[k].total += num(l.total);
  }
  const top = Object.entries(byItem).sort((a, b) => b[1].total - a[1].total).slice(0, 5).map((x) => x[1]);
  // الموسم اللي واقع جوه الشهر (لو فيه أكتر من واحد، بناخد أكبر تداخل)
  let season = null;
  const ov = seasonsOverlapping(from, to);
  if (ov.length) {
    const overlapDays = (s) => {
      const a = Math.max(from.getTime(), new Date(s.start + 'T00:00:00').getTime());
      const b = Math.min(to.getTime(), new Date(s.end + 'T23:59:59').getTime());
      return Math.max(0, b - a);
    };
    const pick = ov.slice().sort((x, y) => overlapDays(y) - overlapDays(x))[0];
    const r = seasonReport(pick);
    if (r) season = { name: pick.name, start: pick.start, end: pick.end, sales: r.sales, exp: r.exp, net: r.net, count: r.count };
  }
  return { label: repLabel(repMonth), from, to, sales, cogs, exp, hiveExp, net, margin, count: invs.length, cash, credit, top, estimated: costInfo.estimated, season, seasonName: season ? season.name : '', seasonNet: season ? season.net : 0 };
}
function reportWaText(d) {
  const lines = [
    'تقرير شهر ' + d.label,
    'المبيعات: ' + EGP(d.sales),
    'تكلفة البضاعة: ' + EGP(d.cogs),
    'المصاريف: ' + EGP(d.exp) + (d.hiveExp > 0 ? ' (منها خلايا ' + EGP(d.hiveExp) + ')' : ''),
    'صافي الربح: ' + EGP(d.net) + (d.margin === null ? '' : ' (هامش ' + d.margin + '%)'),
    'عدد الفواتير: ' + d.count,
  ];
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

export function render(el) {
  const [from, to, label] = range();
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = salesTotal(invs);
  const costInfo = cogsFor(invs);
  const cogs = costInfo.cogs;
  const exp = expensesTotal(expensesIn(from, to));
  const periodHiveExp = hiveExpensesTotal(hiveExpensesIn(from, to));
  const gross = sales - cogs;
  const net = gross - exp;
  const cash = invs.filter((i) => i.payment !== 'credit').reduce((a, i) => a + num(i.total), 0);
  const credit = invs.filter((i) => i.payment === 'credit').reduce((a, i) => a + num(i.total), 0);

  // أفضل الأصناف
  const byItem = {};
  for (const inv of invs) for (const l of inv.lines || []) {
    const k = l.name || l.itemId;
    const it = S.items.find((i) => i.id === l.itemId);
    byItem[k] = byItem[k] || { qty: 0, total: 0, unit: (it && it.unitLabel) || '' };
    byItem[k].qty += num(l.qty);
    byItem[k].total += num(l.total);
  }
  const top = Object.entries(byItem).sort((a, b) => b[1].total - a[1].total).slice(0, 5);

  // المبيعات اليومية (آخر 7)
  const days = {};
  for (const inv of invs) { const k = dayKey(inv.date); days[k] = (days[k] || 0) + num(inv.total); }
  const dayRows = Object.entries(days).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 7);
  const maxDay = Math.max(1, ...dayRows.map((d) => d[1]));

  const debtors = S.customers.map((c) => ({ c, d: customerDebt(c.id) })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d);
  const aged = agedDebt();
  const stockRows = activeItems().map((it) => ({ it, q: stockOf(it.id) }));

  const wk = currentWeeklyReport();
  const pastWeeks = (S.weeklyReports || []).filter((r) => r.id !== weekKeyOf()).sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 4);

  const rd = reportData();

  el.innerHTML = `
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
      <div class="s" id="repLine" style="margin:8px 0 10px;color:var(--muted);font-size:12.5px">${EGP(rd.sales)} مبيعات • صافي ${EGP(rd.net)} • ${rd.count === 1 ? 'فاتورة واحدة' : rd.count === 2 ? 'فاتورتين' : rd.count <= 10 ? rd.count + ' فواتير' : rd.count + ' فاتورة'}${rd.season ? '<br>' + esc(seasonLabel(rd.season.name)) + ': صافي ' + EGP(rd.season.net) + ' (الموسم كامل)' : ''}</div>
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

    <div class="seg" style="margin-bottom:12px">
      <button data-p="today" class="${period === 'today' ? 'on' : ''}">اليوم</button>
      <button data-p="week" class="${period === 'week' ? 'on' : ''}">7 أيام</button>
      <button data-p="month" class="${period === 'month' ? 'on' : ''}">الشهر</button>
      <button data-p="season" class="${period === 'season' ? 'on' : ''}">الموسم</button>
    </div>

    <div class="sec-title"><h2>${label}</h2><span class="hint">${invs.length} فاتورة</span></div>
    <div class="stats">
      <div class="stat amber"><div class="k">المبيعات</div><div class="v">${EGP(sales)}</div></div>
      <div class="stat"><div class="k">كاش</div><div class="v">${EGP(cash)}</div></div>
      <div class="stat blue"><div class="k">آجل</div><div class="v">${EGP(credit)}</div></div>
      <div class="stat"><div class="k">المصاريف</div><div class="v">${EGP(exp)}</div></div>
    </div>

    <div class="card" style="margin-top:10px">
      <div class="cart-line"><span class="nm">إجمالي المبيعات</span><span class="end">${EGP(sales)}</span></div>
      <div class="cart-line"><span class="nm">تكلفة البضاعة المباعة${costInfo.estimated ? ' <span class="badge amber" style="font-size:11px">تقديري</span>' : ''}</span><span class="end">${EGP(cogs)}</span></div>
      <div class="cart-line"><span class="nm">مجمل الربح</span><span class="end" style="color:#1F7A4D">${EGP(gross)}</span></div>
      <div class="cart-line"><span class="nm">المصاريف</span><span class="end" style="color:#C0392B">${exp > 0 ? '−' : ''}${EGP(exp)}</span></div>
      ${periodHiveExp > 0 ? `<div class="cart-line" style="opacity:.9"><span class="nm" style="font-size:14px;color:var(--muted)">منها مصاريف خلايا</span><span class="end" style="font-size:14px;color:var(--muted)">${EGP(periodHiveExp)}</span></div>` : ''}
      ${costInfo.estimated ? `<div class="s" style="color:#8A5A08;background:var(--amber-soft);border-radius:12px;padding:8px 10px;margin:6px 0;font-size:13px">الربح تقديري: تكلفة الكيلو مش مسجلة لـ ${esc(costInfo.missingNames.slice(0,3).join('، '))}${costInfo.missingNames.length > 3 ? ' وغيرها' : ''}. سجّل التكلفة من الإعدادات → الأصناف.</div>` : ''}
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm" style="font-size:17px"><b>صافي الربح${costInfo.estimated ? ' (تقديري)' : ''}</b></span><span class="end" style="font-size:20px;color:${net >= 0 ? '#1F7A4D' : '#C0392B'}">${EGP(net)}</span></div>
    </div>

    <div class="sec-title"><h2>المبيعات بالأيام</h2></div>
    <div class="card">
      ${dayRows.length ? dayRows.map(([k, v]) => `
        <div style="margin-bottom:8px">
          <div class="row" style="justify-content:space-between;font-size:13px;color:#7A6E5F"><span>${k}</span><span>${EGP(v)}</span></div>
          <div style="height:10px;background:#F2EADC;border-radius:6px;overflow:hidden">
            <div style="height:100%;width:${Math.round((v / maxDay) * 100)}%;background:linear-gradient(90deg,#E8A62A,#C77E12)"></div>
          </div>
        </div>`).join('') : '<div class="empty">مفيش مبيعات في الفترة دي</div>'}
    </div>

    <div class="sec-title"><h2>أفضل الأصناف</h2></div>
    ${top.length ? `<div class="list">${top.map(([name, v]) => `
      <div class="list-row">
        <span class="grow"><span class="t">${esc(name)}</span><span class="s">${qtyTxt(v.qty)} ${esc(v.unit || 'وحدة')}</span></span>
        <span class="end">${EGP(v.total)}</span>
      </div>`).join('')}</div>` : '<div class="empty">مفيش بيانات</div>'}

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
        <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">${b.count ? b.count + (b.count === 1 ? ' عميل' : ' عميل') : 'مفيش'}${b.invoices ? ' • ' + b.invoices + (b.invoices === 1 ? ' فاتورة' : ' فاتورة') : ''}</div>
      </div>`).join('')}
    </div>
    ${aged.oldList.length ? `<div class="list">
      ${aged.oldList.map((r) => `<div class="list-row" style="cursor:default">
        <span class="ico-box">${icon('alert')}</span>
        <span class="grow"><span class="t">${esc(r.name)}</span><span class="s">متأخر ${r.days} يوم • ${r.invoices} فاتورة</span></span>
        <span class="end" style="color:#C0392B">${EGP(r.amount)}</span>
      </div>`).join('')}
    </div>` : '<div class="empty">مفيش ديون أقدم من ٦٠ يوم 👍</div>'}

    <div class="sec-title"><h2>المخزون الحالي</h2><span class="hint">${qtyTxt(Math.round(totalStockKg() * 100) / 100)} كيلو وزن</span></div>
    <div class="list">
      ${stockRows.map(({ it, q }) => `<div class="list-row">
        <span class="grow"><span class="t">${esc(it.name)}</span><span class="s">${it.unitLabel || ''}</span></span>
        <span class="end">${qtyTxt(q)} ${esc(it.unitLabel || '')}</span>
      </div>`).join('')}
    </div>
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { period = b.dataset.p; render(el); }; });

  const thisMonth = monthStart(new Date());
  el.querySelector('#repPrev').onclick = () => { repMonth = new Date(repMonth.getFullYear(), repMonth.getMonth() - 1, 1); render(el); };
  const nextBtn = el.querySelector('#repNext');
  const canNext = repMonth.getFullYear() < thisMonth.getFullYear() || repMonth.getMonth() < thisMonth.getMonth();
  nextBtn.disabled = !canNext;
  if (nextBtn) nextBtn.onclick = () => {
    if (!canNext) return;
    repMonth = new Date(repMonth.getFullYear(), repMonth.getMonth() + 1, 1);
    render(el);
  };
  el.querySelector('#repPdf').onclick = () => { setTimeout(() => printReport(reportData()), 60); };
  el.querySelector('#repXls').onclick = async () => {
    try { const r = await exportMonthReport(reportData()); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
  el.querySelector('#repWa').onclick = () => { const d = reportData(); sendWhatsApp('', reportWaText(d)); };
  const wkOpen = el.querySelector('#wkOpen');
  if (wkOpen) wkOpen.onclick = () => showWeekly(wk);
  el.querySelectorAll('[data-wk]').forEach((row) => {
    row.onclick = () => {
      const rep = (S.weeklyReports || []).find((r) => r.id === row.dataset.wk);
      if (rep) showWeekly(rep);
    };
  });
}
