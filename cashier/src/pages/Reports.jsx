import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { boxCount, money, paidOf } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';

export default function Reports() {
  const { data, settings } = useApp();
  const [month, setMonth] = useState('all');
  const live = data.orders.filter((o) => o.status !== 'cancelled');
  const scoped = live.filter((o) => month === 'all' || o.delivery_date.slice(0, 7) === month);
  const group = (key) => { const m = {}; scoped.forEach((o) => { const k = o[key] || 'غير محدد'; m[k] ??= { boxes: 0, orders: 0, revenue: 0 }; m[k].boxes += boxCount(o); m[k].orders++; m[k].revenue += Number(o.total); }); return Object.entries(m).sort((a, b) => b[1].revenue - a[1].revenue); };
  const totals = scoped.reduce((s, o) => ({ boxes: s.boxes + boxCount(o), rev: s.rev + Number(o.total), paid: s.paid + paidOf(data, o.id) }), { boxes: 0, rev: 0, paid: 0 });
  // العمولة: لكل بوكس بعد أول N بوكس (تراكمي على كل الأوردرات)
  const comm = useMemo(() => {
    const p = settings.commission_person; const thr = Number(settings.commission_threshold) || 0; const per = Number(settings.commission_per_box) || 0;
    const n = live.filter((o) => o.attributed_to === p).reduce((s, o) => s + boxCount(o), 0);
    return { p, n, thr, per, extra: Math.max(n - thr, 0), amount: Math.max(n - thr, 0) * per };
  }, [live, settings]);
  const grp = (rows) => [['', 'أوردرات', 'بوكسات', 'المبيعات'], ...rows.map(([k, v]) => [k, v.orders, v.boxes, Math.round(v.revenue * 100) / 100])];
  const sheets = () => [
    { name: 'الملخص', rows: [['البند', 'القيمة'], ['المبيعات', totals.rev], ['البوكسات', totals.boxes], ['المحصّل', totals.paid], [`عمولة ${comm.p}`, comm.amount]], widths: [28, 16] },
    { name: 'حسب المصدر', rows: grp(group('source')), widths: [24, 12, 12, 14] }, { name: 'حسب الاسم', rows: grp(group('attributed_to')), widths: [24, 12, 12, 14] },
  ];
  const months = [...new Set(live.map((o) => o.delivery_date.slice(0, 7)))].sort().reverse();
  const Tbl = ({ title, rows }) => (
    <div className="card tw"><h3>{title}</h3><table><thead><tr><th /><th className="num">أوردرات</th><th className="num">بوكسات</th><th className="num">المبيعات</th></tr></thead><tbody>
      {rows.map(([k, v]) => <tr key={k}><td><b>{k}</b></td><td className="num">{v.orders}</td><td className="num">{v.boxes}</td><td className="num b">{money(v.revenue)}</td></tr>)}</tbody></table></div>
  );
  return (
    <>
      <div className="top"><h1>التقارير</h1><span className="sp" /><button className="btn" onClick={() => exportXlsx(`تقرير-${month}`, sheets())}>Excel ⬇</button><button className="btn" onClick={() => exportPdf('تقرير المبيعات', month === 'all' ? 'كل الفترة' : month, [{ summary: [['المبيعات', money(totals.rev)], ['البوكسات', totals.boxes], ['المحصّل', money(totals.paid)]] }, { title: 'حسب مصدر العميل', rows: grp(group('source')) }, { title: 'حسب الأوردر باسم مين', rows: grp(group('attributed_to')) }])}>PDF ⬇</button><select value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 160 }}><option value="all">كل الفترة</option>{months.map((m) => <option key={m}>{m}</option>)}</select></div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi hl"><small>المبيعات</small><b>{money(totals.rev)}</b></div>
        <div className="kpi"><small>البوكسات</small><b>{totals.boxes}</b></div>
        <div className="kpi"><small>المحصّل</small><b className="ok-t">{money(totals.paid)}</b></div>
      </div>
      <div className="card"><h3>عمولة {comm.p} ({money(comm.per)} درهم/بوكس بعد أول {comm.thr})</h3>
        <div className="row"><div className="kpi" style={{ flex: 1 }}><small>إجمالي بوكسات باسمه</small><b>{comm.n}</b></div><div className="kpi" style={{ flex: 1 }}><small>بوكسات فوق الحد</small><b>{comm.extra}</b></div><div className="kpi hl" style={{ flex: 1 }}><small>العمولة المستحقة</small><b>{money(comm.amount)}</b></div></div>
        <p className="muted small" style={{ marginTop: 8 }}>محسوبة تراكميًا على كل الأوردرات (غير الملغية). غيّر الاسم والنسبة والحد من الإعدادات.</p></div>
      <div className="grid g2" style={{ marginTop: 14 }}><Tbl title="المبيعات حسب مصدر العميل (تراكينج السوشيال)" rows={group('source')} /><Tbl title="المبيعات حسب الأوردر باسم مين" rows={group('attributed_to')} /></div>
    </>
  );
}
