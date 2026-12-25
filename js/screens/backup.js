// النسخة الاحتياطية: حفظ كل البيانات في ملف، واسترجاعها
import { S, COLLS } from '../state.js?v=1798156000';

// كل المجموعات ما عدا الإعدادات (بتتحفظ لوحدها)
const DATA_COLLS = COLLS.filter((c) => c !== 'settings');
import { add, remove, update } from '../db.js?v=1798156000';
import { esc, toast, modal, fmtDate, fmtTime, downloadJson } from '../util.js?v=1798156000';

const LAST_KEY = 'manahel-last-backup';
const lastBackupAt = () => { try { return localStorage.getItem(LAST_KEY) || ''; } catch (e) { return ''; } };
const setLastBackupAt = (v) => { try { localStorage.setItem(LAST_KEY, v); } catch (e) {} };
import { icon } from '../icons.js?v=1798156000';

const two = (n) => String(n).padStart(2, '0');
function stamp() {
  const d = new Date();
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes());
}
const fileName = () => 'نسخة-مناحل-' + stamp() + '.json';

export function buildBackup() {
  const data = { app: 'manahel', version: 1, exportedAt: new Date().toISOString(), collections: {} };
  for (const c of DATA_COLLS) data.collections[c] = (S[c] || []).map((r) => ({ ...r }));
  data.collections.settings = S.settings ? [{ ...S.settings }] : [];
  return data;
}

/* بيقبل نسخة جديدة (collections) أو نسخة قديمة (كل مجموعة على مستوى الجذر) */
function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  const src = raw.collections && typeof raw.collections === 'object' ? raw.collections : raw;
  for (const c of [...DATA_COLLS, 'settings']) {
    const v = src[c];
    if (Array.isArray(v)) out[c] = v;
    else if (v && typeof v === 'object') out[c] = [{ ...v }];
    else out[c] = [];
  }
  const any = DATA_COLLS.some((c) => (out[c] || []).length) || out.settings.length;
  return any ? out : null;
}

const count = (cols) => {
  const n = (c) => (cols[c] || []).length;
  return {
    items: n('items'), invoices: n('invoices'), movements: n('movements'),
    customers: n('customers'), payments: n('payments'),
    suppliers: n('suppliers'), purchases: n('purchases'), supplierPayments: n('supplierPayments'),
    cash: n('cash'), returns: n('returns'), supplierReturns: n('supplierReturns'),
    expenses: n('expenses'),
  };
};

export function render(el) {
  const last = lastBackupAt();
  el.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 4px"><h2>نسخة احتياطية</h2></div>
      <div class="s" style="color:#7A6E5F;margin-bottom:12px">ملف واحد فيه كل حاجة: الأصناف، المخزن، الحركات، فواتير البيع والشراء، العملاء والموردين، الدفعات، الخزينة، المرتجعات، المصاريف والإعدادات.</div>
      <button class="btn btn-primary btn-xl btn-block" id="saveBtn">${icon('download', 'ic-sm')} احفظ نسخة</button>
      <button class="btn btn-ghost btn-block" id="restoreBtn" style="margin-top:10px;min-height:52px">${icon('arrowIn', 'ic-sm')} رجّع من نسخة</button>
      <button class="btn btn-ghost btn-block" id="shareBtn" style="margin-top:10px;min-height:48px">${icon('chat', 'ic-sm')} ابعت النسخة واتساب</button>
      <div class="s" style="color:#8A8078;margin-top:12px;text-align:center" id="lastLine">${last ? 'آخر نسخة اتعملت: ' + fmtDate(last) + ' — ' + fmtTime(last) : 'آخر نسخة اتعملت: مفيش'}</div>
      <input type="file" id="fileInp" accept="application/json,.json" hidden />
    </div>
    <div class="list">
      ${[['items', 'أصناف'], ['warehouses', 'مخازن'], ['movements', 'حركات المخزن'], ['invoices', 'فواتير بيع'], ['customers', 'عملاء'], ['payments', 'تحصيلات'], ['suppliers', 'موردين'], ['purchases', 'فواتير شراء'], ['supplierPayments', 'دفعات موردين'], ['cash', 'حركات خزينة'], ['returns', 'مرتجعات عملاء'], ['supplierReturns', 'مرتجعات موردين'], ['expenses', 'مصاريف'], ['productions', 'عصرات'], ['consignments', 'أمانات'], ['hiveLogs', 'سجل الخلايا'], ['orders', 'طلبيات'], ['seasons', 'مواسم']]
        .map(([k, label]) => `<div class="list-row"><span class="grow"><span class="t">${label}</span></span><span class="end">${(S[k] || []).length}</span></div>`).join('')}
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
      <div class="s" style="color:var(--muted);margin-bottom:8px">تاريخ النسخة: <b>${esc(whenTxt)}</b></div>
      <div class="bk-grid">
        ${[['أصناف', c.items], ['فواتير بيع', c.invoices], ['فواتير شراء', c.purchases], ['حركات مخزن', c.movements], ['عملاء', c.customers], ['موردين', c.suppliers], ['تحصيلات', c.payments], ['دفعات موردين', c.supplierPayments], ['حركات خزينة', c.cash], ['مرتجعات', c.returns + c.supplierReturns], ['مصاريف', c.expenses]]
    .map(([l, n]) => `<span><b>${n}</b> ${l}</span>`).join('')}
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
  for (const c of DATA_COLLS) {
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
    toast('رجعت ' + c.items + ' صنف، ' + c.invoices + ' فاتورة بيع، ' + c.purchases + ' فاتورة شراء، ' + c.suppliers + ' مورد', 'ok');
    setTimeout(() => { if (location.hash === '#/backup') render(el); }, 600);
  } catch (e) {
    console.error(e);
    toast('حصلت مشكلة في الاسترجاع: ' + e.message, 'err');
  }
  if (btn) { btn.disabled = false; btn.textContent = 'رجّع من نسخة'; }
}
