import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { dateShort, dateTime, iso } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

const STATUS = { new: 'جديد', contacted: 'اتكلّمنا معاه', quoted: 'بعتله عرض سعر', won: 'اتحول لعميل', lost: 'اعتذر/اتلغى' };
const KIND = { new: '', contacted: 'warn', quoted: 'warn', won: 'ok', lost: 'gray' };
// outreach_status نص حر بيتطوّر مع الـn8n workflows — دي تسميات عرض بس لأشهر القيم، أي قيمة تانية بتتعرض زي ما هي
const OUTREACH = { new: 'جديدة', researched: 'اتعمللها بحث', drafted: 'مسودة رسالة', approved: 'اتعمدت للإرسال', in_conversation: 'في محادثة', replied: 'ردّ العميل', paused: 'متوقفة مؤقتًا', meeting_booked: 'اجتماع محجوز', won: 'كسبناها', lost: 'خسرناها' };
const OUTREACH_KIND = { new: '', researched: '', drafted: 'warn', approved: 'warn', in_conversation: 'ok', replied: 'ok', paused: 'gray', meeting_booked: 'ok', won: 'ok', lost: 'gray' };
const outreachLabel = (t, v) => t(OUTREACH[v] || v);

function ContactsBox({ leadId, contacts, act, t }) {
  const [adding, setAdding] = useState(false);
  const [c, setC] = useState({ name: '', title: '', phone: '', email: '' });
  const add = async () => {
    const ok = await act(async () => {
      if (!c.name.trim()) throw new Error(t('اكتب الاسم'));
      await api.saveRow('lead_contacts', { lead_id: leadId, name: c.name.trim(), title: c.title || null, phone: c.phone || null, email: c.email || null, is_primary: false });
    }, t('اتضاف ✓'));
    if (ok) { setC({ name: '', title: '', phone: '', email: '' }); setAdding(false); }
  };
  return (
    <div>
      <div className="row">{!adding && <button type="button" className="btn sm" onClick={() => setAdding(true)}>{t('+ جهة اتصال')}</button>}</div>
      {contacts.length === 0 && !adding && <p className="muted small">{t('لسه مفيش جهات اتصال إضافية')}</p>}
      {contacts.map((x) => (
        <div className="row" key={x.id} style={{ marginTop: 8 }}>
          <div><b>{x.name}</b>{x.title && <span className="muted small"> · {x.title}</span>}</div>
          {x.phone && <span className="muted small" dir="ltr">{x.phone}</span>}
          {x.email && <span className="muted small" dir="ltr">{x.email}</span>}
          <span className="sp" />
          <button type="button" className="btn sm ghost bad" onClick={() => confirm(t('تمسح جهة الاتصال؟')) && act(() => api.deleteRow('lead_contacts', x.id))}>✕</button>
        </div>
      ))}
      {adding && <div className="form" style={{ marginTop: 10 }}>
        <Field label={t('الاسم')}><input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus /></Field>
        <Field label={t('المسمى')}><input value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></Field>
        <Field label={t('رقم التليفون')}><input dir="ltr" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
        <Field label={t('الإيميل')}><input dir="ltr" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
        <div className="row" style={{ gridColumn: '1 / -1' }}>
          <button type="button" className="btn sm pri" onClick={add}>{t('حفظ')}</button>
          <button type="button" className="btn sm ghost" onClick={() => setAdding(false)}>{t('إلغاء')}</button>
        </div>
      </div>}
    </div>
  );
}

function LeadModal({ l, onClose }) {
  const { act, newOrder, data, t } = useApp();
  const [f, setF] = useState({
    notes: l.notes || '', assigned_to: l.assigned_to || '', next_action: l.next_action || '', next_action_due_date: l.next_action_due_date || '',
    quote_amount: l.quote_amount ?? '', event_date: l.event_date || '', expected_headcount: l.expected_headcount ?? '', loss_reason: l.loss_reason || '',
  });
  const contacts = (data.lead_contacts || []).filter((c) => c.lead_id === l.id);
  const history = (data.lead_stage_history || []).filter((h) => h.lead_id === l.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const canApprove = !['approved', 'in_conversation', 'replied', 'meeting_booked', 'won', 'lost'].includes(l.outreach_status) && (l.generated_subject || l.generated_body);

  const save = () => act(() => api.updateLead(l.id, {
    notes: f.notes, assigned_to: f.assigned_to || null, next_action: f.next_action || null, next_action_due_date: f.next_action_due_date || null,
    quote_amount: f.quote_amount === '' ? null : Number(f.quote_amount), event_date: f.event_date || null,
    expected_headcount: f.expected_headcount === '' ? null : Number(f.expected_headcount), loss_reason: f.loss_reason || null,
  }), t('اتحدّث ✓'));
  const setStatus = (status) => act(() => api.updateLead(l.id, { status }), t('اتحدّث ✓'));
  const approve = () => act(() => api.updateLead(l.id, { outreach_status: 'approved' }), t('اتعمدت للإرسال ✓'));

  return (
    <Modal title={l.company ? `${l.company} · ${l.name}` : l.name} onClose={onClose} wide>
      <div className="form">
        {l.phone && <Field label={t('التليفون')}><input dir="ltr" value={l.phone} disabled /></Field>}
        {l.email && <Field label={t('الإيميل')}><input dir="ltr" value={l.email} disabled /></Field>}
        {l.company && <Field label={t('الشركة')}><input value={l.company} disabled /></Field>}
        {l.boxes ? <Field label={t('عدد البوكسات المطلوب')}><input value={l.boxes} disabled /></Field> : null}
        <Field label={t('المصدر')}><input value={l.source} disabled /></Field>
        <Field label={t('مسؤول المتابعة')}><input value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })} /></Field>
        <Field label={t('تاريخ المناسبة')}><input type="date" value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} /></Field>
        <Field label={t('العدد المتوقع')}><input type="number" min="0" value={f.expected_headcount} onChange={(e) => setF({ ...f, expected_headcount: e.target.value })} /></Field>
        <Field label={t('قيمة عرض السعر')}><input type="number" min="0" value={f.quote_amount} onChange={(e) => setF({ ...f, quote_amount: e.target.value })} /></Field>
        <Field label={t('الخطوة الجاية')}><input value={f.next_action} onChange={(e) => setF({ ...f, next_action: e.target.value })} /></Field>
        <Field label={t('ميعاد الخطوة الجاية')}><input type="date" value={f.next_action_due_date} onChange={(e) => setF({ ...f, next_action_due_date: e.target.value })} /></Field>
        {l.message && <Field label={t('الرسالة')} full><textarea value={l.message} disabled /></Field>}
        <Field label={t('ملاحظات المتابعة')} full><textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder={t('اتكلمنا امتى، عايز إيه بالظبط...')} /></Field>
        {l.status === 'lost' && <Field label={t('سبب الاعتذار')} full><input value={f.loss_reason} onChange={(e) => setF({ ...f, loss_reason: e.target.value })} /></Field>}
      </div>
      {l.boxes > 50 && <div className="banner bad">⚠️ {t('أوردر كبير (أكتر من ٥٠ بوكس) — يستاهل عرض سعر ومتابعة شخصية.')}</div>}

      <h3 style={{ marginTop: 16 }}>{t('التواصل الآلي (n8n)')}</h3>
      <div className="row">
        <Badge kind={OUTREACH_KIND[l.outreach_status]}>{outreachLabel(t, l.outreach_status)}</Badge>
        <span className="sp" />
        {canApprove && <button className="btn sm pri" onClick={approve}>{t('اعتماد الرسالة للإرسال')}</button>}
      </div>
      {l.research_context && <p className="muted small" style={{ marginTop: 8 }}>🔎 {l.research_context}</p>}
      {(l.generated_subject || l.generated_body) && <div className="card" style={{ marginTop: 8, boxShadow: 'none', background: 'var(--cream)' }}>
        {l.generated_subject && <div><b>{t('عنوان الرسالة')}:</b> {l.generated_subject}</div>}
        {l.generated_body && <div className="muted small" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{l.generated_body}</div>}
      </div>}

      <h3 style={{ marginTop: 16 }}>{t('جهات الاتصال')}</h3>
      <ContactsBox leadId={l.id} contacts={contacts} act={act} t={t} />

      {history.length > 0 && <>
        <h3 style={{ marginTop: 16 }}>{t('سجل المراحل')}</h3>
        <div className="chips">{history.slice(0, 12).map((h) => <span className="chip" key={h.id}>{dateTime(h.created_at)} · {h.field === 'status' ? t(STATUS[h.from_value]) : outreachLabel(t, h.from_value)} → {h.field === 'status' ? t(STATUS[h.to_value]) : outreachLabel(t, h.to_value)} · {h.changed_by}</span>)}</div>
      </>}

      <div className="row" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        {Object.entries(STATUS).map(([k, v]) => <button key={k} className={'btn sm' + (l.status === k ? ' pri' : '')} onClick={() => setStatus(k)}>{t(v)}</button>)}
        <span className="sp" />
        <button className="btn" onClick={save}>{t('حفظ')}</button>
        <button className="btn pri" onClick={async () => { await act(() => api.updateLead(l.id, { status: 'won' })); newOrder(); onClose(); }}>{t('حوّله لأوردر')}</button>
      </div>
    </Modal>
  );
}

export default function Leads() {
  const { data, t } = useApp();
  const [f, setF] = useState('all'); const [cur, setCur] = useState(null);
  const leads = data.leads || [];
  const today = iso();
  const rows = useMemo(() => leads.filter((l) => f === 'all' || l.status === f).sort((a, b) => b.created_at.localeCompare(a.created_at)), [leads, f]);
  return (
    <>
      <div className="top"><h1>{t('الفرص')}</h1><span className="sp" /><span className="muted small">{t('استفسارات بتيجي أوتوماتيك من فورم التواصل في الموقع، أو من أجندة التواصل الآلي (n8n)')}</span></div>
      <div className="tabs">{[['all', 'الكل'], ...Object.entries(STATUS)].map(([k, l]) => <button key={k} className={'tab' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{t(l)}</button>)}</div>
      <div className="card tw" style={{ marginTop: 12 }}>
        {rows.length === 0 ? <Empty>{t('مفيش استفسارات لسه')}</Empty> : <table><thead><tr><th>{t('التاريخ')}</th><th>{t('الاسم')}</th><th>{t('الشركة')}</th><th>{t('التليفون')}</th><th className="num">{t('بوكسات')}</th><th>{t('مسؤول المتابعة')}</th><th>{t('الخطوة الجاية')}</th><th>{t('التواصل الآلي')}</th><th>{t('الحالة')}</th></tr></thead><tbody>
          {rows.map((l) => <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => setCur(l)}>
            <td className="small">{dateTime(l.created_at)}</td>
            <td><b>{l.name}</b></td><td className="small">{l.company}</td><td dir="ltr" className="small">{l.phone}</td>
            <td className="num">{l.boxes || '—'}{l.boxes > 50 && ' ⚠'}</td>
            <td className="small">{l.assigned_to || '—'}</td>
            <td className="small">{l.next_action ? <>{l.next_action}{l.next_action_due_date && <div className={'muted' + (l.next_action_due_date < today ? ' bad-t' : '')}>{dateShort(l.next_action_due_date)}</div>}</> : '—'}</td>
            <td><Badge kind={OUTREACH_KIND[l.outreach_status]}>{outreachLabel(t, l.outreach_status)}</Badge></td>
            <td><Badge kind={KIND[l.status]}>{t(STATUS[l.status])}</Badge></td>
          </tr>)}
        </tbody></table>}
      </div>
      {cur && <LeadModal l={leads.find((x) => x.id === cur.id) || cur} onClose={() => setCur(null)} />}
    </>
  );
}
