// طبقة البيانات: Firebase (Firestore) أو وضع محلي للمعاينة
import { uid } from './util.js?v=1797955256';

export const dbState = { mode: 'local', ready: false, user: null, error: '' };
let cfg = null;
let fb = null; // { app, db, auth, api }

const LS_KEY = 'manahel-local-db-v1';
const lsKey = () => (typeof window !== 'undefined' && window.__MANAHEL_TEST__ ? LS_KEY + '-test' : LS_KEY);
const listeners = new Map(); // coll -> Set(cb)

/* ---------- الوضع المحلي ---------- */
function lsRead() {
  try { return JSON.parse(localStorage.getItem(lsKey()) || '{}'); } catch (e) { return {}; }
}
function lsWrite(all) {
  try { localStorage.setItem(lsKey(), JSON.stringify(all)); } catch (e) {}
}
function lsColl(coll) {
  const all = lsRead();
  if (!all[coll]) all[coll] = {};
  return all[coll];
}
function emit(coll) {
  const set = listeners.get(coll);
  if (!set) return;
  const rows = Object.entries(lsColl(coll)).map(([id, v]) => ({ id, ...v }));
  set.forEach((cb) => { try { cb(rows); } catch (e) { console.error(e); } });
}

/* ---------- التهيئة ---------- */
export async function initDb(config) {
  cfg = config || {};
  if (cfg.apiKey && cfg.projectId) {
    const base = 'https://www.gstatic.com/firebasejs/10.12.5/';
    const [{ initializeApp }, fs, authMod] = await Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-firestore.js'),
      import(base + 'firebase-auth.js'),
    ]);
    const app = initializeApp(cfg);
    const db = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
    const auth = authMod.getAuth(app);
    fb = { app, db, fs, auth, authMod };
    dbState.mode = 'cloud';
  } else {
    dbState.mode = 'local';
  }
  dbState.ready = true;
  return dbState.mode;
}

export const isCloud = () => dbState.mode === 'cloud';

/* ---------- المصادقة ---------- */
export function onAuth(cb) {
  if (!fb) { dbState.user = { email: 'وضع المعاينة', local: true }; cb(dbState.user); return () => {}; }
  return fb.authMod.onAuthStateChanged(fb.auth, (u) => {
    dbState.user = u ? { email: u.email, uid: u.uid } : null;
    cb(dbState.user);
  });
}
export async function signIn(email, password) {
  if (!fb) { dbState.user = { email: 'وضع المعاينة', local: true }; return dbState.user; }
  await fb.authMod.setPersistence(fb.auth, fb.authMod.browserLocalPersistence);
  const cred = await fb.authMod.signInWithEmailAndPassword(fb.auth, email, password);
  return { email: cred.user.email, uid: cred.user.uid };
}
export async function signOutNow() {
  if (fb) await fb.authMod.signOut(fb.auth);
  dbState.user = null;
}

/* ---------- القراءة والكتابة ---------- */
export function watch(coll, cb) {
  if (fb) {
    const { fs, db } = fb;
    return fs.onSnapshot(fs.collection(db, coll), (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      try { cb(rows); } catch (e) { console.error(e); }
    }, (err) => { console.warn('snapshot error', coll, err.message); });
  }
  if (!listeners.has(coll)) listeners.set(coll, new Set());
  listeners.get(coll).add(cb);
  const rows = Object.entries(lsColl(coll)).map(([id, v]) => ({ id, ...v }));
  setTimeout(() => cb(rows), 0);
  return () => { listeners.get(coll)?.delete(cb); };
}

export async function add(coll, data) {
  const id = data.id || uid(coll.slice(0, 3));
  const rec = { ...data, createdAt: data.createdAt || new Date().toISOString() };
  delete rec.id;
  if (fb) {
    const { fs, db } = fb;
    await fs.setDoc(fs.doc(db, coll, id), rec);
    return id;
  }
  const all = lsRead();
  all[coll] = all[coll] || {};
  all[coll][id] = rec;
  lsWrite(all);
  emit(coll);
  return id;
}

export async function update(coll, id, patch) {
  if (fb) {
    const { fs, db } = fb;
    await fs.setDoc(fs.doc(db, coll, id), { ...patch, updatedAt: new Date().toISOString() }, { merge: true });
    return true;
  }
  const all = lsRead();
  all[coll] = all[coll] || {};
  all[coll][id] = { ...(all[coll][id] || {}), ...patch, updatedAt: new Date().toISOString() };
  lsWrite(all);
  emit(coll);
  return true;
}

export async function remove(coll, id) {
  if (fb) {
    const { fs, db } = fb;
    await fs.deleteDoc(fs.doc(db, coll, id));
    return true;
  }
  const all = lsRead();
  if (all[coll]) delete all[coll][id];
  lsWrite(all);
  emit(coll);
  return true;
}

export async function clearLocal() {
  localStorage.removeItem(LS_KEY);
  return true;
}
