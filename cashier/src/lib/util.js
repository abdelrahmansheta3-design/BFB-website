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
export const ROLE = { owner: 'مالك', manager: 'مدير', accountant: 'محاسب', cashier: 'كاشير', pending: 'معلّق' };
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const ACTION = {
  login: 'فتح السيستم', logout: 'قفل السيستم', logout_without_close: 'خرج من غير تقفيل اليوم', order_created: 'عمل أوردر', order_updated: 'عدّل أوردر',
  order_status: 'غيّر حالة أوردر', order_deleted: 'مسح أوردر', stock_received: 'استلم خامات',
  stock_adjusted: 'عدّل المخزون', row_saved: 'حفظ بيانات', row_deleted: 'مسح بيانات',
  expense_recorded: 'سجّل مصروف', expense_paid: 'دفع لمورد', expense_deleted: 'مسح مصروف', counts_saved: 'حفظ جرد',
  month_locked: 'قفل شهر', month_unlocked: 'فتح شهر', day_closed: 'قفل اليوم',
  device_registered: 'سجّل جهازه الأول', device_pending: 'جهاز جديد بيطلب موافقة', device_approved: 'اعتمد جهاز', device_revoked: 'ألغى جهاز', login_blocked_ip: 'دخول مرفوض (IP)', security_changed: 'غيّر أمان مستخدم',
};
export const stockState = (m) => (Number(m.stock) <= 0 ? 'out' : Number(m.stock) <= Number(m.min_stock) && Number(m.min_stock) > 0 ? 'low' : 'ok');
// تكلفة الوحدة (جرام/مل/قطعة): متوسط مرجّح لو اتحسب من مشتريات، وإلا سعر الشراء المدخل
export const matCostPerUnit = (m) => (Number(m.avg_cost) > 0 ? Number(m.avg_cost) : (Number(m.purchase_price) || 0) / (Number(m.price_per) || 1));
export const paidOf = (data, orderId) => (data.payments || []).filter((p) => p.order_id === orderId).reduce((s, p) => s + Number(p.amount), 0);
export const boxCount = (o) => (o.order_items || []).reduce((s, i) => s + i.qty, 0);

export const DEFAULT_PACKAGES = [{ people: 15, price: 1050 }, { people: 30, price: 2100 }, { people: 45, price: 3150 }, { people: 60, price: 4200 }];

// كمية بوحدة واضحة: أقل من ١٠٠٠ بالجرام/المل، وأكتر بالكيلو/اللتر
export const fmtQty = (n, unit, t = (s) => s) => {
  const v = Number(n) || 0; const a = Math.abs(v);
  if ((unit === 'g' || unit === 'ml') && a >= 1000) return `${num(v / 1000)} ${t(unit === 'g' ? 'كجم' : 'لتر')}`;
  return `${num(v)} ${t(UNIT[unit] || '')}`.trim();
};
// مجموعات وبنود المصاريف. kind: goods = بضاعة (COGS) | opex = مصاريف تشغيل | capital = أصول. form: شكل الخانات اللي بتظهر.
export const DEFAULT_GROUPS = [
  { name: 'خامات وبضاعة', kind: 'goods', form: 'material', items: ['مكسرات مشكلة (كاجو+لوز+فستق)', 'فراولة', 'كيوي', 'أناناس', 'شمام/كنتالوب', 'ميني كيك/معجنة حلوة', 'رغيف فينو/ساندوتش سمسم طويل', 'تركي مدخن/لانشون', 'جبنة شرائح', 'خس', 'طماطم', 'مايونيز/صوص خفيف', 'مياه', 'عصير', 'علب', 'كراتين'] },
  { name: 'تسويق', kind: 'opex', form: 'marketing', items: ['سوشيال ميديا', 'إعلانات مدفوعة', 'تصوير ومحتوى', 'مطبوعات'] },
  { name: 'إيجار ومرافق', kind: 'opex', form: 'general', items: ['إيجار', 'كهرباء ومياه', 'إنترنت وتليفون'] },
  { name: 'مرتبات وعمالة', kind: 'opex', form: 'general', items: ['مرتبات', 'عمولة', 'مكافآت'] },
  { name: 'نقل وتوصيل', kind: 'opex', form: 'general', items: ['توصيل ونقل'] },
  { name: 'صيانة ومعدات', kind: 'opex', form: 'general', items: ['صيانة مطبخ', 'أدوات ومعدات'] },
  { name: 'استهلاك المطبخ', kind: 'opex', form: 'general', items: ['مياه شرب', 'شاي', 'قهوة', 'سكر'] },
];
export const GROUP_KINDS = { goods: 'بضاعة (تكلفة مبيعات)', opex: 'مصاريف تشغيل', capital: 'أصول (مش مصروف)' };
export const GROUP_FORMS = { material: 'خامات (مرتبطة بالمخزون)', marketing: 'تسويق', general: 'عام' };
export const getGroups = (settings) => (settings?.expense_groups?.length ? settings.expense_groups : DEFAULT_GROUPS);
export const groupOf = (groups, item) => groups.find((g) => g.items.includes(item));
export const HR_ITEM = 'مرتبات'; export const COMM_ITEM = 'عمولة'; // بتتحسب من الموارد البشرية / العمولة لو فعّلتهم في الإقفال
export const SUPPLIER_KINDS = ['أكل', 'شرب', 'تغليف وكراتين', 'خدمات', 'تسويق', 'أخرى'];
export const PAY_EXP = { cash: 'كاش', transfer: 'تحويل', cheque: 'شيك', card: 'كارت', credit: 'آجل' };

// دفعات المصاريف: نربط كل مصروف بإجمالي المدفوع والمتبقي
export function enrich(d) {
  if (!d.expenses) return d;
  const paid = {}; (d.expense_payments || []).forEach((p) => { paid[p.expense_id] = (paid[p.expense_id] || 0) + Number(p.amount); });
  d.expenses = d.expenses.map((e) => { const pa = Math.round((paid[e.id] || 0) * 100) / 100; const rem = Math.max(Math.round((Number(e.amount) - pa) * 100) / 100, 0); return { ...e, paid_amount: pa, remaining: rem, paid: rem <= 0.004 }; });
  return d;
}
export const addMonths = (m, n) => { const d = new Date(m + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
// وحدة القياس الكبيرة (كجم / لتر) ومعاملها
export const BIG = { g: ['كجم', 1000], ml: ['لتر', 1000] };

// حساب العميل: الأوردرات غير الملغية (المطلوب) − الدفعات (المحصّل) = المتبقي
export function customerStats(d, c) {
  const orders = d.orders.filter((o) => o.customer_id === c.id && o.status !== 'cancelled');
  const paid = orders.reduce((s, o) => s + paidOf(d, o.id), 0); const billed = orders.reduce((s, o) => s + Number(o.total), 0);
  const sales = orders.filter((o) => o.status === 'delivered').reduce((s, o) => s + Number(o.total), 0);
  const last = orders.map((o) => o.delivery_date).sort().pop() || '';
  const nextDue = (d.dues || []).filter((x) => !x.paid && orders.some((o) => o.id === x.order_id)).map((x) => x.due_date).sort()[0] || '';
  return { orders, billed, sales, paid, remaining: Math.max(Math.round((billed - paid) * 100) / 100, 0), last, nextDue, boxes: orders.reduce((s, o) => s + boxCount(o), 0) };
}

// وحدات شراء الخامة: الأساسية (جم/كجم، مل/لتر، قطعة) + اللي انت ضفتها (كرتونة، شوال…) — كل واحدة ليها معامل بوحدة الخامة الأساسية
export function unitOptions(m) {
  if (!m) return [];
  const base = m.unit === 'g' ? [{ label: 'كجم', factor: 1000 }, { label: 'جم', factor: 1 }] : m.unit === 'ml' ? [{ label: 'لتر', factor: 1000 }, { label: 'مل', factor: 1 }] : [{ label: 'قطعة', factor: 1 }];
  return [...base, ...(m.packs || []).map((k) => ({ label: k.name, factor: Number(k.size) || 1, pack: true }))];
}
export const specsText = (m) => Object.entries(m.specs || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');

// كام بوكس تقدر تعمل بالكمية المتاحة دلوقتي من خامة معيّنة؟ (بيدوّر على كل البوكسات اللي الخامة دي داخلة فيها)
export function materialBoxYield(d, m) {
  return (d.box_items || []).filter((bi) => bi.material_id === m.id).map((bi) => {
    const box = d.boxes.find((b) => b.id === bi.box_id);
    return { box, count: Number(bi.qty) > 0 ? Math.floor(Number(m.stock) / Number(bi.qty)) : null };
  }).filter((x) => x.box);
}

// طاقة الإنتاج لحد تاريخ معيّن: المخزون الحالي ناقص استهلاك كل الأوردرات (غير الملغية واللي لسه ما اتخصمتش من المخزون)
// اللي تسليمها لحد التاريخ ده — بافتراض مفيش توريد جديد. بترجع لكل بوكس أعلى عدد لسه ممكن تعد بيه.
export function capacityByDate(d, targetDate) {
  const pending = d.orders.filter((o) => o.status !== 'cancelled' && !o.stock_consumed && o.delivery_date <= targetDate);
  const used = {};
  for (const o of pending) for (const oi of o.order_items || []) {
    for (const bi of (d.box_items || []).filter((x) => x.box_id === oi.box_id)) {
      used[bi.material_id] = (used[bi.material_id] || 0) + Number(bi.qty) * Number(oi.qty);
    }
  }
  const remaining = {}; d.materials.forEach((m) => { remaining[m.id] = Number(m.stock) - (used[m.id] || 0); });
  const boxes = d.boxes.filter((b) => b.active).map((b) => {
    const items = (d.box_items || []).filter((bi) => bi.box_id === b.id);
    const counts = items.map((bi) => Number(bi.qty) > 0 ? Math.floor(remaining[bi.material_id] / Number(bi.qty)) : Infinity);
    const max = counts.length ? Math.max(Math.min(...counts), 0) : null;
    const bottleneck = items.length && counts.length ? items[counts.indexOf(Math.min(...counts))] : null;
    const bm = bottleneck ? d.materials.find((m) => m.id === bottleneck.material_id) : null;
    return { box: b, max, bottleneck: bm };
  });
  return { boxes, remaining };
}

// رابط آمن للعرض كـhref: http/https بس. أي حاجة تانية (javascript:, data:, ...) بترجع فاضية.
export function safeUrl(u) {
  const s = String(u ?? '').trim(); if (!s) return '';
  try { const p = new URL(s); return p.protocol === 'http:' || p.protocol === 'https:' ? s : ''; } catch { return ''; }
}
