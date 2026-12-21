// شاشة البيع
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, nextInvoiceNumber, customerById } from '../state.js?v=1797889268';
import { add, update } from '../db.js?v=1797889268';
import { esc, EGP, num, toast, modal, vibrate, uid, dayKey } from '../util.js?v=1797889268';
import { showInvoice, printInvoice, whatsappInvoice } from '../ui.js?v=1797889268';
import { icon } from '../icons.js?v=1797889268';
import { openScanner } from '../scanner.js?v=1797889268';
import { openInFor } from './stock.js?v=1797889268';
import { itemBarcode, normalizeCode } from '../barcode.js?v=1797889268';

let cart = new Map();
let channel = 'retail';
let warehouseId = null;
let search = '';

const priceOf = (it) => num(channel === 'wholesale' ? it.wholesalePrice : it.retailPrice);
const cartCount = () => [...cart.values()].reduce((a, b) => a + b, 0);
const availOf = (id) => stockOf(id, warehouseId);
const itemTitle = (it) => (it ? (it.type ? 'عسل ' + it.type : it.name) : 'الصنف');
const unitOf = (it) => (it && it.unitLabel ? it.unitLabel : '');

/* أول صنف في السلة كميته أكبر من المتاح */
function shortageInCart() {
  for (const [id, q] of cart.entries()) {
    const avail = availOf(id);
    if (q > avail) return { id, qty: q, avail, item: S.items.find((i) => i.id === id) };
  }
  return null;
}

function showShortage(s, refresh) {
  const m = modal({
    title: 'الرصيد مش كفاية',
    body: `<p style="margin:0 0 10px;font-size:16px;line-height:1.7">المتاح من <b>${esc(itemTitle(s.item))}</b> <b>${s.avail}</b> ${esc(unitOf(s.item))} بس.</p>
      <p style="margin:0;color:var(--muted);font-size:13px">إنت طالب ${s.qty} ${esc(unitOf(s.item))} — سجّل دخول بضاعة الأول عشان تقدر تبيع.</p>`,
    actions: [
      { label: 'رجوع', cls: 'btn-ghost' },
      {
        label: 'سجّل دخول بضاعة', cls: 'btn-primary', onClick: () => {
          setTimeout(() => openInFor(s.id, () => { if (refresh) refresh(); }), 60);
        }
      },
    ],
  });
  return m;
}

function blockIfShort(refresh) {
  const s = shortageInCart();
  if (!s) return false;
  showShortage(s, refresh);
  return true;
}
const cartTotal = () => [...cart.entries()].reduce((a, [id, q]) => a + priceOf(S.items.find((i) => i.id === id) || {}) * q, 0);

export function render(el) {
  if (!warehouseId) warehouseId = mainWarehouse().id;
  const items = activeItems().filter((i) => !search || i.name.includes(search) || (i.type || '').includes(search));
  const whs = activeWarehouses();

  el.innerHTML = `
    <div class="seg" id="chSeg" style="margin-bottom:12px">
      <button data-ch="retail" class="${channel === 'retail' ? 'on' : ''}">قطاعي</button>
      <button data-ch="wholesale" class="${channel === 'wholesale' ? 'on' : ''}">جملة</button>
    </div>
    ${whs.length > 1 ? `
      <label class="field"><span style="font-size:13px">المخزن</span>
        <select class="input" id="whSel" style="min-height:48px">
          ${whs.map((w) => `<option value="${w.id}" ${w.id === warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select>
      </label>` : ''}
    <div class="row" style="gap:8px;margin-bottom:12px">
      <div style="position:relative;flex:1">
        <input class="input" id="search" placeholder="دوّر على صنف…" value="${esc(search)}" style="padding-left:44px" />
        <span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--muted);display:grid;place-items:center">${icon('box', 'ic-sm')}</span>
      </div>
      <button class="btn btn-ghost scan-btn" id="scanBtn" aria-label="مسح الباركود">${icon('camera')}</button>
    </div>
    <div class="items-grid" id="itemsGrid">
      ${items.map((it) => {
        const st = availOf(it.id);
        const q = cart.get(it.id) || 0;
        const left = Math.max(0, st - q);
        const title = it.type ? ('عسل ' + it.type) : it.name;
        const stText = (q && left > 0) ? ('في السلة: ' + q) : ('الرصيد ' + left);
        const zero = left <= 0;
        return `<div class="item-card" data-id="${it.id}">
          ${q ? `<span class="qbadge">${q}</span>` : ''}
          <div class="nm">${esc(title)}</div>
          <div class="unit">${esc(it.unitLabel || '')}</div>
          <div class="pr">${EGP(priceOf(it))}</div>
          <div class="st ${zero ? 'zero' : ''}">${stText}</div>
        </div>`;
      }).join('')}
    </div>
    ${items.length === 0 ? '<div class="empty">مفيش أصناف — ضيف أصناف من الإعدادات</div>' : ''}

    <div class="total-bar" id="totalBar">
      <div class="sum"><span>${cartCount() ? cartCount() + ' صنف في السلة' : 'اختار الأصناف'}</span><b>${EGP(cartTotal())}</b></div>
      <div class="row" style="gap:8px">
        <button class="btn btn-primary btn-xl" id="checkoutBtn" style="flex:2" ${cartCount() ? '' : 'disabled'}>إتمام البيعة</button>
        <button class="btn btn-ghost btn-xl" id="optionsBtn" style="flex:1;font-size:15px" ${cartCount() ? '' : 'disabled'}>آجل / عميل</button>
      </div>
    </div>
  `;

  el.querySelectorAll('#chSeg button').forEach((b) => {
    b.onclick = () => { channel = b.dataset.ch; render(el); };
  });
  const whSel = el.querySelector('#whSel');
  if (whSel) whSel.onchange = () => { warehouseId = whSel.value; render(el); };
  const scanBtn = el.querySelector('#scanBtn');
  if (scanBtn) scanBtn.onclick = () => openScanner((code) => {
    const it = S.items.find((i) => normalizeCode(itemBarcode(i)) === code);
    if (!it) { toast('مفيش صنف بالباركود ده', 'err'); return; }
    const cur = cart.get(it.id) || 0;
    cart.set(it.id, cur + 1);
    vibrate(14);
    toast('اتضاف: ' + it.name, 'ok');
    render(el);
  });
  const s = el.querySelector('#search');
  s.oninput = () => { search = s.value; const pos = s.selectionStart; render(el); const n = el.querySelector('#search'); n.focus(); n.setSelectionRange(pos, pos); };

  el.querySelectorAll('.item-card').forEach((c) => {
    c.onclick = () => {
      const id = c.dataset.id;
      const cur = cart.get(id) || 0;
      const avail = availOf(id);
      if (avail <= 0) { toast('الرصيد 0 — سجّل دخول بضاعة الأول', 'err'); return; }
      if (cur + 1 > avail) { toast('المتاح من ' + itemTitle(S.items.find((i) => i.id === id)) + ' ' + avail + ' ' + unitOf(S.items.find((i) => i.id === id)) + ' بس', 'err'); return; }
      cart.set(id, cur + 1);
      vibrate(10);
      render(el);
    };
  });
  const co = el.querySelector('#checkoutBtn');
  if (co) co.onclick = () => quickSave(() => render(el));
  const ob = el.querySelector('#optionsBtn');
  if (ob) ob.onclick = () => openCheckout(() => render(el));
}

async function saveSale({ payment, customerId, customerName, customerPhone, note, paidAmountInput }, after, onError) {
  let cName = customerName || '';
  let cPhone = customerPhone || '';
  let cid = customerId || null;
  const invId = uid('inv');
  const invLines = [...cart.entries()].map(([id, q]) => {
    const it = S.items.find((i) => i.id === id);
    return { itemId: id, name: it.name, qty: q, price: priceOf(it), total: priceOf(it) * q, unitCost: num(it.costPrice), weightKg: num(it.weightKg) };
  });
  const total = invLines.reduce((a, l) => a + l.total, 0);
  const paidAmount = payment === 'cash' ? total : Math.min(num(paidAmountInput), total);
  const inv = {
    id: invId,
    number: nextInvoiceNumber(),
    date: new Date().toISOString(),
    customerId: cid,
    customerName: cName || 'عميل نقدي',
    customerPhone: cPhone || '',
    channel, payment,
    lines: invLines,
    total,
    paidAmount,
    warehouseId,
    note: note || '',
    createdAt: new Date().toISOString(),
  };
  await add('invoices', inv);
  for (const l of invLines) {
    await add('movements', {
      id: 'mv-' + invId + '-' + l.itemId,
      itemId: l.itemId, warehouseId, dir: 'out', reason: 'sale', qty: l.qty,
      date: inv.date, refType: 'invoice', refId: invId, note: 'فاتورة ' + inv.number,
    });
  }
  cart = new Map();
  toast('تم الحفظ', 'ok');
  vibrate(28);
  after && after();
  showInvoice(inv);
  return inv;
}

async function quickSave(after) {
  if (!cartCount()) return;
  if (blockIfShort(after)) return;
  const btn = document.getElementById('checkoutBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }
  try {
    await saveSale({ payment: 'cash' }, after);
  } catch (e) {
    console.error(e);
    toast('مشكلة في الحفظ: ' + e.message, 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'إتمام البيعة'; }
  }
}

function openCheckout(after) {
  const lines = [...cart.entries()].map(([id, q]) => {
    const it = S.items.find((i) => i.id === id);
    return { itemId: id, name: it.name, qty: q, price: priceOf(it), total: priceOf(it) * q, unitCost: num(it.costPrice) };
  });
  const total = lines.reduce((a, l) => a + l.total, 0);
  const custs = S.customers.filter((c) => c.active !== false);
  let payment = 'cash';
  let customerId = '';
  let partial = '';

  const body = `
    <div id="linesBox">
      ${lines.map((l) => `
        <div class="cart-line" data-lid="${l.itemId}">
          <span class="nm">${esc(l.name)}</span>
          <span class="stepper">
            <button data-act="minus">−</button>
            <span class="q">${l.qty}</span>
            <button data-act="plus">+</button>
          </span>
          <span class="end" style="min-width:70px;text-align:left">${EGP(l.total)}</span>
        </div>`).join('')}
    </div>
    <div class="cart-line" style="border-top:2px solid var(--line);margin-top:4px">
      <span class="nm" style="font-size:17px">الإجمالي</span>
      <span class="end" style="font-size:22px">${EGP(total)}</span>
    </div>

    <div class="seg" id="paySeg" style="margin:14px 0 10px">
      <button data-pay="cash" class="on">كاش</button>
      <button data-pay="credit">آجل</button>
    </div>

    <div class="field" id="custField" hidden>
      <label>العميل</label>
      <select class="input" id="custSel">
        <option value="">— اختار عميل —</option>
        ${custs.map((c) => `<option value="${c.id}">${esc(c.name)}${c.phone ? ' — ' + esc(c.phone) : ''}</option>`).join('')}
        <option value="__new">+ عميل جديد</option>
      </select>
    </div>
    <div id="newCustBox" hidden>
      <div class="grid2">
        <label class="field"><span>اسم العميل</span><input class="input" id="ncName" placeholder="الاسم" /></label>
        <label class="field"><span>الموبايل</span><input class="input" id="ncPhone" inputmode="tel" placeholder="01…" /></label>
      </div>
      <label class="field"><span>نوع العميل</span>
        <select class="input" id="ncType">
          <option value="retail">قطاعي</option>
          <option value="wholesale">جملة</option>
        </select>
      </label>
    </div>
    <label class="field" id="partialField" hidden>
      <span>دفعة الآن (اختياري)</span>
      <input class="input" id="partialInp" inputmode="decimal" placeholder="0" />
    </label>
    <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="noteInp" placeholder="أي ملاحظة" /></label>
  `;

  const m = modal({
    title: 'إتمام البيعة',
    body,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'حفظ البيعة', cls: 'btn-primary', onClick: () => { save(); return false; } },
    ],
  });

  const root = m.el;
  function refresh() {
    const box = root.querySelector('#linesBox');
    if (![...cart.keys()].length) { m.close(); after && after(); return; }
    box.innerHTML = [...cart.entries()].map(([id, q]) => {
      const it = S.items.find((i) => i.id === id);
      return `<div class="cart-line" data-lid="${id}">
        <span class="nm">${esc(it.name)}</span>
        <span class="stepper"><button data-act="minus">−</button><span class="q">${q}</span><button data-act="plus">+</button></span>
        <span class="end" style="min-width:70px;text-align:left">${EGP(priceOf(it) * q)}</span>
      </div>`;
    }).join('');
    const t = cartTotal();
    box.nextElementSibling.querySelector('.end').textContent = EGP(t);
    bind();
  }
  function bind() {
    root.querySelectorAll('#linesBox .stepper button').forEach((b) => {
      b.onclick = () => {
        const lid = b.closest('[data-lid]').dataset.lid;
        const cur = cart.get(lid) || 0;
        if (b.dataset.act === 'plus') {
          const avail = availOf(lid);
          if (cur + 1 > avail) {
            const it = S.items.find((i) => i.id === lid);
            toast('المتاح من ' + itemTitle(it) + ' ' + avail + ' ' + unitOf(it) + ' بس', 'err');
            return;
          }
        }
        const next = b.dataset.act === 'plus' ? cur + 1 : cur - 1;
        if (next <= 0) cart.delete(lid); else cart.set(lid, next);
        refresh();
      };
    });
  }
  bind();

  root.querySelectorAll('#paySeg button').forEach((b) => {
    b.onclick = () => {
      payment = b.dataset.pay;
      root.querySelectorAll('#paySeg button').forEach((x) => x.classList.toggle('on', x === b));
      root.querySelector('#custField').hidden = payment !== 'credit';
      root.querySelector('#partialField').hidden = payment !== 'credit';
    };
  });
  const custSel = root.querySelector('#custSel');
  custSel.onchange = () => {
    customerId = custSel.value;
    root.querySelector('#newCustBox').hidden = custSel.value !== '__new';
  };

  async function save() {
    if (blockIfShort(after)) return;
    const btn = root.querySelector('.modal-actions .btn-primary');
    btn.disabled = true; btn.textContent = 'بيحفظ…';
    try {
      let cName = '', cPhone = '', cid = null;
      if (payment === 'credit') {
        if (customerId === '__new') {
          cName = root.querySelector('#ncName').value.trim();
          cPhone = root.querySelector('#ncPhone').value.trim();
          if (!cName) { toast('اكتب اسم العميل', 'err'); btn.disabled = false; btn.textContent = 'حفظ البيعة'; return; }
          const cType = root.querySelector('#ncType') ? root.querySelector('#ncType').value : 'retail';
          cid = await add('customers', { name: cName, phone: cPhone, type: cType, active: true, createdAt: new Date().toISOString() });
        } else if (customerId) {
          const c = customerById(customerId);
          cid = customerId;
          cName = c ? c.name : ''; cPhone = c ? (c.phone || '') : '';
        } else { toast('اختار العميل للآجل', 'err'); btn.disabled = false; btn.textContent = 'حفظ البيعة'; return; }
      }
      m.close();
      await saveSale({
        payment,
        customerId: cid,
        customerName: cName,
        customerPhone: cPhone,
        note: root.querySelector('#noteInp').value.trim(),
        paidAmountInput: root.querySelector('#partialInp') ? root.querySelector('#partialInp').value : 0,
      }, after);
    } catch (e) {
      console.error(e);
      toast('مشكلة في الحفظ: ' + e.message, 'err');
      btn.disabled = false; btn.textContent = 'حفظ البيعة';
    }
  }
}

export function resetCart() { cart = new Map(); }
