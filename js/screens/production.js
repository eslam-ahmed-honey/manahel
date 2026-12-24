// الإنتاج / العصرة — العسل الداخل من المناحل، بيدخل المخزن لوحده
import { S, activeWarehouses, mainWarehouse, honeyTypes, itemForHoneyType, productionsIn, productionKg, warehouseEconomy, seasonAt, seasonById } from '../state.js?v=1798152140';
import { add, update } from '../db.js?v=1798152140';
import { esc, EGP, num, qtyTxt, toast, todayKey, fmtDate, fmtDateShort, modal, confirmBox, uid, monthStart, toDate, seasonLabel } from '../util.js?v=1798152140';
import { icon } from '../icons.js?v=1798152140';
import { logEvent } from '../audit.js?v=1798152140';
import { delBtn } from '../purge.js?v=1798152140';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

function seasonRangeNow() {
  const s = seasonAt(new Date());
  if (!s) return [monthStart(new Date()), new Date(), null];
  const f = toDate(s.start);
  const t = toDate(s.end);
  const end = t ? new Date(t) : new Date();
  end.setHours(23, 59, 59, 999);
  return [f, end, s];
}

export function render(el) {
  const [from, to, season] = seasonRangeNow();
  const seasonProds = productionsIn(from, to);
  const seasonKg = productionKg(seasonProds);
  const whs = activeWarehouses();
  const types = honeyTypes();
  const all = (S.productions || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  const whRows = whs.map((w) => ({ w, eco: warehouseEconomy(w.id, from, to) }));

  el.innerHTML = `
    <div class="hub-hero" style="margin-bottom:12px">
      <div class="hub-hero-t">${icon('box', 'ic-sm')} إنتاج ${esc(season ? seasonLabel(season.name) : 'الشهر')}</div>
      <div class="hub-hero-s" style="font-size:26px;font-weight:900">${qtyTxt(seasonKg)} كيلو</div>
      <div class="hub-hero-s">موسم العصرة (مايو ويونيو) — كل عصرة بتدخل المخزن لوحدها</div>
    </div>

    <div class="card" style="padding:14px;margin-bottom:12px">
      <div class="sec-title" style="margin:0 0 10px"><h2>عصرة جديدة</h2></div>
      <div class="grid2">
        <label class="field"><span>التاريخ</span><input class="input" id="prDate" type="date" value="${todayKey()}" /></label>
        <label class="field"><span>المنحلة</span>
          <select class="input" id="prWh">
            ${whs.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      <label class="field"><span>نوع العسل</span>
        <select class="input" id="prType">
          ${types.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>الكمية بالكيلو</span>
        <input class="input" id="prKg" inputmode="decimal" placeholder="0" style="font-size:22px;font-weight:800;text-align:center" />
      </label>
      <label class="field"><span>ملاحظات (اختياري)</span><input class="input" id="prNote" placeholder="منحلة كذا، عصرة أولى…" /></label>
      <button class="btn btn-primary btn-xl btn-block" id="prSave">حفظ العصرة</button>
      ${types.length ? '' : '<div class="s" style="color:#C0392B;font-size:12.5px;margin-top:8px">مفيش أنواع عسل في الأصناف — ضيفها من الإعدادات الأول.</div>'}
    </div>

    <div class="sec-title"><h2>كل منحلة</h2><span class="hint">إنتاج ومصاريف وصافي</span></div>
    <div class="list" style="margin-bottom:12px">
      ${whRows.map(({ w, eco }) => `
        <div class="list-row" data-wh="${esc(w.id)}" style="cursor:pointer">
          <span class="ico-box">${icon('box')}</span>
          <span class="grow">
            <span class="t">${esc(w.name)}</span>
            <span class="s">إنتاج ${qtyTxt(eco.kg)} كيلو • مصاريف ${EGP(eco.expenses)}${eco.costPerKg !== null ? ' • تكلفة الكيلو ' + EGP(eco.costPerKg) : ''}</span>
          </span>
          <span class="end" style="color:${eco.net >= 0 ? '#1F7A4D' : '#C0392B'}">${EGP(eco.net)}</span>
        </div>`).join('')}
    </div>

    <div class="sec-title"><h2>آخر العصرات</h2><span class="hint">${all.length}</span></div>
    ${all.length ? `<div class="list">${all.slice(0, 40).map((p) => `
      <div class="list-row" data-pr="${esc(p.id)}" style="cursor:pointer">
        <span class="ico-box">${icon('arrowIn')}</span>
        <span class="grow">
          <span class="t">${esc(p.type || '')} — ${qtyTxt(p.qtyKg)} كيلو</span>
          <span class="s">${fmtDateShort(p.date)} • ${esc((whs.find((w) => w.id === p.warehouseId) || {}).name || 'من غير منحلة')}${p.note ? ' • ' + esc(p.note) : ''}</span>
        </span>
        <span class="end">${qtyTxt(p.qtyKg)} ك</span>
        ${delBtn('production', p.id, true)}
      </div>`).join('')}</div>` : '<div class="empty">لسه مفيش عصرات مسجلة</div>'}
    <div style="height:20px"></div>
  `;

  const save = async () => {
    const dateKey = el.querySelector('#prDate').value || todayKey();
    const warehouseId = el.querySelector('#prWh').value || mainWarehouse().id;
    const type = el.querySelector('#prType').value;
    const kg = r3(num(el.querySelector('#prKg').value));
    const note = el.querySelector('#prNote').value.trim();
    if (!(kg > 0)) { toast('اكتب الكمية بالكيلو', 'err'); return; }
    const it = itemForHoneyType(type);
    if (!it) { toast('مفيش صنف للنوع ده', 'err'); return; }
    const w = num(it.weightKg) || 1;
    const units = r3(kg / w);
    const id = uid('prod');
    const iso = dateKey + 'T' + new Date().toTimeString().slice(0, 8);
    const s = seasonAt(dateKey);
    const btn = el.querySelector('#prSave');
    if (btn) { btn.disabled = true; btn.textContent = 'بيحفظ…'; }
    try {
      await add('productions', {
        id, date: iso, warehouseId, type, itemId: it.id, qtyKg: kg, units,
        seasonId: s ? s.id : null, note, createdAt: new Date().toISOString(),
      });
      await add('movements', {
        id: 'mvprod-' + id, itemId: it.id, warehouseId, dir: 'in', reason: 'production',
        qty: units, date: iso, refType: 'production', refId: id, note: 'إنتاج ' + type,
      });
      logEvent('production_new', type, kg + ' كيلو');
      toast('اتحفظت العصرة ودخلت المخزن', 'ok');
      render(el);
    } catch (e) {
      console.error(e);
      toast('مش قادر أحفظ', 'err');
      if (btn) { btn.disabled = false; btn.textContent = 'حفظ العصرة'; }
    }
  };
  const btn = el.querySelector('#prSave');
  if (btn) btn.onclick = save;

  el.querySelectorAll('[data-wh]').forEach((row) => {
    row.onclick = () => whPage(row.dataset.wh, from, to);
  });
  el.querySelectorAll('[data-pr]').forEach((row) => {
    row.onclick = () => prodPage((S.productions || []).find((p) => p.id === row.dataset.pr), () => render(el));
  });
}

/* تفاصيل منحلة */
function whPage(warehouseId, from, to) {
  const w = activeWarehouses().find((x) => x.id === warehouseId) || { name: 'منحلة' };
  const eco = warehouseEconomy(warehouseId, from, to);
  const prods = productionsIn(from, to).filter((p) => (p.warehouseId || '') === (warehouseId || ''));
  const byType = new Map();
  for (const p of prods) {
    const t = p.type || 'غير محدد';
    byType.set(t, r2((byType.get(t) || 0) + num(p.qtyKg)));
  }
  const m = modal({
    title: w.name,
    body: `
      <div class="stats" style="margin-bottom:10px">
        <div class="stat amber"><div class="k">الإنتاج</div><div class="v" style="font-size:19px">${qtyTxt(eco.kg)} ك</div></div>
        <div class="stat"><div class="k">قيمة الإنتاج</div><div class="v" style="font-size:19px">${EGP(eco.value)}</div></div>
      </div>
      <div class="card" style="padding:10px 12px">
        <div class="cart-line"><span class="nm">مصاريف المنحلة</span><span class="end" style="color:#C0392B">${EGP(eco.ownExpenses)}</span></div>
        <div class="cart-line"><span class="nm">نصيبها من المصاريف العامة</span><span class="end" style="color:#C0392B">${EGP(eco.generalShare)}</span></div>
        <div class="cart-line"><span class="nm">إجمالي المصاريف</span><span class="end">${EGP(eco.expenses)}</span></div>
        <div class="cart-line"><span class="nm">تكلفة الكيلو</span><span class="end">${eco.costPerKg === null ? '—' : EGP(eco.costPerKg)}</span></div>
        <div class="cart-line" style="border-top:2px solid var(--line)"><span class="nm"><b>الصافي</b></span><span class="end" style="font-size:19px;color:${eco.net >= 0 ? '#1F7A4D' : '#C0392B'}">${EGP(eco.net)}</span></div>
      </div>
      <div class="sec-title" style="margin:10px 2px 6px"><h2 style="font-size:15px">الإنتاج بالنوع</h2></div>
      ${byType.size ? [...byType.entries()].map(([t, kg]) => `<div class="list-row" style="margin-bottom:6px"><span class="grow"><span class="t">${esc(t)}</span></span><span class="end">${qtyTxt(kg)} ك</span></div>`).join('') : '<div class="empty">مفيش إنتاج في الفترة دي</div>'}`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });
  return m;
}

/* تفاصيل عصرة */
function prodPage(p, after) {
  if (!p) return;
  const w = activeWarehouses().find((x) => x.id === p.warehouseId);
  const s = seasonById(p.seasonId);
  const m = modal({
    title: 'عصرة ' + (p.type || ''),
    body: `
      <div class="s" style="color:var(--muted);margin-bottom:8px">${fmtDate(p.date)} • ${esc((w || {}).name || 'من غير منحلة')}${s ? ' • ' + esc(seasonLabel(s.name)) : ''}</div>
      <div class="cart-line"><span class="nm">الكمية</span><span class="end">${qtyTxt(p.qtyKg)} كيلو</span></div>
      ${p.note ? `<div class="cart-line"><span class="nm">ملاحظة</span><span class="end">${esc(p.note)}</span></div>` : ''}
      ${p.canceled ? '<div class="s" style="color:#C0392B">العصرة دي ملغية</div>' : ''}`,
    actions: [
      { label: 'إغلاق', cls: 'btn-ghost' },
      p.canceled ? null : { label: 'إلغاء العصرة', cls: 'btn-danger', onClick: () => { setTimeout(() => cancelProd(p, after), 60); } },
    ].filter(Boolean),
  });
  return m;
}

async function cancelProd(p, after) {
  const ok = await confirmBox('إلغاء العصرة', 'الكمية هتخرج من المخزن تاني. متأكد؟', 'الغي', true);
  if (!ok) return false;
  try {
    const now = new Date().toISOString();
    await add('movements', {
      id: 'mvprodc-' + p.id, itemId: p.itemId, warehouseId: p.warehouseId, dir: 'out',
      reason: 'production_cancel', qty: num(p.units), date: now, refType: 'production', refId: p.id,
      note: 'إلغاء عصرة',
    });
    await update('productions', p.id, { canceled: true, canceledAt: now });
    toast('اتلغت', 'ok');
    after && after();
    return true;
  } catch (e) { console.error(e); toast('مش قادر ألغي', 'err'); return false; }
}
