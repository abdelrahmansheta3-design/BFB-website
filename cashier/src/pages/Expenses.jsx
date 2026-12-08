import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { EXPENSE_CATS, PAY_EXP, SUPPLIER_KINDS, VEHICLE_CATS, dateShort, iso, money } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

const cats = (s) => s.expense_categories || EXPENSE_CATS;

function ExpenseForm({ e, preset, onClose }) {
  const { data, settings, act } = useApp();
  const [f, setF] = useState(e || { expense_date: iso(), category: cats(settings)[0], description: '', amount: '', supplier_id: '', vehicle_id: '', order_id: '', payment_method: 'cash', paid: true, reference: '', ...preset });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const credit = f.payment_method === 'credit';
  const save = async () => {
    if (!(Number(f.amount) > 0)) return act(async () => { throw new Error('اكتب المبلغ'); });
    const paid = credit ? !!f.paid && false : true;
    const row = { ...f, amount: Number(f.amount), supplier_id: f.supplier_id || null, vehicle_id: f.vehicle_id || null, order_id: f.order_id || null, paid: credit ? !!f.paid : true, paid_at: (credit ? f.paid : true) ? (f.paid_at || f.expense_date) : null };
    delete row.created_at; void paid;
    if (await act(() => api.saveRow('expenses', row), 'اتسجّل ✓')) onClose();
  };
  const catList = f.vehicle_id ? VEHICLE_CATS : cats(settings);
  return (
    <Modal title={e ? 'تعديل مصروف' : 'مصروف جديد'} onClose={onClose}>
      <div className="form">
        <Field label="التاريخ"><input type="date" value={f.expense_date} onChange={set('expense_date')} /></Field>
        <Field label="المبلغ (درهم)" req><input type="number" min="0" step="0.01" autoFocus value={f.amount} onChange={set('amount')} /></Field>
        <Field label="البند"><select value={f.category} onChange={set('category')}>{[...new Set([f.category, ...catList])].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="المورد"><select value={f.supplier_id || ''} onChange={set('supplier_id')}><option value="">— بدون —</option>{data.suppliers.filter((s) => s.active || s.id === f.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="المركبة (لو المصروف لعربية)"><select value={f.vehicle_id || ''} onChange={(ev) => setF({ ...f, vehicle_id: ev.target.value, category: ev.target.value && !VEHICLE_CATS.includes(f.category) ? 'بنزين' : f.category })}><option value="">— لا —</option>{data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
        <Field label="مربوط بأوردر (اختياري)"><select value={f.order_id || ''} onChange={set('order_id')}><option value="">— لا —</option>{data.orders.slice(0, 200).map((o) => <option key={o.id} value={o.id}>#{o.order_no} — {o.company || o.customer_name}</option>)}</select></Field>
        <Field label="طريقة الدفع"><select value={f.payment_method} onChange={(ev) => setF({ ...f, payment_method: ev.target.value, paid: ev.target.value !== 'credit' })}>{Object.entries(PAY_EXP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {credit && <Field label="الحالة"><select value={f.paid ? '1' : '0'} onChange={(ev) => setF({ ...f, paid: ev.target.value === '1' })}><option value="0">لسه ما اتدفعش</option><option value="1">اتدفع</option></select></Field>}
        <Field label="رقم فاتورة / شيك"><input value={f.reference || ''} onChange={set('reference')} /></Field>
        <Field label="وصف" full><input value={f.description || ''} onChange={set('description')} placeholder="مثال: مشتريات فاكهة الأسبوع" /></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>{e && <button className="btn bad" onClick={async () => { if (confirm('تمسح المصروف؟') && await act(() => api.deleteRow('expenses', e.id), 'اتمسح')) onClose(); }}>مسح</button>}<span className="sp" /><button className="btn pri lg" onClick={save}>حفظ</button></div>
    </Modal>
  );
}

function SupplierForm({ s, onClose }) {
  const { act } = useApp(); const [f, setF] = useState(s || { name: '', kind: SUPPLIER_KINDS[0], phone: '', notes: '', active: true });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal title={s ? 'تعديل مورد' : 'مورد جديد'} onClose={onClose}>
      <div className="form">
        <Field label="اسم المورد" req full><input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="النوع"><select value={f.kind} onChange={set('kind')}>{SUPPLIER_KINDS.map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="الموبايل"><input dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label="ملاحظات" full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
        <Field label="الحالة"><select value={f.active ? '1' : '0'} onChange={(ev) => setF({ ...f, active: ev.target.value === '1' })}><option value="1">شغّال</option><option value="0">متوقف</option></select></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={async () => { if (!f.name.trim()) return act(async () => { throw new Error('اكتب الاسم'); }); const { created_at, ...row } = f; if (await act(() => api.saveRow('suppliers', row), 'اتحفظ ✓')) onClose(); }}>حفظ</button></div>
    </Modal>
  );
}

function VehicleForm({ v, onClose }) {
  const { act } = useApp(); const [f, setF] = useState(v || { name: '', plate: '', purchase_price: '', purchase_date: iso(), notes: '', active: true });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal title={v ? 'تعديل مركبة' : 'مركبة جديدة'} onClose={onClose}>
      <div className="form">
        <Field label="اسم / نوع المركبة" req><input value={f.name} onChange={set('name')} autoFocus placeholder="مثال: فان تويوتا" /></Field>
        <Field label="رقم اللوحة"><input value={f.plate || ''} onChange={set('plate')} /></Field>
        <Field label="سعر الشراء (درهم)"><input type="number" min="0" value={f.purchase_price} onChange={set('purchase_price')} /></Field>
        <Field label="تاريخ الشراء"><input type="date" value={f.purchase_date || ''} onChange={set('purchase_date')} /></Field>
        <Field label="ملاحظات" full><input value={f.notes || ''} onChange={set('notes')} /></Field>
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>سعر الشراء بيتسجل كأصل — مش بيتحسب في الإقفال إلا لو اخترته بنفسك.</p>
      <div className="row" style={{ marginTop: 12 }}><span className="sp" /><button className="btn pri lg" onClick={async () => { if (!f.name.trim()) return act(async () => { throw new Error('اكتب الاسم'); }); const { created_at, ...row } = f; if (await act(() => api.saveRow('vehicles', { ...row, purchase_price: Number(f.purchase_price) || 0, purchase_date: f.purchase_date || null }), 'اتحفظ ✓')) onClose(); }}>حفظ</button></div>
    </Modal>
  );
}

export default function Expenses() {
  const { data, settings, act } = useApp();
  const [tab, setTab] = useState('expenses');
  const [f, setF] = useState({ month: iso().slice(0, 7), cat: '', sup: '', veh: '', st: '' });
  const [form, setForm] = useState(undefined); const [supForm, setSupForm] = useState(undefined); const [vehForm, setVehForm] = useState(undefined);
  const sup = (id) => data.suppliers.find((s) => s.id === id); const veh = (id) => data.vehicles.find((v) => v.id === id);
  const rows = useMemo(() => data.expenses.filter((x) => (!f.month || x.expense_date.slice(0, 7) === f.month) && (!f.cat || x.category === f.cat) && (!f.sup || x.supplier_id === f.sup) && (!f.veh || x.vehicle_id === f.veh) && (!f.st || (f.st === 'paid' ? x.paid : !x.paid))).sort((a, b) => b.expense_date.localeCompare(a.expense_date)), [data, f]);
  const total = rows.reduce((s, x) => s + Number(x.amount), 0); const unpaid = rows.filter((x) => !x.paid).reduce((s, x) => s + Number(x.amount), 0);
  const table = () => [['التاريخ', 'البند', 'الوصف', 'المورد', 'المركبة', 'الدفع', 'الحالة', 'المبلغ'], ...rows.map((x) => [x.expense_date, x.category, x.description || '', sup(x.supplier_id)?.name || '', veh(x.vehicle_id)?.name || '', PAY_EXP[x.payment_method] || '', x.paid ? 'مدفوع' : 'آجل', Number(x.amount)]), ['', '', '', '', '', '', 'الإجمالي', total]];
  const tabs = [['expenses', 'المصاريف'], ['suppliers', 'الموردين'], ['vehicles', 'المركبات']];
  return (
    <>
      <div className="top"><h1>المصاريف والموردين</h1><span className="sp" />
        {tab === 'expenses' && <><button className="btn" onClick={() => exportXlsx(`مصاريف-${f.month || 'الكل'}`, [{ name: 'المصاريف', rows: table(), widths: [12, 18, 28, 20, 16, 10, 10, 12], boldRows: [rows.length + 1] }])}>Excel ⬇</button><button className="btn" onClick={() => exportPdf('كشف المصاريف', f.month || 'كل الفترة', [{ summary: [['إجمالي المصاريف', money(total)], ['غير مدفوع (آجل)', money(unpaid), unpaid ? 'bad' : ''], ['عدد البنود', rows.length]], rows: table(), boldRows: [rows.length] }])}>PDF ⬇</button></>}
        <button className="btn pri" onClick={() => tab === 'suppliers' ? setSupForm(null) : tab === 'vehicles' ? setVehForm(null) : setForm(null)}>+ {tab === 'suppliers' ? 'مورد' : tab === 'vehicles' ? 'مركبة' : 'مصروف'}</button></div>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'expenses' && <>
        <div className="grid g3" style={{ marginBottom: 14 }}>
          <div className="kpi hl"><small>إجمالي المصاريف</small><b>{money(total)}</b></div>
          <div className="kpi"><small>آجل (لسه ما اتدفعش)</small><b className={unpaid ? 'bad-t' : ''}>{money(unpaid)}</b></div>
          <div className="kpi"><small>عدد البنود</small><b>{rows.length}</b></div>
        </div>
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} style={{ width: 160 }} />
          <button className="btn sm" onClick={() => setF({ ...f, month: '' })}>كل الشهور</button>
          <select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} style={{ width: 160 }}><option value="">كل البنود</option>{cats(settings).map((c) => <option key={c}>{c}</option>)}</select>
          <select value={f.sup} onChange={(e) => setF({ ...f, sup: e.target.value })} style={{ width: 160 }}><option value="">كل الموردين</option>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={f.veh} onChange={(e) => setF({ ...f, veh: e.target.value })} style={{ width: 140 }}><option value="">كل المركبات</option>{data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
          <select value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })} style={{ width: 120 }}><option value="">الكل</option><option value="paid">مدفوع</option><option value="unpaid">آجل</option></select>
        </div>
        <div className="card tw">{rows.length === 0 ? <Empty>مفيش مصاريف</Empty> : <table><thead><tr><th>التاريخ</th><th>البند</th><th>الوصف</th><th>المورد</th><th>المركبة</th><th>الدفع</th><th className="num">المبلغ</th><th /></tr></thead><tbody>
          {rows.map((x) => <tr key={x.id}>
            <td className="small">{dateShort(x.expense_date)}</td><td><Badge>{x.category}</Badge></td><td className="small">{x.description}</td>
            <td className="small">{sup(x.supplier_id)?.name}</td><td className="small">{veh(x.vehicle_id)?.name}</td>
            <td className="small">{PAY_EXP[x.payment_method]}</td><td className="num b">{money(x.amount)}</td>
            <td><div className="row" style={{ justifyContent: 'flex-end' }}>{!x.paid && <button className="btn sm ok" onClick={() => act(() => api.saveRow('expenses', { id: x.id, paid: true, paid_at: iso() }), 'اتسجّل الدفع ✓')}>اتدفع</button>}<button className="btn sm" onClick={() => setForm(x)}>تعديل</button></div></td></tr>)}
        </tbody></table>}</div>
      </>}

      {tab === 'suppliers' && <div className="card tw">{data.suppliers.length === 0 ? <Empty>ضيف أول مورد</Empty> : <table><thead><tr><th>المورد</th><th>النوع</th><th>الموبايل</th><th className="num">إجمالي المشتريات</th><th className="num">مستحق له (آجل)</th><th /></tr></thead><tbody>
        {data.suppliers.map((s) => { const ex = data.expenses.filter((x) => x.supplier_id === s.id); const t = ex.reduce((a, x) => a + Number(x.amount), 0); const u = ex.filter((x) => !x.paid).reduce((a, x) => a + Number(x.amount), 0); return (
          <tr key={s.id} style={{ opacity: s.active ? 1 : .5 }}><td><b>{s.name}</b></td><td><Badge kind="gray">{s.kind}</Badge></td><td dir="ltr" style={{ textAlign: 'start' }}>{s.phone}</td>
            <td className="num">{money(t)}</td><td className={'num b ' + (u ? 'bad-t' : '')}>{money(u)}</td>
            <td><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => { setF({ month: '', cat: '', sup: s.id, veh: '', st: '' }); setTab('expenses'); }}>كشف حساب</button><button className="btn sm" onClick={() => setSupForm(s)}>تعديل</button></div></td></tr>); })}
      </tbody></table>}</div>}

      {tab === 'vehicles' && (data.vehicles.length === 0 ? <div className="card"><Empty>ضيف أول مركبة وسجّل عليها البنزين والصيانة</Empty></div> : <div className="grid g2">
        {data.vehicles.map((v) => { const ex = data.expenses.filter((x) => x.vehicle_id === v.id); const by = {}; ex.forEach((x) => { by[x.category] = (by[x.category] || 0) + Number(x.amount); });
          const running = ex.filter((x) => x.category !== 'شراء مركبة').reduce((a, x) => a + Number(x.amount), 0); return (
          <div className="card" key={v.id}>
            <div className="row"><h3 style={{ margin: 0 }}>🚐 {v.name}</h3>{v.plate && <Badge kind="gray">{v.plate}</Badge>}<span className="sp" /><button className="btn sm" onClick={() => setVehForm(v)}>تعديل</button></div>
            <p className="muted small" style={{ margin: '6px 0 10px' }}>سعر الشراء: <b>{money(v.purchase_price)}</b> {v.purchase_date && `· ${dateShort(v.purchase_date)}`}</p>
            <table><tbody>{Object.entries(by).filter(([k]) => k !== 'شراء مركبة').map(([k, a]) => <tr key={k}><td>{k}</td><td className="num b">{money(a)}</td></tr>)}</tbody><tfoot><tr><td>مصاريف التشغيل</td><td className="num">{money(running)}</td></tr></tfoot></table>
            <div className="row" style={{ marginTop: 10 }}>{['بنزين', 'صيانة مركبات'].map((c) => <button key={c} className="btn sm" onClick={() => setForm({ preset: { vehicle_id: v.id, category: c } })}>+ {c}</button>)}</div>
          </div>); })}
      </div>)}

      {form !== undefined && <ExpenseForm e={form?.id ? form : null} preset={form?.preset} onClose={() => setForm(undefined)} />}
      {supForm !== undefined && <SupplierForm s={supForm} onClose={() => setSupForm(undefined)} />}
      {vehForm !== undefined && <VehicleForm v={vehForm} onClose={() => setVehForm(undefined)} />}
    </>
  );
}
