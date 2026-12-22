// كروت المنتجات (QR)
import { esc } from '../util.js?v=1797972688';
import { icon } from '../icons.js?v=1797972688';

const SITE = 'https://eslam-ahmed-honey.github.io/';
const NAME = 'مناحل عزة الاسلام';
const TAG = 'عسل طبيعي — جملة وقطاعي';
const WA = '01066247193';

let per = 6;
let libLoading = null;

function loadLib() {
  if (window.qrcode) return Promise.resolve(true);
  if (libLoading) return libLoading;
  libLoading = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'js/qrcode.js?v=1';
    s.onload = () => resolve(!!window.qrcode);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
  return libLoading;
}

function qrSvg(text) {
  if (!window.qrcode) return '';
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
}

function cardHtml(svg) {
  return `<div class="qr-card">
    <div class="qr-img">${svg}</div>
    <div class="qr-name">${esc(NAME)}</div>
    <div class="qr-tag">${esc(TAG)}</div>
    <div class="qr-wa">واتساب ${WA}</div>
  </div>`;
}

function sheetHtml() {
  const one = cardHtml(qrSvg(SITE));
  return `<div class="qr-sheet"><div class="qr-grid" data-per="${per}">${one.repeat(per)}</div></div>`;
}

function fitPreview(el) {
  const prev = el.querySelector('#qrPrev');
  if (!prev) return;
  const sheet = prev.querySelector('.qr-sheet');
  const w = prev.clientWidth || 320;
  const scale = Math.min(1, (w - 2) / sheet.offsetWidth);
  sheet.style.transform = `scale(${scale})`;
  sheet.style.transformOrigin = 'top right';
  prev.style.height = Math.round(sheet.offsetHeight * scale) + 'px';
}

export function render(el) {
  el.innerHTML = '<div class="empty">بيجهّز الكروت…</div>';
  loadLib().then((ok) => {
    if (!ok) { el.innerHTML = '<div class="empty">مش قادر أحمّل مولّد الـQR — جرّب تحديث الصفحة</div>'; return; }
    el.innerHTML = `
      <div class="card" style="padding:12px;margin-bottom:12px">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px">
          <b style="font-size:15px">كروت المنتجات (QR)</b>
          <span class="s" style="font-size:12px">${per} في الورقة</span>
        </div>
        <div class="seg" id="qrPer" style="margin:10px 0">
          <button data-p="6" class="${per === 6 ? 'on' : ''}">6 كروت</button>
          <button data-p="8" class="${per === 8 ? 'on' : ''}">8 كروت</button>
        </div>
        <button class="btn btn-primary btn-block" id="qrPrint">${icon('print', 'ic-sm')} طباعة الورقة</button>
        <div class="s" style="color:var(--muted);margin-top:8px;font-size:12px;line-height:1.6">الورقة مقاس A4 — في الطباعة اختار المقاس 100% (مش Fit to page) عشان الـQR يطلع بمقاسه الصح. الكارت عليه خط قص متقطّع.</div>
      </div>
      <div class="qr-prev" id="qrPrev">${sheetHtml()}</div>
      <div style="height:16px"></div>
    `;
    el.querySelectorAll('#qrPer button').forEach((b) => {
      b.onclick = () => { per = Number(b.dataset.p) || 6; render(el); };
    });
    const pb = el.querySelector('#qrPrint');
    if (pb) pb.onclick = () => {
      document.getElementById('printRoot').innerHTML = sheetHtml();
      window.print();
    };
    fitPreview(el);
    window.addEventListener('resize', () => fitPreview(el), { once: true });
  });
}
