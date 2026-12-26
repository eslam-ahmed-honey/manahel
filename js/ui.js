// عناصر مشتركة: القائمة، الفاتورة، الطباعة، واتساب
import { S, itemById, customerById, stockOf, invoicePaid, invoiceRemaining, allocationsOf, allocatedTo } from './state.js?v=1798158000';
import { runDelete } from './purge.js?v=1798158000';
import { esc, EGP, fmtDate, fmtTime, num, qtyTxt, modal, toast, confirmBox, vibrate, seasonLabel } from './util.js?v=1798158000';
import { remove, update, add } from './db.js?v=1798158000';
import { icon } from './icons.js?v=1798158000';
import { logEvent } from './audit.js?v=1798158000';
import { MORE_ITEMS, MENU_GROUPS } from './menu.js?v=1798158000';
import { reminderText, whatsappPreview, invoiceStatementText, sendWhatsApp } from './messages.js?v=1798158000';
import { openReturnModal } from './returnlog.js?v=1798158000';

export function showMoreMenu() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const item = (route, ic, title, sub) => `
    <button class="list-row more-row" data-go="${route}">
      <span class="ico-box">${icon(ic)}</span>
      <span class="grow"><span class="t">${title}</span>${sub ? `<span class="s">${sub}</span>` : ''}</span>
      <span class="chev">‹</span>
    </button>`;
  const groupHtml = MENU_GROUPS.map((g) => {
    const items = MORE_ITEMS.filter((x) => x.g === g.id);
    if (!items.length) return '';
    return `<div class="more-group">
      <div class="more-gt">${g.t}</div>
      <div class="list more-list">${items.map((x) => item(x.r, x.ic, x.t, x.s)).join('')}</div>
    </div>`;
  }).join('');
  const rest = MORE_ITEMS.filter((x) => !MENU_GROUPS.some((g) => g.id === x.g));
  const m = modal({
    title: 'المزيد',
    body: `
      ${groupHtml}
      ${rest.length ? `<div class="more-group"><div class="more-gt">المزيد</div><div class="list more-list">${rest.map((x) => item(x.r, x.ic, x.t, x.s)).join('')}</div></div>` : ''}
      <div class="more-group">
        <div class="more-gt">الشكل</div>
        <div class="list more-list">
          <button class="list-row more-row" id="themeRow">
            <span class="ico-box">${icon(dark ? 'sun' : 'moon')}</span>
            <span class="grow"><span class="t">${dark ? 'الوضع النهاري' : 'الوضع الليلي'}</span><span class="s">تغيير شكل البرنامج</span></span>
            <span class="chev">‹</span>
          </button>
        </div>
      </div>`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });
  m.el.querySelectorAll('[data-go]').forEach((b) => {
    b.onclick = () => { location.hash = '#/' + b.dataset.go; m.close(); };
  });
  const row = m.el.querySelector('#themeRow');
  if (row) row.onclick = () => { window.appToggleTheme && window.appToggleTheme(); m.close(); setTimeout(() => window.appGo && window.appGo(location.hash.replace('#/', '') || 'home'), 30); };
  return m;
}

/* ---------- نص الفاتورة ---------- */
export function invoiceText(inv) {
  const name = (S.settings && S.settings.businessName) || 'مناحل عزة الاسلام';
  const lines = (inv.lines || []).map((l) => '• ' + l.name + ' × ' + qtyTxt(l.qty) + ' = ' + EGP(l.total)).join('\n');
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const phone = (S.settings && S.settings.phone) || '01066247193';
  let t = `${name}\nواتساب: ${phone}\nفاتورة رقم ${inv.number || ''}\n${fmtDate(inv.date)} — ${fmtTime(inv.date)}\n`;
  if (inv.customerName) t += `العميل: ${inv.customerName}\n`;
  t += `النوع: ${ch} / ${pay}\n\n${lines}\n\n`;
  if (num(inv.shipping) > 0) t += `الأصناف: ${EGP(num(inv.total) - num(inv.shipping))}\nنقل / شحن: ${EGP(inv.shipping)}\n`;
  t += `الإجمالي: ${EGP(inv.total)}\n`;
  if (invoiceRemaining(inv) > 0.5) t += `المدفوع: ${EGP(invoicePaid(inv))} — الباقي: ${EGP(invoiceRemaining(inv))}\n`;
  t += `\nشكرًا لتعاملكم معنا 🐝`;
  return t;
}

export function whatsappInvoice(inv) {
  sendWhatsApp(inv.customerPhone, invoiceText(inv));
}

/* ---------- الطباعة ---------- */
export function invoicePaper(inv) {
  const st = S.settings || {};
  const name = st.businessName || 'مناحل عزة الاسلام';
  const phone = st.phone || '01066247193';
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const rest = invoiceRemaining(inv);
  const rows = (inv.lines || []).map((l, i) => {
    const it = itemById(l.itemId);
    const unit = (it && it.unitLabel) || '';
    return `<tr><td style="width:26px">${i + 1}</td><td>${esc(String(l.name || '').split('—')[0].trim())}</td><td style="width:44px">${esc(unit)}</td><td style="width:52px">${qtyTxt(l.qty)}</td><td style="width:70px">${EGP(l.price)}</td><td style="width:80px">${EGP(l.total)}</td></tr>`;
  }).join('');
  return `<div class="invoice-paper">
    <div class="ip-head">
      <div class="ip-logo">🐝</div>
      <h1>${esc(name)}</h1>
      <div class="ip-tag">عسل طبيعي — جملة وقطاعي</div>
      <div class="ip-phone">واتساب: ${esc(phone)}${st.address ? ' — ' + esc(st.address) : ''}</div>
    </div>
    <div class="ip-box">
      <div><span>فاتورة رقم</span><b>${esc(inv.number || '')}</b></div>
      <div><span>التاريخ</span><b>${fmtDate(inv.date)} — ${fmtTime(inv.date)}</b></div>
    </div>
    <div class="ip-box">
      <div><span>العميل</span><b>${esc(inv.customerName || 'عميل نقدي')}</b></div>
      <div><span>النوع</span><b>${ch} / ${pay}</b></div>
    </div>
    <table>
      <thead><tr><th>#</th><th>الصنف</th><th>الوحدة</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="ip-totals">
      ${num(inv.discount) > 0 ? `<div class="row-line"><span>الخصم</span><b>−${EGP(inv.discount)}</b></div>` : ''}
      ${num(inv.shipping) > 0 ? `<div class="row-line"><span>نقل / شحن</span><b>${EGP(inv.shipping)}</b></div>` : ''}
      <div class="row-line"><span>الإجمالي</span><b>${EGP(inv.total)}</b></div>
      <div class="row-line"><span>المدفوع</span><b>${EGP(invoicePaid(inv))}</b></div>
      ${rest > 0.5 ? `<div class="row-line rest"><span>الباقي (آجل)</span><b>${EGP(rest)}</b></div>` : `<div class="row-line"><span>الحالة</span><b>مدفوعة بالكامل ✅</b></div>`}
    </div>
    ${inv.note ? `<div class="ip-note">ملاحظة: ${esc(inv.note)}</div>` : ''}
    ${inv.canceled ? '<div class="ip-note" style="color:#C0392B;font-weight:800">فاتورة ملغية</div>' : ''}
    <div class="ip-sign">
      <div class="ip-sign-line">توقيع المستلم</div>
    </div>
    <div class="ip-foot">شكرًا لتعاملكم معنا 🐝<br>${esc(name)} — ${esc(phone)}</div>
  </div>`;
}

export function printInvoice(inv) {
  document.getElementById('printRoot').innerHTML = invoicePaper(inv);
  window.print();
}

/* ---------- تقرير شهري PDF ---------- */
export function reportPaper(d) {
  const st = S.settings || {};
  const name = st.businessName || 'مناحل عزة الاسلام';
  const phone = st.phone || '01066247193';
  const kpi = (k, v, cls) => `<div class="rp-kpi ${cls || ''}"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const rows = (d.top || []).map((t, i) => `<tr><td style="width:26px">${i + 1}</td><td>${esc(t.name)}${t.unit ? ' — ' + esc(t.unit) : ''}</td><td style="width:70px">${qtyTxt(t.qty)}</td><td style="width:90px">${EGP(t.total)}</td></tr>`).join('');
  return `<div class="report-paper">
    <div class="rp-head">
      <div class="ip-logo">🐝</div>
      <h1>${esc(name)}</h1>
      <div class="ip-tag">عسل طبيعي — جملة وقطاعي</div>
      <div class="ip-phone">واتساب: ${esc(phone)}</div>
      <div class="rp-month">تقرير شهر ${esc(d.label)}</div>
    </div>
    <div class="rp-kpis">
      ${kpi('المبيعات', EGP(d.sales))}
      ${kpi('تكلفة البضاعة' + (d.estimated ? ' *' : ''), EGP(d.cogs))}
      ${kpi('المصاريف', EGP(d.exp))}
      ${kpi('صافي الربح', EGP(d.net), 'big')}
      ${kpi('هامش الربح', d.margin === null ? '—' : d.margin + '%')}
      ${kpi('عدد الفواتير', String(d.count))}
    </div>
    <div class="rp-note" style="margin-top:0">مصاريف الخلايا: ${EGP(d.hiveExp || 0)} من إجمالي المصاريف ${EGP(d.exp)}</div>
    ${(d.returns || 0) > 0 ? `<div class="rp-note" style="margin-top:0">مرتجعات: ${EGP(d.returns)} (مش محسوبة مبيعات)</div>` : ''}
    ${d.season ? `<div class="rp-note" style="margin-top:0">${esc(seasonLabel(d.season.name))} (${fmtDate(d.season.start)} — ${fmtDate(d.season.end)}): إيراد ${EGP(d.season.sales)} — صافي ${EGP(d.season.net)}</div>` : ''}
    ${d.estimated ? '<div class="rp-note">* تكلفة البضاعة تقديرية — فيه أصناف مش مسجل لها سعر تكلفة، فالربح أعلى من الحقيقي بمقدارها.</div>' : ''}
    <div class="ip-box">
      <div><span>كاش</span><b>${EGP(d.cash)}</b></div>
      <div><span>آجل</span><b>${EGP(d.credit)}</b></div>
      <div><span>الفترة</span><b>${fmtDate(d.from)} — ${fmtDate(d.to)}</b></div>
    </div>
    <div class="rp-sec">أعلى ٥ أصناف مبيعًا</div>
    ${rows ? `<table><thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>القيمة</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="ip-note">مفيش مبيعات في الشهر ده</div>'}
    <div class="rp-foot">${esc(name)} — ${esc(phone)}<br>اتطبع في ${fmtDate(new Date().toISOString())} — برنامج التجارة</div>
  </div>`;
}

export function printReport(d) {
  document.getElementById('printRoot').innerHTML = reportPaper(d);
  window.print();
}

/* ---------- عرض الفاتورة ---------- */

/* ---------- تحصيل مبلغ على فاتورة آجل ---------- */
const PAY_METHODS = { cash: 'كاش', vodafone: 'فودافون كاش', bank: 'تحويل بنكي', instapay: 'إنستاباي' };
export const payMethodLabel = (k) => PAY_METHODS[k] || '';

export function collectInvoice(inv, after) {
  const cur = (S.invoices || []).find((i) => i.id === inv.id) || inv;
  const rest = invoiceRemaining(cur);
  if (cur.canceled) { toast('الفاتورة ملغية — مينفعش تتحصل', 'err'); return; }
  if (rest <= 0.5) { toast('الفاتورة مدفوعة بالكامل', 'ok'); return; }
  const now = new Date();
  const dk = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  let method = 'cash';
  const m = modal({
    title: 'تحصيل — فاتورة ' + (cur.number || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:10px">${esc(cur.customerName || 'عميل نقدي')} • الإجمالي ${EGP(cur.total)} • الباقي <b style="color:var(--danger)">${EGP(rest)}</b></div>
      <label class="field"><span>المبلغ المحصّل</span><input class="input" id="ciAmt" inputmode="decimal" value="${rest}" style="font-size:20px;font-weight:800;text-align:center" /></label>
      <label class="field"><span>التاريخ</span><input class="input" id="ciDate" type="date" value="${dk}" /></label>
      <div class="field"><span>طريقة الدفع</span>
        <div class="chips" id="ciMethod">
          ${Object.entries(PAY_METHODS).map(([k, v]) => `<button type="button" class="chip${k === 'cash' ? ' on' : ''}" data-m="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <label class="field"><span>ملاحظة</span><input class="input" id="ciNote" placeholder="اختياري" /></label>
      <div class="s" style="color:var(--muted);font-size:12px">المبلغ بينزل من ديون العميل وبيدخل الخزينة، وبيبان في كشف حسابه.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'تسجيل التحصيل', cls: 'btn-ok', onClick: async () => {
          const amount = Math.round(num(m.el.querySelector('#ciAmt').value) * 100) / 100;
          if (!(amount > 0)) { toast('اكتب مبلغ', 'err'); return false; }
          if (amount > rest + 0.01) { toast('المبلغ أكبر من الباقي على الفاتورة', 'err'); return false; }
          const dateIso = (m.el.querySelector('#ciDate').value || dk) + 'T12:00:00';
          const note = (m.el.querySelector('#ciNote').value || '').trim();
          try {
            await add('payments', {
              customerId: cur.customerId || null,
              amount,
              date: dateIso,
              method,
              note: note || ('تحصيل فاتورة ' + (cur.number || '')),
              invoiceId: cur.id,
              allocations: [{ invoiceId: cur.id, amount }],
              createdAt: new Date().toISOString(),
            });
            logEvent('invoice_collect', cur.number || '', EGP(amount) + ' — ' + (PAY_METHODS[method] || ''));
            toast('اتسجل التحصيل', 'ok');
            vibrate(24);
            setTimeout(() => {
              m.close();
              if (after) after();
              const fresh = (S.invoices || []).find((i) => i.id === cur.id);
              if (fresh) showInvoice(fresh);
            }, 350);
          } catch (e) {
            console.error(e);
            toast('مش قادر أسجل التحصيل', 'err');
            return false;
          }
        },
      },
    ],
  });
  m.el.querySelectorAll('#ciMethod .chip').forEach((b) => {
    b.onclick = () => {
      method = b.dataset.m;
      m.el.querySelectorAll('#ciMethod .chip').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  return m;
}

export function showInvoice(inv) {
  const ch = inv.channel === 'wholesale' ? 'جملة' : 'قطاعي';
  const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
  const rest = invoiceRemaining(inv);
  const actionsList = [
    { label: 'طباعة', cls: 'btn-ghost', onClick: () => { setTimeout(() => printInvoice(inv), 80); } },
    { label: 'حفظ PDF', cls: 'btn-ghost', onClick: () => { setTimeout(() => printInvoice(inv), 80); } },
    { label: 'واتساب', cls: 'btn-ok', onClick: () => { whatsappInvoice(inv); } },
    { label: 'ابعت كشف حساب', cls: 'btn-ghost', onClick: () => { setTimeout(() => whatsappPreview('كشف حساب الفاتورة ' + (inv.number || ''), invoiceStatementText(inv), inv.customerPhone), 60); } },
    (inv.payment === 'credit' && !inv.canceled && invoiceRemaining(inv) > 0.5)
      ? { label: 'تحصيل', cls: 'btn-ok', onClick: () => { setTimeout(() => collectInvoice(inv), 60); } }
      : null,
    inv.canceled
      ? null
      : { label: 'مرتجع', cls: 'btn-ghost', onClick: () => { setTimeout(() => openReturnModal(inv), 60); } },
    (inv.payment === 'credit' && invoiceRemaining(inv) > 0.5)
      ? { label: 'ابعت تذكير بالمتبقي', cls: 'btn-ghost', onClick: () => { setTimeout(() => whatsappPreview('تذكير بالمتبقي — ' + (inv.customerName || ''), reminderText(inv), inv.customerPhone), 60); } }
      : null,
    inv.canceled
      ? { label: 'الفاتورة ملغية بالفعل', cls: 'btn-ghost', onClick: () => { toast('الفاتورة ملغية بالفعل', 'err'); return false; } }
      : { label: 'تعديل', cls: 'btn-primary', onClick: () => { setTimeout(() => editInvoice(inv), 60); } },
    inv.canceled
      ? null
      : { label: 'إلغاء الفاتورة', cls: 'btn-danger', onClick: () => { setTimeout(() => cancelInvoice(inv), 60); } },
    { label: 'حذف نهائي', cls: 'btn-danger', onClick: () => { setTimeout(() => runDelete('invoice', inv.id), 60); } },
  ].filter(Boolean);

  const m = modal({
    title: 'فاتورة ' + (inv.number || ''),
    body: `<div class="paper-wrap">${invoicePaper(inv)}</div>`,
    actions: actionsList,
  });
  return m;
}


/* ---------- تعديل فاتورة محفوظة (كميات/حذف سطر) ----------
   المخزون بيتظبط بالفرق: قللت الكمية → الباقي يرجع للمخزن، زودت → ينقص من المخزن.
   الاستثناء المبرر الوحيد لقاعدة «مفيش زيادة رصيد إلا من زرار إضافة بضاعة»:
   بضاعة خرجت بفاتورة واتعدلت — بترجع بنفس الكمية بالظبط. */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

export function editInvoice(inv) {
  if (!inv) return null;
  if (inv.canceled) { toast('الفاتورة ملغية — مينفعش تتعدل', 'err'); return null; }
  const orig = (inv.lines || []).map((l) => ({ ...l }));
  if (!orig.length) { toast('الفاتورة ملهاش أصناف', 'err'); return null; }
  const qty = orig.map((l) => num(l.qty));
  const gone = orig.map(() => false);
  const wh = inv.warehouseId;

  const row = (l, i) => {
    const it = itemById(l.itemId);
    const unit = (it && it.unitLabel) || '';
    return `<div class="cart-line cart-edit" data-i="${i}">
      <span class="nm">${esc(String(l.name || '').split('—')[0].trim())}<span class="unit-sm">${esc(unit)} • ${EGP(l.price)}</span></span>
      <span class="stepper">
        <button data-act="minus" aria-label="أنقص">−</button>
        <input class="qty-in" data-qty inputmode="decimal" value="${qtyTxt(l.qty)}" aria-label="الكمية" />
        <button data-act="plus" aria-label="زود">+</button>
      </span>
      <span class="end" data-line="${i}" style="min-width:70px;text-align:left">${EGP(l.total)}</span>
      <button class="line-del" data-del="${i}" aria-label="مسح">${icon('trash', 'ic-sm')}</button>
    </div>`;
  };

  const m = modal({
    title: 'تعديل فاتورة ' + (inv.number || ''),
    body: `
      <div class="s" style="color:#7A6E5F;font-size:13px;margin-bottom:8px">غيّر الكمية بالسهمين أو اكتب الرقم. المخزون والإجمالي بيتظبطوا لوحدهم.</div>
      <div id="edLines">${orig.map(row).join('')}</div>
      <div class="cart-line" style="border-top:2px solid var(--line);margin-top:8px">
        <span class="nm" style="font-weight:800">الإجمالي الجديد</span>
        <span class="end" id="edTotal" style="font-size:20px;font-weight:900">${EGP(inv.total)}</span>
      </div>
      <div id="edHint" class="s" style="color:#7A6E5F;font-size:12px"></div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ التعديل', cls: 'btn-primary', onClick: () => { doSave(); return false; }
      },
    ],
  });

  async function doSave() {
          const lines = [];
          const moves = [];
          orig.forEach((l, i) => {
            if (gone[i]) {
              if (num(l.qty) > 0) moves.push({ itemId: l.itemId, dir: 'in', qty: num(l.qty) });
              return;
            }
            const q = r3(num(qty[i]));
            if (q <= 0) {
              if (num(l.qty) > 0) moves.push({ itemId: l.itemId, dir: 'in', qty: num(l.qty) });
              return;
            }
            lines.push({ ...l, qty: q, total: r2(q * num(l.price)) });
            const d = r3(q - num(l.qty));
            if (Math.abs(d) > 0.0001) moves.push({ itemId: l.itemId, dir: d > 0 ? 'out' : 'in', qty: Math.abs(d) });
          });
          if (!lines.length) { toast('لازم يفضل صنف واحد على الأقل — للإلغاء الكامل اضغط «إلغاء الفاتورة»', 'err'); return false; }
          for (const mv of moves.filter((x) => x.dir === 'out')) {
            const have = stockOf(mv.itemId, wh);
            if (mv.qty > have + 0.0001) {
              const it = itemById(mv.itemId);
              toast('الرصيد مش كفاية لـ ' + ((it && it.name) || 'الصنف'), 'err');
              return false;
            }
          }
          try {
            const now = new Date().toISOString();
            const newTotal = r2(lines.reduce((a, l) => a + l.total, 0) - num(inv.discount));
            // المدفوع: مندفوع وقت البيع + الدفعات المخصصة — لازم يفضل مظبوط
            let paid = r2(num(inv.paidAmount));
            let notes = [];
            const alloc = allocatedTo(inv.id);
            if (r2(paid + alloc) > newTotal) {
              paid = r2(Math.min(paid, newTotal));
              let cap = r2(newTotal - paid);
              for (const p of S.payments) {
                const allocs = allocationsOf(p);
                if (!allocs.some((a) => a.invoiceId === inv.id)) continue;
                let changed = false;
                const next = allocs.map((a) => {
                  if (a.invoiceId !== inv.id) return a;
                  const allowed = r2(Math.min(num(a.amount), Math.max(0, cap)));
                  cap = r2(cap - allowed);
                  if (allowed !== num(a.amount)) changed = true;
                  return { ...a, amount: allowed };
                }).filter((a) => num(a.amount) > 0 || a.invoiceId !== inv.id);
                if (changed) await update('payments', p.id, { allocations: next });
              }
              notes.push('اتخصم من المدفوع فرق ' + EGP(r2(inv.total - newTotal)) + ' عشان الفاتورة بقت أصغر');
            }
            for (const mv of moves) {
              await add('movements', {
                id: 'mve-' + inv.id + '-' + mv.itemId + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                itemId: mv.itemId,
                warehouseId: wh,
                dir: mv.dir,
                reason: 'sale_edit',
                qty: mv.qty,
                date: now,
                refType: 'invoice',
                refId: inv.id,
                note: 'تعديل فاتورة ' + (inv.number || ''),
              });
            }
            await update('invoices', inv.id, { lines, total: newTotal, paidAmount: paid, editedAt: now });
            logEvent('invoice_edit', inv.number || '', 'الإجمالي بقى ' + Math.round(newTotal) + ' ج');
            m.close();
            toast('اتعدلت الفاتورة', 'ok');
            if (notes.length) setTimeout(() => toast(notes[0], 'err'), 400);
            return true;
          } catch (e) {
            console.error(e);
            toast('مش قادر أعدّل الفاتورة', 'err');
            return false;
          }
  }

  const el = m.el;
  const refresh = () => {
    let total = 0;
    let back = 0;
    let take = 0;
    orig.forEach((l, i) => {
      const cell = el.querySelector('[data-line="' + i + '"]');
      const q = gone[i] ? 0 : num(qty[i]);
      const lineTotal = r2(q * num(l.price));
      if (cell) cell.textContent = gone[i] ? '—' : EGP(lineTotal);
      total += lineTotal;
      const d = r3(q - num(l.qty));
      if (d < 0) back += Math.abs(d); else take += d;
    });
    const t = r2(total - num(inv.discount));
    const tEl = el.querySelector('#edTotal');
    if (tEl) tEl.textContent = EGP(t);
    const h = el.querySelector('#edHint');
    if (h) {
      const parts = [];
      if (back > 0) parts.push('يرجع للمخزن ' + qtyTxt(r3(back)));
      if (take > 0) parts.push('يتخصم من المخزن ' + qtyTxt(r3(take)));
      if (r2(num(inv.total)) !== t) parts.push('الإجمالي كان ' + EGP(inv.total));
      h.textContent = parts.join(' • ');
    }
  };

  orig.forEach((l, i) => {
    const rowEl = el.querySelector('[data-i="' + i + '"]');
    const inp = rowEl.querySelector('[data-qty]');
    rowEl.querySelectorAll('.stepper button').forEach((b) => {
      b.onclick = () => {
        const cur = num(qty[i]);
        const next = b.dataset.act === 'plus' ? r3(cur + 1) : r3(cur - 1);
        qty[i] = Math.max(0, next);
        inp.value = qtyTxt(qty[i]);
        refresh();
      };
    });
    inp.oninput = () => { qty[i] = num(inp.value); refresh(); };
    rowEl.querySelector('[data-del]').onclick = () => {
      gone[i] = true;
      rowEl.style.opacity = '.45';
      inp.disabled = true;
      rowEl.querySelectorAll('.stepper button').forEach((b) => { b.disabled = true; });
      refresh();
    };
  });
  refresh();
  return m;
}

/* ---------- إلغاء فاتورة محفوظة (يرجّع الكميات للمخزن) ----------
   استثناء واحد مبرر لقاعدة «مفيش زيادة رصيد إلا من زرار إضافة بضاعة في المخزن»:
   البضاعة اللي خرجت بفاتورة واتلغت ما اتبعتتش، فبترجع بنفس الكمية بالظبط.
   ممنوع أي زيادة رصيد تانية من أي مكان تاني في البرنامج. */
export async function cancelInvoice(inv) {
  if (inv.canceled) { toast('الفاتورة ملغية بالفعل', 'err'); return false; }
  const ok = await confirmBox('إلغاء الفاتورة', 'الفاتورة هتتحول لـ«ملغية» وترجع الكميات للمخزن، ولو آجل هيتشال من ديون العميل. متأكد؟', 'الغي الفاتورة', true);
  if (!ok) return false;
  try {
    const now = new Date().toISOString();
    for (const l of inv.lines || []) {
      await add('movements', {
        id: 'mvc-' + inv.id + '-' + l.itemId,
        itemId: l.itemId,
        warehouseId: inv.warehouseId,
        dir: 'in',
        reason: 'sale_cancel',
        qty: num(l.qty),
        date: now,
        refType: 'invoice',
        refId: inv.id,
        note: 'إلغاء فاتورة ' + (inv.number || ''),
      });
    }
    // المرتجعات المربوطة بالفاتورة تتشال معاها (بترجع cancelled + حركاتها تتلغي)
    const linkedRets = (S.returns || []).filter((r) => r.invoiceId === inv.id && !r.canceled);
    for (const r of linkedRets) {
      for (const m of (S.movements || []).filter((x) => x.refType === 'return' && x.refId === r.id && !x.canceled)) {
        await update('movements', m.id, { canceled: true, canceledAt: now });
      }
      await update('returns', r.id, {
        canceled: true,
        canceledAt: now,
        canceledWith: inv.id,
        note: ((r.note || '') ? r.note + ' — ' : '') + 'اتشال مع إلغاء الفاتورة ' + (inv.number || ''),
      });
      logEvent('return_cancel', r.number || '', 'مع إلغاء فاتورة ' + (inv.number || ''));
    }
    await update('invoices', inv.id, { canceled: true, canceledAt: now });
    // لو الفاتورة كانت من بضاعة أمانة: الكميات ترجع لرصيد الأمانة عند المحل
    if (inv.fromConsignment) {
      const cons = (S.consignments || []).find((c) => c.id === inv.fromConsignment);
      if (cons) {
        const nl = (cons.lines || []).map((l) => {
          const hit = (inv.lines || []).find((x) => x.itemId === l.itemId);
          return hit ? { ...l, soldQty: Math.max(0, Math.round((num(l.soldQty) - num(hit.qty)) * 1000) / 1000) } : l;
        });
        await update('consignments', cons.id, { lines: nl, invoiceIds: (cons.invoiceIds || []).filter((x) => x !== inv.id) });
      }
    }
    // الطلبية اللي عملت الفاتورة ترجع مفتوحة
    for (const o of (S.orders || []).filter((x) => x.invoiceId === inv.id)) {
      await update('orders', o.id, { status: 'open', invoiceId: '', invoiceNumber: '', doneAt: '' });
    }
    logEvent('invoice_cancel', inv.number || '', inv.customerName || '');
    toast('اتلغت ورجعت للمخزن', 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('مش قادر ألغي الفاتورة', 'err');
    return false;
  }
}

export const deleteInvoice = cancelInvoice;
