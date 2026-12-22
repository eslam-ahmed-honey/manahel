// الباركود: توليد كود داخلي، عرض، طباعة، وحفظ صورة
import { esc, toast, modal } from './util.js?v=1797898172';
import { icon } from './icons.js?v=1797898172';

const lib = () => (typeof window !== 'undefined' && typeof window.JsBarcode === 'function' ? window.JsBarcode : null);
export const barcodeReady = () => !!lib();

/* كود داخلي ثابت لكل صنف — لو الصنف ملوش باركود مسجل */
export function makeInternalBarcode(seed) {
  const s = String(seed || 'item');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return 'MH' + String(h % 1000000).padStart(6, '0');
}

export const itemBarcode = (item) => {
  const b = String((item && item.barcode) || '').trim();
  return b || makeInternalBarcode(item && item.id);
};

export const normalizeCode = (c) => String(c == null ? '' : c).trim().toUpperCase().replace(/\s+/g, '');

/* يرسم الباركود على canvas ويعيده (أو null لو المكتبة مش محمّلة) */
export function barcodeCanvas(code, opts) {
  const J = lib();
  if (!J) return null;
  const o = Object.assign({ width: 3, height: 80, fontSize: 18 }, opts || {});
  const cv = document.createElement('canvas');
  try {
    J(cv, String(code), {
      format: 'CODE128',
      width: o.width,
      height: o.height,
      displayValue: true,
      fontSize: o.fontSize,
      margin: 10,
      background: '#ffffff',
      lineColor: '#000000',
      textMargin: 2,
      font: 'Cairo, Arial, sans-serif',
    });
  } catch (e) {
    console.error(e);
    return null;
  }
  return cv;
}

export const barcodeDataUrl = (code, opts) => {
  const cv = barcodeCanvas(code, opts);
  return cv ? cv.toDataURL('image/png') : '';
};

function labelHtml(item, dataUrl) {
  const name = esc(item.name || '');
  const price = item.retailPrice != null ? '<div class="bc-price">' + Number(item.retailPrice) + ' ج</div>' : '';
  return `<div class="bc-label">
    <div class="bc-name">${name}</div>
    <img class="bc-img" src="${dataUrl}" alt="${name}" />
    ${price}
  </div>`;
}

export function printBarcode(item) {
  const code = itemBarcode(item);
  const url = barcodeDataUrl(code, { width: 4, height: 90, fontSize: 20 });
  if (!url) { toast('الباركود مش محمّل — افتح البرنامج من جديد', 'err'); return; }
  const root = document.getElementById('printRoot');
  if (!root) return;
  root.innerHTML = labelHtml(item, url);
  window.print();
}

export function saveBarcodeImage(item) {
  const code = itemBarcode(item);
  const url = barcodeDataUrl(code, { width: 6, height: 160, fontSize: 30 });
  if (!url) { toast('الباركود مش محمّل — افتح البرنامج من جديد', 'err'); return; }
  const a = document.createElement('a');
  a.href = url;
  a.download = 'barcode-' + (item.barcode || item.id) + '.png';
  a.click();
  toast('اتحفظت الصورة', 'ok');
}

export function showBarcode(item) {
  const code = itemBarcode(item);
  const url = barcodeDataUrl(code, { width: 3, height: 90, fontSize: 18 });
  const m = modal({
    title: 'باركود ' + (item.name || ''),
    body: `
      <div style="text-align:center">
        <div class="bc-code">${esc(code)}</div>
        ${url ? `<img class="bc-img" src="${url}" alt="باركود ${esc(code)}" />` : '<div class="empty">الباركود مش محمّل</div>'}
      </div>
      <div class="row" style="margin-top:12px">
        <button class="btn btn-primary btn-sm" id="bcPrint" style="flex:1">${icon('print', 'ic-sm')} طباعة</button>
        <button class="btn btn-ghost btn-sm" id="bcSave" style="flex:1">${icon('download', 'ic-sm')} حفظ صورة</button>
      </div>`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });
  m.el.querySelector('#bcPrint').onclick = () => { m.close(); printBarcode(item); };
  m.el.querySelector('#bcSave').onclick = () => saveBarcodeImage(item);
  return m;
}
