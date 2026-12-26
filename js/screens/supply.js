// توريد من مورد — شاشة واحدة: المورد، الأصناف بكمية وسعر شراء، وتحفظ فاتورة شراء حقيقية
// البضاعة تدخل المخزن على طول، والتكلفة بتتحدّث بالمتوسط، والمستحق بيتسجل على المورد.
import { S, activeItems, activeWarehouses, mainWarehouse, stockOf, supplierById, itemById, costPerUnitOf, nextPurchaseNumber } from '../state.js?v=1798158000';
import { setDirty, clearDirty } from '../nav.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, toast, modal, vibrate, uid } from '../util.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { logEvent } from '../audit.js?v=1798158000';
import { itemSearch } from '../itemPick.js?v=1798158000';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

let supplierId = '';
let payment = 'cash';
let paid = '';
let note = '';
let cart = new Map(); // itemId -> { qty, cost }

const activeSups = () => (S.suppliers || []).filter((s) => s.active !== false);
const supLabel = () => {
  const s = supplierId ? supplierById(supplierId) : null;
  return s ? s.name : 'اختار المورد';
};
const linesOf = () => [...cart.entries()].map(([id, v]) => {
  const it = itemById(id) || {};
  return { itemId: id, name: it.name || '', qty: r3(v.qty), cost: r2(v.cost), total: r2(v.qty * v.cost), unitLabel: it.unitLabel || '', weightKg: num(it.weightKg) };
});
const subtotalOf = () => r2(linesOf().reduce((a, l) => a + l.total, 0));
/* تنبيه: سعر الشراء بقى أعلى من سعر البيع المسجل للصنف */
const priceWarnOf = (itemId, cost) => {
  const it = itemById(itemId);
  const c = num(cost);
  if (!it || !(c > 0)) return '';
  const ret = num(it.retailPrice);
  const wh = num(it.wholesalePrice);
  if (ret > 0 && c >= ret) return `<span class="sp-warn">⚠ أعلى من سعر البيع (${EGP(ret)})</span>`;
  if (wh > 0 && c > wh) return `<span class="sp-warn soft">أعلى من سعر الجملة (${EGP(wh)})</span>`;
  return '';
};
const paidVal = () => Math.min(Math.max(0, num(paid)), subtotalOf());
const restOf = () => r2(Math.max(0, subtotalOf() - (payment === 'cash' ? subtotalOf() : paidVal())));

const CSS = `
.sp-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.sp-title{font-size:18px;font-weight:900;color:var(--ink);line-height:1.2}
.sp-title span{display:block;font-size:11.5px;font-weight:700;color:var(--muted);margin-top:2px}
.sp-x{width:38px;height:38px;border-radius:12px;border:1px solid var(--line);background:var(--card);display:grid;place-items:center;color:var(--ink-2)}
.sp-card{background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow-sm)}
.sp-row{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}
.sp-row:last-child{border-bottom:0}
.sp-k{font-size:13px;font-weight:800;color:var(--ink-2);white-space:nowrap}
.sp-sel{flex:1;min-width:0;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--card-2);font-family:inherit;font-size:14px;font-weight:800;color:var(--ink);padding:0 10px}
.sp-mini{height:44px;padding:0 12px;border-radius:12px;border:1px solid color-mix(in srgb,var(--honey) 40%,var(--line));background:var(--honey-soft);color:#8A5A00;font-family:inherit;font-weight:900;font-size:13px}
.sp-search{position:relative;margin:10px 0}
.sp-search input{width:100%;height:46px;border-radius:13px;border:1px solid var(--line);background:var(--card);font-family:inherit;font-size:14px;font-weight:700;color:var(--ink);padding:0 40px 0 12px}
.sp-search input:focus{outline:none;border-color:var(--honey)}
.sp-search .ic{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted);display:grid;place-items:center}
.sp-ln{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}
.sp-ln:last-child{border-bottom:0}
.sp-nm{flex:1;min-width:0;font-size:13.5px;font-weight:900;color:var(--ink);line-height:1.35}
.sp-nm b{display:block;font-size:11.5px;font-weight:700;color:var(--muted);margin-top:3px}
.sp-nm .cost{display:flex;align-items:center;gap:4px;margin-top:4px;white-space:nowrap}
.sp-nm .cost .lb{font-size:11px;font-weight:800;color:var(--muted);white-space:nowrap}
.sp-nm .cost input{width:66px;height:28px;border:1px solid var(--line);border-radius:8px;background:var(--card-2);font-family:inherit;font-size:13px;font-weight:900;text-align:center;color:var(--ink)}
.sp-step{display:flex;align-items:center;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--card-2);flex:0 0 auto}
.sp-step button{width:34px;height:36px;border:0;background:none;font-size:18px;font-weight:900;color:var(--ink-2);font-family:inherit;line-height:1}
.sp-step input{width:40px;height:36px;border:0;background:none;font-family:inherit;font-size:15px;font-weight:900;text-align:center;color:var(--ink)}
.sp-tot{min-width:62px;text-align:left;font-size:14px;font-weight:900;color:var(--ink)}
.sp-del{width:28px;height:28px;border:0;background:none;color:var(--muted);display:grid;place-items:center;flex:0 0 auto}
.sp-empty{text-align:center;padding:18px 10px;color:var(--muted);font-size:13px;font-weight:700}
.sp-note{display:flex;gap:8px;align-items:flex-start;background:color-mix(in srgb,var(--ok) 8%,var(--card));border:1px solid color-mix(in srgb,var(--ok) 25%,var(--line));border-radius:12px;padding:9px 11px;font-size:12px;font-weight:800;color:#1B5C3D;margin:10px 0}
.sp-totals{padding:10px 12px}
.sp-warn{display:inline-block;margin-top:4px;font-size:11.5px;font-weight:800;color:#C0392B;background:var(--danger-soft);border-radius:8px;padding:2px 7px}
.sp-warn.soft{color:#8A5406;background:var(--amber-soft)}
.sp-tr{display:flex;justify-content:space-between;align-items:center;font-size:13.5px;font-weight:800;color:var(--ink-2);padding:4px 0}
.sp-tr.big{font-size:15px;color:var(--ink)}
.sp-tr.big b{font-size:20px;font-weight:900}
.sp-tr.rest b{color:var(--danger);font-size:17px;font-weight:900}
.sp-seg{display:flex;gap:6px;padding:0 12px 12px}
.sp-seg button{flex:1;height:42px;border-radius:11px;border:1px solid var(--line);background:var(--card-2);font-family:inherit;font-size:14px;font-weight:900;color:var(--ink-2)}
.sp-seg button.on{background:var(--card);border-color:color-mix(in srgb,var(--honey) 45%,var(--line));color:var(--ink);box-shadow:var(--shadow-sm)}
.sp-paid{display:flex;align-items:center;gap:8px;padding:0 12px 12px}
.sp-paid input{flex:1;min-width:0;height:48px;border-radius:12px;border:1.5px solid color-mix(in srgb,var(--honey) 35%,var(--line));background:var(--card);font-family:inherit;font-size:20px;font-weight:900;text-align:center;color:var(--ink)}
.sp-bar{position:fixed;right:0;left:0;bottom:calc(var(--nav-h) + 2px);z-index:35;background:color-mix(in srgb,var(--card) 97%,var(--honey-soft));border-top:1px solid color-mix(in srgb,var(--honey) 26%,var(--line));box-shadow:0 -8px 24px rgba(40,28,10,.10);padding:8px 14px}
.sp-bar-in{max-width:900px;margin:0 auto;display:flex;align-items:center;gap:10px}
.sp-bar .t{flex:1;min-width:0}
.sp-bar .t span{display:block;font-size:11.5px;font-weight:800;color:var(--muted)}
.sp-bar .t b{display:block;font-size:21px;font-weight:900;letter-spacing:-.4px}
.sp-save{height:52px;padding:0 20px;border:0;border-radius:14px;font-family:inherit;font-size:16px;font-weight:900;color:#fff;
  background:linear-gradient(160deg,var(--honey-2),var(--honey));box-shadow:0 8px 20px color-mix(in srgb,var(--honey) 34%,transparent)}
.sp-save:disabled{opacity:.45;box-shadow:none}
@media(min-width:900px){.sp-bar{right:236px;bottom:0}.sp-bar-in{max-width:1060px}}
`;

function ensureStyles() {
  let st = document.getElementById('supplyStyles');
  if (!st) { st = document.createElement('style'); st.id = 'supplyStyles'; document.head.appendChild(st); }
  st.textContent = CSS;
}

export function resetSupply() {
  supplierId = ''; payment = 'cash'; paid = ''; note = ''; cart = new Map();
}

export function render(el, opts) {
  ensureStyles();
  const sups = activeSups();
  const items = activeItems();
  const lines = linesOf();
  const total = subtotalOf();

  el.innerHTML = `
    <div class="sp-top">
      <div class="sp-title">توريد من مورد<span>البضاعة تدخل المخزن على طول</span></div>
      <div style="display:flex;gap:6px;align-items:center">
        <button class="sp-mini" id="spArchive" type="button" style="height:38px">الأرشيف</button>
        <button class="sp-x" id="spBack" type="button" aria-label="رجوع">${icon('x', 'ic-sm')}</button>
      </div>
    </div>

    <div class="sp-card">
      <div class="sp-row">
        <span class="sp-k">المورد</span>
        <select class="sp-sel" id="spSup">
          <option value="">اختار المورد…</option>
          ${sups.map((s) => `<option value="${s.id}" ${s.id === supplierId ? 'selected' : ''}>${esc(s.name)}${s.phone ? ' — ' + esc(s.phone) : ''}</option>`).join('')}
        </select>
        <button class="sp-mini" id="spNewSup" type="button">+ جديد</button>
      </div>
    </div>

    <div class="sp-search">
      <input id="spQ" placeholder="اكتب اسم الصنف أو الباركود…" autocomplete="off" />
      <span class="ic">${icon('sell', 'ic-sm')}</span>
    </div>

    <div class="sp-card" id="spLines">
      ${lines.length ? lines.map((l) => `
        <div class="sp-ln" data-lid="${l.itemId}">
          <span class="sp-nm">${esc(String(l.name).split('—')[0].trim())}
            <b>${esc(l.unitLabel)} • المتاح ${qtyTxt(stockOf(l.itemId, mainWarehouse().id))}</b>
            <span class="cost"><span class="lb">شراء</span>
              <input data-cost inputmode="decimal" value="${l.cost}" aria-label="سعر الشراء" /></span>
            ${priceWarnOf(l.itemId, l.cost)}
          </span>
          <span class="sp-step">
            <button data-act="minus" type="button" aria-label="أنقص">−</button>
            <input data-q inputmode="decimal" value="${qtyTxt(l.qty)}" aria-label="الكمية" />
            <button data-act="plus" type="button" aria-label="زود">+</button>
          </span>
          <span class="sp-tot">${EGP(l.total)}</span>
          <button class="sp-del" data-del type="button" aria-label="امسح">${icon('x', 'ic-sm')}</button>
        </div>`).join('') : `<div class="sp-empty">لسه مفيش أصناف — اكتب اسم الصنف فوق واختاره</div>`}
    </div>

    ${lines.length ? `<div class="sp-note">${icon('check', 'ic-sm')} هيتسجل: ${lines.length} صنف يدخل المخزن، حركة «شراء» لكل صنف، وتكلفة الأصناف تتحدّث بالمتوسط، والمستحق على المورد.</div>` : ''}

    <div class="sp-card">
      <div class="sp-totals">
        <div class="sp-tr"><span>عدد الأصناف</span><b>${lines.length}</b></div>
        <div class="sp-tr big"><span>إجمالي التوريد</span><b>${EGP(total)}</b></div>
        <div class="sp-tr rest"><span>الباقي للمورد</span><b>${EGP(restOf())}</b></div>
      </div>
      <div class="sp-seg" id="spPay">
        <button type="button" data-pay="cash" class="${payment === 'cash' ? 'on' : ''}">دفع كاش</button>
        <button type="button" data-pay="credit" class="${payment === 'credit' ? 'on' : ''}">آجل</button>
      </div>
      ${payment === 'credit' ? `<div class="sp-paid">
        <span class="sp-k">دفعت كام دلوقتي؟</span>
        <input id="spPaid" inputmode="decimal" value="${esc(paid)}" placeholder="0" aria-label="المدفوع الآن" />
        <span class="sp-k">ج</span>
      </div>` : ''}
    </div>

    <div class="sp-bar">
      <div class="sp-bar-in">
        <div class="t"><span>إجمالي التوريد</span><b>${EGP(total)}</b></div>
        <button class="sp-save" id="spSave" type="button" ${lines.length ? '' : 'disabled'}>${lines.length ? 'حفظ التوريد — دخل المخزن' : 'اختار صنف الأول'}</button>
      </div>
    </div>
    <div id="spPad" style="height:90px"></div>
  `;

  const back = el.querySelector('#spBack');
  if (back) back.onclick = () => { location.hash = '#/stock'; };
  const arch = el.querySelector('#spArchive');
  if (arch) arch.onclick = () => { location.hash = '#/bills'; };

  const supSel = el.querySelector('#spSup');
  supSel.onchange = () => { supplierId = supSel.value; render(el); };
  el.querySelector('#spNewSup').onclick = () => newSupplierModal(() => render(el));

  itemSearch({
    input: el.querySelector('#spQ'),
    box: (() => {
      const b = document.createElement('div');
      b.className = 'ipick-box';
      b.id = 'spQBox';
      b.hidden = true;
      el.querySelector('.sp-search').appendChild(b);
      return b;
    })(),
    items,
    meta: (it) => 'المتاح ' + qtyTxt(stockOf(it.id, mainWarehouse().id)) + (it.unitLabel ? ' • ' + it.unitLabel : '') + ' • شراء ' + EGP(costPerUnitOf(it) || 0),
    onPick: (it) => {
      const cur = cart.get(it.id);
      if (cur) cur.qty = r3(cur.qty + 1);
      else cart.set(it.id, { qty: 1, cost: r2(costPerUnitOf(it) || 0) });
      vibrate(12);
      render(el, { focusSearch: true });
    },
  });

  el.querySelectorAll('.sp-ln').forEach((row) => {
    const id = row.dataset.lid;
    const v = cart.get(id);
    if (!v) return;
    const setQ = (n, keep) => {
      const q = r3(Number(n) || 0);
      if (q <= 0) cart.delete(id); else v.qty = q;
      vibrate(8);
      const y = window.scrollY;
      render(el, keep ? { focusQty: id } : null);
      window.scrollTo(0, y);
    };
    row.querySelector('[data-act="plus"]').onclick = () => setQ(v.qty + 1);
    row.querySelector('[data-act="minus"]').onclick = () => setQ(v.qty - 1);
    const qInp = row.querySelector('[data-q]');
    qInp.onfocus = () => qInp.select();
    qInp.onchange = () => setQ(num(qInp.value), true);
    qInp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); qInp.blur(); } };
    const cInp = row.querySelector('[data-cost]');
    cInp.onfocus = () => cInp.select();
    cInp.onchange = () => {
      v.cost = r2(num(cInp.value));
      const y = window.scrollY;
      render(el);
      window.scrollTo(0, y);
    };
    row.querySelector('[data-del]').onclick = () => { cart.delete(id); render(el); };
  });

  el.querySelectorAll('#spPay button').forEach((b) => {
    b.onclick = () => { payment = b.dataset.pay === 'credit' ? 'credit' : 'cash'; render(el); };
  });
  const paidInp = el.querySelector('#spPaid');
  if (paidInp) {
    paidInp.oninput = () => {
      paid = paidInp.value;
      const rest = el.querySelector('.sp-tr.rest b');
      if (rest) rest.textContent = EGP(restOf());
    };
    paidInp.onfocus = () => paidInp.select();
  }
  el.querySelector('#spSave').onclick = () => saveSupply(el);

  const bar = el.querySelector('.sp-bar');
  const pad = el.querySelector('#spPad');
  if (bar && pad) pad.style.height = (bar.offsetHeight + 16) + 'px';

  if (opts && opts.focusSearch) {
    const s = el.querySelector('#spQ');
    if (s) { s.value = ''; setTimeout(() => { try { s.focus(); } catch (e) {} }, 40); }
  }
  if (opts && opts.focusQty) {
    setTimeout(() => {
      const ni = el.querySelector('.sp-ln[data-lid="' + opts.focusQty + '"] [data-q]');
      if (ni) { ni.focus(); ni.select(); }
    }, 40);
  }
}

function newSupplierModal(after) {
  const m = modal({
    title: 'مورد جديد',
    body: `
      <label class="field"><span>اسم المورد</span><input class="input" id="nsName" placeholder="الاسم" /></label>
      <label class="field"><span>الموبايل (اختياري)</span><input class="input" id="nsPhone" inputmode="tel" placeholder="01…" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'تمام', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#nsName').value.trim();
          if (!name) { toast('اكتب اسم المورد', 'err'); return false; }
          const id = await add('suppliers', {
            name, phone: m.el.querySelector('#nsPhone').value.trim(), active: true, createdAt: new Date().toISOString(),
          });
          supplierId = id;
          logEvent('supplier_new', name, '');
          toast('اتضاف المورد', 'ok');
          after && after();
        },
      },
    ],
  });
  return m;
}

async function saveSupply(el) {
  if (!supplierId) { toast('اختار المورد الأول', 'err'); return; }
  const lines = linesOf().filter((l) => l.qty > 0);
  if (!lines.length) { toast('ضيف صنف واحد على الأقل', 'err'); return; }
  if (lines.some((l) => l.cost <= 0)) { toast('اكتب سعر الشراء لكل صنف', 'err'); return; }

  const btn = el.querySelector('#spSave');
  if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }

  const sup = supplierById(supplierId);
  const subtotal = r2(lines.reduce((a, l) => a + l.total, 0));
  const total = subtotal;
  const paidAmount = payment === 'cash' ? total : Math.min(total, paidVal());
  const warehouseId = mainWarehouse().id;
  const id = uid('pur');
  const now = new Date().toISOString(); // تاريخ الجهاز النهارده — تلقائي
  const number = nextPurchaseNumber();
  const before = lines.map((l) => ({ itemId: l.itemId, qty: stockOf(l.itemId, warehouseId), oldCost: costPerUnitOf(itemById(l.itemId)) }));

  try {
    await add('purchases', {
      id,
      number,
      date: now,
      supplierId,
      supplierName: sup ? sup.name : '',
      lines,
      subtotal,
      discount: 0,
      total,
      payment: payment === 'credit' ? 'credit' : 'cash',
      paidAmount,
      warehouseId,
      note: (note || '').trim(),
      supplierInvNo: '',
      supplierInvDate: '',
      createdAt: now,
    });
    for (const l of lines) {
      await add('movements', {
        id: 'mvp-' + id + '-' + l.itemId,
        itemId: l.itemId,
        warehouseId,
        dir: 'in',
        reason: 'purchase',
        qty: l.qty,
        unitCost: l.cost,
        date: now,
        refType: 'purchase',
        refId: id,
        note: 'شراء',
      });
    }
    for (const l of lines) {
      const b = before.find((x) => x.itemId === l.itemId);
      const it = itemById(l.itemId);
      if (!it) continue;
      const oldQty = b && b.qty > 0 ? b.qty : 0;
      const oldCost = b && b.oldCost !== null && b.oldCost !== undefined ? b.oldCost : l.cost;
      const newCost = oldQty > 0 ? (oldQty * oldCost + l.qty * l.cost) / (oldQty + l.qty) : l.cost;
      const patch = { costPerUnit: r2(newCost) };
      const w = num(it.weightKg);
      if (w > 0) patch.costPerKg = r2(newCost / w);
      await update('items', it.id, patch);
    }
    const restAfter = r2(Math.max(0, total - paidAmount));
    logEvent('purchase_new', number, (sup ? sup.name : '') + ' — ' + total + ' ج');
    vibrate(28);
    clearDirty();
    resetSupply();
    render(el);
    modal({
      title: 'تم حفظ التوريد',
      body: `<p style="margin:0 0 6px;font-size:16px;line-height:1.8">اتسجل التوريد <b>${esc(number)}</b> — البضاعة دخلت المخزن.</p>
        <p style="margin:0;font-size:13.5px;color:var(--muted)">${esc(sup ? sup.name : '')} • ${EGP(total)}${restAfter > 0.5 ? ' • باقي ' + EGP(restAfter) : ' • مدفوعة'}</p>`,
      actions: [
        { label: 'المخزن', cls: 'btn-ghost', onClick: () => { location.hash = '#/stock'; } },
        { label: 'تم', cls: 'btn-ok' },
      ],
    });
  } catch (e) {
    console.error(e);
    toast('مش قادر أحفظ التوريد', 'err');
    if (btn) { btn.disabled = false; btn.textContent = 'حفظ التوريد — دخل المخزن'; }
  }
}
