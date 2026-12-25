// المصاريف (عادية + دورية)
import { S, expensesTotal, cycleLabel, recurringDue, advanceDue, postDueRecurring, activeWarehouses, isHiveExpense, warehouseName } from '../state.js?v=1798156000';
import { add, update, remove } from '../db.js?v=1798156000';
import { esc, EGP, num, toast, modal, fmtDate, dayKey, confirmBox } from '../util.js?v=1798156000';
import { purgeExpense, selBox, selBar, bindSelection, delBtn, runDelete } from '../purge.js?v=1798156000';
import { icon } from '../icons.js?v=1798156000';
import { logEvent } from '../audit.js?v=1798156000';

let tab = 'normal';
let whFilter = 'all';
const sel = new Set();
const CATS = ['إيجار', 'كهربا', 'عمالة', 'نقل ومواصلات', 'علف وتغذية', 'علاج وخلايا', 'اشتراكات', 'صيانة', 'أخرى'];

export function render(el) {
  const all = S.expenses.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  const whs = activeWarehouses();
  const rows = whFilter === 'all' ? all
    : whFilter === '__none' ? all.filter((e) => !e.warehouseId)
      : all.filter((e) => (e.warehouseId || '') === whFilter);
  const month = rows.filter((e) => dayKey(e.date).slice(0, 7) === dayKey(new Date()).slice(0, 7));
  const hivePart = rows.filter(isHiveExpense);
  const due = S.recurring.filter((r) => recurringDue(r));

  el.innerHTML = `
    <div class="seg" style="margin-bottom:12px">
      <button data-t="normal" class="${tab === 'normal' ? 'on' : ''}">مصاريف</button>
      <button data-t="rec" class="${tab === 'rec' ? 'on' : ''}">دورية</button>
    </div>

    ${tab === 'normal' ? `
      <div class="stats" style="margin-bottom:12px">
        <div class="stat amber"><div class="k">مصاريف الشهر</div><div class="v">${EGP(expensesTotal(month))}</div></div>
        <div class="stat"><div class="k">إجمالي المسجل</div><div class="v">${EGP(expensesTotal(rows))}</div></div>
        <div class="stat blue"><div class="k">منها خلايا</div><div class="v">${EGP(expensesTotal(hivePart))}</div></div>
      </div>
      ${whs.length ? `<div class="chips" id="whChips">
        <button type="button" class="chip ${whFilter === 'all' ? 'on' : ''}" data-wh="all">كل المناحل</button>
        ${whs.map((w) => `<button type="button" class="chip ${whFilter === w.id ? 'on' : ''}" data-wh="${esc(w.id)}">${esc(w.name)}</button>`).join('')}
        <button type="button" class="chip ${whFilter === '__none' ? 'on' : ''}" data-wh="__none">بدون منحل</button>
      </div>` : ''}
      <button class="btn btn-primary btn-block" id="addExp" style="margin-bottom:12px">+ مصروف جديد</button>
      ${selBar(rows.filter((e) => sel.has(e.id) && !isHiveExpense(e)).length, rows.filter((e) => sel.has(e.id) && !isHiveExpense(e)).reduce((a, e) => a + num(e.amount), 0))}
      <div class="list">
        ${rows.map((e) => `<div class="list-row" data-eid="${esc(e.id)}" style="cursor:pointer">
          ${isHiveExpense(e) ? '' : selBox(e.id, sel.has(e.id))}
          <span class="ico-box">${icon(isHiveExpense(e) ? 'box' : 'wallet')}</span>
          <span class="grow"><span class="t">${esc(e.category || 'مصروف')}${isHiveExpense(e) ? ' <span class="badge" style="font-size:10px">من سجل الخلايا</span>' : ''}</span><span class="s">${fmtDate(e.date)}${e.note ? ' • ' + esc(e.note) : ''}${e.warehouseId ? ' • ' + esc(warehouseName(e.warehouseId)) : ''}${e.auto && !isHiveExpense(e) ? ' • تلقائي' : ''}</span></span>
          <span class="end">${EGP(e.amount)}</span>
          ${isHiveExpense(e) ? '' : delBtn('expense', e.id, true)}
        </div>`).join('')}
      </div>
      ${rows.length === 0 ? '<div class="empty">مفيش مصاريف مسجلة</div>' : ''}
    ` : `
      ${due.length ? `<div class="card" style="background:#FFF6E3;border-color:#F0D9AE;margin-bottom:12px">
        <b>مستحق دلوقتي:</b> ${due.map((r) => esc(r.name) + ' — ' + EGP(r.amount)).join(' • ')}
        <button class="btn btn-primary btn-sm btn-block" id="postDue" style="margin-top:10px">سجّل المستحق في المصاريف</button>
      </div>` : ''}
      <button class="btn btn-primary btn-block" id="addRec" style="margin-bottom:12px">+ مصروف دوري</button>
      <div class="list">
        ${S.recurring.map((r) => `<div class="list-row" data-rid="${r.id}" style="cursor:pointer">
          <span class="ico-box">${icon('transfer')}</span>
          <span class="grow">
            <span class="t">${esc(r.name)}</span>
            <span class="s">${EGP(r.amount)} • ${cycleLabel(r.cycle)} • الاستحقاق ${fmtDate(r.nextDue)}${r.active === false ? ' • موقوف' : ''}</span>
          </span>
          <span class="badge ${recurringDue(r) ? 'danger' : 'ok'}">${recurringDue(r) ? 'مستحق' : 'جاي'}</span>
          ${delBtn('recurring', r.id)}
        </div>`).join('')}
      </div>
      ${S.recurring.length === 0 ? '<div class="empty">مفيش مصاريف دورية — ضيف إيجار أو كهربا أو عمالة</div>' : ''}
    `}
  `;

  el.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { tab = b.dataset.t; render(el); }; });

  const addExp = el.querySelector('#addExp');
  if (addExp) addExp.onclick = () => expenseModal(() => render(el));
  const addRec = el.querySelector('#addRec');
  if (addRec) addRec.onclick = () => recurringModal(null, () => render(el));
  const postDue = el.querySelector('#postDue');
  if (postDue) postDue.onclick = async () => { await postDueRecurring(); toast('اتسجلت', 'ok'); render(el); };

  el.querySelectorAll('[data-eid]').forEach((row) => {
    row.onclick = () => {
      const e = S.expenses.find((x) => x.id === row.dataset.eid);
      if (!e) return;
      if (isHiveExpense(e)) { hiveExpenseInfo(e); return; }
      expenseModal(() => render(el), e);
    };
  });
  bindSelection(el, sel, {
    kind: 'expense',
    allIds: () => rows.filter((e) => !isHiveExpense(e)).map((e) => e.id),
    docsOf: (ids) => ids.map((id) => S.expenses.find((x) => x.id === id)).filter((x) => x && !isHiveExpense(x)),
    rerender: () => render(el),
  });
  const chips = el.querySelector('#whChips');
  if (chips) chips.querySelectorAll('.chip').forEach((b) => {
    b.onclick = () => { whFilter = b.dataset.wh; render(el); };
  });
  el.querySelectorAll('[data-rid]').forEach((row) => {
    row.onclick = () => {
      const r = S.recurring.find((x) => x.id === row.dataset.rid);
      if (r) recurringModal(r, () => render(el));
    };
  });
}

/* مصروف جاي من سجل خلايا: التعديل والمسح من شاشة الخلايا عشان ما يحصلش تكرار */
function hiveExpenseInfo(e) {
  const m = modal({
    title: 'مصروف خلايا',
    body: `<p style="margin:0 0 8px;color:#5A4A33;font-size:15px">المصروف ده اتسجل لوحده من سجل الخلايا${e.note ? ' (' + esc(e.note) + ')' : ''} بمبلغ ${EGP(e.amount)}.</p>
      <p style="margin:0;color:#7A6E5F;font-size:13px">عشان يفضل مربوط بالسجل ومفيش صفوف مكررة، تعدّله أو تمسحه من شاشة الخلايا نفسها.</p>`,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost' },
      { label: 'افتح الخلايا', cls: 'btn-primary', onClick: () => { m.close(); location.hash = '#/hives'; } },
    ],
  });
  return m;
}

function expenseModal(after, existing) {
  const e = existing || {};
  const m = modal({
    title: existing ? 'تعديل مصروف' : 'مصروف جديد',
    body: `
      <label class="field"><span>البند</span>
        <input class="input" id="eCat" list="cats" placeholder="إيجار، كهربا…" value="${esc(e.category || '')}" />
        <datalist id="cats">${CATS.map((c) => `<option value="${c}">`).join('')}</datalist>
      </label>
      <div class="grid2">
        <label class="field"><span>المبلغ</span><input class="input" id="eAmt" inputmode="decimal" value="${e.amount != null ? e.amount : ''}" placeholder="0" /></label>
        <label class="field"><span>التاريخ</span><input class="input" id="eDate" type="date" value="${e.date ? dayKey(e.date) : dayKey(new Date())}" /></label>
      </div>
      <label class="field"><span>ملاحظة</span><input class="input" id="eNote" value="${esc(e.note || '')}" placeholder="اختياري" /></label>
      ${activeWarehouses().length ? `<label class="field"><span>المنحل / المخزن (اختياري)</span>
        <select class="input" id="eWh">
          <option value="" ${!e.warehouseId ? 'selected' : ''}>بدون</option>
          ${activeWarehouses().map((w) => `<option value="${esc(w.id)}" ${w.id === e.warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select></label>` : ''}
      ${existing ? '<button class="btn btn-danger btn-block" id="delExp">حذف المصروف</button>' : ''}`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const amount = num(m.el.querySelector('#eAmt').value);
          const category = m.el.querySelector('#eCat').value.trim();
          if (amount <= 0) { toast('اكتب مبلغ', 'err'); return false; }
          const whSel = m.el.querySelector('#eWh');
          const data = {
            category: category || 'مصروف', amount,
            date: (m.el.querySelector('#eDate').value || dayKey(new Date())) + 'T12:00:00',
            note: m.el.querySelector('#eNote').value.trim(),
            warehouseId: whSel ? whSel.value : '',
          };
          if (existing) await update('expenses', existing.id, data);
          else await add('expenses', data);
          logEvent(existing ? 'expense_edit' : 'expense_new', data.category, amount + ' ج');
          toast('اتحفظ', 'ok');
          after && after();
        }
      },
    ],
  });
  const del = m.el.querySelector('#delExp');
  if (del) del.onclick = async () => {
    m.close();
    const ok = await purgeExpense(existing.id);
    if (ok && after) after();
  };
}

function recurringModal(existing, after) {
  const r = existing || {};
  const m = modal({
    title: existing ? 'تعديل مصروف دوري' : 'مصروف دوري',
    body: `
      <label class="field"><span>الاسم</span><input class="input" id="rName" value="${esc(r.name || '')}" placeholder="إيجار المخزن، كهربا…" /></label>
      <div class="grid2">
        <label class="field"><span>المبلغ</span><input class="input" id="rAmt" inputmode="decimal" value="${r.amount != null ? r.amount : ''}" placeholder="0" /></label>
        <label class="field"><span>الدورة</span>
          <select class="input" id="rCycle">
            <option value="monthly" ${r.cycle === 'monthly' || !r.cycle ? 'selected' : ''}>كل شهر</option>
            <option value="weekly" ${r.cycle === 'weekly' ? 'selected' : ''}>كل أسبوع</option>
            <option value="yearly" ${r.cycle === 'yearly' ? 'selected' : ''}>كل سنة</option>
          </select>
        </label>
      </div>
      <label class="field"><span>البند</span><input class="input" id="rCat" list="cats2" value="${esc(r.category || '')}" placeholder="إيجار…" />
        <datalist id="cats2">${CATS.map((c) => `<option value="${c}">`).join('')}</datalist>
      </label>
      <label class="field"><span>تاريخ أول استحقاق</span><input class="input" id="rDue" type="date" value="${r.nextDue ? dayKey(r.nextDue) : dayKey(new Date())}" /></label>
      ${existing ? `<label class="field"><span>الحالة</span>
        <select class="input" id="rActive">
          <option value="1" ${r.active !== false ? 'selected' : ''}>شغال</option>
          <option value="0" ${r.active === false ? 'selected' : ''}>موقوف</option>
        </select></label>
      <button class="btn btn-danger btn-block" id="delRec">حذف المصروف الدوري</button>` : ''}
      <div class="s" style="color:#7A6E5F;font-size:13px;margin-top:6px">البرنامج بيسجله لوحده في المصاريف أول ما تفتح البرنامج في يوم الاستحقاق.</div>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#rName').value.trim();
          const amount = num(m.el.querySelector('#rAmt').value);
          if (!name || amount <= 0) { toast('اكتب الاسم والمبلغ', 'err'); return false; }
          const data = {
            name, amount,
            cycle: m.el.querySelector('#rCycle').value,
            category: m.el.querySelector('#rCat').value.trim() || name,
            nextDue: (m.el.querySelector('#rDue').value || dayKey(new Date())) + 'T09:00:00',
            active: existing ? m.el.querySelector('#rActive').value === '1' : true,
          };
          if (existing) await update('recurring', existing.id, data);
          else await add('recurring', data);
          toast('اتحفظ', 'ok');
          after && after();
        }
      },
    ],
  });
  const del = m.el.querySelector('#delRec');
  if (del) del.onclick = async () => {
    m.close();
    const ok = await runDelete('recurring', existing.id);
    if (ok) after && after();
  };
}
