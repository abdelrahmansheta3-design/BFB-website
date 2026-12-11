// تخزين آمن (localStorage ولو ممنوع على الذاكرة) + جلسة الدخول (١٢ ساعة)
const mem = {};
export const ls = {
  get: (k) => { let v = null; try { v = localStorage.getItem(k); } catch { /* */ } return v ?? mem[k] ?? null; },
  set: (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); } catch { /* */ } },
  del: (k) => { delete mem[k]; try { localStorage.removeItem(k); } catch { /* */ } },
};
const LOGIN_AT = 'bfb_login_at';
export const SESSION_HOURS = 24 * 30; // شهر — تتجدد تلقائيًا مع كل استخدام، فعمليًا تفضل شغالة طول ما الجهاز بيتستخدم
export const markLogin = () => ls.set(LOGIN_AT, String(Date.now()));
export const clearLogin = () => ls.del(LOGIN_AT);
export const loginExpired = () => { const t = Number(ls.get(LOGIN_AT)); if (!t) { markLogin(); return false; } return Date.now() - t > SESSION_HOURS * 3600 * 1000; };
