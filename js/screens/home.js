// الرئيسية
import { S, salesTotal, totalDebt, stockOf, activeItems, totalStockKg, recurringDue, cycleLabel, lowStockItems, minStockOf, debtorsList, paymentsIn, paymentsTotal, hiveDue, lastHiveOf, openOrders } from '../state.js?v=1797948674';
import { esc, EGP, qtyTxt, num, fmtDate, fmtTime, todayKey, monthStart, dayKey } from '../util.js?v=1797948674';
import { showInvoice } from '../ui.js?v=1797948674';
import { icon } from '../icons.js?v=1797948674';
import { weekKeyOf, currentWeeklyReport, showWeekly } from '../weekly.js?v=1797948674';

export function render(el) {
  const today = new Date();
  const tKey = todayKey();
  const todayInvs = S.invoices.filter((i) => !i.canceled && dayKey(i.date) === tKey);
  const monthInvs = S.invoices.filter((i) => !i.canceled && new Date(i.date) >= monthStart(today));
  const debt = totalDebt();
  const collected = paymentsTotal(paymentsIn(monthStart(today), today));
  const dueRecs = S.recurring.filter((r) => recurringDue(r));
  const hasStock = activeItems().some((it) => stockOf(it.id) > 0);
  const low = hasStock ? lowStockItems() : [];
  const debtors = debtorsList();
  const oldDebtors = debtors.filter((x) => x.days > 30);
  const wk = currentWeeklyReport();
  const wkSaved = (S.weeklyReports || []).some((r) => r.id === weekKeyOf());

  const oOpen = openOrders();
  const oSum = oOpen.reduce((a, o) => a + num(o.total), 0);
  const hDue = hiveDue();
  const hLast = lastHiveOf('feed') || lastHiveOf('treat') || lastHiveOf('check');
  const HIVE_LABEL = { feed: 'تغذية', treat: 'علاج', merge: 'ضم', check: 'فحص', queens: 'ملكات' };
  const dmShort = (v) => { const d = new Date(v + 'T00:00:00'); return isNaN(d) ? '' : String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); };

  const alerts = [];
  low.slice(0, 3).forEach((it) => alerts.push({
    icon: 'box', cls: 'amber',
    title: 'رصيد قليل: ' + it.name,
    sub: 'الرصيد ' + stockOf(it.id) + ' — الحد ' + minStockOf(it),
    route: '#/stock',
  }));
  if (low.length > 3) alerts.push({ icon: 'box', cls: 'amber', title: 'و' + (low.length - 3) + ' صنف كمان رصيده قليل', sub: '', route: '#/stock' });
  oldDebtors.slice(0, 3).forEach(({ c, amount, days }) => alerts.push({
    icon: 'user', cls: 'danger',
    title: c.name + ' عليه ' + EGP(amount),
    sub: 'من غير أي دفعة من ' + days + ' يوم',
    route: '#/customers',
  }));
  dueRecs.forEach((r) => alerts.push({
    icon: 'transfer', cls: 'blue',
    title: 'مصروف مستحق: ' + r.name,
    sub: EGP(r.amount) + ' — ' + cycleLabel(r.cycle),
    route: '#/expenses',
  }));

  const recent = S.invoices.slice()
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
      <div class="stat ok"><div class="k">تحصيل الشهر</div><div class="v">${EGP(collected)}</div></div>
    </div>

    ${debt > 0 ? `
      <div class="card recv">
        <div class="recv-head">
          <span>${icon('users', 'ic-sm')} مستحق لك</span>
          <b>${EGP(debt)}</b>
        </div>
        ${debtors.slice(0, 3).map((x) => `
          <div class="recv-row" data-cid="${x.c.id}">
            <span class="grow">
              <span class="t">${esc(x.c.name)}</span>
              <span class="s">${x.days > 30 ? 'من غير دفعة من ' + x.days + ' يوم' : 'آخر دفعة قريبة'}</span>
            </span>
            <span class="end" style="color:#C0392B">${EGP(x.amount)}</span>
          </div>`).join('')}
        <button class="btn btn-ghost btn-sm btn-block" id="allCust" style="margin-top:8px">كل العملاء (${debtors.length})</button>
      </div>` : ''}

    ${oOpen.length ? `
      <button class="list-row ord-strip" id="ordersStrip" style="width:100%;text-align:right;cursor:pointer">
        <span class="ico-box">${icon('sell')}</span>
        <span class="grow">
          <span class="t">عندك ${oOpen.length} ${oOpen.length === 1 ? 'طلبية مفتوحة' : 'طلبيات مفتوحة'}</span>
          <span class="s">بقيمة ${EGP(oSum)} — دوس تشوفهم وتسلمهم</span>
        </span>
        <span class="badge amber">طلبيات</span>
      </button>` : ''}

    ${hDue.length ? `
      <button class="list-row hive-card" id="hivesCard" style="width:100%;text-align:right;cursor:pointer;background:#FFF4E0;border-color:#EFD6A8">
        <span class="ico-box" style="background:#F6E3BF">${icon('alert')}</span>
        <span class="grow">
          <span class="t" style="color:#8A5A08">${hDue[0].remindAt < todayKey() ? 'متأخر' : 'مستحق النهاردة'}: ${HIVE_LABEL[hDue[0].type] || ''}${hDue[0].note ? ' ' + esc(hDue[0].note) : ''} (${num(hDue[0].hives)} خلية)</span>
          <span class="s">${hDue.length > 1 ? 'و' + (hDue.length - 1) + ' تذكير كمان' : 'دوس تشوف سجل الخلايا'}</span>
        </span>
        <span class="badge amber">خلايا</span>
      </button>` : `
      <button class="list-row hive-card" id="hivesCard" style="width:100%;text-align:right;cursor:pointer">
        <span class="ico-box">${icon('box')}</span>
        <span class="grow">
          <span class="t">الخلايا</span>
          <span class="s">${hLast ? 'آخر مرة: ' + (HIVE_LABEL[hLast.type] || '') + ' ' + dmShort(hLast.date) : 'سجّل تغذية أو علاج'}</span>
        </span>
        <span class="badge blue">دفتر</span>
      </button>`}

    ${wkSaved ? `
      <button class="list-row wk-ready" id="wkRow" style="width:100%;text-align:right;cursor:pointer">
        <span class="ico-box">${icon('chart')}</span>
        <span class="grow"><span class="t">تقرير الأسبوع جاهز</span><span class="s">مبيعات ${EGP(wk.sales)} • ربح ${EGP(wk.profit)}</span></span>
        <span class="badge blue">تقرير</span>
      </button>` : ''}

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
        <div class="es-s">اضغط تضيف أول بضاعة</div>
        <button class="btn btn-primary btn-xl" id="goIn">${icon('arrowIn', 'ic-sm')} افتح المخزن</button>
      </div>` : `
    <div class="sec-title"><h2>المخزون</h2><span class="hint">${qtyTxt(Math.round(totalStockKg() * 100) / 100)} كيلو وزن إجمالي</span></div>
    ${low.length ? `
      <div class="list">
        ${low.slice(0, 6).map((it) => `
          <div class="list-row" onclick="location.hash='#/stock'">
            <span class="ico-box">${icon('box')}</span>
            <span class="grow"><span class="t">${esc(it.name)}</span><span class="s">الرصيد ${qtyTxt(stockOf(it.id))} ${esc(it.unitLabel || '')} — الحد ${qtyTxt(minStockOf(it))}</span></span>
            <span class="badge danger">قليل</span>
          </div>`).join('')}
      </div>` : `<div class="card"><span style="color:#7A6E5F">كل الأصناف رصيدها كويس 👍</span></div>`}
    `}

    <div class="sec-title"><h2>آخر الفواتير</h2><button class="hint link-btn" id="allInvoices">كل الفواتير</button></div>
    ${recent.length ? `<div class="list">${recent.map((inv) => `
      <div class="list-row" data-inv="${inv.id}" style="cursor:pointer">
        <span class="grow">
          <span class="t">${esc(inv.customerName || 'عميل نقدي')} — ${esc(inv.number || '')}${inv.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span>
          <span class="s">${fmtDate(inv.date)} ${fmtTime(inv.date)} • ${inv.channel === 'wholesale' ? 'جملة' : 'قطاعي'} • ${inv.payment === 'credit' ? 'آجل' : 'كاش'}</span>
        </span>
        <span class="end" style="${inv.canceled ? 'text-decoration:line-through;color:var(--muted)' : ''}">${EGP(inv.total)}</span>
      </div>`).join('')}</div>` : `<div class="empty">لسه مفيش فواتير — اضغط "بيعة جديدة"</div>`}
  `;

  el.querySelector('#newSale').onclick = () => { location.hash = '#/sell'; };
  const goIn = el.querySelector('#goIn');
  if (goIn) goIn.onclick = () => { location.hash = '#/stock'; };
  const allCust = el.querySelector('#allCust');
  if (allCust) allCust.onclick = () => { location.hash = '#/customers'; };
  el.querySelectorAll('.recv-row').forEach((row) => {
    row.onclick = () => { location.hash = '#/customers'; };
  });
  const ordStrip = el.querySelector('#ordersStrip');
  if (ordStrip) ordStrip.onclick = () => { location.hash = '#/orders'; };
  const hivesCard = el.querySelector('#hivesCard');
  if (hivesCard) hivesCard.onclick = () => { location.hash = '#/hives'; };
  const allInv = el.querySelector('#allInvoices');
  if (allInv) allInv.onclick = () => { location.hash = '#/invoices'; };
  const wkRow = el.querySelector('#wkRow');
  if (wkRow) wkRow.onclick = () => showWeekly(wk);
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
