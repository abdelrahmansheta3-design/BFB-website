import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { CAT, materialBoxYield, specsText, dateTime, fmtQty, matCostPerUnit, money, num, stockState, UNIT } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

function Receive({ m, onClose }) {
  const { act, t } = useApp(); const [q, setQ] = useState(''); const [note, setNote] = useState('');
  const bulk = m.unit !== 'pcs'; const [big, setBig] = useState(bulk);
  const mult = bulk && big ? 1000 : 1; const qty = (Number(q) || 0) * mult;
  const bigLabel = m.unit === 'g' ? 'كجم' : 'لتر';
  return (
    <Modal title={`${t('استلام')}: ${m.name}`} onClose={onClose}>
      <p className="muted" style={{ marginBottom: 12 }}>{t('المتاح دلوقتي')}: <b>{fmtQty(m.stock, m.unit, t)}</b></p>
      {bulk && <div className="tabs"><button className={'tab' + (big ? ' on' : '')} onClick={() => setBig(true)}>{t('بال')}{t(bigLabel)}</button><button className={'tab' + (!big ? ' on' : '')} onClick={() => setBig(false)}>{t('بال')}{t(UNIT[m.unit])}</button></div>}
      <div className="form">
        <Field label={`${t('الكمية المستلمة')} (${bulk ? t(big ? bigLabel : UNIT[m.unit]) : t('قطعة')})`} req><input type="number" inputMode="decimal" min="0" step={bulk ? 'any' : 1} autoFocus value={q} onChange={(e) => setQ(e.target.value)} style={{ fontSize: 24, fontWeight: 700 }} /></Field>
        <Field label={t('ملاحظة (رقم فاتورة / المورد)')}><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {qty > 0 && <div className="banner info" style={{ marginTop: 12 }}>{t('هيتضاف')} <b>{fmtQty(qty, m.unit, t)}</b> — {t('المتاح بعد الاستلام')}: <b>{fmtQty(Number(m.stock) + qty, m.unit, t)}</b></div>}
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" disabled={!(qty > 0)} onClick={async () => { if (await act(() => api.receiveStock(m.id, qty, note), t('اتضاف للمخزون ✓'))) onClose(); }}>{t('تأكيد الاستلام')}</button></div>
    </Modal>
  );
}

function Edit({ m, preset, onClose }) {
  const { act, t } = useApp();
  const [f, setF] = useState(m || { name: '', category: 'food', unit: 'g', min_stock: 0, purchase_price: 0, price_per: 1000, supplier: '', active: true, stock: 0, ...preset });
  const [specs, setSpecs] = useState(() => { const r = Object.entries((m || {}).specs || {}); return r.length ? r : (preset?.category === 'packaging' || (!m && f.category === 'packaging')) ? [['المقاس', ''], ['السعة', '']] : []; });
  const [packs, setPacks] = useState(() => ((m || {}).packs || []).map((k) => [k.name, String(k.size)]));
  const [adj, setAdj] = useState('');
  const set = (k, num) => (e) => setF({ ...f, [k]: num ? e.target.value : e.target.value });
  const save = async () => {
    if (!f.name.trim()) return act(async () => { throw new Error(t('اكتب الاسم')); });
    const row = { ...f, min_stock: Number(f.min_stock) || 0, purchase_price: Number(f.purchase_price) || 0, price_per: Number(f.price_per) || 1,
      specs: Object.fromEntries(specs.filter(([k, v]) => k.trim() && String(v).trim()).map(([k, v]) => [k.trim(), String(v).trim()])),
      packs: packs.filter(([n, z]) => n.trim() && Number(z) > 0).map(([n, z]) => ({ name: n.trim(), size: Number(z) })) };
    delete row.created_at;
    if (await act(() => api.saveRow('materials', row), t('اتحفظ ✓'))) onClose();
  };
  return (
    <Modal title={m ? t('تعديل خامة') : t('خامة جديدة')} onClose={onClose}>
      <div className="form">
        <Field label={t('الاسم')} req full><input value={f.name} onChange={set('name')} /></Field>
        <Field label={t('النوع')}><select value={f.category} onChange={set('category')}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></Field>
        <Field label={t('الوحدة')}><select value={f.unit} onChange={set('unit')} disabled={!!m}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></Field>
        <Field label={t('حد التنبيه (لما يوصل ده يظهر تنبيه)')}><input type="number" min="0" value={f.min_stock} onChange={set('min_stock')} /></Field>
        <Field label={t('المورد')}><input value={f.supplier || ''} onChange={set('supplier')} /></Field>
        <Field label={t('سعر الشراء (درهم)')}><input type="number" min="0" step="0.01" value={f.purchase_price} onChange={set('purchase_price')} /></Field>
        <Field label={t('السعر ده لكل كام وحدة؟ (1000 = كجم/لتر، 1 = للقطعة)')}><input type="number" min="1" value={f.price_per} onChange={set('price_per')} /></Field>
        {!m && <Field label={t('الرصيد الافتتاحي')}><input type="number" min="0" value={f.stock} onChange={set('stock')} /></Field>}
        <label className="f"><span>{t('ظاهرة في النظام')}</span><select value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">{t('نعم')}</option><option value="0">{t('لأ (مخفية)')}</option></select></label>
        <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>{t('خصائص الخامة (المقاس، السعة، اللون… — أضف أي خاصية)')}</div>
          {specs.map(([k, v], i) => <div key={i} className="row" style={{ marginBottom: 6, flexWrap: 'nowrap' }}><input placeholder={t('الخاصية')} value={k} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} style={{ width: 150 }} /><input placeholder={t('القيمة')} value={v} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} /><button type="button" className="btn sm ghost bad" onClick={() => setSpecs(specs.filter((_, j) => j !== i))}>✕</button></div>)}
          <div className="row">{['المقاس', 'السعة', 'المادة', 'اللون', 'الماركة'].filter((k) => !specs.some(([x]) => x === k)).map((k) => <button type="button" key={k} className="btn sm" onClick={() => setSpecs([...specs, [k, '']])}>+ {t(k)}</button>)}<button type="button" className="btn sm" onClick={() => setSpecs([...specs, ['', '']])}>{t('+ خاصية تانية')}</button></div></div>
        <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>{t('وحدات الشراء (كرتونة، شوال، دستة… — كام')} {t(UNIT[f.unit])} {t('في الوحدة)')}</div>
          {packs.map(([n, z], i) => <div key={i} className="row" style={{ marginBottom: 6, flexWrap: 'nowrap' }}><input placeholder={t('اسم الوحدة')} value={n} onChange={(e) => setPacks(packs.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} style={{ width: 150 }} /><input type="number" min="0" step="any" placeholder={`${t('فيها كام')} ${t(UNIT[f.unit])}`} value={z} onChange={(e) => setPacks(packs.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} /><button type="button" className="btn sm ghost bad" onClick={() => setPacks(packs.filter((_, j) => j !== i))}>✕</button></div>)}
          <button type="button" className="btn sm" onClick={() => setPacks([...packs, ['', '']])}>{t('+ وحدة شراء')}</button></div>
      </div>
      {m && <div className="card" style={{ marginTop: 16, background: 'var(--cream)', boxShadow: 'none' }}>
        <h3>{t('تعديل المخزون يدويًا (جرد)')}</h3>
        <div className="row"><input type="number" placeholder={t('الرصيد الفعلي الجديد')} value={adj} onChange={(e) => setAdj(e.target.value)} style={{ maxWidth: 220 }} />
          <button className="btn" onClick={async () => { if (adj === '' || Number(adj) < 0) return; if (await act(() => api.adjustStock(m.id, Number(adj) - Number(m.stock), 'جرد'), t('اتعدل ✓'))) onClose(); }}>{t('تحديث الرصيد')}</button></div>
      </div>}
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={save}>{t('حفظ')}</button></div>
    </Modal>
  );
}

export default function Inventory() {
  const { data, isAdmin, alerts, t } = useApp();
  const [cat, setCat] = useState('all'); const [rec, setRec] = useState(null); const [edit, setEdit] = useState(undefined); const [tab, setTab] = useState('stock');
  const [q, setQ] = useState('');
  const list = data.materials.filter((m) => (isAdmin || m.active) && (cat === 'all' || m.category === cat) && (!q.trim() || m.name.includes(q.trim()))).sort((a, b) => (stockState(a) === 'ok') - (stockState(b) === 'ok') || a.name.localeCompare(b.name));
  const kindOf = { receive: ['استلام', 'ok'], consume: ['استهلاك', 'gray'], return: ['إرجاع', ''], adjust: ['جرد', 'warn'] };
  return (
    <>
      <div className="top"><h1>{t('المخزون')}</h1><span className="sp" />{isAdmin && <><button className="btn" onClick={() => setEdit({ preset: { category: 'packaging', unit: 'pcs', price_per: 1 } })}>{t('+ علبة / تغليف')}</button><button className="btn pri" onClick={() => setEdit(null)}>{t('+ خامة جديدة')}</button></>}</div>
      {alerts.low.length > 0 && <div className="banner warn">⚠️ <span><b>{alerts.low.length}</b> {t('صنف محتاج توريد')}: {alerts.low.slice(0, 6).map((m) => m.name).join('، ')}{alerts.low.length > 6 ? '…' : ''}</span></div>}
      <div className="tabs">
        {[['all', 'الكل'], ['food', 'أكل'], ['packaging', 'تغليف']].map(([k, l]) => <button key={k} className={'tab' + (cat === k && tab === 'stock' ? ' on' : '')} onClick={() => { setCat(k); setTab('stock'); }}>{t(l)}</button>)}
        {isAdmin && <button className={'tab' + (tab === 'log' ? ' on' : '')} onClick={() => setTab('log')}>{t('الحركات')}</button>}
      </div>
      {tab === 'stock' && <input placeholder={t('🔍 دوّر على خامة…')} value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12, maxWidth: 360 }} />}
      {tab === 'stock' && !isAdmin ? <div className="mcards">
        {list.map((m) => { const st = stockState(m); const yields = materialBoxYield(data, m); return (
          <div key={m.id} className={'mcard ' + st}>
            <div className="mn">{m.name}{specsText(m) && <small className="muted" style={{ display: 'block', fontWeight: 400 }}>{specsText(m)}</small>}</div>
            <div className="mq">{fmtQty(m.stock, m.unit, t)}</div>
            {yields.length > 0 && <div className="muted small">{yields.map((y) => `${y.box.name} ${num(y.count)}`).join(' · ')}</div>}
            <div>{st === 'out' ? <Badge kind="bad">{t('خلص')}</Badge> : st === 'low' ? <Badge kind="warn">{t('قرّب يخلص')}</Badge> : <Badge kind="ok">{t('تمام')}</Badge>}</div>
            <button className="btn pri" onClick={() => setRec(m)}>{t('+ استلام')}</button>
          </div>); })}
      </div> : tab === 'stock' ? <div className="card tw">
        {list.length === 0 ? <Empty>{t('مفيش خامات')}</Empty> : <table><thead><tr><th>{t('الخامة')}</th><th className="num">{t('المتاح')}</th><th className="num">{t('حد التنبيه')}</th><th>{t('الحالة')}</th>{isAdmin && <th className="num">{t('متوسط التكلفة')}</th>}<th>{t('كام بوكس تعمل بيها')}</th><th /></tr></thead><tbody>
          {list.map((m) => { const s = stockState(m); const yields = materialBoxYield(data, m); return (
            <tr key={m.id} style={{ opacity: m.active ? 1 : .5 }}>
              <td><b>{m.name}</b>{m.category === 'packaging' && <> <Badge kind="gray">{t('تغليف')}</Badge></>}{specsText(m) && <div className="muted small">{specsText(m)}</div>}</td>
              <td className={'num b ' + (s === 'out' ? 'bad-t' : s === 'low' ? 'warn-t' : '')}>{fmtQty(m.stock, m.unit, t)}</td>
              <td className="num muted">{m.min_stock ? fmtQty(m.min_stock, m.unit, t) : '—'}</td>
              <td>{s === 'out' ? <Badge kind="bad">{t('خلص')}</Badge> : s === 'low' ? <Badge kind="warn">{t('قرّب يخلص')}</Badge> : <Badge kind="ok">{t('تمام')}</Badge>}</td>
              {isAdmin && <td className="num muted small">{money(matCostPerUnit(m) * (m.unit === 'pcs' ? 1 : 1000))} / {t(m.unit === 'pcs' ? 'قطعة' : m.unit === 'g' ? 'كجم' : 'لتر')}{Number(m.last_cost) > 0 && <div>{t('آخر شراء')}: {money(Number(m.last_cost) * (m.unit === 'pcs' ? 1 : 1000))}</div>}</td>}
              <td className="small muted">{yields.length === 0 ? '—' : yields.map((y) => `${y.box.name} ${num(y.count)}`).join(' · ')}</td>
              <td><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm pri" onClick={() => setRec(m)}>{t('+ استلام')}</button>{isAdmin && <button className="btn sm" onClick={() => setEdit(m)}>{t('تعديل')}</button>}</div></td>
            </tr>); })}
        </tbody></table>}
      </div> : <div className="card tw"><table><thead><tr><th>{t('الوقت')}</th><th>{t('الخامة')}</th><th>{t('النوع')}</th><th className="num">{t('الكمية')}</th><th>{t('بواسطة')}</th><th>{t('ملاحظة')}</th></tr></thead><tbody>
        {data.stock_movements.map((s) => { const m = data.materials.find((x) => x.id === s.material_id); const k = kindOf[s.kind]; return <tr key={s.id}><td className="small">{dateTime(s.created_at)}</td><td>{m?.name}</td><td><Badge kind={k[1]}>{t(k[0])}</Badge></td><td className={'num b ' + (s.delta < 0 ? 'bad-t' : 'ok-t')}>{s.delta > 0 ? '+' : ''}{fmtQty(s.delta, m?.unit, t)}</td><td className="small">{s.created_by_name}</td><td className="small muted">{s.note}</td></tr>; })}
      </tbody></table></div>}
      {rec && <Receive m={rec} onClose={() => setRec(null)} />}
      {edit !== undefined && <Edit m={edit?.id ? edit : null} preset={edit?.preset} onClose={() => setEdit(undefined)} />}
    </>
  );
}
