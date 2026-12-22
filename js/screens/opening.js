// الأرصدة الافتتاحية — مرة واحدة في البداية
import { S, activeItems, stockOf, customerOpening, supplierOpening, openingStockQty, hasOpeningStock, costPerUnitOf } from '../state.js?v=1797973826';
import { add, update } from '../db.js?v=1797973826';
import { esc, EGP, num, qtyTxt, toast, todayKey, uid } from '../util.js?v=1797973826';
import { icon } from '../icons.js?v=1797973826';
import { logEvent } from '../audit.js?v=1797973826';
import { cashModal } from './treasury.js?v=1797973826';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

export function render(el) {
  const items = activeItems();
  const custs = (S.customers || []).slice();
  const sups = (S.suppliers || []).slice();
  const cashOpening = (S.cash || []).filter((c) => c.kind === 'opening').reduce((a, c) => a + num(c.amount), 0);
  const done = !!(S.settings && S.settings.openingDone);

  el.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 6px"><h2>الأرصدة الافتتاحية</h2>${done ? '<span class="badge ok">اتعملت</span>' : ''}</div>
      <div class="s" style="color:var(--muted);font-size:12.5px">دي أرصدة أول المدة: بتتسجل مرة واحدة قبل ما تبدأ، ومش بتتحسب مبيعات ولا مشتريات.</div>
    </div>

    <div class="card" style="padding:12px;margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 8px"><h2 style="font-size:15px">مخزون افتتاحي</h2><span class="hint">${hasOpeningStock() ? 'مسجل' : 'لسه'}</span></div>
      <label class="field"><span>التاريخ</span><input class="input" id="opDate" type="date" value="${todayKey()}" /></label>
      <div class="list">
        ${items.map((it) => {
          const cur = openingStockQty(it.id);
          return `<div class="row" style="gap:8px;align-items:center;margin-bottom:8px">
            <span class="grow" style="min-width:0">
              <span style="display:block;font-weight:700;font-size:14px">${esc(it.name)}</span>
              <span style="display:block;font-size:11.5px;color:var(--muted)">الرصيد الحالي ${qtyTxt(stockOf(it.id))}${cur ? ' • افتتاحي ' + qtyTxt(cur) : ''}</span>
            </span>
            <input class="input" data-op="${esc(it.id)}" inputmode="decimal" placeholder="0" style="width:92px;text-align:center" />
          </div>`;
        }).join('')}
      </div>
      ${items.length ? '' : '<div class="empty">مفيش أصناف</div>'}
    </div>

    ${custs.length ? `<div class="card" style="padding:12px;margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 8px"><h2 style="font-size:15px">أرصدة العملاء (عليهم كام)</h2></div>
      ${custs.map((c) => `<div class="row" style="gap:8px;align-items:center;margin-bottom:8px">
        <span class="grow"><span style="display:block;font-weight:700;font-size:14px">${esc(c.name)}</span>
          <span style="display:block;font-size:11.5px;color:var(--muted)">${customerOpening(c) ? 'افتتاحي ' + EGP(customerOpening(c)) : 'مفيش رصيد افتتاحي'}</span></span>
        <input class="input" data-cop="${esc(c.id)}" inputmode="decimal" value="${customerOpening(c) || ''}" placeholder="0" style="width:92px;text-align:center" />
      </div>`).join('')}
    </div>` : ''}

    ${sups.length ? `<div class="card" style="padding:12px;margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 8px"><h2 style="font-size:15px">أرصدة الموردين (عليك كام)</h2></div>
      ${sups.map((s) => `<div class="row" style="gap:8px;align-items:center;margin-bottom:8px">
        <span class="grow"><span style="display:block;font-weight:700;font-size:14px">${esc(s.name)}</span>
          <span style="display:block;font-size:11.5px;color:var(--muted)">${supplierOpening(s) ? 'افتتاحي ' + EGP(supplierOpening(s)) : 'مفيش رصيد افتتاحي'}</span></span>
        <input class="input" data-sop="${esc(s.id)}" inputmode="decimal" value="${supplierOpening(s) || ''}" placeholder="0" style="width:92px;text-align:center" />
      </div>`).join('')}
    </div>` : ''}

    <div class="card" style="padding:12px;margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 8px"><h2 style="font-size:15px">الخزينة</h2></div>
      <div class="row" style="gap:8px;align-items:center">
        <span class="grow" style="font-size:14px">الرصيد الافتتاحي: <b>${EGP(cashOpening)}</b></span>
        <button class="btn btn-ghost btn-sm" id="opCash">${icon('money', 'ic-sm')} ${cashOpening ? 'تعديل' : 'تحديد'}</button>
      </div>
    </div>

    <button class="btn btn-primary btn-xl btn-block" id="opSave">حفظ الأرصدة الافتتاحية</button>
    <div style="height:24px"></div>
  `;

  const cash = el.querySelector('#opCash');
  if (cash) cash.onclick = () => cashModal('in', () => render(el), 'opening');

  el.querySelector('#opSave').onclick = async () => {
    const dateKey = el.querySelector('#opDate').value || todayKey();
    const iso = dateKey + 'T12:00:00';
    const btn = el.querySelector('#opSave');
    btn.disabled = true; btn.textContent = 'بيحفظ…';
    let moved = 0, custN = 0, supN = 0;
    try {
      for (const it of activeItems()) {
        const inp = el.querySelector('[data-op="' + it.id + '"]');
        const q = r3(num(inp && inp.value));
        if (!(q > 0)) continue;
        await add('movements', {
          id: uid('opmv'),
          itemId: it.id,
          warehouseId: (S.warehouses[0] || {}).id || '',
          dir: 'in',
          reason: 'opening',
          qty: q,
          unitCost: costPerUnitOf(it) === null ? 0 : costPerUnitOf(it),
          date: iso,
          refType: 'opening',
          note: 'رصيد افتتاحي',
        });
        moved++;
      }
      for (const c of (S.customers || [])) {
        const inp = el.querySelector('[data-cop="' + c.id + '"]');
        if (!inp) continue;
        const v = r2(num(inp.value));
        if (v !== r2(customerOpening(c))) { await update('customers', c.id, { openingBalance: v }); custN++; }
      }
      for (const s of (S.suppliers || [])) {
        const inp = el.querySelector('[data-sop="' + s.id + '"]');
        if (!inp) continue;
        const v = r2(num(inp.value));
        if (v !== r2(supplierOpening(s))) { await update('suppliers', s.id, { openingBalance: v }); supN++; }
      }
      await update('settings', 'main', { openingDone: true, openingDate: dateKey });
      await logEvent('opening_save', 'أرصدة افتتاحية', moved + ' صنف • ' + custN + ' عميل • ' + supN + ' مورد');
      toast('اتحفظت الأرصدة الافتتاحية', 'ok');
      render(el);
    } catch (e) {
      console.error(e);
      toast('مش قادر أحفظ', 'err');
      btn.disabled = false; btn.textContent = 'حفظ الأرصدة الافتتاحية';
    }
  };
}
