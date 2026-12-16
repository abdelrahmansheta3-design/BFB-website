import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { DEFAULT_PACKAGES, customerStats, addDays, boxCount, dateShort, iso, money, paidOf, PAY, safeUrl, STATUS, timeOnly } from '../lib/util.js';
import { printChequeDeposit } from '../lib/exporter.js';
import { Badge, ChequeFields, Empty, Field, Modal } from '../ui.jsx';
import LabelsModal from './Labels.jsx';
import { CustomerForm } from './Customers.jsx';
import { qrKind } from '../lib/labels.js';

const blank = (s) => ({
  customer_id: '', customer_name: '', company: '', customer_phone: '', receiver_name: '', receiver_phone: '', address: '', map_link: '',
  delivery_date: addDays(iso(), 2), delivery_time: '09:00', channel: 'واتساب', source: s.source_options?.[0] || '',
  attributed_to: s.attribution_options?.[0] || '', notes: '', discount: 0, payment_method: 'cash', is_sample: false,
});

function CustomerPicker({ f, setF }) {
  const { data } = useApp(); const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const [nc, setNc] = useState(false);
  const cur = data.customers.find((c) => c.id === f.customer_id);
  const list = data.customers.filter((c) => c.active && (!q.trim() || `${c.name} ${c.company || ''} ${c.phone || ''}`.includes(q.trim()))).slice(0, 8);
  const pick = (c) => { setF((x) => ({ ...x, customer_id: c.id, customer_name: c.name, company: c.company || '', customer_phone: c.phone || '', address: x.address || c.address || '' })); setOpen(false); setQ(''); };
  const st = cur ? customerStats(data, cur) : null;
  const over = cur && cur.credit_limit != null && cur.credit_limit !== '' && st.remaining > Number(cur.credit_limit);
  return (
    <div className="full">
      <div className="muted small" style={{ marginBottom: 6 }}>العميل (من حساب العملاء)</div>
      {cur ? <div className="row card" style={{ padding: 12, boxShadow: 'none', background: 'var(--cream)' }}>
        <div><b>{cur.company || cur.name}</b><div className="muted small">{cur.company ? cur.name : ''}{cur.title ? ` · ${cur.title}` : ''}{cur.phone ? ` · ${cur.phone}` : ''}</div></div><span className="sp" />
        <div className="small">{st.orders.length === 0 ? <Badge kind="ok">عميل جديد</Badge> : <Badge>الأوردر رقم {st.orders.length + 1}</Badge>} {st.remaining > 0 ? <>عليه باقي <b className="bad-t">{money(st.remaining)}</b></> : <span className="ok-t">حسابه صافي ✓</span>} {over && <Badge kind="red">فوق حد الكريديت</Badge>}</div>
        <button type="button" className="btn sm" onClick={() => setF((x) => ({ ...x, customer_id: '' }))}>تغيير</button></div>
      : <div className="picker"><input placeholder="🔍 دوّر على عميل بالاسم أو الشركة أو التليفون… (أو اكتب بياناته تحت وهيتحفظ كعميل جديد)" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
        {open && <><div className="pback" onClick={() => setOpen(false)} /><div className="panel">
          {list.map((c) => { const cs = customerStats(data, c); const inactive = cs.last && iso() > addDays(cs.last, 30); return <button type="button" key={c.id} className="pbtn" style={{ border: 0 }} onClick={() => pick(c)}><span><b>{c.company || c.name}</b> <span className="muted small">{c.company ? c.name : ''} {c.phone || ''} · {cs.orders.length ? `${cs.orders.length} أوردر قبل كده` : 'عميل جديد'}{inactive && ' · غير نشط'}</span></span></button>; })}
          {list.length === 0 && <div className="muted small" style={{ padding: 8 }}>مفيش عميل بالاسم ده</div>}
          <div className="addrow"><button type="button" className="btn sm pri" onClick={() => { setNc(true); setOpen(false); }}>+ عميل جديد{q ? ` "${q}"` : ''}</button></div></div></>}</div>}
      {nc && <CustomerForm preset={{ name: q }} onClose={() => setNc(false)} onSaved={(r) => r && r.id && pick(r)} />}
    </div>
  );
}

function OrderReadOnly({ order, onClose }) {
  const { data } = useApp();
  const pays = data.payments.filter((p) => p.order_id === order.id).sort((a, b) => a.paid_at.localeCompare(b.paid_at)); const dues = data.dues.filter((d) => d.order_id === order.id);
  const paid = paidOf(data, order.id); const cust = data.customers?.find((c) => c.id === order.customer_id);
  return (
    <div className="card" style={{ maxWidth: 900 }}>
      <div className="top"><h1>أوردر #{order.order_no}</h1><Badge kind={order.status === 'delivered' ? 'ok' : ''}>{STATUS[order.status]}</Badge><span className="sp" /><button className="btn" onClick={onClose}>إغلاق التاب ✕</button></div>
      <div className="meta" style={{ marginBottom: 12 }}>
        <div><span>العميل: </span><b>{order.company || order.customer_name}</b>{cust?.title && <span> · {cust.title}</span>}</div><div><span>التليفون: </span>{order.customer_phone}</div>
        <div><span>التسليم: </span>{dateShort(order.delivery_date)} {timeOnly(order.delivery_time)}</div><div><span>باسم: </span>{order.attributed_to}</div>
        <div><span>المصدر: </span>{order.source}</div><div><span>طريقة الدفع: </span>{PAY[order.payment_method] || order.payment_method}</div></div>
      <table><thead><tr><th>البوكس</th><th className="num">العدد</th><th className="num">السعر</th><th className="num">الإجمالي</th></tr></thead><tbody>
        {(order.order_items || []).map((i) => <tr key={i.id}><td>{i.box_name}</td><td className="num">{i.qty}</td><td className="num">{money(i.unit_price)}</td><td className="num">{money(i.qty * i.unit_price)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={3}>خصم {money(order.discount)} — الإجمالي</td><td className="num">{money(order.total)}</td></tr></tfoot></table>
      <div className="grid g3" style={{ margin: '14px 0' }}><div className="kpi"><small>الإجمالي</small><b>{money(order.total)}</b></div><div className="kpi"><small>المدفوع</small><b className="ok-t">{money(paid)}</b></div><div className="kpi"><small>الباقي</small><b className={order.total - paid > 0.004 ? 'bad-t' : ''}>{money(Math.max(order.total - paid, 0))}</b></div></div>
      {pays.length > 0 && <table><tbody>{pays.map((p) => <tr key={p.id}><td>{dateShort(p.paid_at)}</td><td>{PAY[p.method]}</td><td className="muted small">{p.reference || p.notes}</td><td className="num b">{money(p.amount)}</td></tr>)}</tbody></table>}
      {dues.length > 0 && <div className="chips" style={{ marginTop: 10 }}>{dues.map((d) => <span key={d.id} className="chip">{d.paid ? '✓' : '⏳'} {money(d.amount)} · {dateShort(d.due_date)}</span>)}</div>}
      {order.notes && <div className="note" style={{ marginTop: 10 }}>📝 {order.notes}</div>}
    </div>
  );
}

export function OrderView({ tabId, orderId }) {
  const { data, settings, act, user, closeTab, replaceTab, readOnly } = useApp();
  const order = orderId ? data.orders.find((o) => o.id === orderId) : null;
  const isNew = !orderId;
  const onClose = () => closeTab(tabId);
  const [tab, setTab] = useState('details');
  const [lbl, setLbl] = useState(false);
  const [f, setF] = useState(() => order ? { ...order } : blank(settings));
  const [items, setItems] = useState(() => order ? order.order_items.map((i) => ({ ...i })) : [{ box_id: data.boxes[0]?.id, box_name: data.boxes[0]?.name, qty: 10, unit_price: data.boxes[0]?.price || 0 }]);
  const [discMode, setDiscMode] = useState('amount'); // amount | pct
  const [discPct, setDiscPct] = useState(0);
  const [deferred, setDeferred] = useState(false);
  const [pct, setPct] = useState(50);
  const [dueDate, setDueDate] = useState(addDays(iso(), 14));
  const [payRef, setPayRef] = useState({ reference: '', cheque_type: '', cheque_due_date: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const subtotal = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unit_price) || 0), 0);
  const total = f.is_sample ? 0 : Math.max(subtotal - (Number(f.discount) || 0), 0);
  const boxes = data.boxes.filter((b) => b.active);

  const setItem = (idx, patch) => setItems(items.map((it, i) => i === idx ? { ...it, ...patch } : it));
  const pickBox = (idx, id) => { const b = data.boxes.find((x) => x.id === id); setItem(idx, { box_id: id, box_name: b.name, unit_price: b.price }); };

  const save = async () => {
    if (!f.is_sample && !f.customer_name.trim()) return act(async () => { throw new Error('اكتب اسم العميل'); });
    if (!f.delivery_date) return act(async () => { throw new Error('اختار تاريخ التسليم'); });
    if (!f.attributed_to) return act(async () => { throw new Error('اختار الأوردر باسم مين'); });
    if (f.map_link && f.map_link.trim() && !safeUrl(f.map_link)) return act(async () => { throw new Error('لينك الموقع لازم يبدأ بـ http:// أو https://'); });
    const clean = items.filter((i) => i.box_id && Number(i.qty) > 0).map((i) => ({ ...i, qty: Number(i.qty), unit_price: Number(i.unit_price) || 0 }));
    const ok = await act(async () => {
      const o = { ...f, discount: Number(f.discount) || 0, map_link: safeUrl(f.map_link) }; delete o.order_items;
      if (!o.is_sample && !o.customer_id && o.customer_name.trim()) {          // مفيش عميل مختار: نلاقيه بالتليفون/الاسم أو نعمله تلقائي
        const ph = (o.customer_phone || '').trim();
        const found = data.customers.find((c) => (ph && (c.phone || '').trim() === ph) || (c.name === o.customer_name.trim() && (c.company || '') === (o.company || '')));
        o.customer_id = found?.id || (await api.saveRow('customers', { name: o.customer_name.trim(), company: o.company || '', title: '', phone: ph, email: '', address: o.address || '', notes: '', credit_limit: null, active: true }))?.id || '';
      }
      const id = await api.saveOrder(o, clean);
      if (isNew) {
        const today = iso();
        const dep = deferred ? Math.round(total * (Number(pct) || 0)) / 100 : total;
        if (dep > 0) await api.saveRow('payments', { order_id: id, amount: dep, method: f.payment_method, paid_at: today, notes: deferred ? `عربون ${pct}%` : null, reference: payRef.reference || null, cheque_type: f.payment_method === 'cheque' ? (payRef.cheque_type || 'cpc') : null, cheque_due_date: f.payment_method === 'cheque' && payRef.cheque_type === 'pdc' ? payRef.cheque_due_date : null });
        if (deferred && total - dep > 0.004) await api.saveRow('dues', { order_id: id, amount: Math.round((total - dep) * 100) / 100, due_date: dueDate, paid: false });
      }
      return id;
    }, isNew ? 'الأوردر اتحفظ ✓' : 'التعديلات اتحفظت ✓');
    if (ok && isNew) replaceTab(tabId, { kind: 'order', orderId: ok });
  };
  const remove = async () => { if (confirm('تمسح الأوردر ده نهائيًا؟')) { if (await act(() => api.deleteOrder(order.id), 'اتمسح')) onClose(); } };
  const cancel = async () => { if (confirm('تلغي الأوردر؟')) { if (await act(() => api.setStatus(order.id, 'cancelled'), 'اتلغى')) onClose(); } };

  if (!isNew && !order) return <div className="empty">الأوردر ده اتمسح</div>;
  if (readOnly) return order ? <OrderReadOnly order={order} onClose={onClose} /> : null;
  return (
    <div className="card" style={{ maxWidth: 1000 }}>
      <div className="top"><h1>{isNew ? 'أوردر جديد' : `أوردر #${order.order_no}`}</h1><span className="sp" />{!isNew && <button className="btn" onClick={() => setLbl(true)}>🏷 ملصق QR</button>}<button className="btn" onClick={onClose}>إغلاق التاب ✕</button></div>
      {!isNew && <div className="tabs"><button className={'tab' + (tab === 'details' ? ' on' : '')} onClick={() => setTab('details')}>التفاصيل</button><button className={'tab' + (tab === 'pay' ? ' on' : '')} onClick={() => setTab('pay')}>الدفع</button></div>}
      {tab === 'details' && <>
        <label className="chk" style={{ marginBottom: 12 }}><input type="checkbox" checked={!!f.is_sample} onChange={(e) => setF({ ...f, is_sample: e.target.checked })} /><span><b>سامبل</b> — من غير عميل وبسعر صفر، بيخصم من المخزون بس ومش بيدخل المبيعات</span></label>
        <div className="form">
          <CustomerPicker f={f} setF={setF} />
          <Field label={f.is_sample ? 'اسم المستلم / الجهة (اختياري)' : 'اسم العميل'} req={!f.is_sample}><input value={f.customer_name} onChange={set('customer_name')} /></Field>
          <Field label="الشركة"><input value={f.company || ''} onChange={set('company')} /></Field>
          <Field label="رقم العميل"><input dir="ltr" value={f.customer_phone || ''} onChange={set('customer_phone')} /></Field>
          <Field label="اسم المستلم"><input value={f.receiver_name || ''} onChange={set('receiver_name')} /></Field>
          <Field label="رقم المستلم"><input dir="ltr" value={f.receiver_phone || ''} onChange={set('receiver_phone')} /></Field>
          <Field label="تاريخ التسليم" req><input type="date" value={f.delivery_date} onChange={set('delivery_date')} /></Field>
          <Field label="ميعاد التسليم"><input type="time" value={timeOnly(f.delivery_time)} onChange={set('delivery_time')} /></Field>
          <Field label="العنوان" full><input value={f.address || ''} onChange={set('address')} /></Field>
          <Field label="لينك الموقع (اختياري)" full><input dir="ltr" value={f.map_link || ''} onChange={set('map_link')} placeholder="https://maps.app.goo.gl/…" />
            <span className={qrKind(f) === 'pin' ? 'ok-t' : 'warn-t'} style={{ fontSize: 12 }}>{qrKind(f) === 'pin' ? '✓ الـQR هيفتح الموقع المثبّت بالظبط' : qrKind(f) === 'search' ? '⚠ من غير لينك: الـQR هيبحث بالعنوان بس (أقل دقة). الصق لينك Google Maps (Share ← Copy link) عشان السواق يوصل بالظبط.' : 'اكتب العنوان أو الصق لينك الموقع عشان يتعمل QR للسواق.'}</span></Field>
        </div>
        <h3 style={{ margin: '18px 0 8px' }}>البوكسات</h3>
        <div className="tw"><table><thead><tr><th>النوع</th><th>العدد</th><th>سعر البوكس</th><th className="num">الإجمالي</th><th /></tr></thead><tbody>
          {items.map((it, idx) => (
            <tr key={idx}>
              <td><select value={it.box_id || ''} onChange={(e) => pickBox(idx, e.target.value)}>{boxes.concat(data.boxes.filter((b) => !b.active && b.id === it.box_id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
              <td style={{ width: 90 }}><input type="number" min="1" value={it.qty} onChange={(e) => setItem(idx, { qty: e.target.value })} /></td>
              <td style={{ width: 110 }}><input type="number" min="0" step="0.5" value={it.unit_price} onChange={(e) => setItem(idx, { unit_price: e.target.value })} /></td>
              <td className="num">{money((Number(it.qty) || 0) * (Number(it.unit_price) || 0))}</td>
              <td>{items.length > 1 && <button className="btn sm bad ghost" onClick={() => setItems(items.filter((_, i) => i !== idx))}>✕</button>}</td>
            </tr>
          ))}
        </tbody></table></div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm" onClick={() => setItems([...items, { box_id: boxes[0]?.id, box_name: boxes[0]?.name, qty: 10, unit_price: boxes[0]?.price || 0 }])}>+ بوكس تاني</button>
          <span className="muted small">باقة سريعة (على أول بوكس):</span>
          {(settings.packages || DEFAULT_PACKAGES).map((k) => <button key={k.people} type="button" className="btn sm" onClick={() => setItems(items.map((it, i) => i === 0 ? { ...it, qty: k.people, unit_price: Math.round((k.price / k.people) * 100) / 100 } : it))}>{k.people} موظف · {money(k.price)}</button>)}
        </div>
        <div className="form" style={{ marginTop: 18 }}>
          <Field label="نوع الخصم">
            <div className="tabs">
              <button type="button" className={'tab' + (discMode === 'amount' ? ' on' : '')} onClick={() => setDiscMode('amount')}>قيمة ({settings.currency || 'درهم'})</button>
              <button type="button" className={'tab' + (discMode === 'pct' ? ' on' : '')} onClick={() => setDiscMode('pct')}>نسبة %</button>
            </div>
          </Field>
          {discMode === 'amount'
            ? <Field label="خصم على الأوردر (درهم)"><input type="number" min="0" step="0.5" value={f.discount} onChange={set('discount')} /></Field>
            : <Field label="نسبة الخصم %"><input type="number" min="0" max="100" value={discPct} onChange={(e) => { setDiscPct(e.target.value); setF({ ...f, discount: Math.round(subtotal * (Number(e.target.value) || 0)) / 100 }); }} /></Field>}
          <Field label="اتلقّى الأوردر من"><select value={f.channel || ''} onChange={set('channel')}>{['واتساب', 'مكالمة', 'إيميل', 'حضوري', 'أخرى'].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="العميل عرفنا منين (تراكينج)"><select value={f.source || ''} onChange={set('source')}>{(settings.source_options || []).map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="الأوردر باسم مين" req><select value={f.attributed_to || ''} onChange={set('attributed_to')}>{(settings.attribution_options || []).map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="ملاحظات" full><textarea value={f.notes || ''} onChange={set('notes')} placeholder="حساسية، تغيير في المحتوى، تعليمات تسليم…" /></Field>
        </div>
        {isNew && !f.is_sample && <>
          <h3 style={{ margin: '18px 0 8px' }}>الدفع</h3>
          <div className="tabs">{[['cash', 'كاش'], ['transfer', 'تحويل'], ['cheque', 'شيك']].map(([k, l]) => <button key={k} className={'tab' + (f.payment_method === k ? ' on' : '')} onClick={() => setF({ ...f, payment_method: k })}>{l}</button>)}</div>
          {f.payment_method === 'transfer' && <div className="form"><Field label="رقم التحويل"><input value={payRef.reference} onChange={(e) => setPayRef({ ...payRef, reference: e.target.value })} /></Field></div>}
          {f.payment_method === 'cheque' && <div className="form"><ChequeFields value={payRef} onChange={setPayRef} /></div>}
          <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={deferred} onChange={(e) => setDeferred(e.target.checked)} /><span>آجل — يدفع جزء دلوقتي والباقي بعدين (كاش آجل / تحويل آجل / شيك آجل)</span></label>
          {deferred && <div className="form">
            <Field label="نسبة المدفوع مقدّمًا %"><input type="number" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} /></Field>
            <Field label="ميعاد دفع الباقي" req><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
            <div className="small muted" style={{ alignSelf: 'end' }}>مقدّم: <b>{money(Math.round(total * (Number(pct) || 0)) / 100)}</b> · باقي: <b>{money(total - Math.round(total * (Number(pct) || 0)) / 100)}</b> يوم {dateShort(dueDate)} — هيجيلك تنبيه</div>
          </div>}
        </>}
        <div className="row" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <div><span className="muted small">الإجمالي</span> <b style={{ fontSize: 22 }}>{money(total)}</b> <span className="muted small">{settings.currency || 'درهم'}</span>{Number(f.discount) > 0 && <span className="muted small"> (بعد خصم {money(f.discount)})</span>}</div>
          <span className="sp" />
          {!isNew && order.status !== 'cancelled' && <button className="btn bad" onClick={cancel}>إلغاء الأوردر</button>}
          {!isNew && <button className="btn bad" onClick={remove}>مسح</button>}
          <button className="btn pri lg" onClick={save}>{isNew ? 'حفظ الأوردر' : 'حفظ التعديلات'}</button>
        </div>
        {isNew && <p className="muted small" style={{ marginTop: 8 }}>الأوردر هيتسجّل باسم: {f.attributed_to} · اتعمل بواسطة {user.full_name}</p>}
      </>}
      {tab === 'pay' && <PayPanel order={order} />}
      {lbl && order && <LabelsModal orders={[{ ...order, ...f, order_items: items }]} onClose={() => setLbl(false)} />}
    </div>
  );
}

function PayPanel({ order }) {
  const { data, act } = useApp();
  const pays = data.payments.filter((p) => p.order_id === order.id).sort((a, b) => a.paid_at.localeCompare(b.paid_at));
  const dues = data.dues.filter((d) => d.order_id === order.id).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const paid = paidOf(data, order.id); const left = Math.max(order.total - paid, 0);
  const [p, setP] = useState({ amount: left || '', method: 'cash', reference: '', cheque_type: '', cheque_due_date: '' });
  const [d, setD] = useState({ amount: left || '', due_date: addDays(iso(), 7) });
  const addPay = () => act(async () => {
    const amt = Number(p.amount); if (!(amt > 0)) throw new Error('اكتب المبلغ');
    await api.saveRow('payments', { order_id: order.id, amount: amt, method: p.method, reference: p.reference, cheque_type: p.method === 'cheque' ? (p.cheque_type || 'cpc') : null, cheque_due_date: p.method === 'cheque' && p.cheque_type === 'pdc' ? p.cheque_due_date : null, paid_at: iso() });
    // لو فيه مستحق مفتوح بنفس المبلغ أو أقل، نقفله تلقائيًا
    let rest = amt; for (const x of dues.filter((x) => !x.paid)) { if (rest + 0.01 >= x.amount) { rest -= x.amount; await api.saveRow('dues', { id: x.id, paid: true, paid_at: iso() }); } }
    setP({ ...p, amount: '', reference: '', cheque_type: '', cheque_due_date: '' });
  }, 'الدفعة اتسجلت ✓');
  return (
    <>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi"><small>إجمالي الأوردر</small><b>{money(order.total)}</b></div>
        <div className="kpi"><small>المدفوع</small><b className="ok-t">{money(paid)}</b></div>
        <div className="kpi"><small>الباقي</small><b className={left > 0 ? 'bad-t' : ''}>{money(left)}</b></div>
      </div>
      <h3>الدفعات</h3>
      {pays.length === 0 ? <p className="muted small">لسه مفيش دفعات</p> : <table><tbody>{pays.map((x) => <tr key={x.id}><td>{dateShort(x.paid_at)}</td><td>{PAY[x.method]}{x.method === 'cheque' && <div className="muted small">{x.cheque_type === 'pdc' ? `آجل · ${x.cheque_due_date ? dateShort(x.cheque_due_date) : ''}` : 'فوري'}{x.deposited && ' · اتودع'}</div>}</td><td className="muted small">{x.reference || x.notes}</td><td className="num b">{money(x.amount)}</td><td><div className="row" style={{ justifyContent: 'flex-end' }}>{x.method === 'cheque' && !x.deposited && <button className="btn sm" onClick={() => act(() => api.saveRow('payments', { id: x.id, deposited: true, deposited_at: iso() }).then(() => printChequeDeposit({ who: `أوردر #${order.order_no}`, amount: x.amount, reference: x.reference, chequeType: x.cheque_type, dueDate: x.cheque_due_date, paidAt: x.paid_at })), 'اتسجّل الإيداع ✓')}>تسجيل إيداع</button>}<button className="btn sm ghost bad" onClick={() => confirm('تمسح الدفعة؟') && act(() => api.deleteRow('payments', x.id))}>✕</button></div></td></tr>)}</tbody></table>}
      <div className="form" style={{ marginTop: 10 }}>
        <Field label="مبلغ"><input type="number" value={p.amount} onChange={(e) => setP({ ...p, amount: e.target.value })} /></Field>
        <Field label="الطريقة"><select value={p.method} onChange={(e) => setP({ ...p, method: e.target.value })}><option value="cash">كاش</option><option value="transfer">تحويل</option><option value="cheque">شيك</option><option value="card">كارت</option></select></Field>
        {p.method === 'transfer' && <Field label="رقم التحويل"><input value={p.reference} onChange={(e) => setP({ ...p, reference: e.target.value })} /></Field>}
        {p.method === 'cheque' && <ChequeFields value={p} onChange={setP} />}
        <div style={{ alignSelf: 'end' }}><button className="btn pri" onClick={addPay}>+ سجّل دفعة</button></div>
      </div>
      <h3 style={{ marginTop: 22 }}>المستحقات (ميعاد الدفع)</h3>
      {dues.length === 0 ? <p className="muted small">مفيش مستحقات</p> : <table><tbody>{dues.map((x) => <tr key={x.id}>
        <td><input type="date" value={x.due_date} disabled={x.paid} onChange={(e) => act(() => api.saveRow('dues', { id: x.id, due_date: e.target.value }))} style={{ width: 150 }} /></td>
        <td className="num b">{money(x.amount)}</td><td>{x.paid ? <Badge kind="ok">اتدفع</Badge> : <Badge kind="warn">مستني</Badge>}</td>
        <td><button className="btn sm ghost bad" onClick={() => confirm('تمسح المستحق؟') && act(() => api.deleteRow('dues', x.id))}>✕</button></td></tr>)}</tbody></table>}
      <div className="form" style={{ marginTop: 10 }}>
        <Field label="مبلغ"><input type="number" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} /></Field>
        <Field label="ميعاد الدفع"><input type="date" value={d.due_date} onChange={(e) => setD({ ...d, due_date: e.target.value })} /></Field>
        <div style={{ alignSelf: 'end' }}><button className="btn" onClick={() => act(async () => { if (!(Number(d.amount) > 0)) throw new Error('اكتب المبلغ'); await api.saveRow('dues', { order_id: order.id, amount: Number(d.amount), due_date: d.due_date, paid: false }); }, 'اتضاف ✓')}>+ ميعاد دفع</button></div>
      </div>
    </>
  );
}

export default function Orders() {
  const { data, openOrder, newOrder, readOnly, t } = useApp();
  const [q, setQ] = useState(''); const [st, setSt] = useState('all'); const [scope, setScope] = useState('upcoming');
  const today = iso();
  const rows = useMemo(() => data.orders.filter((o) => {
    if (scope === 'upcoming' && o.delivery_date < today) return false;
    if (scope === 'past' && o.delivery_date >= today) return false;
    if (st !== 'all' && o.status !== st) return false;
    const s = q.trim(); if (s && !`${o.customer_name} ${o.company} ${o.order_no} ${o.receiver_name}`.includes(s)) return false;
    return true;
  }).sort((a, b) => scope === 'past' ? b.delivery_date.localeCompare(a.delivery_date) : a.delivery_date.localeCompare(b.delivery_date) || (a.delivery_time || '').localeCompare(b.delivery_time || '')), [data, q, st, scope, today]);
  return (
    <>
      <div className="top"><h1>{t('الأوردرات')}</h1><span className="sp" />{!readOnly && <button className="btn pri lg" onClick={newOrder}>{t('+ أوردر جديد')}</button>}</div>
      <div className="row" style={{ marginBottom: 14 }}>
        <div className="tabs" style={{ margin: 0 }}>{[['upcoming', 'القادمة'], ['past', 'السابقة'], ['all', 'الكل']].map(([k, l]) => <button key={k} className={'tab' + (scope === k ? ' on' : '')} onClick={() => setScope(k)}>{t(l)}</button>)}</div>
        <select value={st} onChange={(e) => setSt(e.target.value)} style={{ width: 150 }}><option value="all">{t('كل الحالات')}</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
        <input placeholder={t('بحث بالاسم / الشركة / الرقم')} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 280 }} />
      </div>
      <div className="card tw">
        {rows.length === 0 ? <Empty>{t('مفيش أوردرات')}</Empty> : <table><thead><tr><th>{t('#')}</th><th>{t('التسليم')}</th><th>{t('العميل')}</th><th className="num">{t('بوكسات')}</th><th className="num">{t('الإجمالي')}</th><th>{t('الدفع')}</th><th>{t('باسم')}</th><th>{t('الحالة')}</th></tr></thead><tbody>
          {rows.map((o) => { const paid = paidOf(data, o.id); const pk = o.is_sample ? ['سامبل', 'gray'] : paid >= o.total - 0.01 ? ['مدفوع', 'ok'] : paid > 0 ? ['جزئي', 'warn'] : ['غير مدفوع', 'bad']; return (
            <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => openOrder(o.id)}>
              <td className="muted">{o.order_no}</td><td>{dateShort(o.delivery_date)} <span className="muted small">{timeOnly(o.delivery_time)}</span></td>
              <td><b>{o.company || o.customer_name}</b>{o.company && <div className="muted small">{o.customer_name}</div>}</td>
              <td className="num">{boxCount(o)}</td><td className="num b">{money(o.total)}</td><td><Badge kind={pk[1]}>{t(pk[0])}</Badge></td>
              <td className="small">{o.attributed_to}</td><td><Badge kind={o.status === 'delivered' ? 'ok' : o.status === 'cancelled' ? 'gray' : ''}>{t(STATUS[o.status])}</Badge></td>
            </tr>); })}
        </tbody></table>}
      </div>
    </>
  );
}
