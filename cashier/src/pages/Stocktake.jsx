import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { BIG, addMonths, fmtQty, iso, matCostPerUnit, money, num, UNIT } from '../lib/util.js';
import { Badge } from '../ui.jsx';

// جرد آخر الشهر: بتعدّ كل خامة وتحفظ. بيتحسب منه مخزون آخر الشهر (ومخزون أول الشهر اللي بعده) في الأرباح والخسائر.
export default function Stocktake() {
  const { data, act, user, t } = useApp();
  const [month, setMonth] = useState(iso().slice(0, 7));
  const mats = useMemo(() => data.materials.filter((m) => m.active).sort((a, b) => (a.category === b.category ? a.name.localeCompare(b.name) : a.category.localeCompare(b.category))), [data.materials]);
  const saved = (id) => data.inventory_counts.find((c) => c.month === month && c.material_id === id);
  const init = () => Object.fromEntries(mats.map((m) => { const c = saved(m.id); const bg = BIG[m.unit]; const useBig = bg && (c ? c.qty >= 1000 : Number(m.stock) >= 1000); return [m.id, { big: !!useBig, v: c ? String(bg && useBig ? c.qty / 1000 : c.qty) : '' }]; }));
  const [rows, setRows] = useState(init);
  useEffect(() => { setRows(init()); }, [month, data.inventory_counts.length]);  // eslint-disable-line
  const locked = data.month_locks.some((l) => l.month === month);
  const base = (m) => { const r = rows[m.id]; if (!r || r.v === '') return null; return (Number(r.v) || 0) * (BIG[m.unit] && r.big ? 1000 : 1); };
  const set = (id, patch) => setRows({ ...rows, [id]: { ...rows[id], ...patch } });
  const counted = mats.filter((m) => base(m) != null);
  const total = counted.reduce((s, m) => s + base(m) * matCostPerUnit(m), 0);
  const prev = data.inventory_counts.filter((c) => c.month === addMonths(month, -1)).reduce((s, c) => s + Number(c.value), 0);
  const payload = () => counted.map((m) => ({ material_id: m.id, qty: Math.round(base(m) * 100) / 100 }));
  const fill = () => setRows(Object.fromEntries(mats.map((m) => { const bg = BIG[m.unit]; const useBig = bg && Number(m.stock) >= 1000; return [m.id, { big: !!useBig, v: String(Math.round((useBig ? m.stock / 1000 : m.stock) * 1000) / 1000) }]; })));

  return (
    <>
      <div className="top"><h1>{t('جرد آخر الشهر')}</h1>{locked && <Badge kind="bad">🔒 {t('الشهر مقفول')}</Badge>}<span className="sp" /><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 170 }} /></div>
      <div className="banner info">📋 {t('عدّ كل خامة في آخر يوم في الشهر واكتب الكمية. القيمة بتتحسب بمتوسط تكلفة الخامة. الأرباح والخسائر بياخد مخزون أول الشهر من جرد الشهر اللي قبله.')}</div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi hl"><small>{t('قيمة المخزون المعدود')} ({counted.length} {t('صنف')})</small><b>{money(total)}</b></div>
        <div className="kpi"><small>{t('قيمة جرد الشهر اللي فات')} ({addMonths(month, -1)})</small><b>{prev ? money(prev) : '—'}</b></div>
        <div className="kpi"><small>{t('أصناف لسه ما اتعدّتش')}</small><b>{mats.length - counted.length}</b></div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="btn" disabled={locked} onClick={fill}>{t('املا من رصيد السيستم')}</button><span className="sp" />
        <button className="btn" disabled={locked || !counted.length} onClick={async () => { if (confirm(t('هيتعدّل رصيد المخزون ليطابق العدّ الفعلي للأصناف المعدودة. تكمل؟'))) { await act(async () => { for (const m of counted) { const diff = base(m) - Number(m.stock); if (Math.abs(diff) > 0.004) await api.adjustStock(m.id, diff, `جرد ${month}`); } }, t('اتعدّل رصيد المخزون ✓')); } }}>{t('طبّق العدّ على رصيد المخزون')}</button>
        <button className="btn pri lg" disabled={locked || !counted.length} onClick={() => act(() => api.saveCounts(month, payload()), `${t('اتحفظ جرد')} ${month} ✓`)}>{t('حفظ الجرد')}</button>
      </div>
      <div className="card tw"><table><thead><tr><th>{t('الخامة')}</th><th className="num">{t('رصيد السيستم')}</th><th>{t('العدّ الفعلي')}</th><th className="num">{t('الفرق')}</th><th className="num">{t('القيمة')}</th></tr></thead><tbody>
        {mats.map((m) => { const q = base(m); const diff = q == null ? null : q - Number(m.stock); const bg = BIG[m.unit]; const r = rows[m.id] || { v: '' }; return (
          <tr key={m.id}><td><b>{m.name}</b>{m.category === 'packaging' && <> <Badge kind="gray">{t('تغليف')}</Badge></>}</td>
            <td className="num">{fmtQty(m.stock, m.unit, t)}</td>
            <td><div className="row" style={{ flexWrap: 'nowrap' }}><input type="number" inputMode="decimal" min="0" step="any" disabled={locked} value={r.v} onChange={(e) => set(m.id, { v: e.target.value })} style={{ width: 110 }} />
              {bg ? <select disabled={locked} value={r.big ? 'b' : 's'} onChange={(e) => set(m.id, { big: e.target.value === 'b' })} style={{ width: 82 }}><option value="b">{bg[0]}</option><option value="s">{t(UNIT[m.unit])}</option></select> : <span className="muted small">{t('قطعة')}</span>}</div></td>
            <td className={'num ' + (diff == null ? '' : Math.abs(diff) < 0.005 ? 'ok-t' : 'bad-t b')}>{diff == null ? '—' : Math.abs(diff) < 0.005 ? '✓' : (diff > 0 ? '+' : '') + fmtQty(diff, m.unit, t)}</td>
            <td className="num">{q == null ? '—' : money(q * matCostPerUnit(m))}</td></tr>); })}
      </tbody><tfoot><tr><td colSpan={4}>{t('إجمالي قيمة المخزون المعدود')}</td><td className="num">{money(total)}</td></tr></tfoot></table></div>
      {user.role !== 'owner' && locked && <p className="muted small" style={{ marginTop: 8 }}>{t('الشهر مقفول — المالك بس يقدر يفتحه.')}</p>}
    </>
  );
}
