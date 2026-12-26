// عناصر «المزيد» — بتستخدمها القايمة الجانبية (ديسكتوب) والمودال (موبايل)
/* أقسام القايمة — نفس العناصر لكن متجمعة بعناوين صغيرة */
export const MENU_GROUPS = [
  { id: 'sell', t: 'البيع' },
  { id: 'stock', t: 'المخزن والمشتريات' },
  { id: 'money', t: 'الحسابات' },
  { id: 'reports', t: 'التقارير' },
  { id: 'settings', t: 'الإعدادات' },
];

export const MORE_ITEMS = [
  { r: 'consignments', g: 'stock', ic: 'transfer', t: 'بضاعة أمانة', s: 'بضاعة عند المحلات' },
  { r: 'purchases', g: 'stock', ic: 'arrowIn', t: 'المشتريات', s: 'توريد من مورد — فاتورة شراء' },
  { r: 'suppliers', g: 'money', ic: 'user', t: 'الموردين', s: 'اللي بتشتري منهم' },
  { r: 'treasury', g: 'money', ic: 'money', t: 'الخزينة', s: 'الكاش الداخل والخارج' },
  { r: 'returns', g: 'sell', ic: 'arrowOut', t: 'المرتجعات', s: 'بضاعة رجعت من العملاء' },
  { r: 'invoices', g: 'sell', ic: 'sell', t: 'فواتير العملاء', s: 'فواتير البيع — أرشيف كامل' },
  { r: 'bills', g: 'money', ic: 'wallet', t: 'فواتير الموردين', s: 'فواتير الشراء — المتبقي والأقدم أول' },
  { r: 'movements', g: 'stock', ic: 'transfer', t: 'آخر الحركات', s: 'دخول وخروج البضاعة' },
  { r: 'expenses', g: 'money', ic: 'wallet', t: 'المصاريف', s: 'عادية ودورية' },
  { r: 'profits', g: 'money', ic: 'chart', t: 'الأرباح', s: 'الربح لكل صنف' },
  { r: 'seasons', g: 'reports', ic: 'calendar', t: 'المواسم', s: 'إنتاج ومقارنة' },
  { r: 'prices', g: 'money', ic: 'money', t: 'قايمة الأسعار', s: 'قطاعي وجملة' },
  { r: 'priceadjust', g: 'money', ic: 'money', t: 'تعديل الأسعار', s: 'بنسخة واحدة' },
  { r: 'orders', g: 'sell', ic: 'sell', t: 'الطلبيات', s: 'لحد التسليم' },
  { r: 'qrcards', g: 'sell', ic: 'barcode', t: 'كروت المنتجات', s: 'QR للمنحل' },
  { r: 'hives', g: 'reports', ic: 'box', t: 'الخلايا', s: 'تغذية وعلاج' },
  { r: 'count', g: 'stock', ic: 'box', t: 'جرد', s: 'عدّ وتسوية' },
  { r: 'backup', g: 'settings', ic: 'download', t: 'نسخة احتياطية', s: 'حفظ واسترجاع' },
  { r: 'production', g: 'stock', ic: 'arrowIn', t: 'موسم العصرة', s: 'تسجيل إنتاج المناحل — مايو ويونيو' },
  { r: 'compare', g: 'reports', ic: 'chart', t: 'مقارنة المواسم', s: 'موسمين جنب بعض' },
  { r: 'opening', g: 'stock', ic: 'wallet', t: 'الأرصدة الافتتاحية', s: 'أرصدة أول المدة' },
  { r: 'log', g: 'settings', ic: 'edit', t: 'السجل', s: 'كل اللي اتعمل في البرنامج' },
  { r: 'settings', g: 'settings', ic: 'settings', t: 'الإعدادات', s: 'أصناف ومخازن' },
];
