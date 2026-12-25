// الخلايا: تغذية وعلاج وضم وفحص وملكات — وتسجيل سريع وتذكير بالمعاد وتكلفة مربوطة بالمصاريف
import { S, hiveDue, lastHiveOf, activeWarehouses, mainWarehouse, hiveCostOf, hiveExpenseId, hiveExpensesTotal, hiveExpensesIn, hiveAvgCost, warehouseName, isHiveExpense } from '../state.js?v=1798157000';
import { add, update, remove } from '../db.js?v=1798157000';
import { esc, EGP, num, toast, vibrate, dayKey, todayKey, toDate, monthStart, modal, confirmBox, uid } from '../util.js?v=1798157000';
import { icon } from '../icons.js?v=1798157000';
import { delBtn } from '../purge.js?v=1798157000';

const TYPES = [
  { id: 'feed', label: 'تغذية', ic: 'arrowIn', ph: 'سكر / شراب' },
  { id: 'treat', label: 'علاج', ic: 'alert', ph: 'الفاروا / نوزيما' },
  { id: 'merge', label: 'ضم', ic: 'transfer', ph: 'ضم خليتين' },
  { id: 'check', label: 'فحص', ic: 'check', ph: 'فحص دوري' },
  { id: 'queens', label: 'ملكات', ic: 'user', ph: 'تغيير ملكة' },
];
const REMIND = [{ d: 0, label: 'بدون' }, { d: 3, label: '3 أيام' }, { d: 7, label: '7 أيام' }, { d: 14, label: '14 يوم' }];

let type = 'feed';
let remindDays = 0;
let countDraft = null;
let noteDraft = '';
let costDraft = '';
let whDraft = '';

/* بنحفظ اللي المستخدم كتبه قبل أي إعادة رسم (تغيير النوع أو التذكير) */
function capture(el) {
  const c = el.querySelector('#hCount');
  const n = el.querySelector('#hNote');
  const k = el.querySelector('#hCost');
  const w = el.querySelector('#hWh');
  if (c) countDraft = c.value;
  if (n) noteDraft = n.value;
  if (k) costDraft = k.value;
  if (w) whDraft = w.value;
}

const typeOf = (id) => TYPES.find((t) => t.id === id) || TYPES[0];
const dm = (v) => {
  const d = toDate(v);
  return d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') : '';
};
const whs = () => {
  const list = activeWarehouses();
  return list.length ? list : [mainWarehouse()];
};
/* وصف المصروف اللي بيتسجل لوحده من سجل الخلية */
function expenseNote(log) {
  const t = typeOf(log.type);
  const parts = [t.label];
  if (num(log.hives) > 0) parts.push(num(log.hives) + ' خلية');
  if (log.note) parts.push(String(log.note).trim());
  return parts.join(' • ');
}

/* المصروف بيتظبط مع سجل الخلية: يتعمل، يتعدل، أو يتشال — من غير تكرار */
async function syncExpense(log) {
  if (!log || !log.id) return;
  const id = hiveExpenseId(log.id);
  const cost = hiveCostOf(log);
  const existing = (S.expenses || []).find((e) => e.id === id);
  if (cost > 0) {
    const data = {
      id,
      category: 'خلايا',
      amount: cost,
      date: (dayKey(log.date || todayKey())) + 'T12:00:00',
      note: expenseNote(log),
      source: 'hive',
      hiveLogId: log.id,
      warehouseId: log.warehouseId || '',
      auto: true,
    };
    if (existing) await update('expenses', id, data);
    else await add('expenses', data);
  } else if (existing) {
    await remove('expenses', id);
  }
}

export function render(el) {
  const logs = (S.hiveLogs || []).slice().sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
  const due = hiveDue();
  const last = {};
  TYPES.forEach((t) => { last[t.id] = lastHiveOf(t.id); });
  const t = typeOf(type);
  const prevCount = (last[type] && num(last[type].hives)) || 0;

  const now = new Date();
  const seasonStart = toDate((S.settings && S.settings.seasonStart) || '2026-11-01') || monthStart(now);
  const monthSpend = hiveExpensesTotal(hiveExpensesIn(monthStart(now), now));
  const seasonSpend = hiveExpensesTotal(hiveExpensesIn(seasonStart, now));
  const avg = hiveAvgCost();
  const avgBasis = avg.basis === 'hives'
    ? 'على ' + avg.hives + ' خلية'
    : avg.basis === 'ops'
      ? 'متوسط العملية (' + avg.ops + ' عملية)'
      : 'لسه مفيش تكاليف';
  const whList = whs();
  const curWh = whDraft || (whList[0] && whList[0].id) || '';

  el.innerHTML = `
    <div class="stats stats3" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">صرفت الشهر ده</div><div class="v">${EGP(monthSpend)}</div></div>
      <div class="stat"><div class="k">صرفت الموسم ده</div><div class="v">${EGP(seasonSpend)}</div></div>
      <div class="stat blue"><div class="k">متوسط تكلفة الخلية</div><div class="v">${EGP(avg.value)}</div>
        <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">${esc(avgBasis)}</div></div>
    </div>

    ${due.length ? `
      <div class="card hive-due" style="background:#FFF4E0;border-color:#EFD6A8;padding:12px">
        ${due.map((d) => {
          const tt = typeOf(d.type);
          const late = d.remindAt < todayKey();
          return `<div class="row" style="gap:8px;align-items:center;${due.indexOf(d) ? 'margin-top:8px;border-top:1px dashed #EFD6A8;padding-top:8px' : ''}">
            <span class="grow" style="min-width:0">
              <span style="display:block;font-weight:800;font-size:14px;color:#8A5A08">${late ? 'متأخر' : 'مستحق النهاردة'}: ${esc(tt.label)}${d.note ? ' ' + esc(d.note) : ''} (${num(d.hives)} خلية)</span>
              <span style="display:block;font-size:12px;color:#A98A50">كان المفروض ${esc(dm(d.remindAt))}</span>
            </span>
            <button class="btn btn-ghost btn-sm" data-done="${esc(d.id)}" style="flex:0 0 auto">تم</button>
          </div>`;
        }).join('')}
      </div>` : ''}

    <div class="card" style="padding:14px">
      <div class="sec-title" style="margin:0 0 10px"><h2>سجل جديد</h2><span class="hint">${esc(t.label)}</span></div>
      <div class="seg" id="typeSeg">
        ${TYPES.map((x) => `<button data-t="${x.id}" class="${x.id === type ? 'on' : ''}">${x.label}</button>`).join('')}
      </div>
      <div class="row" style="gap:8px;margin-top:12px">
        <label class="field" style="flex:1;margin:0"><span>عدد الخلايا</span>
          <input class="input" id="hCount" type="number" inputmode="numeric" min="0" step="1" value="${esc(countDraft !== null ? countDraft : (prevCount || ''))}" placeholder="0" style="text-align:center;font-weight:800" />
        </label>
        <label class="field" style="flex:1;margin:0"><span>التاريخ</span>
          <input class="input" id="hDate" type="date" value="${todayKey()}" />
        </label>
      </div>
      <div class="row" style="gap:8px">
        <label class="field" style="flex:1;margin:0"><span>التكلفة (اختياري)</span>
          <input class="input" id="hCost" inputmode="decimal" value="${esc(costDraft)}" placeholder="0 ج" style="text-align:center;font-weight:800" />
        </label>
        <label class="field" style="flex:1;margin:0"><span>المنحل / المخزن</span>
          <select class="input" id="hWh">
            ${whList.map((w) => `<option value="${esc(w.id)}" ${w.id === curWh ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      <label class="field"><span>ملاحظة (اختياري)</span>
        <input class="input" id="hNote" placeholder="${esc(t.ph)}" value="${esc(noteDraft)}" />
      </label>
      <div class="s" style="font-size:12.5px;color:var(--muted);margin:-2px 0 10px">لو كتبت تكلفة، بتتسجل مصروف لوحده في شاشة المصاريف ببند «خلايا» — ولو عدّلت الرقم أو مسحت السجل، المصروف يتعدل أو يتشال معاه.</div>
      ${(type === 'treat' || type === 'feed') ? `
        <div style="font-size:13px;color:var(--muted);font-weight:700;margin:2px 0 8px">فكّرني بعد</div>
        <div class="seg" id="remSeg" style="margin-bottom:12px">
          ${REMIND.map((r) => `<button data-d="${r.d}" class="${r.d === remindDays ? 'on' : ''}">${r.label}</button>`).join('')}
        </div>` : ''}
      <button class="btn btn-primary btn-xl btn-block" id="saveBtn">${icon('check', 'ic-sm')} حفظ</button>
    </div>

    <div class="sec-title"><h2>آخر مرة</h2></div>
    <div class="list">
      ${TYPES.map((x) => `
        <div class="list-row" style="cursor:default">
          <span class="ico-box">${icon(x.ic)}</span>
          <span class="grow"><span class="t">${x.label}</span>
            <span class="s">${last[x.id] ? 'آخر مرة: ' + dm(last[x.id].date) + ' — ' + num(last[x.id].hives) + ' خلية' + (last[x.id].note ? ' • ' + esc(last[x.id].note) : '') : 'لسه متسجلش'}</span>
          </span>
        </div>`).join('')}
    </div>

    <div class="sec-title"><h2>السجل</h2><span class="hint">${logs.length}</span></div>
    ${logs.length ? `<div class="list">
      ${logs.slice(0, 60).map((l) => {
        const tt = typeOf(l.type);
        const c = hiveCostOf(l);
        return `<div class="list-row" data-log="${esc(l.id)}" style="cursor:pointer">
          <span class="ico-box">${icon(tt.ic)}</span>
          <span class="grow">
            <span class="t">${tt.label}${l.note ? ' — ' + esc(l.note) : ''}</span>
            <span class="s">${esc(dm(l.date))} • ${num(l.hives)} خلية${l.warehouseId ? ' • ' + esc(warehouseName(l.warehouseId)) : ''}${l.remindAt ? (l.remindDone ? ' • اتعمل التذكير' : ' • فكّرني ' + esc(dm(l.remindAt))) : ''}</span>
          </span>
          ${c > 0 ? `<span class="end">${EGP(c)}</span>` : ''}
          ${delBtn('hiveLog', l.id, true)}
        </div>`;
      }).join('')}
    </div>` : '<div class="empty">لسه مفيش حاجة متسجلة — سجّل أول تغذية أو علاج</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#typeSeg button').forEach((b) => {
    b.onclick = () => {
      capture(el);
      if (b.dataset.t !== type) countDraft = null;
      type = b.dataset.t;
      if (type !== 'treat' && type !== 'feed') remindDays = 0;
      render(el);
    };
  });
  const remSeg = el.querySelector('#remSeg');
  if (remSeg) remSeg.querySelectorAll('button').forEach((b) => {
    b.onclick = () => { capture(el); remindDays = num(b.dataset.d); render(el); };
  });
  const cIn = el.querySelector('#hCount');
  if (cIn) cIn.oninput = () => { countDraft = cIn.value; };
  const nIn = el.querySelector('#hNote');
  if (nIn) nIn.oninput = () => { noteDraft = nIn.value; };
  const kIn = el.querySelector('#hCost');
  if (kIn) kIn.oninput = () => { costDraft = kIn.value; };
  const wIn = el.querySelector('#hWh');
  if (wIn) wIn.onchange = () => { whDraft = wIn.value; };
  el.querySelectorAll('[data-done]').forEach((b) => {
    b.onclick = async () => {
      try { await update('hiveLogs', b.dataset.done, { remindDone: true }); vibrate(10); toast('تمام', 'ok'); }
      catch (e) { console.error(e); toast('مش قادر أحدّث التذكير', 'err'); }
      render(el);
    };
  });
  el.querySelectorAll('[data-log]').forEach((row) => {
    row.onclick = () => {
      const log = (S.hiveLogs || []).find((l) => l.id === row.dataset.log);
      if (log) editModal(log, () => render(el));
    };
  });
  const saveBtn = el.querySelector('#saveBtn');
  saveBtn.onclick = () => save(el);
}

async function save(el) {
  const count = num(el.querySelector('#hCount').value);
  const dateKey = el.querySelector('#hDate').value || todayKey();
  const note = el.querySelector('#hNote').value.trim();
  const cost = Math.max(0, num(el.querySelector('#hCost').value));
  const warehouseId = el.querySelector('#hWh').value || '';
  const t = typeOf(type);
  if (!count || count <= 0) { toast('اكتب عدد الخلايا', 'err'); el.querySelector('#hCount').focus(); return; }
  const logId = uid('hv');
  const doc = {
    id: logId,
    type,
    hives: count,
    note,
    date: dateKey,
    cost: cost > 0 ? Math.round(cost * 100) / 100 : null,
    warehouseId,
    createdAt: new Date().toISOString(),
    remindAt: null,
    remindDone: false,
  };
  if (remindDays > 0 && (type === 'treat' || type === 'feed')) {
    const d = new Date(dateKey + 'T00:00:00');
    d.setDate(d.getDate() + remindDays);
    doc.remindAt = dayKey(d);
  }
  saveBtnBusy(el, true);
  try {
    await add('hiveLogs', doc);
    if (doc.cost) await syncExpense(doc);
    vibrate(14);
    toast('اتسجل: ' + t.label + ' ' + count + ' خلية' + (doc.cost ? ' — ومصروف ' + EGP(doc.cost) : ''), 'ok');
    remindDays = 0;
    countDraft = null;
    noteDraft = '';
    costDraft = '';
  } catch (e) {
    console.error(e);
    toast('مش قادر أسجل', 'err');
  }
  render(el);
}

/* تعديل سجل خلية أو مسحه — والمصروف المرتبط بيتعدل أو يتشال معاه */
function editModal(log, after) {
  const t = typeOf(log.type);
  const whList = whs();
  const m = modal({
    title: t.label + ' — ' + dm(log.date),
    body: `
      <div class="grid2">
        <label class="field"><span>عدد الخلايا</span>
          <input class="input" id="ehCount" type="number" inputmode="numeric" min="0" step="1" value="${num(log.hives)}" style="text-align:center;font-weight:800" />
        </label>
        <label class="field"><span>التاريخ</span>
          <input class="input" id="ehDate" type="date" value="${dayKey(log.date || todayKey())}" />
        </label>
      </div>
      <div class="grid2">
        <label class="field"><span>التكلفة (ج)</span>
          <input class="input" id="ehCost" inputmode="decimal" value="${log.cost != null ? log.cost : ''}" placeholder="فاضية = بدون تكلفة" style="text-align:center;font-weight:800" />
        </label>
        <label class="field"><span>المنحل / المخزن</span>
          <select class="input" id="ehWh">
            <option value="" ${!log.warehouseId ? 'selected' : ''}>بدون</option>
            ${whList.map((w) => `<option value="${esc(w.id)}" ${w.id === log.warehouseId ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      <label class="field"><span>ملاحظة</span>
        <input class="input" id="ehNote" value="${esc(log.note || '')}" placeholder="${esc(t.ph)}" />
      </label>
      <div class="s" style="font-size:12.5px;color:var(--muted)">${hiveCostOf(log) > 0 ? 'المصروف المسجل ' + EGP(hiveCostOf(log)) + ' — بيتعدل مع الرقم ده.' : 'مفيش مصروف مسجل على السجل ده.'}</div>
      <button class="btn btn-danger btn-block" id="delHive" style="margin-top:10px">مسح السجل</button>`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'حفظ', cls: 'btn-primary', onClick: () => { saveEdit(); return false; } },
    ],
  });
  async function saveEdit() {
    const count = num(m.el.querySelector('#ehCount').value);
    if (count <= 0) { toast('اكتب عدد الخلايا', 'err'); m.el.querySelector('#ehCount').focus(); return; }
    const costIn = m.el.querySelector('#ehCost').value.trim();
    const cost = costIn === '' ? 0 : Math.max(0, num(costIn));
    const patch = {
      hives: count,
      date: m.el.querySelector('#ehDate').value || todayKey(),
      cost: cost > 0 ? Math.round(cost * 100) / 100 : null,
      warehouseId: m.el.querySelector('#ehWh').value || '',
      note: m.el.querySelector('#ehNote').value.trim(),
    };
    try {
      await update('hiveLogs', log.id, patch);
      await syncExpense({ ...log, ...patch });
      toast('اتحفظ', 'ok');
      m.close();
      after && after();
    } catch (e) { console.error(e); toast('مش قادر أحفظ', 'err'); }
  }

  const del = m.el.querySelector('#delHive');
  if (del) del.onclick = async () => {
    m.close();
    const linked = hiveCostOf(log) > 0;
    const ok = await confirmBox('مسح السجل', linked ? 'هيتشال معاه المصروف المرتبط (' + EGP(hiveCostOf(log)) + '). متأكد؟' : 'متأكد من مسح السجل ده؟', 'امسح', true);
    if (!ok) return;
    try {
      const expId = hiveExpenseId(log.id);
      if ((S.expenses || []).some((e) => e.id === expId)) await remove('expenses', expId);
      await remove('hiveLogs', log.id);
      toast('اتمسح', 'ok');
      after && after();
    } catch (e) { console.error(e); toast('مش قادر أمسح', 'err'); }
  };
}

function saveBtnBusy(el, busy) {
  const b = el.querySelector('#saveBtn');
  if (!b) return;
  b.disabled = busy;
  if (busy) b.textContent = 'بيسجل…';
}
