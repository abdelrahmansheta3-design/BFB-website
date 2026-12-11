import { createContext, useContext, useEffect, useState } from 'react';
import { ls } from './store.js';

// قاموس عربي -> إنجليزي. المفتاح هو النص العربي نفسه (زي ما مكتوب في الواجهة بالظبط).
const EN = {
  // التنقل
  'النهاردة': 'Today', 'الأوردرات': 'Orders', 'المخزون': 'Inventory', 'البوكسات': 'Boxes & recipes',
  'تقفيل اليوم': 'Close day', 'تقفيل الكاشير': 'Day closings', 'العملاء': 'Customers', 'الموردين': 'Suppliers',
  'المدفوعات': 'Payments', 'المصروفات': 'Expenses', 'الأرباح والخسائر': 'Profit & loss',
  'جرد آخر الشهر': 'Month stocktake', 'التقارير': 'Reports', 'الموارد البشرية': 'HR', 'المستخدمين': 'Users & roles',
  'سجل النشاط': 'Activity log', 'الإعدادات': 'Settings', 'خروج': 'Log out', 'طلب سريع': 'Quick order',
  // عام
  'دخول': 'Log in', 'أهلاً بيك': 'Welcome', 'اكتب الكود': 'Enter the code', 'الإيميل': 'Email',
  'ابعتلي الكود': 'Send me a code', 'حفظ': 'Save', 'إغلاق التاب ✕': 'Close tab ✕', 'مسح': 'Delete',
  'تعديل': 'Edit', 'إضافة': 'Add', 'بحث': 'Search', 'الكل': 'All', 'نعم': 'Yes', 'لا': 'No',
  'إجمالي البوكسات': 'Total boxes', 'عدد الأوردرات': 'Orders', 'جاهز / اتسلّم': 'Ready / delivered',
  'كام بوكس من كل نوع': 'Boxes by type', 'الخامات المطلوبة للتحضير': 'Materials needed today',
  '+ أوردر جديد': '+ New order', '+ استلام': '+ Receive', '🏷 ملصق QR': '🏷 QR label',
  'طباعة الصفحة': 'Print page',
  // صفحة الأوردرات
  'القادمة': 'Upcoming', 'السابقة': 'Past', 'كل الحالات': 'All statuses',
  'بحث بالاسم / الشركة / الرقم': 'Search by name / company / number', 'مفيش أوردرات': 'No orders',
  '#': '#', 'التسليم': 'Delivery', 'العميل': 'Customer', 'بوكسات': 'Boxes', 'الإجمالي': 'Total',
  'الدفع': 'Payment', 'باسم': 'Attributed to', 'الحالة': 'Status',
  'مدفوع': 'Paid', 'جزئي': 'Partial', 'غير مدفوع': 'Unpaid',
  // حالات الأوردر
  'جديد': 'New', 'بيتحضّر': 'Preparing', 'جاهز': 'Ready', 'اتسلّم': 'Delivered', 'ملغي': 'Cancelled',
  // الدفع
  'كاش': 'Cash', 'تحويل': 'Transfer', 'شيك': 'Cheque', 'كارت': 'Card', 'أخرى': 'Other', 'آجل': 'Credit',
};
export const SUPPORTED = ['ar', 'en'];
const LangCtx = createContext({ lang: 'ar', t: (s) => s, setLang: () => {} });
export const useLang = () => useContext(LangCtx);

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => (SUPPORTED.includes(ls.get('bfb_lang')) ? ls.get('bfb_lang') : 'ar'));
  useEffect(() => {
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.body.classList.toggle('lang-en', lang === 'en');
  }, [lang]);
  const setLang = (l) => { ls.set('bfb_lang', l); setLangState(l); };
  const t = (s) => (lang === 'en' ? (EN[s] ?? s) : s);
  return <LangCtx.Provider value={{ lang, t, setLang }}>{children}</LangCtx.Provider>;
}
