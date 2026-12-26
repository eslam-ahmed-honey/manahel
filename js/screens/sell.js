// شاشة البيع — فاتورة: بحث فوق، والأصناف بتنزل سطور في الفاتورة، وإجمالي ودفع وحفظ تحت
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, nextInvoiceNumber, customerById, costPerUnitOf, invoiceRemaining } from '../state.js?v=1798158000';
import { setDirty, clearDirty } from '../nav.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, toast, modal, vibrate, uid, dayKey, confirmBox, unitOptionsHtml, resolveUnit } from '../util.js?v=1798158000';
import { showInvoice, printInvoice, whatsappInvoice, collectInvoice } from '../ui.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { logEvent } from '../audit.js?v=1798158000';
import { openScanner } from '../scanner.js?v=1798158000';
import { itemSearch, matchesQuery } from '../itemPick.js?v=1798158000';
import { itemBarcode, normalizeCode } from '../barcode.js?v=1798158000';

let cart = new Map();
/* الكمية اللي بتتكتب في الخانة دلوقتي — بتتسجل على طول عشان ما تضيعش لو الشاشة اتعادت */
let qtyDraft = new Map();
let channel = 'retail';
let warehouseId = null;
let allowShort = false;

/* الاختيارات دي بتفضل زي ما هي طول ما إنت في شاشة البيع */
let customerId = '';      // '' = عميل نقدي
let pendingNew = null;    // عميل جديد لسه ما اتحفظش: { name, phone, type }
let payment = 'cash';     // cash | credit
let extra = { shipping: '', note: '', partial: '' };

const priceOf = (it) => num(channel === 'wholesale' ? it.wholesalePrice : it.retailPrice);
/* الكمية المعتمدة للسطر: اللي في الخانة لو لسه بتتكتب، وإلا اللي في السلة */
const effQty = (id) => (qtyDraft.has(id) ? Math.max(0, num(qtyDraft.get(id))) : (cart.get(id) || 0));
const commitQtyDrafts = () => {
  if (!qtyDraft.size) return;
  for (const [id, raw] of [...qtyDraft.entries()]) {
    const n = Math.round((Number(raw) || 0) * 1000) / 1000;
    if (n <= 0) cart.delete(id); else cart.set(id, n);
  }
  qtyDraft.clear();
};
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
  for (const id of cart.keys()) {
    const q = effQty(id);
    const avail = availOf(id);
    if (q > avail) return { id, qty: q, avail, item: S.items.find((i) => i.id === id) };
  }
  return null;
}

function showShortage(s) {
  modal({
    title: 'الرصيد مش كفاية',
    body: `<p style="margin:0;font-size:16px;line-height:1.7">المتاح <b>${qtyTxt(s.avail)}</b> ${esc(unitOf(s.item))} بس من <b>${esc(itemTitle(s.item))}</b> — إنت طالب ${qtyTxt(s.qty)}.</p>`,
    actions: [
      { label: 'رجوع', cls: 'btn-ghost' },
      { label: 'المخزن', cls: 'btn-primary', onClick: () => { setTimeout(() => { location.hash = '#/stock'; }, 60); } },
    ],
  });
}

const cartTotal = () => [...cart.keys()].reduce((a, id) => a + priceOf(S.items.find((i) => i.id === id) || {}) * effQty(id), 0);
/* إجمالي الوزن بالكيلو في الفاتورة */
const cartWeightKg = () => {
  let kg = 0;
  for (const id of cart.keys()) {
    const it = S.items.find((i) => i.id === id);
    const w = num(it && it.weightKg);
    if (w > 0) kg += effQty(id) * w;
  }
  return Math.round(kg * 1000) / 1000;
};
const shipVal = () => Math.max(0, num(extra.shipping));
const grandTotal = () => Math.round((cartTotal() + shipVal()) * 100) / 100;
/* المبلغ المدفوع دلوقتي في البيعة الآجلة */
const paidNowVal = () => Math.min(Math.max(0, num(extra.partial)), grandTotal());

/* نافذة صنف جديد من جوه البيعة — الصنف يتضاف للمخزن وينزل في الفاتورة */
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
      <div style="font-size:12px;color:var(--muted)">الصنف هيتضاف للمخزن وينزل في الفاتورة على طول.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'ضيف للفاتورة', cls: 'btn-primary', onClick: async () => {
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

/* ---------- ستايل الشاشة ---------- */
const SELL_CSS = `
.sx-top{position:relative;z-index:23;background:var(--bg);padding:2px 0 8px}
.sx-searchrow{display:flex;align-items:center;gap:8px}
.sx-field{position:relative;flex:1;min-width:0}
.sx-field .ic{position:absolute;inset-inline-start:14px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none}
.sx-in{width:100%;height:52px;text-align:start;border-radius:14px;border:1px solid var(--line);background:var(--card);
  font-family:inherit;font-size:16px;font-weight:700;color:var(--ink);padding:0 44px;outline:none;
  box-shadow:var(--shadow-sm)}
.sx-in:focus{border-color:var(--honey);box-shadow:0 0 0 3px color-mix(in srgb,var(--honey) 18%,transparent)}
.sx-in::placeholder{color:var(--muted);font-weight:600;font-size:14.5px}
.sx-ico{width:52px;height:52px;flex:0 0 auto;border-radius:14px;border:1px solid var(--line);background:var(--card);
  display:grid;place-items:center;color:var(--ink-2);box-shadow:var(--shadow-sm);cursor:pointer}
.sx-ico:active{transform:scale(.96)}
.sx-ico.accent{color:var(--honey);border-color:color-mix(in srgb,var(--honey) 32%,var(--line));background:var(--honey-soft)}

/* الفاتورة */
.sx-inv{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow-sm);overflow:hidden}
.sx-inv-h{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line);
  background:var(--card-2);font-size:13px;font-weight:800;color:var(--ink-2)}
.sx-inv-h .n{margin-inline-start:auto;font-size:12px;font-weight:800;color:var(--muted)}
.sx-empty{padding:22px 16px;text-align:center;color:var(--muted);font-size:14px;font-weight:700;line-height:1.7}
.sx-line{padding:10px 12px;border-bottom:1px solid var(--line)}
.sx-line:last-child{border-bottom:0}
.sx-line.top{background:color-mix(in srgb,var(--honey-soft) 55%,var(--card))}
.sx-l1{display:flex;align-items:flex-start;gap:8px}
.sx-nm{flex:1;min-width:0;font-size:15.5px;font-weight:800;line-height:1.3;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sx-tot{font-size:16px;font-weight:900;font-variant-numeric:tabular-nums;letter-spacing:-.3px;white-space:nowrap;min-width:74px;text-align:left}
.sx-del{width:32px;height:32px;flex:0 0 auto;border:0;border-radius:9px;background:transparent;color:var(--muted);
  display:grid;place-items:center;cursor:pointer;margin:-3px -4px 0 0;opacity:.75}
.sx-del:active{background:var(--danger-soft);color:var(--danger)}
.sx-l2{display:flex;align-items:center;gap:8px;margin-top:6px}
.sx-sub{flex:1;min-width:0;font-size:12px;font-weight:700;color:var(--muted);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sx-sub b{color:var(--ink-2)}
.sx-step{display:flex;align-items:center;gap:6px;flex:0 0 auto}
.sx-step button{width:46px;height:46px;border-radius:13px;border:1px solid var(--line);background:var(--card-2);
  color:var(--ink);font-family:inherit;font-size:22px;font-weight:800;line-height:1;display:grid;place-items:center;cursor:pointer}
.sx-step button:active{transform:scale(.94);background:var(--honey-soft);border-color:var(--honey-3)}
.sx-q{width:66px;height:46px;border-radius:13px;border:1px solid var(--line);background:var(--card);
  text-align:center;font-family:inherit;font-size:17px;font-weight:900;color:var(--ink);
  font-variant-numeric:tabular-nums;outline:none}
.sx-q:focus{border-color:var(--honey);box-shadow:0 0 0 3px color-mix(in srgb,var(--honey) 18%,transparent)}

/* الإجمالي */
.sx-sum{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow-sm);
  margin-top:10px;padding:6px 14px}
.sx-sumrow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 0;font-size:13.5px;font-weight:700;color:var(--ink-2)}
.sx-sumrow b{font-variant-numeric:tabular-nums;color:var(--ink)}
.sx-sumrow.big{padding:10px 0;font-size:15px}
.sx-sumrow.big:not(:first-child){border-top:1px solid var(--line);margin-top:2px}
.sx-sumrow.big b{font-size:23px;font-weight:900;letter-spacing:-.5px}
.sx-more{width:100%;border:0;background:none;color:var(--honey);font-family:inherit;font-size:13px;font-weight:800;
  padding:8px 0 10px;text-align:start;cursor:pointer}

/* الإعدادات */
.sx-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow-sm);
  margin-top:10px;padding:4px 12px}
.sx-row{display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--line)}
.sx-row:last-child{border-bottom:0}
.sx-k{width:58px;flex:0 0 auto;font-size:12.5px;font-weight:800;color:var(--muted)}
.sx-row select{flex:1;min-width:0;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--card-2);
  font-family:inherit;font-size:14.5px;font-weight:800;color:var(--ink);padding:0 10px}
.sx-mini{height:40px;flex:0 0 auto;padding:0 12px;border-radius:11px;border:1px solid var(--honey-3);
  background:var(--honey-soft);color:var(--honey);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.sx-row .seg{flex:1}
.sx-row .seg button{min-height:42px;font-size:14px}
.sx-need{color:var(--danger);font-size:12px;font-weight:800;padding:0 0 8px;margin:0}

/* شريط الحفظ */
.sx-bar{position:fixed;left:0;right:0;bottom:calc(var(--nav-h) + 2px);z-index:35;
  background:color-mix(in srgb,var(--card) 97%,var(--honey-soft));
  border-top:1px solid color-mix(in srgb,var(--honey) 26%,var(--line));
  box-shadow:0 -8px 24px rgba(40,28,10,.10);padding:8px 14px}
.sx-bar-in{max-width:900px;margin:0 auto}
.sx-warn{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px;
  background:var(--danger-soft);color:#8A2A20;border:1px solid color-mix(in srgb,var(--danger) 28%,var(--line));
  border-radius:11px;padding:6px 10px;font-size:12px;font-weight:800;line-height:1.5}
.sx-warn.ok{background:var(--ok-soft);color:#1B5C3D;border-color:color-mix(in srgb,var(--ok) 28%,var(--line))}
.sx-bar-row{display:flex;align-items:center;gap:10px}
.sx-bar-tot{flex:1;min-width:0}
.sx-bar-tot span{display:block;font-size:11.5px;font-weight:800;color:var(--muted)}
.sx-bar-tot b{display:block;font-size:22px;font-weight:900;letter-spacing:-.5px;font-variant-numeric:tabular-nums;line-height:1.15}
.sx-save{height:54px;padding:0 26px;border:0;border-radius:15px;font-family:inherit;font-size:17px;font-weight:900;color:#fff;
  background:linear-gradient(160deg,var(--honey-2),var(--honey));
  box-shadow:0 8px 20px color-mix(in srgb,var(--honey) 34%,transparent)}
.sx-save:disabled{opacity:.45;box-shadow:none}
/* الدفعة في البيعة الآجلة — ظاهرة على الشاشة */
.sx-now{padding:11px 12px 13px;border-top:1px solid var(--line);background:var(--card-2)}
.sx-now-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px;font-size:13.5px;font-weight:900;color:var(--ink-2)}
.sx-now-h em{font-style:normal;font-size:11px;font-weight:700;color:var(--muted)}
.sx-now-in{display:flex;align-items:center;gap:7px}
.sx-now-in input{flex:1;min-width:0;height:56px;border:1.5px solid color-mix(in srgb,var(--honey) 30%,var(--line));
  border-radius:13px;background:var(--card);font-family:inherit;font-size:26px;font-weight:900;text-align:center;
  color:var(--ink);font-variant-numeric:tabular-nums;padding:0 8px}
.sx-now-in input:focus{outline:none;border-color:var(--honey)}
.sx-now-in span{font-size:14px;font-weight:900;color:var(--muted)}
.sx-now-rest{margin-top:7px;font-size:14px;font-weight:800;color:var(--ink-2);display:flex;justify-content:space-between;align-items:center}
.sx-now-rest b{font-size:17px;font-weight:900;color:var(--danger);font-variant-numeric:tabular-nums}
.sx-now-rest.zero b{color:var(--ok)}
@media(min-width:900px){
  .sx-bar{right:236px;bottom:0}
  .sx-bar-in{max-width:1060px}
}
`;

function ensureStyles() {
  let st = document.getElementById('sellStyles');
  if (!st) {
    st = document.createElement('style');
    st.id = 'sellStyles';
    document.head.appendChild(st);
  }
  st.textContent = SELL_CSS;
}

/* تلميح الدفع */
function syncPay(el) {
  const seg = el.querySelector('#paySeg');
  if (seg) seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.pay === payment));
  const hint = el.querySelector('#payNeed');
  const needCust = payment === 'credit' && !customerId;
  if (hint) {
    hint.hidden = !needCust;
    hint.textContent = 'الآجل بيتسجل على عميل — اختار العميل';
  }
  const row = el.querySelector('#custRow');
  if (row) row.classList.toggle('need', needCust);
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

/* ---------- الشاشة ---------- */
export function render(el, opts) {
  ensureStyles();
  setDirty(() => cart.size > 0, () => { cart = new Map(); });
  if (!warehouseId) warehouseId = mainWarehouse().id;
  const allItems = activeItems();
  const whs = activeWarehouses();
  const short = shortageInCart();
  const custs = activeCusts();
  if (customerId && customerId !== '__new' && !customerById(customerId)) { customerId = ''; pendingNew = null; }
  const rows = [...cart.entries()].filter(([id]) => S.items.some((i) => i.id === id));

  el.innerHTML = `
    <div class="sx-top">
      <div class="sx-searchrow">
        <div class="sx-field">
          ${icon('box', 'ic-sm')}
          <input class="sx-in" id="search" placeholder="اسم الصنف أو الباركود…" autocomplete="off" enterkeyhint="search" />
          <div class="ipick-box" id="searchBox" hidden></div>
        </div>
        <button class="sx-ico" id="scanBtn" type="button" aria-label="مسح الباركود">${icon('camera')}</button>
        <button class="sx-ico accent" id="newItemSell" type="button" aria-label="صنف جديد">${icon('plus')}</button>
      </div>
    </div>

    <div class="sx-inv" id="invoiceCard">
      <div class="sx-inv-h">
        <span>الفاتورة</span>
        <span class="n">${rows.length ? rows.length + (rows.length === 1 ? ' صنف' : ' أصناف') : ''}</span>
      </div>
      ${rows.length === 0 ? `
        <div class="sx-empty">لسه مفيش أصناف<br><span style="font-size:13px;font-weight:600">اكتب اسم الصنف فوق واختاره من النتائج</span></div>
      ` : rows.map(([id, q]) => {
        const it = S.items.find((i) => i.id === id);
        const price = priceOf(it);
        const avail = availOf(id);
        const qNow = effQty(id);
        const wKg = num(it && it.weightKg);
        const over = qNow > avail;
        return `<div class="sx-line" data-lid="${id}">
          <div class="sx-l1">
            <span class="sx-nm">${esc(itemTitle(it))}</span>
            <span class="sx-tot">${EGP(price * qNow)}</span>
            <button class="sx-del" data-del type="button" aria-label="امسح السطر">${icon('x', 'ic-sm')}</button>
          </div>
          <div class="sx-l2">
            <span class="sx-sub">${esc(unitOf(it))} · <b>${EGP(price)}</b><span class="sx-wt">${wKg > 0 ? ' · ' + qtyTxt(qNow * wKg) + ' كجم' : ''}</span>${over ? ` · <span style="color:var(--danger)">المتاح ${qtyTxt(avail)}</span>` : ''}</span>
            <span class="sx-step">
              <button data-act="minus" type="button" aria-label="أنقص">−</button>
              <input class="sx-q" data-q inputmode="decimal" value="${qtyDraft.has(id) ? esc(qtyDraft.get(id)) : qtyTxt(q)}" aria-label="الكمية" />
              <button data-act="plus" type="button" aria-label="زود">+</button>
            </span>
          </div>
        </div>`;
      }).join('')}
    </div>

    <div class="sx-sum">
      ${cartWeightKg() > 0 ? `<div class="sx-sumrow"><span>الوزن</span><b id="wtVal">${qtyTxt(cartWeightKg())} كجم</b></div>` : ''}
      ${shipVal() > 0 ? `<div class="sx-sumrow"><span>شحن</span><b>${EGP(shipVal())}</b></div>` : ''}
      <div class="sx-sumrow big"><span>الإجمالي</span><b id="grandVal">${EGP(grandTotal())}</b></div>
      <button class="sx-more" id="detailsBtn" type="button">+ شحن أو ملاحظة</button>
    </div>

    <div class="sx-card">
      <div class="sx-row" id="custRow">
        <span class="sx-k">العميل</span>
        <select id="custSel" aria-label="العميل">
          <option value="" ${!customerId ? 'selected' : ''}>عميل نقدي</option>
          ${custs.map((c) => `<option value="${c.id}" ${c.id === customerId ? 'selected' : ''}>${esc(c.name)}${c.phone ? ' — ' + esc(c.phone) : ''}</option>`).join('')}
          ${pendingNew ? `<option value="__new" selected>عميل جديد: ${esc(pendingNew.name)}</option>` : ''}
        </select>
        <button class="sx-mini" id="newCustBtn" type="button">+ جديد</button>
      </div>
      <div class="sx-row">
        <span class="sx-k">السعر</span>
        <div class="seg" id="chSeg">
          <button type="button" data-ch="retail" class="${channel === 'retail' ? 'on' : ''}">قطاعي</button>
          <button type="button" data-ch="wholesale" class="${channel === 'wholesale' ? 'on' : ''}">جملة</button>
        </div>
      </div>
      <div class="sx-row">
        <span class="sx-k">الدفع</span>
        <div class="seg" id="paySeg">
          <button type="button" data-pay="cash">كاش</button>
          <button type="button" data-pay="credit">آجل</button>
        </div>
      </div>
      ${payment === 'credit' ? `
      <div class="sx-now" id="paidNowBox">
        <div class="sx-now-h"><span>دفع كام دلوقتي؟</span><em>اختياري — سيبه صفر لو ما دفعش</em></div>
        <div class="sx-now-in">
          <input id="paidNow" inputmode="decimal" placeholder="0" value="${esc(extra.partial)}" aria-label="المدفوع الآن" />
          <span>ج</span>
        </div>
        <div class="sx-now-rest${grandTotal() - paidNowVal() <= 0.5 ? ' zero' : ''}" id="paidRest">
          <span>الباقي على العميل</span><b>${EGP(grandTotal() - paidNowVal())}</b>
        </div>
      </div>` : ''}
      ${whs.length > 1 ? `
      <div class="sx-row">
        <span class="sx-k">المخزن</span>
        <select id="whSel" aria-label="المخزن">
          ${whs.map((w) => `<option value="${w.id}" ${w.id === warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select>
      </div>` : ''}
      <p class="sx-need" id="payNeed" hidden></p>
    </div>

    <div class="sx-bar" id="sellBar">
      <div class="sx-bar-in">
        ${short ? (allowShort
          ? `<div class="sx-warn ok">البيعة هتسجل والرصيد هيبقى بالسالب — تمام</div>`
          : `<div class="sx-warn"><span>الرصيد مش كفاية: ${esc(itemTitle(short.item))} — المتاح ${qtyTxt(short.avail)} والمطلوب ${qtyTxt(short.qty)}</span><button class="btn btn-ghost btn-sm" id="allowShortBtn" type="button">كمّل</button></div>`) : ''}
        <div class="sx-bar-row">
          <div class="sx-bar-tot"><span>الإجمالي</span><b id="barVal">${EGP(grandTotal())}</b></div>
          <button class="sx-save" id="saveBtn" type="button" ${rows.length ? '' : 'disabled'}>${rows.length ? 'حفظ البيعة' : 'اختار صنف الأول'}</button>
        </div>
      </div>
    </div>
    <div id="sellPad"></div>
  `;

  /* --- البحث --- */
  const s = el.querySelector('#search');
  const sBox = el.querySelector('#searchBox');
  itemSearch({
    input: s,
    box: sBox,
    items: allItems,
    meta: (it) => 'رصيد ' + qtyTxt(stockOf(it.id, warehouseId)) + (it.unitLabel ? ' • ' + it.unitLabel + ' • ' + EGP(priceOf(it)) : ''),
    onPick: (it) => {
      const cur = effQty(it.id);
      qtyDraft.delete(it.id);
      cart.set(it.id, cur + 1);
      vibrate(12);
      toast('اتضاف: ' + it.name, 'ok');
      render(el, { focusSearch: true });
    },
    onNew: () => { const b = el.querySelector('#newItemSell'); if (b) b.click(); },
  });

  /* --- تحديث الأرقام على الشاشة من غير ما الصفحة تتعاد (وإنت بتكتب الكمية) --- */
  const paintTotals = () => {
    el.querySelectorAll('.sx-line').forEach((r) => {
      const rid = r.dataset.lid;
      const it2 = S.items.find((i) => i.id === rid);
      if (!it2) return;
      const q2 = effQty(rid);
      const totEl = r.querySelector('.sx-tot');
      if (totEl) totEl.textContent = EGP(priceOf(it2) * q2);
      const wtEl = r.querySelector('.sx-wt');
      if (wtEl) {
        const w2 = num(it2.weightKg);
        wtEl.textContent = w2 > 0 ? ' · ' + qtyTxt(q2 * w2) + ' كجم' : '';
      }
    });
    const g = grandTotal();
    const gEl = el.querySelector('#grandVal'); if (gEl) gEl.textContent = EGP(g);
    const bEl = el.querySelector('#barVal'); if (bEl) bEl.textContent = EGP(g);
    const wEl = el.querySelector('#wtVal'); if (wEl) wEl.textContent = qtyTxt(cartWeightKg()) + ' كجم';
    const rEl = el.querySelector('#paidRest b'); if (rEl) rEl.textContent = EGP(g - paidNowVal());
  };

  /* --- سطور الفاتورة --- */
  el.querySelectorAll('.sx-line').forEach((row) => {
    const id = row.dataset.lid;
    const setQ = (v) => {
      qtyDraft.delete(id);
      const n = Math.round((Number(v) || 0) * 1000) / 1000;
      if (n <= 0) cart.delete(id); else cart.set(id, n);
      vibrate(8);
      const y = window.scrollY;
      render(el);
      window.scrollTo(0, y);
    };
    row.querySelector('[data-act="plus"]').onclick = () => setQ(effQty(id) + 1);
    row.querySelector('[data-act="minus"]').onclick = () => setQ(effQty(id) - 1);
    const inp = row.querySelector('[data-q]');
    inp.onfocus = () => inp.select();
    /* بتتسجل وهي بتتكتب — مش لما تسيب الخانة — عشان الرقم ما يضيعش */
    inp.oninput = () => { qtyDraft.set(id, inp.value); paintTotals(); };
    /* لما يسيب الخانة: بنسجل الكمية من غير ما نعيد رسم الشاشة —
       إعادة الرسم هنا بتسحب التركيز من الخانة اللي بيدوس عليها بعدها، فالرقم بيتكتب في السطر الغلط */
    inp.onchange = () => {
      const n = Math.round((Number(inp.value) || 0) * 1000) / 1000;
      qtyDraft.delete(id);
      if (n <= 0) { cart.delete(id); vibrate(8); render(el); return; }
      cart.set(id, n);
      paintTotals();
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } };
    row.querySelector('[data-del]').onclick = () => { qtyDraft.delete(id); cart.delete(id); vibrate(10); render(el); };
  });

  /* --- إعدادات --- */
  el.querySelectorAll('#chSeg button').forEach((b) => {
    b.onclick = () => { channel = b.dataset.ch; render(el); };
  });
  el.querySelectorAll('#paySeg button').forEach((b) => {
    b.onclick = () => {
      payment = b.dataset.pay === 'credit' ? 'credit' : 'cash';
      vibrate(10);
      render(el);
      if (payment === 'credit') {
        setTimeout(() => {
          const box = el.querySelector('#paidNowBox');
          if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      }
    };
  });
  const custSel = el.querySelector('#custSel');
  custSel.onchange = () => {
    const v = custSel.value;
    if (v === '__new') { openNewCustomer(el); return; }
    customerId = v;
    pendingNew = null;
    const c = v ? customerById(v) : null;
    if (c && c.type) channel = c.type === 'wholesale' ? 'wholesale' : 'retail';
    render(el);
  };
  el.querySelector('#newCustBtn').onclick = () => openNewCustomer(el);
  const whSel = el.querySelector('#whSel');
  if (whSel) whSel.onchange = () => { warehouseId = whSel.value; render(el); };

  /* --- الدفعة دلوقتي (آجل) --- */
  const nowInp = el.querySelector('#paidNow');
  if (nowInp) {
    const restEl = el.querySelector('#paidRest');
    const upd = () => {
      extra.partial = nowInp.value;
      if (!restEl) return;
      const rest = grandTotal() - paidNowVal();
      restEl.querySelector('b').textContent = EGP(rest);
      restEl.classList.toggle('zero', rest <= 0.5);
    };
    nowInp.oninput = upd;
    nowInp.onfocus = () => nowInp.select();
  }

  /* --- أزرار فوق --- */
  el.querySelector('#newItemSell').onclick = () => newItemModal((newId) => {
    cart.set(newId, cart.get(newId) || 1);
    toast('اتضاف للفاتورة', 'ok');
    render(el, { focusSearch: true });
  });
  el.querySelector('#scanBtn').onclick = () => openScanner((code) => {
    const it = S.items.find((i) => normalizeCode(itemBarcode(i)) === code);
    if (!it) { toast('مفيش صنف بالباركود ده', 'err'); return; }
    const cur = cart.get(it.id) || 0;
    cart.set(it.id, cur + 1);
    vibrate(14);
    toast('اتضاف: ' + it.name, 'ok');
    render(el, { focusSearch: true });
  });
  el.querySelector('#detailsBtn').onclick = () => openDetails(el);
  const allowBtn = el.querySelector('#allowShortBtn');
  if (allowBtn) allowBtn.onclick = () => { allowShort = true; render(el); };
  el.querySelector('#saveBtn').onclick = () => saveCurrent(el);

  syncPay(el);

  /* مساحة تحت عشان الشريط ما يغطّيش آخر حاجة */
  const bar = el.querySelector('#sellBar');
  const pad = el.querySelector('#sellPad');
  if (bar && pad) pad.style.height = (bar.offsetHeight + 14) + 'px';

  if (opts && opts.focusSearch) {
    s.value = '';
    setTimeout(() => { try { s.focus(); } catch (e) {} }, 40);
  }
  if (opts && opts.focusQty) {
    setTimeout(() => {
      const ni = el.querySelector('.sx-line[data-lid="' + opts.focusQty + '"] [data-q]');
      if (ni) { ni.focus(); ni.select(); }
    }, 40);
  }
}

/* ---------- تفاصيل إضافية: شحن / ملاحظة / دفعة ---------- */
function openDetails(el) {
  const body = `
    <div class="sx-deed" style="background:var(--card-2);border:1px solid var(--line);border-radius:12px;padding:8px 10px;margin-bottom:10px;font-size:13px;font-weight:800;color:var(--ink-2)">
      العميل: <b>${esc(customerLabel())}</b> · الدفع: <b>${payment === 'credit' ? 'آجل' : 'كاش'}</b> · الأصناف: <b>${cart.size}</b>
    </div>
    <label class="field"><span>نقل / شحن (اختياري)</span>
      <input class="input" id="shipInp" inputmode="decimal" placeholder="0" value="${esc(extra.shipping)}" />
    </label>

    <label class="field"><span>ملاحظة (اختياري)</span>
      <input class="input" id="noteInp" placeholder="أي ملاحظة" value="${esc(extra.note)}" />
    </label>
    <button class="btn btn-ghost btn-block" id="clearCart" style="margin:6px 0 2px">${icon('trash', 'ic-sm')} مسح كل الفاتورة</button>
  `;
  const m = modal({
    title: 'تفاصيل البيعة',
    body,
    actions: [{ label: 'تمام', cls: 'btn-primary', onClick: () => { render(el); } }],
  });
  const root = m.el;
  root.querySelector('#shipInp').oninput = (e) => { extra.shipping = e.target.value; };
  root.querySelector('#noteInp').oninput = (e) => { extra.note = e.target.value; };
  root.querySelector('#clearCart').onclick = async () => {
    if (!(await confirmBox('مسح الفاتورة', 'هتمسح كل الأصناف اللي في الفاتورة. متأكد؟', 'امسح', true))) return;
    cart = new Map();
    qtyDraft = new Map();
    extra = { shipping: '', note: '', partial: '' };
    m.close();
    render(el);
  };
}

async function saveSale({ payment, customerId, customerName, customerPhone, note, paidAmountInput, shipping }, after) {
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
  vibrate(28);
  after && after();
  if (inv.payment === 'credit' && invoiceRemaining(inv) > 0.5) askCollect(inv);
  else { toast('تم الحفظ', 'ok'); showInvoice(inv); }
  return inv;
}

/* بعد الحفظ: فاضل مبلغ على العميل — تحصيل بضغطة */
function askCollect(inv) {
  const rest = invoiceRemaining(inv);
  const m = modal({
    title: 'تم الحفظ',
    body: `<p style="margin:0 0 4px;font-size:17px;line-height:1.8">فاضل <b style="color:var(--danger)">${EGP(rest)}</b> على <b>${esc(inv.customerName || 'العميل')}</b>.</p>
      <p style="margin:0;font-size:14px;color:var(--muted)">تحصّلهم دلوقتي؟</p>`,
    actions: [
      { label: 'بعدين', cls: 'btn-ghost' },
      { label: 'تحصيل', cls: 'btn-ok', onClick: () => { setTimeout(() => { collectInvoice(inv, () => {}); }, 120); } },
    ],
  });
  return m;
}

/* حفظ البيعة من الشريط الثابت */
async function saveCurrent(el) {
  commitQtyDrafts();
  if (!cartCount()) return;
  if (payment === 'credit' && !customerId) {
    toast('الآجل بيتسجل على عميل — اختار العميل الأول', 'err');
    const row = el.querySelector('#custRow');
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const cs = el.querySelector('#custSel');
      if (cs) setTimeout(() => cs.focus(), 260);
    }
    return;
  }
  if (shortageInCart() && !allowShort) {
    render(el);
    toast('الرصيد مش كفاية — دوس «كمّل» الأول', 'err');
    return;
  }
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
      render(el, { focusSearch: true });
    });
  } catch (e) {
    console.error(e);
    toast('مشكلة في الحفظ: ' + e.message, 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'حفظ البيعة'; }
  }
}

export function resetCart() {
  cart = new Map();
  qtyDraft = new Map();
  allowShort = false;
  customerId = '';
  pendingNew = null;
  payment = 'cash';
  extra = { shipping: '', note: '', partial: '' };
}
