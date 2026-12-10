import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { CAT, materialBoxYield, specsText, dateTime, fmtQty, matCostPerUnit, money, num, stockState, UNIT } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

function Receive({ m, onClose }) {
  const { act } = useApp(); const [q, setQ] = useState(''); const [note, setNote] = useState('');
  const bulk = m.unit !== 'pcs'; const [big, setBig] = useState(bulk);
  const mult = bulk && big ? 1000 : 1; const qty = (Number(q) || 0) * mult;
  const bigLabel = m.unit === 'g' ? 'كجم' : 'لتر';
  return (
    <Modal title={`استلام: ${m.name}`} onClose={onClose}>
      <p className="muted" style={{ marginBottom: 12 }}>المتاح دلوقتي: <b>{fmtQty(m.stock, m.unit)}</b></p>
      {bulk && <div className="tabs"><button className={'tab' + (big ? ' on' : '')} onClick={() => setBig(true)}>بال{bigLabel}</button><button className={'tab' + (!big ? ' on' : '')} onClick={() => setBig(false)}>بال{UNIT[m.unit]}</button></div>}
      <div className="form">
        <Field label={`الكمية المستلمة (${bulk ? (big ? bigLabel : UNIT[m.unit]) : 'قطعة'})`} req><input type="number" inputMode="decimal" min="0" step={bulk ? 'any' : 1} autoFocus value={q} onChange={(e) => setQ(e.target.value)} style={{ fontSize: 24, fontWeight: 700 }} /></Field>
        <Field label="ملاحظة (رقم فاتورة / المورد)"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {qty > 0 && <div className="banner info" style={{ marginTop: 12 }}>هيتضاف <b>{fmtQty(qty, m.unit)}</b> — المتاح بعد الاستلام: <b>{fmtQty(Number(m.stock) + qty, m.unit)}</b></div>}
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" disabled={!(qty > 0)} onClick={async () => { if (await act(() => api.receiveStock(m.id, qty, note), 'اتضاف للمخزون ✓')) onClose(); }}>تأكيد الاستلام</button></div>
    </Modal>
  );
}

function Edit({ m, preset, onClose }) {
  const { act } = useApp();
  const [f, setF] = useState(m || { name: '', category: 'food', unit: 'g', min_stock: 0, purchase_price: 0, price_per: 1000, supplier: '', active: true, stock: 0, ...preset });
  const [specs, setSpecs] = useState(() => { const r = Object.entries((m || {}).specs || {}); return r.length ? r : (preset?.category === 'packaging' || (!m && f.category === 'packaging')) ? [['المقاس', ''], ['السعة', '']] : []; });
  const [packs, setPacks] = useState(() => ((m || {}).packs || []).map((k) => [k.name, String(k.size)]));
  const [adj, setAdj] = useState('');
  const set = (k, num) => (e) => setF({ ...f, [k]: num ? e.target.value : e.target.value });
  const save = async () => {
    if (!f.name.trim()) return act(async () => { throw new Error('اكتب الاسم'); });
    const row = { ...f, min_stock: Number(f.min_stock) || 0, purchase_price: Number(f.purchase_price) || 0, price_per: Number(f.price_per) || 1,
      specs: Object.fromEntries(specs.filter(([k, v]) => k.trim() && String(v).trim()).map(([k, v]) => [k.trim(), String(v).trim()])),
      packs: packs.filter(([n, z]) => n.trim() && Number(z) > 0).map(([n, z]) => ({ name: n.trim(), size: Number(z) })) };
    delete row.created_at;
    if (await act(() => api.saveRow('materials', row), 'اتحفظ ✓')) onClose();
  };
  return (
    <Modal title={m ? 'تعديل خامة' : 'خامة جديدة'} onClose={onClose}>
      <div className="form">
        <Field label="الاسم" req full><input value={f.name} onChange={set('name')} /></Field>
        <Field label="النوع"><select value={f.category} onChange={set('category')}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="الوحدة"><select value={f.unit} onChange={set('unit')} disabled={!!m}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="حد التنبيه (لما يوصل ده يظهر تنبيه)"><input type="number" min="0" value={f.min_stock} onChange={set('min_stock')} /></Field>
        <Field label="المورد"><input value={f.supplier || ''} onChange={set('supplier')} /></Field>
        <Field label="سعر الشراء (درهم)"><input type="number" min="0" step="0.01" value={f.purchase_price} onChange={set('purchase_price')} /></Field>
        <Field label="السعر ده لكل كام وحدة؟ (1000 = كجم/لتر، 1 = للقطعة)"><input type="number" min="1" value={f.price_per} onChange={set('price_per')} /></Field>
        {!m && <Field label="الرصيد الافتتاحي"><input type="number" min="0" value={f.stock} onChange={set('stock')} /></Field>}
        <label className="f"><span>ظاهرة في النظام</span><select value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">نعم</option><option value="0">لأ (مخفية)</option></select></label>
        <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>خصائص الخامة (المقاس، السعة، اللون… — أضف أي خاصية)</div>
          {specs.map(([k, v], i) => <div key={i} className="row" style={{ marginBottom: 6, flexWrap: 'nowrap' }}><input placeholder="الخاصية" value={k} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} style={{ width: 150 }} /><input placeholder="القيمة" value={v} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} /><button type="button" className="btn sm ghost bad" onClick={() => setSpecs(specs.filter((_, j) => j !== i))}>✕</button></div>)}
          <div className="row">{['المقاس', 'السعة', 'المادة', 'اللون', 'الماركة'].filter((k) => !specs.some(([x]) => x === k)).map((k) => <button type="button" key={k} className="btn sm" onClick={() => setSpecs([...specs, [k, '']])}>+ {k}</button>)}<button type="button" className="btn sm" onClick={() => setSpecs([...specs, ['', '']])}>+ خاصية تانية</button></div></div>
        <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>وحدات الشراء (كرتونة، شوال، دستة… — كام {UNIT[f.unit]} في الوحدة)</div>
          {packs.map(([n, z], i) => <div key={i} className="row" style={{ marginBottom: 6, flexWrap: 'nowrap' }}><input placeholder="اسم الوحدة" value={n} onChange={(e) => setPacks(packs.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} style={{ width: 150 }} /><input type="number" min="0" step="any" placeholder={`فيها كام ${UNIT[f.unit]}`} value={z} onChange={(e) => setPacks(packs.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} /><button type="button" className="btn sm ghost bad" onClick={() => setPacks(packs.filter((_, j) => j !== i))}>✕</button></div>)}
          <button type="button" className="btn sm" onClick={() => setPacks([...packs, ['', '']])}>+ وحدة شراء</button></div>
      </div>
      {m && <div className="card" style={{ marginTop: 16, background: 'var(--cream)', boxShadow: 'none' }}>
        <h3>تعديل المخزون يدويًا (جرد)</h3>
        <div className="row"><input type="number" placeholder="الرصيد الفعلي الجديد" value={adj} onChange={(e) => setAdj(e.target.value)} style={{ maxWidth: 220 }} />
          <button className="btn" onClick={async () => { if (adj === '' || Number(adj) < 0) return; if (await act(() => api.adjustStock(m.id, Number(adj) - Number(m.stock), 'جرد'), 'اتعدل ✓')) onClose(); }}>تحديث الرصيد</button></div>
      </div>}
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={save}>حفظ</button></div>
    </Modal>
  );
}

export default function Inventory() {
  const { data, isAdmin, alerts } = useApp();
  const [cat, setCat] = useState('all'); const [rec, setRec] = useState(null); const [edit, setEdit] = useState(undefined); const [tab, setTab] = useState('stock');
  const [q, setQ] = useState('');
  const list = data.materials.filter((m) => (isAdmin || m.active) && (cat === 'all' || m.category === cat) && (!q.trim() || m.name.includes(q.trim()))).sort((a, b) => (stockState(a) === 'ok') - (stockState(b) === 'ok') || a.name.localeCompare(b.name));
  const kindOf = { receive: ['استلام', 'ok'], consume: ['استهلاك', 'gray'], return: ['إرجاع', ''], adjust: ['جرد', 'warn'] };
  return (
    <>
      <div className="top"><h1>المخزون</h1><span className="sp" />{isAdmin && <><button className="btn" onClick={() => setEdit({ preset: { category: 'packaging', unit: 'pcs', price_per: 1 } })}>+ علبة / تغليف</button><button className="btn pri" onClick={() => setEdit(null)}>+ خامة جديدة</button></>}</div>
      {alerts.low.length > 0 && <div className="banner warn">⚠️ <span><b>{alerts.low.length}</b> صنف محتاج توريد: {alerts.low.slice(0, 6).map((m) => m.name).join('، ')}{alerts.low.length > 6 ? '…' : ''}</span></div>}
      <div className="tabs">
        {[['all', 'الكل'], ['food', 'أكل'], ['packaging', 'تغليف']].map(([k, l]) => <button key={k} className={'tab' + (cat === k && tab === 'stock' ? ' on' : '')} onClick={() => { setCat(k); setTab('stock'); }}>{l}</button>)}
        {isAdmin && <button className={'tab' + (tab === 'log' ? ' on' : '')} onClick={() => setTab('log')}>الحركات</button>}
      </div>
      {tab === 'stock' && <input placeholder="🔍 دوّر على خامة…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12, maxWidth: 360 }} />}
      {tab === 'stock' && !isAdmin ? <div className="mcards">
        {list.map((m) => { const st = stockState(m); const yields = materialBoxYield(data, m); return (
          <div key={m.id} className={'mcard ' + st}>
            <div className="mn">{m.name}{specsText(m) && <small className="muted" style={{ display: 'block', fontWeight: 400 }}>{specsText(m)}</small>}</div>
            <div className="mq">{fmtQty(m.stock, m.unit)}</div>
            {yields.length > 0 && <div className="muted small">{yields.map((y) => `${y.box.name} ${num(y.count)}`).join(' · ')}</div>}
            <div>{st === 'out' ? <Badge kind="bad">خلص</Badge> : st === 'low' ? <Badge kind="warn">قرّب يخلص</Badge> : <Badge kind="ok">تمام</Badge>}</div>
            <button className="btn pri" onClick={() => setRec(m)}>+ استلام</button>
          </div>); })}
      </div> : tab === 'stock' ? <div className="card tw">
        {list.length === 0 ? <Empty>مفيش خامات</Empty> : <table><thead><tr><th>الخامة</th><th className="num">المتاح</th><th className="num">حد التنبيه</th><th>الحالة</th>{isAdmin && <th className="num">متوسط التكلفة</th>}<th>كام بوكس تعمل بيها</th><th /></tr></thead><tbody>
          {list.map((m) => { const s = stockState(m); const yields = materialBoxYield(data, m); return (
            <tr key={m.id} style={{ opacity: m.active ? 1 : .5 }}>
              <td><b>{m.name}</b>{m.category === 'packaging' && <> <Badge kind="gray">تغليف</Badge></>}{specsText(m) && <div className="muted small">{specsText(m)}</div>}</td>
              <td className={'num b ' + (s === 'out' ? 'bad-t' : s === 'low' ? 'warn-t' : '')}>{fmtQty(m.stock, m.unit)}</td>
              <td className="num muted">{m.min_stock ? fmtQty(m.min_stock, m.unit) : '—'}</td>
              <td>{s === 'out' ? <Badge kind="bad">خلص</Badge> : s === 'low' ? <Badge kind="warn">قرّب يخلص</Badge> : <Badge kind="ok">تمام</Badge>}</td>
              {isAdmin && <td className="num muted small">{money(matCostPerUnit(m) * (m.unit === 'pcs' ? 1 : 1000))} / {m.unit === 'pcs' ? 'قطعة' : m.unit === 'g' ? 'كجم' : 'لتر'}{Number(m.last_cost) > 0 && <div>آخر شراء: {money(Number(m.last_cost) * (m.unit === 'pcs' ? 1 : 1000))}</div>}</td>}
              <td className="small muted">{yields.length === 0 ? '—' : yields.map((y) => `${y.box.name} ${num(y.count)}`).join(' · ')}</td>
              <td><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm pri" onClick={() => setRec(m)}>+ استلام</button>{isAdmin && <button className="btn sm" onClick={() => setEdit(m)}>تعديل</button>}</div></td>
            </tr>); })}
        </tbody></table>}
      </div> : <div className="card tw"><table><thead><tr><th>الوقت</th><th>الخامة</th><th>النوع</th><th className="num">الكمية</th><th>بواسطة</th><th>ملاحظة</th></tr></thead><tbody>
        {data.stock_movements.map((s) => { const m = data.materials.find((x) => x.id === s.material_id); const k = kindOf[s.kind]; return <tr key={s.id}><td className="small">{dateTime(s.created_at)}</td><td>{m?.name}</td><td><Badge kind={k[1]}>{k[0]}</Badge></td><td className={'num b ' + (s.delta < 0 ? 'bad-t' : 'ok-t')}>{s.delta > 0 ? '+' : ''}{fmtQty(s.delta, m?.unit)}</td><td className="small">{s.created_by_name}</td><td className="small muted">{s.note}</td></tr>; })}
      </tbody></table></div>}
      {rec && <Receive m={rec} onClose={() => setRec(null)} />}
      {edit !== undefined && <Edit m={edit?.id ? edit : null} preset={edit?.preset} onClose={() => setEdit(undefined)} />}
    </>
  );
}
