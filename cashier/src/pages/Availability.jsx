import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { addDays, boxCount, dayLabel, dayShort, iso, num } from '../lib/util.js';

// "نقدر ناخد؟" — تفتحها وإنت قاعد مع العميل: تختار اليوم وعدد البوكسات وتعرف فورًا لو المطبخ يقدر.
// الطاقة اليومية (بوكس/يوم) محفوظة في settings.data.daily_capacity.
export default function Availability() {
  const { data, act, isAdmin, go } = useApp();
  const today = iso();
  const settings = data.settings?.data || {};
  const capacity = Number(settings.daily_capacity) || 0;
  const [date, setDate] = useState(addDays(today, 1));
  const [want, setWant] = useState('');
  const [editCap, setEditCap] = useState(!capacity);
  const [capInput, setCapInput] = useState(capacity || '');

  const booked = useMemo(() => {
    const m = {};
    data.orders.filter((o) => o.status !== 'cancelled').forEach((o) => { m[o.delivery_date] = (m[o.delivery_date] || 0) + boxCount(o); });
    return m;
  }, [data.orders]);

  const left = (d) => capacity - (booked[d] || 0);
  const qty = Number(want) || 0;
  const free = left(date);
  const fits = qty > 0 && qty <= free;
  const short = date < addDays(today, 2);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1));
  // أقرب يوم يستوعب العدد: بعد ٤٨ ساعة (زي الموقع)، والمطبخ شغال من الاثنين للسبت (الأحد إجازة)
  const workDay = (d) => new Date(d + 'T12:00:00').getDay() !== 0;
  const earliestFrom = (start) => { for (let i = 0; i < 90; i++) { const d = addDays(start, i); if (workDay(d) && left(d) >= qty) return d; } return null; };
  const earliest = qty > 0 ? earliestFrom(addDays(today, 2)) : null;
  const rush = qty > 0 ? earliestFrom(addDays(today, 1)) : null;   // لو مستعجل: ممكن بكرة؟
  const alternatives = qty > 0 && !fits ? days.filter((d) => d !== date && left(d) >= qty).slice(0, 3) : [];

  const saveCap = () => act(async () => {
    const n = Number(capInput);
    if (!n || n < 1) throw new Error('اكتب رقم الطاقة اليومية');
    await api.saveRow('settings', { id: 1, data: { ...settings, daily_capacity: n } });
    setEditCap(false);
  }, 'اتحفظت ✓');

  const tone = (n) => (n <= 0 ? 'bad' : n < capacity * 0.25 ? 'warn' : 'ok');

  return (
    <>
      <div className="top"><h1>نقدر ناخد؟</h1><span className="sp" />
        {capacity > 0 && !editCap && <span className="muted small">طاقة المطبخ: <b>{num(capacity)}</b> بوكس في اليوم {isAdmin && <a href="#" onClick={(e) => { e.preventDefault(); setEditCap(true); }}>تعديل</a>}</span>}
      </div>

      {editCap && <div className="card" style={{ marginBottom: 14 }}>
        <h3>طاقة المطبخ في اليوم</h3>
        <p className="muted small">أقصى عدد بوكسات المطبخ يقدر يجهزه ويوصله في يوم واحد. بيتكتب مرة واحدة وتقدر تغيّره بعدين.</p>
        <div className="row" style={{ gap: 8 }}>
          <input type="number" inputMode="numeric" min="1" value={capInput} onChange={(e) => setCapInput(e.target.value)} placeholder="مثلًا 200" style={{ maxWidth: 160 }} />
          <button className="btn pri" onClick={saveCap}>حفظ</button>
          {capacity > 0 && <button className="btn" onClick={() => setEditCap(false)}>إلغاء</button>}
        </div>
      </div>}

      {capacity > 0 && <>
        <div className="card" style={{ marginBottom: 14 }}>
          <h3>أقرب يوم أقدر أسلّم فيه</h3>
          <label><span className="muted small">العميل عايز كام بوكس؟</span><input type="number" inputMode="numeric" min="1" value={want} onChange={(e) => setWant(e.target.value)} placeholder="مثلًا 100" style={{ fontSize: 22 }} /></label>
          {qty > 0 && <div style={{ marginTop: 14, padding: 18, borderRadius: 14, textAlign: 'center', background: earliest ? '#e7f6ec' : '#fdecea' }}>
            {qty > capacity
              ? <div style={{ fontSize: 22, color: '#b3261e' }}>❌ {num(qty)} بوكس أكتر من طاقة المطبخ في اليوم ({num(capacity)}). قسّمه على أكتر من يوم.</div>
              : earliest
                ? <><div className="muted small">أقرب يوم لـ {num(qty)} بوكس</div>
                    <div style={{ fontSize: 28, marginTop: 6, color: '#1e7a3c' }}>📅 <b>{dayLabel(earliest)}</b></div>
                    {rush && rush < earliest && <div className="small" style={{ marginTop: 8, color: '#9a6400' }}>لو العميل مستعجل جدًا: {dayLabel(rush)} فيه مكان، بس أقل من ٤٨ ساعة، اتأكد من المطبخ الأول.</div>}
                    <div style={{ marginTop: 10 }}><button className="btn" onClick={() => setDate(earliest)}>شوف تفاصيل اليوم ده ⬇</button></div></>
                : <div style={{ fontSize: 22, color: '#b3261e' }}>❌ مفيش يوم فاضي لـ {num(qty)} بوكس في الـ ٣ شهور الجايين.</div>}
          </div>}
        </div>

        <div className="card" style={{ marginBottom: 14 }}>
          <h3>اتأكد من يوم معيّن</h3>
          <div className="form" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <label><span className="muted small">اليوم</span><input type="date" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          </div>

          <div style={{ marginTop: 16, padding: 18, borderRadius: 14, textAlign: 'center', background: qty === 0 ? 'var(--bg, #f6f4f0)' : fits ? '#e7f6ec' : '#fdecea' }}>
            <div className="muted small">{dayLabel(date)}</div>
            {qty === 0
              ? <div style={{ fontSize: 22, marginTop: 6 }}>المتاح: <b>{num(Math.max(free, 0))}</b> بوكس</div>
              : fits
                ? <div style={{ fontSize: 26, marginTop: 6, color: '#1e7a3c' }}>✅ أيوه نقدر — يفضل بعدها <b>{num(free - qty)}</b> بوكس</div>
                : <div style={{ fontSize: 26, marginTop: 6, color: '#b3261e' }}>❌ لأ — المتاح <b>{num(Math.max(free, 0))}</b> بوكس بس</div>}
            <div className="muted small" style={{ marginTop: 6 }}>محجوز في اليوم ده: {num(booked[date] || 0)} من {num(capacity)}</div>
            {short && qty > 0 && <div className="small" style={{ marginTop: 6, color: '#9a6400' }}>⚠ أقل من ٤٨ ساعة — اتأكد من المطبخ والخامات قبل ما تأكد للعميل.</div>}
            {alternatives.length > 0 && <div style={{ marginTop: 10 }}>
              <div className="muted small">أقرب أيام فيها مكان لـ {num(qty)} بوكس:</div>
              <div className="chips" style={{ justifyContent: 'center', marginTop: 6 }}>{alternatives.map((d) => <span key={d} className="chip" style={{ cursor: 'pointer' }} onClick={() => setDate(d)}>{dayLabel(d)}</span>)}</div>
            </div>}
          </div>
          {fits && isAdmin && <div style={{ marginTop: 12, textAlign: 'center' }}><button className="btn pri lg" onClick={() => go('quick-order')}>⚡ اعمل الأوردر</button></div>}
        </div>

        <div className="card">
          <h3>المتاح في الأسبوعين الجايين</h3>
          <div className="days">
            {days.map((d) => { const n = left(d); return (
              <div key={d} className={'day' + (d === date ? ' on' : '')} onClick={() => setDate(d)}>
                <small>{dayShort(d)}</small><b>{d.slice(8)}</b>
                <div className={'cnt ' + (tone(n) === 'bad' ? 'bad-t' : '')} style={tone(n) === 'warn' ? { color: '#9a6400' } : tone(n) === 'ok' ? { color: '#1e7a3c' } : undefined}>{n <= 0 ? 'مليان' : `${num(n)} متاح`}</div>
              </div>); })}
          </div>
        </div>
      </>}
    </>
  );
}
