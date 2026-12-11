import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { addDays, iso, money } from '../lib/util.js';
import { ChequeFields, Field } from '../ui.jsx';

// طلب سريع: شاشة مختصرة للمالك/المدير عشان ياخد أوردر وهو على التليفون مع العميل من غير ما يفتح الفورم الكامل.
const blankCustomer = () => ({ customer_name: '', title: '', phone: '', company: '', email: '' });

export default function QuickOrder() {
  const { data, settings, act, newOrder: openFullOrder } = useApp();
  const [c, setC] = useState(blankCustomer());
  const [deliveryDate, setDeliveryDate] = useState(addDays(iso(), 2));
  const boxes = data.boxes.filter((b) => b.active);
  const [qty, setQty] = useState({}); const [notes, setNotes] = useState({});
  const [payMode, setPayMode] = useState('immediate'); // immediate | credit
  const [method, setMethod] = useState('cash'); const [immRef, setImmRef] = useState({ reference: '', cheque_type: '', cheque_due_date: '' });
  const [credit, setCredit] = useState({ pct: 50, method: 'transfer', due: addDays(iso(), 14), reference: '', cheque_type: '', cheque_due_date: '' });
  const [saved, setSaved] = useState(null);

  const items = boxes.map((b) => ({ b, q: Number(qty[b.id]) || 0, note: notes[b.id] || '' })).filter((x) => x.q > 0);
  const total = items.reduce((s, x) => s + x.q * Number(x.b.price), 0);

  const reset = () => { setC(blankCustomer()); setDeliveryDate(addDays(iso(), 2)); setQty({}); setNotes({}); setPayMode('immediate'); setMethod('cash'); setImmRef({ reference: '', cheque_type: '', cheque_due_date: '' }); setCredit({ pct: 50, method: 'transfer', due: addDays(iso(), 14), reference: '', cheque_type: '', cheque_due_date: '' }); setSaved(null); };

  const save = async () => {
    if (!c.customer_name.trim()) return act(async () => { throw new Error('اكتب اسم العميل'); });
    if (!deliveryDate) return act(async () => { throw new Error('اختار تاريخ التسليم'); });
    if (items.length === 0) return act(async () => { throw new Error('اختار عدد بوكس واحد على الأقل'); });
    const ok = await act(async () => {
      const ph = c.phone.trim();
      let customerId = '';
      const found = data.customers.find((x) => (ph && (x.phone || '').trim() === ph) || (x.name === c.customer_name.trim() && (x.company || '') === (c.company || '')));
      if (found) {
        customerId = found.id;
        const patch = {}; if (c.title.trim() && !found.title) patch.title = c.title.trim(); if (c.email.trim() && !found.email) patch.email = c.email.trim();
        if (Object.keys(patch).length) await api.saveRow('customers', { id: found.id, ...patch });
      } else {
        const r = await api.saveRow('customers', { name: c.customer_name.trim(), company: c.company || '', title: c.title.trim(), phone: ph, email: c.email.trim(), address: '', notes: '', credit_limit: null, active: true });
        customerId = r?.id || '';
      }
      const payment_method = payMode === 'credit' ? 'credit' : method;
      const order = {
        customer_id: customerId, customer_name: c.customer_name.trim(), company: c.company || '', customer_phone: ph,
        receiver_name: '', receiver_phone: '', address: '', map_link: '',
        delivery_date: deliveryDate, delivery_time: '09:00', channel: 'مكالمة', source: settings.source_options?.[0] || '',
        attributed_to: settings.attribution_options?.[0] || '', notes: '', discount: 0, payment_method,
      };
      const orderItems = items.map((x) => ({ box_id: x.b.id, box_name: x.b.name, qty: x.q, unit_price: x.b.price, notes: x.note || null }));
      const id = await api.saveOrder(order, orderItems);
      const today = iso();
      if (payMode === 'immediate' && total > 0) {
        await api.saveRow('payments', { order_id: id, amount: total, method, paid_at: today, reference: immRef.reference || null, cheque_type: method === 'cheque' ? (immRef.cheque_type || 'cpc') : null, cheque_due_date: method === 'cheque' && immRef.cheque_type === 'pdc' ? immRef.cheque_due_date : null });
      } else if (payMode === 'credit') {
        const dep = Math.round(total * (Number(credit.pct) || 0)) / 100;
        if (dep > 0) await api.saveRow('payments', { order_id: id, amount: dep, method: credit.method, paid_at: today, notes: `عربون ${credit.pct}%`, reference: credit.reference || null, cheque_type: credit.method === 'cheque' ? (credit.cheque_type || 'cpc') : null, cheque_due_date: credit.method === 'cheque' && credit.cheque_type === 'pdc' ? credit.cheque_due_date : null });
        if (total - dep > 0) await api.saveRow('dues', { order_id: id, amount: Math.round((total - dep) * 100) / 100, due_date: credit.due, paid: false });
      }
      return id;
    }, 'الأوردر اتحفظ ✓');
    if (ok) setSaved(ok);
  };

  return (
    <>
      <div className="top"><h1>طلب سريع</h1><span className="sp" /><button className="btn" onClick={openFullOrder}>فورم الأوردر الكامل</button></div>
      <p className="muted small" style={{ marginTop: -8, marginBottom: 14 }}>شاشة مختصرة لأخذ الأوردر وأنت على التليفون مع العميل — بعد الحفظ تقدر تفتح الأوردر وتزوّد فيه تفاصيل (عنوان، لينك خريطة...) من "الأوردرات".</p>

      {saved ? <div className="banner info" style={{ display: 'block' }}>✓ الأوردر اتحفظ (#{saved ? data.orders.find((o) => o.id === saved)?.order_no : ''}).<div className="row" style={{ marginTop: 10 }}><button className="btn pri" onClick={reset}>+ أوردر تاني</button></div></div> : <>
        <div className="form">
          <Field label="اسم العميل" req><input value={c.customer_name} onChange={(e) => setC({ ...c, customer_name: e.target.value })} autoFocus /></Field>
          <Field label="التيتل / المسمى"><input value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></Field>
          <Field label="رقم التليفون"><input dir="ltr" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
          <Field label="اسم الشركة"><input value={c.company} onChange={(e) => setC({ ...c, company: e.target.value })} /></Field>
          <Field label="الإيميل (اختياري)"><input dir="ltr" type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
          <Field label="تاريخ التسليم" req><input type="date" value={deliveryDate} onChange={(e) => e.target.value && setDeliveryDate(e.target.value)} /></Field>
        </div>

        <h3 style={{ margin: '18px 0 8px' }}>البوكسات</h3>
        <div className="grid g3">
          {boxes.map((b) => (
            <div className="card" key={b.id}>
              <div className="row"><b>{b.name}</b><span className="sp" /><span className="muted small">{money(b.price)} / بوكس</span></div>
              <input type="number" min="0" placeholder="العدد" value={qty[b.id] || ''} onChange={(e) => setQty({ ...qty, [b.id]: e.target.value })} style={{ fontSize: 20, fontWeight: 700, marginTop: 8 }} />
              <input placeholder="ملاحظات على البوكس ده (تعديل/حذف صنف...)" value={notes[b.id] || ''} onChange={(e) => setNotes({ ...notes, [b.id]: e.target.value })} style={{ marginTop: 8 }} />
            </div>
          ))}
        </div>

        <h3 style={{ margin: '18px 0 8px' }}>نظام الدفع</h3>
        <div className="tabs">{[['immediate', 'في الحال'], ['credit', 'آجل']].map(([k, l]) => <button key={k} className={'tab' + (payMode === k ? ' on' : '')} onClick={() => setPayMode(k)}>{l}</button>)}</div>
        {payMode === 'immediate' && <div className="form" style={{ marginTop: 10 }}>
          <Field label="طريقة الدفع"><select value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">كاش</option><option value="transfer">تحويل</option><option value="cheque">شيك</option></select></Field>
          {method === 'transfer' && <Field label="رقم التحويل"><input value={immRef.reference} onChange={(e) => setImmRef({ ...immRef, reference: e.target.value })} /></Field>}
          {method === 'cheque' && <ChequeFields value={immRef} onChange={setImmRef} />}
        </div>}
        {payMode === 'credit' && <div className="form" style={{ marginTop: 10 }}>
          <Field label="نسبة المدفوع مقدّمًا %"><input type="number" min="0" max="100" value={credit.pct} onChange={(e) => setCredit({ ...credit, pct: e.target.value })} /></Field>
          <Field label="طريقة دفع المقدّم"><select value={credit.method} onChange={(e) => setCredit({ ...credit, method: e.target.value })}><option value="cash">كاش</option><option value="transfer">تحويل</option><option value="cheque">شيك</option></select></Field>
          {credit.method === 'cheque' && <ChequeFields value={credit} onChange={setCredit} />}
          <Field label="ميعاد دفع الباقي" req><input type="date" value={credit.due} onChange={(e) => setCredit({ ...credit, due: e.target.value })} /></Field>
        </div>}

        <div className="row" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <div><span className="muted small">الإجمالي</span> <b style={{ fontSize: 22 }}>{money(total)}</b> <span className="muted small">{settings.currency || 'درهم'}</span></div>
          <span className="sp" />
          <button className="btn pri lg" onClick={save}>حفظ الأوردر</button>
        </div>
      </>}
    </>
  );
}
