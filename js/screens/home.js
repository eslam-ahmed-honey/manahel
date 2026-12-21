// الرئيسية
import { S, invoicesIn, salesTotal, totalDebt, stockOf, activeItems, totalStockKg, recurringDue, cycleLabel, lowStockItems, minStockOf, oldestUnpaidDays, customerDebt } from '../state.js?v=1797887657';
import { esc, EGP, fmtDate, fmtTime, num, todayKey, monthStart, dayKey } from '../util.js?v=1797887657';
import { showInvoice } from '../ui.js?v=1797887657';
import { icon } from '../icons.js?v=1797887657';

export function render(el) {
  const today = new Date();
  const tKey = todayKey();
  const todayInvs = S.invoices.filter((i) => !i.canceled && dayKey(i.date) === tKey);
  const monthInvs = S.invoices.filter((i) => !i.canceled && new Date(i.date) >= monthStart(today));
  const debt = totalDebt();
  const dueRecs = S.recurring.filter((r) => recurringDue(r));
  const hasStock = activeItems().some((it) => stockOf(it.id) > 0);
  const low = hasStock ? lowStockItems() : [];
  const oldDebtors = S.customers
    .map((c) => ({ c, days: oldestUnpaidDays(c.id), amount: customerDebt(c.id) }))
    .filter((x) => x.days > 30 && x.amount > 0.5)
    .sort((a, b) => b.days - a.days);

  const alerts = [];
  low.slice(0, 3).forEach((it) => alerts.push({
    icon: 'box', cls: 'amber',
    title: 'رصيد قليل: ' + it.name,
    sub: 'الرصيد ' + stockOf(it.id) + ' — الحد ' + minStockOf(it),
    route: '#/stock',
  }));
  if (low.length > 3) alerts.push({ icon: 'box', cls: 'amber', title: 'و' + (low.length - 3) + ' صنف كمان رصيده قليل', sub: '', route: '#/stock' });
  oldDebtors.slice(0, 3).forEach(({ c, days, amount }) => alerts.push({
    icon: 'user', cls: 'danger',
    title: c.name + ' عليه ' + EGP(amount),
    sub: 'أقدم فاتورة آجل من ' + days + ' يوم',
    route: '#/customers',
  }));
  dueRecs.forEach((r) => alerts.push({
    icon: 'transfer', cls: 'blue',
    title: 'مصروف مستحق: ' + r.name,
    sub: EGP(r.amount) + ' — ' + cycleLabel(r.cycle),
    route: '#/expenses',
  }));

  const recent = S.invoices.filter((i) => !i.canceled)
    .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  el.innerHTML = `
    <button class="hero-sell" id="newSale">
      ${icon('sell', 'ic-lg')}
      <span>بيعة جديدة</span>
    </button>

    <div class="stats">
      <div class="stat amber"><div class="k">مبيعات اليوم</div><div class="v">${EGP(salesTotal(todayInvs))}</div></div>
      <div class="stat"><div class="k">فواتير اليوم</div><div class="v">${todayInvs.length}</div></div>
      <div class="stat blue"><div class="k">مبيعات الشهر</div><div class="v">${EGP(salesTotal(monthInvs))}</div></div>
      <div class="stat ${debt > 0 ? 'danger' : 'ok'}"><div class="k">إجمالي الديون (آجل)</div><div class="v">${EGP(debt)}</div></div>
    </div>

    ${alerts.length ? `
      <div class="sec-title"><h2>تنبيهات</h2><span class="hint">${alerts.length}</span></div>
      <div class="list">
        ${alerts.map((a) => `
          <div class="list-row" data-route="${a.route}" style="cursor:pointer">
            <span class="ico-box">${icon(a.icon)}</span>
            <span class="grow"><span class="t">${esc(a.title)}</span>${a.sub ? `<span class="s">${esc(a.sub)}</span>` : ''}</span>
            <span class="badge ${a.cls}">تنبيه</span>
          </div>`).join('')}
      </div>` : ''}

    ${!hasStock ? `
      <div class="card empty-stock">
        <div class="es-ic">${icon('box', 'ic-lg')}</div>
        <div class="es-t">المخزن فاضي</div>
        <div class="es-s">سجّل أول دخول بضاعة عشان الأرصدة والتنبيهات تشتغل</div>
        <button class="btn btn-primary btn-xl" id="goIn">${icon('arrowIn', 'ic-sm')} سجّل دخول بضاعة</button>
      </div>` : `
    <div class="sec-title"><h2>المخزون</h2><span class="hint">${totalStockKg()} كيلو إجمالي</span></div>
    ${low.length ? `
      <div class="list">
        ${low.slice(0, 6).map((it) => `
          <div class="list-row" onclick="location.hash='#/stock'">
            <span class="ico-box">${icon('box')}</span>
            <span class="grow"><span class="t">${esc(it.name)}</span><span class="s">الرصيد ${stockOf(it.id)} ${esc(it.unitLabel || '')} — الحد ${minStockOf(it)}</span></span>
            <span class="badge danger">قليل</span>
          </div>`).join('')}
      </div>` : `<div class="card"><span style="color:#7A6E5F">كل الأصناف رصيدها كويس 👍</span></div>`}
    `}

    <div class="sec-title"><h2>آخر الفواتير</h2><span class="hint">اضغط على أي فاتورة</span></div>
    ${recent.length ? `<div class="list">${recent.map((inv) => `
      <div class="list-row" data-inv="${inv.id}" style="cursor:pointer">
        <span class="grow">
          <span class="t">${esc(inv.customerName || 'عميل نقدي')} — ${esc(inv.number || '')}</span>
          <span class="s">${fmtDate(inv.date)} ${fmtTime(inv.date)} • ${inv.channel === 'wholesale' ? 'جملة' : 'قطاعي'} • ${inv.payment === 'credit' ? 'آجل' : 'كاش'}</span>
        </span>
        <span class="end">${EGP(inv.total)}</span>
      </div>`).join('')}</div>` : `<div class="empty">لسه مفيش فواتير — اضغط "بيعة جديدة"</div>`}
  `;

  el.querySelector('#newSale').onclick = () => { location.hash = '#/sell'; };
  const goIn = el.querySelector('#goIn');
  if (goIn) goIn.onclick = () => { location.hash = '#/stock/in'; };
  el.querySelectorAll('[data-route]').forEach((row) => {
    row.onclick = () => { location.hash = row.dataset.route; };
  });
  el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => {
      const inv = S.invoices.find((i) => i.id === row.dataset.inv);
      if (inv) showInvoice(inv);
    };
  });
}
