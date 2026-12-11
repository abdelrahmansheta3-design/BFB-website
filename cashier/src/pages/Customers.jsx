import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { PAY, addDays, customerStats, dateShort, iso, money, paidOf, STATUS, timeOnly } from '../lib/util.js';
import { exportPdf, exportXlsx, printChequeDeposit } from '../lib/exporter.js';
import { Badge, ChequeFields, Empty, Field, Modal } from '../ui.jsx';

export function CustomerForm({ c, preset, onClose, onSaved }) {
  const { act, t } = useApp();
  const [f, setF] = useState(c || { name: '', company: '', title: '', phone: '', email: '', address: '', notes: '', credit_limit: '', active: true, ...preset });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.name.trim()) return act(async () => { throw new Error(t('اكتب اسم العميل')); });
    const { created_at, ...row } = f;
    const r = await act(() => api.saveRow('customers', { ...row, credit_limit: row.credit_limit === '' || row.credit_limit == null ? null : Number(row.credit_limit) }), t('اتحفظ ✓'));
    if (r) { onSaved?.(r); onClose(); }
  };
  return (
    <Modal title={c ? t('تعديل عميل') : t('عميل جديد')} onClose={onClose}>
      <div className="form">
        <Field label={t('اسم العميل')} req><input value={f.name} autoFocus onChange={set('name')} /></Field>
        <Field label={t('المسمى الوظيفي')}><input value={f.title || ''} onChange={set('title')} placeholder={t('مثال: مدير مشتريات')} /></Field>
        <Field label={t('الشركة')}><input value={f.company || ''} onChange={set('company')} /></Field>
        <Field label={t('التليفون')}><input dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label={t('الإيميل')}><input dir="ltr" type="email" value={f.email || ''} onChange={set('email')} /></Field>
        <Field label={t('حد الكريديت (درهم) — اختياري')}><input type="number" min="0" value={f.credit_limit ?? ''} onChange={set('credit_limit')} /></Field>
        <Field label={t('العنوان')} full><input value={f.address || ''} onChange={set('address')} /></Field>
        <Field label={t('ملاحظات')} full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
        <Field label={t('الحالة')}><select value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">{t('شغّال')}</option><option value="0">{t('متوقف')}</option></select></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={save}>{t('حفظ')}</button></div>
    </Modal>
  );
}

// تحصيل من عميل: بنوزّع المبلغ على أقدم أوردراته اللي عليها باقي
function CollectModal({ c, orders, onClose }) {
  const { data, act, t } = useApp();
  const open = orders.map((o) => ({ o, rem: Math.max(Number(o.total) - paidOf(data, o.id), 0) })).filter((x) => x.rem > 0.004).sort((a, b) => a.o.delivery_date.localeCompare(b.o.delivery_date));
  const total = open.reduce((s, x) => s + x.rem, 0);
  const [amount, setAmount] = useState(String(Math.round(total * 100) / 100)); const [method, setMethod] = useState('transfer'); const [ref, setRef] = useState(''); const [cheque, setCheque] = useState({ cheque_type: '', cheque_due_date: '' });
  const amt = Number(amount) || 0;
  const go = async () => {
    const ok = await act(async () => {
      if (!(amt > 0)) throw new Error(t('اكتب المبلغ')); if (amt > total + 0.005) throw new Error(`${t('المبلغ أكبر من المتبقي')} (${money(total)})`);
      let rest = amt;
      for (const { o, rem } of open) {
        if (rest <= 0.004) break; const p = Math.round(Math.min(rest, rem) * 100) / 100;
        await api.saveRow('payments', { order_id: o.id, amount: p, method, reference: ref, cheque_type: method === 'cheque' ? (cheque.cheque_type || 'cpc') : null, cheque_due_date: method === 'cheque' && cheque.cheque_type === 'pdc' ? cheque.cheque_due_date : null, paid_at: iso(), notes: 'تحصيل من حساب العميل' }); rest -= p;
        if (p + 0.004 >= rem) for (const d of data.dues.filter((x) => x.order_id === o.id && !x.paid)) await api.saveRow('dues', { id: d.id, paid: true, paid_at: iso() });
      }
    }, t('اتسجّل التحصيل ✓')); if (ok) onClose();
  };
  return (
    <Modal title={`${t('تحصيل من')} ${c.company || c.name}`} onClose={onClose}>
      <p className="muted" style={{ marginBottom: 10 }}>{t('المتبقي على العميل')}: <b className="bad-t">{money(total)}</b> {t('درهم على')} {open.length} {t('أوردر — بيتوزّع على الأقدم الأول.')}</p>
      <div className="form">
        <Field label={t('المبلغ المحصّل')} req><input type="number" autoFocus min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontSize: 20, fontWeight: 700 }} /></Field>
        <Field label={t('الطريقة')}><select value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">{t('كاش')}</option><option value="transfer">{t('تحويل')}</option><option value="cheque">{t('شيك')}</option><option value="card">{t('كارت')}</option></select></Field>
        {method === 'transfer' && <Field label={t('رقم التحويل')}><input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>}
        {method === 'cheque' && <ChequeFields value={{ reference: ref, ...cheque }} onChange={(v) => { setRef(v.reference); setCheque({ cheque_type: v.cheque_type, cheque_due_date: v.cheque_due_date }); }} />}
      </div>
      <div className="row" style={{ marginTop: 12 }}><button className="btn sm" onClick={() => setAmount(String(Math.round(total * 100) / 100))}>{t('الباقي كله')}</button><span className="muted small">{t('هيتبقى')} {money(Math.max(total - amt, 0))}</span><span className="sp" /><button className="btn pri lg" onClick={go}>{t('تأكيد التحصيل')}</button></div>
    </Modal>
  );
}

function CustomerAccount({ c, onBack, onEdit }) {
  const { data, openOrder, readOnly, act, t } = useApp(); const [collect, setCollect] = useState(false);
  const st = customerStats(data, c); const today = iso();
  const pays = data.payments.filter((p) => st.orders.some((o) => o.id === p.order_id)).sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  const over = c.credit_limit != null && c.credit_limit !== '' && st.remaining > Number(c.credit_limit);
  const rows = () => [[t('#'), t('التسليم'), t('الحالة'), t('بوكسات'), t('الإجمالي'), t('المدفوع'), t('المتبقي')], ...st.orders.map((o) => [o.order_no, o.delivery_date, t(STATUS[o.status]), o.order_items.reduce((s, i) => s + i.qty, 0), Number(o.total), paidOf(data, o.id), Math.max(Number(o.total) - paidOf(data, o.id), 0)]), ['', '', '', '', st.billed, st.paid, st.remaining]];
  const payRows = () => [[t('التاريخ'), t('المبلغ'), t('الطريقة'), t('ملاحظة')], ...pays.map((p) => [p.paid_at, Number(p.amount), t(PAY[p.method]) || p.method, p.reference || p.notes || ''])];
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn sm" onClick={onBack}>{t('← كل العملاء')}</button><h2 style={{ fontSize: 20 }}>{c.company || c.name}</h2>{c.company && <span className="muted">{c.name}{c.title ? ` · ${c.title}` : ''}</span>}{c.phone && <a href={'tel:' + c.phone} dir="ltr" className="small">{c.phone}</a>}<span className="sp" />
        <button className="btn" onClick={() => exportXlsx(`حساب-${c.company || c.name}`, [{ name: t('كشف الحساب'), rows: rows(), widths: [8, 12, 12, 10, 12, 12, 12], boldRows: [st.orders.length + 1] }, { name: t('الدفعات'), rows: payRows(), widths: [12, 12, 12, 24] }])}>Excel ⬇</button>
        <button className="btn" onClick={() => exportPdf(`${t('كشف حساب')}: ${c.company || c.name}`, [c.name, c.title, c.phone].filter(Boolean).join(' · '), [{ summary: [[t('إجمالي المطلوب'), money(st.billed)], [t('المحصّل'), money(st.paid)], [t('المتبقي'), money(st.remaining), st.remaining ? 'bad' : 'good']] }, { title: t('الأوردرات'), rows: rows(), boldRows: [st.orders.length] }, { title: t('الدفعات'), rows: payRows() }])}>PDF ⬇</button>
        {!readOnly && <button className="btn" onClick={() => onEdit(c)}>{t('تعديل العميل')}</button>}</div>
      {over && <div className="banner bad">⚠️ {t('المتبقي')} ({money(st.remaining)}) {t('أكتر من حد الكريديت')} ({money(c.credit_limit)})</div>}
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi"><small>{t('إجمالي المطلوب')} ({st.orders.length} {t('أوردر')} · {st.boxes} {t('بوكس')})</small><b>{money(st.billed)}</b></div><div className="kpi"><small>{t('المحصّل')}</small><b className="ok-t">{money(st.paid)}</b></div>
        <div className={'kpi' + (st.remaining ? ' hl' : '')}><small>{t('المتبقي على العميل')}</small><b>{money(st.remaining)}</b>{st.remaining > 0 && !readOnly && <div><button className="btn sm" style={{ marginTop: 6 }} onClick={() => setCollect(true)}>{t('سجّل تحصيل')}</button></div>}</div>
      </div>
      <div className="card tw"><h3>{t('الأوردرات')}</h3>{st.orders.length === 0 ? <Empty>{t('مفيش أوردرات')}</Empty> : <table><thead><tr><th>{t('#')}</th><th>{t('التسليم')}</th><th>{t('الحالة')}</th><th className="num">{t('الإجمالي')}</th><th className="num">{t('المدفوع')}</th><th className="num">{t('المتبقي')}</th><th>{t('الدفع')}</th></tr></thead><tbody>
        {[...st.orders].sort((a, b) => b.delivery_date.localeCompare(a.delivery_date)).map((o) => { const pd = paidOf(data, o.id); const rem = Math.max(Number(o.total) - pd, 0); const due = data.dues.filter((d) => d.order_id === o.id && !d.paid).map((d) => d.due_date).sort()[0];
          return <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => openOrder(o.id)}><td className="muted">{o.order_no}</td><td>{dateShort(o.delivery_date)} <span className="muted small">{timeOnly(o.delivery_time)}</span></td><td><Badge kind={o.status === 'delivered' ? 'ok' : ''}>{t(STATUS[o.status])}</Badge></td><td className="num">{money(o.total)}</td><td className="num ok-t">{money(pd)}</td><td className={'num b ' + (rem ? 'bad-t' : '')}>{money(rem)}</td>
            <td>{rem <= 0.004 ? <Badge kind="ok">{t('مدفوع')}</Badge> : o.payment_method === 'credit' || due ? <Badge kind={due && due < today ? 'bad' : 'warn'}>{t('كريديت')}{due ? ` · ${dateShort(due)}` : ''}</Badge> : <Badge kind="bad">{t('غير مدفوع')}</Badge>}</td></tr>; })}
      </tbody></table>}</div>
      {pays.length > 0 && <div className="card tw"><h3>{t('الدفعات')}</h3><table><tbody>{pays.map((p) => <tr key={p.id}><td className="small">{dateShort(p.paid_at)}</td><td>{t(PAY[p.method]) || p.method}{p.method === 'cheque' && <div className="muted small">{p.cheque_type === 'pdc' ? `${t('آجل')}${p.cheque_due_date ? ` · ${dateShort(p.cheque_due_date)}` : ''}` : t('فوري')}{p.deposited && ` · ${t('اتودع')}`}</div>}</td><td className="muted small">{p.reference || p.notes}</td><td className="num b">{money(p.amount)}</td><td>{p.method === 'cheque' && !p.deposited && !readOnly && <button className="btn sm" onClick={() => act(() => api.saveRow('payments', { id: p.id, deposited: true, deposited_at: iso() }).then(() => printChequeDeposit({ who: c.company || c.name, amount: p.amount, reference: p.reference, chequeType: p.cheque_type, dueDate: p.cheque_due_date, paidAt: p.paid_at })), t('اتسجّل الإيداع ✓'))}>{t('تسجيل إيداع')}</button>}</td></tr>)}</tbody></table></div>}
      {c.notes && <div className="note" style={{ marginTop: 12 }}>📝 {c.notes}</div>}
      {collect && <CollectModal c={c} orders={st.orders} onClose={() => setCollect(false)} />}
    </>
  );
}

export default function Customers() {
  const { data, readOnly, t } = useApp();
  const [q, setQ] = useState(''); const [acc, setAcc] = useState(null); const [form, setForm] = useState(undefined); const [onlyDebt, setOnlyDebt] = useState(false); const [onlyInactive, setOnlyInactive] = useState(false);
  const today = iso();
  const isInactive = (st) => st.orders.length > 0 && st.last && today > addDays(st.last, 30);
  const rows = useMemo(() => data.customers.map((c) => ({ c, st: customerStats(data, c) })).filter(({ c, st }) => (!q.trim() || `${c.name} ${c.company || ''} ${c.phone || ''} ${c.title || ''}`.includes(q.trim())) && (!onlyDebt || st.remaining > 0) && (!onlyInactive || isInactive(st))).sort((a, b) => b.st.remaining - a.st.remaining || b.st.sales - a.st.sales), [data, q, onlyDebt, onlyInactive]);
  const tot = rows.reduce((s, { st }) => ({ sales: s.sales + st.sales, rem: s.rem + st.remaining }), { sales: 0, rem: 0 });
  const cur = acc && data.customers.find((x) => x.id === acc);
  const table = () => [[t('العميل'), t('الشركة'), t('المسمى'), t('التليفون'), t('الإيميل'), t('أوردرات'), t('مبيعات مسلّمة'), t('المطلوب'), t('المحصّل'), t('المتبقي')], ...rows.map(({ c, st }) => [c.name, c.company || '', c.title || '', c.phone || '', c.email || '', st.orders.length, st.sales, st.billed, st.paid, st.remaining])];
  return (
    <>
      <div className="top"><h1>{t('العملاء')}</h1><span className="sp" />
        {!cur && <><button className="btn" onClick={() => exportXlsx(t('العملاء'), [{ name: t('العملاء'), rows: table(), widths: [20, 22, 18, 14, 22, 10, 14, 12, 12, 12] }])}>Excel ⬇</button><button className="btn" onClick={() => exportPdf(t('حسابات العملاء'), `${rows.length} ${t('عميل')}`, [{ summary: [[t('مبيعات مسلّمة'), money(tot.sales)], [t('المتبقي عند العملاء'), money(tot.rem), tot.rem ? 'bad' : 'good'], [t('عدد العملاء'), rows.length]], rows: table() }])}>PDF ⬇</button></>}
        {!readOnly && <button className="btn pri" onClick={() => setForm(null)}>{t('+ عميل')}</button>}</div>
      {cur ? <CustomerAccount c={cur} onBack={() => setAcc(null)} onEdit={setForm} /> : <>
        <div className="grid g3" style={{ marginBottom: 14 }}>
          <div className="kpi"><small>{t('عدد العملاء')}</small><b>{rows.length}</b></div><div className="kpi"><small>{t('مبيعات مسلّمة')}</small><b>{money(tot.sales)}</b></div>
          <div className={'kpi' + (tot.rem ? ' hl' : '')}><small>{t('المتبقي عند العملاء')}</small><b>{money(tot.rem)}</b></div>
        </div>
        <div className="row" style={{ marginBottom: 12 }}><input placeholder={t('🔍 اسم / شركة / تليفون / مسمى')} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 340 }} /><label className="chk"><input type="checkbox" checked={onlyDebt} onChange={(e) => setOnlyDebt(e.target.checked)} /><span>{t('عليهم باقي بس')}</span></label><label className="chk"><input type="checkbox" checked={onlyInactive} onChange={(e) => setOnlyInactive(e.target.checked)} /><span>{t('عملاء غير نشطين من شهر')}</span></label></div>
        <div className="card tw">{rows.length === 0 ? <Empty>{t('مفيش عملاء')}</Empty> : <table><thead><tr><th>{t('العميل')}</th><th>{t('التليفون')}</th><th className="num">{t('أوردرات')}</th><th className="num">{t('مبيعات مسلّمة')}</th><th className="num">{t('المتبقي')}</th><th>{t('آخر أوردر')}</th><th /></tr></thead><tbody>
          {rows.map(({ c, st }) => { const over = c.credit_limit != null && c.credit_limit !== '' && st.remaining > Number(c.credit_limit); return (
            <tr key={c.id} style={{ opacity: c.active ? 1 : .5, cursor: 'pointer' }} onClick={() => setAcc(c.id)}>
              <td><b>{c.company || c.name}</b><div className="muted small">{c.company ? c.name : ''}{c.title ? ` · ${c.title}` : ''}</div>{st.orders.length === 0 ? <Badge kind="ok">{t('جديد')}</Badge> : isInactive(st) && <Badge kind="warn">{t('غير نشط من شهر')}</Badge>}</td>
              <td dir="ltr" style={{ textAlign: 'start' }} className="small">{c.phone}</td><td className="num">{st.orders.length}</td><td className="num">{money(st.sales)}</td>
              <td className={'num b ' + (st.remaining ? 'bad-t' : '')}>{money(st.remaining)} {over && <Badge kind="red">{t('فوق الحد')}</Badge>}</td><td className="small">{st.last && dateShort(st.last)}</td>
              <td onClick={(e) => e.stopPropagation()}>{!readOnly && <button className="btn sm" onClick={() => setForm(c)}>{t('تعديل')}</button>}</td></tr>); })}
        </tbody></table>}</div></>}
      {form !== undefined && <CustomerForm c={form} onClose={() => setForm(undefined)} />}
    </>
  );
}
