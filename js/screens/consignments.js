// بضاعة أمانة — بضاعة بتسلمها لمحل، بتخرج من المخزن من غير ما تتحسب بيع
import { S, activeItems, activeWarehouses, mainWarehouse, itemById, customerById, nextInvoiceNumber, stockOf, invoiceRemaining, invoicePaid } from '../state.js?v=1798156000';
import { add, update } from '../db.js?v=1798156000';
import { esc, EGP, num, qtyTxt, toast, modal, fmtDate, fmtDateShort, dayKey, todayKey, confirmBox, uid } from '../util.js?v=1798156000';
import { icon } from '../icons.js?v=1798156000';
import { logEvent } from '../audit.js?v=1798156000';
import { whatsappPreview, money, businessName, dateTimeText } from '../messages.js?v=1798156000';
import { showInvoice } from '../ui.js?v=1798156000';
import { delBtn } from '../purge.js?v=1798156000';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
let draft = null;

const lineSold = (l) => r3(num(l.soldQty));
const lineReturned = (l) => r3(num(l.returnedQty));
const lineLeft = (l) => r3(Math.max(0, num(l.qty) - lineSold(l) - lineReturned(l)));

/* ملخص أمانة واحدة */
export function consSummary(c) {
  let delivered = 0, soldVal = 0, retVal = 0, leftVal = 0, soldQty = 0, retQty = 0, leftQty = 0;
  for (const l of c.lines || []) {
    delivered += num(l.qty) * num(l.price);
    soldVal += lineSold(l) * num(l.price);
    retVal += lineReturned(l) * num(l.price);
    leftVal += lineLeft(l) * num(l.price);
    soldQty += lineSold(l); retQty += lineReturned(l); leftQty += lineLeft(l);
  }
  const invs = (c.invoiceIds || []).map((id) => (S.invoices || []).find((i) => i.id === id)).filter((i) => i && !i.canceled);
  const collected = r2(invs.reduce((a, i) => a + invoicePaid(i), 0));
  const debt = r2(invs.reduce((a, i) => a + invoiceRemaining(i), 0));
  return { delivered: r2(delivered), sold: r2(soldVal), returned: r2(retVal), left: r2(leftVal), soldQty: r3(soldQty), retQty: r3(retQty), leftQty: r3(leftQty), collected, debt, invoices: invs };
}

export function render(el) {
  const rows = (S.consignments || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  const totals = rows.reduce((a, c) => { const s = consSummary(c); a.left += s.left; a.leftQty += s.leftQty; a.debt += s.debt; return a; }, { left: 0, leftQty: 0, debt: 0 });

  el.innerHTML = `
    <div class="stats" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">بضاعة عند المحلات</div><div class="v" style="font-size:19px">${EGP(totals.left)}</div></div>
      <div class="stat danger"><div class="k">فلوس مستحقة من الأمانة</div><div class="v" style="font-size:19px">${EGP(totals.debt)}</div></div>
    </div>
    <button class="btn btn-primary btn-block" id="newCons" style="margin-bottom:12px">+ تسليم بضاعة أمانة</button>
    ${rows.length ? `<div class="list">${rows.map((c) => {
      const s = consSummary(c);
      return `<div class="list-row" data-cid="${c.id}" style="cursor:pointer">
        <span class="ico-box">${icon('transfer')}</span>
        <span class="grow">
          <span class="t">${esc(c.shopName)}</span>
          <span class="s">${fmtDateShort(c.date)} • اتسلم ${EGP(s.delivered)} • اتباع ${EGP(s.sold)} • رجع ${EGP(s.returned)}</span>
        </span>
        <span class="end" style="color:${s.left > 0 ? '#C0392B' : '#1F7A4D'}">فاضل ${EGP(s.left)}</span>
        ${delBtn('consignment', c.id, true)}
      </div>`;
    }).join('')}</div>` : '<div class="empty">مفيش بضاعة أمانة مسجلة</div>'}
    <div class="s" style="color:var(--muted);font-size:12.5px;margin-top:10px">البضاعة اللي بتسلمها للمحل بتخرج من المخزن بس مش بتتحسب بيع ولا فلوس — لحد ما تتحول لفاتورة.</div>
    <div style="height:20px"></div>
  `;

  el.querySelector('#newCons').onclick = () => newConsModal(() => render(el));
  el.querySelectorAll('[data-cid]').forEach((row) => {
    row.onclick = () => consPage((S.consignments || []).find((c) => c.id === row.dataset.cid), () => render(el));
  });
}

/* تسليم بضاعة أمانة لمحل */
export function newConsModal(after) {
  draft = { shopName: '', phone: '', warehouseId: mainWarehouse().id, lines: new Map() };
  const items = activeItems();
  const whs = activeWarehouses();

  const m = modal({
    title: 'تسليم بضاعة أمانة',
    body: `
      <div class="grid2">
        <label class="field"><span>اسم المحل / التاجر</span><input class="input" id="cShop" placeholder="محل …" /></label>
        <label class="field"><span>التليفون</span><input class="input" id="cPhone" inputmode="tel" placeholder="01…" /></label>
      </div>
      <label class="field"><span>المخزن</span>
        <select class="input" id="cWh">${whs.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</select>
      </label>
      <div class="card" style="padding:12px;margin-bottom:10px">
        <div class="sec-title" style="margin:0 0 8px"><h2 style="font-size:15px">ضيف صنف</h2></div>
        <label class="field"><span>الصنف</span>
          <select class="input" id="cItem">
            <option value="">— اختار صنف —</option>
            ${items.map((it) => `<option value="${it.id}">${esc(it.name)} — رصيد ${qtyTxt(stockOf(it.id))}</option>`).join('')}
          </select>
        </label>
        <div class="grid2">
          <label class="field"><span>الكمية</span><input class="input" id="cQty" inputmode="decimal" placeholder="0" /></label>
          <label class="field"><span>سعر البيع للوحدة</span><input class="input" id="cPrice" inputmode="decimal" placeholder="0" /></label>
        </div>
        <button class="btn btn-ok btn-block" id="cAdd">+ ضيف</button>
      </div>
      <div id="cLines"></div>
      <label class="field"><span>ملاحظة</span><input class="input" id="cNote" placeholder="اختياري" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'حفظ التسليم', cls: 'btn-primary', onClick: () => { save(); return false; } },
    ],
  });
  const el = m.el;
  const refresh = () => {
    el.querySelector('#cLines').innerHTML = draft.lines.size
      ? [...draft.lines.entries()].map(([id, l]) => {
        const it = itemById(id);
        return `<div class="cart-line">
          <span class="nm">${esc(String((it && it.name) || l.name).split('—')[0].trim())}<span class="unit-sm">${qtyTxt(l.qty)} × ${EGP(l.price)}</span></span>
          <span class="end">${EGP(r2(l.qty * l.price))}</span>
          <button class="line-del" data-del="${id}">${icon('trash', 'ic-sm')}</button>
        </div>`;
      }).join('')
      : '<div class="empty" style="padding:10px">مفيش أصناف لسه</div>';
    el.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = () => { draft.lines.delete(b.dataset.del); refresh(); };
    });
  };
  const itemSel = el.querySelector('#cItem');
  itemSel.onchange = () => {
    const it = itemById(itemSel.value);
    if (it) el.querySelector('#cPrice').value = String(num(it.retailPrice));
  };
  el.querySelector('#cAdd').onclick = () => {
    const it = itemById(itemSel.value);
    if (!it) { toast('اختار صنف', 'err'); return; }
    const q = r3(num(el.querySelector('#cQty').value));
    const p = num(el.querySelector('#cPrice').value);
    if (!(q > 0)) { toast('اكتب الكمية', 'err'); return; }
    const cur = draft.lines.get(it.id);
    draft.lines.set(it.id, { qty: r3(q + (cur ? cur.qty : 0)), price: p > 0 ? p : num(it.retailPrice), name: it.name });
    el.querySelector('#cQty').value = '';
    refresh();
  };
  refresh();

  let saving = false;
  async function save() {
    if (saving) return;
    const shopName = el.querySelector('#cShop').value.trim();
    if (!shopName) { toast('اكتب اسم المحل', 'err'); return; }
    if (!draft.lines.size) { toast('ضيف صنف واحد على الأقل', 'err'); return; }
    const warehouseId = el.querySelector('#cWh').value || mainWarehouse().id;
    for (const [id, l] of draft.lines.entries()) {
      const have = stockOf(id, warehouseId);
      if (l.qty > have + 0.0001) { toast('الرصيد مش كفاية في ' + ((itemById(id) || {}).name || 'الصنف'), 'err'); return; }
    }
    const id = uid('cons');
    const now = new Date().toISOString();
    const lines = [...draft.lines.entries()].map(([itemId, l]) => {
      const it = itemById(itemId);
      return {
        itemId, name: (it && it.name) || l.name, qty: r3(l.qty), price: r2(l.price),
        unitLabel: (it && it.unitLabel) || '', soldQty: 0, returnedQty: 0,
      };
    });
    saving = true;
    try {
      await add('consignments', {
        id, date: now, shopName, phone: el.querySelector('#cPhone').value.trim(),
        warehouseId, lines, note: el.querySelector('#cNote').value.trim(),
        invoiceIds: [], createdAt: now,
      });
      for (const l of lines) {
        await add('movements', {
          id: 'mvcons-' + id + '-' + l.itemId, itemId: l.itemId, warehouseId, dir: 'out',
          reason: 'consignment', qty: l.qty, date: now, refType: 'consignment', refId: id,
          note: 'أمانة — ' + shopName,
        });
      }
      setTimeout(() => m.close(), 400);
      toast('اتسلمت البضاعة أمانة', 'ok');
      after && after();
    } catch (e) { console.error(e); saving = false; toast('مش قادر أحفظ', 'err'); }
  }
  return m;
}

/* صفحة أمانة محل */
export function consPage(c, after) {
  if (!c) return;
  const s = consSummary(c);
  const rows = (c.lines || []).map((l) => `<div class="list-row" style="margin-bottom:6px">
    <span class="grow"><span class="t">${esc(String(l.name || '').split('—')[0].trim())}</span>
      <span class="s">اتسلم ${qtyTxt(l.qty)} • اتباع ${qtyTxt(lineSold(l))} • رجع ${qtyTxt(lineReturned(l))} • فاضل ${qtyTxt(lineLeft(l))}</span></span>
    <span class="end">${EGP(r2(lineLeft(l) * num(l.price)))}</span>
  </div>`).join('');
  const stmt = () => [
    'كشف أمانة — ' + c.shopName,
    'التاريخ: ' + dateTimeText(new Date()),
    ...(c.lines || []).map((l) => `${String(l.name || '').split('—')[0].trim()}: خد ${qtyTxt(l.qty)} — باع ${qtyTxt(lineSold(l))} — رجّع ${qtyTxt(lineReturned(l))} — فاضل ${qtyTxt(lineLeft(l))} × ${money(l.price)}`),
    'قيمة البضاعة اللي معاك: ' + money(s.left),
    'دفعلك: ' + money(s.collected),
    'فاضل عليه: ' + money(s.debt),
    businessName(),
  ].join('\n');

  const m = modal({
    title: 'أمانة — ' + c.shopName,
    body: `
      <div class="stats" style="margin-bottom:10px">
        <div class="stat amber"><div class="k">قيمة الفاضل</div><div class="v" style="font-size:19px">${EGP(s.left)}</div></div>
        <div class="stat ok"><div class="k">دفعلك</div><div class="v" style="font-size:19px">${EGP(s.collected)}</div></div>
      </div>
      <div class="s" style="color:var(--muted);margin:-2px 0 8px">${fmtDate(c.date)}${c.phone ? ' • ' + esc(c.phone) : ''}${s.debt > 0 ? ' • فاضل عليه ' + EGP(s.debt) : ''}</div>
      <div class="row" style="gap:8px;margin-bottom:8px">
        <button class="btn btn-ok btn-sm" id="cPay" style="flex:1"${s.debt > 0.5 ? '' : ' disabled'}>${icon('money', 'ic-sm')} تحصيل ${s.debt > 0.5 ? EGP(s.debt) : ''}</button>
        <button class="btn btn-primary btn-sm" id="cSell" style="flex:1">${icon('sell', 'ic-sm')} حوّل لفاتورة بيع</button>
      </div>
      <button class="btn btn-ghost btn-sm btn-block" id="cBack" style="margin-bottom:8px">${icon('arrowIn', 'ic-sm')} رجّع بضاعة للمخزن</button>
      <button class="btn btn-ghost btn-sm btn-block" id="cWa" style="margin-bottom:10px">${icon('chat', 'ic-sm')} ابعت كشف الأمانة واتساب</button>
      ${rows}
      ${(s.invoices || []).length ? `<div class="sec-title" style="margin:10px 2px 6px"><h2 style="font-size:15px">فواتير من الأمانة</h2></div>${s.invoices.map((i) => `<div class="list-row" data-inv="${i.id}" style="cursor:pointer;margin-bottom:6px"><span class="grow"><span class="t">${esc(i.number)}</span><span class="s">${fmtDateShort(i.date)} • ${i.payment === 'credit' ? 'آجل' : 'كاش'}</span></span><span class="end">${EGP(i.total)}</span></div>`).join('')}` : ''}`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });

  const fresh = () => (S.consignments || []).find((x) => x.id === c.id) || c;
  m.el.querySelector('#cSell').onclick = () => { m.close(); sellFromCons(fresh(), () => { after && after(); consPage(fresh(), after); }); };
  const payBtn = m.el.querySelector('#cPay');
  if (payBtn) payBtn.onclick = () => { m.close(); collectFromCons(fresh(), () => { after && after(); consPage(fresh(), after); }); };
  m.el.querySelector('#cBack').onclick = () => { m.close(); returnFromCons(fresh(), () => { after && after(); consPage(fresh(), after); }); };
  m.el.querySelector('#cWa').onclick = () => whatsappPreview('كشف أمانة — ' + c.shopName, stmt(), c.phone);
  m.el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => { const inv = (S.invoices || []).find((i) => i.id === row.dataset.inv); if (inv) { m.close(); showInvoice(inv); } };
  });
  return m;
}


/* تحصيل فلوس من محل أمانة: بينزل من المستحق ويدخل الخزينة */
function collectFromCons(c, after) {
  const s = consSummary(c);
  const unpaid = (s.invoices || []).filter((i) => invoiceRemaining(i) > 0.5).sort((a, b) => new Date(a.date) - new Date(b.date));
  if (s.debt <= 0.5 || !unpaid.length) { toast('مفيش مبلغ مستحق على الأمانة دي', 'err'); return; }
  const m = modal({
    title: 'تحصيل من أمانة ' + c.shopName,
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:10px">المستحق عليه: <b style="color:var(--danger)">${EGP(s.debt)}</b></div>
      <label class="field"><span>المبلغ اللي دفعته</span><input class="input" id="cpAmt" inputmode="decimal" value="${s.debt}" placeholder="0" style="font-size:20px;font-weight:800;text-align:center" /></label>
      <label class="field"><span>التاريخ</span><input class="input" id="cpDate" type="date" value="${dayKey(new Date())}" /></label>
      <label class="field"><span>ملاحظة</span><input class="input" id="cpNote" placeholder="اختياري" /></label>
      <div class="s" style="color:var(--muted);font-size:12px">المبلغ هيتوزع على فواتير الأمانة (الأقدم الأول) ويدخل الخزينة، والمستحق هينزل بنفس المبلغ.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'تسجيل التحصيل', cls: 'btn-ok', onClick: async () => {
          const amount = r2(num(m.el.querySelector('#cpAmt').value));
          if (!(amount > 0)) { toast('اكتب مبلغ', 'err'); return false; }
          if (amount > s.debt + 0.01) { toast('المبلغ أكبر من المستحق', 'err'); return false; }
          const dateIso = (m.el.querySelector('#cpDate').value || dayKey(new Date())) + 'T12:00:00';
          const note = (m.el.querySelector('#cpNote').value || '').trim();
          const customerId = (unpaid.find((i) => i.customerId) || {}).customerId || null;
          // توزيع المبلغ على الفواتير الأقدم الأول
          const allocs = [];
          let left = amount;
          for (const inv of unpaid) {
            if (left <= 0.004) break;
            const take = Math.min(left, invoiceRemaining(inv));
            if (take > 0.004) { allocs.push({ invoiceId: inv.id, amount: r2(take) }); left = r2(left - take); }
          }
          try {
            await add('payments', {
              customerId,
              amount,
              date: dateIso,
              note: note || ('تحصيل أمانة — ' + c.shopName),
              allocations: allocs,
              consignmentId: c.id,
              createdAt: new Date().toISOString(),
            });
            logEvent('cons_payment', c.shopName, EGP(amount));
            toast('اتسجل التحصيل', 'ok');
            setTimeout(() => m.close(), 350);
            after && after();
          } catch (e) {
            console.error(e);
            toast('مش قادر أسجل التحصيل', 'err');
            return false;
          }
        },
      },
    ],
  });
  return m;
}

/* تحويل كميات من الأمانة لفاتورة بيع */
function sellFromCons(c, after) {
  const lines = (c.lines || []).filter((l) => lineLeft(l) > 0);
  if (!lines.length) { toast('مفيش بضاعة فاضلة في الأمانة', 'err'); return; }
  let payment = 'cash';
  const qty = lines.map(() => 0);
  const m = modal({
    title: 'فاتورة بيع من أمانة ' + c.shopName,
    body: `
      <div class="s" style="color:var(--muted);font-size:13px;margin-bottom:8px">اختار الكميات اللي اتباعت. الفاتورة بتنقص من الأمانة، والبضاعة أصلاً خرجت من المخزن.</div>
      ${lines.map((l, i) => `<div class="cart-line">
        <span class="nm">${esc(String(l.name || '').split('—')[0].trim())}<span class="unit-sm">فاضل ${qtyTxt(lineLeft(l))} • ${EGP(l.price)}</span></span>
        <span class="stepper"><button data-act="minus" aria-label="أنقص">−</button><input class="qty-in" data-q aria-label="الكمية" inputmode="decimal" value="0" /><button data-act="plus" aria-label="زود">+</button></span>
      </div>`).join('')}
      <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm" style="font-weight:800">الإجمالي</span><span class="end" id="csTotal" style="font-size:19px;font-weight:900">0 ج</span></div>
      <div class="seg" id="csPay" style="margin:8px 0 0"><button data-p="cash" class="on">كاش</button><button data-p="credit">آجل</button></div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'اعمل الفاتورة', cls: 'btn-primary', onClick: () => { save(); return false; } },
    ],
  });
  const el = m.el;
  const inputs = [...el.querySelectorAll('[data-q]')];
  const total = () => { let t = 0; lines.forEach((l, i) => { t += qty[i] * num(l.price); }); return r2(t); };
  const refresh = () => { el.querySelector('#csTotal').textContent = EGP(total()); };
  inputs.forEach((inp, i) => {
    const row = inp.closest('.cart-line');
    row.querySelector('[data-act="plus"]').onclick = () => { qty[i] = r3(Math.min(lineLeft(lines[i]), qty[i] + 1)); inp.value = qtyTxt(qty[i]); refresh(); };
    row.querySelector('[data-act="minus"]').onclick = () => { qty[i] = r3(Math.max(0, qty[i] - 1)); inp.value = qtyTxt(qty[i]); refresh(); };
    inp.oninput = () => { qty[i] = r3(Math.min(lineLeft(lines[i]), Math.max(0, num(inp.value)))); refresh(); };
    inp.onchange = () => { qty[i] = r3(Math.min(lineLeft(lines[i]), Math.max(0, num(inp.value)))); inp.value = qtyTxt(qty[i]); refresh(); };
  });
  el.querySelectorAll('#csPay button').forEach((b) => {
    b.onclick = () => { payment = b.dataset.p; el.querySelectorAll('#csPay button').forEach((x) => x.classList.toggle('on', x === b)); };
  });

  let saving = false;
  async function save() {
    if (saving) return;
    const out = [];
    lines.forEach((l, i) => { if (qty[i] > 0) out.push({ l, q: qty[i] }); });
    if (!out.length) { toast('اختار كمية', 'err'); return; }
    saving = true;
    const totalVal = r2(out.reduce((a, x) => a + x.q * num(x.l.price), 0));
    const invId = uid('inv');
    const now = new Date().toISOString();
    let customerId = null;
    const found = (S.customers || []).find((cu) => String(cu.name).trim() === String(c.shopName).trim());
    if (found) customerId = found.id;
    else if (payment === 'credit') {
      customerId = await add('customers', { name: c.shopName, phone: c.phone || '', type: 'retail', active: true, createdAt: now });
    }
    try {
      await add('invoices', {
        id: invId, number: nextInvoiceNumber(), date: now,
        customerId, customerName: c.shopName, customerPhone: c.phone || '',
        channel: 'retail', payment,
        lines: out.map((x) => ({ itemId: x.l.itemId, name: x.l.name, qty: x.q, price: num(x.l.price), total: r2(x.q * num(x.l.price)), unitLabel: x.l.unitLabel || '' })),
        total: totalVal, paidAmount: payment === 'cash' ? totalVal : 0,
        warehouseId: c.warehouseId || mainWarehouse().id,
        note: 'من أمانة ' + c.shopName, fromConsignment: c.id, createdAt: now,
      });
      const cur = (S.consignments || []).find((x) => x.id === c.id) || c;
      const newLines = (cur.lines || []).map((l) => {
        const hit = out.find((x) => x.l.itemId === l.itemId);
        return hit ? { ...l, soldQty: r3(lineSold(l) + hit.q) } : l;
      });
      const cur2 = (S.consignments || []).find((x) => x.id === c.id) || c;
      await update('consignments', c.id, { lines: newLines, invoiceIds: [...(cur2.invoiceIds || []), invId] });
      setTimeout(() => m.close(), 400);
      logEvent('cons_sell', c.shopName, totalVal + ' ج');
      toast('اتعملت الفاتورة', 'ok');
      after && after();
    } catch (e) { console.error(e); saving = false; toast('مش قادر أعمل الفاتورة', 'err'); }
  }
  return m;
}

/* رجوع بضاعة من الأمانة للمخزن */
function returnFromCons(c, after) {
  const lines = (c.lines || []).filter((l) => lineLeft(l) > 0);
  if (!lines.length) { toast('مفيش بضاعة فاضلة', 'err'); return; }
  const qty = lines.map(() => 0);
  const m = modal({
    title: 'رجّع بضاعة — ' + c.shopName,
    body: `${lines.map((l, i) => `<div class="cart-line">
        <span class="nm">${esc(String(l.name || '').split('—')[0].trim())}<span class="unit-sm">فاضل ${qtyTxt(lineLeft(l))}</span></span>
        <span class="stepper"><button data-act="minus" aria-label="أنقص">−</button><input class="qty-in" data-q aria-label="الكمية" inputmode="decimal" value="0" /><button data-act="plus" aria-label="زود">+</button></span>
      </div>`).join('')}`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'رجّع للمخزن', cls: 'btn-primary', onClick: () => { save(); return false; } },
    ],
  });
  const el = m.el;
  const inputs = [...el.querySelectorAll('[data-q]')];
  inputs.forEach((inp, i) => {
    const row = inp.closest('.cart-line');
    row.querySelector('[data-act="plus"]').onclick = () => { qty[i] = r3(Math.min(lineLeft(lines[i]), qty[i] + 1)); inp.value = qtyTxt(qty[i]); };
    row.querySelector('[data-act="minus"]').onclick = () => { qty[i] = r3(Math.max(0, qty[i] - 1)); inp.value = qtyTxt(qty[i]); };
    inp.oninput = () => { qty[i] = r3(Math.min(lineLeft(lines[i]), Math.max(0, num(inp.value)))); };
    inp.onchange = () => { qty[i] = r3(Math.min(lineLeft(lines[i]), Math.max(0, num(inp.value)))); inp.value = qtyTxt(qty[i]); };
  });
  let saving = false;
  async function save() {
    if (saving) return;
    const out = [];
    lines.forEach((l, i) => { if (qty[i] > 0) out.push({ l, q: qty[i] }); });
    if (!out.length) { toast('اختار كمية', 'err'); return; }
    saving = true;
    const now = new Date().toISOString();
    try {
      for (const x of out) {
        await add('movements', {
          id: 'mvconsr-' + c.id + '-' + x.l.itemId + '-' + Date.now().toString(36),
          itemId: x.l.itemId, warehouseId: c.warehouseId || mainWarehouse().id, dir: 'in',
          reason: 'consignment_return', qty: x.q, date: now, refType: 'consignment', refId: c.id,
          note: 'رجوع أمانة — ' + c.shopName,
        });
      }
      const cur = (S.consignments || []).find((x) => x.id === c.id) || c;
      const newLines = (cur.lines || []).map((l) => {
        const hit = out.find((x) => x.l.itemId === l.itemId);
        return hit ? { ...l, returnedQty: r3(lineReturned(l) + hit.q) } : l;
      });
      await update('consignments', c.id, { lines: newLines });
      setTimeout(() => m.close(), 400);
      logEvent('cons_return', c.shopName, out.length + ' صنف');
      toast('رجعت للمخزن', 'ok');
      after && after();
    } catch (e) { console.error(e); saving = false; toast('مش قادر أرجّع', 'err'); }
  }
  return m;
}
