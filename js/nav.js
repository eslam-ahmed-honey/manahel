// التنقل: زرار الرجوع + حماية التعديلات اللي مش محفوظة
let dirtyFn = null;
let cleanupFn = null;

export function setDirty(fn, cleanup) { dirtyFn = fn || null; cleanupFn = cleanup || null; }
export function clearDirty() { dirtyFn = null; cleanupFn = null; }
export function isDirty() { try { return !!(dirtyFn && dirtyFn()); } catch (e) { return false; } }
export function runCleanup() { try { if (cleanupFn) cleanupFn(); } catch (e) {} clearDirty(); }
