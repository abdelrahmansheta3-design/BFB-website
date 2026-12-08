import React, { useState } from 'react';
import { api, isDemo } from '../lib/api.js';
import { Field } from '../ui.jsx';

export default function Login({ onDone }) {
  const [u, setU] = useState(''); const [p, setP] = useState(''); const [name, setName] = useState('');
  const [first, setFirst] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { onDone(first ? await api.signUpFirst(u, p, name || u) : await api.signIn(u, p)); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <div className="card">
        <img src="/logo.jpg" alt="BFB Breakfast Box" />
        <h2>{first ? 'إنشاء حساب المالك' : 'أهلاً بيك'}</h2>
        <p className="muted small">{first ? 'أول حساب بيتعمل بيبقى المالك بكل الصلاحيات' : 'سجّل دخولك عشان تبدأ'}</p>
        <form onSubmit={submit}>
          {first && <Field label="الاسم"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>}
          <Field label="اسم المستخدم"><input value={u} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoFocus required dir="ltr" /></Field>
          <Field label="كلمة السر"><input type="password" value={p} onChange={(e) => setP(e.target.value)} required dir="ltr" /></Field>
          {err && <div className="banner bad">{err}</div>}
          <button className="btn pri lg" disabled={busy}>{busy ? '...' : first ? 'إنشاء الحساب' : 'دخول'}</button>
        </form>
        {!isDemo && <p className="small" style={{ marginTop: 14 }}><a href="#" onClick={(e) => { e.preventDefault(); setFirst(!first); setErr(''); }}>{first ? 'رجوع لتسجيل الدخول' : 'أول مرة؟ أنشئ حساب المالك'}</a></p>}
        {isDemo && <p className="muted small" style={{ marginTop: 14 }}>وضع تجربة — owner / manager / cashier<br />كلمة السر: 1234</p>}
      </div>
    </div>
  );
}
