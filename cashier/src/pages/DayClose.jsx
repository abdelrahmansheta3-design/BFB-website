import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { boxCount, dateTime, iso, STATUS, timeOnly } from '../lib/util.js';
import { Badge, Modal } from '../ui.jsx';

const REASONS = ['اتأجل لوقت تاني النهاردة', 'اتأجل لبكرة', 'العميل لغاه', 'ما اتسلمش — مشكلة'];

// تقفيل اليوم: الكاشير بتراجع أوردرات النهاردة وتكتب عدد اللي سلّمته وتأكّد (زي الإمضاء). التقفيل بيتسجّل ومش بيتعدّل.
export function DayCloseForm({ onDone }) {
  const { data, act, user, t } = useApp();
  const date = iso();
  const orders = data.orders.filter((o) => o.delivery_date === date && o.status !== 'cancelled').sort((a, b) => (a.delivery_time || '').localeCompare(b.delivery_time || ''));
  const delivered = orders.filter((o) => o.status === 'delivered'); const pending = orders.filter((o) => o.status !== 'delivered');
  const boxes = {}; delivered.forEach((o) => o.order_items.forEach((i) => { boxes[i.box_name] = (boxes[i.box_name] || 0) + i.qty; }));
  const [count, setCount] = useState(''); const [ack, setAck] = useState(false); const [notes, setNotes] = useState(''); const [reasons, setReasons] = useState({});
  const n = count === '' ? null : Number(count); const mismatch = n != null && n !== delivered.length;
  const missingReason = pending.some((o) => !reasons[o.id]);
  const ready = n != null && ack && !missingReason && (!mismatch || notes.trim());
  const submit = async () => { const ok = await act(() => api.closeDay(date, n, notes, reasons), t('اتقفل اليوم ✓')); if (ok) onDone?.(); };
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="grid g3">
        <div className="kpi hl"><small>{t('أوردرات اتسلّمت (حسب السيستم)')}</small><b>{delivered.length}</b></div>
        <div className="kpi"><small>{t('لسه ما اتسلّمتش')}</small><b className={pending.length ? 'bad-t' : ''}>{pending.length}</b></div>
        <div className="kpi"><small>{t('بوكسات اتسلّمت')}</small><b>{delivered.reduce((s, o) => s + boxCount(o), 0)}</b></div>
      </div>
      {Object.keys(boxes).length > 0 && <div className="chips">{Object.entries(boxes).map(([k, v]) => <span key={k} className="chip"><b>{v}</b> × {k}</span>)}</div>}
      {pending.length > 0 && <div className="card" style={{ boxShadow: 'none', background: '#FFF4DB' }}>
        <h3>{t('أوردرات لسه ما اتسلّمتش — اكتب السبب')}</h3>
        {pending.map((o) => <div key={o.id} className="row" style={{ marginBottom: 8 }}><b style={{ minWidth: 190 }}>#{o.order_no} · {o.company || o.customer_name}</b><span className="muted small">{timeOnly(o.delivery_time)} · {t(STATUS[o.status])}</span><span className="sp" />
          <select value={reasons[o.id] || ''} onChange={(e) => setReasons({ ...reasons, [o.id]: e.target.value })} style={{ width: 230, borderColor: reasons[o.id] ? undefined : 'var(--bad)' }}><option value="">— {t('اختار السبب')} —</option>{REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}</select></div>)}
      </div>}
      <div className="card" style={{ boxShadow: 'none', background: 'var(--cream)' }}>
        <h3>{t('كام أوردر سلّمتهم النهاردة؟')}</h3>
        <input type="number" inputMode="numeric" min="0" value={count} onChange={(e) => setCount(e.target.value)} placeholder={t('اكتب العدد')} style={{ fontSize: 32, fontWeight: 800, textAlign: 'center', maxWidth: 220 }} />
        {mismatch && <div className="banner warn" style={{ marginTop: 10, display: 'block' }}>⚠️ {t('العدد اللي كتبته')} (<b>{n}</b>) {t('مختلف عن السيستم')} (<b>{delivered.length}</b>). {t('اكتب السبب:')}
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('مثال: أوردر اتسلّم ونسيت أضغط تم التسليم')} style={{ marginTop: 6 }} /></div>}
        {!mismatch && n != null && <div className="banner info" style={{ marginTop: 10 }}>✓ {t('العدد مطابق للسيستم')}</div>}
        <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span><b>{t('أقرّ إن العدد ده صحيح')}</b> — {user.full_name}</span></label>
      </div>
      <button className="btn pri lg" disabled={!ready} onClick={submit}>{t('تأكيد وقفل اليوم ✍️')}</button>
      {!ready && <p className="muted small">{n == null ? t('اكتب عدد الأوردرات') : missingReason ? t('اختار سبب لكل أوردر ما اتسلّمش') : mismatch && !notes.trim() ? t('اكتب سبب الفرق') : !ack ? t('علّم على الإقرار') : ''}</p>}
    </div>
  );
}

// نافذة التقفيل عند الخروج (للكاشير)
export function DayCloseModal({ onDone, onSkip, onClose }) {
  const { t } = useApp();
  return (
    <Modal wide title={t('قبل ما تخرج — تقفيل اليوم')} onClose={onClose}>
      <DayCloseForm onDone={onDone} />
      <div className="row" style={{ marginTop: 14 }}><button className="btn sm ghost" onClick={onSkip}>{t('خروج من غير تقفيل (هيتسجّل)')}</button></div>
    </Modal>
  );
}

export default function DayClosePage() {
  const { data, t } = useApp(); const date = iso();
  const mine = data.day_closings.filter((c) => c.date === date);
  return (
    <>
      <div className="top"><h1>{t('تقفيل اليوم')}</h1></div>
      {mine.length > 0 && <div className="card" style={{ marginBottom: 14 }}><h3>{t('اتقفل النهاردة')}</h3>{mine.map((c) => <div key={c.id} className="row" style={{ marginBottom: 6 }}><Badge kind={c.discrepancy ? 'bad' : 'ok'}>{c.discrepancy ? t('فيه فرق') : t('مطابق')}</Badge><span>{t('سلّمت')} <b>{c.confirmed_count}</b> · {t('السيستم')} <b>{c.expected_count}</b></span><span className="muted small">{dateTime(c.created_at)}</span></div>)}</div>}
      <div className="card"><DayCloseForm /></div>
    </>
  );
}
