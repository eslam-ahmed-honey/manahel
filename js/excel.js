// تصدير إكسيل (.xlsx) — ملفات حقيقية، عربي RTL، أرقام كأرقام
import { S, stockOf, activeItems, costPerUnitOf, mainWarehouse } from './state.js?v=1798150365';
import { num } from './util.js?v=1798150365';

let loading = null;

export function loadXlsx() {
  if (window.XLSX) return Promise.resolve(true);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'js/xlsx.full.min.js?v=1';
    s.onload = () => resolve(!!window.XLSX);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
  return loading;
}

export const dateStamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
};

const d2 = (v) => { const d = new Date(v); return isNaN(d) ? '' : d; };
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
const qty = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

export async function saveXlsx(filename, sheets) {
  const ok = await loadXlsx();
  if (!ok) throw new Error('مكتبة الإكسيل مش محمّلة');
  const X = window.XLSX;
  const wb = X.utils.book_new();
  for (const s of sheets) {
    const ws = X.utils.aoa_to_sheet(s.rows);
    if (s.cols) ws['!cols'] = s.cols.map((w) => ({ wch: w }));
    const applyFmt = (cols, z) => {
      if (!cols || !ws['!ref']) return;
      const range = X.utils.decode_range(ws['!ref']);
      for (const c of cols) {
        for (let r = range.s.r; r <= range.e.r; r++) {
          const cell = ws[X.utils.encode_cell({ r, c })];
          if (cell && (cell.t === 'n' || cell.t === 'd')) cell.z = z;
        }
      }
    };
    applyFmt(s.dateCols, 'dd/mm/yyyy');
    applyFmt(s.moneyCols, '#,##0.00');
    applyFmt(s.qtyCols, '#,##0.###');
    applyFmt(s.numCols, '#,##0.##');
    X.utils.book_append_sheet(wb, ws, s.name);
  }
  wb.Workbook = { Views: [{ RTL: true }] };
  const out = X.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { filename, size: blob.size };
}

/* ---------- تقرير الشهر ---------- */
export function exportMonthReport(d) {
  const rows = [
    ['تقرير شهر', d.label],
    ['الفترة', d2(d.from), 'إلى', d2(d.to)],
    [],
    ['البند', 'القيمة'],
    ['المبيعات', money(d.sales)],
    ['تكلفة البضاعة', money(d.cogs)],
    ['المصاريف', money(d.exp)],
    ['منها مصاريف خلايا', money(d.hiveExp || 0)],
    ['صافي الربح', money(d.net)],
    ['هامش الربح %', d.margin === null ? '' : d.margin],
    ['عدد الفواتير', d.count],
    ...(d.seasonName ? [['الموسم', d.seasonName + ' — صافي ' + money(d.seasonNet) + ' ج']] : []),
    ['كاش', money(d.cash)],
    ['آجل', money(d.credit)],
  ];
  if (d.estimated) rows.push(['ملاحظة', 'تكلفة البضاعة تقديرية — فيه أصناف مش مسجل لها سعر تكلفة']);
  rows.push([], ['أعلى ٥ أصناف مبيعًا'], ['#', 'الصنف', 'الكمية', 'القيمة']);
  (d.top || []).forEach((t, i) => rows.push([i + 1, t.name + (t.unit ? ' — ' + t.unit : ''), qty(t.qty), money(t.total)]));
  const monthStamp = (() => { const x = d.from; return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); })();
  return saveXlsx('تقرير-شهر-' + monthStamp + '.xlsx', [{ name: 'تقرير الشهر', rows, cols: [22, 26, 14, 14], numCols: [1] }]);
}

/* ---------- الفواتير ---------- */
export function exportInvoices() {
  const rows = [['التاريخ', 'رقم الفاتورة', 'العميل', 'النوع', 'الصنف', 'الكمية', 'الوحدة', 'السعر', 'الإجمالي', 'الحالة']];
  const invs = S.invoices.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  let total = 0;
  let canceled = 0;
  for (const inv of invs) {
    if (inv.canceled) { canceled++; continue; }
    const pay = inv.payment === 'credit' ? 'آجل' : 'كاش';
    for (const l of inv.lines || []) {
      const it = S.items.find((i) => i.id === l.itemId);
      rows.push([
        d2(inv.date), inv.number || '', inv.customerName || 'عميل نقدي', pay,
        String(l.name || '').split('—')[0].trim(), qty(l.qty), (it && it.unitLabel) || '',
        money(l.price), money(l.total), 'محفوظة',
      ]);
      total += num(l.total);
    }
  }
  rows.push([]);
  rows.push(['', '', '', '', '', '', '', 'الإجمالي', money(total), '']);
  if (canceled) rows.push(['', '', '', '', '', '', '', 'فواتير ملغية مش محسوبة', canceled, '']);
  return saveXlsx('الفواتير-' + dateStamp() + '.xlsx', [{
    name: 'الفواتير', rows, cols: [12, 15, 20, 8, 24, 9, 9, 11, 12, 9], dateCols: [0], qtyCols: [5], moneyCols: [7, 8],
  }]);
}

/* ---------- جرد المخزن ---------- */
export function exportStock() {
  const wh = mainWarehouse();
  const rows = [['الصنف', 'الوحدة', 'الرصيد', 'سعر القطاعي', 'سعر الجملة', 'التكلفة', 'قيمة المخزون', 'ملاحظة']];
  let total = 0;
  for (const it of activeItems()) {
    const q = qty(stockOf(it.id, wh.id));
    const cost = num(costPerUnitOf(it));
    const retail = num(it.retailPrice);
    const val = money(q * (cost || retail));
    total += val;
    rows.push([
      it.name, it.unitLabel || '', q, money(retail), money(it.wholesalePrice),
      cost ? money(cost) : '', val, cost ? '' : 'قيمة بسعر البيع — التكلفة مش مسجلة',
    ]);
  }
  rows.push([]);
  rows.push(['', '', '', '', '', '', 'إجمالي قيمة المخزون', money(total)]);
  return saveXlsx('جرد-المخزن-' + dateStamp() + '.xlsx', [{
    name: 'جرد المخزن', rows, cols: [26, 10, 10, 12, 12, 11, 15, 30], qtyCols: [2], moneyCols: [3, 4, 5, 6],
  }]);
}

/* ---------- الطلبيات ---------- */
export function exportOrders() {
  const rows = [['التاريخ', 'العميل', 'الأصناف', 'الإجمالي', 'الحالة']];
  const orders = (S.orders || []).slice().sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
  let open = 0;
  let done = 0;
  for (const o of orders) {
    const items = (o.lines || []).map((l) => String(l.name || '').split('—')[0].trim() + ' × ' + qty(l.qty)).join(' • ');
    const st = o.status === 'done' ? 'متسلمة' : 'مفتوحة';
    if (o.status === 'done') done++; else open++;
    rows.push([d2(o.date || o.createdAt), o.customerName || 'عميل', items, money(o.total), st]);
  }
  rows.push([]);
  rows.push(['', 'مفتوحة', open, 'متسلمة', done]);
  return saveXlsx('الطلبيات-' + dateStamp() + '.xlsx', [{
    name: 'الطلبيات', rows, cols: [12, 20, 46, 12, 10], dateCols: [0], moneyCols: [3],
  }]);
}

/* ---------- المواسم ---------- */
const dstr = (v) => {
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
};

export function exportSeasons(reports) {
  const rows = [
    ['تقرير المواسم'],
    ['الموسم', 'من', 'إلى', 'الإنتاج (كجم)', 'الإيراد', 'المصروف', 'منها مصاريف خلايا', 'صافي الربح', 'عدد الفواتير', 'الهامش %'],
  ];
  for (const r of reports) {
    rows.push([r.name, dstr(r.from), dstr(r.to), qty(r.prodKg), money(r.sales), money(r.exp), money(r.hiveExp), money(r.net), r.count, r.margin === null ? '' : r.margin]);
  }
  const sum = (k) => money(reports.reduce((a, r) => a + (Number(r[k]) || 0), 0));
  rows.push([]);
  rows.push(['الإجمالي', '', '', qty(reports.reduce((a, r) => a + (Number(r.prodKg) || 0), 0)), sum('sales'), sum('exp'), sum('hiveExp'), sum('net'), reports.reduce((a, r) => a + r.count, 0), '']);
  rows.push([], ['الإنتاج بالأصناف'], ['الموسم', 'الصنف', 'الكمية', 'الوحدة', 'كجم']);
  for (const r of reports) {
    for (const p of r.prod || []) rows.push([r.name, String(p.name || '').split('—')[0].trim(), qty(p.qty), p.unit || '', qty(p.kg)]);
  }
  return saveXlsx('المواسم-' + dateStamp() + '.xlsx', [{
    name: 'المواسم', rows, cols: [24, 12, 12, 14, 13, 12, 18, 13, 12, 10], moneyCols: [4, 5, 6, 7], qtyCols: [3],
  }]);
}
