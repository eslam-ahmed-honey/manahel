// الطلبيات: طلبية مفتوحة لحد التسليم، وبضغطة واحدة تتحول فاتورة
import { S, activeItems, stockOf, mainWarehouse, nextInvoiceNumber, costPerUnitOf, openOrders } from '../state.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, qtyTxt, toast, modal, vibrate, uid, dayKey, todayKey, fmtDate, fmtDateShort } from '../util.js?v=1798158000';
import { showInvoice } from '../ui.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { exportOrders } from '../excel.js?v=1798158000';
import { delBtn } from '../purge.js?v=1798158000';

let filter = 'open'; // open | done | all

const statusBadge = (o) => (o.status === 'done'
  ? '<span class="badge ok" style="font-size:10px">متسلمة</span>'
  : '<span class="badge amber" style="font-size:10px">مفتوحة</span>');

const linesSummary = (o) => (o.lines || []).map((l) => (l.name || '') + ' × ' + qtyTxt(l.qty)).join(' • ');

export function render(el) {
  const all = (S.orders || []).slice().sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
  const shown = filter === 'all' ? all : all.filter((o) => (filter === 'open' ? o.status !== 'done' : o.status === 'done'));
  const openCount = openOrders().length;
  const openTotal = openOrders().reduce((a, o) => a + num(o.total), 0);

  el.innerHTML = `
    <button class="btn btn-primary btn-xl btn-block" id="newOrder" style="margin-bottom:12px">
      ${icon('plus', 'ic-sm')} طلبية جديدة
    </button>

    <button class="btn btn-ghost btn-block" id="ordXls" style="margin-bottom:12px">${icon('download', 'ic-sm')} تصدير إكسيل</button>

    <div class="seg" id="oFilter" style="margin-bottom:12px">
      <button data-f="open" class="${filter === 'open' ? 'on' : ''}">مفتوحة (${openCount})</button>
      <button data-f="done" class="${filter === 'done' ? 'on' : ''}">متسلمة</button>
      <button data-f="all" class="${filter === 'all' ? 'on' : ''}">الكل</button>
    </div>

    ${filter === 'open' && openCount ? `<div class="stats" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">طلبيات مفتوحة</div><div class="v">${openCount}</div></div>
      <div class="stat"><div class="k">قيمتها</div><div class="v">${EGP(openTotal)}</div></div>
    </div>` : ''}

    ${shown.length ? `<div class="list">
      ${shown.map((o) => `
        <div class="card ord-row" data-o="${esc(o.id)}" style="padding:12px;cursor:pointer">
          <div class="row" style="align-items:center;gap:8px">
            <span class="grow" style="min-width:0;display:flex;align-items:center;gap:6px">
              <b style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(o.customerName || 'عميل')}</b>
              ${statusBadge(o)}
            </span>
            <b style="color:var(--honey);font-size:16px;font-variant-numeric:tabular-nums;white-space:nowrap">${EGP(o.total)}</b>
          </div>
          <div style="font-size:12.5px;color:#5A4A33;margin-top:6px;line-height:1.6">${esc(linesSummary(o))}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px">
            <span class="s" style="min-width:0;font-size:12px;line-height:1.5">${esc(fmtDateShort(o.date))}${o.note ? ' • ' + esc(o.note) : ''}${o.invoiceNumber ? ' • فاتورة ' + esc(o.invoiceNumber) : ''}</span>
            ${o.status !== 'done'
              ? `<button class="btn btn-ok btn-sm" data-deliver="${esc(o.id)}" style="flex:0 0 auto">${icon('check', 'ic-sm')} تم التسليم</button>`
              : `<button class="btn btn-ghost btn-sm" data-open-inv="${esc(o.id)}" style="flex:0 0 auto">الفاتورة</button>`}
            ${delBtn('order', o.id, true)}
          </div>
        </div>`).join('')}
    </div>` : `<div class="empty">${filter === 'open' ? 'مفيش طلبيات مفتوحة' : 'مفيش طلبيات هنا'}</div>`}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#oFilter button').forEach((b) => {
    b.onclick = () => { filter = b.dataset.f; render(el); };
  });
  const xls = el.querySelector('#ordXls');
  if (xls) xls.onclick = async () => {
    try { const r = await exportOrders(); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
  const nb = el.querySelector('#newOrder');
  if (nb) nb.onclick = () => orderModal(() => render(el));
  el.querySelectorAll('[data-deliver]').forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); deliver(b.dataset.deliver, () => render(el)); };
  });
  el.querySelectorAll('[data-open-inv]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const o = (S.orders || []).find((x) => x.id === b.dataset.openInv);
      const inv = o && o.invoiceId ? S.invoices.find((i) => i.id === o.invoiceId) : null;
      if (inv) showInvoice(inv); else toast('الفاتورة مش موجودة', 'err');
    };
  });
  el.querySelectorAll('.ord-row').forEach((row) => {
    row.onclick = () => {
      const o = (S.orders || []).find((x) => x.id === row.dataset.o);
      if (!o) return;
      const inv = o.invoiceId ? S.invoices.find((i) => i.id === o.invoiceId) : null;
      if (inv) showInvoice(inv);
    };
  });
}

/* ---------- تسجيل طلبية ---------- */
function orderModal(after) {
  const items = activeItems();
  const cart = new Map();
  let mode = 'retail';
  let modeWho = '';
  const priceOf = (it) => num(mode === 'wholesale' ? it.wholesalePrice : it.retailPrice);
  const total = () => [...cart.entries()].reduce((a, [id, q]) => {
    const it = S.items.find((i) => i.id === id);
    return a + priceOf(it) * q;
  }, 0);

  const rowsHtml = () => items.map((it) => {
    const q = cart.get(it.id) || 0;
    return `<div class="list-row ord-item" data-id="${esc(it.id)}" style="align-items:center">
      <span class="grow" style="min-width:0">
        <span class="t">${esc(it.name)}</span>
        <span class="s">${EGP(priceOf(it))}${q ? ' • في الطلب: ' + qtyTxt(q) : ''}</span>
      </span>
      <span class="stepper" style="flex:0 0 auto">
        <button data-act="minus" aria-label="أنقص">−</button>
        <input class="qty-in" data-q inputmode="decimal" value="${qtyTxt(q)}" aria-label="الكمية" />
        <button data-act="plus" aria-label="زود">+</button>
      </span>
    </div>`;
  }).join('');

  const m = modal({
    title: 'طلبية جديدة',
    body: `
      <label class="field"><span>العميل</span>
        <input class="input" id="oName" list="custList" placeholder="اسم العميل" autocomplete="off" />
        <datalist id="custList">${S.customers.map((c) => `<option value="${esc(c.name)}"></option>`).join('')}</datalist>
      </label>
      <div class="seg" id="oMode" style="margin:0 0 6px">
        <button data-mode="retail" class="${mode === 'retail' ? 'on' : ''}">سعر قطاعي</button>
        <button data-mode="wholesale" class="${mode === 'wholesale' ? 'on' : ''}">سعر جملة</button>
      </div>
      <div class="s" id="oModeHint" style="color:var(--muted);font-size:12px;margin:-2px 0 8px"></div>
      <div class="row" style="gap:8px">
        <label class="field" style="flex:1"><span>التاريخ</span><input class="input" id="oDate" type="date" value="${todayKey()}" /></label>
      </div>
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="oNote" placeholder="عنوان / ميعاد التسليم" /></label>
      <div style="font-size:13px;color:var(--muted);font-weight:700;margin:6px 0 6px">الأصناف</div>
      <div id="oItems" style="max-height:46vh;overflow:auto">${rowsHtml()}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-weight:900">
        <span style="font-size:13px;color:var(--muted)">الإجمالي</span>
        <span id="oTotal" style="font-variant-numeric:tabular-nums">${EGP(0)}</span>
      </div>
    `,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ الطلبية', cls: 'btn-primary', onClick: (back) => {
          save(back);
          return false;
        },
      },
    ],
  });

  const modeEls = () => m.el.querySelectorAll('#oMode button');
  const syncMode = (who) => {
    modeWho = who || '';
    modeEls().forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    const hint = m.el.querySelector('#oModeHint');
    if (hint) hint.textContent = modeWho ? (modeWho + ' — السعر ' + (mode === 'wholesale' ? 'جملة' : 'قطاعي')) : '';
    repaint();
  };
  const nameInp = m.el.querySelector('#oName');
  const matchCust = (name) => S.customers.find((c) => (c.name || '').trim() === (name || '').trim());
  nameInp.oninput = () => {
    const c = matchCust(nameInp.value);
    const next = c ? (c.type === 'wholesale' ? 'wholesale' : 'retail') : 'retail';
    if (next !== mode || modeWho !== (c ? c.name : '')) { mode = next; syncMode(c ? c.name : ''); }
  };
  modeEls().forEach((b) => {
    b.onclick = () => { mode = b.dataset.mode; syncMode('تغيير يدوي'); };
  });

  const bindRows = () => {
    m.el.querySelectorAll('.ord-item').forEach((row) => {
      const id = row.dataset.id;
      const it = S.items.find((i) => i.id === id);
      const inp = row.querySelector('[data-q]');
      const setQ = (v) => {
        const n = Math.round((Number(v) || 0) * 1000) / 1000;
        if (n <= 0) cart.delete(id); else cart.set(id, n);
        vibrate(8);
        repaint();
      };
      row.querySelector('[data-act="plus"]').onclick = (e) => { e.stopPropagation(); setQ((cart.get(id) || 0) + 1); };
      row.querySelector('[data-act="minus"]').onclick = (e) => { e.stopPropagation(); setQ((cart.get(id) || 0) - 1); };
      inp.onclick = (e) => e.stopPropagation();
      inp.onfocus = () => inp.select();
      inp.onchange = () => setQ(num(inp.value));
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } };
      row.onclick = () => setQ((cart.get(id) || 0) + 1);
    });
  };
  const repaint = () => {
    const y = m.el.querySelector('#oItems').scrollTop;
    m.el.querySelector('#oItems').innerHTML = rowsHtml();
    m.el.querySelector('#oItems').scrollTop = y;
    m.el.querySelector('#oTotal').textContent = EGP(total());
    bindRows();
  };
  bindRows();

  async function save(back) {
    if (!cart.size) { toast('اختار صنف واحد على الأقل', 'err'); return; }
    const name = (back.querySelector('#oName').value || '').trim() || 'عميل';
    const dateVal = back.querySelector('#oDate').value || todayKey();
    const note = (back.querySelector('#oNote').value || '').trim();
    const lines = [...cart.entries()].map(([id, q]) => {
      const it = S.items.find((i) => i.id === id);
      return { itemId: id, name: it.name, qty: q, price: priceOf(it), total: priceOf(it) * q, unitCost: costPerUnitOf(it), weightKg: num(it.weightKg) };
    });
    let cust = S.customers.find((c) => c.name === name);
    if (!cust && name && name !== 'عميل') {
      try {
        const newId = await add('customers', { name, phone: '', type: mode, active: true, createdAt: new Date().toISOString() });
        cust = { id: newId, name, phone: '', type: mode };
      } catch (e) { console.error(e); }
    }
    const doc = {
      customerId: cust ? cust.id : null,
      channel: mode,
      customerName: name,
      customerPhone: cust ? (cust.phone || '') : '',
      lines,
      total: lines.reduce((a, l) => a + l.total, 0),
      note,
      date: dateVal,
      status: 'open',
      invoiceId: null,
      invoiceNumber: null,
      createdAt: new Date().toISOString(),
      doneAt: null,
    };
    const btn = back.querySelector('.modal-actions .btn-primary');
    if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }
    try {
      await add('orders', doc);
      vibrate(16);
      toast('اتسجلت الطلبية', 'ok');
      m.close();
      after && after();
    } catch (e) {
      console.error(e);
      toast('مش قادر أحفظ الطلبية', 'err');
      if (btn) { btn.disabled = false; btn.textContent = 'حفظ الطلبية'; }
    }
  }
}

/* ---------- تم التسليم: فاتورة + خصم من المخزن ---------- */
export async function deliver(orderId, after) {
  const o = (S.orders || []).find((x) => x.id === orderId);
  if (!o || o.status === 'done') return;
  const wh = o.warehouseId || mainWarehouse().id;
  try {
    if (o.invoiceId) {
      await update('orders', o.id, { status: 'done', doneAt: new Date().toISOString() });
      toast('اتقفلت الطلبية — الفاتورة كانت معمولة', 'ok');
      after && after();
      return;
    }
    const invId = uid('inv');
    const lines = (o.lines || []).map((l) => ({ ...l }));
    const total = lines.reduce((a, l) => a + num(l.total), 0);
    const inv = {
      id: invId,
      number: nextInvoiceNumber(),
      date: new Date().toISOString(),
      customerId: o.customerId || null,
      customerName: o.customerName || 'عميل نقدي',
      customerPhone: o.customerPhone || '',
      channel: o.channel === 'wholesale' ? 'wholesale' : 'retail',
      payment: 'cash',
      lines,
      total,
      paidAmount: total,
      warehouseId: wh,
      note: o.note ? ('طلبية — ' + o.note) : 'طلبية',
      createdAt: new Date().toISOString(),
    };
    inv.oversold = lines.some((l) => num(l.qty) > stockOf(l.itemId, wh) + 0.0001);
    await add('invoices', inv);
    for (const l of lines) {
      await add('movements', {
        id: 'mv-' + invId + '-' + l.itemId,
        itemId: l.itemId, warehouseId: wh, dir: 'out', reason: 'sale', qty: num(l.qty),
        date: inv.date, refType: 'invoice', refId: invId, note: 'فاتورة ' + inv.number,
      });
    }
    await update('orders', o.id, { status: 'done', doneAt: new Date().toISOString(), invoiceId: invId, invoiceNumber: inv.number });
    vibrate(20);
    toast('اتسلمت وعملت فاتورة ' + inv.number, 'ok');
    after && after();
    showInvoice(inv);
  } catch (e) {
    console.error(e);
    toast('مش قادر أسلم الطلبية', 'err');
  }
}
