// الخلايا: تغذية وعلاج وضم وفحص وملكات — وتسجيل سريع وتذكير بالمعاد
import { S, hiveDue, lastHiveOf } from '../state.js?v=1797949697';
import { add, update } from '../db.js?v=1797949697';
import { esc, num, toast, vibrate, dayKey, todayKey, toDate } from '../util.js?v=1797949697';
import { icon } from '../icons.js?v=1797949697';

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

/* بنحفظ اللي المستخدم كتبه قبل أي إعادة رسم (تغيير النوع أو التذكير) */
function capture(el) {
  const c = el.querySelector('#hCount');
  const n = el.querySelector('#hNote');
  if (c) countDraft = c.value;
  if (n) noteDraft = n.value;
}

const typeOf = (id) => TYPES.find((t) => t.id === id) || TYPES[0];
const dm = (v) => {
  const d = toDate(v);
  return d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') : '';
};

export function render(el) {
  const logs = (S.hiveLogs || []).slice().sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
  const due = hiveDue();
  const last = {};
  TYPES.forEach((t) => { last[t.id] = lastHiveOf(t.id); });
  const t = typeOf(type);
  const prevCount = (last[type] && num(last[type].hives)) || 0;

  el.innerHTML = `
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
      <label class="field"><span>ملاحظة (اختياري)</span>
        <input class="input" id="hNote" placeholder="${esc(t.ph)}" value="${esc(noteDraft)}" />
      </label>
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
        return `<div class="list-row" style="cursor:default">
          <span class="ico-box">${icon(tt.ic)}</span>
          <span class="grow">
            <span class="t">${tt.label}${l.note ? ' — ' + esc(l.note) : ''}</span>
            <span class="s">${esc(dm(l.date))} • ${num(l.hives)} خلية${l.remindAt ? (l.remindDone ? ' • اتعمل التذكير' : ' • فكّرني ' + esc(dm(l.remindAt))) : ''}</span>
          </span>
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
  el.querySelectorAll('[data-done]').forEach((b) => {
    b.onclick = async () => {
      try { await update('hiveLogs', b.dataset.done, { remindDone: true }); vibrate(10); toast('تمام', 'ok'); }
      catch (e) { console.error(e); toast('مش قادر أحدّث التذكير', 'err'); }
      render(el);
    };
  });
  const saveBtn = el.querySelector('#saveBtn');
  saveBtn.onclick = () => save(el);
}

async function save(el) {
  const count = num(el.querySelector('#hCount').value);
  const dateKey = el.querySelector('#hDate').value || todayKey();
  const note = el.querySelector('#hNote').value.trim();
  const t = typeOf(type);
  if (!count || count <= 0) { toast('اكتب عدد الخلايا', 'err'); el.querySelector('#hCount').focus(); return; }
  const doc = {
    type,
    hives: count,
    note,
    date: dateKey,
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
    vibrate(14);
    toast('اتسجل: ' + t.label + ' ' + count + ' خلية', 'ok');
    remindDays = 0;
    countDraft = null;
    noteDraft = '';
  } catch (e) {
    console.error(e);
    toast('مش قادر أسجل', 'err');
  }
  render(el);
}

function saveBtnBusy(el, busy) {
  const b = el.querySelector('#saveBtn');
  if (!b) return;
  b.disabled = busy;
  if (busy) b.textContent = 'بيسجل…';
}
