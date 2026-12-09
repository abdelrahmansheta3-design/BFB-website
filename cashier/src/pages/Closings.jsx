import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { addDays, boxCount, dateShort, dateTime, iso } from '../lib/util.js';
import { Badge, Empty } from '../ui.jsx';

// للمالك والمدير: سجل تقفيلات الكاشير (مش بيتعدّل) + أيام فيها أوردرات من غير تقفيل
export default function Closings() {
  const { data } = useApp(); const [onlyDiff, setOnlyDiff] = useState(false); const [open, setOpen] = useState(null);
  const today = iso();
  const rows = data.day_closings.filter((c) => !onlyDiff || c.discrepancy);
  const missing = useMemo(() => {
    const out = [];
    for (let i = 0; i <= 14; i++) { const d = addDays(today, -i); const os = data.orders.filter((o) => o.delivery_date === d && o.status === 'delivered'); if (os.length && !data.day_closings.some((c) => c.date === d)) out.push({ d, n: os.length, boxes: os.reduce((s, o) => s + boxCount(o), 0) }); }
    return out;
  }, [data, today]);
  const ord = (id) => data.orders.find((o) => o.id === id);
  return (
    <>
      <div className="top"><h1>تقفيل الكاشير</h1><span className="sp" /><label className="chk"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /><span>الفروق بس</span></label></div>
      <div className="banner info">✍️ التقفيل بيتسجّل بالاسم والوقت والعدد اللي الكاشير أكّده، وما حدش يقدر يعدّله أو يمسحه — حتى إنتم.</div>
      {missing.length > 0 && <div className="banner bad" style={{ display: 'block' }}>⛔ <b>أيام فيها أوردرات اتسلّمت من غير تقفيل:</b><div className="chips" style={{ marginTop: 6 }}>{missing.map((m) => <span key={m.d} className="chip">{dateShort(m.d)} · {m.n} أوردر · {m.boxes} بوكس</span>)}</div></div>}
      <div className="card tw">{rows.length === 0 ? <Empty>مفيش تقفيلات</Empty> : <table><thead><tr><th>اليوم</th><th>الكاشير</th><th className="num">السيستم</th><th className="num">أكّد</th><th>الحالة</th><th>وقت التقفيل</th><th /></tr></thead><tbody>
        {rows.map((c) => { const reasons = Object.entries(c.details?.reasons || {}); return (<React.Fragment key={c.id}>
          <tr style={{ background: c.discrepancy ? '#FDE7E4' : undefined, cursor: 'pointer' }} onClick={() => setOpen(open === c.id ? null : c.id)}>
            <td><b>{dateShort(c.date)}</b></td><td>{c.user_name}</td><td className="num">{c.expected_count}</td><td className="num b">{c.confirmed_count}</td>
            <td>{c.discrepancy ? <Badge kind="red">فرق {c.confirmed_count - c.expected_count > 0 ? '+' : ''}{c.confirmed_count - c.expected_count}</Badge> : <Badge kind="ok">مطابق</Badge>}{reasons.length > 0 && <> <Badge kind="warn">{reasons.length} ما اتسلّمش</Badge></>}</td>
            <td className="small">{dateTime(c.created_at)}</td><td className="muted small">{open === c.id ? '▲' : '▼'}</td></tr>
          {open === c.id && <tr><td colSpan={7} style={{ background: 'var(--cream)' }}>
            {c.notes && <div className="note" style={{ marginBottom: 8 }}>📝 {c.notes}</div>}
            {Object.keys(c.details?.boxes || {}).length > 0 && <div className="chips" style={{ marginBottom: 8 }}>{Object.entries(c.details.boxes).map(([k, v]) => <span key={k} className="chip"><b>{v}</b> × {k}</span>)}</div>}
            {reasons.map(([id, r]) => { const o = ord(id); return <div key={id} className="small">• أوردر <b>#{o?.order_no}</b> {o && (o.company || o.customer_name)} — {r}</div>; })}
            {!c.notes && !reasons.length && <span className="muted small">مفيش ملاحظات.</span>}</td></tr>}
        </React.Fragment>); })}
      </tbody></table>}</div>
    </>
  );
}
