import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, isDemo } from './lib/api.js';
import { iso, stockState, ROLE } from './lib/util.js';
import Login from './pages/Login.jsx';
import Today from './pages/Today.jsx';
import Orders from './pages/Orders.jsx';
import Inventory from './pages/Inventory.jsx';
import Recipes from './pages/Recipes.jsx';
import Dues from './pages/Dues.jsx';
import HR from './pages/HR.jsx';
import Team from './pages/Team.jsx';
import Activity from './pages/Activity.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const PAGES = [
  { id: 'today', ic: '📅', label: 'النهاردة', C: Today },
  { id: 'orders', ic: '🧾', label: 'الأوردرات', C: Orders, admin: true },
  { id: 'inventory', ic: '📦', label: 'المخزون', C: Inventory },
  { id: 'recipes', ic: '🍱', label: 'البوكسات', C: Recipes },
  { id: 'dues', ic: '💰', label: 'المدفوعات', C: Dues, admin: true },
  { id: 'reports', ic: '📈', label: 'التقارير', C: Reports, admin: true },
  { id: 'hr', ic: '👥', label: 'الموارد البشرية', C: HR, admin: true },
  { id: 'team', ic: '🔑', label: 'المستخدمين', C: Team, admin: true },
  { id: 'activity', ic: '🕘', label: 'سجل النشاط', C: Activity, admin: true },
  { id: 'settings', ic: '⚙️', label: 'الإعدادات', C: Settings, admin: true },
];

export default function App() {
  const [user, setUser] = useState(undefined);
  const [data, setData] = useState(null);
  const [page, setPage] = useState('today');
  const [toast, setToast] = useState(null);

  const flash = useCallback((msg, err) => { setToast({ msg, err }); setTimeout(() => setToast(null), err ? 4500 : 2200); }, []);
  const refresh = useCallback(async () => { try { setData(await api.load()); } catch (e) { flash(e.message, true); } }, [flash]);

  useEffect(() => { api.session().then(setUser).catch(() => setUser(null)); }, []);
  useEffect(() => {
    if (!user) return;
    refresh();
    const t = setInterval(refresh, 30000);
    const f = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, [user, refresh]);

  const isAdmin = ['owner', 'manager'].includes(user?.role);
  const settings = data?.settings?.data || {};
  const act = useCallback(async (fn, okMsg) => {
    try { const r = await fn(); await refresh(); if (okMsg) flash(okMsg); return r ?? true; } catch (e) { flash(e.message, true); return false; }
  }, [refresh, flash]);

  const alerts = useMemo(() => {
    if (!data) return { low: [], dueToday: [], overdue: [] };
    const low = data.materials.filter((m) => m.active && stockState(m) !== 'ok');
    const t = iso(); const open = (data.dues || []).filter((d) => !d.paid);
    return { low, dueToday: open.filter((d) => d.due_date === t), overdue: open.filter((d) => d.due_date < t) };
  }, [data]);

  if (user === undefined) return null;
  if (!user) return <Login onDone={setUser} />;

  const pages = PAGES.filter((p) => !p.admin || isAdmin);
  const Cur = (pages.find((p) => p.id === page) || pages[0]).C;
  const badge = (id) => id === 'inventory' ? alerts.low.length : id === 'dues' ? alerts.dueToday.length + alerts.overdue.length : 0;
  const ctx = { user, isAdmin, data, settings, refresh, act, flash, alerts, go: setPage };

  return (
    <Ctx.Provider value={ctx}>
      {isDemo && <div className="demo">وضع التجربة — البيانات على المتصفح بس. لتشغيل النظام الحقيقي اربطه بـ Supabase (راجع README)</div>}
      <div className="app">
        <aside className="side">
          <div className="brand"><img src="/logo.jpg" alt="BFB" /><div><b>BFB</b><small>Breakfast Box · الكاشير</small></div></div>
          <nav className="nav">
            {pages.map((p) => (
              <a key={p.id} href="#" className={page === p.id ? 'on' : ''} onClick={(e) => { e.preventDefault(); setPage(p.id); }}>
                <span className="ic">{p.ic}</span>{p.label}
                {badge(p.id) > 0 && <span className="badge red">{badge(p.id)}</span>}
              </a>
            ))}
          </nav>
          <div className="me">
            <b>{user.full_name}</b><span className="muted">{ROLE[user.role]}</span>
            <button className="btn sm" onClick={async () => { await api.signOut(); setUser(null); setData(null); }}>خروج</button>
          </div>
        </aside>
        <main className="main">
          {!data ? <div className="empty">بيحمّل…</div> : <Cur />}
        </main>
      </div>
      {toast && <div className={'toast' + (toast.err ? ' err' : '')}>{toast.msg}</div>}
    </Ctx.Provider>
  );
}
