import React, { useEffect, useRef, useState } from 'react';
import { api, isDemo } from '../lib/api.js';
import { Field } from '../ui.jsx';
import { useLang } from '../lib/i18n.jsx';
import { ls } from '../lib/store.js';

const LAST_EMAIL = 'bfb_last_email';
// دخول بالإيميل + كود من ٦ أرقام (OTP). الرسالة واحدة سواء الإيميل مسموح أو لأ.
export default function Login({ onDone }) {
  const { t } = useLang();
  const [step, setStep] = useState('email'); const [email, setEmail] = useState(() => ls.get(LAST_EMAIL) || ''); const [code, setCode] = useState('');
  const [err, setErr] = useState(''); const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false);
  const [demoCode, setDemoCode] = useState(''); const [wait, setWait] = useState(0);
  const [mode, setMode] = useState('password'); const [pw, setPw] = useState('');   // الأساسي: إيميل + كلمة مرور. البديل: كود على الإيميل
  const codeRef = useRef(null);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => { if (step === 'code') codeRef.current?.focus(); }, [step]);

  const send = async (e) => {
    e?.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api.requestCode(email);
      if (r.demoError) { setErr(r.demoError); return; }
      ls.set(LAST_EMAIL, email.trim().toLowerCase());
      setInfo(r.message); setDemoCode(r.demoCode || ''); setStep('code'); setCode(''); setWait(30);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const signIn = async (e) => {
    e?.preventDefault(); setErr(''); setBusy(true);
    try { ls.set(LAST_EMAIL, email.trim().toLowerCase()); onDone(await api.signInPassword(email, pw)); } catch (x) { setErr(x.message); setPw(''); } finally { setBusy(false); }
  };
  const verify = async (c) => {
    setErr(''); setBusy(true);
    try { onDone(await api.verifyCode(email, c)); } catch (x) { setErr(x.message); setCode(''); codeRef.current?.focus(); } finally { setBusy(false); }
  };
  const onCode = (v) => { const d = v.replace(/\D/g, '').slice(0, 6); setCode(d); if (d.length === 6 && !busy) verify(d); };

  return (
    <div className="login">
      <div className="card">
        <img src="logo.jpg" alt="BFB Breakfast Box" />
        <h2>{step === 'email' ? t('أهلاً بيك') : t('اكتب الكود')}</h2>
        <p className="muted small">{step === 'email' ? (mode === 'password' ? 'اكتب إيميلك وكلمة المرور' : 'اكتب إيميلك وهيوصلك كود دخول') : <>الكود اتبعت لـ <b dir="ltr">{email}</b></>}</p>
        {step === 'email' && mode === 'password' ? (
          <form onSubmit={signIn}>
            <Field label={t('الإيميل')}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoCapitalize="none" autoFocus={!email} required dir="ltr" placeholder="name@example.com" /></Field>
            <Field label={t('كلمة المرور')}><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" autoFocus={!!email} required dir="ltr" /></Field>
            {err && <div className="banner bad">{err}</div>}
            <button className="btn pri lg" disabled={busy || !email.includes('@') || !pw}>{busy ? '...' : t('دخول')}</button>
            <div className="row" style={{ justifyContent: 'center' }}><button type="button" className="btn sm ghost" onClick={() => { setMode('code'); setErr(''); }}>{t('الدخول بكود على الإيميل')}</button></div>
          </form>
        ) : step === 'email' ? (
          <form onSubmit={send}>
            <Field label={t('الإيميل')}><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" autoFocus required dir="ltr" placeholder="name@example.com" /></Field>
            {err && <div className="banner bad">{err}</div>}
            <button className="btn pri lg" disabled={busy || !email.includes('@')}>{busy ? '...' : t('ابعتلي الكود')}</button>
            <div className="row" style={{ justifyContent: 'center' }}><button type="button" className="btn sm ghost" onClick={() => { setMode('password'); setErr(''); }}>{t('الدخول بكلمة المرور')}</button></div>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify(code); }}>
            {info && <div className="banner info" style={{ display: 'block' }}>{info}</div>}
            {isDemo && demoCode && <div className="banner warn" style={{ display: 'block', textAlign: 'center' }}>الكود (تجربة): <b style={{ fontSize: 22, letterSpacing: 4 }} dir="ltr">{demoCode}</b></div>}
            <input ref={codeRef} className="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => onCode(e.target.value)} placeholder="······" dir="ltr" />
            {err && <div className="banner bad">{err}</div>}
            <button className="btn pri lg" disabled={busy || code.length !== 6}>{busy ? '...' : t('دخول')}</button>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn sm ghost" disabled={wait > 0 || busy} onClick={send}>{wait > 0 ? `ابعت الكود تاني (${wait})` : 'ابعت الكود تاني'}</button>
              <button type="button" className="btn sm ghost" onClick={() => { setStep('email'); setErr(''); setCode(''); setDemoCode(''); }}>غيّر الإيميل</button>
            </div>
          </form>
        )}
        {isDemo && step === 'email' && <div className="row" style={{ marginTop: 14, justifyContent: 'center' }}>{['owner', 'manager', 'cashier'].map((u) => <button key={u} type="button" className="chip" style={{ border: 0, cursor: 'pointer' }} onClick={() => setEmail(`${u}@bfb.demo`)}>{u}@bfb.demo</button>)}</div>}
        {isDemo && <p className="muted small" style={{ marginTop: 10 }}>وضع تجربة — الكود بيظهر على الشاشة بدل الإيميل.</p>}
      </div>
    </div>
  );
}
