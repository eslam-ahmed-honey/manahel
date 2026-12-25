// خانة الصنف بالكتابة: تكتب حرفين/تلاتة فتظهر الأصناف المطابقة، وتدوس على اللي عايزه
import { esc } from './util.js?v=1798158000';

/* توحيد النص للبحث: عربي وإنجليزي، من غير تشكيل ولا فروق في الألف والياء والتاء المربوطة */
export const normText = (s) => String(s == null ? '' : s)
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/[ىئ]/g, 'ي')
  .replace(/ؤ/g, 'و')
  .replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ')
  .trim();

export const matchesQuery = (name, q) => {
  const nq = normText(q);
  if (!nq) return true;
  return normText(name).includes(nq);
};

export function matchItems(items, q, limit) {
  const nq = normText(q);
  if (!nq) return [];
  const out = [];
  for (const it of items) {
    const name = normText(it.name);
    const type = normText(it.type);
    if (!name.includes(nq) && !type.includes(nq)) continue;
    out.push({ it, rank: name.startsWith(nq) ? 0 : (name.includes(nq) ? 1 : 2) });
  }
  out.sort((a, b) => a.rank - b.rank || String(a.it.name).localeCompare(String(b.it.name)));
  return out.slice(0, limit || 8).map((x) => x.it);
}

/* يربط خانة الكتابة بقايمة الاقتراحات. بترجع دالة تفصل الربط. */
export function itemSearch({ input, box, items, meta, onPick, onNew, limit }) {
  let list = [];
  let cur = -1;

  const close = () => { box.hidden = true; box.innerHTML = ''; list = []; cur = -1; };

  const paint = () => {
    [...box.querySelectorAll('.ipick-row[data-i]')].forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === cur));
  };

  const renderList = () => {
    const q = input.value.trim();
    if (!q) { close(); return; }
    list = matchItems(items, q, limit || 8);
    const rows = list.map((it, i) => `
      <button type="button" class="ipick-row" data-i="${i}">
        <span class="ipick-nm">${esc(it.name)}</span>
        <span class="ipick-meta">${esc(meta ? meta(it) : '')}</span>
      </button>`).join('');
    box.innerHTML = (rows || '<div class="ipick-empty">مفيش صنف بالاسم ده</div>')
      + (onNew ? '<button type="button" class="ipick-row ipick-new" data-new="1">+ صنف جديد</button>' : '');
    box.hidden = false;
    cur = -1;
  };

  const pick = (i) => {
    const it = list[i];
    if (!it) return;
    close();
    onPick(it);
  };

  const onInput = () => renderList();
  const onFocus = () => { if (input.value.trim()) renderList(); };
  const onBlur = () => { setTimeout(() => { if (document.activeElement !== input) close(); }, 140); };
  const onKey = (e) => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); cur = Math.min(cur + 1, list.length - 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(cur - 1, 0); paint(); }
    else if (e.key === 'Enter') { if (cur > -1) { e.preventDefault(); pick(cur); } }
    else if (e.key === 'Escape') { close(); }
  };
  let lastPickAt = 0;
  const handleRow = (e) => {
    const row = e.target.closest('.ipick-row');
    if (!row) return;
    e.preventDefault();
    lastPickAt = Date.now();
    if (row.dataset.new) { close(); onNew && onNew(); return; }
    pick(Number(row.dataset.i));
  };
  const onBoxDown = (e) => { handleRow(e); };
  /* احتياطي: بعض الموبايلات وقارئ الشاشة بيبعتوا click من غير pointerdown */
  const onBoxClick = (e) => {
    if (Date.now() - lastPickAt < 800) return;
    handleRow(e);
  };

  input.addEventListener('input', onInput);
  input.addEventListener('focus', onFocus);
  input.addEventListener('blur', onBlur);
  input.addEventListener('keydown', onKey);
  box.addEventListener('pointerdown', onBoxDown);
  box.addEventListener('click', onBoxClick);

  return () => {
    input.removeEventListener('input', onInput);
    input.removeEventListener('focus', onFocus);
    input.removeEventListener('blur', onBlur);
    input.removeEventListener('keydown', onKey);
    box.removeEventListener('pointerdown', onBoxDown);
    box.removeEventListener('click', onBoxClick);
  };
}
