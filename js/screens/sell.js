// شاشة البيع
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, nextInvoiceNumber, customerById, costPerUnitOf } from '../state.js?v=1798158000';
import { setDirty, clearDirty } from '../nav.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, toast, modal, vibrate, uid, dayKey, confirmBox, unitOptionsHtml, resolveUnit } from '../util.js?v=1798158000';
import { showInvoice, printInvoice, whatsappInvoice } from '../ui.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { logEvent } from '../audit.js?v=1798158000';
import { openScanner } from '../scanner.js?v=1798158000';
import { itemSearch, matchesQuery } from '../itemPick.js?v=1798158000';
import { itemBarcode, normalizeCode } from '../barcode.js?v=1798158000';

let cart = new Map();
let channel = 'retail';
let warehouseId = null;
let search = '';
let allowShort = false;

const priceOf = (it) => num(channel === 'wholesale' ? it.wholesalePrice : it.retailPrice);
const cartCount = () => [...cart.values()].reduce((a, b) => a + b, 0);
const availOf = (id) => stockOf(id, warehouseId);
const itemTitle = (it) => {
  if (!it) return 'الصنف';
  const n = String(it.name || '');
  const cut = n.split('—')[0].trim();
  return cut || n;
};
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
    body: `<p style="margin:0;font-size:16px;line-height:1.7">المتاح <b>${qtyTxt(s.avail)}</b> ${esc(unitOf(s.item))} بس من <b>${esc(itemTitle(s.item))}</b> — إنت طالب ${qtyTxt(s.qty)}.</p>`,
    actions: [
      { label: 'رجوع', cls: 'btn-ghost' },
      {
        label: 'المخزن', cls: 'btn-primary', onClick: () => {
          setTimeout(() => { location.hash = '#/stock'; }, 60);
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

/* سؤال الكمية للجرام: 100 جرام بدل 100 ضغطة */
function askGramQty(it, el) {
  const unit = unitOf(it);
  const avail = availOf(it.id);
  const cur = cart.get(it.id) || 0;
  const left = Math.max(0, avail - cur);
  const chips = [25, 50, 100, 250, 500];
  const m = modal({
    title: 'كام ' + unit + '؟',
    body: `<p style="margin:0 0 10px;color:#5A4A33;font-size:14px;line-height:1.6">${esc(itemTitle(it))} — سعر ال${esc(unit)} ${EGP(priceOf(it))}<br>المتاح ${qtyTxt(left)} ${esc(unit)}</p>
      <input class="input" id="qqIn" inputmode="decimal" placeholder="0" />
      <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
        ${chips.map((c) => `<button class="btn btn-ghost" type="button" data-c="${c}" style="flex:1 1 28%;min-width:0;font-size:14px">${c}</button>`).join('')}
      </div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'ضيف للسلة', cls: 'btn-primary', onClick: () => {
          const v = Math.round(num(m.el.querySelector('#qqIn').value) * 1000) / 1000;
          if (!(v > 0)) { toast('اكتب الكمية', 'err'); return false; }
          if (cur + v > avail) { toast('المتاح ' + qtyTxt(avail) + ' ' + unit + ' بس', 'err'); return false; }
          cart.set(it.id, Math.round((cur + v) * 1000) / 1000);
          vibrate(12);
          render(el);
        }
      },
    ],
  });
  m.el.querySelectorAll('[data-c]').forEach((b) => {
    b.onclick = () => { const i = m.el.querySelector('#qqIn'); i.value = b.dataset.c; i.focus(); };
  });
  setTimeout(() => { const i = m.el.querySelector('#qqIn'); if (i) i.focus(); }, 80);
}

/* نافذة صنف جديد من جوه البيعة — الصنف يتضاف للمخزن وينزل في السلة */
function newItemModal(after) {
  const m = modal({
    title: 'صنف جديد',
    body: `
      <label class="field"><span>اسم الصنف</span><input class="input" id="siName" placeholder="مثلاً: عسل بردقوش — كيلو" /></label>
      <label class="field"><span>الوحدة</span><select class="input" id="siUnit">${unitOptionsHtml('كيلو')}</select></label>
      <div class="grid2">
        <label class="field"><span>سعر القطاعي</span><input class="input" id="siRetail" inputmode="decimal" placeholder="0" /></label>
        <label class="field"><span>سعر الجملة</span><input class="input" id="siWhole" inputmode="decimal" placeholder="0" /></label>
      </div>
      <div class="s" style="font-size:12px;color:var(--muted)">الصنف هيتضاف للمخزن وينزل في السلة على طول.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'ضيف للسلة', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#siName').value.trim();
          if (!name) { toast('اكتب اسم الصنف', 'err'); return false; }
          const unitPick = resolveUnit(m.el.querySelector('#siUnit').value, '');
          const data = {
            name,
            type: '',
            ...unitPick,
            costPerUnit: null,
            costPerKg: null,
            minStock: 0,
            wholesalePrice: num(m.el.querySelector('#siWhole').value),
            retailPrice: num(m.el.querySelector('#siRetail').value),
            active: true,
          };
          const newId = await add('items', data);
          toast('اتضاف الصنف: ' + name, 'ok');
          after(newId);
        }
      },
    ],
  });
}

export function render(el) {
  setDirty(() => cart.size > 0, () => { cart = new Map(); });
  if (!warehouseId) warehouseId = mainWarehouse().id;
  const allItems = activeItems();
  const items = allItems.filter((i) => !search || i.name.includes(search) || (i.type || '').includes(search));
  const whs = activeWarehouses();
  const short = shortageInCart();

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
    <div class="row sell-search" style="gap:8px;margin-bottom:12px">
      <div style="position:relative;flex:1">
        <input class="input" id="search" placeholder="اكتب اسم الصنف…" value="${esc(search)}" style="padding-left:44px" autocomplete="off" />
        <div class="ipick-box" id="searchBox" hidden></div>
        <span style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--muted);display:grid;place-items:center">${icon('box', 'ic-sm')}</span>
      </div>
      <button class="btn btn-ghost" id="newItemSell" style="flex:0 0 auto;white-space:nowrap;font-size:13px;padding:0 12px">+ صنف</button>
      <button class="btn btn-ghost scan-btn" id="scanBtn" aria-label="مسح الباركود">${icon('camera')}</button>
    </div>
    <div class="items-grid" id="itemsGrid">
      ${items.map((it) => {
        const st = availOf(it.id);
        const q = cart.get(it.id) || 0;
        const left = Math.max(0, st - q);
        const title = itemTitle(it);
        const stText = (q && left > 0) ? ('في السلة: ' + qtyTxt(q)) : ('الرصيد ' + qtyTxt(left));
        const zero = left <= 0;
        return `<div class="item-card" data-id="${it.id}">
          ${q ? `<span class="qbadge">${qtyTxt(q)}</span>` : ''}
          <div class="nm">${esc(title)}</div>
          <div class="unit">${esc(it.unitLabel || '')}</div>
          <div class="pr">${EGP(priceOf(it))}</div>
          <div class="st ${zero ? 'zero' : ''}">${stText}</div>
          <span class="stepper card-step">
            <button data-act="minus" aria-label="أنقص">−</button>
            <input class="qty-in" data-q inputmode="decimal" value="${qtyTxt(q)}" aria-label="الكمية" />
            <button data-act="plus" aria-label="زود">+</button>
          </span>
        </div>`;
      }).join('')}
    </div>
    ${items.length === 0 ? '<div class="empty">مفيش أصناف — ضيف أصناف من الإعدادات</div>' : ''}

    <div class="total-bar" id="totalBar">
      ${short ? (allowShort
        ? `<div class="short-note ok">البيعة هتسجل والرصيد هيبقى بالسالب — تمام</div>`
        : `<div class="short-note"><span>الرصيد مش كفاية: ${esc(itemTitle(short.item))} — المتاح ${qtyTxt(short.avail)} والمطلوب ${qtyTxt(short.qty)}</span><button class="btn btn-ghost btn-sm" id="allowShortBtn">كمّل</button></div>`) : ''}
      <button class="sum" id="sumBtn" type="button">
        <span>${cart.size ? cart.size + (cart.size === 1 ? ' صنف في السلة' : ' أصناف في السلة') : 'اختار الأصناف'}</span>
        <b>${EGP(cartTotal())}</b>
      </button>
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
  const niBtn = el.querySelector('#newItemSell');
  if (niBtn) niBtn.onclick = () => newItemModal((newId) => {
    cart.set(newId, cart.get(newId) || 1);
    toast('اتضاف للسلة', 'ok');
    render(el);
  });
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
  const sBox = el.querySelector('#searchBox');
  itemSearch({
    input: s,
    box: sBox,
    items: allItems,
    meta: (it) => 'رصيد ' + qtyTxt(stockOf(it.id)) + (it.unitLabel ? ' • ' + it.unitLabel : ''),
    onPick: (it) => {
      const cur = cart.get(it.id) || 0;
      cart.set(it.id, cur + 1);
      vibrate(12);
      toast('اتضاف: ' + it.name, 'ok');
      search = '';
      render(el);
    },
    onNew: () => { const b = el.querySelector('#newItemSell'); if (b) b.click(); },
  });
  s.addEventListener('input', () => {
    search = s.value;
    el.querySelectorAll('.item-card').forEach((c) => {
      const nm = c.querySelector('.nm') ? c.querySelector('.nm').textContent : '';
      c.style.display = matchesQuery(nm, s.value) ? '' : 'none';
    });
  });

  el.querySelectorAll('.item-card').forEach((c) => {
    const id = c.dataset.id;
    const step = 1;
    const inp = c.querySelector('[data-q]');
    const setQ = (v, keepFocus) => {
      const n = Math.round((Number(v) || 0) * 1000) / 1000;
      if (n <= 0) cart.delete(id); else cart.set(id, n);
      vibrate(8);
      const y = window.scrollY;
      render(el);
      window.scrollTo(0, y);
      if (keepFocus) {
        const ni = el.querySelector('.item-card[data-id="' + id + '"] [data-q]');
        if (ni) { ni.focus(); ni.select(); }
      }
    };
    let viaEnter = false;
    c.querySelector('[data-act="plus"]').onclick = (e) => { e.stopPropagation(); setQ((cart.get(id) || 0) + step); };
    c.querySelector('[data-act="minus"]').onclick = (e) => { e.stopPropagation(); setQ((cart.get(id) || 0) - step); };
    inp.onclick = (e) => e.stopPropagation();
    inp.onfocus = () => inp.select();
    inp.onpointerup = (e) => { e.stopPropagation(); if (document.activeElement === inp) { e.preventDefault(); inp.select(); } };
    inp.onchange = () => { const keep = !viaEnter; viaEnter = false; setQ(num(inp.value), keep); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); viaEnter = true; inp.blur(); } };
    c.onclick = () => setQ((cart.get(id) || 0) + step);
  });
  const allowBtn = el.querySelector('#allowShortBtn');
  if (allowBtn) allowBtn.onclick = () => { allowShort = true; render(el); };
  const sumBtn = el.querySelector('#sumBtn');
  if (sumBtn) sumBtn.onclick = () => openCheckout(() => render(el));
  const co = el.querySelector('#checkoutBtn');
  if (co) co.onclick = () => quickSave(() => render(el));
  const ob = el.querySelector('#optionsBtn');
  if (ob) ob.onclick = () => openCheckout(() => render(el));
}

async function saveSale({ payment, customerId, customerName, customerPhone, note, paidAmountInput, shipping }, after, onError) {
  let cName = customerName || '';
  let cPhone = customerPhone || '';
  let cid = customerId || null;
  const invId = uid('inv');
  const invLines = [...cart.entries()].map(([id, q]) => {
    const it = S.items.find((i) => i.id === id);
    return { itemId: id, name: it.name, qty: q, price: priceOf(it), total: priceOf(it) * q, unitCost: costPerUnitOf(it), weightKg: num(it.weightKg) };
  });
  const goodsTotal = invLines.reduce((a, l) => a + l.total, 0);
  const ship = Math.max(0, Math.round(num(shipping) * 100) / 100);
  const total = Math.round((goodsTotal + ship) * 100) / 100;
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
    goodsTotal,
    shipping: ship,
    total,
    paidAmount,
    warehouseId,
    note: note || '',
    createdAt: new Date().toISOString(),
  };
  inv.oversold = invLines.some((l) => l.qty > stockOf(l.itemId, warehouseId) + 0.0001);
  await add('invoices', inv);
  for (const l of invLines) {
    await add('movements', {
      id: 'mv-' + invId + '-' + l.itemId,
      itemId: l.itemId, warehouseId, dir: 'out', reason: 'sale', qty: l.qty,
      date: inv.date, refType: 'invoice', refId: invId, note: 'فاتورة ' + inv.number,
    });
  }
  cart = new Map();
  allowShort = false;
  clearDirty();
  logEvent('invoice_new', inv.number, (inv.customerName || 'عميل نقدي') + ' — ' + Math.round(inv.total) + ' ج' + (ship ? ' (شحن ' + ship + ')' : ''));
  toast('تم الحفظ', 'ok');
  vibrate(28);
  after && after();
  showInvoice(inv);
  return inv;
}

async function quickSave(after) {
  if (!cartCount()) return;
  if (shortageInCart() && !allowShort) { toast('الرصيد مش كفاية — دوس «كمّل» الأول', 'err'); return; }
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
  const custs = S.customers.filter((c) => c.active !== false);
  let payment = 'cash';
  let customerId = '';

  const body = `
    <div id="linesBox"></div>
    <div id="emptyCart" hidden>
      <div class="empty" style="padding:16px 8px">السلة فاضية — اقفل وضيف أصناف من شاشة البيع</div>
    </div>
    <div class="cart-line" id="totalLine" style="border-top:2px solid var(--line);margin-top:4px">
      <span class="nm" style="font-size:17px">الإجمالي</span>
      <span class="end" id="totalVal" style="font-size:22px">0 ج</span>
    </div>
    <button class="btn btn-ghost btn-block" id="clearCart" style="margin:10px 0 2px">${icon('trash', 'ic-sm')} مسح كل السلة</button>

    <div class="seg" id="paySeg" style="margin:12px 0 10px">
      <button data-pay="cash" class="on">كاش</button>
      <button data-pay="credit">آجل</button>
    </div>

    <div class="seg" id="priceSeg" style="margin:0 0 10px">
      <button data-mode="retail" class="${channel === 'retail' ? 'on' : ''}">سعر قطاعي</button>
      <button data-mode="wholesale" class="${channel === 'wholesale' ? 'on' : ''}">سعر جملة</button>
    </div>
    <div class="s" id="priceHint" style="color:var(--muted);font-size:12px;margin:-6px 0 10px"></div>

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
    <label class="field"><span>نقل / شحن (اختياري)</span>
      <input class="input" id="shipInp" inputmode="decimal" placeholder="0" />
    </label>
    <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="noteInp" placeholder="أي ملاحظة" /></label>
  `;

  const m = modal({
    title: 'السلة',
    body,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost', onClick: () => { after && after(); } },
      { label: 'حفظ البيعة', cls: 'btn-primary', onClick: () => { save(); return false; } },
    ],
  });

  const root = m.el;
  const saveBtn = root.querySelector('.modal-actions .btn-primary');
  const priceHint = root.querySelector('#priceHint');
  const syncPriceSeg = () => {
    root.querySelectorAll('#priceSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === channel));
  };
  const setChannel = (ch, who) => {
    channel = ch === 'wholesale' ? 'wholesale' : 'retail';
    syncPriceSeg();
    if (priceHint) priceHint.textContent = who ? (who + ' — السعر ' + (channel === 'wholesale' ? 'جملة' : 'قطاعي')) : '';
    refresh();
  };

  function setQty(id, next) {
    const it = S.items.find((i) => i.id === id);
    const avail = availOf(id);
    if (next <= 0) { cart.delete(id); return; }
    cart.set(id, next);
  }

  function refresh() {
    const box = root.querySelector('#linesBox');
    const empty = root.querySelector('#emptyCart');
    const totalLine = root.querySelector('#totalLine');
    const clearBtn = root.querySelector('#clearCart');
    const isEmpty = cart.size === 0;

    box.innerHTML = [...cart.entries()].map(([id, q]) => {
      const it = S.items.find((i) => i.id === id);
      return `<div class="cart-line cart-edit" data-lid="${id}">
        <span class="nm">${esc(itemTitle(it))}<span class="unit-sm">${esc(unitOf(it))} • ${EGP(priceOf(it))}</span></span>
        <span class="stepper">
          <button data-act="minus" aria-label="أنقص">−</button>
          <input class="qty-in" data-qty inputmode="decimal" value="${qtyTxt(q)}" aria-label="الكمية" />
          <button data-act="plus" aria-label="زود">+</button>
        </span>
        <span class="end" style="min-width:66px;text-align:left">${EGP(priceOf(it) * q)}</span>
        <button class="line-del" data-del aria-label="مسح">${icon('trash', 'ic-sm')}</button>
      </div>`;
    }).join('');

    empty.hidden = !isEmpty;
    totalLine.hidden = isEmpty;
    clearBtn.hidden = isEmpty;
    root.querySelector('#totalVal').textContent = EGP(cartTotal());
    if (saveBtn) { saveBtn.disabled = isEmpty; }
    bind();
  }

  function bind() {
    root.querySelectorAll('#linesBox .cart-line').forEach((row) => {
      const id = row.dataset.lid;
      row.querySelectorAll('.stepper button').forEach((b) => {
        b.onclick = () => {
          const cur = cart.get(id) || 0;
          setQty(id, b.dataset.act === 'plus' ? cur + 1 : cur - 1);
          refresh();
        };
      });
      const inp = row.querySelector('[data-qty]');
      if (inp) {
        inp.onchange = () => {
          const v = Math.round(num(inp.value) * 1000) / 1000;
          if (!(v > 0)) { setQty(id, 0); refresh(); return; }
          setQty(id, v);
          refresh();
        };
        inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } };
      }
      const del = row.querySelector('[data-del]');
      if (del) del.onclick = () => { cart.delete(id); refresh(); };
    });
  }

  const shipInp = root.querySelector('#shipInp');
  if (shipInp) shipInp.oninput = () => {
    const t = cartTotal() + Math.max(0, num(shipInp.value));
    const el2 = root.querySelector('#totalVal');
    if (el2) el2.textContent = EGP(Math.round(t * 100) / 100);
  };
  root.querySelector('#clearCart').onclick = async () => {
    if (!(await confirmBox('مسح السلة', 'هتمسح كل الأصناف اللي في السلة. متأكد؟', 'امسح', true))) return;
    cart = new Map();
    refresh();
  };

  root.querySelectorAll('#paySeg button').forEach((b) => {
    b.onclick = () => {
      payment = b.dataset.pay;
      root.querySelectorAll('#paySeg button').forEach((x) => x.classList.toggle('on', x === b));
      root.querySelector('#custField').hidden = payment !== 'credit';
      root.querySelector('#partialField').hidden = payment !== 'credit';
    };
  });
  const custSel = root.querySelector('#custSel');
  const applyCustType = (c) => {
    if (!c) return;
    setChannel(c.type === 'wholesale' ? 'wholesale' : 'retail', c.name);
  };
  custSel.onchange = () => {
    customerId = custSel.value;
    root.querySelector('#newCustBox').hidden = custSel.value !== '__new';
    if (custSel.value === '__new') {
      const t = root.querySelector('#ncType');
      setChannel(t && t.value === 'wholesale' ? 'wholesale' : 'retail', 'عميل جديد');
    } else if (custSel.value) {
      applyCustType(customerById(custSel.value));
    } else {
      setChannel(channel, '');
    }
  };
  const ncType = root.querySelector('#ncType');
  if (ncType) ncType.onchange = () => setChannel(ncType.value === 'wholesale' ? 'wholesale' : 'retail', 'عميل جديد');
  root.querySelectorAll('#priceSeg button').forEach((b) => {
    b.onclick = () => setChannel(b.dataset.mode, 'تغيير يدوي');
  });

  refresh();

  async function save() {
    if (cart.size === 0) return;
    if (shortageInCart() && !allowShort) { toast('الرصيد مش كفاية — دوس «كمّل» في شاشة البيع', 'err'); return; }
    saveBtn.disabled = true; saveBtn.textContent = 'بيحفظ…';
    try {
      let cName = '', cPhone = '', cid = null;
      if (payment === 'credit') {
        if (customerId === '__new') {
          cName = root.querySelector('#ncName').value.trim();
          cPhone = root.querySelector('#ncPhone').value.trim();
          if (!cName) { toast('اكتب اسم العميل', 'err'); saveBtn.disabled = false; saveBtn.textContent = 'حفظ البيعة'; return; }
          const cType = root.querySelector('#ncType') ? root.querySelector('#ncType').value : 'retail';
          cid = await add('customers', { name: cName, phone: cPhone, type: cType, active: true, createdAt: new Date().toISOString() });
        } else if (customerId) {
          const c = customerById(customerId);
          cid = customerId;
          cName = c ? c.name : ''; cPhone = c ? (c.phone || '') : '';
        } else { toast('اختار العميل للآجل', 'err'); saveBtn.disabled = false; saveBtn.textContent = 'حفظ البيعة'; return; }
      }
      m.close();
      await saveSale({
        payment,
        customerId: cid,
        customerName: cName,
        customerPhone: cPhone,
        note: root.querySelector('#noteInp').value.trim(),
        paidAmountInput: root.querySelector('#partialInp') ? root.querySelector('#partialInp').value : 0,
        shipping: shipInp ? shipInp.value : 0,
      }, after);
    } catch (e) {
      console.error(e);
      toast('مشكلة في الحفظ: ' + e.message, 'err');
      saveBtn.disabled = false; saveBtn.textContent = 'حفظ البيعة';
    }
  }
}

export function resetCart() { cart = new Map(); allowShort = false; }
