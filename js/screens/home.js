// الرئيسية
import { S, salesTotal, totalDebt, debtorsList, cashBalance, stagnantItems, lowStockItems, activeItems, stockOf, recurringDue } from '../state.js?v=1797973826';
import { esc, EGP, num, todayKey, dayKey } from '../util.js?v=1797973826';
import { showInvoice } from '../ui.js?v=1797973826';
import { icon } from '../icons.js?v=1797973826';

export function render(el) {
  const today = new Date();
  const tKey = todayKey();
  const todayInvs = S.invoices.filter((i) => !i.canceled && dayKey(i.date) === tKey);
  const debt = totalDebt();
  const debtors = debtorsList();
  const low = activeItems().some((it) => stockOf(it.id) > 0) ? lowStockItems() : [];
  const stagnant = stagnantItems(30);
  const stagVal = stagnant.reduce((a, x) => a + num(x.value), 0);
  const dueRecs = S.recurring.filter((r) => recurringDue(r));
  const recent = S.invoices.filter((i) => !i.canceled).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 3);
  const dmShort = (v) => {
    const d = new Date(v);
    return isNaN(d) ? '' : String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
  };

  // سطر تنبيه واحد بس — أهدى حاجة وأهمها
  let alert = null;
  if (low.length) {
    alert = { t: low.length === 1 ? 'رصيد قليل: ' + low[0].name : low.length + ' أصناف رصيدها قليل', go: '#/stock' };
  } else if (stagnant.length) {
    alert = { t: (stagnant.length === 1 ? 'صنف واقف من غير بيع' : stagnant.length + ' أصناف واقفة من غير بيع') + ' — ' + EGP(stagVal), go: '#/report/stagnant' };
  } else if (dueRecs.length) {
    alert = { t: 'مصروف مستحق: ' + dueRecs[0].name + ' — ' + EGP(dueRecs[0].amount), go: '#/expenses' };
  }

  const opening = !(S.settings && S.settings.openingDone);

  el.innerHTML = `
  <div class="hm">

    <button class="hm-hero" id="newSale">
      <span class="hm-hero-ic">${icon('plus', 'ic-lg')}</span>
      <span class="hm-hero-tx"><b>بيعة جديدة</b><i>سجّل بيع واطبع الفاتورة</i></span>
    </button>

    ${opening ? `
    <button class="hm-strip" id="openLine">
      <span class="hm-strip-dot"></span>
      <span class="hm-strip-t">حدّد أرصدة أول المدة</span>
      <span class="hm-strip-go">ابدأ ‹</span>
    </button>` : ''}

    <div class="hm-kpis">
      <button class="hm-kpi" id="kCash">
        <span class="hm-kpi-ic">${icon('wallet', 'ic-sm')}</span>
        <span class="hm-kpi-l">معاك في الخزينة</span>
        <span class="hm-kpi-v">${EGP(cashBalance())}</span>
        <span class="hm-kpi-s">كاش داخل وخارج</span>
      </button>

      <button class="hm-kpi" id="kToday">
        <span class="hm-kpi-ic">${icon('chart', 'ic-sm')}</span>
        <span class="hm-kpi-l">مبيعات اليوم</span>
        <span class="hm-kpi-v">${EGP(salesTotal(todayInvs))}</span>
        <span class="hm-kpi-s">${todayInvs.length ? todayInvs.length + (todayInvs.length === 1 ? ' فاتورة' : ' فواتير') : 'لسه مفيش فواتير'}</span>
      </button>

      <button class="hm-kpi" id="kDebt">
        <span class="hm-kpi-ic">${icon('users', 'ic-sm')}</span>
        <span class="hm-kpi-l">اللي لك عند الناس</span>
        <span class="hm-kpi-v">${EGP(debt)}</span>
        <span class="hm-kpi-s">${debt > 0 ? (debtors.length === 1 ? esc(debtors[0].c.name) : debtors.length + ' عميل') : 'مفيش مستحق'}</span>
      </button>
    </div>

    ${alert ? `
    <button class="hm-alert" id="alertLine" data-go2="${alert.go}">
      <span class="hm-alert-ic">${icon('alert', 'ic-sm')}</span>
      <span class="hm-alert-t">${esc(alert.t)}</span>
      <span class="hm-alert-go">التفاصيل ‹</span>
    </button>` : ''}

    <div class="hm-sec">
      <h2>آخر الفواتير</h2>
      <button class="hm-link" id="allInvoices">كل الفواتير</button>
    </div>

    ${recent.length ? `<div class="hm-list">${recent.map((inv) => `
      <div class="hm-inv" data-inv="${inv.id}">
        <span class="hm-inv-t">${esc(inv.customerName || 'عميل نقدي')}${inv.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span>
        <span class="hm-inv-d">${dmShort(inv.date)}</span>
        <span class="hm-inv-v" style="${inv.canceled ? 'text-decoration:line-through;color:var(--muted)' : ''}">${EGP(inv.total)}</span>
      </div>`).join('')}</div>` : `<div class="hm-empty">لسه مفيش فواتير</div>`}

  </div>`;

  el.querySelector('#newSale').onclick = () => { location.hash = '#/sell'; };
  const openLine = el.querySelector('#openLine');
  if (openLine) openLine.onclick = () => { location.hash = '#/opening'; };
  el.querySelector('#kCash').onclick = () => { location.hash = '#/treasury'; };
  el.querySelector('#kToday').onclick = () => { location.hash = '#/invoices'; };
  el.querySelector('#kDebt').onclick = () => { location.hash = '#/customers'; };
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
