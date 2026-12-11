import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { dateTime } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

const STATUS = { new: 'جديد', contacted: 'اتكلّمنا معاه', quoted: 'بعتله عرض سعر', won: 'اتحول لعميل', lost: 'اعتذر/اتلغى' };
const KIND = { new: '', contacted: 'warn', quoted: 'warn', won: 'ok', lost: 'gray' };

function LeadModal({ l, onClose }) {
  const { act, go, newOrder, t } = useApp();
  const [notes, setNotes] = useState(l.notes || '');
  const setStatus = (status) => act(() => api.updateLead(l.id, { status, notes }), t('اتحدّث ✓'));
  return (
    <Modal title={l.name} onClose={onClose}>
      <div className="form">
        {l.phone && <Field label={t('التليفون')}><input dir="ltr" value={l.phone} disabled /></Field>}
        {l.email && <Field label={t('الإيميل')}><input dir="ltr" value={l.email} disabled /></Field>}
        {l.company && <Field label={t('الشركة')}><input value={l.company} disabled /></Field>}
        {l.boxes && <Field label={t('عدد البوكسات المطلوب')}><input value={l.boxes} disabled /></Field>}
        <Field label={t('المصدر')}><input value={l.source} disabled /></Field>
        <Field label={t('الرسالة')} full><textarea value={l.message || ''} disabled /></Field>
        <Field label={t('ملاحظات المتابعة')} full><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('اتكلمنا امتى، عايز إيه بالظبط...')} /></Field>
      </div>
      {l.boxes > 50 && <div className="banner bad">⚠️ {t('أوردر كبير (أكتر من ٥٠ بوكس) — يستاهل عرض سعر ومتابعة شخصية.')}</div>}
      <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
        {Object.entries(STATUS).map(([k, v]) => <button key={k} className={'btn sm' + (l.status === k ? ' pri' : '')} onClick={() => setStatus(k)}>{t(v)}</button>)}
        <span className="sp" />
        <button className="btn pri" onClick={async () => { await act(() => api.updateLead(l.id, { status: 'won', notes })); newOrder(); onClose(); }}>{t('حوّله لأوردر')}</button>
      </div>
    </Modal>
  );
}

export default function Leads() {
  const { data, t } = useApp();
  const [f, setF] = useState('all'); const [cur, setCur] = useState(null);
  const leads = data.leads || [];
  const rows = useMemo(() => leads.filter((l) => f === 'all' || l.status === f).sort((a, b) => b.created_at.localeCompare(a.created_at)), [leads, f]);
  return (
    <>
      <div className="top"><h1>{t('الفرص')}</h1><span className="sp" /><span className="muted small">{t('استفسارات بتيجي أوتوماتيك من فورم التواصل في الموقع')}</span></div>
      <div className="tabs">{[['all', 'الكل'], ...Object.entries(STATUS)].map(([k, l]) => <button key={k} className={'tab' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{t(l)}</button>)}</div>
      <div className="card tw" style={{ marginTop: 12 }}>
        {rows.length === 0 ? <Empty>{t('مفيش استفسارات لسه')}</Empty> : <table><thead><tr><th>{t('التاريخ')}</th><th>{t('الاسم')}</th><th>{t('الشركة')}</th><th>{t('التليفون')}</th><th className="num">{t('بوكسات')}</th><th>{t('المصدر')}</th><th>{t('الحالة')}</th></tr></thead><tbody>
          {rows.map((l) => <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => setCur(l)}>
            <td className="small">{dateTime(l.created_at)}</td>
            <td><b>{l.name}</b></td><td className="small">{l.company}</td><td dir="ltr" className="small">{l.phone}</td>
            <td className="num">{l.boxes || '—'}{l.boxes > 50 && ' ⚠'}</td><td className="small">{l.source}</td>
            <td><Badge kind={KIND[l.status]}>{t(STATUS[l.status])}</Badge></td>
          </tr>)}
        </tbody></table>}
      </div>
      {cur && <LeadModal l={cur} onClose={() => setCur(null)} />}
    </>
  );
}
