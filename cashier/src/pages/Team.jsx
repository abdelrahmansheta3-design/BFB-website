import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { ROLE, dateShort } from '../lib/util.js';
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

export default function Team() {
  const { data, act, user } = useApp(); const [add, setAdd] = useState(false);
  const pending = (data.staff_invites || []).filter((i) => !i.accepted_at);
  return (
    <>
      <div className="top"><h1>المستخدمين والصلاحيات</h1><span className="sp" /><button className="btn pri" onClick={() => setAdd(true)}>+ مستخدم بالإيميل</button></div>
      <div className="banner info">🔑 المالك والمدير: كل الصلاحيات. الكاشير: يشوف الأوردرات، يغيّر حالة التحضير، يضيف مخزون، ويقفل يومه — من غير أسعار أو مدفوعات أو مصاريف. المحاسب: يشوف الحسابات (عملاء، موردين، مصاريف، مبيعات، أرباح) ويصدّرها، من غير أي تعديل ومن غير مرتبات الموظفين. الدخول بكود على الإيميل، والجلسة ١٢ ساعة.</div>
      <div className="card tw"><table><thead><tr><th>الاسم</th><th>الإيميل</th><th>الدور</th><th>الحالة</th><th /></tr></thead><tbody>
        {data.profiles.map((p) => { const lockRole = p.id === user.id || (p.role === 'owner' && user.role !== 'owner'); return (
          <tr key={p.id} style={{ opacity: p.active ? 1 : .5 }}>
            <td><b>{p.full_name}</b></td><td dir="ltr" style={{ textAlign: 'start' }}>{p.email}</td>
            <td><select value={p.role} disabled={lockRole} onChange={(e) => act(() => api.updateProfile(p.id, { role: e.target.value }), 'اتغيّر ✓')} style={{ width: 120 }}>
              {Object.entries(ROLE).filter(([k]) => k !== 'owner' || user.role === 'owner' || p.role === 'owner').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
            <td>{p.role === 'pending' ? <Badge kind="warn">معلّق</Badge> : p.active ? <Badge kind="ok">شغّال</Badge> : <Badge kind="gray">موقوف</Badge>}</td>
            <td>{!lockRole && <button className="btn sm" onClick={() => act(() => api.updateProfile(p.id, { active: !p.active }), 'تم ✓')}>{p.active ? 'إيقاف' : 'تفعيل'}</button>}</td></tr>); })}
      </tbody></table></div>
      {pending.length > 0 && <div className="card tw"><h3>دعوات لسه ما دخلتش</h3><table><tbody>
        {pending.map((i) => <tr key={i.email}><td dir="ltr" style={{ textAlign: 'start' }}>{i.email}</td><td>{i.full_name}</td><td><Badge kind="warn">{ROLE[i.role]}</Badge></td><td className="muted small">{i.created_at && dateShort(i.created_at.slice(0, 10))}</td><td><button className="btn sm ghost bad" onClick={() => act(() => api.cancelInvite(i.email), 'اتلغت الدعوة')}>ألغِ</button></td></tr>)}
      </tbody></table></div>}
      {add && <Invite onClose={() => setAdd(false)} />}
    </>
  );
}
