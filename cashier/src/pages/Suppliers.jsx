import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { PAY_EXP, SUPPLIER_KINDS, addDays, dateShort, fmtQty, iso, money, unitOptions } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

const METHODS = ['cash', 'transfer', 'cheque', 'card'];

export const dueBadge = (e, today, days, t = (s) => s) => {
  if (e.paid || !e.due_date) return null;
  if (e.due_date < today) return <Badge kind="bad">{t('متأخر')} · {dateShort(e.due_date)}</Badge>;
  if (e.due_date === today) return <Badge kind="red">{t('ادفع النهاردة')}</Badge>;
  if (e.due_date <= addDays(today, days)) return <Badge kind="warn">{t('خلال')} {Math.round((new Date(e.due_date) - new Date(today)) / 864e5)} {t('يوم')}</Badge>;
  return <Badge kind="gray">{dateShort(e.due_date)}</Badge>;
};
export const matLabel = (data, x, t = (s) => s) => { const m = data.materials.find((y) => y.id === x.material_id); return m ? `${m.name} · ${fmtQty(x.qty, m.unit, t)}` : ''; };

// ---------- دفع (مصروف واحد أو كل مستحقات مورد) ----------
export function PayModal({ list, title, onClose }) {
  const { act, t } = useApp();
  const total = list.reduce((s, x) => s + x.remaining, 0);
  const [amount, setAmount] = useState(String(Math.round(total * 100) / 100)); const [method, setMethod] = useState('transfer'); const [note, setNote] = useState(''); const [date, setDate] = useState(iso());
  const amt = Number(amount) || 0;
  const pay = () => act(async () => {
    if (!(amt > 0)) throw new Error(t('اكتب المبلغ')); if (amt > total + 0.005) throw new Error(`${t('المبلغ أكبر من المتبقي')} (${money(total)})`);
    let rest = amt;
    for (const x of [...list].sort((a, b) => (a.due_date || a.expense_date).localeCompare(b.due_date || b.expense_date))) { if (rest <= 0.004) break; const p = Math.min(rest, x.remaining); await api.payExpense(x.id, Math.round(p * 100) / 100, method, note, date); rest -= p; }
  }, t('اتسجّل الدفع ✓')).then((ok) => ok && onClose());
  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted" style={{ marginBottom: 10 }}>{t('المتبقي')}: <b className="bad-t">{money(total)}</b> {t('درهم')}</p>
      <div className="form">
        <Field label={t('المبلغ اللي هتدفعه')} req><input type="number" autoFocus min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontSize: 20, fontWeight: 700 }} /></Field>
        <Field label={t('الطريقة')}><select value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{t(PAY_EXP[m])}</option>)}</select></Field>
        <Field label={t('التاريخ')}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t('ملاحظة')}><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <div className="row" style={{ marginTop: 12 }}><button className="btn sm" onClick={() => setAmount(String(Math.round(total * 100) / 100))}>{t('الباقي كله')}</button><span className="muted small">{t('بعد الدفع هيتبقى')} {money(Math.max(total - amt, 0))}</span><span className="sp" /><button className="btn pri lg" onClick={pay}>{t('تأكيد الدفع')}</button></div>
    </Modal>
  );
}

export function SupplierForm({ s, onClose, onSaved }) {
  const { act, data, t } = useApp(); const [f, setF] = useState(s || { name: '', kind: '', phone: '', email: '', address: '', notes: '', active: true });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const kinds = [...new Set([...SUPPLIER_KINDS, ...data.suppliers.map((x) => x.kind).filter(Boolean)])];
  return (
    <Modal title={s ? t('تعديل مورد') : t('مورد جديد')} onClose={onClose}>
      <div className="form">
        <Field label={t('اسم المورد')} req full><input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label={t('بيورّد إيه؟ (النوع — اكتب أي حاجة)')}><input list="sup-kinds" value={f.kind || ''} onChange={set('kind')} placeholder={t('فاكهة، لحوم، علب، صيانة…')} /><datalist id="sup-kinds">{kinds.map((k) => <option key={k} value={k} />)}</datalist></Field>
        <Field label={t('رقم التليفون')}><input dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label={t('الإيميل')}><input dir="ltr" type="email" value={f.email || ''} onChange={set('email')} /></Field>
        <Field label={t('العنوان')}><input value={f.address || ''} onChange={set('address')} /></Field>
        <Field label={t('ملاحظات')} full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
        <Field label={t('الحالة')}><select value={f.active ? '1' : '0'} onChange={(ev) => setF({ ...f, active: ev.target.value === '1' })}><option value="1">{t('شغّال')}</option><option value="0">{t('متوقف')}</option></select></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={async () => { if (!f.name.trim()) return act(async () => { throw new Error(t('اكتب الاسم')); }); const { created_at, ...row } = f; const r = await act(() => api.saveRow('suppliers', { ...row, kind: row.kind || 'أخرى' }), t('اتحفظ ✓')); if (r) { onSaved?.(r); onClose(); } }}>{t('حفظ')}</button></div>
    </Modal>
  );
}

// ---------- صنف بيورّده المورد (الوحدة نص حر) ----------
function ItemForm({ sup, it, onClose }) {
  const { data, act, t } = useApp();
  const [f, setF] = useState(it || { name: '', material_id: '', unit: 'كجم', price: '', notes: '', active: true });
  const mat = data.materials.find((m) => m.id === f.material_id);
  const units = [...new Set([...unitOptions(mat).map((u) => u.label), 'كجم', 'جم', 'لتر', 'قطعة', 'كرتونة', 'علبة', 'شوال', 'دستة', 'متر'])];
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={it ? t('تعديل صنف') : `${t('صنف جديد عند')} ${sup.name}`} onClose={onClose}>
      <div className="form">
        <Field label={t('اسم الصنف')} req full><input autoFocus value={f.name} onChange={set('name')} placeholder={t('مثال: فراولة، علب كرتون 8×8، مياه 330 مل')} /></Field>
        <Field label={t('يتباع بإيه؟ (وحدة — اكتب أي وحدة)')}><input list="item-units" value={f.unit || ''} onChange={set('unit')} /><datalist id="item-units">{units.map((u) => <option key={u} value={u} />)}</datalist></Field>
        <Field label={t('السعر لكل وحدة (درهم)')}><input type="number" min="0" step="0.01" value={f.price} onChange={set('price')} /></Field>
        <Field label={t('مربوط بصنف في المخزون (اختياري)')} full><select value={f.material_id || ''} onChange={(e) => setF({ ...f, material_id: e.target.value, name: f.name || data.materials.find((m) => m.id === e.target.value)?.name || '' })}><option value="">{t('— لا —')}</option>{data.materials.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
        <Field label={t('ملاحظات')} full><input value={f.notes || ''} onChange={set('notes')} placeholder={t('مثال: الكرتونة فيها 500 علبة')} /></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>{it && <button className="btn bad" onClick={async () => { if (confirm(t('تمسح الصنف؟')) && await act(() => api.deleteRow('supplier_items', it.id), t('اتمسح'))) onClose(); }}>{t('مسح')}</button>}<span className="sp" /><button className="btn pri lg" onClick={async () => {
        if (!f.name.trim()) return act(async () => { throw new Error(t('اكتب اسم الصنف')); });
        const { created_at, ...row } = f; if (await act(() => api.saveRow('supplier_items', { ...row, supplier_id: sup.id, material_id: row.material_id || null, price: row.price === '' ? null : Number(row.price) }), t('اتحفظ ✓'))) onClose(); }}>{t('حفظ')}</button></div>
    </Modal>
  );
}

// ---------- حساب مورد ----------
function SupplierAccount({ s, onBack, onEdit }) {
  const { data, settings, readOnly, t } = useApp(); const [pay, setPay] = useState(null); const [item, setItem] = useState(undefined);
  const today = iso(); const days = Number(settings.due_alert_days ?? 3);
  const ex = data.expenses.filter((x) => x.supplier_id === s.id).sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  const pays = data.expense_payments.filter((p) => ex.some((x) => x.id === p.expense_id)).sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  const items = data.supplier_items.filter((i) => i.supplier_id === s.id);
  const T = ex.reduce((a, x) => a + Number(x.amount), 0), P = ex.reduce((a, x) => a + x.paid_amount, 0), R = T - P;
  const open = ex.filter((x) => !x.paid);
  // مشتريات حسب الصنف (الكميات بالجرام/الكيلو… حسب وحدة الصنف)
  const byMat = useMemo(() => { const m = {}; ex.filter((x) => x.material_id && Number(x.qty) > 0).forEach((x) => { m[x.material_id] ||= { qty: 0, amt: 0, n: 0 }; m[x.material_id].qty += Number(x.qty); m[x.material_id].amt += Number(x.amount); m[x.material_id].n++; }); return Object.entries(m).map(([id, v]) => ({ mat: data.materials.find((x) => x.id === id), ...v })).filter((x) => x.mat); }, [ex, data.materials]);
  const rows = () => [[t('التاريخ'), t('البند'), t('البيان'), t('الإجمالي'), t('المدفوع'), t('المتبقي'), t('الاستحقاق')], ...ex.map((x) => [x.expense_date, x.category, x.description || matLabel(data, x, t), Number(x.amount), x.paid_amount, x.remaining, x.due_date || '']), ['', '', t('الإجمالي'), T, P, R, '']];
  const payRows = () => [[t('التاريخ'), t('المبلغ'), t('الطريقة'), t('ملاحظة')], ...pays.map((p) => [p.paid_at, Number(p.amount), t(PAY_EXP[p.method]) || p.method, p.note || ''])];
  const itemRows = () => [[t('الصنف'), t('الوحدة'), t('السعر')], ...items.map((i) => [i.name, i.unit || '', i.price == null ? '' : Number(i.price)])];
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn sm" onClick={onBack}>{t('← كل الموردين')}</button><h2 style={{ fontSize: 20 }}>{s.name}</h2><Badge kind="gray">{t(s.kind)}</Badge>{s.phone && <a href={'tel:' + s.phone} dir="ltr" className="small">{s.phone}</a>}<span className="sp" />
        <button className="btn" onClick={() => exportXlsx(`حساب-${s.name}`, [{ name: t('كشف الحساب'), rows: rows(), widths: [12, 16, 30, 12, 12, 12, 12], boldRows: [ex.length + 1] }, { name: t('الدفعات'), rows: payRows(), widths: [12, 12, 12, 24] }, { name: t('الأصناف'), rows: itemRows(), widths: [28, 12, 12] }])}>Excel ⬇</button>
        <button className="btn" onClick={() => exportPdf(`${t('كشف حساب')}: ${s.name}`, [s.kind, s.phone].filter(Boolean).join(' · '), [{ summary: [[t('إجمالي المشتريات'), money(T)], [t('المدفوع'), money(P)], [t('المتبقي'), money(R), R > 0 ? 'bad' : 'good']] }, { title: t('المشتريات'), rows: rows(), boldRows: [ex.length] }, { title: t('الدفعات'), rows: payRows() }])}>PDF ⬇</button>
        {!readOnly && <button className="btn" onClick={() => onEdit(s)}>{t('تعديل المورد')}</button>}</div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi"><small>{t('إجمالي المشتريات')}</small><b>{money(T)}</b></div><div className="kpi"><small>{t('المدفوع')}</small><b className="ok-t">{money(P)}</b></div>
        <div className={'kpi' + (R > 0 ? ' hl' : '')}><small>{t('المتبقي له')}</small><b>{money(R)}</b>{R > 0 && !readOnly && <div><button className="btn sm" style={{ marginTop: 6 }} onClick={() => setPay({ list: open, title: `${t('سداد')}: ${s.name}` })}>{t('ادفع الباقي / جزء منه')}</button></div>}</div>
      </div>
      <div className="card tw"><div className="row"><h3 style={{ margin: 0 }}>{t('بيورّد إيه (الأصناف والأسعار)')}</h3><span className="sp" />{!readOnly && <button className="btn sm pri" onClick={() => setItem(null)}>{t('+ صنف')}</button>}</div>
        {items.length === 0 ? <p className="muted small" style={{ marginTop: 8 }}>{t('ضيف الأصناف اللي بيبيعها المورد ده والوحدة (كجم، كرتونة، قطعة… أي وحدة) وسعرها.')}</p> : <table style={{ marginTop: 8 }}><thead><tr><th>{t('الصنف')}</th><th>{t('الوحدة')}</th><th className="num">{t('السعر')}</th><th>{t('المخزون')}</th><th /></tr></thead><tbody>
          {items.map((i) => <tr key={i.id} style={{ opacity: i.active ? 1 : .5 }}><td><b>{i.name}</b>{i.notes && <div className="muted small">{i.notes}</div>}</td><td>{i.unit}</td><td className="num b">{i.price == null ? '—' : money(i.price)}</td><td className="small">{data.materials.find((m) => m.id === i.material_id)?.name || '—'}</td><td>{!readOnly && <button className="btn sm" onClick={() => setItem(i)}>{t('تعديل')}</button>}</td></tr>)}</tbody></table>}</div>
      {byMat.length > 0 && <div className="card tw"><h3>{t('اللي اشتريناه منه حسب الصنف')}</h3><table><thead><tr><th>{t('الصنف')}</th><th className="num">{t('الكمية')}</th><th className="num">{t('القيمة')}</th><th className="num">{t('متوسط السعر')}</th></tr></thead><tbody>
        {byMat.map((x) => { const big = x.mat.unit !== 'pcs'; return <tr key={x.mat.id}><td>{x.mat.name}</td><td className="num b">{fmtQty(x.qty, x.mat.unit, t)}</td><td className="num">{money(x.amt)}</td><td className="num">{money((x.amt / x.qty) * (big ? 1000 : 1))} / {t(x.mat.unit === 'g' ? 'كجم' : x.mat.unit === 'ml' ? 'لتر' : 'قطعة')}</td></tr>; })}</tbody></table></div>}
      <div className="card tw"><h3>{t('المشتريات والمستحقات')}</h3>{ex.length === 0 ? <Empty>{t('مفيش مشتريات من المورد ده')}</Empty> : <table><thead><tr><th>{t('التاريخ')}</th><th>{t('البند')}</th><th>{t('البيان')}</th><th className="num">{t('الإجمالي')}</th><th className="num">{t('المدفوع')}</th><th className="num">{t('المتبقي')}</th><th>{t('الاستحقاق')}</th><th /></tr></thead><tbody>
        {ex.map((x) => <tr key={x.id}><td className="small">{dateShort(x.expense_date)}</td><td><Badge>{t(x.category)}</Badge></td><td className="small">{x.description || matLabel(data, x, t)}</td><td className="num">{money(x.amount)}</td><td className="num ok-t">{money(x.paid_amount)}</td><td className={'num b ' + (x.remaining ? 'bad-t' : '')}>{money(x.remaining)}</td><td>{dueBadge(x, today, days, t) || (x.paid ? <Badge kind="ok">{t('مدفوع')}</Badge> : '')}</td>
          <td>{!x.paid && !readOnly && <button className="btn sm ok" onClick={() => setPay({ list: [x], title: `${t('دفع')}: ${x.category}` })}>{t('ادفع')}</button>}</td></tr>)}
      </tbody></table>}</div>
      {pays.length > 0 && <div className="card tw"><h3>{t('الدفعات')}</h3><table><tbody>{pays.map((p) => <tr key={p.id}><td className="small">{dateShort(p.paid_at)}</td><td>{t(PAY_EXP[p.method]) || p.method}</td><td className="muted small">{p.note}</td><td className="num b">{money(p.amount)}</td></tr>)}</tbody></table></div>}
      {(s.email || s.address || s.notes) && <div className="note" style={{ marginTop: 12 }}>{s.email && <div dir="ltr" style={{ textAlign: 'start' }}>✉ {s.email}</div>}{s.address && <div>📍 {s.address}</div>}{s.notes && <div>📝 {s.notes}</div>}</div>}
      {pay && <PayModal {...pay} onClose={() => setPay(null)} />}
      {item !== undefined && <ItemForm sup={s} it={item} onClose={() => setItem(undefined)} />}
    </>
  );
}

export default function Suppliers() {
  const { data, settings, readOnly, t } = useApp();
  const today = iso(); const days = Number(settings.due_alert_days ?? 3);
  const [q, setQ] = useState(''); const [kind, setKind] = useState(''); const [acc, setAcc] = useState(null); const [form, setForm] = useState(undefined); const [pay, setPay] = useState(null);
  const stats = (s) => { const ex = data.expenses.filter((x) => x.supplier_id === s.id); return { ex, T: ex.reduce((a, x) => a + Number(x.amount), 0), R: ex.reduce((a, x) => a + x.remaining, 0), nd: ex.filter((x) => !x.paid && x.due_date).map((x) => x.due_date).sort()[0], items: data.supplier_items.filter((i) => i.supplier_id === s.id) }; };
  const kinds = [...new Set(data.suppliers.map((s) => s.kind).filter(Boolean))];
  const rows = data.suppliers.map((s) => ({ s, st: stats(s) })).filter(({ s, st }) => (!kind || s.kind === kind) && (!q.trim() || `${s.name} ${s.phone || ''} ${s.kind || ''} ${st.items.map((i) => i.name).join(' ')}`.includes(q.trim()))).sort((a, b) => b.st.R - a.st.R || a.s.name.localeCompare(b.s.name));
  const tot = rows.reduce((a, { st }) => ({ T: a.T + st.T, R: a.R + st.R }), { T: 0, R: 0 });
  const cur = acc && data.suppliers.find((s) => s.id === acc);
  const table = () => [[t('المورد'), t('النوع'), t('التليفون'), t('الأصناف'), t('إجمالي المشتريات'), t('المتبقي له')], ...rows.map(({ s, st }) => [s.name, s.kind || '', s.phone || '', st.items.map((i) => `${i.name} (${i.price ?? '-'}/${i.unit || ''})`).join('، '), st.T, st.R])];
  return (
    <>
      <div className="top"><h1>{t('الموردين')}</h1><span className="sp" />
        {!cur && <><button className="btn" onClick={() => exportXlsx(t('الموردين'), [{ name: t('الموردين'), rows: table(), widths: [22, 14, 14, 40, 14, 14] }])}>Excel ⬇</button><button className="btn" onClick={() => exportPdf(t('حسابات الموردين'), `${rows.length} ${t('مورد')}`, [{ summary: [[t('إجمالي المشتريات'), money(tot.T)], [t('المتبقي للموردين'), money(tot.R), tot.R ? 'bad' : 'good'], [t('عدد الموردين'), rows.length]], rows: table() }])}>PDF ⬇</button></>}
        {!readOnly && <button className="btn pri" onClick={() => setForm(null)}>{t('+ مورد')}</button>}</div>
      {cur ? <SupplierAccount s={cur} onBack={() => setAcc(null)} onEdit={setForm} /> : <>
        <div className="grid g3" style={{ marginBottom: 14 }}>
          <div className="kpi"><small>{t('عدد الموردين')}</small><b>{rows.length}</b></div><div className="kpi"><small>{t('إجمالي المشتريات')}</small><b>{money(tot.T)}</b></div>
          <div className={'kpi' + (tot.R ? ' hl' : '')}><small>{t('المتبقي للموردين')}</small><b>{money(tot.R)}</b></div>
        </div>
        <div className="row" style={{ marginBottom: 12 }}><input placeholder={t('🔍 مورد / تليفون / صنف')} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
          <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 170 }}><option value="">{t('كل الأنواع')}</option>{kinds.map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></div>
        <div className="card tw">{rows.length === 0 ? <Empty>{t('ضيف أول مورد')}</Empty> : <table><thead><tr><th>{t('المورد')}</th><th>{t('بيورّد إيه')}</th><th className="num">{t('إجمالي المشتريات')}</th><th className="num">{t('المتبقي له')}</th><th>{t('أقرب استحقاق')}</th><th /></tr></thead><tbody>
          {rows.map(({ s, st }) => { const nd = st.nd && st.R > 0 ? dueBadge({ paid: false, due_date: st.nd }, today, days, t) : null; return (
            <tr key={s.id} style={{ opacity: s.active ? 1 : .5, cursor: 'pointer' }} onClick={() => setAcc(s.id)}>
              <td><b>{s.name}</b><div className="muted small" dir="ltr" style={{ textAlign: 'start' }}>{s.phone}</div></td>
              <td><Badge kind="gray">{t(s.kind)}</Badge><div className="muted small">{st.items.slice(0, 3).map((i) => i.name).join('، ')}{st.items.length > 3 ? '…' : ''}</div></td>
              <td className="num">{money(st.T)}</td><td className={'num b ' + (st.R ? 'bad-t' : '')}>{money(st.R)}</td><td>{nd}</td>
              <td onClick={(e) => e.stopPropagation()}><div className="row" style={{ justifyContent: 'flex-end' }}>{st.R > 0 && !readOnly && <button className="btn sm ok" onClick={() => setPay({ list: st.ex.filter((x) => !x.paid), title: `${t('سداد')}: ${s.name}` })}>{t('ادفع')}</button>}{!readOnly && <button className="btn sm" onClick={() => setForm(s)}>{t('تعديل')}</button>}</div></td></tr>); })}
        </tbody></table>}</div></>}
      {form !== undefined && <SupplierForm s={form} onClose={() => setForm(undefined)} />}
      {pay && <PayModal {...pay} onClose={() => setPay(null)} />}
    </>
  );
}
