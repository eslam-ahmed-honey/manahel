// ماسح الباركود بالكاميرا — مع إدخال يدوي بديل
import { esc, toast, modal, vibrate } from './util.js?v=1797889989';
import { icon } from './icons.js?v=1797889989';
import { normalizeCode } from './barcode.js?v=1797889989';

export function openScanner(onCode) {
  const supported = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  let stream = null;
  let timer = null;
  let done = false;

  const m = modal({
    title: 'مسح الباركود',
    body: `
      ${supported
        ? `<div class="scan-wrap"><video id="scanVideo" playsinline muted></video><div class="scan-frame"></div></div>
           <div class="s" style="color:var(--muted);text-align:center;margin:6px 0 2px">وجّه الكاميرا ناحية الباركود</div>`
        : `<div class="card" style="margin-bottom:10px"><div class="s" style="color:var(--muted)">المتصفح ده مش بيدعم المسح بالكاميرا — اكتب الباركود في الخانة تحت.</div></div>`}
      <label class="field"><span>الباركود (إدخال يدوي)</span>
        <div class="row" style="gap:8px">
          <input class="input" id="scanInput" inputmode="numeric" placeholder="اكتب أو الصق الكود" style="flex:1" />
          <button class="btn btn-primary" id="scanGo" style="flex:0 0 auto">${icon('check', 'ic-sm')}</button>
        </div>
      </label>`,
    actions: [{ label: 'إغلاق', cls: 'btn-ghost' }],
  });

  const root = m.el;
  const input = root.querySelector('#scanInput');
  const video = root.querySelector('#scanVideo');

  function stop() {
    done = true;
    if (timer) { clearInterval(timer); timer = null; }
    if (stream) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} stream = null; }
  }

  function finish(code) {
    const val = normalizeCode(code);
    if (!val) return;
    stop();
    vibrate(18);
    m.close();
    onCode(val);
  }

  const goBtn = root.querySelector('#scanGo');
  goBtn.onclick = () => finish(input.value);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(input.value); } });

  const obs = new MutationObserver(() => {
    if (!document.body.contains(root) && !done) { stop(); obs.disconnect(); }
  });
  obs.observe(document.getElementById('modalRoot'), { childList: true });

  if (supported && video && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        video.srcObject = stream;
        await video.play().catch(() => {});
        const detector = new window.BarcodeDetector({
          formats: ['code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'qr_code'],
        });
        timer = setInterval(async () => {
          if (done || !video.videoWidth) return;
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length) finish(codes[0].rawValue);
          } catch (e) {}
        }, 350);
      } catch (e) {
        console.error(e);
        const note = root.querySelector('.scan-wrap');
        if (note) note.outerHTML = '<div class="card" style="margin-bottom:10px"><div class="s" style="color:var(--muted)">مش قادر يفتح الكاميرا — اكتب الباركود تحت أو اسمح بالكاميرا للموقع.</div></div>';
        if (input) input.focus();
      }
    })();
  }
  setTimeout(() => { try { input.focus(); } catch (e) {} }, 250);
  return m;
}
