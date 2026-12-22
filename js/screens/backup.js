// النسخة الاحتياطية: حفظ كل البيانات في ملف، واسترجاعها
import { S } from '../state.js?v=1797928708';
import { add, remove, update } from '../db.js?v=1797928708';
import { esc, toast, modal, fmtDate, fmtTime, downloadJson } from '../util.js?v=1797928708';

const LAST_KEY = 'manahel-last-backup';
const lastBackupAt = () => { try { return localStorage.getItem(LAST_KEY) || ''; } catch (e) { return ''; } };
const setLastBackupAt = (v) => { try { localStorage.setItem(LAST_KEY, v); } catch (e) {} };
import { icon } from '../icons.js?v=1797928708';

const COLLS = ['items', 'warehouses', 'movements', 'invoices', 'customers', 'payments', 'expenses', 'recurring', 'weeklyReports'];

const two = (n) => String(n).padStart(2, '0');
function stamp() {
  const d = new Date();
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes());
}
const fileName = () => 'نسخة-مناحل-' + stamp() + '.json';

export function buildBackup() {
  const data = { app: 'manahel', version: 1, exportedAt: new Date().toISOString(), collections: {} };
  for (const c of COLLS) data.collections[c] = (S[c] || []).map((r) => ({ ...r }));
  data.collections.settings = S.settings ? [{ ...S.settings }] : [];
  return data;
}

/* بيقبل نسخة جديدة (collections) أو نسخة قديمة (كل مجموعة على مستوى الجذر) */
function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  const src = raw.collections && typeof raw.collections === 'object' ? raw.collections : raw;
  for (const c of [...COLLS, 'settings']) {
    const v = src[c];
    if (Array.isArray(v)) out[c] = v;
    else if (v && typeof v === 'object') out[c] = [{ ...v }];
    else out[c] = [];
  }
  const any = COLLS.some((c) => (out[c] || []).length) || out.settings.length;
  return any ? out : null;
}

const count = (cols) => ({
  items: (cols.items || []).length,
  invoices: (cols.invoices || []).length,
  movements: (cols.movements || []).length,
  customers: (cols.customers || []).length,
  payments: (cols.payments || []).length,
});

export function render(el) {
  const last = lastBackupAt();
  el.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 4px"><h2>نسخة احتياطية</h2></div>
      <div class="s" style="color:#7A6E5F;margin-bottom:12px">ملف واحد فيه كل حاجة: الأصناف، المخزن، الحركات، الفواتير، العملاء، الدفعات، المصاريف والإعدادات.</div>
      <button class="btn btn-primary btn-xl btn-block" id="saveBtn">${icon('download', 'ic-sm')} احفظ نسخة</button>
      <button class="btn btn-ghost btn-block" id="restoreBtn" style="margin-top:10px;min-height:52px">${icon('arrowIn', 'ic-sm')} رجّع من نسخة</button>
      <button class="btn btn-ghost btn-block" id="shareBtn" style="margin-top:10px;min-height:48px">${icon('chat', 'ic-sm')} ابعت النسخة واتساب</button>
      <div class="s" style="color:#8A8078;margin-top:12px;text-align:center" id="lastLine">${last ? 'آخر نسخة اتعملت: ' + fmtDate(last) + ' — ' + fmtTime(last) : 'آخر نسخة اتعملت: مفيش'}</div>
      <input type="file" id="fileInp" accept="application/json,.json" hidden />
    </div>
    <div class="list">
      <div class="list-row"><span class="grow"><span class="t">أصناف</span></span><span class="end">${(S.items || []).length}</span></div>
      <div class="list-row"><span class="grow"><span class="t">حركات المخزن</span></span><span class="end">${(S.movements || []).length}</span></div>
      <div class="list-row"><span class="grow"><span class="t">فواتير</span></span><span class="end">${(S.invoices || []).length}</span></div>
      <div class="list-row"><span class="grow"><span class="t">عملاء</span></span><span class="end">${(S.customers || []).length}</span></div>
      <div class="list-row"><span class="grow"><span class="t">دفعات</span></span><span class="end">${(S.payments || []).length}</span></div>
      <div class="list-row"><span class="grow"><span class="t">مصاريف</span></span><span class="end">${(S.expenses || []).length}</span></div>
    </div>
  `;

  const fileInp = el.querySelector('#fileInp');

  el.querySelector('#saveBtn').onclick = async () => {
    const btn = el.querySelector('#saveBtn');
    btn.disabled = true;
    try {
      const data = buildBackup();
      downloadJson(fileName(), data);
      const now = new Date().toISOString();
      setLastBackupAt(now);
      const line = el.querySelector('#lastLine');
      if (line) line.textContent = 'آخر نسخة اتعملت: ' + fmtDate(now) + ' — ' + fmtTime(now);
      toast('النسخة اتحفظت على جهازك', 'ok');
    } catch (e) {
      console.error(e);
      toast('مشكلة في الحفظ: ' + e.message, 'err');
    }
    btn.disabled = false;
  };

  el.querySelector('#restoreBtn').onclick = () => fileInp.click();

  el.querySelector('#shareBtn').onclick = async () => {
    const data = buildBackup();
    const text = JSON.stringify(data, null, 1);
    try {
      const file = new File([text], fileName(), { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'نسخة احتياطية — مناحل عزة الاسلام' });
        return;
      }
    } catch (e) { /* لو المشاركة مش مدعومة */ }
    downloadJson(fileName(), data);
    toast('النسخة نزلت على الجهاز — ابعتها واتساب من الملفات');
  };

  fileInp.onchange = () => {
    const f = fileInp.files && fileInp.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      let raw = null;
      try { raw = JSON.parse(String(reader.result || '')); } catch (e) { raw = null; }
      const cols = normalize(raw);
      if (!cols) { toast('الملف مش نسخة صالحة', 'err'); fileInp.value = ''; return; }
      askRestore(cols, raw, f.name, el, () => { fileInp.value = ''; });
    };
    reader.onerror = () => toast('مش عارف يقرا الملف', 'err');
    reader.readAsText(f);
  };
}

function askRestore(cols, raw, name, el, done) {
  const c = count(cols);
  const when = raw && raw.exportedAt ? new Date(raw.exportedAt) : null;
  const whenTxt = when && !isNaN(when) ? fmtDate(when) + ' — ' + fmtTime(when) : 'مش معروف';
  const m = modal({
    title: 'رجّع من نسخة',
    body: `
      <div class="s" style="color:#5A4A33;margin-bottom:10px"><span dir="ltr" style="unicode-bidi:isolate">${esc(name || '')}</span></div>
      <div class="list" style="margin-bottom:10px">
        <div class="list-row"><span class="grow"><span class="t">تاريخ النسخة</span></span><span class="end">${esc(whenTxt)}</span></div>
        <div class="list-row"><span class="grow"><span class="t">أصناف</span></span><span class="end">${c.items}</span></div>
        <div class="list-row"><span class="grow"><span class="t">فواتير</span></span><span class="end">${c.invoices}</span></div>
        <div class="list-row"><span class="grow"><span class="t">حركات</span></span><span class="end">${c.movements}</span></div>
        <div class="list-row"><span class="grow"><span class="t">عملاء</span></span><span class="end">${c.customers}</span></div>
      </div>
      <p style="margin:0;color:#C0392B;font-weight:700;font-size:14px">هيتم استبدال البيانات الحالية بالنسخة دي — متأكد؟</p>`,
    actions: [
      { label: 'رجوع', cls: 'btn-ghost', onClick: () => { done && done(); } },
      {
        label: 'رجّع النسخة', cls: 'btn-danger', onClick: () => {
          restore(cols, el).then(() => { done && done(); });
        }
      },
    ],
  });
  return m;
}

export async function applyRestore(cols, adapter, current) {
  const cur = current || {};
  for (const c of COLLS) {
    const rows = cols[c] || [];
    const keep = new Set(rows.map((r) => r.id).filter(Boolean));
    const existing = (cur[c] || (S[c] || [])).map((r) => r.id);
    for (const r of rows) {
      if (!r || !r.id) continue;
      const copy = { ...r };
      const id = copy.id;
      delete copy.id;
      await adapter.add(c, { id, ...copy });
    }
    for (const id of existing) {
      if (!keep.has(id)) await adapter.remove(c, id);
    }
  }
  const stRows = cols.settings || [];
  const st = stRows.find((r) => r.id === 'main') || stRows[0];
  if (st) {
    const copy = { ...st };
    delete copy.id;
    await adapter.update('settings', 'main', copy);
  }
  return count(cols);
}

async function restore(cols, el) {
  const btn = el.querySelector('#restoreBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'بيرجع…'; }
  try {
    // نسخة أمان من الوضع الحالي قبل أي حاجة
    downloadJson('قبل-الاسترجاع-' + stamp() + '.json', buildBackup());
    const c = await applyRestore(cols, { add, remove, update });
    toast('رجعت ' + c.items + ' صنف و' + c.invoices + ' فاتورة', 'ok');
    setTimeout(() => { if (location.hash === '#/backup') render(el); }, 600);
  } catch (e) {
    console.error(e);
    toast('حصلت مشكلة في الاسترجاع: ' + e.message, 'err');
  }
  if (btn) { btn.disabled = false; btn.textContent = 'رجّع من نسخة'; }
}
