import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { PAY_EXP, SUPPLIER_KINDS, addDays, dateShort, fmtQty, getGroups, groupOf, iso, matCostPerUnit, money, num, unitOptions, UNIT } from '../lib/util.js';
import { PayModal, dueBadge, matLabel } from './Suppliers.jsx';
import { specsText } from '../lib/util.js';
import { exportPdf, exportXlsx, printChequeDeposit } from '../lib/exporter.js';
import { Badge, ChequeFields, Empty, Field, Modal } from '../ui.jsx';

const METHODS = ['cash', 'transfer', 'cheque', 'card'];
const VAT_RATE = 5;   // ضريبة القيمة المضافة في الإمارات
const strip = (e) => { const { paid_amount, remaining, paid, created_at, ...row } = e; return row; };

// ---------- اختيار البند: بحث + مجموعات + إضافة بند جديد ----------
function CategoryPicker({ value, onPick }) {
  const { settings, act, t } = useApp();
  const groups = getGroups(settings);
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [adding, setAdding] = useState(false);
  const [ng, setNg] = useState({ group: groups[0].name, name: '' });
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => !q.trim() || i.includes(q.trim()) || g.name.includes(q.trim())) })).filter((g) => g.items.length);
  const pick = (g, i) => { onPick({ group: g, item: i }); setOpen(false); setQ(''); };
  const add = async () => {
    const name = ng.name.trim(); if (!name) return;
    const next = groups.map((g) => (g.name === ng.group && !g.items.includes(name) ? { ...g, items: [...g.items, name] } : g));
    if (await act(() => api.saveRow('settings', { id: 1, data: { ...settings, expense_groups: next } }), t('اتضاف البند ✓'))) { pick(ng.group, name); setAdding(false); setNg({ ...ng, name: '' }); }
  };
  return (
    <div className="picker">
      <button type="button" className="pbtn" onClick={() => setOpen(!open)}>{value.item ? <><b>{value.item}</b> <span className="muted small">· {value.group}</span></> : <span className="muted">{t('اختار البند…')}</span>}<span>▾</span></button>
      {open && <><div className="pback" onClick={() => setOpen(false)} /><div className="panel">
        <input autoFocus placeholder={t('🔍 دوّر على بند…')} value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.map((g) => <div key={g.name}><div className="gname">{g.name}</div><div className="chips">{g.items.map((i) => <button type="button" key={i} className={'chip' + (value.item === i ? ' sel' : '')} onClick={() => pick(g.name, i)}>{i}</button>)}</div></div>)}
        {shown.length === 0 && <div className="muted small" style={{ padding: 8 }}>{t('مفيش بند بالاسم ده — أضفه تحت')}</div>}
        <div className="addrow">{!adding ? <button type="button" className="btn sm" onClick={() => { setAdding(true); setNg({ group: value.group || groups[0].name, name: q }); }}>{t('+ أضف بند جديد')}</button> : <div className="row">
          <select value={ng.group} onChange={(e) => setNg({ ...ng, group: e.target.value })} style={{ width: 150 }}>{groups.map((g) => <option key={g.name}>{g.name}</option>)}</select>
          <input placeholder={t('اسم البند')} value={ng.name} onChange={(e) => setNg({ ...ng, name: e.target.value })} style={{ flex: 1, minWidth: 120 }} />
          <button type="button" className="btn sm pri" onClick={add}>{t('حفظ')}</button></div>}</div>
      </div></>}
    </div>
  );
}

// ---------- مورد جديد من نفس الفورم ----------
function QuickSupplier({ onDone }) {
  const { act, t } = useApp(); const [f, setF] = useState({ name: '', kind: '' });
  return <div className="row" style={{ marginTop: 6 }}>
    <input placeholder={t('اسم المورد')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ flex: 1, minWidth: 130 }} />
    <input list="qs-kinds" placeholder={t('بيورّد إيه؟')} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} style={{ width: 130 }} /><datalist id="qs-kinds">{SUPPLIER_KINDS.map((k) => <option key={k} value={k} />)}</datalist>
    <button type="button" className="btn sm pri" onClick={async () => { if (!f.name.trim()) return; const r = await act(() => api.saveRow('suppliers', { name: f.name.trim(), kind: f.kind.trim() || 'أخرى', phone: '', email: '', address: '', notes: '', active: true }), t('اتضاف المورد ✓')); if (r && r.id) onDone(r.id); else onDone(null); }}>{t('حفظ')}</button>
  </div>;
}

// ---------- فورم المصروف ----------
function ExpenseForm({ e, preset, onClose }) {
  const { data, settings, act, t, lang } = useApp();
  const groups = getGroups(settings);
  const editing = !!e;
  const g0 = e ? groupOf(groups, e.category) : null;
  const [cat, setCat] = useState({ group: e?.group_name || g0?.name || preset?.group || '', item: e?.category || preset?.item || '' });
  const grp = groups.find((g) => g.name === cat.group); const form = grp?.form || 'general';
  const [f, setF] = useState(() => e ? { ...e, meta: e.meta || {} } : { expense_date: iso(), amount: '', supplier_id: '', order_id: '', material_id: '', description: '', reference: '', cheque_type: '', cheque_due_date: '', notes: '', payment_method: 'cash', due_date: addDays(iso(), 14), meta: {} });
  const [mq, setMq] = useState(e?.qty ? String(e.qty) : ''); const [unitLabel, setUnitLabel] = useState(''); const [newPack, setNewPack] = useState(null);
  const [dep, setDep] = useState({ amount: '', method: 'cash', reference: '', cheque_type: '', cheque_due_date: '' });
  const [newSup, setNewSup] = useState(false);
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const credit = f.payment_method === 'credit';
  const mat = data.materials.find((m) => m.id === f.material_id);
  const opts = unitOptions(mat); const u = opts.find((o) => o.label === unitLabel) || opts[0];
  const qtyBase = mat ? (Number(mq) || 0) * (editing ? 1 : (u?.factor || 1)) : 0;
  const bigMeta = mat && mat.unit !== 'pcs' ? [mat.unit === 'g' ? 'كجم' : 'لتر', 1000] : null;
  const supItem = mat && f.supplier_id ? data.supplier_items.find((i) => i.supplier_id === f.supplier_id && i.material_id === mat.id && i.price != null) : null;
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
    if (!cat.item) return act(async () => { throw new Error(t('اختار البند')); });
    if (!(amount > 0)) return act(async () => { throw new Error(t('اكتب المبلغ')); });
    if (form === 'material' && f.material_id && !(qtyBase > 0)) return act(async () => { throw new Error(t('اكتب الكمية المشتراة')); });
    if (credit && !f.due_date) return act(async () => { throw new Error(t('حدد ميعاد دفع الباقي')); });
    if ((Number(f.vat_amount) || 0) > amount + 0.004) return act(async () => { throw new Error(t('الضريبة أكبر من المبلغ')); });
    if (f.payment_method === 'cheque' && f.cheque_type === 'pdc' && !f.cheque_due_date) return act(async () => { throw new Error(t('حدد تاريخ استحقاق الشيك')); });
    const row = { ...strip(f), vat_amount: Math.min(Math.max(Number(f.vat_amount) || 0, 0), amount), category: cat.item, group_name: cat.group, kind: grp?.kind || 'opex', amount, supplier_id: f.supplier_id || null, order_id: f.order_id || null,
      material_id: form === 'material' ? (f.material_id || null) : null, qty: form === 'material' && f.material_id ? (stockLocked ? e.qty : qtyBase) : null, due_date: credit ? f.due_date : null,
      cheque_type: f.payment_method === 'cheque' && f.cheque_type === 'pdc' ? 'pdc' : f.payment_method === 'cheque' ? 'cpc' : null, cheque_due_date: f.payment_method === 'cheque' && f.cheque_type === 'pdc' ? f.cheque_due_date : null };
    if (editing) {
      if (amount + 0.004 < e.paid_amount) return act(async () => { throw new Error(`${t('المبلغ أقل من المدفوع')} (${money(e.paid_amount)})`); });
      if (await act(() => api.saveRow('expenses', row), t('اتحفظ ✓'))) onClose();
    } else if (await act(() => api.recordExpense(row, credit ? dep_ : 0, dep.method), t('اتسجّل ✓'))) onClose();
  };

  return (
    <Modal wide title={editing ? t('تعديل مصروف') : t('مصروف جديد')} onClose={onClose}>
      <div className="form">
        <Field label={t('البند')} req full><CategoryPicker value={cat} onPick={(c) => setCat(c)} /></Field>

        {form === 'material' && <>
          <Field label={t('الصنف (من المخزون) — اختياري لو مش هتربطه')} full>
            <select value={f.material_id || ''} disabled={stockLocked} onChange={(ev) => { setF({ ...f, material_id: ev.target.value }); setUnitLabel(''); setNewPack(null); }}><option value="">{t('— من غير ربط بالمخزون —')}</option>
              {['food', 'packaging', 'other'].map((c) => <optgroup key={c} label={c === 'food' ? t('أكل') : c === 'packaging' ? t('تغليف') : t('أخرى')}>{data.materials.filter((m) => m.category === c && (m.active || m.id === f.material_id)).map((m) => <option key={m.id} value={m.id}>{m.name}{specsText(m) ? ` — ${specsText(m)}` : ''}</option>)}</optgroup>)}</select></Field>
          {mat && <Field label={`${t('الكمية المشتراة')} (${stockLocked ? t(UNIT[mat.unit]) : u?.label})`} req>
            <div className="row" style={{ flexWrap: 'nowrap' }}><input type="number" inputMode="decimal" min="0" step="any" value={mq} disabled={stockLocked} onChange={(ev) => setMq(ev.target.value)} />
              {!stockLocked && <select value={u?.label} onChange={(ev) => { if (ev.target.value === '__new__') setNewPack({ name: '', size: '' }); else { setUnitLabel(ev.target.value); setNewPack(null); } }} style={{ width: 120 }}>{opts.map((o) => <option key={o.label} value={o.label}>{o.label}</option>)}<option value="__new__">{t('+ وحدة جديدة…')}</option></select>}</div>
            {u?.pack && !stockLocked && <span className="muted" style={{ fontSize: 12 }}>1 {u.label} = {fmtQty(u.factor, mat.unit, t)} → {t('الكمية')} = {fmtQty(qtyBase, mat.unit, t)}</span>}
            {newPack && <div className="row" style={{ marginTop: 6 }}>
              <input placeholder={t('اسم الوحدة (كرتونة، شوال…)')} value={newPack.name} onChange={(ev) => setNewPack({ ...newPack, name: ev.target.value })} style={{ flex: 1, minWidth: 120 }} />
              <input type="number" min="0" step="any" placeholder={`${t('فيها كام')} ${t(UNIT[mat.unit])}؟`} value={newPack.size} onChange={(ev) => setNewPack({ ...newPack, size: ev.target.value })} style={{ width: 130 }} />
              <button type="button" className="btn sm pri" onClick={async () => { const nm = newPack.name.trim(); const sz = Number(newPack.size); if (!nm || !(sz > 0)) return act(async () => { throw new Error(t('اكتب اسم الوحدة وكام فيها')); }); if (await act(() => api.saveRow('materials', { id: mat.id, packs: [...(mat.packs || []).filter((k) => k.name !== nm), { name: nm, size: sz }] }), t('اتضافت الوحدة ✓'))) { setUnitLabel(nm); setNewPack(null); } }}>{t('حفظ')}</button></div>}
          </Field>}
          {supItem && (Number(mq) > 0) && <div className="full small" style={{ marginTop: -6 }}>{t('سعر المورد')}: <b>{money(supItem.price)}</b> {t('لكل')} {supItem.unit || t('وحدة')}{supItem.unit === u?.label && <> — <a href="#" onClick={(ev) => { ev.preventDefault(); setF({ ...f, amount: String(Math.round(Number(mq) * Number(supItem.price) * 100) / 100) }); }}>{t('استخدمه')} ({money(Number(mq) * Number(supItem.price))})</a></>}</div>}
        </>}
        {form === 'marketing' && <>
          <Field label={t('المنصة')}><select value={f.meta.platform || ''} onChange={(ev) => setF({ ...f, meta: { ...f.meta, platform: ev.target.value } })}><option value="">{t('— اختار —')}</option>{[...(settings.source_options || []), 'أخرى'].filter((x, i, a) => a.indexOf(x) === i).map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label={t('الحملة')}><input value={f.meta.campaign || ''} onChange={(ev) => setF({ ...f, meta: { ...f.meta, campaign: ev.target.value } })} placeholder={t('مثال: عرض رمضان')} /></Field>
        </>}

        <Field label={form === 'material' && mat ? t('إجمالي السعر المدفوع (درهم)') : t('المبلغ (درهم)')} req><input type="number" inputMode="decimal" min="0" step="0.01" value={f.amount} disabled={stockLocked} onChange={set('amount')} style={{ fontSize: 18, fontWeight: 700 }} /></Field>
        <Field label={t('التاريخ')}><input type="date" value={f.expense_date} onChange={set('expense_date')} /></Field>
        <Field label={t('منها ضريبة القيمة المضافة (VAT)')}>
          <div className="row" style={{ flexWrap: 'nowrap' }}><input type="number" inputMode="decimal" min="0" step="0.01" value={f.vat_amount ?? ''} onChange={set('vat_amount')} placeholder="0" />
            <button type="button" className="btn sm" onClick={() => setF({ ...f, vat_amount: amount > 0 ? String(Math.round(amount * VAT_RATE / (100 + VAT_RATE) * 100) / 100) : '' })}>{VAT_RATE}% {t('شامل')}</button>
            <button type="button" className="btn sm ghost" onClick={() => setF({ ...f, vat_amount: '' })}>{t('من غير')}</button></div>
          <span className="muted" style={{ fontSize: 12 }}>{t('الجزء اللي ضريبة من المبلغ ده (من الفاتورة الضريبية). بيتخصم من الضريبة المستحقة.')}</span>
        </Field>

        {preview && <div className="full banner info" style={{ display: 'block', margin: 0 }}>
          <div>{t('سعر')} {bigMeta ? t(bigMeta[0]) : t(UNIT[mat.unit])}: <b>{money(preview.unit * (bigMeta ? 1000 : 1))}</b>{bigMeta && <> · {t('سعر')} {t(UNIT[mat.unit])}: <b>{num(preview.unit)}</b></>} — {t('متوسط التكلفة الجديد')}: <b>{money(preview.newAvg * (bigMeta ? 1000 : 1))}</b> <span className="muted">({t('كان')} {money(preview.prev * (bigMeta ? 1000 : 1))})</span></div>
          {preview.boxes.map((b) => <div key={b.name}>{t('بوكس')} <b>{b.name}</b> ({fmtQty(b.qty, mat.unit, t)}) = <b>{money(b.cost)}</b> {t('درهم')} · {t('الكمية دي تكفي')} <b>{b.count}</b> {t('بوكس')}</div>)}
          {!preview.boxes.length && <div className="muted small">{t('الصنف ده مش داخل في وصفة أي بوكس.')}</div>}
        </div>}

        <Field label={t('المورد (اختياري)')} full>
          <div className="row" style={{ flexWrap: 'nowrap' }}><select value={f.supplier_id || ''} onChange={set('supplier_id')}><option value="">{t('— من غير مورد —')}</option>{data.suppliers.filter((s) => s.active || s.id === f.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.kind}</option>)}</select>
            <button type="button" className="btn sm" onClick={() => setNewSup(!newSup)}>{t('+ مورد جديد')}</button></div>
          {newSup && <QuickSupplier onDone={(id) => { if (id) setF((x) => ({ ...x, supplier_id: id })); setNewSup(false); }} />}
        </Field>

        {!editing && <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>{t('طريقة الدفع')}</div>
          <div className="tabs" style={{ marginBottom: 8 }}>{[...METHODS.map((m) => [m, PAY_EXP[m]]), ['credit', 'آجل']].map(([k, l]) => <button type="button" key={k} className={'tab' + (f.payment_method === k ? ' on' : '')} onClick={() => setF({ ...f, payment_method: k })}>{t(l)}</button>)}</div>
          {credit && <div className="form">
            <Field label={t('المدفوع الآن (اختياري)')}><input type="number" min="0" step="0.01" value={dep.amount} onChange={(ev) => setDep({ ...dep, amount: ev.target.value })} /></Field>
            <Field label={t('طريقة دفع المقدّم')}><select value={dep.method} onChange={(ev) => setDep({ ...dep, method: ev.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{t(PAY_EXP[m])}</option>)}</select></Field>
            <Field label={t('ميعاد دفع الباقي')} req><input type="date" value={f.due_date || ''} onChange={set('due_date')} /></Field>
            <div className="small" style={{ alignSelf: 'end' }}>{t('الإجمالي')} <b>{money(amount)}</b> − {t('مدفوع')} <b>{money(dep_)}</b> = <b className="bad-t">{t('الباقي')} {money(amount - dep_)}</b> {f.due_date && <span className="muted">{lang === 'en' ? 'on' : 'يوم'} {dateShort(f.due_date)}</span>}</div>
          </div>}
          {!credit && f.payment_method === 'cheque' && <div className="form"><ChequeFields value={f} onChange={setF} /></div>}
        </div>}
        {editing && credit && <Field label={t('ميعاد دفع الباقي')}><input type="date" value={f.due_date || ''} onChange={set('due_date')} /></Field>}
        {editing && f.payment_method === 'cheque' && <ChequeFields value={f} onChange={setF} />}

        <Field label={t('وصف / ملاحظة')} full><input value={f.description || ''} onChange={set('description')} placeholder={t('مثال: مشتريات الأسبوع')} /></Field>
        {f.payment_method !== 'cheque' && <Field label={t('رقم فاتورة')}><input value={f.reference || ''} onChange={set('reference')} /></Field>}
        <Field label={t('مربوط بأوردر (اختياري)')}><select value={f.order_id || ''} onChange={set('order_id')}><option value="">{t('— لا —')}</option>{data.orders.slice(0, 200).map((o) => <option key={o.id} value={o.id}>#{o.order_no} — {o.company || o.customer_name}</option>)}</select></Field>
      </div>
      {stockLocked && <p className="muted small" style={{ marginTop: 8 }}>{t('المصروف ده داخل المخزون، فالمبلغ والكمية مقفولين. لتصحيحهم امسح المصروف (المخزون هيرجع) وسجّله تاني.')}</p>}
      <div className="row" style={{ marginTop: 16 }}>{editing && <button className="btn bad" onClick={async () => { if (confirm(t('تمسح المصروف؟') + (stockLocked ? t(' (هيتخصم من المخزون الكمية اللي دخلت بيه)') : '')) && await act(() => api.deleteExpense(e.id), t('اتمسح'))) onClose(); }}>{t('مسح')}</button>}<span className="sp" /><button className="btn pri lg" onClick={save}>{t('حفظ')}</button></div>
    </Modal>
  );
}

export default function Expenses() {
  const { data, settings, act, openPage, readOnly, t } = useApp();
  const today = iso(); const days = Number(settings.due_alert_days ?? 3);
  const [f, setF] = useState({ month: today.slice(0, 7), cat: '', sup: '', st: '' });
  const [form, setForm] = useState(undefined); const [pay, setPay] = useState(null);
  const sup = (id) => data.suppliers.find((s) => s.id === id);
  const groups = getGroups(settings); const allItems = [...new Set([...groups.flatMap((g) => g.items), ...data.expenses.map((x) => x.category)])];
  const rows = useMemo(() => data.expenses.filter((x) => (!f.month || x.expense_date.slice(0, 7) === f.month) && (!f.cat || x.category === f.cat) && (!f.sup || x.supplier_id === f.sup) && (!f.st || (f.st === 'paid' ? x.paid : !x.paid))).sort((a, b) => b.expense_date.localeCompare(a.expense_date)), [data, f]);
  const total = rows.reduce((s, x) => s + Number(x.amount), 0); const unpaid = rows.reduce((s, x) => s + x.remaining, 0);
  const table = () => [[t('التاريخ'), t('المجموعة'), t('البند'), t('البيان'), t('المورد'), t('الإجمالي'), t('المدفوع'), t('المتبقي'), t('الاستحقاق')], ...rows.map((x) => [x.expense_date, x.group_name || '', x.category, x.description || matLabel(data, x, t), sup(x.supplier_id)?.name || '', Number(x.amount), x.paid_amount, x.remaining, x.due_date || '']), ['', '', '', '', t('الإجمالي'), total, total - unpaid, unpaid, '']];
  return (
    <>
      <div className="top"><h1>{t('المصروفات')}</h1><span className="sp" />
        <button className="btn" onClick={() => exportXlsx(`مصاريف-${f.month || 'الكل'}`, [{ name: 'المصاريف', rows: table(), widths: [12, 16, 16, 28, 20, 12, 12, 12, 12], boldRows: [rows.length + 1] }])}>Excel ⬇</button><button className="btn" onClick={() => exportPdf(t('كشف المصاريف'), f.month || t('كل الفترة'), [{ summary: [[t('إجمالي المصاريف'), money(total)], [t('المتبقي للموردين'), money(unpaid), unpaid ? 'bad' : ''], [t('عدد البنود'), rows.length]], rows: table(), boldRows: [rows.length] }])}>PDF ⬇</button>
        {!readOnly && <button className="btn pri" onClick={() => setForm({})}>{t('+ مصروف')}</button>}</div>
      {alertsBar(data, today, days, t, () => openPage('suppliers'))}

      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi hl"><small>{t('إجمالي المصاريف')}</small><b>{money(total)}</b></div>
        <div className="kpi"><small>{t('متبقي للموردين (آجل)')}</small><b className={unpaid ? 'bad-t' : ''}>{money(unpaid)}</b></div>
        <div className="kpi"><small>{t('عدد البنود')}</small><b>{rows.length}</b></div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} style={{ width: 160 }} />
        <button className="btn sm" onClick={() => setF({ ...f, month: '' })}>{t('كل الشهور')}</button>
        <select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} style={{ width: 160 }}><option value="">{t('كل البنود')}</option>{allItems.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={f.sup} onChange={(e) => setF({ ...f, sup: e.target.value })} style={{ width: 160 }}><option value="">{t('كل الموردين')}</option>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })} style={{ width: 120 }}><option value="">{t('الكل')}</option><option value="paid">{t('مدفوع')}</option><option value="unpaid">{t('آجل')}</option></select>
      </div>
      <div className="card tw">{rows.length === 0 ? <Empty>{t('مفيش مصاريف')}</Empty> : <table><thead><tr><th>{t('التاريخ')}</th><th>{t('البند')}</th><th>{t('البيان')}</th><th>{t('المورد')}</th><th className="num">{t('المبلغ')}</th><th className="num">{t('المتبقي')}</th><th /></tr></thead><tbody>
        {rows.map((x) => <tr key={x.id}>
          <td className="small">{dateShort(x.expense_date)}</td>
          <td><Badge>{x.category}</Badge><div className="muted small">{x.group_name}</div></td>
          <td className="small">{x.description}{x.material_id && <div className="muted">{matLabel(data, x, t)}</div>}{x.meta?.platform && <div className="muted">{x.meta.platform}{x.meta.campaign ? ` · ${x.meta.campaign}` : ''}</div>}{x.payment_method === 'cheque' && <div className="muted">🧾 {x.cheque_type === 'pdc' ? `${t('شيك آجل')}${x.cheque_due_date ? ` · ${dateShort(x.cheque_due_date)}` : ''}` : t('شيك فوري')}{x.deposited && ` · ${t('اتودع')}`}</div>}</td>
          <td className="small">{sup(x.supplier_id)?.name}</td><td className="num b">{money(x.amount)}</td>
          <td className="num">{x.remaining > 0 ? <><b className="bad-t">{money(x.remaining)}</b><div>{dueBadge(x, today, days, t)}</div></> : <Badge kind="ok">{t('مدفوع')}</Badge>}</td>
          <td><div className="row" style={{ justifyContent: 'flex-end' }}>{x.payment_method === 'cheque' && !x.deposited && !readOnly && <button className="btn sm" onClick={() => act(() => api.saveRow('expenses', { id: x.id, deposited: true, deposited_at: iso() }).then(() => printChequeDeposit({ who: sup(x.supplier_id)?.name || x.category, amount: x.amount, reference: x.reference, chequeType: x.cheque_type, dueDate: x.cheque_due_date, paidAt: x.expense_date })), t('اتسجّل الإيداع ✓'))}>{t('تسجيل إيداع')}</button>}{x.remaining > 0 && !readOnly && <button className="btn sm ok" onClick={() => setPay({ list: [x], title: `${t('دفع')}: ${x.category}` })}>{t('ادفع')}</button>}{!readOnly && <button className="btn sm" onClick={() => setForm(x)}>{t('تعديل')}</button>}</div></td></tr>)}
      </tbody></table>}</div>

      {form !== undefined && <ExpenseForm e={form?.id ? form : null} preset={form?.preset} onClose={() => setForm(undefined)} />}
      {pay && <PayModal {...pay} onClose={() => setPay(null)} />}
    </>
  );
}

function alertsBar(data, today, days, t, openSup) {
  const list = data.expenses.filter((e) => !e.paid && e.due_date && e.due_date <= addDays(today, days)).sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (!list.length) return null;
  return <div className="banner bad" style={{ display: 'block' }}>🧾 <b>{t('مستحقات موردين محتاجة دفع:')}</b>
    <div className="chips" style={{ marginTop: 6 }}>{list.slice(0, 6).map((e) => { const s = data.suppliers.find((x) => x.id === e.supplier_id); return <button key={e.id} className="chip" onClick={() => s && openSup(s.id)}>{s?.name || e.category} · {money(e.remaining)} · {e.due_date < today ? t('متأخر') : e.due_date === today ? t('ادفع النهاردة') : dateShort(e.due_date)}</button>; })}</div></div>;
}
