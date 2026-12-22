// التقارير
import { S, invoicesIn, salesTotal, cogsFor, expensesIn, expensesTotal, totalDebt, customerDebt, stockOf, activeItems, totalStockKg } from '../state.js?v=1797949241';
import { esc, EGP, num, qtyTxt, fmtDate, dayKey, monthStart, toDate } from '../util.js?v=1797949241';
import { icon } from '../icons.js?v=1797949241';
import { showWeekly, currentWeeklyReport, buildWeeklyReport, weekKeyOf } from '../weekly.js?v=1797949241';

let period = 'month';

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
  const stockRows = activeItems().map((it) => ({ it, q: stockOf(it.id) }));

  const wk = currentWeeklyReport();
  const pastWeeks = (S.weeklyReports || []).filter((r) => r.id !== weekKeyOf()).sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 4);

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
  const wkOpen = el.querySelector('#wkOpen');
  if (wkOpen) wkOpen.onclick = () => showWeekly(wk);
  el.querySelectorAll('[data-wk]').forEach((row) => {
    row.onclick = () => {
      const rep = (S.weeklyReports || []).find((r) => r.id === row.dataset.wk);
      if (rep) showWeekly(rep);
    };
  });
}
