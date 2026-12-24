// مقارنة المواسم
import { S, seasonsSorted, seasonAt, seasonById, seasonRange, seasonReport, productionKg, productionsIn, invoicesIn, expensesIn, expensesTotal } from '../state.js?v=1798149776';
import { esc, EGP, num, qtyTxt, fmtDate, toDate, seasonLabel } from '../util.js?v=1798149776';
import { icon } from '../icons.js?v=1798149776';

let otherId = '';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function seasonStats(season) {
  const [from, to] = seasonRange(season);
  if (!from || !to) return null;
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = r2(invs.reduce((a, i) => a + num(i.total), 0));
  const shipping = r2(invs.reduce((a, i) => a + num(i.shipping), 0));
  const purchases = r2((S.purchases || []).filter((p) => !p.canceled && toDate(p.date) >= from && toDate(p.date) <= to).reduce((a, p) => a + num(p.total), 0));
  const exp = r2(expensesTotal(expensesIn(from, to)));
  const rets = r2((S.returns || []).filter((x) => !x.canceled && toDate(x.date) >= from && toDate(x.date) <= to).reduce((a, x) => a + num(x.total), 0));
  const kg = r2(productionKg(productionsIn(from, to)));
  const rep = seasonReport(season);
  const net = r2((rep ? rep.net : 0) - shipping - rets);
  const margin = sales > 0 ? Math.round((net / sales) * 1000) / 10 : null;
  const gaps = [];
  if (invs.length === 0) gaps.push('مفيش مبيعات مسجلة');
  if (exp === 0 && purchases === 0) gaps.push('مفيش مصاريف ولا مشتريات');
  if (kg === 0) gaps.push('مفيش إنتاج مسجل');
  return { sales, shipping, purchases, exp, rets, kg, net, margin, count: invs.length, gaps, from, to };
}

export function render(el) {
  const list = seasonsSorted();
  const cur = seasonAt() || list[list.length - 1] || null;
  const others = list.filter((s) => !cur || s.id !== cur.id);
  const other = seasonById(otherId) || others[0] || null;
  const a = cur ? seasonStats(cur) : null;
  const b = other ? seasonStats(other) : null;

  const row = (label, va, vb, money = true) => {
    const fa = money ? EGP(va) : String(va);
    const fb = money ? EGP(vb) : String(vb);
    const diff = r2((va || 0) - (vb || 0));
    const color = diff > 0 ? '#1F7A4D' : diff < 0 ? '#C0392B' : 'var(--muted)';
    return `<div class="cart-line">
      <span class="nm">${label}</span>
      <span class="end" style="min-width:0;display:flex;gap:10px;align-items:center">
        <b style="font-size:14px">${fa}</b>
        <span style="color:var(--muted);font-size:13px">${fb}</span>
        <span style="color:${color};font-size:12.5px">${diff === 0 ? '—' : (diff > 0 ? '+' : '−') + (money ? EGP(Math.abs(diff)) : Math.abs(diff))}</span>
      </span>
    </div>`;
  };

  el.innerHTML = `
    <div class="card" style="margin-bottom:12px;padding:12px">
      <div class="sec-title" style="margin:0 0 8px"><h2>مقارنة موسمين</h2></div>
      ${list.length < 2 ? '<div class="empty">محتاج موسمين على الأقل. ضيف مواسم من الإعدادات.</div>' : `
      <div class="grid2">
        <label class="field"><span>الموسم الحالي</span><input class="input" value="${esc(cur ? seasonLabel(cur.name) : '—')}" disabled /></label>
        <label class="field"><span>قارن بـ</span>
          <select class="input" id="cmpSel">
            ${others.map((s) => `<option value="${s.id}" ${other && other.id === s.id ? 'selected' : ''}>${esc(seasonLabel(s.name))}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="s" style="color:var(--muted);font-size:12px;margin:-4px 0 10px">العمود الأول الموسم الحالي، والتاني الموسم المختار، والتالت الفرق.</div>
      ${row('المبيعات', a ? a.sales : 0, b ? b.sales : 0)}
      ${row('المشتريات', a ? a.purchases : 0, b ? b.purchases : 0)}
      ${row('المصاريف', a ? a.exp : 0, b ? b.exp : 0)}
      ${row('الشحن', a ? a.shipping : 0, b ? b.shipping : 0)}
      ${row('المرتجعات', a ? a.rets : 0, b ? b.rets : 0)}
      ${row('الصافي', a ? a.net : 0, b ? b.net : 0)}
      ${row('الإنتاج (كيلو)', a ? a.kg : 0, b ? b.kg : 0, false)}
      ${row('عدد الفواتير', a ? a.count : 0, b ? b.count : 0, false)}
      <div class="cart-line"><span class="nm">هامش الربح</span><span class="end" style="display:flex;gap:10px"><b>${a && a.margin !== null ? a.margin + '%' : '—'}</b><span style="color:var(--muted)">${b && b.margin !== null ? b.margin + '%' : '—'}</span></span></div>
      ${(a && a.gaps.length) || (b && b.gaps.length) ? `<div class="s" style="color:#8A5A08;background:var(--amber-soft);border-radius:12px;padding:8px 10px;margin-top:8px;font-size:12.5px">
        ${a && a.gaps.length ? 'الموسم الحالي: ' + esc(a.gaps.join('، ')) + '.' : ''}
        ${b && b.gaps.length ? ' الموسم المختار: ' + esc(b.gaps.join('، ')) + '.' : ''}
        الأرقام دي ناقصة، فالمقارنة تقديرية.</div>` : ''}
      <div class="s" style="color:var(--muted);font-size:12px;margin-top:8px">${cur ? esc(seasonLabel(cur.name)) + ': ' + fmtDate(a.from) + ' — ' + fmtDate(a.to) : ''}${other ? '<br>' + esc(seasonLabel(other.name)) + ': ' + fmtDate(b.from) + ' — ' + fmtDate(b.to) : ''}</div>
      `}
    </div>
    <div style="height:20px"></div>
  `;

  const sel = el.querySelector('#cmpSel');
  if (sel) sel.onchange = () => { otherId = sel.value; render(el); };
}
