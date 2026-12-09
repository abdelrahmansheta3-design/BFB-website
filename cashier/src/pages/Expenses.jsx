import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { BIG, PAY_EXP, SUPPLIER_KINDS, addDays, dateShort, fmtQty, getGroups, groupOf, iso, matCostPerUnit, money, num, UNIT } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

const METHODS = ['cash', 'transfer', 'cheque', 'card'];
const strip = (e) => { const { paid_amount, remaining, paid, created_at, ...row } = e; return row; };

// ---------- اختيار البند: بحث + مجموعات + إضافة بند جديد ----------
function CategoryPicker({ value, onPick }) {
  const { settings, act } = useApp();
  const groups = getGroups(settings);
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [adding, setAdding] = useState(false);
  const [ng, setNg] = useState({ group: groups[0].name, name: '' });
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => !q.trim() || i.includes(q.trim()) || g.name.includes(q.trim())) })).filter((g) => g.items.length);
  const pick = (g, i) => { onPick({ group: g, item: i }); setOpen(false); setQ(''); };
  const add = async () => {
    const name = ng.name.trim(); if (!name) return;
    const next = groups.map((g) => (g.name === ng.group && !g.items.includes(name) ? { ...g, items: [...g.items, name] } : g));
    if (await act(() => api.saveRow('settings', { id: 1, data: { ...settings, expense_groups: next } }), 'اتضاف البند ✓')) { pick(ng.group, name); setAdding(false); setNg({ ...ng, name: '' }); }
  };
  return (
    <div className="picker">
      <button type="button" className="pbtn" onClick={() => setOpen(!open)}>{value.item ? <><b>{value.item}</b> <span className="muted small">· {value.group}</span></> : <span className="muted">اختار البند…</span>}<span>▾</span></button>
      {open && <><div className="pback" onClick={() => setOpen(false)} /><div className="panel">
        <input autoFocus placeholder="🔍 دوّر على بند…" value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.map((g) => <div key={g.name}><div className="gname">{g.name}</div><div className="chips">{g.items.map((i) => <button type="button" key={i} className={'chip' + (value.item === i ? ' sel' : '')} onClick={() => pick(g.name, i)}>{i}</button>)}</div></div>)}
        {shown.length === 0 && <div className="muted small" style={{ padding: 8 }}>مفيش بند بالاسم ده — أضفه تحت</div>}
        <div className="addrow">{!adding ? <button type="button" className="btn sm" onClick={() => { setAdding(true); setNg({ group: value.group || groups[0].name, name: q }); }}>+ أضف بند جديد</button> : <div className="row">
          <select value={ng.group} onChange={(e) => setNg({ ...ng, group: e.target.value })} style={{ width: 150 }}>{groups.map((g) => <option key={g.name}>{g.name}</option>)}</select>
          <input placeholder="اسم البند" value={ng.name} onChange={(e) => setNg({ ...ng, name: e.target.value })} style={{ flex: 1, minWidth: 120 }} />
          <button type="button" className="btn sm pri" onClick={add}>حفظ</button></div>}</div>
      </div></>}
    </div>
  );
}

// ---------- مورد جديد من نفس الفورم ----------
function QuickSupplier({ onDone }) {
  const { act } = useApp(); const [f, setF] = useState({ name: '', kind: SUPPLIER_KINDS[0] });
  return <div className="row" style={{ marginTop: 6 }}>
    <input placeholder="اسم المورد" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ flex: 1, minWidth: 130 }} />
    <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} style={{ width: 130 }}>{SUPPLIER_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
    <button type="button" className="btn sm pri" onClick={async () => { if (!f.name.trim()) return; const r = await act(() => api.saveRow('suppliers', { name: f.name.trim(), kind: f.kind, phone: '', notes: '', active: true }), 'اتضاف المورد ✓'); if (r && r.id) onDone(r.id); else onDone(null); }}>حفظ</button>
  </div>;
}

// ---------- فورم المصروف ----------
function ExpenseForm({ e, preset, onClose }) {
  const { data, settings, act } = useApp();
  const groups = getGroups(settings);
  const editing = !!e;
  const g0 = e ? groupOf(groups, e.category) : null;
  const [cat, setCat] = useState({ group: e?.group_name || g0?.name || preset?.group || '', item: e?.category || preset?.item || '' });
  const grp = groups.find((g) => g.name === cat.group); const form = grp?.form || 'general';
  const [f, setF] = useState(() => e ? { ...e, meta: e.meta || {} } : { expense_date: iso(), amount: '', supplier_id: '', vehicle_id: preset?.vehicle_id || '', order_id: '', material_id: '', description: '', reference: '', notes: '', payment_method: 'cash', due_date: addDays(iso(), 14), meta: {} });
  const [mq, setMq] = useState(e?.qty ? String(e.qty) : ''); const [big, setBig] = useState(true);
  const [dep, setDep] = useState({ amount: '', method: 'cash' });
  const [newSup, setNewSup] = useState(false);
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const credit = f.payment_method === 'credit';
  const mat = data.materials.find((m) => m.id === f.material_id);
  const bigMeta = mat ? BIG[mat.unit] : null;
  const qtyBase = mat ? (Number(mq) || 0) * (bigMeta && big && !editing ? bigMeta[1] : 1) : 0;
  const amount = Number(f.amount) || 0;
  const stockLocked = editing && e.material_id && Number(e.qty) > 0;
  // معاينة التكلفة للخامة
  const preview = useMemo(() => {
    if (form !== 'material' || !mat || !(qtyBase > 0) || !(amount > 0)) return null;
    const unit = amount / qtyBase; const prev = matCostPerUnit(mat);
    const newAvg = Number(mat.stock) > 0 && prev > 0 ? (Number(mat.stock) * prev + qtyBase * unit) / (Number(mat.stock) + qtyBase) : unit;
    const boxes = data.box_items.filter((b) => b.material_id === mat.id).map((b) => ({ box: data.boxes.find((x) => x.id === b.box_id), qty: b.qty })).filter((x) => x.box);
    return { unit, newAvg, prev, boxes: boxes.map((x) => ({ name: x.box.name, qty: x.qty, cost: x.qty * unit, count: Math.floor(qtyBase / x.qty) })) };
  }, [form, mat, qtyBase, amount, data]);
  const dep_ = Math.min(Math.max(Number(dep.amount) || 0, 0), amount);

  const save = async () => {
    if (!cat.item) return act(async () => { throw new Error('اختار البند'); });
    if (!(amount > 0)) return act(async () => { throw new Error('اكتب المبلغ'); });
    if (form === 'vehicle' && data.vehicles.length && !f.vehicle_id) return act(async () => { throw new Error('اختار المركبة'); });
    if (form === 'material' && f.material_id && !(qtyBase > 0)) return act(async () => { throw new Error('اكتب الكمية المشتراة'); });
    if (credit && !f.due_date) return act(async () => { throw new Error('حدد ميعاد دفع الباقي'); });
    const row = { ...strip(f), category: cat.item, group_name: cat.group, kind: grp?.kind || 'opex', amount, supplier_id: f.supplier_id || null, vehicle_id: form === 'vehicle' ? (f.vehicle_id || null) : null, order_id: f.order_id || null,
      material_id: form === 'material' ? (f.material_id || null) : null, qty: form === 'material' && f.material_id ? (stockLocked ? e.qty : qtyBase) : null, due_date: credit ? f.due_date : null };
    if (editing) {
      if (amount + 0.004 < e.paid_amount) return act(async () => { throw new Error(`المبلغ أقل من المدفوع (${money(e.paid_amount)})`); });
      if (await act(() => api.saveRow('expenses', row), 'اتحفظ ✓')) onClose();
    } else if (await act(() => api.recordExpense(row, credit ? dep_ : 0, dep.method), 'اتسجّل ✓')) onClose();
  };

  return (
    <Modal wide title={editing ? 'تعديل مصروف' : 'مصروف جديد'} onClose={onClose}>
      <div className="form">
        <Field label="البند" req full><CategoryPicker value={cat} onPick={(c) => setCat(c)} /></Field>

        {form === 'material' && <>
          <Field label="الصنف (من المخزون) — اختياري لو مش هتربطه" full>
            <select value={f.material_id || ''} disabled={stockLocked} onChange={set('material_id')}><option value="">— من غير ربط بالمخزون —</option>
              {['food', 'packaging', 'other'].map((c) => <optgroup key={c} label={c === 'food' ? 'أكل' : c === 'packaging' ? 'تغليف' : 'أخرى'}>{data.materials.filter((m) => m.category === c && (m.active || m.id === f.material_id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>)}</select></Field>
          {mat && <Field label={`الكمية المشتراة (${bigMeta && big ? bigMeta[0] : UNIT[mat.unit]})`} req>
            <div className="row" style={{ flexWrap: 'nowrap' }}><input type="number" inputMode="decimal" min="0" step="any" value={mq} disabled={stockLocked} onChange={(ev) => setMq(ev.target.value)} />
              {bigMeta && !stockLocked && <select value={big ? 'b' : 's'} onChange={(ev) => setBig(ev.target.value === 'b')} style={{ width: 90 }}><option value="b">{bigMeta[0]}</option><option value="s">{UNIT[mat.unit]}</option></select>}</div></Field>}
        </>}
        {form === 'vehicle' && <Field label="المركبة" req><select value={f.vehicle_id || ''} onChange={set('vehicle_id')}><option value="">— اختار —</option>{data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}{v.plate ? ` — ${v.plate}` : ''}</option>)}</select></Field>}
        {form === 'marketing' && <>
          <Field label="المنصة"><select value={f.meta.platform || ''} onChange={(ev) => setF({ ...f, meta: { ...f.meta, platform: ev.target.value } })}><option value="">— اختار —</option>{[...(settings.source_options || []), 'أخرى'].filter((x, i, a) => a.indexOf(x) === i).map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="الحملة"><input value={f.meta.campaign || ''} onChange={(ev) => setF({ ...f, meta: { ...f.meta, campaign: ev.target.value } })} placeholder="مثال: عرض رمضان" /></Field>
        </>}

        <Field label={form === 'material' && mat ? 'إجمالي السعر المدفوع (درهم)' : 'المبلغ (درهم)'} req><input type="number" inputMode="decimal" min="0" step="0.01" value={f.amount} disabled={stockLocked} onChange={set('amount')} style={{ fontSize: 18, fontWeight: 700 }} /></Field>
        <Field label="التاريخ"><input type="date" value={f.expense_date} onChange={set('expense_date')} /></Field>

        {preview && <div className="full banner info" style={{ display: 'block', margin: 0 }}>
          <div>سعر {bigMeta ? bigMeta[0] : UNIT[mat.unit]}: <b>{money(preview.unit * (bigMeta ? 1000 : 1))}</b>{bigMeta && <> · سعر {UNIT[mat.unit]}: <b>{num(preview.unit)}</b></>} — متوسط التكلفة الجديد: <b>{money(preview.newAvg * (bigMeta ? 1000 : 1))}</b> <span className="muted">(كان {money(preview.prev * (bigMeta ? 1000 : 1))})</span></div>
          {preview.boxes.map((b) => <div key={b.name}>بوكس <b>{b.name}</b> ({fmtQty(b.qty, mat.unit)}) = <b>{money(b.cost)}</b> درهم · الكمية دي تكفي <b>{b.count}</b> بوكس</div>)}
          {!preview.boxes.length && <div className="muted small">الصنف ده مش داخل في وصفة أي بوكس.</div>}
        </div>}

        <Field label="المورد (اختياري)" full>
          <div className="row" style={{ flexWrap: 'nowrap' }}><select value={f.supplier_id || ''} onChange={set('supplier_id')}><option value="">— من غير مورد —</option>{data.suppliers.filter((s) => s.active || s.id === f.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.kind}</option>)}</select>
            <button type="button" className="btn sm" onClick={() => setNewSup(!newSup)}>+ مورد جديد</button></div>
          {newSup && <QuickSupplier onDone={(id) => { if (id) setF((x) => ({ ...x, supplier_id: id })); setNewSup(false); }} />}
        </Field>

        {!editing && <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>طريقة الدفع</div>
          <div className="tabs" style={{ marginBottom: 8 }}>{[...METHODS.map((m) => [m, PAY_EXP[m]]), ['credit', 'آجل']].map(([k, l]) => <button type="button" key={k} className={'tab' + (f.payment_method === k ? ' on' : '')} onClick={() => setF({ ...f, payment_method: k })}>{l}</button>)}</div>
          {credit && <div className="form">
            <Field label="المدفوع الآن (اختياري)"><input type="number" min="0" step="0.01" value={dep.amount} onChange={(ev) => setDep({ ...dep, amount: ev.target.value })} /></Field>
            <Field label="طريقة دفع المقدّم"><select value={dep.method} onChange={(ev) => setDep({ ...dep, method: ev.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{PAY_EXP[m]}</option>)}</select></Field>
            <Field label="ميعاد دفع الباقي" req><input type="date" value={f.due_date || ''} onChange={set('due_date')} /></Field>
            <div className="small" style={{ alignSelf: 'end' }}>الإجمالي <b>{money(amount)}</b> − مدفوع <b>{money(dep_)}</b> = <b className="bad-t">الباقي {money(amount - dep_)}</b> {f.due_date && <span className="muted">يوم {dateShort(f.due_date)}</span>}</div>
          </div>}
        </div>}
        {editing && credit && <Field label="ميعاد دفع الباقي"><input type="date" value={f.due_date || ''} onChange={set('due_date')} /></Field>}

        <Field label="وصف / ملاحظة" full><input value={f.description || ''} onChange={set('description')} placeholder="مثال: مشتريات الأسبوع" /></Field>
        <Field label="رقم فاتورة / شيك"><input value={f.reference || ''} onChange={set('reference')} /></Field>
        <Field label="مربوط بأوردر (اختياري)"><select value={f.order_id || ''} onChange={set('order_id')}><option value="">— لا —</option>{data.orders.slice(0, 200).map((o) => <option key={o.id} value={o.id}>#{o.order_no} — {o.company || o.customer_name}</option>)}</select></Field>
      </div>
      {stockLocked && <p className="muted small" style={{ marginTop: 8 }}>المصروف ده داخل المخزون، فالمبلغ والكمية مقفولين. لتصحيحهم امسح المصروف (المخزون هيرجع) وسجّله تاني.</p>}
      <div className="row" style={{ marginTop: 16 }}>{editing && <button className="btn bad" onClick={async () => { if (confirm('تمسح المصروف؟' + (stockLocked ? ' (هيتخصم من المخزون الكمية اللي دخلت بيه)' : '')) && await act(() => api.deleteExpense(e.id), 'اتمسح')) onClose(); }}>مسح</button>}<span className="sp" /><button className="btn pri lg" onClick={save}>حفظ</button></div>
    </Modal>
  );
}

// ---------- دفع (مصروف واحد أو كل مستحقات مورد) ----------
function PayModal({ list, title, onClose }) {
  const { act } = useApp();
  const total = list.reduce((s, x) => s + x.remaining, 0);
  const [amount, setAmount] = useState(String(Math.round(total * 100) / 100)); const [method, setMethod] = useState('transfer'); const [note, setNote] = useState(''); const [date, setDate] = useState(iso());
  const amt = Number(amount) || 0;
  const pay = () => act(async () => {
    if (!(amt > 0)) throw new Error('اكتب المبلغ'); if (amt > total + 0.005) throw new Error(`المبلغ أكبر من المتبقي (${money(total)})`);
    let rest = amt;
    for (const x of [...list].sort((a, b) => (a.due_date || a.expense_date).localeCompare(b.due_date || b.expense_date))) { if (rest <= 0.004) break; const p = Math.min(rest, x.remaining); await api.payExpense(x.id, Math.round(p * 100) / 100, method, note, date); rest -= p; }
  }, 'اتسجّل الدفع ✓').then((ok) => ok && onClose());
  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted" style={{ marginBottom: 10 }}>المتبقي: <b className="bad-t">{money(total)}</b> درهم</p>
      <div className="form">
        <Field label="المبلغ اللي هتدفعه" req><input type="number" autoFocus min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontSize: 20, fontWeight: 700 }} /></Field>
        <Field label="الطريقة"><select value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{PAY_EXP[m]}</option>)}</select></Field>
        <Field label="التاريخ"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="ملاحظة"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <div className="row" style={{ marginTop: 12 }}><button className="btn sm" onClick={() => setAmount(String(Math.round(total * 100) / 100))}>الباقي كله</button><span className="muted small">بعد الدفع هيتبقى {money(Math.max(total - amt, 0))}</span><span className="sp" /><button className="btn pri lg" onClick={pay}>تأكيد الدفع</button></div>
    </Modal>
  );
}

const dueBadge = (e, today, days) => {
  if (e.paid || !e.due_date) return null;
  if (e.due_date < today) return <Badge kind="bad">متأخر · {dateShort(e.due_date)}</Badge>;
  if (e.due_date === today) return <Badge kind="red">ادفع النهاردة</Badge>;
  if (e.due_date <= addDays(today, days)) return <Badge kind="warn">خلال {Math.round((new Date(e.due_date) - new Date(today)) / 864e5)} يوم</Badge>;
  return <Badge kind="gray">{dateShort(e.due_date)}</Badge>;
};
const matLabel = (data, x) => { const m = data.materials.find((y) => y.id === x.material_id); return m ? `${m.name} · ${fmtQty(x.qty, m.unit)}` : ''; };

// ---------- حساب مورد ----------
function SupplierAccount({ s, onBack, onEdit }) {
  const { data, settings } = useApp(); const [pay, setPay] = useState(null);
  const today = iso(); const days = Number(settings.due_alert_days ?? 3);
  const ex = data.expenses.filter((x) => x.supplier_id === s.id).sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  const pays = data.expense_payments.filter((p) => ex.some((x) => x.id === p.expense_id)).sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  const T = ex.reduce((a, x) => a + Number(x.amount), 0), P = ex.reduce((a, x) => a + x.paid_amount, 0), R = T - P;
  const open = ex.filter((x) => !x.paid);
  const rows = () => [['التاريخ', 'البند', 'البيان', 'الإجمالي', 'المدفوع', 'المتبقي', 'الاستحقاق'], ...ex.map((x) => [x.expense_date, x.category, x.description || matLabel(data, x), Number(x.amount), x.paid_amount, x.remaining, x.due_date || '']), ['', '', 'الإجمالي', T, P, R, '']];
  const payRows = () => [['التاريخ', 'المبلغ', 'الطريقة', 'ملاحظة'], ...pays.map((p) => [p.paid_at, Number(p.amount), PAY_EXP[p.method] || p.method, p.note || ''])];
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn sm" onClick={onBack}>← كل الموردين</button><h2 style={{ fontSize: 20 }}>{s.name}</h2><Badge kind="gray">{s.kind}</Badge>{s.phone && <span dir="ltr" className="muted small">{s.phone}</span>}<span className="sp" />
        <button className="btn" onClick={() => exportXlsx(`حساب-${s.name}`, [{ name: 'كشف الحساب', rows: rows(), widths: [12, 16, 30, 12, 12, 12, 12], boldRows: [ex.length + 1] }, { name: 'الدفعات', rows: payRows(), widths: [12, 12, 12, 24] }])}>Excel ⬇</button>
        <button className="btn" onClick={() => exportPdf(`كشف حساب: ${s.name}`, s.kind, [{ summary: [['إجمالي المشتريات', money(T)], ['المدفوع', money(P)], ['المتبقي', money(R), R > 0 ? 'bad' : 'good']] }, { title: 'المشتريات', rows: rows(), boldRows: [ex.length] }, { title: 'الدفعات', rows: payRows() }])}>PDF ⬇</button>
        <button className="btn" onClick={() => onEdit(s)}>تعديل المورد</button></div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi"><small>إجمالي المشتريات</small><b>{money(T)}</b></div><div className="kpi"><small>المدفوع</small><b className="ok-t">{money(P)}</b></div>
        <div className={'kpi' + (R > 0 ? ' hl' : '')}><small>المتبقي له</small><b>{money(R)}</b>{R > 0 && <div><button className="btn sm" style={{ marginTop: 6 }} onClick={() => setPay({ list: open, title: `سداد: ${s.name}` })}>ادفع الباقي / جزء منه</button></div>}</div>
      </div>
      <div className="card tw"><h3>المشتريات</h3>{ex.length === 0 ? <Empty>مفيش مشتريات من المورد ده</Empty> : <table><thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th className="num">الإجمالي</th><th className="num">المدفوع</th><th className="num">المتبقي</th><th>الاستحقاق</th><th /></tr></thead><tbody>
        {ex.map((x) => <tr key={x.id}><td className="small">{dateShort(x.expense_date)}</td><td><Badge>{x.category}</Badge></td><td className="small">{x.description || matLabel(data, x)}</td><td className="num">{money(x.amount)}</td><td className="num ok-t">{money(x.paid_amount)}</td><td className={'num b ' + (x.remaining ? 'bad-t' : '')}>{money(x.remaining)}</td><td>{dueBadge(x, today, days) || (x.paid ? <Badge kind="ok">مدفوع</Badge> : '')}</td>
          <td>{!x.paid && <button className="btn sm ok" onClick={() => setPay({ list: [x], title: `دفع: ${x.category}` })}>ادفع</button>}</td></tr>)}
      </tbody></table>}</div>
      {pays.length > 0 && <div className="card tw"><h3>الدفعات</h3><table><tbody>{pays.map((p) => <tr key={p.id}><td className="small">{dateShort(p.paid_at)}</td><td>{PAY_EXP[p.method] || p.method}</td><td className="muted small">{p.note}</td><td className="num b">{money(p.amount)}</td></tr>)}</tbody></table></div>}
      {pay && <PayModal {...pay} onClose={() => setPay(null)} />}
    </>
  );
}

function SupplierForm({ s, onClose }) {
  const { act } = useApp(); const [f, setF] = useState(s || { name: '', kind: SUPPLIER_KINDS[0], phone: '', notes: '', active: true });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  return (
    <Modal title={s ? 'تعديل مورد' : 'مورد جديد'} onClose={onClose}>
      <div className="form">
        <Field label="اسم المورد" req full><input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="النوع"><select value={f.kind} onChange={set('kind')}>{[...new Set([...SUPPLIER_KINDS, f.kind])].map((k) => <option key={k}>{k}</option>)}</select></Field>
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
      <p className="muted small" style={{ marginTop: 8 }}>سعر الشراء أصل — مش بيتحسب في الإقفال إلا لو اخترته بنفسك. لو عايز تسجّل عملية الشراء نفسها، ضيف مصروف "شراء مركبة".</p>
      <div className="row" style={{ marginTop: 12 }}><span className="sp" /><button className="btn pri lg" onClick={async () => { if (!f.name.trim()) return act(async () => { throw new Error('اكتب الاسم'); }); const { created_at, ...row } = f; if (await act(() => api.saveRow('vehicles', { ...row, purchase_price: Number(f.purchase_price) || 0, purchase_date: f.purchase_date || null }), 'اتحفظ ✓')) onClose(); }}>حفظ</button></div>
    </Modal>
  );
}

export default function Expenses() {
  const { data, settings, act } = useApp();
  const today = iso(); const days = Number(settings.due_alert_days ?? 3);
  const [tab, setTab] = useState('expenses'); const [acc, setAcc] = useState(null);
  const [f, setF] = useState({ month: today.slice(0, 7), cat: '', sup: '', veh: '', st: '' });
  const [form, setForm] = useState(undefined); const [supForm, setSupForm] = useState(undefined); const [vehForm, setVehForm] = useState(undefined); const [pay, setPay] = useState(null);
  const sup = (id) => data.suppliers.find((s) => s.id === id); const veh = (id) => data.vehicles.find((v) => v.id === id);
  const groups = getGroups(settings); const allItems = [...new Set([...groups.flatMap((g) => g.items), ...data.expenses.map((x) => x.category)])];
  const rows = useMemo(() => data.expenses.filter((x) => (!f.month || x.expense_date.slice(0, 7) === f.month) && (!f.cat || x.category === f.cat) && (!f.sup || x.supplier_id === f.sup) && (!f.veh || x.vehicle_id === f.veh) && (!f.st || (f.st === 'paid' ? x.paid : !x.paid))).sort((a, b) => b.expense_date.localeCompare(a.expense_date)), [data, f]);
  const total = rows.reduce((s, x) => s + Number(x.amount), 0); const unpaid = rows.reduce((s, x) => s + x.remaining, 0);
  const table = () => [['التاريخ', 'المجموعة', 'البند', 'البيان', 'المورد', 'المركبة', 'الإجمالي', 'المدفوع', 'المتبقي', 'الاستحقاق'], ...rows.map((x) => [x.expense_date, x.group_name || '', x.category, x.description || matLabel(data, x), sup(x.supplier_id)?.name || '', veh(x.vehicle_id)?.name || '', Number(x.amount), x.paid_amount, x.remaining, x.due_date || '']), ['', '', '', '', '', 'الإجمالي', total, total - unpaid, unpaid, '']];
  const tabs = [['expenses', 'المصاريف'], ['suppliers', 'الموردين'], ['vehicles', 'المركبات']];
  const supStats = (s) => { const ex = data.expenses.filter((x) => x.supplier_id === s.id); const T = ex.reduce((a, x) => a + Number(x.amount), 0); const R = ex.reduce((a, x) => a + x.remaining, 0); const nd = ex.filter((x) => !x.paid && x.due_date).map((x) => x.due_date).sort()[0]; return { T, R, nd, ex }; };
  const curAcc = acc && data.suppliers.find((s) => s.id === acc);
  return (
    <>
      <div className="top"><h1>المصاريف والموردين</h1><span className="sp" />
        {tab === 'expenses' && <><button className="btn" onClick={() => exportXlsx(`مصاريف-${f.month || 'الكل'}`, [{ name: 'المصاريف', rows: table(), widths: [12, 16, 16, 28, 20, 14, 12, 12, 12, 12], boldRows: [rows.length + 1] }])}>Excel ⬇</button><button className="btn" onClick={() => exportPdf('كشف المصاريف', f.month || 'كل الفترة', [{ summary: [['إجمالي المصاريف', money(total)], ['المتبقي للموردين', money(unpaid), unpaid ? 'bad' : ''], ['عدد البنود', rows.length]], rows: table(), boldRows: [rows.length] }])}>PDF ⬇</button></>}
        <button className="btn pri" onClick={() => tab === 'suppliers' ? setSupForm(null) : tab === 'vehicles' ? setVehForm(null) : setForm({})}>+ {tab === 'suppliers' ? 'مورد' : tab === 'vehicles' ? 'مركبة' : 'مصروف'}</button></div>
      {alertsBar(data, today, days, (id) => { setTab('suppliers'); setAcc(id); })}
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => { setTab(k); setAcc(null); }}>{l}</button>)}</div>

      {tab === 'expenses' && <>
        <div className="grid g3" style={{ marginBottom: 14 }}>
          <div className="kpi hl"><small>إجمالي المصاريف</small><b>{money(total)}</b></div>
          <div className="kpi"><small>متبقي للموردين (آجل)</small><b className={unpaid ? 'bad-t' : ''}>{money(unpaid)}</b></div>
          <div className="kpi"><small>عدد البنود</small><b>{rows.length}</b></div>
        </div>
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} style={{ width: 160 }} />
          <button className="btn sm" onClick={() => setF({ ...f, month: '' })}>كل الشهور</button>
          <select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} style={{ width: 160 }}><option value="">كل البنود</option>{allItems.map((c) => <option key={c}>{c}</option>)}</select>
          <select value={f.sup} onChange={(e) => setF({ ...f, sup: e.target.value })} style={{ width: 160 }}><option value="">كل الموردين</option>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={f.veh} onChange={(e) => setF({ ...f, veh: e.target.value })} style={{ width: 140 }}><option value="">كل المركبات</option>{data.vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
          <select value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })} style={{ width: 120 }}><option value="">الكل</option><option value="paid">مدفوع</option><option value="unpaid">آجل</option></select>
        </div>
        <div className="card tw">{rows.length === 0 ? <Empty>مفيش مصاريف</Empty> : <table><thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th>المورد</th><th className="num">المبلغ</th><th className="num">المتبقي</th><th /></tr></thead><tbody>
          {rows.map((x) => <tr key={x.id}>
            <td className="small">{dateShort(x.expense_date)}</td>
            <td><Badge>{x.category}</Badge><div className="muted small">{x.group_name}</div></td>
            <td className="small">{x.description}{x.material_id && <div className="muted">{matLabel(data, x)}</div>}{x.meta?.platform && <div className="muted">{x.meta.platform}{x.meta.campaign ? ` · ${x.meta.campaign}` : ''}</div>}{x.vehicle_id && <div className="muted">🚐 {veh(x.vehicle_id)?.name}</div>}</td>
            <td className="small">{sup(x.supplier_id)?.name}</td><td className="num b">{money(x.amount)}</td>
            <td className="num">{x.remaining > 0 ? <><b className="bad-t">{money(x.remaining)}</b><div>{dueBadge(x, today, days)}</div></> : <Badge kind="ok">مدفوع</Badge>}</td>
            <td><div className="row" style={{ justifyContent: 'flex-end' }}>{x.remaining > 0 && <button className="btn sm ok" onClick={() => setPay({ list: [x], title: `دفع: ${x.category}` })}>ادفع</button>}<button className="btn sm" onClick={() => setForm(x)}>تعديل</button></div></td></tr>)}
        </tbody></table>}</div>
      </>}

      {tab === 'suppliers' && (curAcc ? <SupplierAccount s={curAcc} onBack={() => setAcc(null)} onEdit={setSupForm} /> : <div className="card tw">{data.suppliers.length === 0 ? <Empty>ضيف أول مورد</Empty> : <table><thead><tr><th>المورد</th><th>النوع</th><th className="num">إجمالي المشتريات</th><th className="num">المتبقي له</th><th>أقرب استحقاق</th><th /></tr></thead><tbody>
        {data.suppliers.map((s) => { const st = supStats(s); const nd = st.nd && st.R > 0 ? dueBadge({ paid: false, due_date: st.nd }, today, days) : null; return (
          <tr key={s.id} style={{ opacity: s.active ? 1 : .5, cursor: 'pointer' }} onClick={() => setAcc(s.id)}><td><b>{s.name}</b><div className="muted small" dir="ltr" style={{ textAlign: 'start' }}>{s.phone}</div></td><td><Badge kind="gray">{s.kind}</Badge></td>
            <td className="num">{money(st.T)}</td><td className={'num b ' + (st.R ? 'bad-t' : '')}>{money(st.R)}</td><td>{nd}</td>
            <td onClick={(e) => e.stopPropagation()}><div className="row" style={{ justifyContent: 'flex-end' }}>{st.R > 0 && <button className="btn sm ok" onClick={() => setPay({ list: st.ex.filter((x) => !x.paid), title: `سداد: ${s.name}` })}>ادفع</button>}<button className="btn sm" onClick={() => setAcc(s.id)}>حساب المورد</button><button className="btn sm" onClick={() => setSupForm(s)}>تعديل</button></div></td></tr>); })}
      </tbody></table>}</div>)}

      {tab === 'vehicles' && (data.vehicles.length === 0 ? <div className="card"><Empty>ضيف أول مركبة وسجّل عليها البنزين والصيانة</Empty></div> : <div className="grid g2">
        {data.vehicles.map((v) => { const ex = data.expenses.filter((x) => x.vehicle_id === v.id); const by = {}; ex.forEach((x) => { by[x.category] = (by[x.category] || 0) + Number(x.amount); });
          const running = ex.filter((x) => x.kind !== 'capital').reduce((a, x) => a + Number(x.amount), 0); return (
          <div className="card" key={v.id}>
            <div className="row"><h3 style={{ margin: 0 }}>🚐 {v.name}</h3>{v.plate && <Badge kind="gray">{v.plate}</Badge>}<span className="sp" /><button className="btn sm" onClick={() => setVehForm(v)}>تعديل</button></div>
            <p className="muted small" style={{ margin: '6px 0 10px' }}>سعر الشراء: <b>{money(v.purchase_price)}</b> {v.purchase_date && `· ${dateShort(v.purchase_date)}`}</p>
            <table><tbody>{Object.entries(by).map(([k, a]) => <tr key={k}><td>{k}</td><td className="num b">{money(a)}</td></tr>)}</tbody><tfoot><tr><td>مصاريف التشغيل (من غير الشراء)</td><td className="num">{money(running)}</td></tr></tfoot></table>
            <div className="row" style={{ marginTop: 10 }}>{[['مركبات', 'بنزين'], ['مركبات', 'صيانة عربية'], ['مركبات', 'سالك']].map(([g, c]) => <button key={c} className="btn sm" onClick={() => setForm({ preset: { vehicle_id: v.id, group: g, item: c } })}>+ {c}</button>)}</div>
          </div>); })}
      </div>)}

      {form !== undefined && <ExpenseForm e={form?.id ? form : null} preset={form?.preset} onClose={() => setForm(undefined)} />}
      {supForm !== undefined && <SupplierForm s={supForm} onClose={() => setSupForm(undefined)} />}
      {vehForm !== undefined && <VehicleForm v={vehForm} onClose={() => setVehForm(undefined)} />}
      {pay && <PayModal {...pay} onClose={() => setPay(null)} />}
    </>
  );
}

function alertsBar(data, today, days, openSup) {
  const list = data.expenses.filter((e) => !e.paid && e.due_date && e.due_date <= addDays(today, days)).sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (!list.length) return null;
  return <div className="banner bad" style={{ display: 'block' }}>🧾 <b>مستحقات موردين محتاجة دفع:</b>
    <div className="chips" style={{ marginTop: 6 }}>{list.slice(0, 6).map((e) => { const s = data.suppliers.find((x) => x.id === e.supplier_id); return <button key={e.id} className="chip" onClick={() => s && openSup(s.id)}>{s?.name || e.category} · {money(e.remaining)} · {e.due_date < today ? 'متأخر' : e.due_date === today ? 'ادفع النهاردة' : dateShort(e.due_date)}</button>; })}</div></div>;
}
