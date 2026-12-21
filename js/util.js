// أدوات مساعدة عامة
export const EGP = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ج';
};
export const num = (n) => Number(n) || 0;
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
      title, body: '<p style="margin:0;color:#5A4A33">' + esc(text) + '</p>',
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
