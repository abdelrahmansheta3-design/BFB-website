import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { addDays, boxCount, capacityByDate, dayLabel, dayShort, fmtQty, iso, materialBoxYield, num, safeUrl, NEXT, NEXT_LABEL, paidOf, STATUS, timeOnly, UNIT, money } from '../lib/util.js';
import { Badge, Empty } from '../ui.jsx';
import LabelsModal from './Labels.jsx';

export function OrderCard({ o, onOpen, onLabel }) {
  const { isAdmin, act, data } = useApp();
  const paid = isAdmin ? paidOf(data, o.id) : null;
  const pay = isAdmin && !o.is_sample ? (paid >= o.total - 0.01 ? ['مدفوع', 'ok'] : paid > 0 ? ['مدفوع جزئيًا', 'warn'] : ['غير مدفوع', 'bad']) : null;
  const next = NEXT[o.status];
  return (
    <div className={'order ' + o.status}>
      <div className="hd">
        <span className="time">{timeOnly(o.delivery_time) || '—'}</span>
        <b>{o.company || o.customer_name}</b>
        <Badge kind={o.status === 'delivered' ? 'ok' : o.status === 'cancelled' ? 'gray' : ''}>{STATUS[o.status]}</Badge>
        <span className="muted small">#{o.order_no}</span>
        {o.is_sample && <Badge kind="gray">سامبل</Badge>}
        <span className="sp" />
        {pay && <Badge kind={pay[1]}>{pay[0]}{pay[1] !== 'ok' ? ` · ${money(o.total - paid)}` : ''}</Badge>}
      </div>
      <div className="lines">
        {(o.order_items || []).map((i) => <span key={i.id} className="line"><b>{i.qty}</b> × {i.box_name}</span>)}
      </div>
      {o.notes && <div className="note">📝 {o.notes}</div>}
      <div className="meta">
        {o.receiver_name && <div><span>المستلم: </span><b>{o.receiver_name}</b>{o.receiver_phone && <> · <a href={'tel:' + o.receiver_phone} dir="ltr">{o.receiver_phone}</a></>}</div>}
        {!o.receiver_name && o.customer_phone && <div><span>العميل: </span>{o.customer_name} · <a href={'tel:' + o.customer_phone} dir="ltr">{o.customer_phone}</a></div>}
        {o.address && <div><span>العنوان: </span>{safeUrl(o.map_link) ? <a href={safeUrl(o.map_link)} target="_blank" rel="noreferrer">{o.address}</a> : o.address}</div>}
      </div>
      <div className="row">
        {next && o.status !== 'cancelled' && <button className="btn pri" onClick={() => act(() => api.setStatus(o.id, next), NEXT_LABEL[o.status] + ' ✓')}>{NEXT_LABEL[o.status]}</button>}
        {o.status !== 'new' && o.status !== 'cancelled' && <button className="btn sm ghost" onClick={() => act(() => api.setStatus(o.id, 'new'), 'رجع جديد')}>رجّعه جديد</button>}
        <span className="sp" />
        <button className="btn sm" onClick={() => onLabel(o)}>🏷 ملصق QR</button>
        {isAdmin && <button className="btn sm" onClick={() => onOpen(o)}>تفاصيل / تعديل</button>}
      </div>
    </div>
  );
}

export default function Today() {
  const { data, isAdmin, alerts, go, openOrder, t } = useApp();
  const [day, setDay] = useState(iso());
  const [labels, setLabels] = useState(null);
  const today = iso();
  const days = Array.from({ length: 10 }, (_, i) => addDays(today, i));
  const live = (o) => o.status !== 'cancelled';
  const byDay = useMemo(() => { const m = {}; data.orders.filter(live).forEach((o) => { m[o.delivery_date] = (m[o.delivery_date] || 0) + boxCount(o); }); return m; }, [data]);
  const orders = data.orders.filter((o) => o.delivery_date === day && live(o)).sort((a, b) => (a.delivery_time || '').localeCompare(b.delivery_time || ''));
  const totalBoxes = orders.reduce((s, o) => s + boxCount(o), 0);
  const perBox = useMemo(() => {
    const m = {}; orders.forEach((o) => (o.order_items || []).forEach((i) => { m[i.box_name] = (m[i.box_name] || 0) + i.qty; })); return Object.entries(m);
  }, [orders]);
  // الخامات المطلوبة لليوم دة (للأوردرات اللي لسه ما اتخصمتش من المخزون)
  const need = useMemo(() => {
    const m = {};
    orders.filter((o) => !o.stock_consumed).forEach((o) => (o.order_items || []).forEach((oi) => data.box_items.filter((b) => b.box_id === oi.box_id).forEach((b) => { m[b.material_id] = (m[b.material_id] || 0) + b.qty * oi.qty; })));
    return Object.entries(m).map(([id, q]) => { const mat = data.materials.find((x) => x.id === id); return mat && { mat, q, short: mat.stock < q }; }).filter(Boolean).sort((a, b) => b.short - a.short || a.mat.name.localeCompare(b.mat.name));
  }, [orders, data]);
  const [showNeed, setShowNeed] = useState(false);
  const shortCount = need.filter((n) => n.short).length;
  const [capDate, setCapDate] = useState(addDays(today, 2));
  const cap = useMemo(() => capacityByDate(data, capDate), [data, capDate]);

  return (
    <>
      <div className="top"><h1>{day === today ? t('النهاردة') : t('الأوردرات')} — {dayLabel(day)}</h1><span className="sp" />{orders.length > 0 && <button className="btn" onClick={() => setLabels(orders)}>🖨 {t('البوكسات')==='البوكسات'?'ملصقات اليوم':'Today\'s labels'} ({orders.length})</button>}<input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ width: 160 }} /></div>
      {alerts.low.length > 0 && <div className="banner warn" style={{ display: 'block' }}>⚠️ <b>{alerts.low.length} صنف في المخزون قرّب يخلص أو خلص:</b>
        <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>{alerts.low.slice(0, 6).map((m) => {
          const y = materialBoxYield(data, m);
          return <li key={m.id}>{m.name}: باقي <b>{fmtQty(m.stock, m.unit)}</b>{y.length > 0 && <> — كافية لـ {y.map((x) => `${num(x.count)} ${x.box.name}`).join(' · ')}</>}</li>;
        })}</ul>
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => go('inventory')}>شوف كل المخزون</button></div>}
      {isAdmin && alerts.dueToday.length + alerts.overdue.length > 0 && <div className="banner bad">💰 <span>{alerts.dueToday.length} مستحق النهاردة · {alerts.overdue.length} متأخر</span><span className="sp" /><button className="btn sm" onClick={() => go('dues')}>المدفوعات</button></div>}
      {isAdmin && alerts.supOver.length + alerts.supToday.length + alerts.supSoon.length > 0 && <div className="banner bad">🧾 <span>{alerts.supToday.length > 0 ? <b>ادفع النهاردة لـ {alerts.supToday.length} مورد · </b> : null}{alerts.supOver.length > 0 ? `${alerts.supOver.length} متأخر · ` : ''}{alerts.supSoon.length > 0 ? `${alerts.supSoon.length} قرّب ميعاده` : ''}</span><span className="sp" /><button className="btn sm" onClick={() => go('suppliers')}>حساب الموردين</button></div>}
      {isAdmin && alerts.devicePending.length > 0 && <div className="banner bad">🔐 <span>{alerts.devicePending.length} جهاز جديد بيطلب موافقة دخول</span><span className="sp" /><button className="btn sm" onClick={() => go('team')}>المستخدمين</button></div>}
      {isAdmin && alerts.newLeads.length > 0 && <div className="banner info" style={{ display: 'block' }}>📬 <b>{alerts.newLeads.length} استفسار جديد من الموقع:</b>
        <div className="chips" style={{ marginTop: 6 }}>{alerts.newLeads.slice(0, 6).map((l) => <span key={l.id} className="chip">{l.name}{l.boxes ? ` · ${l.boxes} بوكس` : ''}{l.boxes > 50 ? ' ⚠' : ''}</span>)}</div>
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => go('leads')}>الفرص</button></div>}
      <div className="days">
        {days.map((d) => (
          <div key={d} className={'day' + (d === day ? ' on' : '')} onClick={() => setDay(d)}>
            <small>{d === today ? 'النهاردة' : dayShort(d)}</small><b>{d.slice(8)}</b>
            <div className="cnt">{byDay[d] ? byDay[d] + ' بوكس' : '—'}</div>
          </div>
        ))}
      </div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi hl"><small>{t('إجمالي البوكسات')}</small><b>{totalBoxes}</b></div>
        <div className="kpi"><small>{t('عدد الأوردرات')}</small><b>{orders.length}</b></div>
        <div className="kpi"><small>{t('جاهز / اتسلّم')}</small><b>{orders.filter((o) => ['ready', 'delivered'].includes(o.status)).length}<span className="muted" style={{ fontSize: 16 }}> / {orders.length}</span></b></div>
      </div>
      {perBox.length > 0 && <div className="card" style={{ marginBottom: 14 }}>
        <h3>{t('كام بوكس من كل نوع')}</h3>
        <div className="chips">{perBox.map(([n, q]) => <span key={n} className="chip"><b>{q}</b> × {n}</span>)}</div>
      </div>}
      {need.length > 0 && <div className="card" style={{ marginBottom: 14 }}>
        <div className="row"><h3 style={{ margin: 0 }}>{t('الخامات المطلوبة للتحضير')}</h3>{shortCount > 0 ? <Badge kind="bad">{shortCount} ناقص</Badge> : <Badge kind="ok">المخزون يكفي</Badge>}<span className="sp" /><button className="btn sm" onClick={() => setShowNeed(!showNeed)}>{showNeed ? 'إخفاء' : 'عرض'}</button></div>
        {showNeed && <div className="tw" style={{ marginTop: 10 }}><table><thead><tr><th>الخامة</th><th className="num">المطلوب</th><th className="num">المتاح</th></tr></thead><tbody>
          {need.map(({ mat, q, short }) => <tr key={mat.id}><td>{mat.name}</td><td className="num">{fmtQty(q, mat.unit)}</td><td className={'num ' + (short ? 'bad-t b' : '')}>{fmtQty(mat.stock, mat.unit)}</td></tr>)}
        </tbody></table></div>}
      </div>}
      {isAdmin && <div className="card" style={{ marginBottom: 14 }}>
        <div className="row"><h3 style={{ margin: 0 }}>طاقة الإنتاج</h3><span className="muted small">كام بوكس لسه ممكن تعد بيه لحد تاريخ معيّن، مع الأخذ في الاعتبار كل الأوردرات المحجوزة قبله (وبافتراض مفيش توريد جديد)</span><span className="sp" /><input type="date" value={capDate} min={today} onChange={(e) => e.target.value && setCapDate(e.target.value)} style={{ width: 160 }} /></div>
        <div className="grid g3" style={{ marginTop: 10 }}>
          {cap.boxes.map(({ box, max, bottleneck }) => (
            <div key={box.id} className={'kpi' + (max <= 0 ? ' hl' : '')}>
              <small>{box.name}</small><b className={max <= 0 ? 'bad-t' : ''}>{max == null ? '—' : num(Math.max(max, 0))}</b>
              {bottleneck && max <= 20 && <div className="muted small">الحد: {bottleneck.name}</div>}
            </div>
          ))}
        </div>
      </div>}
      <div className="grid">
        {orders.length === 0 ? <Empty>مفيش أوردرات في اليوم ده</Empty> : orders.map((o) => <OrderCard key={o.id} o={o} onOpen={(x) => openOrder(x.id)} onLabel={(x) => setLabels([x])} />)}
      </div>
      {labels && <LabelsModal orders={labels} onClose={() => setLabels(null)} />}
    </>
  );
}
