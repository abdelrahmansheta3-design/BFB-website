import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { isDemo } from '../lib/api.js';
import { local } from '../lib/local.js';
import { Field } from '../ui.jsx';
import { DEFAULT_PACKAGES, GROUP_FORMS, GROUP_KINDS, getGroups } from '../lib/util.js';

export default function Settings() {
  const { settings, act, t } = useApp();
  const [f, setF] = useState({ ...settings });
  const list = (k) => (f[k] || []).join('\n');
  const setList = (k) => (e) => setF({ ...f, [k]: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <div className="top"><h1>{t('الإعدادات')}</h1><span className="sp" /><button className="btn pri lg" onClick={() => act(() => api.saveRow('settings', { id: 1, data: { ...f, due_alert_days: Number(f.due_alert_days ?? 3), commission_per_box: Number(f.commission_per_box) || 0, commission_threshold: Number(f.commission_threshold) || 0 } }), 'اتحفظت ✓')}>{t('حفظ الإعدادات')}</button></div>
      <div className="card"><h3>{t('تنبيهات المدفوعات')}</h3><div className="form"><Field label={t('نبّه قبل ميعاد دفع الموردين بكام يوم؟')}><input type="number" min="0" max="30" value={f.due_alert_days ?? 3} onChange={(e) => setF({ ...f, due_alert_days: Number(e.target.value) })} /></Field><Field label={t('الإيميل اللي يجيله تذكير ميعاد الدفع')} full><input type="email" dir="ltr" value={f.reminder_email || ''} onChange={set('reminder_email')} placeholder="you@example.com" /></Field></div>
        <p className="muted small" style={{ marginTop: 8 }}>{t('التذكير بالإيميل بيتبعت صباح يوم الميعاد (راجع README لتفعيله). جوه السيستم التنبيه بيظهر دايمًا.')}</p></div>
      <div className="card"><h3>{t('عمولة الأوردرات')}</h3><div className="form">
        <Field label={t('اسم صاحب العمولة (لازم يطابق اسم في القائمة تحت)')}><input value={f.commission_person || ''} onChange={set('commission_person')} /></Field>
        <Field label={t('العمولة لكل بوكس (درهم)')}><input type="number" step="0.1" value={f.commission_per_box ?? 0.5} onChange={set('commission_per_box')} /></Field>
        <Field label={t('بعد أول كام بوكس؟')}><input type="number" value={f.commission_threshold ?? 1000} onChange={set('commission_threshold')} /></Field></div></div>
      <div className="card"><h3>{t('باقات الشركات (سطر لكل باقة: عدد الموظفين = السعر)')}</h3>
        <textarea rows={5} dir="ltr" value={(f.packages || DEFAULT_PACKAGES).map((k) => `${k.people}=${k.price}`).join('\n')} onChange={(e) => setF({ ...f, packages: e.target.value.split('\n').map((l) => l.split('=').map((x) => Number(x.trim()))).filter(([a, b]) => a > 0 && b >= 0).map(([people, price]) => ({ people, price })) })} />
        <p className="muted small" style={{ marginTop: 8 }}>{t('بتظهر كأزرار في الأوردر الجديد: بتضبط العدد والسعر الإجمالي بضغطة.')}</p></div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card"><h3>{t('الأوردر باسم مين (سطر لكل اسم)')}</h3><textarea rows={6} value={list('attribution_options')} onChange={setList('attribution_options')} /></div>
        <div className="card"><h3>{t('مصادر العملاء — تراكينج (سطر لكل مصدر)')}</h3><textarea rows={6} value={list('source_options')} onChange={setList('source_options')} /></div>
      </div>
      <div className="card"><h3>{t('مجموعات وبنود المصاريف')}</h3>
        <p className="muted small" style={{ marginBottom: 10 }}>{t('"النوع" هو اللي بيحدد مكان المجموعة في الأرباح والخسائر: بضاعة = تكلفة مبيعات، تشغيل = مصاريف، أصول = مش بتتحسب إلا لو اخترتها. "الشكل" هو الخانات اللي بتظهر في فورم المصروف.')}</p>
        {getGroups(f).map((g, gi) => { const upd = (patch) => setF({ ...f, expense_groups: getGroups(f).map((x, i) => (i === gi ? { ...x, ...patch } : x)) }); return (
          <div key={gi} className="card" style={{ background: 'var(--cream)', boxShadow: 'none', marginTop: 10 }}>
            <div className="form">
              <Field label={t('اسم المجموعة')}><input value={g.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
              <Field label={t('النوع')}><select value={g.kind} onChange={(e) => upd({ kind: e.target.value })}>{Object.entries(GROUP_KINDS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></Field>
              <Field label={t('الشكل')}><select value={g.form} onChange={(e) => upd({ form: e.target.value })}>{Object.entries(GROUP_FORMS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></Field>
              <Field label={t('البنود (سطر لكل بند)')} full><textarea rows={3} value={g.items.join('\n')} onChange={(e) => upd({ items: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} /></Field>
            </div>
            <button className="btn sm bad" style={{ marginTop: 8 }} onClick={() => confirm(t('تمسح المجموعة؟ (المصاريف القديمة هتفضل زي ما هي)')) && setF({ ...f, expense_groups: getGroups(f).filter((_, i) => i !== gi) })}>{t('مسح المجموعة')}</button>
          </div>); })}
        <button className="btn" style={{ marginTop: 10 }} onClick={() => setF({ ...f, expense_groups: [...getGroups(f), { name: 'مجموعة جديدة', kind: 'opex', form: 'general', items: [] }] })}>{t('+ مجموعة جديدة')}</button>
      </div>
      <div className="card"><h3>{t('ربط n8n')}</h3>
        <p className="muted small" style={{ marginBottom: 10 }}>{t('رابط الـWebhook اللي n8n هيستقبل عليه كل حدث — حطّه هنا بعد ما فريق الـn8n يجهّز الـWorkflow المناظر.')}</p>
        <div className="form">
          <Field label={t('Webhook: اعتماد رسالة تواصل')} full><input dir="ltr" value={f.n8n_webhooks?.outreach_approved || ''} onChange={(e) => setF({ ...f, n8n_webhooks: { ...f.n8n_webhooks, outreach_approved: e.target.value } })} placeholder="https://your-n8n.app/webhook/..." /></Field>
          <Field label={t('Webhook: أوردر اتسلّم')} full><input dir="ltr" value={f.n8n_webhooks?.order_delivered || ''} onChange={(e) => setF({ ...f, n8n_webhooks: { ...f.n8n_webhooks, order_delivered: e.target.value } })} placeholder="https://your-n8n.app/webhook/..." /></Field>
        </div>
      </div>
      {isDemo && <div className="card"><h3>{t('وضع التجربة')}</h3><button className="btn bad" onClick={() => { if (confirm(t('تمسح كل بيانات التجربة وترجع للبداية؟'))) { local.reset(); location.reload(); } }}>{t('إعادة ضبط بيانات التجربة')}</button></div>}
    </>
  );
}
