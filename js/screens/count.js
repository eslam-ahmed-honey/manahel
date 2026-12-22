// جرد سريع: الكمية الفعلية والفرق وتسوية
import { S, activeItems, stockOf, mainWarehouse } from '../state.js?v=1797938037';
import { add } from '../db.js?v=1797938037';
import { esc, num, qtyTxt, toast, modal } from '../util.js?v=1797938037';
import { icon } from '../icons.js?v=1797938037';

let actuals = {};

export function render(el) {
  const wh = mainWarehouse().id;
  const items = activeItems();
  const rows = items.map((it) => ({ it, cur: stockOf(it.id, wh), act: actuals[it.id] }));
  const diffs = rows.filter((r) => r.act != null && Math.abs(r.act - r.cur) > 0.0001);

  el.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div class="s" style="color:#7A6E5F">اكتب الكمية اللي عدّيتها. البرنامج بيحسب الفرق لوحده.</div>
    </div>
    <div class="list">
      ${rows.map(({ it, cur, act }) => {
        const d = act == null ? null : Math.round((act - cur) * 1000) / 1000;
        const color = d == null || Math.abs(d) < 0.0001 ? '#8A8078' : d < 0 ? '#C0392B' : '#1F7A4D';
        const dtxt = d == null || Math.abs(d) < 0.0001 ? '—' : (d > 0 ? '+' : '') + qtyTxt(d);
        return `<div class="list-row" data-iid="${it.id}" style="align-items:center">
          <span class="grow">
            <span class="t">${esc(it.name)}</span>
            <span class="s">الرصيد ${qtyTxt(cur)} ${esc(it.unitLabel || '')}</span>
          </span>
          <input class="input jrd-in" data-inp="${it.id}" inputmode="decimal" placeholder="${qtyTxt(cur)}"
            value="${act == null ? '' : qtyTxt(act)}"
            style="width:88px;min-height:44px;text-align:center;font-weight:800" />
          <span class="end" style="color:${color};min-width:64px;text-align:left;font-weight:800" data-diff="${it.id}">${dtxt}</span>
        </div>`;
      }).join('')}
    </div>
    <div style="height:90px"></div>
    <div class="total-bar">
      <button class="sum" id="diffSum" type="button">
        <span>${diffs.length ? diffs.length + ' صنف فيه فرق' : 'مفيش فروق'}</span>
        <b>${diffs.length ? 'جاهز' : '—'}</b>
      </button>
      <button class="btn btn-primary btn-xl" id="commitBtn" ${diffs.length ? '' : 'disabled'}>اعتمد الجرد</button>
    </div>
  `;

  const update = (id, raw) => {
    const it = items.find((i) => i.id === id);
    const cur = stockOf(id, wh);
    const v = String(raw || '').trim();
    actuals[id] = v === '' ? null : num(v);
    const act = actuals[id];
    const d = act == null ? null : Math.round((act - cur) * 1000) / 1000;
    const cell = el.querySelector('[data-diff="' + id + '"]');
    if (cell) {
      cell.textContent = d == null || Math.abs(d) < 0.0001 ? '—' : (d > 0 ? '+' : '') + qtyTxt(d);
      cell.style.color = d == null || Math.abs(d) < 0.0001 ? '#8A8078' : d < 0 ? '#C0392B' : '#1F7A4D';
    }
    const list = activeItems().filter((i) => actuals[i.id] != null && Math.abs(actuals[i.id] - stockOf(i.id, wh)) > 0.0001);
    const sum = el.querySelector('#diffSum');
    if (sum) sum.innerHTML = `<span>${list.length ? list.length + ' صنف فيه فرق' : 'مفيش فروق'}</span><b>${list.length ? 'جاهز' : '—'}</b>`;
    const btn = el.querySelector('#commitBtn');
    if (btn) btn.disabled = list.length === 0;
  };

  el.querySelectorAll('[data-inp]').forEach((inp) => {
    inp.oninput = () => update(inp.dataset.inp, inp.value);
  });

  el.querySelector('#commitBtn').onclick = async () => {
    const now = new Date().toISOString();
    const changes = items
      .filter((it) => actuals[it.id] != null && Math.abs(actuals[it.id] - stockOf(it.id, wh)) > 0.0001)
      .map((it) => ({ it, cur: stockOf(it.id, wh), act: actuals[it.id], diff: Math.round((actuals[it.id] - stockOf(it.id, wh)) * 1000) / 1000 }));
    if (!changes.length) return;
    const m = modal({
      title: 'اعتماد الجرد',
      body: `<p style="margin:0;color:#5A4A33;font-size:15px">${changes.length} صنف فيهم فرق — هيتعمل لكل واحد حركة تسوية جرد والرصيد يبقى الفعلي. متأكد؟</p>`,
      actions: [
        { label: 'رجوع', cls: 'btn-ghost' },
        {
          label: 'اعتمد', cls: 'btn-primary', onClick: async () => {
            for (const c of changes) {
              await add('movements', {
                itemId: c.it.id,
                warehouseId: wh,
                dir: c.diff > 0 ? 'in' : 'out',
                reason: c.diff > 0 ? 'count_in' : 'count_out',
                qty: Math.abs(c.diff),
                date: now,
                note: 'تسوية جرد',
              });
            }
            actuals = {};
            toast('اتعمل جرد ' + changes.length + ' صنف', 'ok');
            render(el);
          }
        },
      ],
    });
    return m;
  };
}
