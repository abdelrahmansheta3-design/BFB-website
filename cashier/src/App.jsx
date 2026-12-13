import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from './lib/i18n.jsx';
import { api, isDemo } from './lib/api.js';
import { iso, addDays, enrich, stockState, ROLE } from './lib/util.js';
import Login from './pages/Login.jsx';
import Today from './pages/Today.jsx';
import Availability from './pages/Availability.jsx';
import AIWorkspace from './pages/AIWorkspace.jsx';
import Orders from './pages/Orders.jsx';
import QuickOrder from './pages/QuickOrder.jsx';
import Leads from './pages/Leads.jsx';
import Inventory from './pages/Inventory.jsx';
import Recipes from './pages/Recipes.jsx';
import Dues from './pages/Dues.jsx';
import HR from './pages/HR.jsx';
import Team from './pages/Team.jsx';
import Activity from './pages/Activity.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';
import Expenses from './pages/Expenses.jsx';
import Closing from './pages/Closing.jsx';
import Closings from './pages/Closings.jsx';
import DayClosePage, { DayCloseModal } from './pages/DayClose.jsx';
import Stocktake from './pages/Stocktake.jsx';
import Customers from './pages/Customers.jsx';
import Suppliers from './pages/Suppliers.jsx';
import { OrderView } from './pages/Orders.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const PAGES = [
  { id: 'today', ic: '📅', label: 'النهاردة', C: Today },
  { id: 'availability', ic: '✅', label: 'نقدر ناخد؟', C: Availability, admin: true },
  { id: 'leads', ic: '📬', label: 'الفرص', C: Leads, admin: true },
  { id: 'ai', ic: '✦', label: 'مساحة AI', C: AIWorkspace, admin: true },
  { id: 'quick-order', ic: '⚡', label: 'طلب سريع', C: QuickOrder, admin: true },
  { id: 'orders', ic: '🧾', label: 'الأوردرات', C: Orders, fin: true },
  { id: 'customers', ic: '👤', label: 'العملاء', C: Customers, fin: true },
  { id: 'inventory', ic: '📦', label: 'المخزون', C: Inventory },
  { id: 'recipes', ic: '🍱', label: 'البوكسات', C: Recipes },
  { id: 'dayclose', ic: '✍️', label: 'تقفيل اليوم', C: DayClosePage, cashierOnly: true },
  { id: 'closings', ic: '📝', label: 'تقفيل الكاشير', C: Closings, admin: true },
  { id: 'dues', ic: '💰', label: 'المدفوعات', C: Dues, fin: true },
  { id: 'suppliers', ic: '🚚', label: 'الموردين', C: Suppliers, fin: true },
  { id: 'expenses', ic: '💳', label: 'المصروفات', C: Expenses, fin: true },
  { id: 'closing', ic: '🧮', label: 'الأرباح والخسائر', C: Closing, fin: true },
  { id: 'stocktake', ic: '📋', label: 'جرد آخر الشهر', C: Stocktake, admin: true },
  { id: 'reports', ic: '📈', label: 'التقارير', C: Reports, fin: true },
  { id: 'hr', ic: '👥', label: 'الموارد البشرية', C: HR, admin: true },
  { id: 'team', ic: '🔑', label: 'المستخدمين', C: Team, admin: true },
  { id: 'activity', ic: '🕘', label: 'سجل النشاط', C: Activity, admin: true },
  { id: 'settings', ic: '⚙️', label: 'الإعدادات', C: Settings, admin: true },
];

export default function App() {
  const [user, setUser] = useState(undefined);
  const [data, setData] = useState(null);
  const [tabs, setTabs] = useState([{ id: 'page:today', kind: 'page', page: 'today' }]);
  const [active, setActive] = useState('page:today');
  const seq = useRef(0);
  const [toast, setToast] = useState(null);
  const [closing, setClosing] = useState(false);

  const flash = useCallback((msg, err) => { setToast({ msg, err }); setTimeout(() => setToast(null), err ? 4500 : 2200); }, []);
  const refresh = useCallback(async () => { try { setData(enrich(await api.load())); } catch (e) { flash(e.message, true); } }, [flash]);

  useEffect(() => { api.session().then(setUser).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user) { const first = user.role === 'accountant' ? 'reports' : 'today'; setTabs([{ id: 'page:' + first, kind: 'page', page: first }]); setActive('page:' + first); } }, [user?.id]); // eslint-disable-line
  // الجلسة ١٢ ساعة: بنفحصها كل دقيقة وعند الرجوع للتاب
  useEffect(() => {
    if (!user) return;
    const check = () => api.session().then((p) => { if (!p) { setUser(null); setData(null); flash('انتهت الجلسة (١٢ ساعة) — سجّل دخول تاني بالكود', true); } }).catch(() => {});
    const t = setInterval(check, 60000); const f = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, [user, flash]);
  useEffect(() => {
    if (!user) return;
    refresh();
    const t = setInterval(refresh, 30000);
    const f = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, [user, refresh]);

  const openTab = useCallback((spec) => {
    setTabs((t) => (t.some((x) => x.id === spec.id) ? t : [...t, spec])); setActive(spec.id);
  }, []);
  const openPage = useCallback((page) => openTab({ id: 'page:' + page, kind: 'page', page }), [openTab]);
  const openOrder = useCallback((orderId) => openTab({ id: 'order:' + orderId, kind: 'order', orderId }), [openTab]);
  const newOrder = useCallback(() => openTab({ id: 'order:new:' + ++seq.current, kind: 'order', orderId: null }), [openTab]);
  const closeTab = useCallback((id) => {
    setTabs((t) => {
      const i = t.findIndex((x) => x.id === id); if (i < 0 || t.length === 1) return t;
      const rest = t.filter((x) => x.id !== id);
      setActive((a) => (a === id ? rest[Math.min(i, rest.length - 1)].id : a));
      return rest;
    });
  }, []);
  const replaceTab = useCallback((oldId, spec) => {
    const id = spec.kind === 'order' ? 'order:' + spec.orderId : oldId;
    setTabs((t) => { const rest = t.filter((x) => x.id !== id || x.id === oldId); return rest.map((x) => (x.id === oldId ? { ...spec, id } : x)); });
    setActive(id);
  }, []);

  const isAdmin = ['owner', 'manager'].includes(user?.role);
  const settings = data?.settings?.data || {};
  const act = useCallback(async (fn, okMsg) => {
    try { const r = await fn(); await refresh(); if (okMsg) flash(okMsg); return r ?? true; } catch (e) { flash(e.message, true); return false; }
  }, [refresh, flash]);

  const alerts = useMemo(() => {
    if (!data) return { low: [], dueToday: [], overdue: [], supOver: [], supToday: [], supSoon: [], closeDiff: [], devicePending: [], newLeads: [] };
    const low = data.materials.filter((m) => m.active && stockState(m) !== 'ok');
    const t = iso(); const open = (data.dues || []).filter((d) => !d.paid);
    const days = Number(data.settings?.data?.due_alert_days ?? 3);
    const sd = (data.expenses || []).filter((e) => !e.paid && e.due_date);
    return { low, dueToday: open.filter((d) => d.due_date === t), overdue: open.filter((d) => d.due_date < t),
      devicePending: (data.user_devices || []).filter((d) => d.status === 'pending'),
      closeDiff: (data.day_closings || []).filter((c) => c.discrepancy && c.date >= addDays(t, -3)),
      supOver: sd.filter((e) => e.due_date < t), supToday: sd.filter((e) => e.due_date === t), supSoon: sd.filter((e) => e.due_date > t && e.due_date <= addDays(t, days)),
      newLeads: (data.leads || []).filter((l) => l.status === 'new') };
  }, [data]);

  if (user === undefined) return null;
  if (!user) return (<><Login onDone={setUser} />{toast && <div className={'toast' + (toast.err ? ' err' : '')}>{toast.msg}</div>}</>);

  const doLogout = async () => { await api.signOut(); setUser(null); setData(null); setClosing(false); setTabs([{ id: 'page:today', kind: 'page', page: 'today' }]); setActive('page:today'); };
  const needsClose = () => {
    if (user.role !== 'cashier') return false; const t = iso();
    const os = data.orders.filter((o) => o.delivery_date === t && o.status !== 'cancelled'); if (!os.length) return false;
    const dn = os.filter((o) => o.status === 'delivered').length; const last = (data.day_closings || []).find((c) => c.date === t);
    return !(last && last.expected_count === dn && dn === os.length);
  };
  const role = user.role; const readOnly = role === 'accountant';
  const allowed = (p) => (p.cashierOnly ? role === 'cashier' : p.fin ? isAdmin || readOnly : p.admin ? isAdmin : !readOnly);
  const pages = PAGES.filter(allowed);
  const activeTab = tabs.find((t) => t.id === active) || tabs[0];
  const page = activeTab.kind === 'page' ? activeTab.page : null;
  const tabTitle = (t) => {
    if (t.kind === 'page') return PAGES.find((p) => p.id === t.page)?.label;
    const o = data?.orders.find((x) => x.id === t.orderId);
    return o ? `أوردر #${o.order_no}` : 'أوردر جديد';
  };
  const badge = (id) => id === 'inventory' ? alerts.low.length : id === 'dues' ? alerts.dueToday.length + alerts.overdue.length : id === 'suppliers' ? alerts.supOver.length + alerts.supToday.length + alerts.supSoon.length : id === 'closings' ? alerts.closeDiff.length : id === 'team' ? alerts.devicePending.length : id === 'leads' ? alerts.newLeads.length : 0;
  const { lang, t, setLang } = useLang();
  const ctx = { user, isAdmin, readOnly, data, settings, refresh, act, flash, alerts, go: openPage, openPage, openOrder, newOrder, closeTab, replaceTab, t, lang };

  return (
    <Ctx.Provider value={ctx}>
      {isDemo && <div className="demo">وضع التجربة — البيانات على المتصفح بس. لتشغيل النظام الحقيقي اربطه بـ Supabase (راجع README)</div>}
      <div className={'app' + (isAdmin ? '' : ' big')}>
        <aside className="side">
          <div className="brand"><img src="logo.jpg" alt="BFB" /><div><b>BFB</b></div></div>
          <nav className="nav">
            {pages.map((p) => (
              <a key={p.id} href="#" className={page === p.id ? 'on' : ''} onClick={(e) => { e.preventDefault(); openPage(p.id); }}>
                <span className="ic">{p.ic}</span>{t(p.label)}
                {badge(p.id) > 0 && <span className="badge red">{badge(p.id)}</span>}
              </a>
            ))}
            <button className="only-m" onClick={() => (data && needsClose() ? setClosing(true) : doLogout())}><span className="ic">🚪</span>{t('خروج')}</button>
          </nav>
          <div className="row" style={{ marginTop: 'auto' }}><button className="btn sm ghost" style={{ width: '100%' }} onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{lang === 'ar' ? 'English' : 'العربية'}</button></div>
          <div className="me">
            <b>{user.full_name}</b><span className="muted">{ROLE[user.role]}</span>
            <button className="btn sm" onClick={() => (data && needsClose() ? setClosing(true) : doLogout())}>{t('خروج')}</button>
          </div>
        </aside>
        <main className="main">
          <div className="print-bar"><button className="btn sm ghost" onClick={() => window.print()}>🖨 {t('طباعة الصفحة')}</button></div>
          {tabs.length > 1 && <div className="tabbar">{tabs.map((t) => (
            <div key={t.id} className={'tabi' + (t.id === active ? ' on' : '')} onClick={() => setActive(t.id)} onAuxClick={(e) => e.button === 1 && closeTab(t.id)}>
              <span>{t.kind === 'order' ? '🧾 ' : ''}{tabTitle(t)}</span>
              <button aria-label="إغلاق" onClick={(e) => { e.stopPropagation(); closeTab(t.id); }}>✕</button>
            </div>))}</div>}
          {!data ? <div className="empty">بيحمّل…</div> : tabs.map((t) => {
            const C = t.kind === 'page' ? PAGES.find((p) => p.id === t.page)?.C : null;
            return <div key={t.id} style={{ display: t.id === active ? 'block' : 'none' }}>{t.kind === 'page' ? (C && <C />) : <OrderView tabId={t.id} orderId={t.orderId} />}</div>;
          })}
        </main>
      </div>
      {closing && <DayCloseModal onClose={() => setClosing(false)} onDone={doLogout} onSkip={async () => { try { await api.log('logout_without_close'); } catch { /* */ } doLogout(); }} />}
      {toast && <div className={'toast' + (toast.err ? ' err' : '')}>{toast.msg}</div>}
    </Ctx.Provider>
  );
}
