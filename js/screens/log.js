// سجل التعديلات
import { S, AUDIT_ACTIONS } from '../state.js?v=1798145319';
import { esc, fmtDateShort, fmtTime } from '../util.js?v=1798145319';
import { icon } from '../icons.js?v=1798145319';

export function render(el) {
  const rows = (S.auditLog || []).slice().sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  el.innerHTML = `
    <div class="stats" style="margin-bottom:12px">
      <div class="stat amber"><div class="k">عدد الحركات المسجلة</div><div class="v">${rows.length}</div></div>
      <div class="stat"><div class="k">آخر حركة</div><div class="v" style="font-size:16px">${rows.length ? fmtDateShort(rows[0].at) : '—'}</div></div>
    </div>
    ${rows.length ? `<div class="list">${rows.slice(0, 200).map((r) => `
      <div class="list-row">
        <span class="ico-box">${icon('edit')}</span>
        <span class="grow">
          <span class="t">${esc(AUDIT_ACTIONS[r.action] || r.action)}${r.label ? ' — ' + esc(r.label) : ''}</span>
          <span class="s">${fmtDateShort(r.at)} ${fmtTime(r.at)} • ${esc(r.by || 'المستخدم الحالي')}${r.details ? ' • ' + esc(r.details) : ''}</span>
        </span>
      </div>`).join('')}</div>` : '<div class="empty">مفيش حركات مسجلة لسه</div>'}
    <div class="s" style="color:var(--muted);font-size:12px;margin-top:10px">السجل بيسجل الفواتير والمرتجعات والمشتريات والمدفوعات والمصاريف والأرصدة الافتتاحية — ومفيش مستخدمين متعددين لسه فبيتكتب «المستخدم الحالي».</div>
    <div style="height:20px"></div>
  `;
}
