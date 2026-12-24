// الإعدادات
import { S, stockOf, costPerUnitOf, seasonsSorted, seasonStatus } from '../state.js?v=1798150365';
import { add, update, remove, isCloud, signOutNow } from '../db.js?v=1798150365';
import { esc, EGP, num, qtyTxt, fmtDate, toast, modal, confirmBox, downloadJson, dayKey, UNIT_OPTIONS, unitOptionsHtml, resolveUnit } from '../util.js?v=1798150365';
import { icon } from '../icons.js?v=1798150365';
import { pushSupported, permissionState, notifPrefs, saveNotifPrefs, enablePush, disablePush, currentSubscription, NOTIF_TYPES, SENDER_READY } from '../push.js?v=1798150365';
import { makeInternalBarcode, showBarcode } from '../barcode.js?v=1798150365';

export function render(el) {
  const st = S.settings || {};
  const prefs = notifPrefs();
  const supported = pushSupported();
  const perm = permissionState();
  el.innerHTML = `
    <div class="card">
      <div class="sec-title" style="margin:0 0 8px"><h2>بيانات المحل</h2></div>
      <label class="field"><span>الاسم</span><input class="input" id="sName" value="${esc(st.businessName || '')}" /></label>
      <label class="field"><span>التليفون</span><input class="input" id="sPhone" value="${esc(st.phone || '')}" inputmode="tel" /></label>
      <label class="field"><span>العنوان (يظهر في الفاتورة)</span><input class="input" id="sAddr" value="${esc(st.address || '')}" /></label>
      <label class="field"><span>بداية الموسم</span><input class="input" id="sSeason" type="date" value="${esc(dayKey(st.seasonStart || '2026-11-01'))}" /></label>
      <label class="field"><span>عدد الخلايا (لحساب متوسط التكلفة)</span><input class="input" id="sHives" type="number" inputmode="numeric" min="0" step="1" value="${st.hiveCount != null ? st.hiveCount : ''}" placeholder="مثلاً 40" /></label>
      <div class="s" style="font-size:12.5px;color:var(--muted);margin:-4px 0 10px">بيستخدم في شاشة الخلايا: متوسط تكلفة الخلية = إجمالي تكاليف الخلايا ÷ العدد ده. لو سِبته فاضي، المتوسط يبقى على العملية الواحدة.</div>
      <button class="btn btn-primary btn-block" id="saveBiz">حفظ البيانات</button>
    </div>

    <button class="btn btn-ghost btn-block" id="openBal" style="margin-bottom:12px">${icon('wallet', 'ic-sm')} الأرصدة الافتتاحية</button>

    <div class="sec-title"><h2>الأصناف</h2><span class="hint">${S.items.length}</span></div>
    <button class="btn btn-ghost btn-block" id="addItem" style="margin-bottom:10px">+ صنف جديد</button>
    <div class="list">
      ${S.items.map((it) => `<div class="list-row" data-iid="${it.id}" style="cursor:pointer">
        <span class="grow">
          <span class="t">${esc(it.name)}${it.active === false ? ' <span class="badge">موقوف</span>' : ''}</span>
          <span class="s">جملة ${EGP(it.wholesalePrice)} • قطاعي ${EGP(it.retailPrice)} • رصيد ${qtyTxt(stockOf(it.id))} ${esc(it.unitLabel || '')}</span>
        </span>
      </div>`).join('')}
    </div>

    <div class="sec-title"><h2>المخازن</h2></div>
    <button class="btn btn-ghost btn-block" id="addWh" style="margin-bottom:10px">+ مخزن جديد</button>
    <div class="list">
      ${S.warehouses.map((w) => `<div class="list-row" data-wid="${w.id}" style="cursor:pointer">
        <span class="ico-box">${icon('box')}</span>
        <span class="grow"><span class="t">${esc(w.name)}</span><span class="s">${w.active === false ? 'موقوف' : 'شغال'}</span></span>
      </div>`).join('')}
    </div>

    <div class="sec-title"><h2>المواسم</h2><span class="hint">${S.seasons.length}</span></div>
    <div class="list" style="margin-bottom:10px">
      ${seasonsSorted().map((s) => {
        const st = seasonStatus(s);
        const b = st === 'جاري' ? '<span class="badge ok" style="font-size:10px">جاري</span>' : st === 'جاي' ? '<span class="badge" style="font-size:10px">جاي</span>' : '';
        return `<div class="list-row" data-sid="${esc(s.id)}" style="cursor:pointer">
          <span class="ico-box">${icon('calendar')}</span>
          <span class="grow"><span class="t">${esc(s.name)} ${b}</span><span class="s">${fmtDate(s.start)} — ${fmtDate(s.end)}</span></span>
        </div>`;
      }).join('')}
    </div>
    ${S.seasons.length === 0 ? '<div class="empty" style="margin-bottom:10px">مفيش مواسم — ضيف موسم بالاسم وتاريخ البداية والنهاية</div>' : ''}
    <button class="btn btn-ghost btn-block" id="addSeason" style="margin-bottom:10px">+ موسم جديد</button>
    <button class="btn btn-primary btn-block" id="seasonsReport" style="margin-bottom:10px">${icon('chart', 'ic-sm')} تقرير المواسم والمقارنة</button>

    <div class="sec-title"><h2>الإشعارات على الموبايل</h2></div>
    <div class="card" style="margin-bottom:10px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
        <div class="grow" style="min-width:0">
          <div style="font-weight:800;font-size:15px" id="pushTitle">${supported ? (perm === 'denied' ? 'الإشعارات مرفوضة من المتصفح' : prefs.enabled ? 'الإشعارات شغالة' : 'الإشعارات مقفولة') : 'المتصفح ده مش بيدعم الإشعارات'}</div>
          <div class="s" id="pushStatus" style="font-size:12.5px;color:var(--muted)">${supported ? 'اضغط تشغيل ووافق على الإذن — هيوصلك تنبيه على التليفون حتى لو البرنامج مقفول' : 'افتح البرنامج من كروم على أندرويد'}</div>
        </div>
        ${supported ? `<button class="btn ${prefs.enabled ? 'btn-ghost' : 'btn-primary'} btn-sm" id="pushToggle" style="flex:0 0 auto">${prefs.enabled ? 'اقفل' : 'تشغيل'}</button>` : ''}
      </div>
      <div class="chips" id="notifChips" style="margin:12px 0 0">
        ${NOTIF_TYPES.map((t) => `<button type="button" class="chip ${prefs[t.key] ? 'on' : ''}" data-nt="${t.key}" ${prefs.enabled ? '' : 'disabled'} style="${prefs.enabled ? '' : 'opacity:.5'}">${t.label}</button>`).join('')}
      </div>
      <div class="s" style="font-size:12px;color:var(--muted);margin-top:8px">${NOTIF_TYPES.map((t) => t.label + ': ' + t.sub).join(' • ')}</div>
      ${SENDER_READY ? '' : '<div class="s" style="font-size:12px;color:#8A5A08;background:var(--honey-soft);border-radius:12px;padding:8px 10px;margin-top:8px">الجهاز بيتسجل تمام، بس الإرسال التلقائي لسه بيتظبط — التنبيهات هتوصلك أول ما يتفعّل.</div>'}
    </div>

    <div class="sec-title"><h2>نسخة احتياطية</h2></div>
    <button class="btn btn-ghost btn-block" id="exportBtn" style="margin-bottom:10px">${icon('download', 'ic-sm')} النسخة الاحتياطية والاسترجاع</button>

    <div class="sec-title"><h2>الحساب</h2></div>
    <div class="card">
      <div class="s" style="color:#7A6E5F;margin-bottom:8px">${isCloud() ? 'متصل بـ Firebase — البيانات على حسابك' : 'وضع المعاينة المحلي (مش متزامن)'}</div>
      <button class="btn btn-danger btn-block" id="logoutBtn">خروج</button>
    </div>
    <div style="height:24px"></div>
  `;

  const ob = el.querySelector('#openBal');
  if (ob) ob.onclick = () => { location.hash = '#/opening'; };
  el.querySelector('#saveBiz').onclick = async () => {
    await update('settings', 'main', {
      businessName: el.querySelector('#sName').value.trim() || 'مناحل عزة الاسلام',
      phone: el.querySelector('#sPhone').value.trim(),
      address: el.querySelector('#sAddr').value.trim(),
      seasonStart: el.querySelector('#sSeason').value || '2026-11-01',
      hiveCount: el.querySelector('#sHives').value.trim() === '' ? null : num(el.querySelector('#sHives').value),
    });
    const bn = document.getElementById('brandName');
    if (bn) bn.textContent = el.querySelector('#sName').value.trim() || 'مناحل عزة الاسلام';
    toast('اتحفظ', 'ok');
  };

  el.querySelector('#addItem').onclick = () => itemModal(null, () => render(el));
  el.querySelectorAll('[data-iid]').forEach((row) => {
    row.onclick = () => itemModal(S.items.find((i) => i.id === row.dataset.iid), () => render(el));
  });

  el.querySelector('#addWh').onclick = () => warehouseModal(null, () => render(el));
  el.querySelectorAll('[data-wid]').forEach((row) => {
    row.onclick = () => warehouseModal(S.warehouses.find((w) => w.id === row.dataset.wid), () => render(el));
  });

  el.querySelector('#addSeason').onclick = () => seasonModal(null, () => render(el));
  el.querySelectorAll('[data-sid]').forEach((row) => {
    row.onclick = () => seasonModal(S.seasons.find((x) => x.id === row.dataset.sid), () => render(el));
  });
  el.querySelector('#seasonsReport').onclick = () => { location.hash = '#/seasons'; };

  el.querySelector('#exportBtn').onclick = () => { location.hash = '#/backup'; };

  /* ---------- الإشعارات ---------- */
  const pt = el.querySelector('#pushToggle');
  if (pt) pt.onclick = async () => {
    pt.disabled = true;
    if (prefs.enabled) { await disablePush(); }
    else {
      const r = await enablePush();
      if (!r.ok) { pt.disabled = false; render(el); return; }
    }
    render(el);
  };
  el.querySelectorAll('#notifChips .chip').forEach((b) => {
    b.onclick = async () => {
      if (!prefs.enabled) { toast('شغّل الإشعارات الأول', 'err'); return; }
      const key = b.dataset.nt;
      const next = !prefs[key];
      await saveNotifPrefs({ [key]: next });
      b.classList.toggle('on', next);
      prefs[key] = next;
      toast(next ? 'اتشغل' : 'اتقفل', 'ok');
    };
  });
  if (supported) {
    currentSubscription().then((sub) => {
      const line = el.querySelector('#pushStatus');
      if (!line) return;
      if (sub) line.textContent = SENDER_READY ? 'الجهاز ده مسجل — هيوصلك تنبيه حتى لو البرنامج مقفول' : 'الجهاز ده مسجل ✅ — التنبيهات هتبدأ أول ما الإرسال التلقائي يتفعّل';
      else if (prefs.enabled) line.textContent = 'الصلاحية موجودة بس الجهاز مش مسجل — اضغط اقفل وبعدين تشغيل';
    }).catch(() => {});
  }

  el.querySelector('#logoutBtn').onclick = async () => {
    if (!(await confirmBox('خروج', 'هتحتاج تدخل تاني بالإيميل والباسورد.', 'خروج', true))) return;
    await signOutNow();
    location.reload();
  };
}

function itemModal(existing, after) {
  const it = existing || {};
  const curUnit = String(it.unitLabel || 'كيلو').trim();
  const unitKnown = UNIT_OPTIONS.some((u) => u.label === curUnit);
  const cpuShown = costPerUnitOf(it);
  const m = modal({
    title: existing ? 'تعديل صنف' : 'صنف جديد',
    body: `
      <label class="field"><span>اسم الصنف</span><input class="input" id="iName" value="${esc(it.name || '')}" placeholder="عسل برسيم — كيلو" /></label>
      <div class="grid2">
        <label class="field"><span>نوع العسل</span><input class="input" id="iType" value="${esc(it.type || '')}" placeholder="برسيم" /></label>
        <label class="field"><span>الوحدة</span><select class="input" id="iUnit">${unitOptionsHtml(curUnit)}</select></label>
      </div>
      <label class="field" id="iUnitOtherBox" ${unitKnown ? 'hidden' : ''}><span>اسم الوحدة</span><input class="input" id="iUnitOther" value="${unitKnown ? '' : esc(curUnit)}" placeholder="مثلاً: علبة صغيرة" /></label>
      <div class="grid2">
        <label class="field"><span>سعر الجملة (للوحدة)</span><input class="input" id="iWhole" inputmode="decimal" value="${it.wholesalePrice != null ? it.wholesalePrice : ''}" placeholder="0" /></label>
        <label class="field"><span>سعر القطاعي (للوحدة)</span><input class="input" id="iRetail" inputmode="decimal" value="${it.retailPrice != null ? it.retailPrice : ''}" placeholder="0" /></label>
      </div>
      <div class="grid2">
        <label class="field"><span>تكلفة الوحدة (ج)</span><input class="input" id="iCostUnit" inputmode="decimal" value="${cpuShown != null ? cpuShown : ''}" placeholder="فاضية = تقديري" /></label>
        <label class="field"><span>حد التنبيه (رصيد قليل)</span><input class="input" id="iMin" inputmode="decimal" value="${it.minStock != null ? it.minStock : 5}" placeholder="5" /></label>
      </div>
      <label class="field"><span>الباركود (اختياري)</span>
        <div class="row" style="gap:8px">
          <input class="input" id="iBarcode" value="${esc(it.barcode || '')}" placeholder="سيبه فاضي = كود داخلي" style="flex:1" />
          <button class="btn btn-ghost" id="iBcShow" type="button" style="flex:0 0 auto">${icon('barcode', 'ic-sm')}</button>
        </div>
      </label>
      ${existing ? `<label class="field"><span>الحالة</span>
        <select class="input" id="iActive"><option value="1" ${it.active !== false ? 'selected' : ''}>شغال</option><option value="0" ${it.active === false ? 'selected' : ''}>موقوف</option></select></label>
        <button class="btn btn-danger btn-block" id="delItem">حذف الصنف</button>` : ''}`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#iName').value.trim();
          if (!name) { toast('اكتب اسم الصنف', 'err'); return false; }
          const barcodeInput = m.el.querySelector('#iBarcode').value.trim();
          const unitPick = resolveUnit(m.el.querySelector('#iUnit').value, (m.el.querySelector('#iUnitOther') || {}).value);
          const costInp = m.el.querySelector('#iCostUnit').value.trim();
          const data = {
            name,
            barcode: barcodeInput || (existing && existing.barcode) || makeInternalBarcode(existing ? existing.id : 'tmp-' + Date.now()),
            type: m.el.querySelector('#iType').value.trim(),
            ...unitPick,
            costPerUnit: costInp === '' ? null : num(costInp),
            costPerKg: (unitPick.weightKg && costInp !== '') ? Math.round((num(costInp) / unitPick.weightKg) * 10000) / 10000 : (existing ? (existing.costPerKg != null ? existing.costPerKg : null) : null),
            minStock: num(m.el.querySelector('#iMin').value),
            wholesalePrice: num(m.el.querySelector('#iWhole').value),
            retailPrice: num(m.el.querySelector('#iRetail').value),
            active: existing ? m.el.querySelector('#iActive').value === '1' : true,
          };
          if (existing) await update('items', existing.id, data);
          else await add('items', data);
          toast('اتحفظ', 'ok');
          after && after();
        }
      },
    ],
  });
  const unitSel = m.el.querySelector('#iUnit');
  const otherBox = m.el.querySelector('#iUnitOtherBox');
  if (unitSel && otherBox) unitSel.onchange = () => { otherBox.hidden = unitSel.value !== '__other'; if (unitSel.value === '__other') m.el.querySelector('#iUnitOther').focus(); };
  const bcBtn = m.el.querySelector('#iBcShow');
  if (bcBtn) bcBtn.onclick = () => {
    const preview = {
      id: existing ? existing.id : 'tmp',
      name: m.el.querySelector('#iName').value.trim() || 'صنف',
      barcode: m.el.querySelector('#iBarcode').value.trim(),
      retailPrice: num(m.el.querySelector('#iRetail').value),
    };
    showBarcode(preview);
  };
  const del = m.el.querySelector('#delItem');
  if (del) del.onclick = async () => {
    m.close();
    if (await confirmBox('حذف الصنف', 'الأفضل توقفه بدل حذفه لو عليه حركات. متأكد من الحذف؟', 'احذف', true)) {
      await remove('items', existing.id); toast('اتحذف', 'ok'); after && after();
    }
  };
}

function warehouseModal(existing, after) {
  const w = existing || {};
  const m = modal({
    title: existing ? 'تعديل مخزن' : 'مخزن جديد',
    body: `
      <label class="field"><span>اسم المخزن</span><input class="input" id="wName" value="${esc(w.name || '')}" placeholder="المخزن الرئيسي / مخزن الفرع" /></label>
      ${existing ? `<label class="field"><span>الحالة</span>
        <select class="input" id="wActive"><option value="1" ${w.active !== false ? 'selected' : ''}>شغال</option><option value="0" ${w.active === false ? 'selected' : ''}>موقوف</option></select></label>` : ''}`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      {
        label: 'حفظ', cls: 'btn-primary', onClick: async () => {
          const name = m.el.querySelector('#wName').value.trim();
          if (!name) { toast('اكتب الاسم', 'err'); return false; }
          const data = { name, active: existing ? m.el.querySelector('#wActive').value === '1' : true };
          if (existing) await update('warehouses', existing.id, data);
          else await add('warehouses', data);
          toast('اتحفظ', 'ok');
          after && after();
        }
      },
    ],
  });
}

/* ---------- موسم: إضافة/تعديل/حذف ---------- */
function seasonModal(existing, after) {
  const s = existing || {};
  const m = modal({
    title: existing ? 'تعديل موسم' : 'موسم جديد',
    body: `
      <label class="field"><span>اسم الموسم</span><input class="input" id="snName" value="${esc(s.name || '')}" placeholder="موسم البرسيم" /></label>
      <div class="grid2">
        <label class="field"><span>من تاريخ</span><input class="input" id="snStart" type="date" value="${s.start ? dayKey(s.start) : dayKey(new Date())}" /></label>
        <label class="field"><span>إلى تاريخ</span><input class="input" id="snEnd" type="date" value="${s.end ? dayKey(s.end) : dayKey(new Date())}" /></label>
      </div>
      <div class="s" style="font-size:12.5px;color:var(--muted)">التقرير بيجمع كل الفواتير والمصاريف والإنتاج اللي واقع بين التاريخين.</div>
      ${existing ? '<button class="btn btn-danger btn-block" id="delSeason" style="margin-top:10px">حذف الموسم</button>' : ''}`,
    actions: [
      { label: 'إلغاء', cls: 'btn-ghost' },
      { label: 'حفظ', cls: 'btn-primary', onClick: () => { saveSeason(); return false; } },
    ],
  });

  async function saveSeason() {
    const name = m.el.querySelector('#snName').value.trim();
    const start = m.el.querySelector('#snStart').value;
    const end = m.el.querySelector('#snEnd').value;
    if (!name) { toast('اكتب اسم الموسم', 'err'); return; }
    if (!start || !end) { toast('اكتب تاريخ البداية والنهاية', 'err'); return; }
    if (end < start) { toast('تاريخ النهاية لازم يكون بعد البداية', 'err'); return; }
    try {
      if (existing) await update('seasons', existing.id, { name, start, end });
      else await add('seasons', { name, start, end });
      toast('اتحفظ', 'ok');
      m.close();
      after && after();
    } catch (e) { console.error(e); toast('مش قادر أحفظ', 'err'); }
  }

  const del = m.el.querySelector('#delSeason');
  if (del) del.onclick = async () => {
    m.close();
    if (!(await confirmBox('حذف الموسم', 'هيتشال من القايمة، وتقاريره تختفي. الفواتير والمصاريف نفسها مش هتتأثر. متأكد؟', 'احذف', true))) return;
    try { await remove('seasons', existing.id); toast('اتحذف', 'ok'); after && after(); }
    catch (e) { console.error(e); toast('مش قادر أحذف', 'err'); }
  };
}
