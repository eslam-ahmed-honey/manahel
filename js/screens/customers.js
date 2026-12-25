// العملاء والآجل
import { S, customerDebt, customerById, daysSinceLastPayment, openInvoicesOf, invoiceRemaining, customerCredit, returnsOfInvoice } from '../state.js?v=1798158000';
import { add, update } from '../db.js?v=1798158000';
import { esc, EGP, num, toast, modal, fmtDate, fmtTime, confirmBox } from '../util.js?v=1798158000';
import { showInvoice } from '../ui.js?v=1798158000';
import { delBtn } from '../purge.js?v=1798158000';
import { icon } from '../icons.js?v=1798158000';
import { logEvent } from '../audit.js?v=1798158000';
import { paymentText, statementText, whatsappPreview, sendWhatsApp, money, businessName, dateTimeText } from '../messages.js?v=1798158000';

const PAY_METHODS = { cash: 'كاش', vodafone: 'فودافون كاش', bank: 'تحويل بنكي', instapay: 'إنستاباي' };

export function render(el) {
  const custs = S.customers.slice().sort((a, b) => customerDebt(b.id) - customerDebt(a.id));
  const total = custs.reduce((a, c) => a + Math.max(0, customerDebt(c.id)), 0);

  el.innerHTML = `
    <div class="stats" style="margin-bottom:12px">
      <div class="stat danger"><div class="k">إجمالي الديون</div><div class="v">${EGP(total)}</div></div>
      <div class="stat"><div class="k">عدد العملاء</div><div class="v">${custs.length}</div></div>
    </div>
    <button class="btn btn-primary btn-block" id="addCust" style="margin-bottom:12px">+ عميل جديد</button>
    <div class="list">
      ${custs.map((c) => {
        const d = customerDebt(c.id);
        const days = daysSinceLastPayment(c.id);
        const typeLabel = c.type === 'wholesale' ? 'جملة' : 'قطاعي';
        return `<div class="list-row" data-cid="${c.id}" style="cursor:pointer">
          <span class="ico-box">${icon('user')}</span>
          <span class="grow">
            <span class="t">${esc(c.name)}</span>
            <span class="s">${typeLabel}${c.phone ? ' • ' + esc(c.phone) : ''}${d > 0 ? (days > 30 ? ' • من غير دفعة من ' + days + ' يوم' : '') : ' • مسدد'}</span>
          </span>
          <span class="end" style="color:${d > 0 ? '#C0392B' : '#1F7A4D'}">${d > 0 ? EGP(d) : '0 ج'}</span>
          ${delBtn('customer', c.id, true)}
        </div>`;
      }).join('')}
    </div>
    ${custs.length === 0 ? '<div class="empty">مفيش عملاء لسه — ضيف عميل أو اعمل بيعة آجل</div>' : ''}
  `;

  el.querySelector('#addCust').onclick = () => customerModal(() => render(el));
  el.querySelectorAll('[data-cid]').forEach((row) => {
    row.onclick = () => customerPage(row.dataset.cid, () => render(el));
  });
}

export function customerModal(after) {
  const m = modal({
    title: 'عميل جديد',
    body: `
      <label class="field"><span>الاسم</span><input class="input" id="cName" placeholder="اسم العميل" /></label>
      <label class="field"><span>الموبايل (اختياري)</span><input class="input" id="cPhone" inputmode="tel" placeholder="01…" /></label>
      <label class="field"><span>نوع العميل</span>
        <select class="input" id="cType">
          <option value="retail">قطاعي</option>
          <option value="wholesale">جملة</option>
        </select>
      </label>
      <label class="field"><span>ملاحظة</span><input class="input" id="cNote" placeholder="اختياري" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#cName').value.trim();
          if (!name) { toast('اكتب الاسم', 'err'); return false; }
          await add('customers', {
            name, phone: m.el.querySelector('#cPhone').value.trim(),
            type: m.el.querySelector('#cType').value,
            note: m.el.querySelector('#cNote').value.trim(), active: true,
            createdAt: new Date().toISOString(),
          });
          logEvent('customer_new', name, '');
          toast('اتضاف', 'ok');
          after && after();
        }
      },
    ],
  });
}

function customerPage(cid, after) {
  const c = customerById(cid);
  if (!c) return;
  const debt = customerDebt(cid);
  const invs = S.invoices.filter((i) => i.customerId === cid && !i.canceled);
  const allInvs = S.invoices.filter((i) => i.customerId === cid);
  const pays = S.payments.filter((p) => p.customerId === cid);
  const creditReturns = (S.returns || []).filter((r) => r.customerId === cid && !r.canceled && r.refund !== 'cash');
  const events = [
    ...allInvs.map((i) => ({ date: i.date, kind: 'inv', inv: i, amount: i.canceled ? 0 : (num(i.total) - num(i.paidAmount) - returnsOfInvoice(i.id).filter((r) => r.refund !== 'cash').reduce((a, r) => a + num(r.total), 0)) })),
    ...pays.map((p) => ({ date: p.date, kind: 'pay', pay: p, amount: -num(p.amount) })),
    ...creditReturns.map((r) => ({ date: r.date, kind: 'ret', ret: r, amount: -num(r.total) })),
  ].sort((a, b) => new Date(a.date) - new Date(b.date));

  let run = 0;
  const rows = events.map((e) => {
    run += e.amount;
    if (e.kind === 'inv') {
      return `<div class="list-row" data-inv="${e.inv.id}" style="cursor:pointer">
        <span class="grow"><span class="t">فاتورة ${esc(e.inv.number || '')}${e.inv.canceled ? ' <span class="badge danger" style="font-size:10px">ملغية</span>' : ''}</span><span class="s">${fmtDate(e.date)} • ${e.inv.channel === 'wholesale' ? 'جملة' : 'قطاعي'}</span></span>
        <span class="end" style="${e.inv.canceled ? 'text-decoration:line-through;color:var(--muted)' : 'color:#C0392B'}">+${EGP(num(e.inv.total))}</span>
      </div>`;
    }
    if (e.kind === 'ret') {
      return `<div class="list-row">
        <span class="grow"><span class="t">مرتجع ${esc(e.ret.number || '')}</span><span class="s">${fmtDate(e.date)} • فاتورة ${esc(e.ret.invoiceNumber || '')}</span></span>
        <span class="end" style="color:#1F7A4D">−${EGP(num(e.ret.total))}</span>
      </div>`;
    }
    return `<div class="list-row">
      <span class="grow"><span class="t">تحصيل${e.pay.method ? ' — ' + esc(({cash:'كاش',vodafone:'فودافون كاش',bank:'تحويل بنكي',instapay:'إنستاباي'})[e.pay.method] || '') : ''}</span><span class="s">${fmtDate(e.date)} ${fmtTime(e.date)}${e.pay.note ? ' • ' + esc(e.pay.note) : ''}</span></span>
      <span class="end" style="color:#1F7A4D">−${EGP(num(e.pay.amount))}</span>
      ${delBtn('payment', e.pay.id, true)}
    </div>`;
  }).reverse().join('');

  const m = modal({
    title: c.name,
    body: `
      <div style="display:flex;align-items:center;gap:10px;background:${debt > 0.5 ? 'var(--danger-soft,#FDECEA)' : 'var(--ok-soft,#EAF7EF)'};border:1px solid ${debt > 0.5 ? 'color-mix(in srgb,#C0392B 25%,#eee)' : 'color-mix(in srgb,#1F7A4D 25%,#eee)'};border-radius:14px;padding:10px 12px;margin-bottom:12px">
        <div style="flex:1;min-width:0">
          <div style="font-size:12px;font-weight:800;color:#7A6E5F">عليه</div>
          <div style="font-size:26px;font-weight:900;line-height:1.1;color:${debt > 0.5 ? '#C0392B' : '#1F7A4D'};font-variant-numeric:tabular-nums">${EGP(debt)}</div>
        </div>
        ${debt > 0.5 ? `<button class="btn btn-ok" id="payBtn" style="height:48px;padding:0 18px;font-size:15px">${icon('money', 'ic-sm')} تحصيل</button>` : ''}
      </div>
      ${customerCredit(cid) > 0.5 ? `<div class="s" style="color:#1F7A4D;margin:-4px 0 8px">عنده رصيد دائن ${EGP(customerCredit(cid))} مش مربوط بفاتورة</div>` : ''}
      <div class="s" style="color:var(--muted);margin-bottom:8px">
        ${c.type === 'wholesale' ? 'عميل جملة' : 'عميل قطاعي'}${c.phone ? ' • ' + esc(c.phone) : ''}${debt > 0 && daysSinceLastPayment(cid) > 30 ? ' • من غير دفعة من ' + daysSinceLastPayment(cid) + ' يوم' : ''}
      </div>
      <div class="seg" id="typeSeg" style="margin:0 0 10px">
        <button data-ct="retail" class="${c.type === 'wholesale' ? '' : 'on'}">قطاعي</button>
        <button data-ct="wholesale" class="${c.type === 'wholesale' ? 'on' : ''}">جملة</button>
      </div>
      <div class="row" style="margin-bottom:8px">
        <button class="btn btn-ghost btn-sm" id="waBtn" style="flex:1">${icon('chat', 'ic-sm')} واتساب</button>
        <button class="btn btn-ghost btn-sm" id="stmtBtn" style="flex:1">${icon('chat', 'ic-sm')} ابعت كشف الحساب</button>
      </div>
      <div class="sec-title" style="margin:8px 2px"><h2 style="font-size:16px">كشف الحساب</h2></div>
      ${rows || '<div class="empty">مفيش حركات</div>'}
    `,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });

  m.el.querySelectorAll('#typeSeg button').forEach((b) => {
    b.onclick = async () => {
      const next = b.dataset.ct === 'wholesale' ? 'wholesale' : 'retail';
      if (next === (c.type === 'wholesale' ? 'wholesale' : 'retail')) return;
      try {
        await update('customers', cid, { type: next });
        toast(next === 'wholesale' ? 'بقى عميل جملة' : 'بقى عميل قطاعي', 'ok');
        m.close();
        customerPage(cid, after);
      } catch (e) { console.error(e); toast('مش قادر أغير النوع', 'err'); }
    };
  });

  const payBtnEl = m.el.querySelector('#payBtn');
  if (payBtnEl) payBtnEl.onclick = () => {
    m.close();
    paymentModal(c, () => { after && after(); customerPage(cid, after); });
  };
  const wa = m.el.querySelector('#waBtn');
  if (wa) wa.onclick = () => {
    const txt = debt > 0.5
      ? `الأستاذ ${c.name}، تحية طيبة.\nالباقي على حسابك: ${money(debt)}\nشكرًا — ${businessName()}\nالتاريخ: ${dateTimeText(new Date())}`
      : `الأستاذ ${c.name}، تحية طيبة.\nحسابك معانا خلص، الباقي صفر ✅\nشكرًا — ${businessName()}\nالتاريخ: ${dateTimeText(new Date())}`;
    whatsappPreview('رسالة للعميل — ' + c.name, txt, c.phone);
  };
  const stmt = m.el.querySelector('#stmtBtn');
  if (stmt) stmt.onclick = () => {
    whatsappPreview('كشف حساب — ' + c.name, statementText(c, allInvs, pays, debt), c.phone);
  };
  m.el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => {
      const inv = S.invoices.find((i) => i.id === row.dataset.inv);
      if (inv) { m.close(); showInvoice(inv); }
    };
  });
}

export function paymentModal(c, after) {
  const debt = customerDebt(c.id);
  const open = openInvoicesOf(c.id);
  let method = 'cash';
  const m = modal({
    title: 'تحصيل — ' + c.name,
    body: `
      <div class="s" style="color:#7A6E5F;margin-bottom:8px;font-size:14px">عليه: <b style="color:#C0392B;font-size:17px">${EGP(debt)}</b></div>
      <label class="field"><span>المبلغ المحصّل</span><input class="input" id="pAmt" inputmode="decimal" placeholder="0" value="${debt > 0 ? debt : ''}" style="font-size:24px;font-weight:900;text-align:center" /></label>
      <div class="field"><span>طريقة الدفع</span>
        <div class="chips" id="pMethod">
          ${Object.entries(PAY_METHODS).map(([k, v]) => `<button type="button" class="chip${k === 'cash' ? ' on' : ''}" data-m="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <label class="field"><span>ملاحظة (اختياري)</span><input class="input" id="pNote" placeholder="" /></label>
      <div class="s" id="pRest" style="color:#7A6E5F;font-size:14px;font-weight:800"></div>
      <div class="s" style="color:#8A8078;font-size:12px;margin-top:4px">المبلغ بيتوزع على أقدم الفواتير، ويدخل الخزينة، ويظهر في كشف حسابه.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ التحصيل', cls: 'btn-ok', onClick: async () => {
          const amount = Math.round(num(m.el.querySelector('#pAmt').value) * 100) / 100;
          if (amount <= 0) { toast('اكتب مبلغ', 'err'); return false; }
          let left = amount;
          const allocs = [];
          for (const inv of open) {
            if (left <= 0.001) break;
            const rem = invoiceRemaining(inv);
            if (rem <= 0.5) continue;
            const take = Math.round(Math.min(left, rem) * 100) / 100;
            allocs.push({ invoiceId: inv.id, amount: take });
            left = Math.round((left - take) * 100) / 100;
          }
          const nowIso = new Date().toISOString();
          await add('payments', {
            customerId: c.id, amount, date: nowIso, method,
            note: m.el.querySelector('#pNote').value.trim(),
            allocations: allocs,
          });
          logEvent('customer_payment', c.name, amount + ' ج — ' + (PAY_METHODS[method] || ''));
          toast('اتسجل التحصيل', 'ok');
          after && after();
          const rest = Math.round((debt - amount) * 100) / 100;
          setTimeout(() => {
            whatsappPreview(
              'رسالة التحصيل — ' + c.name,
              paymentText({ customerName: c.name, before: debt, paid: amount, after: rest, date: nowIso }),
              c.phone
            );
          }, 120);
        }
      },
    ],
  });

  const amtInp = m.el.querySelector('#pAmt');
  const restEl = m.el.querySelector('#pRest');
  const updRest = () => {
    const amount = num(amtInp.value);
    const rest = Math.round((debt - amount) * 100) / 100;
    if (restEl) {
      restEl.innerHTML = rest > 0.5
        ? 'الباقي عليه بعد الدفعة: <b style="color:#C0392B;font-size:16px">' + EGP(rest) + '</b>'
        : (rest < -0.5 ? 'دفع زيادة <b style="color:#1F7A4D">' + EGP(-rest) + '</b> — هيبقى رصيد دائن' : 'حسابه هيبقى مسدد');
    }
  };
  amtInp.oninput = updRest;
  amtInp.onfocus = () => amtInp.select();
  m.el.querySelectorAll('#pMethod .chip').forEach((b) => {
    b.onclick = () => {
      method = b.dataset.m;
      m.el.querySelectorAll('#pMethod .chip').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  updRest();
}
