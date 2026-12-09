import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { ROLE, dateShort, dateTime } from '../lib/util.js';
import { Badge, Field, Modal } from '../ui.jsx';

function Invite({ onClose }) {
  const { act, user, data } = useApp(); const [f, setF] = useState({ email: '', full_name: '', role: 'cashier' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const email = f.email.trim().toLowerCase(); const exists = data.profiles.some((p) => (p.email || '').toLowerCase() === email);
  return (
    <Modal title="إضافة مستخدم بالإيميل" onClose={onClose}>
      <div className="form">
        <Field label="الإيميل" req full><input type="email" dir="ltr" autoFocus value={f.email} onChange={set('email')} placeholder="name@example.com" /></Field>
        <Field label="الاسم"><input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="الدور"><select value={f.role} onChange={set('role')}><option value="cashier">كاشير</option><option value="accountant">محاسب (يشوف الحسابات بس)</option><option value="manager">مدير</option>{user.role === 'owner' && <option value="owner">مالك</option>}</select></Field>
      </div>
      {exists && <div className="banner warn" style={{ marginTop: 10 }}>الإيميل ده مسجّل بالفعل — غيّر دوره من الجدول.</div>}
      <p className="muted small" style={{ marginTop: 10 }}>مفيش باسورد: الشخص بيفتح النظام ويكتب إيميله، وبيوصله كود على الإيميل. النظام ما بيبعتش دعوة — قوله يدخل بإيميله ده.</p>
      <div className="row" style={{ marginTop: 14 }}><span className="sp" /><button className="btn pri lg" disabled={!email.includes('@') || exists} onClick={async () => { if (await act(() => api.inviteStaff({ ...f, email }), 'اتضاف ✓')) onClose(); }}>إضافة</button></div>
    </Modal>
  );
}

const DEV = { approved: ['معتمد', 'ok'], pending: ['بيستنى موافقة', 'warn'], revoked: ['ملغي', 'gray'] };

// الأمان: الأجهزة المعتمدة + الحد الأقصى + IP ثابت اختياري
function Security({ p, onClose }) {
  const { data, act } = useApp();
  const devs = (data.user_devices || []).filter((d) => d.user_id === p.id).sort((a, b) => b.last_seen.localeCompare(a.last_seen));
  const [max, setMax] = useState(p.max_devices || 1); const [ip, setIp] = useState(p.allowed_ip || '');
  const seenIps = [...new Set(devs.map((d) => d.ip).filter(Boolean))];
  return (
    <Modal wide title={`الأمان والأجهزة — ${p.full_name}`} onClose={onClose}>
      <div className="form">
        <Field label="أقصى عدد أجهزة معتمدة"><input type="number" min="1" max="20" value={max} onChange={(e) => setMax(e.target.value)} /></Field>
        <Field label="IP ثابت مسموح (اختياري — فاضي = من أي مكان)"><input dir="ltr" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="مثال: 94.200.10.5 (أكتر من واحد بفاصلة)" /></Field>
      </div>
      {seenIps.length > 0 && <div className="row small" style={{ marginTop: 8 }}><span className="muted">IPs اتشافت:</span>{seenIps.map((x) => <button key={x} type="button" className="chip" style={{ border: 0, cursor: 'pointer' }} dir="ltr" onClick={() => setIp(x)}>{x}</button>)}</div>}
      <div className="banner info" style={{ marginTop: 10, display: 'block' }}>الـIP بيتفحص على السيرفر مع كل طلب. لو الشخص بيدخل من داتا الموبايل أو الراوتر بيغيّر الـIP هيتقفل عليه — استخدمه بس لو الشبكة ثابتة (زي المطبخ).</div>
      <div className="row" style={{ marginTop: 10 }}><span className="sp" /><button className="btn pri" onClick={() => act(() => api.setUserSecurity(p.id, max, ip), 'اتحفظ ✓')}>حفظ الحد والـIP</button></div>
      <h3 style={{ margin: '16px 0 8px' }}>الأجهزة</h3>
      {devs.length === 0 ? <p className="muted small">لسه ما دخلش من أي جهاز.</p> : <div className="tw"><table><thead><tr><th>الجهاز</th><th>آخر IP</th><th>أول مرة</th><th>آخر ظهور</th><th>الحالة</th><th /></tr></thead><tbody>
        {devs.map((d) => <tr key={d.id}><td><b>{d.label || 'جهاز'}</b></td><td dir="ltr" style={{ textAlign: 'start' }} className="small">{d.ip}</td><td className="small">{dateTime(d.first_seen)}</td><td className="small">{dateTime(d.last_seen)}</td><td><Badge kind={DEV[d.status][1]}>{DEV[d.status][0]}</Badge></td>
          <td><div className="row" style={{ justifyContent: 'flex-end' }}>{d.status !== 'approved' && <button className="btn sm ok" onClick={() => act(() => api.approveDevice(d.id), 'اتعتمد ✓')}>اعتمد</button>}{d.status !== 'revoked' && <button className="btn sm bad" onClick={() => act(() => api.revokeDevice(d.id), 'اتلغى')}>{d.status === 'pending' ? 'ارفض' : 'ألغِ'}</button>}</div></td></tr>)}
      </tbody></table></div>}
    </Modal>
  );
}

export default function Team() {
  const { data, act, user, settings } = useApp(); const [add, setAdd] = useState(false); const [sec, setSec] = useState(null);
  const pendingDev = (data.user_devices || []).filter((d) => d.status === 'pending');
  const nameOf = (id) => data.profiles.find((x) => x.id === id)?.full_name;
  const pending = (data.staff_invites || []).filter((i) => !i.accepted_at);
  return (
    <>
      <div className="top"><h1>المستخدمين والصلاحيات</h1><span className="sp" />
        {user.role === 'owner' && <label className="chk" title="لو اتقفل، أي حد بيدخل من أي جهاز"><input type="checkbox" checked={settings.device_lock !== false} onChange={(e) => act(() => api.saveRow('settings', { id: 1, data: { ...settings, device_lock: e.target.checked } }), e.target.checked ? 'قفل الأجهزة شغّال' : 'قفل الأجهزة اتقفل')} /><span>قفل الأجهزة</span></label>}
        <button className="btn pri" onClick={() => setAdd(true)}>+ مستخدم بالإيميل</button></div>
      {pendingDev.length > 0 && <div className="banner bad" style={{ display: 'block' }}>🔐 <b>أجهزة جديدة بتطلب دخول:</b>
        {pendingDev.map((d) => <div key={d.id} className="row" style={{ marginTop: 6 }}><b>{nameOf(d.user_id)}</b><span>{d.label}</span><span className="small" dir="ltr">{d.ip}</span><span className="muted small">{dateTime(d.first_seen)}</span><span className="sp" /><button className="btn sm ok" onClick={() => act(() => api.approveDevice(d.id), 'اتعتمد ✓')}>اعتمد</button><button className="btn sm bad" onClick={() => act(() => api.revokeDevice(d.id), 'اترفض')}>ارفض</button></div>)}</div>}
      <div className="banner info">🔑 المالك والمدير: كل الصلاحيات. الكاشير: يشوف الأوردرات، يغيّر حالة التحضير، يضيف مخزون، ويقفل يومه — من غير أسعار أو مدفوعات أو مصاريف. المحاسب: يشوف الحسابات (عملاء، موردين، مصاريف، مبيعات، أرباح) ويصدّرها، من غير أي تعديل ومن غير مرتبات الموظفين. الدخول بكود على الإيميل، والجلسة ١٢ ساعة.</div>
      <div className="card tw"><table><thead><tr><th>الاسم</th><th>الإيميل</th><th>الدور</th><th>الأجهزة</th><th>الحالة</th><th /></tr></thead><tbody>
        {data.profiles.map((p) => { const lockRole = p.id === user.id || (p.role === 'owner' && user.role !== 'owner'); return (
          <tr key={p.id} style={{ opacity: p.active ? 1 : .5 }}>
            <td><b>{p.full_name}</b></td><td dir="ltr" style={{ textAlign: 'start' }}>{p.email}</td>
            <td><select value={p.role} disabled={lockRole} onChange={(e) => act(() => api.updateProfile(p.id, { role: e.target.value }), 'اتغيّر ✓')} style={{ width: 120 }}>
              {Object.entries(ROLE).filter(([k]) => k !== 'owner' || user.role === 'owner' || p.role === 'owner').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
            <td className="small">{(data.user_devices || []).filter((d) => d.user_id === p.id && d.status === 'approved').length}/{p.max_devices || 1}{(data.user_devices || []).some((d) => d.user_id === p.id && d.status === 'pending') && <> <Badge kind="warn">طلب جديد</Badge></>}{p.allowed_ip && <div className="muted" dir="ltr" style={{ textAlign: 'start' }}>IP {p.allowed_ip}</div>}</td>
            <td>{p.role === 'pending' ? <Badge kind="warn">معلّق</Badge> : p.active ? <Badge kind="ok">شغّال</Badge> : <Badge kind="gray">موقوف</Badge>}</td>
            <td><div className="row" style={{ justifyContent: 'flex-end' }}>{(p.role !== 'owner' || user.role === 'owner') && <button className="btn sm" onClick={() => setSec(p)}>الأمان والأجهزة</button>}{!lockRole && <button className="btn sm" onClick={() => act(() => api.updateProfile(p.id, { active: !p.active }), 'تم ✓')}>{p.active ? 'إيقاف' : 'تفعيل'}</button>}</div></td></tr>); })}
      </tbody></table></div>
      {pending.length > 0 && <div className="card tw"><h3>دعوات لسه ما دخلتش</h3><table><tbody>
        {pending.map((i) => <tr key={i.email}><td dir="ltr" style={{ textAlign: 'start' }}>{i.email}</td><td>{i.full_name}</td><td><Badge kind="warn">{ROLE[i.role]}</Badge></td><td className="muted small">{i.created_at && dateShort(i.created_at.slice(0, 10))}</td><td><button className="btn sm ghost bad" onClick={() => act(() => api.cancelInvite(i.email), 'اتلغت الدعوة')}>ألغِ</button></td></tr>)}
      </tbody></table></div>}
      {add && <Invite onClose={() => setAdd(false)} />}
      {sec && <Security p={data.profiles.find((x) => x.id === sec.id) || sec} onClose={() => setSec(null)} />}
    </>
  );
}
