// سجل التعديلات — بيسجل كل عملية مهمة بالوقت
import { add } from './db.js?v=1797972688';

export async function logEvent(action, label, details) {
  try {
    await add('auditLog', {
      action,
      label: String(label || ''),
      details: String(details || ''),
      by: 'المستخدم الحالي',
      at: new Date().toISOString(),
    });
  } catch (e) {
    console.warn('audit log failed', e && e.message);
  }
}
