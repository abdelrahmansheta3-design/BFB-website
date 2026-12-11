import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { DAYS, iso, money, timeOnly } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

function EmpEdit({ e, onClose }) {
  const { act, data, t } = useApp();
  const [f, setF] = useState(e || { full_name: '', job_title: '', phone: '', monthly_salary: 0, start_date: iso(), shift_start: '08:00', hours_per_day: 8, days_off: [0], active: true, notes: '', user_id: null });
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const toggle = (d) => setF({ ...f, days_off: f.days_off.includes(d) ? f.days_off.filter((x) => x !== d) : [...f.days_off, d].sort() });
  const save = async () => {
    if (!f.full_name.trim()) return act(async () => { throw new Error('اكتب الاسم'); });
    const row = { ...f, monthly_salary: Number(f.monthly_salary) || 0, hours_per_day: Number(f.hours_per_day) || 8, start_date: f.start_date || null, shift_start: f.shift_start || null, user_id: f.user_id || null };
    if (await act(() => api.saveRow('employees', row), 'اتحفظ ✓')) onClose();
  };
  return (
    <Modal title={t(e ? 'تعديل موظف' : 'موظف جديد')} onClose={onClose}>
      <div className="form">
        <Field label={t('الاسم')} req><input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label={t('الوظيفة')}><input value={f.job_title || ''} onChange={set('job_title')} /></Field>
        <Field label={t('الموبايل')}><input dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label={t('المرتب الشهري (درهم)')}><input type="number" min="0" value={f.monthly_salary} onChange={set('monthly_salary')} /></Field>
        <Field label={t('بداية الشغل')}><input type="date" value={f.start_date || ''} onChange={set('start_date')} /></Field>
        <Field label={t('ميعاد بداية الوردية')}><input type="time" value={timeOnly(f.shift_start) || ''} onChange={set('shift_start')} /></Field>
        <Field label={t('ساعات الشغل في اليوم')}><input type="number" min="1" max="16" step="0.5" value={f.hours_per_day} onChange={set('hours_per_day')} /></Field>
        <Field label={t('مرتبط بحساب كاشير؟')}><select value={f.user_id || ''} onChange={set('user_id')}><option value="">{t('لأ')}</option>{(data.profiles || []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
        <div className="full"><div className="muted small" style={{ marginBottom: 6 }}>{t('أيام الإجازة الأسبوعية')}</div><div className="chips">{DAYS.map((n, i) => <button type="button" key={i} className={'tab' + (f.days_off.includes(i) ? ' on' : '')} onClick={() => toggle(i)}>{t(n)}</button>)}</div></div>
        <Field label={t('ملاحظات')} full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
        <Field label={t('الحالة')}><select value={f.active ? '1' : '0'} onChange={(ev) => setF({ ...f, active: ev.target.value === '1' })}><option value="1">{t('شغّال')}</option><option value="0">{t('مش شغّال')}</option></select></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>{e && <button className="btn bad" onClick={async () => { if (confirm(t('تمسح الموظف؟')) && await act(() => api.deleteRow('employees', e.id), 'اتمسح')) onClose(); }}>{t('مسح')}</button>}<span className="sp" /><button className="btn pri lg" onClick={save}>{t('حفظ')}</button></div>
    </Modal>
  );
}

function Adjust({ emp, month, onClose }) {
  const { act, t } = useApp(); const [f, setF] = useState({ kind: 'deduction', amount: '', reason: '' });
  return (
    <Modal title={`${t('خصم / مكافأة')} — ${emp.full_name}`} onClose={onClose}>
      <div className="form">
        <Field label={t('النوع')}><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="deduction">{t('خصم')}</option><option value="bonus">{t('مكافأة')}</option></select></Field>
        <Field label={t('المبلغ (درهم)')} req><input type="number" min="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label={t('السبب')} full><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={t('مثال: غلط في تحضير أوردر')} /></Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}><span className="sp" /><button className="btn pri lg" onClick={async () => { if (!(Number(f.amount) > 0)) return; if (await act(() => api.saveRow('hr_adjustments', { employee_id: emp.id, month: month + '-01', kind: f.kind, amount: Number(f.amount), reason: f.reason }), 'اتسجّل ✓')) onClose(); }}>{t('حفظ')}</button></div>
    </Modal>
  );
}

export default function HR() {
  const { data, act, t } = useApp();
  const [month, setMonth] = useState(iso().slice(0, 7)); const [edit, setEdit] = useState(undefined); const [adj, setAdj] = useState(null);
  const emps = data.employees;
  const adjs = (id) => data.hr_adjustments.filter((a) => a.employee_id === id && a.month.slice(0, 7) === month);
  const net = (e) => adjs(e.id).reduce((s, a) => s + (a.kind === 'bonus' ? 1 : -1) * Number(a.amount), Number(e.monthly_salary));
  const active = emps.filter((e) => e.active);
  return (
    <>
      <div className="top"><h1>{t('الموارد البشرية')}</h1><span className="sp" /><button className="btn pri" onClick={() => setEdit(null)}>{t('+ موظف')}</button></div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi"><small>{t('عدد الموظفين')}</small><b>{active.length}</b></div>
        <div className="kpi hl"><small>{t('إجمالي المرتبات (شهر')} {month})</small><b>{money(active.reduce((s, e) => s + net(e), 0))}</b></div>
      </div>
      <div className="row" style={{ marginBottom: 10 }}><span className="muted small">{t('الشهر:')}</span><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 170 }} /></div>
      <div className="card tw">
        {emps.length === 0 ? <Empty>{t('ضيف أول موظف')}</Empty> : <table><thead><tr><th>{t('الاسم')}</th><th>{t('الوظيفة')}</th><th>{t('بداية الشغل')}</th><th>{t('الوردية')}</th><th>{t('الإجازة')}</th><th className="num">{t('المرتب')}</th><th className="num">{t('خصم/مكافأة')}</th><th className="num">{t('الصافي')}</th><th /></tr></thead><tbody>
          {emps.map((e) => { const a = adjs(e.id); const d = a.reduce((s, x) => s + (x.kind === 'bonus' ? 1 : -1) * Number(x.amount), 0); return (
            <tr key={e.id} style={{ opacity: e.active ? 1 : .5 }}>
              <td><b>{e.full_name}</b>{e.phone && <div className="muted small" dir="ltr" style={{ textAlign: 'start' }}>{e.phone}</div>}</td><td>{e.job_title}</td><td className="small">{e.start_date}</td>
              <td className="small">{timeOnly(e.shift_start)} · {e.hours_per_day} {t('س')}</td><td className="small">{e.days_off.map((i) => t(DAYS[i])).join('، ') || '—'}</td>
              <td className="num">{money(e.monthly_salary)}</td>
              <td className={'num ' + (d < 0 ? 'bad-t' : d > 0 ? 'ok-t' : '')} title={a.map((x) => x.reason).join(' | ')}>{d ? money(d) : '—'}</td>
              <td className="num b">{money(net(e))}</td>
              <td><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => setAdj(e)}>{t('خصم / مكافأة')}</button><button className="btn sm" onClick={() => setEdit(e)}>{t('تعديل')}</button></div></td>
            </tr>); })}
        </tbody></table>}
      </div>
      {data.hr_adjustments.filter((a) => a.month.slice(0, 7) === month).length > 0 && <div className="card tw"><h3>{t('حركات الشهر')}</h3><table><tbody>
        {data.hr_adjustments.filter((a) => a.month.slice(0, 7) === month).map((a) => <tr key={a.id}><td>{emps.find((e) => e.id === a.employee_id)?.full_name}</td><td><Badge kind={a.kind === 'bonus' ? 'ok' : 'bad'}>{a.kind === 'bonus' ? t('مكافأة') : t('خصم')}</Badge></td><td className="num b">{money(a.amount)}</td><td className="muted small">{a.reason}</td><td><button className="btn sm ghost bad" onClick={() => confirm(t('تمسح الحركة؟')) && act(() => api.deleteRow('hr_adjustments', a.id))}>✕</button></td></tr>)}
      </tbody></table></div>}
      {edit !== undefined && <EmpEdit e={edit} onClose={() => setEdit(undefined)} />}
      {adj && <Adjust emp={adj} month={month} onClose={() => setAdj(null)} />}
    </>
  );
}
