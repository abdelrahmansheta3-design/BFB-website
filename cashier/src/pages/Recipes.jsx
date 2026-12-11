import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { matCostPerUnit, money, num, UNIT } from '../lib/util.js';
import { Badge, Field, Modal, Stepper } from '../ui.jsx';

function BoxEdit({ b, onClose }) {
  const { act, t } = useApp(); const [f, setF] = useState(b || { name: '', description: '', price: 0, active: true, sort: 9 });
  return (
    <Modal title={b ? t('تعديل بوكس') : t('بوكس جديد')} onClose={onClose}>
      <div className="form">
        <Field label={t('اسم البوكس')} req full><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('الوصف')} full><input value={f.description || ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={t('سعر البيع (درهم)')}><input type="number" min="0" step="0.5" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label={t('الحالة')}><select value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">{t('شغّال')}</option><option value="0">{t('متوقف')}</option></select></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={async () => { if (!f.name.trim()) return; if (await act(() => api.saveRow('boxes', { ...f, price: Number(f.price) || 0 }), t('اتحفظ ✓'))) onClose(); }}>{t('حفظ')}</button></div>
    </Modal>
  );
}

export default function Recipes() {
  const { data, isAdmin, act, t } = useApp();
  const [edit, setEdit] = useState(undefined); const [add, setAdd] = useState('');
  const boxes = data.boxes.filter((b) => isAdmin || b.active);
  const q = (box, mid) => data.box_items.find((x) => x.box_id === box && x.material_id === mid)?.qty;
  const used = data.materials.filter((m) => boxes.some((b) => q(b.id, m.id) != null));
  const unusedActive = data.materials.filter((m) => m.active && !used.includes(m));
  const setQty = (box, mid, v) => act(async () => {
    if (v === '' || Number(v) <= 0) { const r = data.box_items.find((x) => x.box_id === box && x.material_id === mid); if (r) await api.deleteRow('box_items', r.id); }
    else await api.saveRow('box_items', { box_id: box, material_id: mid, qty: Number(v) });
  });
  const cost = (box) => data.box_items.filter((x) => x.box_id === box).reduce((s, x) => { const m = data.materials.find((y) => y.id === x.material_id); return s + (m ? matCostPerUnit(m) * x.qty : 0); }, 0);
  const foodCost = (box) => data.box_items.filter((x) => x.box_id === box).reduce((s, x) => { const m = data.materials.find((y) => y.id === x.material_id); return s + (m && m.category === 'food' ? matCostPerUnit(m) * x.qty : 0); }, 0);
  const step = (m) => m.unit === 'pcs' ? 1 : 5;
  return (
    <>
      <div className="top"><h1>{t('البوكسات والكميات')}</h1><span className="sp" />{isAdmin && <button className="btn pri" onClick={() => setEdit(null)}>{t('+ بوكس جديد')}</button>}</div>
      <p className="muted small" style={{ marginBottom: 12 }}>{t('الكميات لكل بوكس واحد (جرام / مل / قطعة).')} {isAdmin ? t('عدّل أي رقم وبيتحفظ علطول — والمخزون بيتخصم على أساسه.') : t('للقراءة فقط — التعديل للمالك والمدير.')}</p>
      <div className="card tw">
        <table className="mat">
          <thead><tr><th>{t('الخامة')}</th>{boxes.map((b) => <th key={b.id} className="num">{b.name}{!b.active && ` (${t('متوقف')})`}{isAdmin && <> <a href="#" onClick={(e) => { e.preventDefault(); setEdit(b); }}>✎</a></>}</th>)}</tr></thead>
          <tbody>
            {used.map((m) => <tr key={m.id}><td>{m.name} <span className="muted small">({t(UNIT[m.unit])})</span></td>
              {boxes.map((b) => <td key={b.id} className="num">{isAdmin ? <><Stepper value={q(b.id, m.id) ?? ''} step={step(m)} onChange={(v) => setQty(b.id, m.id, v)} /> <span className="muted small">{t(UNIT[m.unit])}</span></> : (q(b.id, m.id) != null ? <b>{q(b.id, m.id)} <span className="muted small">{t(UNIT[m.unit])}</span></b> : '—')}</td>)}</tr>)}
          </tbody>
          {isAdmin && <tfoot>
            <tr><td>{t('تكلفة الأكل')}</td>{boxes.map((b) => <td key={b.id} className="num">{money(foodCost(b.id))}</td>)}</tr>
            <tr><td>{t('التكلفة بالتغليف')}</td>{boxes.map((b) => <td key={b.id} className="num">{money(cost(b.id))}</td>)}</tr>
            <tr><td>{t('سعر البيع')}</td>{boxes.map((b) => <td key={b.id} className="num">{money(b.price)}</td>)}</tr>
            <tr><td>{t('هامش الربح')}</td>{boxes.map((b) => { const p = b.price - cost(b.id); return <td key={b.id} className={'num ' + (p >= 0 ? 'ok-t' : 'bad-t')}>{money(p)} {b.price > 0 && <span className="small">({Math.round((p / b.price) * 100)}%)</span>}</td>; })}</tr>
          </tfoot>}
        </table>
      </div>
      {isAdmin && <div className="card"><h3>{t('أضف خامة للبوكسات')}</h3><div className="row">
        <select value={add} onChange={(e) => setAdd(e.target.value)} style={{ maxWidth: 320 }}><option value="">{t('اختار خامة…')}</option>{unusedActive.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <button className="btn" disabled={!add} onClick={() => { const m = data.materials.find((x) => x.id === add); setQty(boxes[0].id, add, step(m) * (m.unit === 'pcs' ? 1 : 2)); setAdd(''); }}>{t('أضفها لـ')} {boxes[0]?.name}</button>
        <span className="muted small">{t('وبعدين عدّل الكمية في باقي البوكسات')}</span></div></div>}
      {edit !== undefined && <BoxEdit b={edit} onClose={() => setEdit(undefined)} />}
    </>
  );
}
