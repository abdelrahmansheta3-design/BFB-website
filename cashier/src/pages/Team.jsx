import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { ROLE } from '../lib/util.js';
import { Badge, Field, Modal } from '../ui.jsx';

function NewUser({ onClose }) {
  const { act, user } = useApp(); const [f, setF] = useState({ username: '', password: '', full_name: '', role: 'cashier' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="مستخدم جديد" onClose={onClose}>
      <div className="form">
        <Field label="الاسم" req><input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="اسم المستخدم (إنجليزي)" req><input dir="ltr" value={f.username} onChange={set('username')} autoCapitalize="none" /></Field>
        <Field label="كلمة السر (٦ حروف على الأقل)" req><input dir="ltr" value={f.password} onChange={set('password')} /></Field>
        <Field label="الدور"><select value={f.role} onChange={set('role')}><option value="cashier">كاشير</option><option value="manager">مدير</option>{user.role === 'owner' && <option value="owner">مالك</option>}</select></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={async () => {
        if (!f.username.trim() || f.password.length < 6 || !f.full_name.trim()) return act(async () => { throw new Error('كمّل البيانات (كلمة السر ٦ حروف+)'); });
        if (await act(() => api.createUser(f), 'اتضاف ✓')) onClose();
      }}>إضافة</button></div>
    </Modal>
  );
}

export default function Team() {
  const { data, act, user } = useApp(); const [add, setAdd] = useState(false);
  return (
    <>
      <div className="top"><h1>المستخدمين والصلاحيات</h1><span className="sp" /><button className="btn pri" onClick={() => setAdd(true)}>+ مستخدم</button></div>
      <div className="banner info">🔑 المالك والمدير: كل الصلاحيات. الكاشير: يشوف الأوردرات، يغيّر حالة التحضير، ويضيف مخزون بس — من غير أسعار أو مدفوعات أو خصم.</div>
      <div className="card tw"><table><thead><tr><th>الاسم</th><th>المستخدم</th><th>الدور</th><th>الحالة</th><th /></tr></thead><tbody>
        {data.profiles.map((p) => <tr key={p.id} style={{ opacity: p.active ? 1 : .5 }}>
          <td><b>{p.full_name}</b></td><td dir="ltr" style={{ textAlign: 'start' }}>{p.username}</td>
          <td><select value={p.role} disabled={p.id === user.id || (p.role === 'owner' && user.role !== 'owner')} onChange={(e) => act(() => api.updateProfile(p.id, { role: e.target.value }), 'اتغيّر ✓')} style={{ width: 120 }}>
            {Object.entries(ROLE).filter(([k]) => k !== 'owner' || user.role === 'owner').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
          <td>{p.active ? <Badge kind="ok">شغّال</Badge> : <Badge kind="gray">موقوف</Badge>}</td>
          <td>{p.id !== user.id && <button className="btn sm" onClick={() => act(() => api.updateProfile(p.id, { active: !p.active }), 'تم ✓')}>{p.active ? 'إيقاف' : 'تفعيل'}</button>}</td></tr>)}
      </tbody></table></div>
      {add && <NewUser onClose={() => setAdd(false)} />}
    </>
  );
}
