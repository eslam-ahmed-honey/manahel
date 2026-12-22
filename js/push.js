// الإشعارات على الموبايل (Web Push) — تسجيل الجهاز وإدارة الأنواع
import { S } from './state.js?v=1797960545';
import { add, update, remove, isCloud } from './db.js?v=1797960545';
import { toast } from './util.js?v=1797960545';

/* المُرسل التلقائي لسه متفعّلش على السيرفر — لحد ما يتفعّل، بنقول للمستخدم الحقيقة */
export const SENDER_READY = false;
export const VAPID_PUBLIC = 'BBLE0X6GRaNZ5l_JIp2IW88yiyaE2xgq3byANC_6AIBt2hdtk7biWojpFB962fyWgO2WbjMXgSc0268s-9KmOuM';
const LS_SUB = 'manahel-push-sub';

export const NOTIF_TYPES = [
  { key: 'stock', label: 'رصيد قليل', sub: 'لما صنف يوصل الحد الأدنى' },
  { key: 'hives', label: 'تذكير الخلايا', sub: 'لما معاد التغذية أو العلاج أو الفحص يحل' },
  { key: 'debt', label: 'ديون العملاء', sub: 'عميل عدّى 30 يوم من غير دفعة وعليه باقي' },
];

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const permissionState = () => (pushSupported() ? Notification.permission : 'unsupported');

/* إعدادات الإشعارات: في settings.main.notif */
export function notifPrefs() {
  const n = (S.settings && S.settings.notif) || {};
  return {
    enabled: n.enabled === true,
    stock: n.stock !== false,
    hives: n.hives !== false,
    debt: n.debt !== false,
  };
}

export async function saveNotifPrefs(patch) {
  const next = { ...notifPrefs(), ...patch };
  if (isCloud()) await update('settings', 'main', { notif: next });
  else await update('settings', 'main', { notif: next });
  return next;
}

const b64ToU8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const s = (b64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

const subId = (endpoint) => 'sub-' + Math.abs(hashCode(endpoint)).toString(36) + '-' + endpoint.slice(-12).replace(/[^a-zA-Z0-9]/g, '');
function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
  return h;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch (e) { return null; }
}

/* تسجيل الجهاز: يطلب الإذن، يشترك، ويحفظ الاشتراك */
export async function enablePush() {
  if (!pushSupported()) { toast('المتصفح ده مش بيدعم الإشعارات', 'err'); return { ok: false, reason: 'unsupported' }; }
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    toast(perm === 'denied' ? 'الإشعارات مرفوضة من إعدادات المتصفح' : 'لازم توافق على الإشعارات', 'err');
    return { ok: false, reason: perm };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID_PUBLIC) });
    }
    const json = sub.toJSON();
    const doc = {
      id: subId(json.endpoint),
      endpoint: json.endpoint,
      keys: json.keys || {},
      platform: /android/i.test(navigator.userAgent) ? 'android' : /iphone|ipad/i.test(navigator.userAgent) ? 'ios' : 'desktop',
      createdAt: new Date().toISOString(),
      active: true,
    };
    if (isCloud()) await add('pushSubs', doc);
    else { try { localStorage.setItem(LS_SUB, JSON.stringify(doc)); } catch (e) {} }
    await saveNotifPrefs({ enabled: true });
    toast('الإشعارات اتشغلت', 'ok');
    return { ok: true, id: doc.id };
  } catch (e) {
    console.error(e);
    toast('مش قادر أشغّل الإشعارات: ' + (e && e.message ? e.message : ''), 'err');
    return { ok: false, reason: 'subscribe_failed', error: String(e && e.message) };
  }
}

export async function disablePush() {
  try {
    const sub = await currentSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      const id = subId(endpoint);
      if (isCloud()) { try { await remove('pushSubs', id); } catch (e) {} }
      else { try { localStorage.removeItem(LS_SUB); } catch (e) {} }
    }
    await saveNotifPrefs({ enabled: false });
    toast('الإشعارات اتقفلت', 'ok');
    return { ok: true };
  } catch (e) {
    console.error(e);
    toast('مش قادر أقفل الإشعارات', 'err');
    return { ok: false };
  }
}

export const localSub = () => { try { return JSON.parse(localStorage.getItem(LS_SUB) || 'null'); } catch (e) { return null; } };
