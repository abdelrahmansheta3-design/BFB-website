import React, { useMemo, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { dateTime } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';

const STATUS = { new: 'جديد', contacted: 'اتكلّمنا معاه', quoted: 'بعتله عرض سعر', won: 'اتحول لعميل', lost: 'اعتذر/اتلغى' };
const KIND = { new: '', contacted: 'warn', quoted: 'warn', won: 'ok', lost: 'gray' };

function LeadModal({ l, onClose }) {
  const { act, go, newOrder } = useApp();
  const [notes, setNotes] = useState(l.notes || '');
  const setStatus = (status) => act(() => api.updateLead(l.id, { status, notes }), 'اتحدّث ✓');
  return (
    <Modal title={l.name} onClose={onClose}>
      <div className="form">
        {l.phone && <Field label="التليفون"><input dir="ltr" value={l.phone} disabled /></Field>}
        {l.email && <Field label="الإيميل"><input dir="ltr" value={l.email} disabled /></Field>}
        {l.company && <Field label="الشركة"><input value={l.company} disabled /></Field>}
        {l.boxes && <Field label="عدد البوكسات المطلوب"><input value={l.boxes} disabled /></Field>}
        <Field label="المصدر"><input value={l.source} disabled /></Field>
        <Field label="الرسالة" full><textarea value={l.message || ''} disabled /></Field>
        <Field label="ملاحظات المتابعة" full><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="اتكلمنا امتى، عايز إيه بالظبط..." /></Field>
      </div>
      {l.boxes > 50 && <div className="banner bad">⚠️ أوردر كبير (أكتر من ٥٠ بوكس) — يستاهل عرض سعر ومتابعة شخصية.</div>}
      <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
        {Object.entries(STATUS).map(([k, v]) => <button key={k} className={'btn sm' + (l.status === k ? ' pri' : '')} onClick={() => setStatus(k)}>{v}</button>)}
        <span className="sp" />
        <button className="btn pri" onClick={async () => { await act(() => api.updateLead(l.id, { status: 'won', notes })); newOrder(); onClose(); }}>حوّله لأوردر</button>
      </div>
    </Modal>
  );
}

export default function Leads() {
  const { data } = useApp();
  const [f, setF] = useState('all'); const [cur, setCur] = useState(null);
  const leads = data.leads || [];
  const rows = useMemo(() => leads.filter((l) => f === 'all' || l.status === f).sort((a, b) => b.created_at.localeCompare(a.created_at)), [leads, f]);
  return (
    <>
      <div className="top"><h1>الفرص</h1><span className="sp" /><span className="muted small">استفسارات بتيجي أوتوماتيك من فورم التواصل في الموقع</span></div>
      <div className="tabs">{[['all', 'الكل'], ...Object.entries(STATUS)].map(([k, l]) => <button key={k} className={'tab' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{l}</button>)}</div>
      <div className="card tw" style={{ marginTop: 12 }}>
        {rows.length === 0 ? <Empty>مفيش استفسارات لسه</Empty> : <table><thead><tr><th>التاريخ</th><th>الاسم</th><th>الشركة</th><th>التليفون</th><th className="num">بوكسات</th><th>المصدر</th><th>الحالة</th></tr></thead><tbody>
          {rows.map((l) => <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => setCur(l)}>
            <td className="small">{dateTime(l.created_at)}</td>
            <td><b>{l.name}</b></td><td className="small">{l.company}</td><td dir="ltr" className="small">{l.phone}</td>
            <td className="num">{l.boxes || '—'}{l.boxes > 50 && ' ⚠'}</td><td className="small">{l.source}</td>
            <td><Badge kind={KIND[l.status]}>{STATUS[l.status]}</Badge></td>
          </tr>)}
        </tbody></table>}
      </div>
      {cur && <LeadModal l={cur} onClose={() => setCur(null)} />}
    </>
  );
}
