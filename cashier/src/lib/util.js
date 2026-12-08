export const iso = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const money = (n) => { const v = Math.round((Number(n) || 0) * 100) / 100; return (v < 0 ? '\u200E' : '') + v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };
export const num = (n) => { const v = Math.round((Number(n) || 0) * 100) / 100; return (v < 0 ? '\u200E' : '') + v.toLocaleString('en-US', { maximumFractionDigits: 2 }); };
const L = 'ar-AE-u-nu-latn';
export const dayLabel = (s) => new Intl.DateTimeFormat(L, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(s + 'T12:00:00'));
export const dayShort = (s) => new Intl.DateTimeFormat(L, { weekday: 'short' }).format(new Date(s + 'T12:00:00'));
export const dateShort = (s) => s ? new Intl.DateTimeFormat(L, { day: 'numeric', month: 'short' }).format(new Date(s + 'T12:00:00')) : '';
export const dateTime = (s) => new Intl.DateTimeFormat(L, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(s));
export const timeOnly = (s) => s ? s.slice(0, 5) : '';
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
export const UNIT = { g: 'جم', ml: 'مل', pcs: 'قطعة' };
export const CAT = { food: 'أكل', packaging: 'تغليف', other: 'أخرى' };
export const STATUS = { new: 'جديد', preparing: 'بيتحضّر', ready: 'جاهز', delivered: 'اتسلّم', cancelled: 'ملغي' };
export const NEXT = { new: 'preparing', preparing: 'ready', ready: 'delivered' };
export const NEXT_LABEL = { new: 'ابدأ التحضير', preparing: 'خلّصته — جاهز', ready: 'تم التسليم' };
export const PAY = { cash: 'كاش', transfer: 'تحويل', cheque: 'شيك', card: 'كارت', other: 'أخرى', credit: 'آجل', deferred: 'آجل' };
export const ROLE = { owner: 'مالك', manager: 'مدير', cashier: 'كاشير', pending: 'معلّق' };
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const ACTION = {
  login: 'فتح السيستم', logout: 'قفل السيستم', order_created: 'عمل أوردر', order_updated: 'عدّل أوردر',
  order_status: 'غيّر حالة أوردر', order_deleted: 'مسح أوردر', stock_received: 'استلم خامات',
  stock_adjusted: 'عدّل المخزون', row_saved: 'حفظ بيانات', row_deleted: 'مسح بيانات',
};
export const stockState = (m) => (Number(m.stock) <= 0 ? 'out' : Number(m.stock) <= Number(m.min_stock) && Number(m.min_stock) > 0 ? 'low' : 'ok');
export const matCostPerUnit = (m) => (Number(m.purchase_price) || 0) / (Number(m.price_per) || 1);
export const paidOf = (data, orderId) => (data.payments || []).filter((p) => p.order_id === orderId).reduce((s, p) => s + Number(p.amount), 0);
export const boxCount = (o) => (o.order_items || []).reduce((s, i) => s + i.qty, 0);

export const DEFAULT_PACKAGES = [{ people: 15, price: 1050 }, { people: 30, price: 2100 }, { people: 45, price: 3150 }, { people: 60, price: 4200 }];

// كمية بوحدة واضحة: أقل من ١٠٠٠ بالجرام/المل، وأكتر بالكيلو/اللتر
export const fmtQty = (n, unit) => {
  const v = Number(n) || 0; const a = Math.abs(v);
  if ((unit === 'g' || unit === 'ml') && a >= 1000) return `${num(v / 1000)} ${unit === 'g' ? 'كجم' : 'لتر'}`;
  return `${num(v)} ${UNIT[unit] || ''}`.trim();
};
export const EXPENSE_CATS = ['خامات أكل', 'مشروبات', 'تغليف وكراتين', 'إيجار', 'مرتبات', 'توصيل ونقل', 'تسويق وإعلانات', 'كهرباء ومياه', 'بنزين', 'صيانة مركبات', 'تأمين وترخيص مركبات', 'مخالفات', 'شراء مركبة', 'أخرى'];
export const VEHICLE_CATS = ['بنزين', 'صيانة مركبات', 'تأمين وترخيص مركبات', 'مخالفات', 'شراء مركبة', 'أخرى'];
export const CAPITAL_CATS = ['شراء مركبة']; // أصول — مش بتتحسب في الإقفال إلا لو اخترتها
export const SUPPLIER_KINDS = ['أكل', 'شرب', 'تغليف وكراتين', 'خدمات', 'مركبات', 'أخرى'];
export const PAY_EXP = { cash: 'كاش', transfer: 'تحويل', cheque: 'شيك', card: 'كارت', credit: 'آجل' };
