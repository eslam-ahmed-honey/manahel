// الرئيسية
import { S, invoicesIn, salesTotal, totalDebt, stockOf, activeItems, activeWarehouses, totalStockKg, recurringDue, cycleLabel } from '../state.js?v=1797885450';
import { esc, EGP, fmtDate, fmtTime, num, todayKey, monthStart, dayKey } from '../util.js?v=1797885450';
import { showInvoice } from '../ui.js?v=1797885450';

export function render(el) {
  const today = new Date();
  const tKey = todayKey();
  const todayInvs = S.invoices.filter((i) => !i.canceled && dayKey(i.date) === tKey);
  const monthInvs = S.invoices.filter((i) => !i.canceled && new Date(i.date) >= monthStart(today));
  const debt = totalDebt();
  const dueRecs = S.recurring.filter((r) => recurringDue(r));
  const lowStock = activeItems().filter((it) => stockOf(it.id) <= 3);

  const recent = S.invoices.filter((i) => !i.canceled)
    .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

  el.innerHTML = `
    <button class="btn btn-primary btn-xl btn-block" id="newSale" style="margin-bottom:12px">
      🧾 بيعة جديدة
    </button>

    <div class="stats">
      <div class="stat amber"><div class="k">مبيعات اليوم</div><div class="v">${EGP(salesTotal(todayInvs))}</div></div>
      <div class="stat"><div class="k">فواتير اليوم</div><div class="v">${todayInvs.length}</div></div>
      <div class="stat blue"><div class="k">مبيعات الشهر</div><div class="v">${EGP(salesTotal(monthInvs))}</div></div>
      <div class="stat ${debt > 0 ? 'danger' : 'ok'}"><div class="k">إجمالي الديون (آجل)</div><div class="v">${EGP(debt)}</div></div>
    </div>

    ${dueRecs.length ? `
      <div class="card" style="margin-top:12px;background:#FFF6E3;border-color:#F0D9AE">
        <div class="row" style="justify-content:space-between">
          <div><b>مصاريف دورية مستحقة</b><div class="s" style="color:#7A6E5F">${dueRecs.map((r) => esc(r.name) + ' — ' + EGP(r.amount)).join(' • ')}</div></div>
          <button class="btn btn-sm btn-primary" onclick="location.hash='#/expenses'">شوف</button>
        </div>
      </div>` : ''}

    <div class="sec-title"><h2>المخزون</h2><span class="hint">${totalStockKg()} كيلو إجمالي</span></div>
    ${lowStock.length ? `
      <div class="list">
        ${lowStock.slice(0, 6).map((it) => `
          <div class="list-row" onclick="location.hash='#/stock'">
            <span style="font-size:20px">📦</span>
            <span class="grow"><span class="t">${esc(it.name)}</span><span class="s">الرصيد ${stockOf(it.id)} ${esc(it.unitLabel || '')}</span></span>
            <span class="badge danger">قليل</span>
          </div>`).join('')}
      </div>` : `<div class="card"><span style="color:#7A6E5F">كل الأصناف رصيدها كويس 👍</span></div>`}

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
  el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => {
      const inv = S.invoices.find((i) => i.id === row.dataset.inv);
      if (inv) showInvoice(inv);
    };
  });
}
