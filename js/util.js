// أدوات مساعدة عامة
export const EGP = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ج';
};
const AR_DIG = '٠١٢٣٤٥٦٧٨٩';
const FA_DIG = '۰۱۲۳۴۵۶۷۸۹';
/* رقم آمن: بيقبل الكسور والأرقام العربي */
export const num = (n) => {
  if (typeof n === 'string') {
    let s = n.trim();
    if (s) {
      s = s.replace(/[٠-٩]/g, (d) => String(AR_DIG.indexOf(d)))
           .replace(/[۰-۹]/g, (d) => String(FA_DIG.indexOf(d)))
           .replace(/٫/g, '.');
      if (!s.includes('.') && (s.match(/,/g) || []).length === 1) {
        const frac = s.split(',')[1] || '';
        s = frac.length === 3 ? s.replace(/,/g, '') : s.replace(',', '.');
      } else if (s.includes(',') && s.includes('.')) {
        s = s.replace(/,/g, '');
      }
    }
    n = s;
  }
  const v = Number(n);
  return isNaN(v) ? 0 : v;
};

/* عرض الكمية: من غير أصفار زيادة، وبحد أقصى 3 كسور */
export const qtyTxt = (n) => {
  const v = Math.round((Number(n) || 0) * 1000) / 1000;
  return String(v);
};

/* وحدات الصنف */
export const UNIT_OPTIONS = [
  { label: 'كيلو', kg: 1 },
  { label: 'نص كيلو', kg: 0.5 },
  { label: 'جرام', kg: 0.001 },
  { label: 'عبوة', kg: null },
  { label: 'لتر', kg: null },
];
export const unitKgFor = (label) => {
  const u = UNIT_OPTIONS.find((x) => x.label === String(label == null ? '' : label).trim());
  return u ? u.kg : null;
};
export const unitOptionsHtml = (current) => {
  const cur = String(current == null || current === '' ? 'كيلو' : current).trim();
  const known = UNIT_OPTIONS.some((u) => u.label === cur);
  return UNIT_OPTIONS.map((u) => `<option value="${u.label}"${u.label === cur ? ' selected' : ''}>${u.label}</option>`).join('')
    + `<option value="__other"${known ? '' : ' selected'}>أخرى…</option>`;
};
export const resolveUnit = (selValue, otherValue) => {
  let label = selValue === '__other' ? String(otherValue || '').trim() : String(selValue || '').trim();
  if (!label) label = 'كيلو';
  return { unitLabel: label, weightKg: unitKgFor(label) };
};
/* اسم الموسم زي ما هو لو بيبدأ بكلمة «موسم»، وإلا نضيفها */
export const seasonLabel = (n) => {
  const t = String(n == null ? '' : n).trim();
  return t.startsWith('موسم') ? t : 'موسم ' + t;
};
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = (p = 'x') => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
export const toDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'number') return new Date(v);
  if (typeof v?.toDate === 'function') return v.toDate();
  const d = new Date(v);
  return isNaN(d) ? null : d;
};
export const dayKey = (v) => {
  const d = toDate(v) || new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + dd;
};
export const todayKey = () => dayKey(new Date());
export const fmtDate = (v) => {
  const d = toDate(v);
  if (!d) return '';
  return d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
};
export const fmtDateShort = (v) => {
  const d = toDate(v);
  if (!d) return '';
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getFullYear()).slice(2);
};
export const fmtTime = (v) => {
  const d = toDate(v);
  if (!d) return '';
  let h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  const ap = h >= 12 ? 'م' : 'ص';
  h = h % 12 || 12;
  return h + ':' + m + ' ' + ap;
};
export const monthStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1);
export const inRange = (v, from, to) => {
  const d = toDate(v);
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
};

// توست
export function toast(msg, kind = '') {
  const root = document.getElementById('toastRoot');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => el.remove(), 2600);
}

// مودال عام
export function modal({ title = '', body = '', actions = [] }) {
  const root = document.getElementById('modalRoot');
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = '<div class="modal"><h3>' + esc(title) + '</h3><div class="mbody">' + body + '</div><div class="modal-actions"></div></div>';
  const act = back.querySelector('.modal-actions');
  actions.forEach((a) => {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || '');
    b.textContent = a.label;
    b.onclick = () => {
      if (a.onClick) { const r = a.onClick(back); if (r === false) return; }
      close();
    };
    act.appendChild(b);
  });
  function close() { back.remove(); }
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  root.appendChild(back);
  return { el: back, close };
}

export function confirmBox(title, text, okLabel = 'تأكيد', danger = false) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title, body: '<p style="margin:0;color:#5A4A33;white-space:pre-line;line-height:1.75">' + esc(text) + '</p>',
      actions: [
        { label: 'إلغاء', cls: 'btn-ghost', onClick: () => { done = true; resolve(false); } },
        { label: okLabel, cls: danger ? 'btn-danger' : 'btn-primary', onClick: () => { done = true; resolve(true); } },
      ],
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el) && !done) { done = true; resolve(false); obs.disconnect(); } });
    obs.observe(document.getElementById('modalRoot'), { childList: true });
  });
}

// تنزيل نسخة احتياطية
export function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function vibrate(ms = 12) {
  try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {}
}
