import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { CAPITAL_CATS, EXPENSE_CATS, addDays, boxCount, dateShort, iso, matCostPerUnit, money } from '../lib/util.js';
import { exportPdf, exportXlsx } from '../lib/exporter.js';

const Check = ({ on, set, label, right, sub }) => (
  <label className="chk"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>{label}{sub && <small className="muted"> {sub}</small>}</span><b className="num">{right}</b></label>
);

export default function Closing() {
  const { data, settings } = useApp();
  const today = iso();
  const [scope, setScope] = useState('month');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(today.slice(0, 8) + '01'); const [to, setTo] = useState(today);
  const [picked, setPicked] = useState([]);
  const [deliveredOnly, setDeliveredOnly] = useState(false);
  const [useExp, setUseExp] = useState(true); const [unpaid, setUnpaid] = useState(true);
  const [offCats, setOffCats] = useState(CAPITAL_CATS); const [offSup, setOffSup] = useState([]); const [offVeh, setOffVeh] = useState([]);
  const [recipe, setRecipe] = useState(false); const [pack, setPack] = useState(true);
  const [salaries, setSalaries] = useState(false); const [comm, setComm] = useState(false);
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const orderScope = scope === 'orders';

  const inPeriod = (d) => scope === 'all' || (scope === 'month' ? d.slice(0, 7) === month : d >= from && d <= to);
  const periodLabel = scope === 'month' ? month : scope === 'range' ? `${from} → ${to}` : scope === 'all' ? 'كل الفترة' : `${picked.length} أوردر محدد`;

  const orders = useMemo(() => data.orders.filter((o) => o.status !== 'cancelled' && (!deliveredOnly || o.status === 'delivered') && (orderScope ? picked.includes(o.id) : inPeriod(o.delivery_date))).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date)), [data, scope, month, from, to, picked, deliveredOnly]);
  const R = useMemo(() => {
    const gross = orders.reduce((s, o) => s + Number(o.subtotal), 0); const disc = orders.reduce((s, o) => s + Number(o.discount), 0); const sales = orders.reduce((s, o) => s + Number(o.total), 0);
    const boxes = orders.reduce((s, o) => s + boxCount(o), 0);
    return { gross, disc, sales, boxes };
  }, [orders]);

  // مصاريف مسجّلة داخل النطاق (قبل اختيار البنود)
  const expInScope = useMemo(() => data.expenses.filter((x) => (orderScope ? picked.includes(x.order_id) : inPeriod(x.expense_date)) && (unpaid || x.paid)), [data, scope, month, from, to, picked, unpaid]);
  const supOk = (x) => !offSup.includes(x.supplier_id || '_none'); const vehOk = (x) => !offVeh.includes(x.vehicle_id || '_none');
  const expPool = expInScope.filter((x) => supOk(x) && vehOk(x));
  const byCat = (list) => { const m = {}; list.forEach((x) => { m[x.category] = (m[x.category] || 0) + Number(x.amount); }); return m; };
  const catTotals = byCat(expPool); const allCats = [...new Set([...(settings.expense_categories || EXPENSE_CATS), ...Object.keys(catTotals)])];
  const chosenExp = useExp ? expPool.filter((x) => !offCats.includes(x.category)) : [];
  const expTotal = chosenExp.reduce((s, x) => s + Number(x.amount), 0);

  // تكلفة الخامات حسب الوصفات
  const recipeCost = useMemo(() => {
    if (!recipe) return 0; let t = 0;
    orders.forEach((o) => (o.order_items || []).forEach((oi) => data.box_items.filter((b) => b.box_id === oi.box_id).forEach((b) => { const m = data.materials.find((x) => x.id === b.material_id); if (m && (pack || m.category === 'food')) t += matCostPerUnit(m) * b.qty * oi.qty; })));
    return t;
  }, [recipe, pack, orders, data]);

  // مرتبات (HR) للشهور اللي في النطاق
  const salaryCost = useMemo(() => {
    if (!salaries || orderScope) return 0;
    const months = new Set();
    if (scope === 'month') months.add(month);
    else if (scope === 'range') { for (let d = from.slice(0, 7) + '-01'; d <= to; d = addDays(d.slice(0, 7) + '-28', 4).slice(0, 7) + '-01') months.add(d.slice(0, 7)); }
    else data.orders.forEach((o) => months.add(o.delivery_date.slice(0, 7)));
    let t = 0;
    months.forEach((m) => data.employees.filter((e) => e.active && (!e.start_date || e.start_date.slice(0, 7) <= m)).forEach((e) => { t += Number(e.monthly_salary) + data.hr_adjustments.filter((a) => a.employee_id === e.id && a.month.slice(0, 7) === m).reduce((s, a) => s + (a.kind === 'bonus' ? 1 : -1) * Number(a.amount), 0); }));
    return t;
  }, [salaries, scope, month, from, to, data]);

  // عمولة
  const commCost = useMemo(() => {
    if (!comm || orderScope) return 0;
    const p = settings.commission_person; const thr = Number(settings.commission_threshold) || 0; const per = Number(settings.commission_per_box) || 0;
    const mine = data.orders.filter((o) => o.status !== 'cancelled' && o.attributed_to === p);
    const start = scope === 'all' ? '0000' : scope === 'month' ? month + '-01' : from; const end = scope === 'all' ? '9999' : scope === 'month' ? month + '-31' : to;
    const before = mine.filter((o) => o.delivery_date < start).reduce((s, o) => s + boxCount(o), 0);
    const through = mine.filter((o) => o.delivery_date <= end).reduce((s, o) => s + boxCount(o), 0);
    return Math.max(through - Math.max(thr, before), 0) * per;
  }, [comm, scope, month, from, to, data, settings]);

  const totalCost = expTotal + recipeCost + salaryCost + commCost;
  const net = R.sales - totalCost; const win = net >= 0;
  const lines = [
    ...Object.entries(byCat(chosenExp)).map(([k, v]) => [k, v]),
    ...(recipe ? [[pack ? 'تكلفة خامات البوكسات المباعة (أكل + تغليف)' : 'تكلفة أكل البوكسات المباعة', recipeCost]] : []),
    ...(salaries && !orderScope ? [['مرتبات الموظفين', salaryCost]] : []),
    ...(comm && !orderScope ? [[`عمولة ${settings.commission_person || ''}`, commCost]] : []),
  ].filter(([, v]) => v > 0);

  const summaryRows = [['البند', 'المبلغ (درهم)'], ['إجمالي المبيعات (قبل الخصم)', R.gross], ['الخصومات', -R.disc], ['صافي المبيعات (بدون أي تكلفة)', R.sales], ...lines.map(([k, v]) => [k.startsWith('تكلفة') ? k : 'تكلفة: ' + k, -Math.round(v * 100) / 100]), ['إجمالي التكلفة المختارة', -Math.round(totalCost * 100) / 100], ['الصافي بعد التكلفة', Math.round(net * 100) / 100], ['عدد البوكسات', R.boxes], ['ربح البوكس الواحد', R.boxes ? Math.round((net / R.boxes) * 100) / 100 : 0]];
  const ordRows = [['#', 'التسليم', 'العميل', 'بوكسات', 'قبل الخصم', 'خصم', 'الصافي', 'باسم'], ...orders.map((o) => [o.order_no, o.delivery_date, o.company || o.customer_name, boxCount(o), Number(o.subtotal), Number(o.discount), Number(o.total), o.attributed_to || ''])];
  const expRows = [['التاريخ', 'البند', 'الوصف', 'المورد', 'المبلغ'], ...chosenExp.map((x) => [x.expense_date, x.category, x.description || '', data.suppliers.find((s) => s.id === x.supplier_id)?.name || '', Number(x.amount)])];
  const doXlsx = () => exportXlsx(`إقفال-${periodLabel.replace(/[ →]/g, '')}`, [{ name: 'الملخص', rows: summaryRows, widths: [44, 18], boldRows: [3, 6 + lines.length, 7 + lines.length] }, { name: 'الأوردرات', rows: ordRows, widths: [8, 12, 28, 10, 12, 10, 12, 16] }, { name: 'المصاريف', rows: expRows, widths: [12, 18, 28, 22, 12] }]);
  const doPdf = () => exportPdf('إقفال الربح والخسارة', periodLabel, [
    { summary: [['صافي المبيعات', money(R.sales)], ['إجمالي التكلفة المختارة', money(totalCost)], [win ? 'الصافي (ربح)' : 'الصافي (خسارة)', money(net), win ? 'good' : 'bad']] },
    { title: 'الملخص', rows: summaryRows, boldRows: [3, 6 + lines.length, 7 + lines.length] },
    { title: 'الأوردرات', rows: ordRows }, ...(chosenExp.length ? [{ title: 'المصاريف المحسوبة', rows: expRows }] : []),
  ]);

  const setAll = (arr, set, items, on) => set(on ? arr.filter((x) => !items.includes(x)) : [...new Set([...arr, ...items])]);
  return (
    <>
      <div className="top"><h1>الإقفال — ربح ولا خسارة؟</h1><span className="sp" /><button className="btn" onClick={doXlsx}>Excel ⬇</button><button className="btn" onClick={doPdf}>PDF ⬇</button></div>
      <div className="split">
        <div>
          <div className="card"><h3>١) النطاق</h3>
            <div className="tabs">{[['month', 'شهر'], ['range', 'بين تاريخين'], ['all', 'كل الفترة'], ['orders', 'أوردرات محددة']].map(([k, l]) => <button key={k} className={'tab' + (scope === k ? ' on' : '')} onClick={() => setScope(k)}>{l}</button>)}</div>
            {scope === 'month' && <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 180 }} />}
            {scope === 'range' && <div className="row"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 170 }} /><span>→</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 170 }} /></div>}
            {orderScope && <div className="pick">{data.orders.filter((o) => o.status !== 'cancelled').sort((a, b) => b.delivery_date.localeCompare(a.delivery_date)).map((o) => <Check key={o.id} on={picked.includes(o.id)} set={() => toggle(picked, setPicked, o.id)} label={`#${o.order_no} — ${o.company || o.customer_name}`} sub={dateShort(o.delivery_date)} right={money(o.total)} />)}</div>}
            <div style={{ marginTop: 10 }}><Check on={deliveredOnly} set={setDeliveredOnly} label="احسب الأوردرات اللي اتسلّمت بس" right="" /></div>
          </div>

          <div className="card"><h3>٢) المصاريف المسجّلة</h3>
            <Check on={useExp} set={setUseExp} label="احسب المصاريف المسجّلة" right={money(expTotal)} />
            {useExp && <div className="sub">
              <Check on={unpaid} set={setUnpaid} label="شامل الآجل (اللي لسه ما اتدفعش)" right="" />
              <div className="row small" style={{ margin: '10px 0 4px' }}><b>البنود</b><a href="#" onClick={(e) => { e.preventDefault(); setOffCats([]); }}>الكل</a><a href="#" onClick={(e) => { e.preventDefault(); setOffCats(allCats); }}>ولا واحد</a></div>
              {allCats.map((c) => <Check key={c} on={!offCats.includes(c)} set={() => toggle(offCats, setOffCats, c)} label={c} sub={CAPITAL_CATS.includes(c) ? '(أصل — مش مصروف تشغيل)' : ''} right={money(catTotals[c] || 0)} />)}
              {data.suppliers.length > 0 && <><div className="row small" style={{ margin: '12px 0 4px' }}><b>الموردين</b></div>
                {[...data.suppliers.map((s) => [s.id, s.name]), ['_none', 'بدون مورد']].map(([id, n]) => <Check key={id} on={!offSup.includes(id)} set={() => toggle(offSup, setOffSup, id)} label={n} right={money(expInScope.filter((x) => (x.supplier_id || '_none') === id && vehOk(x)).reduce((s, x) => s + Number(x.amount), 0))} />)}</>}
              {data.vehicles.length > 0 && <><div className="row small" style={{ margin: '12px 0 4px' }}><b>المركبات</b></div>
                {[...data.vehicles.map((v) => [v.id, v.name]), ['_none', 'مصاريف مش لمركبة']].map(([id, n]) => <Check key={id} on={!offVeh.includes(id)} set={() => toggle(offVeh, setOffVeh, id)} label={n} right={money(expInScope.filter((x) => (x.vehicle_id || '_none') === id && supOk(x)).reduce((s, x) => s + Number(x.amount), 0))} />)}</>}
            </div>}
            {orderScope && <p className="muted small" style={{ marginTop: 8 }}>في وضع "أوردرات محددة" بتتحسب بس المصاريف المربوطة بالأوردرات دي.</p>}
          </div>

          <div className="card"><h3>٣) تكاليف محسوبة تلقائيًا</h3>
            <Check on={recipe} set={setRecipe} label="تكلفة خامات البوكسات المباعة (من الوصفات)" right={money(recipe ? recipeCost : 0)} />
            {recipe && <div className="sub"><Check on={pack} set={setPack} label="شامل التغليف" right="" /><p className="muted small">⚠ لو بتسجّل مشتريات الأكل في المصاريف فوق، ما تفعّلش الاتنين مع بعض عشان ما تتحسبش مرتين.</p></div>}
            <Check on={salaries} set={setSalaries} label="مرتبات الموظفين (من الموارد البشرية)" right={orderScope ? '—' : money(salaryCost)} />
            <Check on={comm} set={setComm} label={`عمولة ${settings.commission_person || ''}`} right={orderScope ? '—' : money(commCost)} />
            {orderScope && <p className="muted small">المرتبات والعمولة مش متاحة في وضع "أوردرات محددة".</p>}
          </div>
        </div>

        <div className="result">
          <div className={'card verdict ' + (win ? 'win' : 'lose')}>
            <small>{periodLabel} · {orders.length} أوردر · {R.boxes} بوكس</small>
            <div className="big">{win ? '✅ رابح' : '⚠️ خسران'}</div>
            <div className="amt">{money(net)} <small>درهم</small></div>
            <small>الصافي بعد التكلفة المختارة</small>
          </div>
          <div className="card">
            <table><tbody>
              <tr><td>إجمالي المبيعات (قبل الخصم)</td><td className="num">{money(R.gross)}</td></tr>
              <tr><td>الخصومات</td><td className="num bad-t">−{money(R.disc)}</td></tr>
              <tr className="hl"><td><b>صافي المبيعات — من غير أي تكلفة</b></td><td className="num b">{money(R.sales)}</td></tr>
              {lines.map(([k, v]) => <tr key={k}><td className="muted">− {k}</td><td className="num bad-t">{money(v)}</td></tr>)}
              <tr><td><b>إجمالي التكلفة المختارة</b></td><td className="num b bad-t">{money(totalCost)}</td></tr>
              <tr className="hl"><td><b>الصافي بعد التكلفة</b></td><td className={'num b ' + (win ? 'ok-t' : 'bad-t')}>{money(net)}</td></tr>
            </tbody></table>
            <div className="grid g2" style={{ marginTop: 12, gap: 8 }}>
              <div className="kpi"><small>هامش الربح</small><b style={{ fontSize: 22 }}>{R.sales ? Math.round((net / R.sales) * 100) : 0}%</b></div>
              <div className="kpi"><small>ربح البوكس الواحد</small><b style={{ fontSize: 22 }}>{R.boxes ? money(net / R.boxes) : 0}</b></div>
              <div className="kpi"><small>متوسط سعر البوكس</small><b style={{ fontSize: 22 }}>{R.boxes ? money(R.sales / R.boxes) : 0}</b></div>
              <div className="kpi"><small>تكلفة البوكس الواحد</small><b style={{ fontSize: 22 }}>{R.boxes ? money(totalCost / R.boxes) : 0}</b></div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
