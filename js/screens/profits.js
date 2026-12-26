// الأرباح: صافي الربح وتفصيل بالأصناف والفواتير والشهور
import { S, invoicesIn, salesTotal, cogsFor, expensesIn, expensesTotal, costPerUnitOf, itemById, realCostByType } from '../state.js?v=1798158000';
import { add } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, fmtDate, dayKey, monthStart, toDate, modal, toast } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { showInvoice } from '../ui.js?v=1798158000';

let period = 'month';
let monthOffset = 0; // 0 = الشهر ده، 1 = الشهر اللي فات …

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthLabel = (d) => MONTHS[d.getMonth()] + ' ' + d.getFullYear();

function range() {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() - monthOffset + 1, 0, 23, 59, 59);
  const start = new Date(end.getFullYear(), end.getMonth(), 1);
  if (period === 'month') return [start, end, monthLabel(start)];
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (period === 'week') { const f = new Date(to); f.setDate(f.getDate() - 6); f.setHours(0, 0, 0, 0); return [f, to, 'آخر 7 أيام']; }
  if (period === 'season') {
    const s = toDate((S.settings && S.settings.seasonStart) || '2026-11-01') || monthStart(now);
    return [s, to, 'الموسم'];
  }
  return [null, to, 'كل الفترة'];
}

function lineCost(l) {
  const it = itemById(l.itemId);
  /* تكلفة السطر وقت البيع لو متسجلة — عشان ربح الفواتير القديمة ما يتغيرش لو التكلفة زادت بعد كده */
  const stored = num(l.unitCost);
  const cpu = stored > 0 ? stored : costPerUnitOf(it);
  if (cpu === null) return { cost: 0, est: true, name: (it && it.name) || l.name || '' };
  return { cost: num(l.qty) * cpu, est: false, name: (it && it.name) || l.name || '' };
}

function profitOfInvoice(inv) {
  let cost = 0, est = false;
  for (const l of inv.lines || []) { const c = lineCost(l); cost += c.cost; if (c.est) est = true; }
  return { cost: Math.round(cost * 100) / 100, profit: Math.round((num(inv.total) - cost) * 100) / 100, est };
}

function money2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

export function render(el) {
  const [from, to, label] = range();
  const invs = invoicesIn(from, to).filter((i) => !i.canceled);
  const sales = money2(salesTotal(invs));
  const costInfo = cogsFor(invs);
  /* التكلفة من تكلفة كل سطر وقت بيعه (مش التكلفة الحالية) */
  const cogs = money2(invs.reduce((a, inv) => a + profitOfInvoice(inv).cost, 0));
  const exp = money2(expensesTotal(expensesIn(from, to)));
  const gross = money2(sales - cogs);
  const net = money2(gross - exp);
  const margin = sales > 0 ? Math.round((net / sales) * 100) : 0;

  // لكل صنف
  const byItem = {};
  for (const inv of invs) for (const l of inv.lines || []) {
    const c = lineCost(l);
    const k = l.itemId || l.name;
    const itm = itemById(l.itemId) || {};
    byItem[k] = byItem[k] || { itemId: l.itemId, name: c.name, unit: itm.unitLabel || '', type: itm.type || '', kg: 0, qty: 0, sales: 0, cost: 0, est: false };
    byItem[k].kg += num(l.qty) * (num(itm.weightKg) || 0);
    byItem[k].qty += num(l.qty);
    byItem[k].sales += num(l.total);
    byItem[k].cost += c.cost;
    if (c.est) byItem[k].est = true;
  }
  const realByType = new Map(realCostByType().map((r) => [r.type, r]));
  const items = Object.values(byItem)
    .map((r) => {
      const rt = realByType.get(r.type);
      const salePerKg = r.kg > 0 ? money2(r.sales / r.kg) : null;
      const itm = itemById(r.itemId);
      const w = num(itm && itm.weightKg) || 0;
      const buyPerKg = w > 0 && costPerUnitOf(itm) !== null ? money2(costPerUnitOf(itm) / w) : null;
      const realPerKg = rt && rt.costPerKg ? rt.costPerKg : null;
      return {
        ...r, sales: money2(r.sales), cost: money2(r.cost), profit: money2(r.sales - r.cost),
        salePerKg, realPerKg, buyPerKg,
        profitPerKg: salePerKg !== null && realPerKg !== null ? money2(salePerKg - realPerKg) : null,
      };
    })
    .sort((a, b) => b.profit - a.profit);

  // لكل بيعة
  const salesRows = invs
    .map((inv) => ({ inv, ...profitOfInvoice(inv) }))
    .sort((a, b) => new Date(b.inv.date) - new Date(a.inv.date));

  // لكل شهر (آخر 6 شهور)
  const now = new Date();
  const months = [];
  for (let i = 0; i < 6; i++) {
    const st = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const en = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);
    const mi = invoicesIn(st, en).filter((x) => !x.canceled);
    const ms = money2(salesTotal(mi));
    const mc = money2(cogsFor(mi).cogs);
    const me = money2(expensesTotal(expensesIn(st, en)));
    months.push({ label: monthLabel(st), sales: ms, net: money2(ms - mc - me), has: ms > 0 || me > 0 });
  }

  const monthTitle = period === 'month' ? label : label;

  el.innerHTML = `
    <div class="seg" style="margin-bottom:12px">
      <button data-p="month" class="${period === 'month' ? 'on' : ''}">الشهر</button>
      <button data-p="week" class="${period === 'week' ? 'on' : ''}">7 أيام</button>
      <button data-p="season" class="${period === 'season' ? 'on' : ''}">الموسم</button>
      <button data-p="all" class="${period === 'all' ? 'on' : ''}">الكل</button>
    </div>

    ${period === 'month' ? `<div class="row" style="gap:8px;margin-bottom:12px;align-items:center">
      <button class="btn btn-ghost btn-sm" id="prevM">‹ السابق</button>
      <div class="grow" style="text-align:center;font-weight:800">${esc(monthTitle)}</div>
      <button class="btn btn-ghost btn-sm" id="nextM" ${monthOffset === 0 ? 'disabled' : ''}>التالي ›</button>
    </div>` : ''}

    <div class="card profit-hero">
      <div class="ph-k">صافي الربح${costInfo.estimated ? ' (تقديري)' : ''}</div>
      <div class="ph-v" style="color:${net >= 0 ? '#1F7A4D' : '#C0392B'}">${EGP(net)}</div>
      <div class="ph-s">${esc(label)} • هامش ${margin}%</div>
      <div class="ph-grid">
        <div><span>المبيعات</span><b>${EGP(sales)}</b></div>
        <div><span>تكلفة البضاعة</span><b>${EGP(cogs)}</b></div>
        <div><span>المصاريف</span><b>${EGP(exp)}</b></div>
      </div>
    </div>

    <div class="row" style="gap:8px;margin:10px 0 4px">
      <button class="btn btn-primary btn-block" id="addExp">${icon('wallet', 'ic-sm')} + مصروف</button>
    </div>

    ${costInfo.estimated ? `<div class="s" style="color:#8A5A08;background:var(--amber-soft);border-radius:12px;padding:8px 10px;margin:8px 0;font-size:13px">الربح تقديري: تكلفة مش مسجلة لـ ${esc(costInfo.missingNames.slice(0, 3).join('، '))}${costInfo.missingNames.length > 3 ? ' وغيرها' : ''}. سجّلها من الإعدادات ← الأصناف.</div>` : ''}

    <div class="sec-title"><h2><span class="sec-num" lang="en">1</span> الربح بالأصناف</h2></div>
    ${items.length ? `<div class="list">${items.map((r) => `
      <div class="list-row">
        <span class="grow">
          <span class="t">${esc(r.name)}</span>
          <span class="s">${qtyTxt(r.qty)} ${esc(r.unit || '')} • مبيعات ${EGP(r.sales)} • ${r.est ? 'التكلفة غير معروفة' : 'تكلفة الشراء ' + EGP(r.cost)}</span>
          ${r.salePerKg !== null ? `<span class="s" style="font-size:12px">الكيلو: بيع ${EGP(r.salePerKg)}${r.buyPerKg !== null ? ' • شراء (متوسط) ' + EGP(r.buyPerKg) + ' • ربح ' + EGP(r.salePerKg - r.buyPerKg) : ' • التكلفة غير معروفة (مفيش فاتورة شراء للصنف ده)'}</span>` : ''}
          ${r.realPerKg !== null ? `<span class="s" style="font-size:11.5px;color:var(--muted)">حساب الموسم (منفصل): تكلفة الكيلو من الإنتاج ${EGP(r.realPerKg)}</span>` : ''}
        </span>
        <span class="end" style="color:${r.profit >= 0 ? '#1F7A4D' : '#C0392B'};font-weight:800" lang="en">${EGP(r.profit)}</span>
      </div>`).join('')}</div>` : '<div class="empty">مفيش مبيعات في الفترة دي</div>'}

    <div class="sec-title"><h2><span class="sec-num" lang="en">2</span> الربح في كل بيعة</h2><span class="hint">${salesRows.length}</span></div>
    ${salesRows.length ? `<div class="list">${salesRows.map(({ inv, profit, est }) => `
      <div class="list-row" data-inv="${inv.id}" style="cursor:pointer">
        <span class="ico-box">${icon('sell')}</span>
        <span class="grow">
          <span class="t">${esc(inv.number || 'فاتورة')}${inv.customerName ? ' — ' + esc(inv.customerName) : ''}</span>
          <span class="s">${fmtDate(inv.date)} • مبيعات ${EGP(inv.total)}${est ? ' • تقديري' : ''}</span>
        </span>
        <span class="end" style="color:${profit >= 0 ? '#1F7A4D' : '#C0392B'};font-weight:800" lang="en">${EGP(profit)}</span>
      </div>`).join('')}</div>` : '<div class="empty">مفيش فواتير</div>'}

    <div class="sec-title"><h2><span class="sec-num" lang="en">3</span> الشهور</h2></div>
    <div class="list">
      ${months.map((m) => `<div class="list-row">
        <span class="grow"><span class="t">${esc(m.label)}</span><span class="s">مبيعات ${EGP(m.sales)}</span></span>
        <span class="end" style="color:${m.net >= 0 ? '#1F7A4D' : '#C0392B'};font-weight:800" lang="en">${EGP(m.net)}</span>
      </div>`).join('')}
    </div>
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('.seg button').forEach((b) => {
    b.onclick = () => { period = b.dataset.p; monthOffset = 0; render(el); };
  });
  const prev = el.querySelector('#prevM');
  if (prev) prev.onclick = () => { monthOffset += 1; render(el); };
  const next = el.querySelector('#nextM');
  if (next) next.onclick = () => { monthOffset = Math.max(0, monthOffset - 1); render(el); };

  const addExp = el.querySelector('#addExp');
  if (addExp) addExp.onclick = () => quickExpense(() => render(el));

  el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => { const inv = S.invoices.find((i) => i.id === row.dataset.inv); if (inv) showInvoice(inv); };
  });
}

/* مصروف في خطوتين: اكتب المبلغ، اختار البند، حفظ */
const QUICK_CATS = ['علف وتغذية', 'علاج وخلايا', 'نقل ومواصلات', 'عمالة', 'كهربا', 'أخرى'];

export function quickExpense(after) {
  let cat = QUICK_CATS[0];
  const m = modal({
    title: 'مصروف جديد',
    body: `
      <label class="field"><span>المبلغ</span>
        <input class="input" id="qAmt" inputmode="decimal" placeholder="0" style="font-size:22px;font-weight:800;text-align:center;min-height:52px" />
      </label>
      <div class="chips" id="qChips">
        ${QUICK_CATS.map((c, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="qNote" placeholder="مثال: سكر ٢٥ كيلو" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const amount = num(m.el.querySelector('#qAmt').value);
          if (amount <= 0) { toast('اكتب المبلغ', 'err'); return false; }
          await add('expenses', {
            category: cat,
            amount,
            date: dayKey(new Date()) + 'T12:00:00',
            note: m.el.querySelector('#qNote').value.trim(),
          });
          toast('اتسجل المصروف', 'ok');
          after && after();
        }
      },
    ],
  });
  m.el.querySelectorAll('#qChips .chip').forEach((b) => {
    b.onclick = () => {
      cat = b.dataset.cat;
      m.el.querySelectorAll('#qChips .chip').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  setTimeout(() => { const i = m.el.querySelector('#qAmt'); if (i) i.focus(); }, 60);
  return m;
}
