// شاشة التقارير — بيت كل التقارير في مكان واحد
import { S, invoicesIn, salesTotal, expensesIn, expensesTotal, totalDebt } from '../state.js?v=1798158000';
import { EGP, monthStart } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';

const CARDS = [
  { r: '#/report/month', ic: 'chart', t: 'التقرير الشهري', s: 'مبيعات وربح ومصاريف الشهر' },
  { r: '#/report/sales', ic: 'sell', t: 'تقرير المبيعات', s: 'مبيعات الفترة وأفضل الأصناف' },
  { r: '#/seasons', ic: 'calendar', t: 'تقرير المواسم', s: 'إنتاج وإيراد وصافي كل موسم' },
  { r: '#/report/debts', ic: 'users', t: 'أعمار الديون', s: '0-30 و31-60 وأكتر من 60 يوم' },
  { r: '#/profits', ic: 'money', t: 'الأرباح', s: 'الربح لكل صنف بعد التكلفة' },
  { r: '#/expenses', ic: 'wallet', t: 'المصاريف', s: 'مصاريف الشهر والدورية' },
  { r: '#/report/stock', ic: 'box', t: 'تقرير المخزون', s: 'الكميات والرصيد القليل' },
  { r: '#/report/stagnant', ic: 'box', t: 'الأصناف الراكدة', s: 'بضاعة واقفة من غير بيع' },
  { r: '#/compare', ic: 'chart', t: 'مقارنة المواسم', s: 'موسمين جنب بعض' },
  { r: '#/report/excel', ic: 'download', t: 'تصدير إكسل', s: 'نزّل التقارير ملف Excel' },
];

export function render(el) {
  const now = new Date();
  const invs = invoicesIn(monthStart(now), now).filter((i) => !i.canceled);
  const sales = salesTotal(invs);
  const exp = expensesTotal(expensesIn(monthStart(now), now));
  const debt = totalDebt();
  const monthName = now.toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' });

  el.innerHTML = `
    <div class="hub-hero">
      <div class="hub-hero-t">${icon('chart', 'ic-sm')} التقارير</div>
      <div class="hub-hero-s">${monthName} — مبيعات ${EGP(sales)} • مصاريف ${EGP(exp)}${debt > 0 ? ' • ديون ' + EGP(debt) : ''}</div>
    </div>
    <div class="hub-grid">
      ${CARDS.map((c) => `
        <button class="hub-card" data-go="${c.r}">
          <span class="hub-ic">${icon(c.ic)}</span>
          <span class="hub-t">${c.t}</span>
          <span class="hub-s">${c.s}</span>
        </button>`).join('')}
    </div>
    <div style="height:18px"></div>
  `;
  el.querySelectorAll('[data-go]').forEach((b) => {
    b.onclick = () => { location.hash = b.dataset.go; };
  });
}
