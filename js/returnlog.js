// المرتجعات — إنشاء مرتجع من فاتورة بيع وإلغاؤه
import { S, itemById, returnedQtyOf, nextReturnNumber, mainWarehouse } from './state.js?v=1798155200';
import { add, update } from './db.js?v=1798155200';
import { esc, EGP, num, qtyTxt, toast, modal, confirmBox, uid } from './util.js?v=1798155200';
import { icon } from './icons.js?v=1798155200';
import { logEvent } from './audit.js?v=1798155200';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

/* مرتجع من فاتورة بيع: كل الأصناف أو جزء منها */
export function openReturnModal(inv, after) {
  if (!inv) return null;
  if (inv.canceled) { toast('الفاتورة ملغية — مفيش مرتجع', 'err'); return null; }
  const lines = (inv.lines || []).map((l) => ({ ...l }));
  if (!lines.length) { toast('الفاتورة ملهاش أصناف', 'err'); return null; }
  const qty = lines.map(() => 0);
  const maxOf = (l) => Math.max(0, r3(num(l.qty) - returnedQtyOf(inv.id, l.itemId)));
  const isCash = inv.payment !== 'credit';

  const rowHtml = (l, i) => {
    const it = itemById(l.itemId);
    const unit = (it && it.unitLabel) || l.unitLabel || '';
    const max = maxOf(l);
    return `<div class="cart-line cart-edit" data-i="${i}">
      <span class="nm">${esc(String(l.name || '').split('—')[0].trim())}
        <span class="unit-sm">${esc(unit)} • ${EGP(l.price)} • اتباع ${qtyTxt(l.qty)}${max < num(l.qty) ? ' • رجع ' + qtyTxt(r3(num(l.qty) - max)) : ''}</span></span>
      <span class="stepper">
        <button data-act="minus" aria-label="أنقص">−</button>
        <input class="qty-in" data-qty inputmode="decimal" value="0" aria-label="الكمية" />
        <button data-act="plus" aria-label="زود">+</button>
      </span>
      <span class="end" data-line="${i}" style="min-width:64px;text-align:left">0 ج</span>
    </div>`;
  };

  const m = modal({
    title: 'مرتجع — فاتورة ' + (inv.number || ''),
    body: `
      <div class="s" style="color:var(--muted);font-size:13px;margin-bottom:8px">اختار الكميات اللي رجعت. البضاعة ترجع المخزن${isCash ? ' والمبلغ يخرج من الخزينة' : ' والمبلغ يتخصم من رصيد العميل'}.</div>
      <div id="retLines">${lines.map(rowHtml).join('')}</div>
      <div class="cart-line" style="border-top:2px solid var(--line);margin-top:8px">
        <span class="nm" style="font-weight:800">إجمالي المرتجع</span>
        <span class="end" id="retTotal" style="font-size:20px;font-weight:900">0 ج</span>
      </div>
      <div class="s" id="retHint" style="color:var(--muted);font-size:12px"></div>
      <label class="field" style="margin-top:8px"><span>ملاحظة (اختياري)</span><input class="input" id="retNote" placeholder="سبب الإرجاع" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'حفظ المرتجع', cls: 'btn-primary', onClick: () => { save(); return false; } },
    ],
  });

  const el = m.el;
  const refresh = () => {
    let total = 0;
    lines.forEach((l, i) => {
      const cell = el.querySelector('[data-line="' + i + '"]');
      const v = r2(qty[i] * num(l.price));
      if (cell) cell.textContent = EGP(v);
      total += v;
    });
    const t = el.querySelector('#retTotal');
    if (t) t.textContent = EGP(r2(total));
    const h = el.querySelector('#retHint');
    if (h) h.textContent = r2(total) > 0 ? (isCash ? 'هيخرج ' + EGP(r2(total)) + ' من الخزينة' : 'هيتخصم ' + EGP(r2(total)) + ' من رصيد العميل') : '';
  };

  lines.forEach((l, i) => {
    const row = el.querySelector('[data-i="' + i + '"]');
    const inp = row.querySelector('[data-qty]');
    const max = maxOf(l);
    const set = (v) => {
      const n = Math.min(max, Math.max(0, r3(v)));
      qty[i] = n;
      inp.value = qtyTxt(n);
      refresh();
    };
    row.querySelectorAll('.stepper button').forEach((b) => {
      b.onclick = () => set(qty[i] + (b.dataset.act === 'plus' ? 1 : -1));
    });
    inp.oninput = () => { const n = num(inp.value); qty[i] = Math.min(max, Math.max(0, r3(n))); refresh(); };
    inp.onchange = () => set(num(inp.value));
    if (max <= 0) {
      row.style.opacity = '.45';
      inp.disabled = true;
      row.querySelectorAll('.stepper button').forEach((b) => { b.disabled = true; });
    }
  });
  refresh();

  async function save() {
    const out = [];
    lines.forEach((l, i) => {
      const q = r3(qty[i]);
      if (q > 0) out.push({ itemId: l.itemId, name: l.name, qty: q, price: num(l.price), total: r2(q * num(l.price)), unitLabel: l.unitLabel || '' });
    });
    if (!out.length) { toast('اختار كمية ترجع', 'err'); return; }
    const total = r2(out.reduce((a, l) => a + l.total, 0));
    const id = uid('ret');
    const now = new Date().toISOString();
    const warehouseId = inv.warehouseId || mainWarehouse().id;
    try {
      await add('returns', {
        id,
        number: nextReturnNumber(),
        date: now,
        invoiceId: inv.id,
        invoiceNumber: inv.number || '',
        customerId: inv.customerId || null,
        customerName: inv.customerName || 'عميل نقدي',
        lines: out,
        total,
        refund: isCash ? 'cash' : 'credit',
        warehouseId,
        note: (el.querySelector('#retNote').value || '').trim(),
        createdAt: now,
      });
      for (const l of out) {
        await add('movements', {
          id: 'mvr-' + id + '-' + l.itemId,
          itemId: l.itemId,
          warehouseId,
          dir: 'in',
          reason: 'return',
          qty: l.qty,
          date: now,
          refType: 'return',
          refId: id,
          note: 'مرتجع فاتورة ' + (inv.number || ''),
        });
      }
      m.close();
      logEvent('return_new', 'RET', 'فاتورة ' + (inv.number || '') + ' — ' + total + ' ج');
      toast('اتسجل المرتجع', 'ok');
      after && after();
    } catch (e) {
      console.error(e);
      toast('مش قادر أسجل المرتجع', 'err');
    }
  }
  return m;
}

/* إلغاء مرتجع: البضاعة تخرج تاني من المخزن */
export async function cancelReturn(ret) {
  if (!ret || ret.canceled) return false;
  const ok = await confirmBox('إلغاء المرتجع', 'البضاعة هتخرج من المخزن تاني والرصيد يرجع زي ما كان. متأكد؟', 'الغي المرتجع', true);
  if (!ok) return false;
  try {
    const now = new Date().toISOString();
    for (const l of ret.lines || []) {
      await add('movements', {
        id: 'mvrc-' + ret.id + '-' + l.itemId,
        itemId: l.itemId,
        warehouseId: ret.warehouseId || mainWarehouse().id,
        dir: 'out',
        reason: 'return_cancel',
        qty: num(l.qty),
        date: now,
        refType: 'return',
        refId: ret.id,
        note: 'إلغاء مرتجع ' + (ret.number || ''),
      });
    }
    await update('returns', ret.id, { canceled: true, canceledAt: now });
    logEvent('return_cancel', ret.number || '', 'فاتورة ' + (ret.invoiceNumber || ''));
    toast('اتلغى المرتجع', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر ألغي المرتجع', 'err');
    return false;
  }
}
