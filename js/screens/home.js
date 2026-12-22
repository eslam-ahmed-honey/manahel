// الرئيسية
import { S, salesTotal, totalDebt, stockOf, activeItems, recurringDue, lowStockItems, debtorsList, paymentsIn, paymentsTotal, hiveDue, openOrders, cashBalance, stagnantItems } from '../state.js?v=1797970477';
import { esc, EGP, num, todayKey, monthStart, dayKey } from '../util.js?v=1797970477';
import { showInvoice } from '../ui.js?v=1797970477';
import { icon } from '../icons.js?v=1797970477';

export function render(el) {
  const today = new Date();
  const tKey = todayKey();
  const todayInvs = S.invoices.filter((i) => !i.canceled && dayKey(i.date) === tKey);
  const monthInvs = S.invoices.filter((i) => !i.canceled && new Date(i.date) >= monthStart(today));
  const debt = totalDebt();
  const debtors = debtorsList();
  const collected = paymentsTotal(paymentsIn(monthStart(today), today));
  const oOpen = openOrders();
  const oSum = oOpen.reduce((a, o) => a + num(o.total), 0);
  const hDue = hiveDue();
  const low = activeItems().some((it) => stockOf(it.id) > 0) ? lowStockItems() : [];
  const dueRecs = S.recurring.filter((r) => recurringDue(r));
  const recent = S.invoices.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 3);
  const dmShort = (v) => {
    const d = new Date(v);
    return isNaN(d) ? '' : String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
  };

  const stagnant = stagnantItems(30);
  const alert = low.length
    ? { t: low.length === 1 ? 'رصيد قليل: ' + low[0].name : low.length + ' أصناف رصيدها قليل', go: '#/stock', ic: 'box' }
    : dueRecs.length
      ? { t: 'مصروف مستحق: ' + dueRecs[0].name + ' — ' + EGP(dueRecs[0].amount), go: '#/expenses', ic: 'wallet' }
      : null;

  el.innerHTML = `
    <button class="hero-sell" id="newSale">
      ${icon('sell', 'ic-lg')}
      <span>بيعة جديدة</span>
    </button>

    ${(S.settings && S.settings.openingDone) ? '' : `
    <button class="list-row" id="openLine" style="width:100%;text-align:right;cursor:pointer;margin-bottom:10px">
      <span class="ico-box">${icon('wallet')}</span>
      <span class="grow"><span class="t">ابدأ بتحديد الأرصدة الافتتاحية</span><span class="s">مخزونك وعملاءك وموردينك وخزينتك قبل ما تبدأ</span></span>
      <span class="chev">‹</span>
    </button>`}

    <button class="list-row" id="cashLine" style="width:100%;text-align:right;cursor:pointer;margin-bottom:10px">
      <span class="ico-box">${icon('money')}</span>
      <span class="grow"><span class="t">معاك في الخزينة</span><span class="s">كل الكاش الداخل والخارج</span></span>
      <span class="end" style="font-size:20px;font-weight:900">${EGP(cashBalance())}</span>
    </button>

    <div class="stats">
      <div class="stat amber"><div class="k">مبيعات اليوم</div><div class="v">${EGP(salesTotal(todayInvs))}</div></div>
      <div class="stat"><div class="k">فواتير اليوم</div><div class="v">${todayInvs.length}</div></div>
      <div class="stat blue"><div class="k">مبيعات الشهر</div><div class="v">${EGP(salesTotal(monthInvs))}</div></div>
      <div class="stat ok"><div class="k">تحصيل الشهر</div><div class="v">${EGP(collected)}</div></div>
    </div>

    ${oOpen.length ? `
      <button class="list-row ord-strip" id="ordersStrip" style="width:100%;text-align:right;cursor:pointer">
        <span class="ico-box">${icon('sell')}</span>
        <span class="grow">
          <span class="t">عندك ${oOpen.length} ${oOpen.length === 1 ? 'طلبية مفتوحة' : 'طلبيات مفتوحة'}</span>
          <span class="s">بقيمة ${EGP(oSum)} — دوس تشوفهم</span>
        </span>
        <span class="badge amber">طلبيات</span>
      </button>` : ''}

    <div class="quick-row two">
      <button class="quick" data-go="#/orders">${icon('sell', 'ic-sm')}<span>طلبيات</span>${oOpen.length ? `<i class="qdot">${oOpen.length}</i>` : ''}</button>
      <button class="quick" data-go="#/hives">${icon('box', 'ic-sm')}<span>خلايا</span>${hDue.length ? '<i class="qdot">!</i>' : ''}</button>
    </div>


    ${debt > 0 ? `
      <button class="list-row" id="debtLine" style="width:100%;text-align:right;cursor:pointer;margin-top:8px">
        <span class="ico-box">${icon('users')}</span>
        <span class="grow"><span class="t">مستحق لك ${EGP(debt)}</span></span>
        <span class="s" style="font-size:12px;margin:0">${debtors.length === 1 ? esc(debtors[0].c.name) : debtors.length + ' عميل'}</span>
      </button>` : ''}

    ${stagnant.length ? `
      <button class="list-row" id="stagLine" style="width:100%;text-align:right;cursor:pointer;margin-top:8px">
        <span class="ico-box">${icon('box')}</span>
        <span class="grow"><span class="t">${stagnant.length === 1 ? 'صنف واقف من غير بيع' : stagnant.length + ' أصناف واقفة من غير بيع'}</span><span class="s">بضاعة بقيمة ${EGP(stagnant.reduce((a, x) => a + x.value, 0))} — دوس تشوفها</span></span>
      </button>` : ''}

    ${alert ? `
      <button class="list-row" id="alertLine" data-go2="${alert.go}" style="width:100%;text-align:right;cursor:pointer;margin-top:8px">
        <span class="ico-box">${icon(alert.ic)}</span>
        <span class="grow"><span class="t">${esc(alert.t)}</span></span>
      </button>` : ''}

    <div class="sec-title"><h2>آخر الفواتير</h2><button class="hint link-btn" id="allInvoices">كل الفواتير</button></div>
    ${recent.length ? `<div class="list">${recent.map((inv) => `
      <div class="list-row inv-line" data-inv="${inv.id}" style="cursor:pointer">
        <span class="grow" style="min-width:0"><span class="t" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(inv.customerName || 'عميل نقدي')}${inv.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span></span>
        <span class="end" style="${inv.canceled ? 'text-decoration:line-through;color:var(--muted)' : ''}">${EGP(inv.total)}</span>
        <span class="s" style="min-width:50px;text-align:left;font-size:12px;margin:0">${dmShort(inv.date)}</span>
      </div>`).join('')}</div>` : `<div class="empty">لسه مفيش فواتير — اضغط "بيعة جديدة"</div>`}
  `;

  el.querySelector('#newSale').onclick = () => { location.hash = '#/sell'; };
  el.querySelectorAll('[data-go]').forEach((b) => {
    b.onclick = () => { location.hash = b.dataset.go; };
  });
  const ordStrip = el.querySelector('#ordersStrip');
  if (ordStrip) ordStrip.onclick = () => { location.hash = '#/orders'; };
  const openLine = el.querySelector('#openLine');
  if (openLine) openLine.onclick = () => { location.hash = '#/opening'; };
  const stagLine = el.querySelector('#stagLine');
  if (stagLine) stagLine.onclick = () => { location.hash = '#/report/stagnant'; };
  const cashLine = el.querySelector('#cashLine');
  if (cashLine) cashLine.onclick = () => { location.hash = '#/treasury'; };
  const debtLine = el.querySelector('#debtLine');
  if (debtLine) debtLine.onclick = () => { location.hash = '#/customers'; };
  const alertLine = el.querySelector('#alertLine');
  if (alertLine) alertLine.onclick = () => { location.hash = alertLine.dataset.go2; };
  const allInv = el.querySelector('#allInvoices');
  if (allInv) allInv.onclick = () => { location.hash = '#/invoices'; };
  el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => {
      const inv = S.invoices.find((i) => i.id === row.dataset.inv);
      if (inv) showInvoice(inv);
    };
  });
}
