import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { addDays, dateShort, iso, money } from '../lib/util.js';
import { ChequeFields, Field, Modal } from '../ui.jsx';

// طلب سريع: شاشة مختصرة للمالك/المدير عشان ياخد أوردر وهو على التليفون مع العميل من غير ما يفتح الفورم الكامل.
const blankCustomer = () => ({ customer_name: '', title: '', phone: '', company: '', email: '' });

// يلاقي عميل موجود بالتليفون أو (الاسم + الشركة)، أو يعمل عميل جديد — مستخدمة في الطلب السريع وفي القالب الأسبوعي
async function resolveCustomer(data, c) {
  const ph = c.phone.trim();
  const found = data.customers.find((x) => (ph && (x.phone || '').trim() === ph) || (x.name === c.customer_name.trim() && (x.company || '') === (c.company || '')));
  if (found) {
    const patch = {}; if (c.title?.trim() && !found.title) patch.title = c.title.trim(); if (c.email?.trim() && !found.email) patch.email = c.email.trim();
    if (Object.keys(patch).length) await api.saveRow('customers', { id: found.id, ...patch });
    return found.id;
  }
  const r = await api.saveRow('customers', { name: c.customer_name.trim(), company: c.company || '', title: (c.title || '').trim(), phone: ph, email: (c.email || '').trim(), address: '', notes: '', credit_limit: null, active: true });
  return r?.id || '';
}

export default function QuickOrder() {
  const { data, settings, act, newOrder: openFullOrder, t, lang } = useApp();
  const [c, setC] = useState(blankCustomer());
  const [deliveryDate, setDeliveryDate] = useState(addDays(iso(), 2));
  const boxes = data.boxes.filter((b) => b.active);
  const [qty, setQty] = useState({}); const [notes, setNotes] = useState({});
  const [discMode, setDiscMode] = useState('amount'); // amount | pct
  const [discVal, setDiscVal] = useState('');
  const [method, setMethod] = useState('cash');
  const [immRef, setImmRef] = useState({ reference: '', cheque_type: '', cheque_due_date: '' });
  const [deferred, setDeferred] = useState(false);
  const [pct, setPct] = useState(50);
  const [dueDate, setDueDate] = useState(addDays(iso(), 14));
  const [saved, setSaved] = useState(null);
  const [weekly, setWeekly] = useState(false);
  const [sample, setSample] = useState(false);       // سامبل: من غير عميل وبسعر صفر
  const [orderNotes, setOrderNotes] = useState('');   // ملاحظات الأوردر كله (تحضير / تسليم)

  const items = boxes.map((b) => ({ b, q: Number(qty[b.id]) || 0, note: notes[b.id] || '' })).filter((x) => x.q > 0);
  const subtotal = items.reduce((s, x) => s + x.q * Number(x.b.price), 0);
  const discount = sample ? 0 : Math.min(subtotal, Math.max(0, discMode === 'pct' ? Math.round(subtotal * (Number(discVal) || 0)) / 100 : (Number(discVal) || 0)));
  const total = sample ? 0 : Math.max(subtotal - discount, 0);
  const dep = deferred && !sample ? Math.round(total * (Number(pct) || 0)) / 100 : total;

  const reset = () => {
    setC(blankCustomer()); setDeliveryDate(addDays(iso(), 2)); setQty({}); setNotes({});
    setDiscMode('amount'); setDiscVal(''); setMethod('cash'); setImmRef({ reference: '', cheque_type: '', cheque_due_date: '' });
    setDeferred(false); setPct(50); setDueDate(addDays(iso(), 14)); setSaved(null); setSample(false); setOrderNotes('');
  };

  const save = async () => {
    if (!sample && !c.customer_name.trim()) return act(async () => { throw new Error(t('اكتب اسم العميل')); });
    if (!deliveryDate) return act(async () => { throw new Error(t('اختار تاريخ التسليم')); });
    if (items.length === 0) return act(async () => { throw new Error(t('اختار عدد بوكس واحد على الأقل')); });
    const ok = await act(async () => {
      const customerId = sample ? null : await resolveCustomer(data, c);   // السامبل مش بيعمل عميل
      const order = {
        is_sample: sample, customer_id: customerId, customer_name: c.customer_name.trim() || (sample ? 'سامبل' : ''), company: c.company || '', customer_phone: c.phone.trim(),
        receiver_name: '', receiver_phone: '', address: '', map_link: '',
        delivery_date: deliveryDate, delivery_time: '09:00', channel: 'مكالمة', source: settings.source_options?.[0] || '',
        attributed_to: settings.attribution_options?.[0] || '', notes: orderNotes.trim(), discount, payment_method: method,
      };
      const orderItems = items.map((x) => ({ box_id: x.b.id, box_name: x.b.name, qty: x.q, unit_price: sample ? 0 : x.b.price, notes: x.note || null }));
      const id = await api.saveOrder(order, orderItems);
      const today = iso();
      if (dep > 0) await api.saveRow('payments', { order_id: id, amount: dep, method, paid_at: today, notes: deferred ? `عربون ${pct}%` : null, reference: immRef.reference || null, cheque_type: method === 'cheque' ? (immRef.cheque_type || 'cpc') : null, cheque_due_date: method === 'cheque' && immRef.cheque_type === 'pdc' ? immRef.cheque_due_date : null });
      if (deferred && total - dep > 0.004) await api.saveRow('dues', { order_id: id, amount: Math.round((total - dep) * 100) / 100, due_date: dueDate, paid: false });
      return id;
    }, t('الأوردر اتحفظ ✓'));
    if (ok) setSaved(ok);
  };

  return (
    <>
      <div className="top"><h1>{t('طلب سريع')}</h1><span className="sp" /><button className="btn" onClick={() => setWeekly(true)}>📅 {t('قالب أسبوعي')}</button><button className="btn" onClick={openFullOrder}>{t('فورم الأوردر الكامل')}</button></div>
      <p className="muted small" style={{ marginTop: -8, marginBottom: 14 }}>{t('شاشة مختصرة لأخذ الأوردر وأنت على التليفون مع العميل — بعد الحفظ تقدر تفتح الأوردر وتزوّد فيه تفاصيل (عنوان، لينك خريطة...) من "الأوردرات".')}</p>

      {saved ? <div className="banner info" style={{ display: 'block' }}>✓ {t('الأوردر اتحفظ')} (#{saved ? data.orders.find((o) => o.id === saved)?.order_no : ''}).<div className="row" style={{ marginTop: 10 }}><button className="btn pri" onClick={reset}>+ {t('أوردر تاني')}</button></div></div> : <>
        <label className="chk" style={{ marginBottom: 12 }}><input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} /><span><b>{t('سامبل')}</b> — {t('من غير عميل وبسعر صفر، بيخصم من المخزون بس ومش بيدخل المبيعات')}</span></label>
        <div className="form">
          <Field label={sample ? t('اسم المستلم (اختياري)') : t('اسم العميل')} req={!sample}><input value={c.customer_name} onChange={(e) => setC({ ...c, customer_name: e.target.value })} autoFocus /></Field>
          {!sample && <>
          <Field label={t('التيتل / المسمى')}><input value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></Field>
          <Field label={t('رقم التليفون')}><input dir="ltr" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
          <Field label={t('اسم الشركة')}><input value={c.company} onChange={(e) => setC({ ...c, company: e.target.value })} /></Field>
          <Field label={t('الإيميل (اختياري)')}><input dir="ltr" type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
          </>}
          <Field label={t('تاريخ التسليم')} req><input type="date" value={deliveryDate} onChange={(e) => e.target.value && setDeliveryDate(e.target.value)} /></Field>
        </div>

        <h3 style={{ margin: '18px 0 8px' }}>{t('البوكسات')}</h3>
        <div className="grid g3">
          {boxes.map((b) => (
            <div className="card" key={b.id}>
              <div className="row"><b>{b.name}</b><span className="sp" /><span className="muted small">{money(b.price)} / {t('بوكس')}</span></div>
              <input type="number" min="0" placeholder={t('العدد')} value={qty[b.id] || ''} onChange={(e) => setQty({ ...qty, [b.id]: e.target.value })} style={{ fontSize: 20, fontWeight: 700, marginTop: 8 }} />
              <input placeholder={t('ملاحظات على البوكس ده (تعديل/حذف صنف...)')} value={notes[b.id] || ''} onChange={(e) => setNotes({ ...notes, [b.id]: e.target.value })} style={{ marginTop: 8 }} />
            </div>
          ))}
        </div>

        <div className="form" style={{ marginTop: 14 }}><Field label={t('ملاحظات على الأوردر')} full><textarea value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder={t('أي تعليمات للتحضير أو التسليم…')} /></Field></div>

        {!sample && <>
        <h3 style={{ margin: '18px 0 8px' }}>{t('الخصم')}</h3>
        <div className="form">
          <Field label={t('نوع الخصم')}>
            <div className="tabs">
              <button type="button" className={'tab' + (discMode === 'amount' ? ' on' : '')} onClick={() => setDiscMode('amount')}>{t('قيمة')} ({settings.currency || 'درهم'})</button>
              <button type="button" className={'tab' + (discMode === 'pct' ? ' on' : '')} onClick={() => setDiscMode('pct')}>{t('نسبة %')}</button>
            </div>
          </Field>
          <Field label={discMode === 'pct' ? t('نسبة الخصم %') : `${t('قيمة الخصم')} (${settings.currency || 'درهم'})`}><input type="number" min="0" max={discMode === 'pct' ? 100 : undefined} value={discVal} onChange={(e) => setDiscVal(e.target.value)} /></Field>
          {discount > 0 && <div className="small muted" style={{ alignSelf: 'end' }}>{t('الخصم')}: <b>{money(discount)}</b></div>}
        </div>

        <h3 style={{ margin: '18px 0 8px' }}>{t('نظام الدفع')}</h3>
        <div className="form">
          <Field label={t('طريقة الدفع')}><select value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">{t('كاش')}</option><option value="transfer">{t('تحويل')}</option><option value="cheque">{t('شيك')}</option></select></Field>
          {method === 'transfer' && <Field label={t('رقم التحويل')}><input value={immRef.reference} onChange={(e) => setImmRef({ ...immRef, reference: e.target.value })} /></Field>}
          {method === 'cheque' && <ChequeFields value={immRef} onChange={setImmRef} />}
        </div>
        <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={deferred} onChange={(e) => setDeferred(e.target.checked)} /><span>{t('آجل — يدفع جزء دلوقتي والباقي بعدين (كاش آجل / تحويل آجل / شيك آجل)')}</span></label>
        {deferred && <div className="form" style={{ marginTop: 10 }}>
          <Field label={t('نسبة المدفوع مقدّمًا %')}><input type="number" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} /></Field>
          <Field label={t('ميعاد دفع الباقي')} req><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          <div className="small muted" style={{ alignSelf: 'end' }}>{t('مقدّم')}: <b>{money(dep)}</b> · {t('باقي')}: <b>{money(total - dep)}</b> {lang === 'en' ? 'on' : 'يوم'} {dateShort(dueDate)}</div>
        </div>}
        </>}

        <div className="row" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <div><span className="muted small">{t('الإجمالي')}</span> <b style={{ fontSize: 22 }}>{money(total)}</b> <span className="muted small">{settings.currency || 'درهم'}</span>{sample && <span className="badge" style={{ marginInlineStart: 8 }}>{t('سامبل')}</span>}{discount > 0 && <span className="muted small"> ({t('بعد خصم')} {money(discount)})</span>}</div>
          <span className="sp" />
          <button className="btn pri lg" onClick={save}>{t('حفظ الأوردر')}</button>
        </div>
      </>}
      {weekly && <WeeklyTemplateModal boxes={boxes} onClose={() => setWeekly(false)} />}
    </>
  );
}

// قالب أسبوعي: نفس العميل والبوكس، بعدد مختلف في كل يوم تحدده — بينشئ أوردر مستقل لكل يوم دفعة واحدة
function WeeklyTemplateModal({ boxes, onClose }) {
  const { data, settings, act, t } = useApp();
  const [c, setC] = useState(blankCustomer());
  const [boxId, setBoxId] = useState(boxes[0]?.id || '');
  const [start, setStart] = useState(addDays(iso(), 2));
  const [rows, setRows] = useState(() => Array.from({ length: 7 }, () => ({ on: false, qty: '' })));
  const [method, setMethod] = useState('cash');
  const box = boxes.find((b) => b.id === boxId);
  const setRow = (i, patch) => setRows(rows.map((r, j) => j === i ? { ...r, ...patch } : r));
  const active = rows.map((r, i) => ({ ...r, date: addDays(start, i) })).filter((r) => r.on && Number(r.qty) > 0);
  const total = active.reduce((s, r) => s + Number(r.qty) * Number(box?.price || 0), 0);

  const create = () => act(async () => {
    if (!c.customer_name.trim()) throw new Error(t('اكتب اسم العميل'));
    if (!box) throw new Error(t('اختار البوكس'));
    if (active.length === 0) throw new Error(t('اختار يوم واحد على الأقل وحدد العدد'));
    const customerId = await resolveCustomer(data, c);
    for (const r of active) {
      const order = {
        customer_id: customerId, customer_name: c.customer_name.trim(), company: c.company || '', customer_phone: c.phone.trim(),
        receiver_name: '', receiver_phone: '', address: '', map_link: '',
        delivery_date: r.date, delivery_time: '09:00', channel: 'مكالمة', source: settings.source_options?.[0] || '',
        attributed_to: settings.attribution_options?.[0] || '', notes: 'قالب أسبوعي', discount: 0, payment_method: method,
      };
      const orderItems = [{ box_id: box.id, box_name: box.name, qty: Number(r.qty), unit_price: box.price }];
      const id = await api.saveOrder(order, orderItems);
      const lineTotal = Number(r.qty) * Number(box.price);
      if (lineTotal > 0) await api.saveRow('payments', { order_id: id, amount: lineTotal, method, paid_at: iso() });
    }
    return active.length;
  }, `${t('اتعملوا')} ${active.length} ${t('أوردر')} ✓`).then((n) => { if (n) onClose(); });

  return (
    <Modal title={t('قالب أسبوعي — أوردرات متكررة لعميل واحد')} onClose={onClose} wide>
      <p className="muted small">{t('هيتعمل أوردر مستقل لكل يوم تحدده تحت، بنفس العميل والبوكس، بالعدد اللي تكتبه لكل يوم.')}</p>
      <div className="form">
        <Field label={t('اسم العميل')} req><input value={c.customer_name} onChange={(e) => setC({ ...c, customer_name: e.target.value })} autoFocus /></Field>
        <Field label={t('اسم الشركة')}><input value={c.company} onChange={(e) => setC({ ...c, company: e.target.value })} /></Field>
        <Field label={t('رقم التليفون')}><input dir="ltr" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
        <Field label={t('البوكس')} req><select value={boxId} onChange={(e) => setBoxId(e.target.value)}>{boxes.map((b) => <option key={b.id} value={b.id}>{b.name} · {money(b.price)}</option>)}</select></Field>
        <Field label={t('أول يوم في الأسبوع')}><input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></Field>
        <Field label={t('طريقة الدفع')}><select value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">{t('كاش')}</option><option value="transfer">{t('تحويل')}</option><option value="cheque">{t('شيك')}</option></select></Field>
      </div>
      <h3 style={{ margin: '14px 0 8px' }}>{t('الأيام والعدد')}</h3>
      <div className="grid g3">
        {rows.map((r, i) => (
          <div className="card" key={i}>
            <label className="chk"><input type="checkbox" checked={r.on} onChange={(e) => setRow(i, { on: e.target.checked })} /><span>{dateShort(addDays(start, i))}</span></label>
            <input type="number" min="0" placeholder={t('العدد')} disabled={!r.on} value={r.qty} onChange={(e) => setRow(i, { qty: e.target.value })} style={{ marginTop: 8 }} />
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <div>{active.length} {t('أوردر')} · {t('إجمالي')} <b>{money(total)}</b></div>
        <span className="sp" />
        <button className="btn pri lg" onClick={create}>{t('إنشاء الأوردرات')}</button>
      </div>
    </Modal>
  );
}
