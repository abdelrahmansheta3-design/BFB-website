import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { addDays, boxCount, customerStats, dateShort, iso, money, paidOf } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';

export default function Reports() {
  const { data, settings, t } = useApp();
  const [month, setMonth] = useState('all');
  const live = data.orders.filter((o) => o.status !== 'cancelled' && !o.is_sample);   // السامبل مش مبيعات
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
    { name: 'المستحقات', rows: posRows(), widths: [26, 18, 18, 18, 20, 14] }, { name: 'أكتر العملاء', rows: [['العميل', 'أوردرات', 'بوكسات', 'المبيعات'], ...topCust.map((c) => [c.name, c.orders, c.boxes, Math.round(c.sales * 100) / 100])], widths: [28, 10, 10, 14] },
    { name: 'حسب المصدر', rows: grp(group('source')), widths: [24, 12, 12, 14] }, { name: 'حسب الاسم', rows: grp(group('attributed_to')), widths: [24, 12, 12, 14] },
  ];
  // ---- المستحقات: لينا (عملاء) وعلينا (موردين) وأعمار الديون ----
  const today = iso(); const daysLate = (d) => Math.round((new Date(today) - new Date(d)) / 864e5);
  const bucket = (d) => { const l = daysLate(d); return l <= 0 ? 0 : l <= 30 ? 1 : l <= 60 ? 2 : 3; };
  const BK = ['لسه ما حلش ميعاده', 'متأخر 1–30 يوم', 'متأخر 31–60 يوم', 'متأخر أكتر من 60 يوم'];
  const recv = useMemo(() => data.orders.filter((o) => o.status !== 'cancelled' && !o.is_sample).map((o) => {
    const rem = Math.max(Number(o.total) - paidOf(data, o.id), 0); const due = (data.dues || []).filter((d) => d.order_id === o.id && !d.paid).map((d) => d.due_date).sort()[0] || o.delivery_date;
    return { o, rem, due, c: data.customers?.find((x) => x.id === o.customer_id) };
  }).filter((x) => x.rem > 0.004), [data]);
  const pay = useMemo(() => data.expenses.filter((e) => e.remaining > 0.004).map((e) => ({ e, rem: e.remaining, due: e.due_date || e.expense_date, s: data.suppliers.find((x) => x.id === e.supplier_id) })), [data]);
  const ag = (list) => { const b = [0, 0, 0, 0]; list.forEach((x) => { b[bucket(x.due)] += x.rem; }); return b; };
  const recvAg = ag(recv), payAg = ag(pay); const recvT = recv.reduce((t, x) => t + x.rem, 0), payT = pay.reduce((t, x) => t + x.rem, 0);
  const topCust = useMemo(() => { const m = {}; scoped.filter((o) => o.status === 'delivered').forEach((o) => { const k = o.customer_id || o.customer_name; m[k] ??= { name: data.customers?.find((c) => c.id === o.customer_id)?.company || o.company || o.customer_name, orders: 0, boxes: 0, sales: 0 }; m[k].orders++; m[k].boxes += boxCount(o); m[k].sales += Number(o.total); }); return Object.values(m).sort((a, b) => b.sales - a.sales).slice(0, 10); }, [scoped, data.customers]);
  const topSup = useMemo(() => { const m = {}; data.expenses.filter((e) => month === 'all' || e.expense_date.slice(0, 7) === month).forEach((e) => { const k = e.supplier_id || '_'; m[k] ??= { name: data.suppliers.find((x) => x.id === e.supplier_id)?.name || 'بدون مورد', buys: 0, amt: 0, rem: 0 }; m[k].buys++; m[k].amt += Number(e.amount); m[k].rem += e.remaining; }); return Object.values(m).sort((a, b) => b.amt - a.amt).slice(0, 10); }, [data, month]);
  const posRows = () => [['البند', ...BK, 'الإجمالي'], ['مستحقات لينا (عملاء)', ...recvAg, recvT], ['مستحقات علينا (موردين)', ...payAg, payT], ['الصافي (لينا − علينا)', ...recvAg.map((v, i) => v - payAg[i]), recvT - payT]].map((r, i) => (i ? r.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)) : r));
  const months = [...new Set(live.map((o) => o.delivery_date.slice(0, 7)))].sort().reverse();
  const Tbl = ({ title, rows }) => (
    <div className="card tw"><h3>{t(title)}</h3><table><thead><tr><th /><th className="num">{t('أوردرات')}</th><th className="num">{t('بوكسات')}</th><th className="num">{t('المبيعات')}</th></tr></thead><tbody>
      {rows.map(([k, v]) => <tr key={k}><td><b>{k}</b></td><td className="num">{v.orders}</td><td className="num">{v.boxes}</td><td className="num b">{money(v.revenue)}</td></tr>)}</tbody></table></div>
  );
  return (
    <>
      <div className="top"><h1>{t('التقارير')}</h1><span className="sp" /><button className="btn" onClick={() => exportXlsx(`تقرير-${month}`, sheets())}>Excel ⬇</button><button className="btn" onClick={() => exportPdf('تقرير المبيعات', month === 'all' ? 'كل الفترة' : month, [{ summary: [['المبيعات', money(totals.rev)], ['البوكسات', totals.boxes], ['المحصّل', money(totals.paid)]] }, { title: 'المستحقات (لينا وعلينا)', rows: posRows() }, { title: 'أكتر العملاء', rows: [['العميل', 'أوردرات', 'بوكسات', 'المبيعات'], ...topCust.map((c) => [c.name, c.orders, c.boxes, Math.round(c.sales * 100) / 100])] }, { title: 'حسب مصدر العميل', rows: grp(group('source')) }, { title: 'حسب الأوردر باسم مين', rows: grp(group('attributed_to')) }])}>PDF ⬇</button><select value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 160 }}><option value="all">{t('كل الفترة')}</option>{months.map((m) => <option key={m}>{m}</option>)}</select></div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi hl"><small>{t('المبيعات')}</small><b>{money(totals.rev)}</b></div>
        <div className="kpi"><small>{t('البوكسات')}</small><b>{totals.boxes}</b></div>
        <div className="kpi"><small>{t('المحصّل')}</small><b className="ok-t">{money(totals.paid)}</b></div>
      </div>
      <div className="card"><h3>{t('المستحقات — لينا وعلينا (لحد النهاردة)')}</h3>
        <div className="grid g3" style={{ marginBottom: 12 }}>
          <div className="kpi"><small>{t('لينا عند العملاء')}</small><b className="ok-t">{money(recvT)}</b></div><div className="kpi"><small>{t('علينا للموردين')}</small><b className="bad-t">{money(payT)}</b></div>
          <div className={'kpi' + (recvT - payT >= 0 ? '' : ' hl')}><small>{t('الصافي (لينا − علينا)')}</small><b>{money(recvT - payT)}</b></div></div>
        <div className="tw"><table><thead><tr><th /><th className="num">{t(BK[0])}</th><th className="num">{t(BK[1])}</th><th className="num">{t(BK[2])}</th><th className="num">{t(BK[3])}</th><th className="num">{t('الإجمالي')}</th></tr></thead><tbody>
          <tr><td><b>{t('لينا (عملاء)')}</b></td>{recvAg.map((v, i) => <td key={i} className={'num ' + (i > 1 && v ? 'bad-t b' : '')}>{money(v)}</td>)}<td className="num b">{money(recvT)}</td></tr>
          <tr><td><b>{t('علينا (موردين)')}</b></td>{payAg.map((v, i) => <td key={i} className={'num ' + (i > 1 && v ? 'bad-t b' : '')}>{money(v)}</td>)}<td className="num b">{money(payT)}</td></tr></tbody></table></div>
        <div className="grid g2" style={{ marginTop: 14 }}>
          <div className="tw"><div className="muted small" style={{ marginBottom: 4 }}>{t('أكتر العملاء شراءً (مبيعات مسلّمة)')}</div><table><tbody>{topCust.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{c.orders} {t('أوردر')} · {c.boxes} {t('بوكس')}</td><td className="num b">{money(c.sales)}</td></tr>)}{!topCust.length && <tr><td className="muted">{t('مفيش مبيعات مسلّمة')}</td></tr>}</tbody></table></div>
          <div className="tw"><div className="muted small" style={{ marginBottom: 4 }}>{t('أكتر الموردين (مشتريات الفترة)')}</div><table><tbody>{topSup.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{c.rem > 0 ? <span className="bad-t">{t('باقي')} {money(c.rem)}</span> : <span className="ok-t">{t('مسدّد')}</span>}</td><td className="num b">{money(c.amt)}</td></tr>)}{!topSup.length && <tr><td className="muted">{t('مفيش مشتريات')}</td></tr>}</tbody></table></div></div>
      </div>
      <div className="card"><h3>{t('عمولة')} {comm.p} ({money(comm.per)} {t('درهم')}/{t('بوكس')} {t('بعد أول')} {comm.thr})</h3>
        <div className="row"><div className="kpi" style={{ flex: 1 }}><small>{t('إجمالي بوكسات باسمه')}</small><b>{comm.n}</b></div><div className="kpi" style={{ flex: 1 }}><small>{t('بوكسات فوق الحد')}</small><b>{comm.extra}</b></div><div className="kpi hl" style={{ flex: 1 }}><small>{t('العمولة المستحقة')}</small><b>{money(comm.amount)}</b></div></div>
        <p className="muted small" style={{ marginTop: 8 }}>{t('محسوبة تراكميًا على كل الأوردرات (غير الملغية). غيّر الاسم والنسبة والحد من الإعدادات.')}</p></div>
      <div className="grid g2" style={{ marginTop: 14 }}><Tbl title="المبيعات حسب مصدر العميل (تراكينج السوشيال)" rows={group('source')} /><Tbl title="المبيعات حسب الأوردر باسم مين" rows={group('attributed_to')} /></div>
    </>
  );
}
