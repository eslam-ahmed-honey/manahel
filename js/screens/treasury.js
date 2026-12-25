// الخزينة — كل الكاش الداخل والخارج ورصيدها
import { S, cashBalance, cashInRange, CASH_KINDS } from '../state.js?v=1798154200';
import { add } from '../db.js?v=1798154200';
import { esc, EGP, num, toast, modal, fmtDateShort, dayKey, monthStart, fmtDate } from '../util.js?v=1798154200';
import { icon } from '../icons.js?v=1798154200';
import { logEvent } from '../audit.js?v=1798154200';
import { showInvoice } from '../ui.js?v=1798154200';
import { delBtn } from '../purge.js?v=1798154200';

let period = 'month';

function rangeFor(p) {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (p === 'month') return [monthStart(now), to, 'الشهر ده'];
  if (p === 'week') { const f = new Date(to); f.setDate(f.getDate() - 6); f.setHours(0, 0, 0, 0); return [f, to, 'آخر 7 أيام']; }
  return [null, to, 'كل الفترة'];
}

export function render(el) {
  const [from, to, label] = rangeFor(period);
  const d = cashInRange(from, to);
  const balance = cashBalance();

  el.innerHTML = `
    <div class="hub-hero" style="margin-bottom:12px">
      <div class="hub-hero-t">${icon('money', 'ic-sm')} معاك في الخزينة</div>
      <div class="hub-hero-s" style="font-size:26px;font-weight:900">${EGP(balance)}</div>
      <div class="hub-hero-s">كاش في الدرج والحساب — بيتحسب لوحده من كل الحركات</div>
    </div>

    <div class="row" style="gap:8px;margin-bottom:12px">
      <button class="btn btn-ok" id="cashIn" style="flex:1">${icon('plus', 'ic-sm')} إيداع</button>
      <button class="btn btn-danger" id="cashOut" style="flex:1">${icon('minus', 'ic-sm')} سحب</button>
    </div>
    ${(S.cash || []).some((c) => c.kind === 'opening') ? '' : `<button class="btn btn-ghost btn-block" id="cashOpen" style="margin-bottom:12px">${icon('wallet', 'ic-sm')} تحديد رصيد افتتاحي</button>`}

    <div class="seg" id="cashSeg" style="margin-bottom:12px">
      <button data-p="month" class="${period === 'month' ? 'on' : ''}">الشهر ده</button>
      <button data-p="week" class="${period === 'week' ? 'on' : ''}">7 أيام</button>
      <button data-p="all" class="${period === 'all' ? 'on' : ''}">كل الفترة</button>
    </div>

    <div class="stats" style="margin-bottom:12px">
      <div class="stat"><div class="k">رصيد أول المدة</div><div class="v" style="font-size:19px">${EGP(d.opening)}</div></div>
      <div class="stat ok"><div class="k">داخل</div><div class="v" style="font-size:19px">${EGP(d.in)}</div></div>
      <div class="stat danger"><div class="k">خارج</div><div class="v" style="font-size:19px">${EGP(d.out)}</div></div>
      <div class="stat amber"><div class="k">رصيد آخر المدة (${esc(label)})</div><div class="v" style="font-size:19px">${EGP(d.closing)}</div></div>
    </div>

    <div class="sec-title"><h2>حركات الخزينة</h2><span class="hint">${d.rows.length}</span></div>
    ${d.rows.length ? `<div class="list">${d.rows.slice(0, 200).map((r) => `
      <div class="list-row" ${r.route === 'invoice' ? `data-inv="${r.refId}" style="cursor:pointer"` : ''}>
        <span class="ico-box" style="color:${r.dir === 'in' ? '#1F7A4D' : '#C0392B'}">${icon(r.dir === 'in' ? 'arrowIn' : 'arrowOut')}</span>
        <span class="grow">
          <span class="t">${esc(r.label)}</span>
          <span class="s">${fmtDateShort(r.date)} • ${esc(CASH_KINDS[r.kind] || '')}</span>
        </span>
        <span class="end" style="color:${r.dir === 'in' ? '#1F7A4D' : '#C0392B'}">${r.dir === 'in' ? '+' : '−'}${EGP(r.amount)}</span>
        ${(r.kind === 'manual' || r.kind === 'opening') ? delBtn('cash', r.refId, true) : ''}
      </div>`).join('')}</div>` : '<div class="empty">مفيش حركات في الفترة دي</div>'}
    ${d.rows.length > 200 ? `<div class="hint" style="text-align:center;margin-top:10px">بيظهر آخر 200 حركة</div>` : ''}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#cashSeg button').forEach((b) => {
    b.onclick = () => { period = b.dataset.p; render(el); };
  });
  el.querySelector('#cashIn').onclick = () => cashModal('in', () => render(el));
  el.querySelector('#cashOut').onclick = () => cashModal('out', () => render(el));
  const op = el.querySelector('#cashOpen');
  if (op) op.onclick = () => cashModal('in', () => render(el), 'opening');
  el.querySelectorAll('[data-inv]').forEach((row) => {
    row.onclick = () => {
      const inv = (S.invoices || []).find((i) => i.id === row.dataset.inv);
      if (inv) showInvoice(inv);
    };
  });
}

export function cashModal(dir, after, kind) {
  const isOpening = kind === 'opening';
  const title = isOpening ? 'رصيد افتتاحي للخزينة' : dir === 'in' ? 'إيداع في الخزينة' : 'سحب من الخزينة';
  const m = modal({
    title,
    body: `
      ${isOpening ? '<div class="s" style="color:var(--muted);font-size:13px;margin-bottom:8px">الكاش اللي موجود معاك دلوقت قبل ما تبدأ تسجل. بيتحسب مرة واحدة.</div>' : ''}
      <label class="field"><span>المبلغ</span><input class="input" id="cAmt" inputmode="decimal" placeholder="0" style="font-size:22px;font-weight:800;text-align:center" /></label>
      <label class="field"><span>التاريخ</span><input class="input" id="cDate" type="date" value="${dayKey(new Date())}" /></label>
      <label class="field"><span>البيان</span><input class="input" id="cNote" placeholder="${dir === 'in' ? 'منين جاي الكاش؟' : 'راح فين؟'}" /></label>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: dir === 'in' ? 'btn-ok' : 'btn-danger', onClick: async () => {
          const amount = num(m.el.querySelector('#cAmt').value);
          if (amount <= 0) { toast('اكتب مبلغ', 'err'); return false; }
          await add('cash', {
            dir: dir === 'out' ? 'out' : 'in',
            kind: isOpening ? 'opening' : 'manual',
            amount,
            date: (m.el.querySelector('#cDate').value || dayKey(new Date())) + 'T12:00:00',
            note: m.el.querySelector('#cNote').value.trim() || (isOpening ? 'رصيد افتتاحي' : dir === 'in' ? 'إيداع' : 'سحب'),
            createdAt: new Date().toISOString(),
          });
          logEvent('cash_new', isOpening ? 'رصيد افتتاحي' : (dir === 'in' ? 'إيداع' : 'سحب'), amount + ' ج');
          toast('اتحفظ', 'ok');
          after && after();
        },
      },
    ],
  });
  return m;
}
