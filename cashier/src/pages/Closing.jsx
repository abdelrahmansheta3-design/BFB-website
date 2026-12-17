import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { COMM_ITEM, HR_ITEM, addDays, addMonths, boxCount, dateShort, getGroups, iso, matCostPerUnit, money } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';
import { Badge } from '../ui.jsx';

const Check = ({ on, set, label, right, sub, disabled }) => (
  <label className="chk" style={disabled ? { opacity: .5 } : null}><input type="checkbox" disabled={disabled} checked={on} onChange={(e) => set(e.target.checked)} /><span>{label}{sub && <small className="muted"> {sub}</small>}</span><b className="num">{right}</b></label>
);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export default function Closing() {
  const { data, settings, user, act, readOnly, t } = useApp();
  const today = iso(); const groups = getGroups(settings);
  const [scope, setScope] = useState('month');
  const [month, setMonth] = useState(addMonths(today.slice(0, 7), 0));
  const [from, setFrom] = useState(today.slice(0, 8) + '01'); const [to, setTo] = useState(today);
  const [picked, setPicked] = useState([]);
  const [offCats, setOffCats] = useState([]); const [offSup, setOffSup] = useState([]); const [offVeh, setOffVeh] = useState([]);
  const [salaries, setSalaries] = useState(true); const [comm, setComm] = useState(true);
  const [capOn, setCapOn] = useState([]); const [openZero, setOpenZero] = useState(false);
  const [vatOn, setVatOn] = useState(true);   // ضريبة القيمة المضافة: السعر شامل الضريبة
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const orderScope = scope === 'orders'; const monthScope = scope === 'month';
  const inPeriod = (d) => scope === 'all' || (monthScope ? d.slice(0, 7) === month : d >= from && d <= to);
  const periodLabel = monthScope ? month : scope === 'range' ? `${from} → ${to}` : scope === 'all' ? t('كل الفترة') : `${picked.length} ${t('أوردر محدد')}`;
  const locked = monthScope && data.month_locks.some((l) => l.month === month);

  // ---------- الإيراد ----------
  const deliveredAll = useMemo(() => data.orders.filter((o) => o.status === 'delivered' && (orderScope ? picked.includes(o.id) : inPeriod(o.delivery_date))).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date)), [data, scope, month, from, to, picked]);   // بالسامبل (للتكلفة)
  const orders = useMemo(() => deliveredAll.filter((o) => !o.is_sample), [deliveredAll]);   // للإيراد: من غير سامبل
  const S = useMemo(() => ({ gross: orders.reduce((s, o) => s + Number(o.subtotal), 0), disc: orders.reduce((s, o) => s + Number(o.discount), 0), revenue: orders.reduce((s, o) => s + Number(o.total), 0), boxes: orders.reduce((s, o) => s + boxCount(o), 0) }), [orders]);

  // ---------- استهلاك الوصفات (بتكلفة متجمّدة وقت التسليم) ----------
  const consumption = useMemo(() => {
    let t = 0, live = 0, smp = 0;
    const liveCost = (boxId) => data.box_items.filter((b) => b.box_id === boxId).reduce((s, b) => { const m = data.materials.find((x) => x.id === b.material_id); return s + (m ? matCostPerUnit(m) * b.qty : 0); }, 0);
    deliveredAll.forEach((o) => (o.order_items || []).forEach((i) => { let c; if (i.cost_snapshot != null) c = Number(i.cost_snapshot) * i.qty; else { c = liveCost(i.box_id) * i.qty; live += i.qty; } t += c; if (o.is_sample) smp += c; }));
    return { total: t, liveBoxes: live, sample: smp };
  }, [deliveredAll, data]);

  // ---------- COGS بالجرد (للشهر بس) ----------
  const cnt = (m) => data.inventory_counts.filter((c) => c.month === m);
  const prevM = addMonths(month, -1);
  const hasClose = monthScope && cnt(month).length > 0; const hasOpen = monthScope && cnt(prevM).length > 0;
  const opening = hasOpen ? cnt(prevM).reduce((s, c) => s + Number(c.value), 0) : 0; const closing = cnt(month).reduce((s, c) => s + Number(c.value), 0);
  const goodsList = data.expenses.filter((x) => x.kind === 'goods' && (orderScope ? picked.includes(x.order_id) : inPeriod(x.expense_date)));
  const purchases = goodsList.reduce((s, x) => s + Number(x.amount), 0);
  const countMode = monthScope && hasClose && (hasOpen || openZero);
  const cogsCount = opening + purchases - closing;
  const cogs = countMode ? cogsCount : consumption.total;
  const shrink = countMode ? cogsCount - consumption.total : 0;
  const gross = S.revenue - cogs;

  // ---------- مصاريف التشغيل ----------
  const scoped = data.expenses.filter((x) => (x.kind === 'opex' || x.kind === 'capital') && (orderScope ? picked.includes(x.order_id) : inPeriod(x.expense_date)));
  const supOk = (x) => !offSup.includes(x.supplier_id || '_none'); const vehOk = (x) => !offVeh.includes(x.vehicle_id || '_none');
  const dupSkip = (x) => (salaries && !orderScope && x.category === HR_ITEM) || (comm && !orderScope && x.category === COMM_ITEM);
  const opexPool = scoped.filter((x) => x.kind === 'opex' && supOk(x) && vehOk(x));
  const byCat = (list) => { const m = {}; list.forEach((x) => { m[x.category] = (m[x.category] || 0) + Number(x.amount); }); return m; };
  const catTotals = byCat(opexPool);
  const opexItems = [...new Set([...groups.filter((g) => g.kind === 'opex').flatMap((g) => g.items), ...Object.keys(catTotals)])];
  const chosen = opexPool.filter((x) => !offCats.includes(x.category) && !dupSkip(x));
  const capPool = scoped.filter((x) => x.kind === 'capital'); const capTotals = byCat(capPool);
  const capChosen = capPool.filter((x) => capOn.includes(x.category));

  const salaryCost = useMemo(() => {
    if (!salaries || orderScope) return 0; const months = new Set();
    if (monthScope) months.add(month); else if (scope === 'range') { for (let d = from.slice(0, 7) + '-01'; d <= to; d = addDays(d.slice(0, 7) + '-28', 4).slice(0, 7) + '-01') months.add(d.slice(0, 7)); } else data.orders.forEach((o) => months.add(o.delivery_date.slice(0, 7)));
    if (!data.employees) { let t = 0; months.forEach((m) => { t += Number(data.payroll?.[m] || 0); }); return t; }   // المحاسب: إجمالي بس
    let t = 0; months.forEach((m) => data.employees.filter((e) => e.active && (!e.start_date || e.start_date.slice(0, 7) <= m)).forEach((e) => { t += Number(e.monthly_salary) + data.hr_adjustments.filter((a) => a.employee_id === e.id && a.month.slice(0, 7) === m).reduce((s, a) => s + (a.kind === 'bonus' ? 1 : -1) * Number(a.amount), 0); }));
    return t;
  }, [salaries, scope, month, from, to, data]);
  const commCost = useMemo(() => {
    if (!comm || orderScope) return 0; const p = settings.commission_person; const thr = Number(settings.commission_threshold) || 0; const per = Number(settings.commission_per_box) || 0;
    const mine = data.orders.filter((o) => o.status === 'delivered' && o.attributed_to === p && !o.is_sample);
    const start = scope === 'all' ? '0000' : monthScope ? month + '-01' : from; const end = scope === 'all' ? '9999' : monthScope ? month + '-31' : to;
    const before = mine.filter((o) => o.delivery_date < start).reduce((s, o) => s + boxCount(o), 0); const through = mine.filter((o) => o.delivery_date <= end).reduce((s, o) => s + boxCount(o), 0);
    return Math.max(through - Math.max(thr, before), 0) * per;
  }, [comm, scope, month, from, to, data, settings]);

  const opexLines = [...Object.entries(byCat(chosen)), ...(salaryCost > 0 ? [['مرتبات الموظفين (الموارد البشرية)', salaryCost]] : []), ...(commCost > 0 ? [[`عمولة ${settings.commission_person || ''}`, commCost]] : [])].filter(([, v]) => v > 0);
  const opex = opexLines.reduce((s, [, v]) => s + v, 0); const capital = capChosen.reduce((s, x) => s + Number(x.amount), 0);
  // ---------- ضريبة القيمة المضافة (الأسعار والمشتريات شاملة الضريبة) ----------
  const vatRate = Number(settings.vat_rate ?? 5);
  const vatOut = vatOn ? Math.round(S.revenue * vatRate / (100 + vatRate) * 100) / 100 : 0;   // محصّلة من العملاء (السامبل خارجها)
  const vatIn = vatOn ? data.expenses.filter((x) => (orderScope ? picked.includes(x.order_id) : inPeriod(x.expense_date))).reduce((s, x) => s + Number(x.vat_amount || 0), 0) : 0;   // مدفوعة على المشتريات (تتسترد)
  const vatDue = vatOut - vatIn;
  const net = gross - opex - capital - vatDue; const win = net >= 0;

  // ---------- تصدير ----------
  const summary = [['البند', 'المبلغ (درهم)'],
    ['إجمالي المبيعات المسلّمة (قبل الخصم)', r2(S.gross)], ['الخصومات', -r2(S.disc)], ['الإيراد (بعد الخصم)', r2(S.revenue)],
    ...(countMode ? [['مخزون أول الشهر (جرد)', r2(opening)], ['+ مشتريات الشهر (بضاعة)', r2(purchases)], ['− مخزون آخر الشهر (جرد)', -r2(closing)], ['تكلفة البضاعة المباعة COGS (بالجرد)', -r2(cogs)], ['استهلاك الوصفات (للمقارنة)', r2(consumption.total)], ['هالك / فرق جرد', r2(shrink)]] : [['تكلفة البضاعة المباعة (بالاستهلاك — تقديري)', -r2(cogs)]]),
    ['مجمل الربح', r2(gross)], ...opexLines.map(([k, v]) => ['مصروف: ' + k, -r2(v)]), ['إجمالي مصاريف التشغيل', -r2(opex)], ...(capital ? [['أصول مختارة (شراء)', -r2(capital)]] : []), ...(vatOn ? [['ضريبة القيمة المضافة المحصّلة على المبيعات', -r2(vatOut)], ['ضريبة المشتريات المستردة', r2(vatIn)], ['صافي الضريبة المستحقة للهيئة', r2(vatDue)]] : []), ['صافي الربح', r2(net)], ['عدد البوكسات', S.boxes], ['ربح البوكس الواحد', S.boxes ? r2(net / S.boxes) : 0]];
  const keyRows = summary.map((r, i) => (['الإيراد (بعد الخصم)', 'مجمل الربح', 'إجمالي مصاريف التشغيل', 'صافي الربح'].includes(r[0]) ? i : -1)).filter((i) => i > 0);
  const ordRows = [['#', 'التسليم', 'العميل', 'بوكسات', 'قبل الخصم', 'خصم', 'الصافي', 'باسم'], ...orders.map((o) => [o.order_no, o.delivery_date, o.company || o.customer_name, boxCount(o), Number(o.subtotal), Number(o.discount), Number(o.total), o.attributed_to || ''])];
  const expRows = (list) => [['التاريخ', 'البند', 'البيان', 'المورد', 'المبلغ'], ...list.map((x) => [x.expense_date, x.category, x.description || '', data.suppliers.find((s) => s.id === x.supplier_id)?.name || '', Number(x.amount)])];
  const doXlsx = () => exportXlsx(`أرباح-وخسائر-${periodLabel.replace(/[ →]/g, '')}`, [{ name: 'الملخص', rows: summary, widths: [46, 18], boldRows: keyRows }, { name: 'الأوردرات', rows: ordRows, widths: [8, 12, 28, 10, 12, 10, 12, 16] }, { name: 'مشتريات البضاعة', rows: expRows(goodsList), widths: [12, 16, 28, 22, 12] }, { name: 'المصاريف', rows: expRows([...chosen, ...capChosen]), widths: [12, 16, 28, 22, 12] }]);
  const doPdf = () => exportPdf('الأرباح والخسائر', periodLabel + (countMode ? ' · COGS بالجرد' : ' · تقديري بالاستهلاك'), [
    { summary: [['الإيراد', money(S.revenue)], ['مجمل الربح', money(gross)], [win ? 'صافي الربح' : 'صافي الخسارة', money(net), win ? 'good' : 'bad']] },
    { title: 'قائمة الدخل', rows: summary, boldRows: keyRows }, { title: 'الأوردرات المسلّمة', rows: ordRows }, ...(goodsList.length ? [{ title: 'مشتريات البضاعة', rows: expRows(goodsList) }] : []), ...(chosen.length ? [{ title: 'مصاريف التشغيل المحسوبة', rows: expRows(chosen) }] : [])]);

  const lockNow = async () => {
    const warn = !countMode ? `\n\n⚠ ${t('مفيش جرد كامل (أول وآخر الشهر) — النتيجة تقديرية.')}` : '';
    if (confirm(`${t('تقفل شهر')} ${month}؟ ${t('مش هيتعدّل أي أوردر أو مصروف أو جرد فيه، والمالك بس يقدر يفتحه.')}${warn}`)) await act(() => api.lockMonth(month), `${t('اتقفل شهر')} ${month} 🔒`);
  };

  return (
    <>
      <div className="top"><h1>{t('الأرباح والخسائر')}</h1>{locked && <Badge kind="bad">🔒 {t('مقفول')}</Badge>}<span className="sp" /><button className="btn" onClick={doXlsx}>Excel ⬇</button><button className="btn" onClick={doPdf}>PDF ⬇</button></div>
      <div className="split">
        <div>
          <div className="card"><h3>{t('١) النطاق')}</h3>
            <div className="tabs">{[['month', t('شهر')], ['range', t('بين تاريخين')], ['all', t('كل الفترة')], ['orders', t('أوردرات محددة')]].map(([k, l]) => <button key={k} className={'tab' + (scope === k ? ' on' : '')} onClick={() => setScope(k)}>{l}</button>)}</div>
            {monthScope && <div className="row"><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 180 }} />
              {readOnly ? (locked ? <Badge kind="bad">🔒 {t('مقفول')}</Badge> : null) : !locked ? <button className="btn" onClick={lockNow}>🔒 {t('اقفل الشهر')}</button> : user.role === 'owner' ? <button className="btn" onClick={() => confirm(`${t('تفتح شهر')} ${month}؟`) && act(() => api.unlockMonth(month), t('اتفتح الشهر'))}>🔓 {t('افتح الشهر (مالك)')}</button> : <span className="muted small">{t('المالك بس يقدر يفتحه')}</span>}</div>}
            {scope === 'range' && <div className="row"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 170 }} /><span>→</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 170 }} /></div>}
            {orderScope && <div className="pick">{data.orders.filter((o) => o.status === 'delivered').sort((a, b) => b.delivery_date.localeCompare(a.delivery_date)).map((o) => <Check key={o.id} on={picked.includes(o.id)} set={() => toggle(picked, setPicked, o.id)} label={`#${o.order_no} — ${o.company || o.customer_name}`} sub={dateShort(o.delivery_date)} right={money(o.total)} />)}</div>}
            <p className="muted small" style={{ marginTop: 8 }}>{t('الإيراد = الأوردرات اللي اتسلّمت بس، بعد الخصم.')}</p>
          </div>

          <div className="card"><h3>{t('٢) تكلفة البضاعة (COGS)')}</h3>
            {monthScope ? <>
              <table><tbody>
                <tr><td>{t('مخزون أول الشهر')} <span className="muted small">({t('جرد')} {prevM})</span></td><td className="num">{hasOpen ? money(opening) : <Badge kind="warn">{t('مفيش جرد')}</Badge>}</td></tr>
                <tr><td>+ {t('مشتريات الشهر')} <span className="muted small">({goodsList.length} {t('فاتورة')})</span></td><td className="num">{money(purchases)}</td></tr>
                <tr><td>− {t('مخزون آخر الشهر')} <span className="muted small">({t('جرد')} {month})</span></td><td className="num">{hasClose ? money(closing) : <Badge kind="warn">{t('مفيش جرد')}</Badge>}</td></tr>
                <tr className="hl"><td><b>{t('COGS بالجرد')}</b></td><td className="num b">{countMode ? money(cogsCount) : '—'}</td></tr>
                <tr><td>{t('استهلاك الوصفات')} <span className="muted small">({t('بوكسات اتسلّمت × تكلفة متجمّدة')})</span></td><td className="num">{money(consumption.total)}</td></tr>
                {consumption.sample > 0 && <tr><td className="muted small">↳ {t('منها تكلفة السامبل')}</td><td className="num muted small">{money(consumption.sample)}</td></tr>}
                {countMode && <tr className="hl"><td><b>{t('هالك / فرق جرد')}</b></td><td className={'num b ' + (shrink > 0 ? 'bad-t' : 'ok-t')}>{money(shrink)}</td></tr>}
              </tbody></table>
              {!hasClose && <div className="banner warn" style={{ marginTop: 10 }}>⚠️ <span>{t('مفيش جرد لآخر الشهر — النتيجة دلوقتي')} <b>{t('تقديرية')}</b> (COGS = {t('استهلاك الوصفات')}). {t('سجّل الجرد من صفحة "جرد آخر الشهر".')}</span></div>}
              {hasClose && !hasOpen && <div className="banner warn" style={{ marginTop: 10, display: 'block' }}>⚠️ {t('مفيش جرد لـ')}{prevM} {t('فمش هنعرف مخزون أول الشهر. سجّله، أو لو ده أول شهر فعّل:')}<Check on={openZero} set={setOpenZero} label={t('اعتبر مخزون أول الشهر = صفر')} right="" /></div>}
            </> : <p className="muted small">{t('COGS بيتحسب بالجرد في وضع "شهر" بس. هنا التكلفة تقديرية = استهلاك الوصفات للأوردرات المسلّمة:')} <b>{money(consumption.total)}</b></p>}
            {consumption.liveBoxes > 0 && <p className="muted small" style={{ marginTop: 6 }}>{consumption.liveBoxes} {t('بوكس قديم ملهوش تكلفة متجمّدة اتحسب بالتكلفة الحالية.')}</p>}
          </div>

          <div className="card"><h3>{t('٣) مصاريف التشغيل')}</h3>
            <div className="row small" style={{ margin: '0 0 4px' }}><b>{t('البنود')}</b><a href="#" onClick={(e) => { e.preventDefault(); setOffCats([]); }}>{t('الكل')}</a><a href="#" onClick={(e) => { e.preventDefault(); setOffCats(opexItems); }}>{t('ولا واحد')}</a></div>
            {opexItems.map((c) => { const dup = !orderScope && ((salaries && c === HR_ITEM) || (comm && c === COMM_ITEM)); return <Check key={c} on={!offCats.includes(c) && !dup} disabled={dup} set={() => toggle(offCats, setOffCats, c)} label={t(c)} sub={dup ? t('(محسوبة تحت من مصدرها)') : ''} right={money(catTotals[c] || 0)} />; })}
            {data.suppliers.length > 0 && <><div className="row small" style={{ margin: '12px 0 4px' }}><b>{t('الموردين')}</b></div>
              {[...data.suppliers.map((s) => [s.id, s.name]), ['_none', t('بدون مورد')]].map(([id, n]) => <Check key={id} on={!offSup.includes(id)} set={() => toggle(offSup, setOffSup, id)} label={n} right={money(scoped.filter((x) => x.kind === 'opex' && (x.supplier_id || '_none') === id && vehOk(x)).reduce((s, x) => s + Number(x.amount), 0))} />)}</>}
            {data.vehicles.length > 0 && <><div className="row small" style={{ margin: '12px 0 4px' }}><b>{t('المركبات')}</b></div>
              {[...data.vehicles.map((v) => [v.id, v.name]), ['_none', t('مصاريف مش لمركبة')]].map(([id, n]) => <Check key={id} on={!offVeh.includes(id)} set={() => toggle(offVeh, setOffVeh, id)} label={n} right={money(scoped.filter((x) => x.kind === 'opex' && (x.vehicle_id || '_none') === id && supOk(x)).reduce((s, x) => s + Number(x.amount), 0))} />)}</>}
            <div className="row small" style={{ margin: '12px 0 4px' }}><b>{t('من مصادر تانية')}</b></div>
            <Check on={salaries} set={setSalaries} label={t('مرتبات الموظفين (من الموارد البشرية)')} right={orderScope ? '—' : money(salaryCost)} />
            <Check on={comm} set={setComm} label={`${t('عمولة')} ${settings.commission_person || ''}`} right={orderScope ? '—' : money(commCost)} />
            <Check on={vatOn} set={setVatOn} label={`${t('احسب ضريبة القيمة المضافة')} (${vatRate}%)`} right={money(vatDue)} />
            {orderScope && <p className="muted small">{t('المرتبات والعمولة مش متاحة في وضع "أوردرات محددة"، والمصاريف هنا هي المربوطة بالأوردرات دي بس.')}</p>}
            <p className="muted small" style={{ marginTop: 6 }}>{t('المصاريف بتتحسب بتاريخ المصروف حتى لو لسه آجل.')}</p>
          </div>

          {Object.keys(capTotals).length > 0 && <div className="card"><h3>{t('٤) أصول (اختياري)')}</h3>
            <p className="muted small" style={{ marginBottom: 6 }}>{t('شراء مركبات ومعدات مش مصروف تشغيل — علّم اللي عايز يدخل في الربح.')}</p>
            {Object.entries(capTotals).map(([c, v]) => <Check key={c} on={capOn.includes(c)} set={() => toggle(capOn, setCapOn, c)} label={t(c)} right={money(v)} />)}</div>}
        </div>

        <div className="result">
          <div className={'card verdict ' + (win ? 'win' : 'lose')}>
            <small>{periodLabel} · {orders.length} {t('أوردر مسلّم')} · {S.boxes} {t('بوكس')}</small>
            <div className="big">{win ? `✅ ${t('رابح')}` : `⚠️ ${t('خسران')}`}</div>
            <div className="amt">{money(net)} <small>{t('درهم')}</small></div>
            <small>{t('صافي الربح')} {countMode ? t('(COGS بالجرد)') : t('(تقديري بالاستهلاك)')}</small>
          </div>
          <div className="card">
            <table><tbody>
              <tr><td>{t('المبيعات المسلّمة (قبل الخصم)')}</td><td className="num">{money(S.gross)}</td></tr>
              <tr><td>{t('الخصومات')}</td><td className="num bad-t">{money(-S.disc)}</td></tr>
              <tr className="hl"><td><b>{t('الإيراد')}</b></td><td className="num b">{money(S.revenue)}</td></tr>
              <tr><td className="muted">− {t('تكلفة البضاعة المباعة')} {countMode ? t('(بالجرد)') : t('(تقديري)')}</td><td className="num bad-t">{money(cogs)}</td></tr>
              <tr className="hl"><td><b>{t('مجمل الربح')}</b></td><td className={'num b ' + (gross >= 0 ? 'ok-t' : 'bad-t')}>{money(gross)}</td></tr>
              {opexLines.map(([k, v]) => <tr key={k}><td className="muted">− {t(k)}</td><td className="num bad-t">{money(v)}</td></tr>)}
              <tr><td><b>{t('إجمالي مصاريف التشغيل')}</b></td><td className="num b bad-t">{money(opex)}</td></tr>
              {capital > 0 && <tr><td className="muted">− {t('أصول مختارة')}</td><td className="num bad-t">{money(capital)}</td></tr>}
              {vatOn && <>
                <tr><td className="muted">− {t('ضريبة القيمة المضافة على المبيعات')} <span className="muted small">({vatRate}% {t('شامل في السعر')})</span></td><td className="num bad-t">{money(vatOut)}</td></tr>
                <tr><td className="muted">+ {t('ضريبة المشتريات المستردة')}</td><td className="num ok-t">{money(vatIn)}</td></tr>
                <tr><td><b>{t('صافي الضريبة المستحقة للهيئة')}</b></td><td className="num b">{money(vatDue)}</td></tr>
              </>}
              <tr className="hl"><td><b>{t('صافي الربح')}</b></td><td className={'num b ' + (win ? 'ok-t' : 'bad-t')}>{money(net)}</td></tr>
            </tbody></table>
            <div className="grid g2" style={{ marginTop: 12, gap: 8 }}>
              <div className="kpi"><small>{t('هامش مجمل الربح')}</small><b style={{ fontSize: 22 }}>{S.revenue ? Math.round((gross / S.revenue) * 100) : 0}%</b></div>
              <div className="kpi"><small>{t('هامش صافي الربح')}</small><b style={{ fontSize: 22 }}>{S.revenue ? Math.round((net / S.revenue) * 100) : 0}%</b></div>
              <div className="kpi"><small>{t('ربح البوكس الواحد')}</small><b style={{ fontSize: 22 }}>{S.boxes ? money(net / S.boxes) : 0}</b></div>
              <div className="kpi"><small>{t('متوسط سعر البوكس')}</small><b style={{ fontSize: 22 }}>{S.boxes ? money(S.revenue / S.boxes) : 0}</b></div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
