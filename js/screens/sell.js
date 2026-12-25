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

/* الاختيارات دي بتفضل زي ما هي طول ما إنت في شاشة البيع */
let customerId = '';      // '' = عميل نقدي
let pendingNew = null;    // عميل جديد لسه ما اتحفظش: { name, phone, type }
let payment = 'cash';     // cash | credit
let extra = { shipping: '', note: '', partial: '' };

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
const activeCusts = () => (S.customers || []).filter((c) => c.active !== false);
const pickedCustomer = () => (customerId && customerId !== '__new' ? customerById(customerId) : null);
const customerLabel = () => (pendingNew
  ? 'عميل جديد: ' + pendingNew.name
  : (pickedCustomer() ? pickedCustomer().name : 'عميل نقدي'));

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

/* ---------- ستايل الشاشة (شاشة بيع واضحة: عميل ← أصناف ← دفع ← حفظ) ---------- */
const SELL_CSS = `
.sell-cust{background:var(--card);border:1px solid color-mix(in srgb,var(--honey) 30%,var(--line));border-radius:var(--r);
  padding:10px 12px;margin-bottom:10px;box-shadow:var(--shadow-sm)}
.sell-cust.need{border-color:var(--danger);box-shadow:0 0 0 3px color-mix(in srgb,var(--danger) 16%,transparent)}
.sell-cust-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.sell-step{width:22px;height:22px;border-radius:7px;background:var(--honey);color:#fff;font-weight:900;font-size:13px;
  display:grid;place-items:center;flex:0 0 auto;font-variant-numeric:tabular-nums}
.sell-cust-t{font-weight:800;font-size:15.5px;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sell-newcust{border:1px solid var(--honey-3);background:var(--honey-soft);color:var(--honey);font-weight:800;
  font-size:13px;border-radius:10px;padding:5px 10px;cursor:pointer;font-family:inherit;white-space:nowrap}
.sell-newcust:active{transform:scale(.96)}
.sell-cust-sel{min-height:50px;font-weight:800;font-size:16px}
.sell-price{display:flex;align-items:center;gap:8px;margin-top:8px}
.sell-price-l{font-size:12.5px;font-weight:800;color:var(--muted);white-space:nowrap}
.sell-price .seg{flex:1}
.sell-price .seg button{min-height:38px;font-size:13.5px}
.sell-items-h{display:flex;align-items:center;gap:8px;margin:12px 2px 8px;font-weight:800;font-size:15.5px}
.sell-items-c{margin-inline-start:auto;font-size:12px;font-weight:800;color:var(--muted)}
.sell-bar{position:fixed;left:0;right:0;bottom:calc(var(--nav-h) + 2px);z-index:35;
  background:color-mix(in srgb,var(--card) 97%,var(--honey-soft));
  border-top:1px solid color-mix(in srgb,var(--honey) 30%,var(--line));
  box-shadow:0 -8px 24px rgba(40,28,10,.10);padding:8px 14px}
.sell-bar-in{max-width:900px;margin:0 auto}
.sell-sum{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;background:none;border:0;
  padding:0 2px 4px;font-family:inherit;font-size:12.5px;font-weight:700;color:var(--ink-2);cursor:pointer;text-align:right}
.sell-sum span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sell-sum b{font-size:20px;color:var(--ink);font-variant-numeric:tabular-nums;letter-spacing:-.4px}
.sell-payrow{display:flex;align-items:center;gap:8px;margin-bottom:5px}
.sell-pay{flex:1}
.sell-pay button{min-height:42px;font-size:15.5px;font-weight:900}
.sell-save{min-height:52px;height:52px;padding:0 14px;font-size:17px;border-radius:14px}
.sell-payhint{font-size:12px;font-weight:800;color:var(--muted);margin:0 2px 5px;line-height:1.4}
.sell-payhint:empty{display:none}
.sell-payhint.err{color:var(--danger)}
.sell-short{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;
  background:var(--danger-soft);color:#8A2A20;border:1px solid color-mix(in srgb,var(--danger) 30%,var(--line));
  border-radius:12px;padding:6px 10px;font-size:12px;font-weight:800;line-height:1.5}
.sell-short.ok{background:var(--ok-soft);color:#1B5C3D;border-color:color-mix(in srgb,var(--ok) 30%,var(--line))}
.sell-deed{background:var(--card-2);border:1px solid var(--line);border-radius:12px;padding:8px 10px;margin-bottom:10px;
  font-size:13px;font-weight:800;color:var(--ink-2)}
.sell-deed b{color:var(--ink)}
@media(min-width:900px){
  .sell-bar{right:236px;bottom:0}
  .sell-bar-in{max-width:1060px}
}
`;

function ensureStyles() {
  if (document.getElementById('sellStyles')) return;
  const st = document.createElement('style');
  st.id = 'sellStyles';
  st.textContent = SELL_CSS;
  document.head.appendChild(st);
}

/* تلميح الدفع: بيوضح الكاش/الآجل والعميل اللي هيتسجل عليه */
function syncPay(el) {
  const seg = el.querySelector('#paySeg');
  if (seg) seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.pay === payment));
  const hint = el.querySelector('#payHint');
  const card = el.querySelector('#custCard');
  const needCust = payment === 'credit' && !customerId;
  if (card) card.classList.toggle('need', needCust);
  if (hint) {
    hint.classList.toggle('err', needCust);
    hint.textContent = needCust
      ? 'الآجل بيتسجل على عميل — اختار العميل من فوق'
      : (payment === 'credit' ? 'آجل على: ' + customerLabel() : 'كاش — ' + customerLabel());
  }
}

function openNewCustomer(el) {
  const m = modal({
    title: 'عميل جديد',
    body: `
      <label class="field"><span>اسم العميل</span><input class="input" id="ncName" placeholder="الاسم" value="${esc(pendingNew ? pendingNew.name : '')}" /></label>
      <label class="field"><span>الموبايل</span><input class="input" id="ncPhone" inputmode="tel" placeholder="01…" value="${esc(pendingNew ? pendingNew.phone : '')}" /></label>
      <label class="field"><span>نوع العميل</span>
        <select class="input" id="ncType">
          <option value="retail">قطاعي</option>
          <option value="wholesale">جملة</option>
        </select>
      </label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost', onClick: () => { render(el); } },
      {
        label: 'تمام', cls: 'btn-primary', onClick: () => {
          const name = m.el.querySelector('#ncName').value.trim();
          if (!name) { toast('اكتب اسم العميل', 'err'); return false; }
          const phone = m.el.querySelector('#ncPhone').value.trim();
          const type = m.el.querySelector('#ncType').value === 'wholesale' ? 'wholesale' : 'retail';
          pendingNew = { name, phone, type };
          customerId = '__new';
          channel = type;
          vibrate(10);
          render(el);
        }
      },
    ],
  });
  setTimeout(() => { const i = m.el.querySelector('#ncName'); if (i) i.focus(); }, 80);
}

export function render(el) {
  ensureStyles();
  setDirty(() => cart.size > 0, () => { cart = new Map(); });
  if (!warehouseId) warehouseId = mainWarehouse().id;
  const allItems = activeItems();
  const items = allItems.filter((i) => !search || i.name.includes(search) || (i.type || '').includes(search));
  const whs = activeWarehouses();
  const short = shortageInCart();
  const custs = activeCusts();
  /* لو العميل اللي مختاره اتشال من العملاء نرجع لعميل نقدي */
  if (customerId && customerId !== '__new' && !customerById(customerId)) { customerId = ''; pendingNew = null; }

  el.innerHTML = `
    <div class="sell-cust" id="custCard">
      <div class="sell-cust-h">
        <span class="sell-step">1</span>
        <span class="sell-cust-t">البيع لمين؟</span>
        <button type="button" class="sell-newcust" id="newCustBtn">+ عميل جديد</button>
      </div>
      <select class="input sell-cust-sel" id="custSel" aria-label="العميل">
        <option value="" ${!customerId ? 'selected' : ''}>عميل نقدي (من غير اسم)</option>
        ${custs.map((c) => `<option value="${c.id}" ${c.id === customerId ? 'selected' : ''}>${esc(c.name)}${c.phone ? ' — ' + esc(c.phone) : ''}</option>`).join('')}
        ${pendingNew ? `<option value="__new" selected>عميل جديد: ${esc(pendingNew.name)}</option>` : ''}
      </select>
      <div class="sell-price">
        <span class="sell-price-l">السعر</span>
        <div class="seg" id="chSeg">
          <button type="button" data-ch="retail" class="${channel === 'retail' ? 'on' : ''}">قطاعي</button>
          <button type="button" data-ch="wholesale" class="${channel === 'wholesale' ? 'on' : ''}">جملة</button>
        </div>
      </div>
    </div>
    ${whs.length > 1 ? `
      <label class="field"><span style="font-size:13px">المخزن</span>
        <select class="input" id="whSel" style="min-height:48px">
          ${whs.map((w) => `<option value="${w.id}" ${w.id === warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select>
      </label>` : ''}
    <div class="sell-items-h">
      <span class="sell-step">2</span>
      <span>الأصناف من المخزن</span>
      <span class="sell-items-c">${items.length} صنف</span>
    </div>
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

    <div class="sell-bar" id="sellBar">
      <div class="sell-bar-in">
        ${short ? (allowShort
          ? `<div class="sell-short ok">البيعة هتسجل والرصيد هيبقى بالسالب — تمام</div>`
          : `<div class="sell-short"><span>الرصيد مش كفاية: ${esc(itemTitle(short.item))} — المتاح ${qtyTxt(short.avail)} والمطلوب ${qtyTxt(short.qty)}</span><button class="btn btn-ghost btn-sm" id="allowShortBtn" type="button">كمّل</button></div>`) : ''}
        <button type="button" class="sell-sum" id="sumBtn">
          <span>${cart.size ? (cart.size + (cart.size === 1 ? ' صنف في السلة · تعديل' : ' أصناف في السلة · تعديل')) : 'السلة فاضية — دوس على الأصناف'}</span>
          <b>${EGP(cartTotal())}</b>
        </button>
        <div class="sell-payrow">
          <span class="sell-step">3</span>
          <div class="seg sell-pay" id="paySeg">
            <button type="button" data-pay="cash">كاش</button>
            <button type="button" data-pay="credit">آجل</button>
          </div>
        </div>
        <div class="sell-payhint" id="payHint"></div>
        <button type="button" class="btn btn-primary btn-block sell-save" id="saveBtn" ${cartCount() ? '' : 'disabled'}>${cartCount() ? 'حفظ البيعة' : 'اختار الأصناف الأول'}</button>
      </div>
    </div>
    <div id="sellPad"></div>
  `;

  el.querySelectorAll('#chSeg button').forEach((b) => {
    b.onclick = () => { channel = b.dataset.ch; render(el); };
  });
  const custSel = el.querySelector('#custSel');
  if (custSel) custSel.onchange = () => {
    const v = custSel.value;
    if (v === '__new') { openNewCustomer(el); return; }
    customerId = v;
    pendingNew = null;
    const c = v ? customerById(v) : null;
    if (c && c.type) channel = c.type === 'wholesale' ? 'wholesale' : 'retail';
    render(el);
  };
  const newCustBtn = el.querySelector('#newCustBtn');
  if (newCustBtn) newCustBtn.onclick = () => openNewCustomer(el);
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
  if (sumBtn) sumBtn.onclick = () => openDetails(el);
  el.querySelectorAll('#paySeg button').forEach((b) => {
    b.onclick = () => {
      payment = b.dataset.pay === 'credit' ? 'credit' : 'cash';
      vibrate(10);
      syncPay(el);
    };
  });
  const saveBtn = el.querySelector('#saveBtn');
  if (saveBtn) saveBtn.onclick = () => saveCurrent(el);

  syncPay(el);

  /* مساحة تحت خالص عشان الشريط الثابت ما يغطّيش آخر صنف */
  const bar = el.querySelector('#sellBar');
  const pad = el.querySelector('#sellPad');
  if (bar && pad) pad.style.height = (bar.offsetHeight + 12) + 'px';
}

/* ---------- تفاصيل البيعة: تعديل السلة + شحن + ملاحظة (اختياري) ---------- */
function openDetails(el) {
  const payTxt = payment === 'credit' ? 'آجل' : 'كاش';
  const body = `
    <div class="sell-deed">العميل: <b>${esc(customerLabel())}</b> · الدفع: <b>${payTxt}</b></div>
    <div id="linesBox"></div>
    <div id="emptyCart" hidden>
      <div class="empty" style="padding:16px 8px">السلة فاضية — اقفل وضيف أصناف من شاشة البيع</div>
    </div>
    <div class="cart-line" id="totalLine" style="border-top:2px solid var(--line);margin-top:4px">
      <span class="nm" style="font-size:17px">الإجمالي</span>
      <span class="end" id="totalVal" style="font-size:22px">0 ج</span>
    </div>
    <button class="btn btn-ghost btn-block" id="clearCart" style="margin:10px 0 2px">${icon('trash', 'ic-sm')} مسح كل السلة</button>
    <label class="field"><span>نقل / شحن (اختياري)</span>
      <input class="input" id="shipInp" inputmode="decimal" placeholder="0" value="${esc(extra.shipping)}" />
    </label>
    ${payment === 'credit' ? `<label class="field"><span>دفعة الآن (اختياري)</span>
      <input class="input" id="partialInp" inputmode="decimal" placeholder="0" value="${esc(extra.partial)}" />
    </label>` : ''}
    <label class="field"><span>ملاحظة (اختياري)</span>
      <input class="input" id="noteInp" placeholder="أي ملاحظة" value="${esc(extra.note)}" />
    </label>
  `;

  const m = modal({
    title: 'تفاصيل البيعة',
    body,
    actions: [
      { label: 'رجوع', cls: 'btn-ghost', onClick: () => { render(el); } },
    ],
  });

  const root = m.el;

  function setQty(id, next) {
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
    extra.shipping = shipInp.value;
    const t = cartTotal() + Math.max(0, num(shipInp.value));
    const el2 = root.querySelector('#totalVal');
    if (el2) el2.textContent = EGP(Math.round(t * 100) / 100);
  };
  const partInp = root.querySelector('#partialInp');
  if (partInp) partInp.oninput = () => { extra.partial = partInp.value; };
  const noteInp = root.querySelector('#noteInp');
  if (noteInp) noteInp.oninput = () => { extra.note = noteInp.value; };

  root.querySelector('#clearCart').onclick = async () => {
    if (!(await confirmBox('مسح السلة', 'هتمسح كل الأصناف اللي في السلة. متأكد؟', 'امسح', true))) return;
    cart = new Map();
    refresh();
  };

  refresh();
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

/* حفظ البيعة من الشريط الثابت */
async function saveCurrent(el) {
  if (!cartCount()) return;
  if (payment === 'credit' && !customerId) {
    toast('الآجل بيتسجل على عميل — اختار العميل الأول', 'err');
    const card = el.querySelector('#custCard');
    if (card) {
      card.classList.add('need');
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const cs = el.querySelector('#custSel');
      if (cs) setTimeout(() => cs.focus(), 260);
    }
    return;
  }
  if (shortageInCart() && !allowShort) { toast('الرصيد مش كفاية — دوس «كمّل» الأول', 'err'); return; }
  const btn = el.querySelector('#saveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }
  try {
    let cid = (customerId && customerId !== '__new') ? customerId : null;
    let cName = '';
    let cPhone = '';
    if (pendingNew) {
      cName = pendingNew.name;
      cPhone = pendingNew.phone || '';
      if (payment === 'credit') {
        cid = await add('customers', {
          name: cName, phone: cPhone, type: pendingNew.type || 'retail', active: true, createdAt: new Date().toISOString(),
        });
      }
    } else if (cid) {
      const c = customerById(cid);
      cName = c ? c.name : '';
      cPhone = c ? (c.phone || '') : '';
    }
    await saveSale({
      payment,
      customerId: cid,
      customerName: cName,
      customerPhone: cPhone,
      note: extra.note,
      paidAmountInput: extra.partial,
      shipping: extra.shipping,
    }, () => {
      customerId = '';
      pendingNew = null;
      payment = 'cash';
      extra = { shipping: '', note: '', partial: '' };
      render(el);
    });
  } catch (e) {
    console.error(e);
    toast('مشكلة في الحفظ: ' + e.message, 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'حفظ البيعة'; }
  }
}

export function resetCart() {
  cart = new Map();
  allowShort = false;
  customerId = '';
  pendingNew = null;
  payment = 'cash';
  extra = { shipping: '', note: '', partial: '' };
}
