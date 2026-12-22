// المواسم: تقرير كل موسم (إنتاج وإيراد ومصروف وصافي ربح) ومقارنة بين المواسم
import { S, seasonsSorted, seasonAt, seasonRange, seasonStatus, seasonReport, seasonHasData, shiftSeasonYear, seasonById } from '../state.js?v=1797970477';
import { esc, EGP, num, qtyTxt, fmtDate, dayKey, toast } from '../util.js?v=1797970477';
import { icon } from '../icons.js?v=1797970477';
import { exportSeasons } from '../excel.js?v=1797970477';

let picked = '';

const stBadge = (s) => {
  const st = seasonStatus(s);
  if (st === 'جاري') return '<span class="badge ok" style="font-size:11px">جاري</span>';
  if (st === 'جاي') return '<span class="badge" style="font-size:11px">جاي</span>';
  return '<span class="badge" style="font-size:11px">خلص</span>';
};
const dmy = (v) => {
  const d = v instanceof Date ? v : null;
  return d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : '';
};

export function render(el) {
  const list = seasonsSorted();
  const cur = seasonAt() || list[list.length - 1] || null;
  const sel = seasonById(picked) || cur;
  const rep = sel ? seasonReport(sel) : null;
  const reports = list.map((s) => seasonReport(s)).filter(Boolean);
  const withData = reports.filter(seasonHasData);
  const best = withData.length ? withData.slice().sort((a, b) => b.net - a.net)[0] : null;

  // مقارنة بنفس الموسم السنة اللي فاتت
  let prev = null;
  if (sel) {
    const sh = shiftSeasonYear(sel, -1);
    if (sh) {
      const r = seasonReport({ id: 'prev', name: sel.name, start: sh.start, end: sh.end });
      if (seasonHasData(r)) prev = r;
    }
  }

  el.innerHTML = `
    <div class="card" style="padding:12px;margin-bottom:12px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:8px">
        <div class="grow">
          <div style="font-weight:900;font-size:16px">${icon('calendar', 'ic-sm')} تقرير المواسم</div>
          <div class="s" style="color:var(--muted);font-size:12.5px">${list.length ? list.length + ' موسم مسجل' : 'مفيش مواسم لسه'}</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="goSettings">إدارة المواسم</button>
      </div>
    </div>

    ${list.length ? `<div class="chips" id="seasonChips" style="margin-bottom:12px">
      ${list.map((s) => `<button type="button" class="chip ${sel && s.id === sel.id ? 'on' : ''}" data-sid="${esc(s.id)}">${esc(s.name)}</button>`).join('')}
    </div>` : ''}

    ${!list.length ? `<div class="empty">مفيش مواسم — ضيف موسم من الإعدادات (الاسم وتاريخ البداية والنهاية)</div>` : !rep ? '' : `
      <div class="card" style="margin-bottom:12px">
        <div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px">
          <div class="grow">
            <div style="font-weight:900;font-size:17px">${esc(rep.name)} ${stBadge(sel)}</div>
            <div class="s" style="color:var(--muted);font-size:12.5px">${dmy(rep.from)} — ${dmy(rep.to)}</div>
          </div>
          <button class="btn btn-primary btn-sm" id="expSeasons">${icon('download', 'ic-sm')} إكسيل</button>
        </div>
      </div>

      <div class="stats" style="margin-bottom:12px">
        <div class="stat"><div class="k">الإنتاج</div><div class="v">${qtyTxt(rep.prodKg)} كجم</div>
          <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">${rep.prod.length ? rep.prod.length + ' صنف' : 'مفيش إنتاج مسجل'}</div></div>
        <div class="stat amber"><div class="k">الإيراد</div><div class="v">${EGP(rep.sales)}</div>
          <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">${rep.count} فاتورة</div></div>
        <div class="stat"><div class="k">المصروف</div><div class="v">${EGP(rep.exp)}</div>
          <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">منها خلايا ${EGP(rep.hiveExp)}</div></div>
        <div class="stat ${rep.net >= 0 ? 'ok' : 'danger'}"><div class="k">صافي الربح${rep.estimated ? ' (تقديري)' : ''}</div><div class="v">${EGP(rep.net)}</div>
          <div class="s" style="font-size:11px;color:var(--muted);margin-top:2px">${rep.margin === null ? '—' : 'هامش ' + rep.margin + '%'}</div></div>
      </div>

      <div class="sec-title"><h2>الإنتاج بالأصناف</h2><span class="hint">${qtyTxt(rep.prodKg)} كجم</span></div>
      ${rep.prod.length ? `<div class="list">${rep.prod.map((p) => `
        <div class="list-row">
          <span class="ico-box">${icon('box')}</span>
          <span class="grow"><span class="t">${esc(String(p.name).split('—')[0].trim())}</span>
            <span class="s">${qtyTxt(p.qty)} ${esc(p.unit || 'وحدة')}${p.kg > 0 ? ' • ' + qtyTxt(p.kg) + ' كجم' : ''}</span></span>
          <span class="end">${p.kg > 0 ? qtyTxt(p.kg) + ' كجم' : qtyTxt(p.qty)}</span>
        </div>`).join('')}</div>` : '<div class="empty">مفيش إنتاج مسجل في الموسم ده (سجّله من المخزن → إضافة بضاعة → إنتاج)</div>'}

      <div class="sec-title"><h2>مقارنة بالسنة اللي فاتت</h2></div>
      ${prev ? `<div class="card">
        <div class="cart-line"><span class="nm">${esc(prev.name)} — ${dmy(prev.from)} إلى ${dmy(prev.to)}</span><span class="end"></span></div>
        <div class="cart-line"><span class="nm">الإيراد</span><span class="end">${EGP(prev.sales)}</span></div>
        <div class="cart-line"><span class="nm">المصروف</span><span class="end">${EGP(prev.exp)}</span></div>
        <div class="cart-line"><span class="nm">صافي الربح</span><span class="end" style="color:${prev.net >= 0 ? '#1F7A4D' : '#C0392B'}">${EGP(prev.net)}</span></div>
        <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm"><b>الفرق في صافي الربح</b></span><span class="end" style="color:${rep.net - prev.net >= 0 ? '#1F7A4D' : '#C0392B'}">${rep.net - prev.net >= 0 ? '+' : ''}${EGP(rep.net - prev.net)}</span></div>
      </div>` : '<div class="empty">مفيش بيانات لنفس الموسم في السنة اللي فاتت</div>'}
    `}

    <div class="sec-title"><h2>مقارنة المواسم</h2><span class="hint">${reports.length}</span></div>
    ${reports.length ? `<div class="list">
      ${reports.map((r) => `
        <div class="list-row" data-sid="${esc(r.id)}" style="cursor:pointer">
          <span class="grow">
            <span class="t">${esc(r.name)}${best && best.id === r.id && seasonHasData(r) ? ' <span class="badge ok" style="font-size:10px">أحسن موسم</span>' : ''}</span>
            <span class="s">${dmy(r.from)} — ${dmy(r.to)} • إيراد ${EGP(r.sales)} • مصروف ${EGP(r.exp)} • ${r.count} فاتورة${r.prodKg > 0 ? ' • ' + qtyTxt(r.prodKg) + ' كجم' : ''}</span>
          </span>
          <span class="end" style="color:${r.net >= 0 ? '#1F7A4D' : '#C0392B'};font-weight:800">${EGP(r.net)}</span>
        </div>`).join('')}
    </div>` : '<div class="empty">مفيش مواسم</div>'}
    <div style="height:20px"></div>
  `;

  el.querySelectorAll('#seasonChips .chip').forEach((b) => {
    b.onclick = () => { picked = b.dataset.sid; render(el); };
  });
  el.querySelectorAll('[data-sid]').forEach((row) => {
    if (row.classList.contains('chip')) return;
    row.onclick = () => { picked = row.dataset.sid; render(el); };
  });
  const gs = el.querySelector('#goSettings');
  if (gs) gs.onclick = () => { location.hash = '#/settings'; };
  const exp = el.querySelector('#expSeasons');
  if (exp) exp.onclick = async () => {
    try { const r = await exportSeasons(reports); toast('اتحمّل ' + r.filename, 'ok'); }
    catch (e) { console.error(e); toast('مش قادر أصدّر الإكسيل', 'err'); }
  };
}
