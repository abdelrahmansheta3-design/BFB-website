import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { ACTION, dateTime, ROLE, STATUS } from '../lib/util.js';
import { Badge, Empty } from '../ui.jsx';

const detail = (l, t) => { const d = l.details || {}; return [d.order_no && `#${d.order_no}`, d.status && t(STATUS[d.status]), d.material, d.qty && `+${d.qty}`, d.delta && (d.delta > 0 ? '+' : '') + d.delta, d.category, d.amount != null && `${d.amount} ${t('درهم')}`, d.month, d.date, d.confirmed != null && `${t('أكّد')} ${d.confirmed} من ${d.expected}`, d.discrepancy && `⚠ ${t('فرق')}`, d.user, d.label, d.ip && `IP ${d.ip}`].filter(Boolean).join(' · '); };

export default function Activity() {
  const { data, t } = useApp(); const [who, setWho] = useState('all');
  const names = [...new Set(data.activity_log.map((l) => l.user_name).filter(Boolean))];
  const rows = data.activity_log.filter((l) => who === 'all' || l.user_name === who);
  const logins = data.activity_log.filter((l) => l.action === 'login').slice(0, 5);
  return (
    <>
      <div className="top"><h1>{t('سجل النشاط')}</h1><span className="sp" /><select value={who} onChange={(e) => setWho(e.target.value)} style={{ width: 180 }}><option value="all">{t('كل المستخدمين')}</option>{names.map((n) => <option key={n}>{n}</option>)}</select></div>
      {logins.length > 0 && <div className="card" style={{ marginBottom: 14 }}><h3>{t('آخر مرات فتح السيستم')}</h3><div className="chips">{logins.map((l) => <span key={l.id} className="chip">{l.user_name} · {dateTime(l.created_at)}</span>)}</div></div>}
      <div className="card tw">{rows.length === 0 ? <Empty>{t('مفيش نشاط')}</Empty> : <table><thead><tr><th>{t('الوقت')}</th><th>{t('المستخدم')}</th><th>{t('العملية')}</th><th>{t('تفاصيل')}</th></tr></thead><tbody>
        {rows.map((l) => <tr key={l.id}><td className="small">{dateTime(l.created_at)}</td><td><b>{l.user_name}</b> <Badge kind="gray">{t(ROLE[l.role])}</Badge></td><td>{t(ACTION[l.action] || l.action)}</td><td className="muted small">{detail(l, t)}</td></tr>)}
      </tbody></table>}</div>
    </>
  );
}
