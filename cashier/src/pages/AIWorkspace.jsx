// AI Workspace (Phase 1): talk to the AI Manager or any agent, see each agent's real status, follow every task's
// timeline, decide approvals, and stop everything with one switch. Every number here comes from ai_* records.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { dateTime } from '../lib/util.js';
import { Badge, Empty, Field, Modal } from '../ui.jsx';
import { agentStatus, agentStats, TERMINAL } from '../../supabase/functions/_shared/ai-contract.js';

const DEPT = { management: 'الإدارة', sales: 'المبيعات', procurement: 'المشتريات', marketing: 'التسويق', operations: 'العمليات', quality: 'مراقبة الجودة' };
const DEPT_ORDER = ['management', 'sales', 'procurement', 'quality', 'marketing', 'operations'];
const AST = { working: ['شغّال', 'ok'], idle: ['متاح', ''], scheduled: ['في الطابور', 'warn'], awaiting_approval: ['مستني موافقة', 'warn'], error: ['فيه خطأ', 'bad'], paused: ['متوقف مؤقتًا', 'gray'], offline: ['مقفول', 'gray'], not_configured: ['مش متوصّل', 'gray'] };
const JST = { queued: ['في الطابور', 'warn'], dispatched: ['اتبعت', 'warn'], running: ['شغّال', 'ok'], awaiting_approval: ['مستني موافقة', 'warn'], succeeded: ['تمّت', 'ok'], failed: ['فشل', 'bad'], cancel_requested: ['طلب إلغاء', 'gray'], cancelled: ['اتلغى', 'gray'] };
const money = (v) => (v == null ? '—' : '$' + Number(v).toFixed(Number(v) < 1 ? 4 : 2));
const dur = (ms) => (ms == null ? '—' : ms < 60000 ? Math.round(ms / 1000) + 's' : Math.round(ms / 60000) + 'm');

export default function AIWorkspace() {
  const { t, user, flash } = useApp();
  const [ai, setAi] = useState(null);
  const [err, setErr] = useState(null);
  const [sel, setSel] = useState('manager');
  const [tab, setTab] = useState('chat');
  const [openJob, setOpenJob] = useState(null);
  const box = useRef(null);

  const load = useCallback(async () => { try { setAi(await api.loadAI()); setErr(null); } catch (e) { setErr(e.message); } }, []);
  const hasOpen = ai?.jobs.some((j) => !TERMINAL.includes(j.status));
  useEffect(() => { load(); }, [load]);
  // Simplest reliable "real-time": poll every 4s while a task is open, every 30s otherwise; only when the tab is visible.
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && box.current?.offsetParent && load(), hasOpen ? 4000 : 30000);
    return () => clearInterval(id);
  }, [load, hasOpen]);

  const run = async (fn, okMsg) => { try { await fn(); await load(); if (okMsg) flash(t(okMsg)); return true; } catch (e) { flash(e.message, true); return false; } };

  const status = useMemo(() => Object.fromEntries((ai?.agents || []).map((a) => [a.id, agentStatus(a, ai.jobs, ai.approvals)])), [ai]);
  if (err && !ai) return <div className="card"><h2>{t('مساحة AI')}</h2><p className="bad-t">{err}</p><p className="muted small">{t('لو الجداول لسه ما اتضافتش على قاعدة البيانات، الصفحة دي مش هتشتغل.')}</p></div>;
  if (!ai) return <Empty>{t('بيحمّل…')}</Empty>;

  const agent = ai.agents.find((a) => a.id === sel) || ai.agents[0];
  const all = agentStats(ai.jobs);
  const pending = ai.approvals.filter((a) => a.status === 'pending');
  const configured = ai.agents.filter((a) => a.workflow_url).length;
  const counts = Object.values(status).reduce((m, s) => ({ ...m, [s]: (m[s] || 0) + 1 }), {});

  return (
    <div ref={box} className="aiw">
      <div className="row" style={{ alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>{t('مساحة AI')}</h2>
        {ai.testMode && <Badge kind="warn">{t('وضع تجربة: مفيش إيميلات أو رسايل حقيقية بتتبعت')}</Badge>}
        {ai.kill && <Badge kind="red">{t('الإيقاف الطارئ شغّال')}</Badge>}
        <span className="sp" />
        {ai.kill
          ? user.role === 'owner' && <button className="btn sm" onClick={() => confirm(t('تشغّل الـAgents تاني؟')) && run(() => api.aiKill(false), 'اتشغّل ✓')}>{t('إلغاء الإيقاف الطارئ')}</button>
          : <button className="btn sm bad" onClick={() => confirm(t('توقف كل المهام الجديدة وأي إرسال خارجي؟')) && run(() => api.aiKill(true), 'اتوقف ✓')}>⏻ {t('إيقاف طارئ')}</button>}
      </div>

      <div className="aiw-kpis">
        <Kpi label={t('Agents متوصّلين')} value={`${configured} / ${ai.agents.length}`} />
        <Kpi label={t('شغّالين دلوقتي')} value={counts.working || 0} />
        <Kpi label={t('مستني موافقتك')} value={pending.length} warn={pending.length > 0} />
        <Kpi label={t('خلصت النهاردة')} value={all.completed_today} />
        <Kpi label={t('فشلت النهاردة')} value={all.failed_today} warn={all.failed_today > 0} />
        <Kpi label={t('تكلفة النهاردة')} value={money(all.cost_today_usd)} />
      </div>

      {pending.length > 0 && <Approvals items={pending} agents={ai.agents} run={run} t={t} />}

      <div className="aiw-grid">
        <aside className="card aiw-list">
          {DEPT_ORDER.map((d) => {
            const list = ai.agents.filter((a) => a.department === d); if (!list.length) return null;
            return (
              <div key={d}>
                <div className="aiw-dept">{t(DEPT[d])}</div>
                {list.map((a) => (
                  <button key={a.id} className={'aiw-agent' + (a.id === agent.id ? ' on' : '')} onClick={() => setSel(a.id)}>
                    <span className="aiw-av">{a.name[0]}</span>
                    <span className="aiw-who"><b>{a.name}</b><small>{a.title}</small></span>
                    <Badge kind={AST[status[a.id]][1]}>{t(AST[status[a.id]][0])}</Badge>
                  </button>
                ))}
              </div>
            );
          })}
        </aside>

        <select className="aiw-pick" value={agent.id} onChange={(e) => setSel(e.target.value)}>
          {DEPT_ORDER.map((d) => <optgroup key={d} label={t(DEPT[d])}>{ai.agents.filter((a) => a.department === d).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.title} · {t(AST[status[a.id]][0])}</option>)}</optgroup>)}
        </select>
        <section className="card aiw-main">
          <div className="row" style={{ alignItems: 'center' }}>
            <span className="aiw-av lg">{agent.name[0]}</span>
            <div><b>{agent.name}</b> · <span className="muted">{agent.title}</span><div className="muted small">{t(DEPT[agent.department])} · {agent.model || t('مفيش موديل محدد')}</div></div>
            <span className="sp" />
            <Badge kind={AST[status[agent.id]][1]}>{t(AST[status[agent.id]][0])}</Badge>
          </div>
          <p className="muted small" style={{ margin: '8px 0 12px' }}>{agent.description}</p>
          <div className="tabs" style={{ marginBottom: 12 }}>
            {[['chat', 'المحادثة'], ['outputs', 'النتايج'], ['tasks', 'المهام'], ['overview', 'الأداء'], ['settings', 'الإعدادات']].map(([k, l]) => (
              <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{t(l)}</button>
            ))}
          </div>
          {tab === 'chat' && <Chat agent={agent} st={status[agent.id]} ai={ai} run={run} t={t} onJob={setOpenJob} />}
          {tab === 'outputs' && <Outputs records={(ai.records || []).filter((r) => r.agent_id === agent.id)} t={t} onJob={setOpenJob} />}
          {tab === 'tasks' && <Tasks jobs={ai.jobs.filter((j) => j.agent_id === agent.id)} t={t} onJob={setOpenJob} />}
          {tab === 'overview' && <Overview agent={agent} ai={ai} t={t} />}
          {tab === 'settings' && <Settings agent={agent} run={run} t={t} isOwner={user.role === 'owner'} />}
        </section>
      </div>
      {openJob && <JobModal job={ai.jobs.find((j) => j.id === openJob)} ai={ai} run={run} t={t} onClose={() => setOpenJob(null)} />}
    </div>
  );
}

const Kpi = ({ label, value, warn }) => <div className={'card aiw-kpi' + (warn ? ' warn' : '')}><small>{label}</small><b dir="ltr">{value}</b></div>;

function Chat({ agent, st, ai, run, t, onJob }) {
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [files, setFiles] = useState([]);
  const end = useRef(null); const pick = useRef(null);
  const msgs = ai.messages.filter((m) => m.agent_id === agent.id);
  const jobOf = (id) => ai.jobs.find((j) => j.id === id);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs.length]);
  const blocked = ai.kill ? 'الإيقاف الطارئ شغّال' : st === 'not_configured' ? 'الـAgent ده مش متوصّل بـworkflow لسه. وصّله من تاب الإعدادات (أو استخدم mock://echo أو mock://sales أو mock://procurement للتجربة).' : st === 'offline' ? 'الـAgent ده مقفول. شغّله من الإعدادات.' : st === 'paused' ? 'الـAgent ده متوقف مؤقتًا.' : null;
  const send = async () => {
    if ((!msg.trim() && !files.length) || busy) return; setBusy(true);
    const ok = await run(async () => {
      const paths = []; for (const f of files) paths.push(await api.aiUpload(f));
      return api.aiSend(agent.id, msg.trim() || 'راجع الصور دي', paths);
    });
    if (ok) { setMsg(''); setFiles([]); } setBusy(false);
  };
  return (
    <div>
      <div className="aiw-chat">
        {!msgs.length && <p className="muted small">{t('لسه مفيش رسايل مع الـAgent ده.')}</p>}
        {msgs.map((m) => {
          const j = m.job_id && jobOf(m.job_id);
          return (
            <div key={m.id} className={'aiw-msg ' + m.role}>
              <div className="aiw-bubble" dir="auto">{m.body}{m.role === 'user' && j?.input?.attachments?.length > 0 && <div className="muted small">📎 {j.input.attachments.length} {t('صورة')}</div>}</div>
              <div className="muted small">
                {dateTime(m.created_at)}
                {m.role === 'user' && j && <> · <a href="#" onClick={(e) => { e.preventDefault(); onJob(j.id); }}><Badge kind={JST[j.status][1]}>{t(JST[j.status][0])}{j.progress != null && !TERMINAL.includes(j.status) ? ` ${j.progress}%` : ''}</Badge></a></>}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {blocked ? <div className="banner info small">{t(blocked)}</div> : (
        <div className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
          <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files].slice(0, 4)); e.target.value = ''; }} />
          <button className="btn" title={t('ارفع صور (لحد ٤)')} onClick={() => pick.current?.click()}>📎{files.length ? ` ${files.length}` : ''}</button>
          {files.length > 0 && <button className="btn sm" onClick={() => setFiles([])}>✕</button>}
          <textarea rows={2} dir="auto" value={msg} placeholder={t('اكتب طلبك بالعربي أو الإنجليزي…')} onChange={(e) => setMsg(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} style={{ flex: 1 }} />
          <button className="btn pri" disabled={busy || (!msg.trim() && !files.length)} onClick={send}>{busy ? '…' : t('ابعت')}</button>
        </div>
      )}
    </div>
  );
}

// What each agent actually produced (ai_records). Columns per kind; anything unknown falls back to a generic view.
const KIND = {
  lead: ['Leads', [['الاسم', 'name'], ['الشركة', 'company'], ['المسمى', 'title'], ['الإيميل', 'email'], ['التليفون', 'phone'], ['LinkedIn', 'linkedin'], ['Apollo credits', 'credits']]],
  research: ['أبحاث', [['الشركة', 'company'], ['اللي اتعرف', 'finding']]],
  email_draft: ['إيميلات مكتوبة', [['لـ', 'to'], ['العنوان', 'subject'], ['النص', 'body'], ['كلمات', 'words']]],
  qc_review: ['مراجعة الجودة', [['النتيجة', 'result'], ['الملاحظات', 'checks']]],
  campaign_enrollment: ['دخلوا حملة', [['الحملة', 'campaign'], ['الإيميل', 'email']]],
  email_sent: ['إيميلات اتبعتت فعلًا', [['لـ', 'to'], ['العنوان', 'subject'], ['الحملة', 'campaign'], ['وقت الإرسال', 'sent_at']]],
  reply: ['ردود', [['من', 'from'], ['مهتم؟', 'interested'], ['الرد', 'text']]],
  bounce: ['ارتدت', [['الإيميل', 'email'], ['السبب', 'reason']]],
  unsubscribe: ['ألغوا الاشتراك', [['الإيميل', 'email']]],
  supplier: ['موردين', [['الاسم', 'name'], ['النوع', 'type'], ['المدينة', 'city'], ['أقل كمية', 'moq'], ['الدفع', 'payment_terms'], ['التليفون', 'phone'], ['الموقع', 'website']]],
  quote: ['عروض أسعار', [['المورد', 'supplier'], ['المنتج', 'product'], ['العبوة', 'pack'], ['السعر', 'price_aed'], ['سعر الوحدة', 'unit_price_aed'], ['الوحدة', 'unit']]],
  comparison: ['مقارنات', [['المنتج', 'product'], ['الأفضل', 'best'], ['توفير/وحدة', 'saving_per_unit_aed'], ['ملاحظة', 'note']]],
  rfq: ['طلبات عروض أسعار', [['المورد', 'supplier'], ['المنتجات', 'items']]],
  po_draft: ['مسودات أوامر شراء', [['المورد', 'supplier'], ['الإجمالي', 'total_aed'], ['البنود', 'items']]],
};
const cell = (v) => v == null || v === '' ? '—' : Array.isArray(v) ? v.join(' · ') : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? (v ? '✓' : '✗') : String(v);
const link = (v) => typeof v === 'string' && /^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noopener noreferrer">↗</a> : <span dir="auto">{cell(v)}</span>;

function Outputs({ records, t, onJob }) {
  if (!records.length) return <p className="muted small">{t('لسه مفيش نتايج من الـAgent ده. أي حاجة الـworkflow بيطلّعها (leads، إيميلات، موردين…) هتظهر هنا.')}</p>;
  const kinds = [...new Set(records.map((r) => r.kind))].sort((a, b) => (KIND[a] ? 0 : 1) - (KIND[b] ? 0 : 1));
  return (
    <div>
      <div className="aiw-kpis">{kinds.map((k) => <Kpi key={k} label={t(KIND[k]?.[0] || k)} value={records.filter((r) => r.kind === k).length} />)}</div>
      {kinds.map((k) => {
        const rows = records.filter((r) => r.kind === k);
        const cols = KIND[k]?.[1] || [['التفاصيل', null]];
        return (
          <div key={k} style={{ marginTop: 14 }}>
            <h4>{t(KIND[k]?.[0] || k)} <span className="muted small">({rows.length})</span></h4>
            <div className="tw"><table><thead><tr><th>{t('العنوان')}</th><th>{t('الحالة')}</th>{cols.map(([l]) => <th key={l}>{t(l)}</th>)}<th>{t('التكلفة')}</th><th>{t('امتى')}</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id} className="click" onClick={() => onJob(r.job_id)}>
                  <td dir="auto">{r.title || '—'}{r.test_mode && <Badge kind="warn">{t('تجربة')}</Badge>}</td>
                  <td className="small">{r.status || '—'}</td>
                  {cols.map(([l, f]) => <td key={l} className="small">{f ? link(r.data?.[f]) : <code dir="ltr">{JSON.stringify(r.data).slice(0, 160)}</code>}</td>)}
                  <td className="small">{money(r.cost_usd)}</td>
                  <td className="small">{dateTime(r.created_at)}</td>
                </tr>))}</tbody></table></div>
          </div>
        );
      })}
    </div>
  );
}

function Tasks({ jobs, t, onJob }) {
  if (!jobs.length) return <p className="muted small">{t('مفيش مهام لسه.')}</p>;
  return (
    <div className="tw"><table><thead><tr><th>{t('المهمة')}</th><th>{t('الحالة')}</th><th>{t('اتعملت')}</th><th>{t('المدة')}</th><th>{t('التكلفة')}</th><th>{t('تجربة؟')}</th></tr></thead>
      <tbody>{jobs.map((j) => (
        <tr key={j.id} className="click" onClick={() => onJob(j.id)}>
          <td dir="auto">{j.title}{j.retry_count > 0 && <span className="muted small"> · retry {j.retry_count}</span>}</td>
          <td><Badge kind={JST[j.status][1]}>{t(JST[j.status][0])}</Badge></td>
          <td className="small">{dateTime(j.created_at)}</td>
          <td className="small">{dur(j.started_at && j.finished_at ? Date.parse(j.finished_at) - Date.parse(j.started_at) : null)}</td>
          <td className="small">{money(j.cost_actual_usd ?? j.cost_estimated_usd)}{j.cost_actual_usd == null && j.cost_estimated_usd != null && <span className="muted"> ~</span>}</td>
          <td className="small">{j.test_mode ? t('أيوه') : t('لأ')}</td>
        </tr>))}</tbody></table></div>
  );
}

function Overview({ agent, ai, t }) {
  const s = agentStats(ai.jobs, agent.id);
  const week = ai.jobs.filter((j) => j.agent_id === agent.id && j.status === 'succeeded' && Date.now() - Date.parse(j.created_at) < 7 * 864e5).length;
  const rows = [
    ['خلصت النهاردة', s.completed_today], ['خلصت آخر ٧ أيام', week], ['فشلت النهاردة', s.failed_today], ['مهام مفتوحة', s.pending],
    ['نسبة النجاح', s.success_rate == null ? '—' : Math.round(s.success_rate * 100) + '%'], ['متوسط المدة', dur(s.avg_duration_ms)],
    ['تكلفة النهاردة', money(s.cost_today_usd) + ' / ' + money(agent.daily_budget_usd)], ['تكلفة الشهر', money(s.cost_month_usd) + ' / ' + money(agent.monthly_budget_usd)],
    ['موافقات مستنية', ai.approvals.filter((a) => a.agent_id === agent.id && a.status === 'pending').length],
  ];
  return (
    <div>
      <div className="aiw-kpis">{rows.map(([l, v]) => <Kpi key={l} label={t(l)} value={v} />)}</div>
      <p className="muted small">{t('اللي الـAgent طلّعه فعلًا (Leads، إيميلات، موردين…) في تاب النتايج.')}</p>
    </div>
  );
}

function Settings({ agent, run, t, isOwner }) {
  const [f, setF] = useState(agent);
  useEffect(() => setF(agent), [agent.id]); // eslint-disable-line
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = () => {
    const patch = { model: f.model || '', workflow_url: f.workflow_url || '', enabled: !!f.enabled, paused: !!f.paused, instructions: f.instructions || '',
      daily_budget_usd: Number(f.daily_budget_usd), monthly_budget_usd: Number(f.monthly_budget_usd), max_tasks_per_day: Number(f.max_tasks_per_day), max_retries: Number(f.max_retries) };
    if (isOwner) patch.external_comm = !!f.external_comm;
    run(() => api.aiSetAgent(agent.id, patch), 'اتحفظ ✓');
  };
  return (
    <div className="form">
      <Field label={t('رابط الـworkflow (n8n)')} full><input dir="ltr" value={f.workflow_url || ''} onChange={set('workflow_url')} placeholder="builtin://agent · https://… · mock://echo" /></Field>
      <Field label={t('الموديل (OpenRouter)')}><input dir="ltr" value={f.model || ''} onChange={set('model')} placeholder="anthropic/…" /></Field>
      <Field label={t('حد المهام في اليوم')}><input type="number" value={f.max_tasks_per_day} onChange={set('max_tasks_per_day')} /></Field>
      <Field label={t('ميزانية يومية ($)')}><input type="number" step="0.01" value={f.daily_budget_usd} onChange={set('daily_budget_usd')} /></Field>
      <Field label={t('ميزانية شهرية ($)')}><input type="number" step="0.01" value={f.monthly_budget_usd} onChange={set('monthly_budget_usd')} /></Field>
      <Field label={t('أقصى عدد إعادة محاولة')}><input type="number" value={f.max_retries} onChange={set('max_retries')} /></Field>
      <Field label={t('تعليمات الـAgent')} full><textarea rows={4} dir="auto" value={f.instructions || ''} onChange={set('instructions')} /></Field>
      <label className="row small"><input type="checkbox" style={{ width: 'auto' }} checked={!!f.enabled} onChange={set('enabled')} /> {t('مفعّل')}</label>
      <label className="row small"><input type="checkbox" style={{ width: 'auto' }} checked={!!f.paused} onChange={set('paused')} /> {t('متوقف مؤقتًا')}</label>
      <label className="row small"><input type="checkbox" style={{ width: 'auto' }} disabled={!isOwner} checked={!!f.external_comm} onChange={set('external_comm')} /> {t('مسموح له يتواصل مع ناس برّه BFB (بعد موافقتك على كل رسالة) — المالك بس')}</label>
      <p className="muted small full">{t('إجراءات محتاجة موافقة دايمًا')}: {agent.approval_actions?.length ? agent.approval_actions.join(', ') : '—'}</p>
      <div className="row full"><button className="btn pri" onClick={save}>{t('حفظ')}</button></div>
    </div>
  );
}

function Approvals({ items, agents, run, t }) {
  const [note, setNote] = useState({});
  const name = (id) => agents.find((a) => a.id === id)?.name || id;
  const decide = (id, d) => run(() => api.aiDecide(id, d, note[id]), d === 'approved' ? 'اتوافق ✓' : 'اتسجّل ✓');
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3 style={{ marginTop: 0 }}>{t('مستني موافقتك')} ({items.length})</h3>
      {items.map((a) => (
        <div key={a.id} className="aiw-approval">
          <div className="row"><b>{name(a.agent_id)}</b><Badge>{a.action}</Badge>{a.target && <span>{a.target}</span>}<span className="sp" /><span className="muted small">{dateTime(a.created_at)}</span></div>
          {a.recipients?.length > 0 && <div className="small" dir="ltr">→ {a.recipients.map((r) => (typeof r === 'string' ? r : r.email || r.name)).join(', ')}</div>}
          {a.purpose && <div className="muted small">{a.purpose}</div>}
          {a.action === 'crm_write' ? <table className="small" dir="auto"><tbody><tr><td className="muted">{t('النوع')}</td><td><b>{a.content?.kind}</b></td></tr>{Object.entries(a.content?.data || {}).map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td>{String(v)}</td></tr>)}</tbody></table> :
          <pre className="aiw-pre" dir="auto">{a.content?.subject ? `${a.content.subject}\n\n${a.content.body || ''}` : JSON.stringify(a.content, null, 2)}</pre>}
          {a.estimated_cost_usd != null && <div className="muted small">{t('تكلفة متوقعة')}: {money(a.estimated_cost_usd)}</div>}
          <div className="row" style={{ marginTop: 6 }}>
            <input placeholder={t('سبب الرفض أو المطلوب تعديله')} value={note[a.id] || ''} onChange={(e) => setNote({ ...note, [a.id]: e.target.value })} style={{ flex: 1 }} />
            <button className="btn sm ok" onClick={() => decide(a.id, 'approved')}>{t('موافق')}</button>
            <button className="btn sm" onClick={() => decide(a.id, 'revision_requested')}>{t('عدّل')}</button>
            <button className="btn sm bad" onClick={() => decide(a.id, 'rejected')}>{t('رفض')}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function JobModal({ job, ai, run, t, onClose }) {
  if (!job) return null;
  const trace = ai.jobs.filter((j) => j.trace_id === job.trace_id);
  const events = ai.events.filter((e) => e.trace_id === job.trace_id);
  const name = (id) => ai.agents.find((a) => a.id === id)?.name || id;
  return (
    <Modal title={job.title} onClose={onClose} wide>
      <div className="row small" style={{ flexWrap: 'wrap' }}>
        <Badge kind={JST[job.status][1]}>{t(JST[job.status][0])}</Badge>
        <span className="muted" dir="ltr">trace {job.trace_id.slice(0, 8)} · job {job.id.slice(0, 8)}</span>
        {job.test_mode && <Badge kind="warn">{t('تجربة')}</Badge>}
        <span className="sp" />
        {!TERMINAL.includes(job.status) && job.status !== 'cancel_requested' && <button className="btn sm bad" onClick={() => confirm(t('تلغي المهمة؟')) && run(() => api.aiCancel(job.id), 'اتسجّل ✓')}>{t('إلغاء')}</button>}
        {job.status === 'failed' && <button className="btn sm" onClick={() => run(() => api.aiRetry(job.id), 'اتعملت مهمة جديدة ✓')}>{t('إعادة المحاولة')}</button>}
      </div>
      <div className="aiw-kpis" style={{ marginTop: 10 }}>
        <Kpi label={t('الموديل')} value={job.model || '—'} />
        <Kpi label={t('Tokens (دخل / خرج)')} value={`${job.input_tokens ?? '—'} / ${job.output_tokens ?? '—'}`} />
        <Kpi label={t('التكلفة الفعلية')} value={money(job.cost_actual_usd)} />
        <Kpi label={t('التكلفة التقديرية')} value={money(job.cost_estimated_usd)} />
      </div>
      {job.output_summary && <><h4>{t('النتيجة')}</h4><div className="aiw-pre" dir="auto">{job.output_summary}</div></>}
      {job.error && <><h4 className="bad-t">{t('الخطأ')}</h4><div className="aiw-pre" dir="ltr">{job.error.code}: {job.error.message}</div></>}
      {job.sources?.length > 0 && <><h4>{t('المصادر')}</h4><ul>{job.sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noopener noreferrer" dir="ltr">{s.title || s.url}</a>{s.published_at && <span className="muted small"> · {s.published_at}</span>}</li>)}</ul></>}
      {(() => { const rs = (ai.records || []).filter((r) => r.job_id === job.id); return rs.length > 0 && <><h4>{t('النتايج')} ({rs.length})</h4><ul>{rs.map((r) => <li key={r.id}><code>{r.kind}</code> <span dir="auto">{r.title || r.external_key || ''}</span>{r.status && <span className="muted small"> · {r.status}</span>}</li>)}</ul></>; })()}
      {(() => { const kids = ai.jobs.filter((j) => j.parent_job_id === job.id); const parent = ai.jobs.find((j) => j.id === job.parent_job_id);
        return (kids.length > 0 || parent) && <><h4>{t('المهام المرتبطة')}</h4><ul>
          {parent && <li>{t('جاية من')}: <b>{name(parent.agent_id)}</b> · <span dir="auto">{parent.title}</span></li>}
          {kids.map((k) => <li key={k.id}>→ <b>{name(k.agent_id)}</b> · <span dir="auto">{k.title}</span> <Badge kind={JST[k.status][1]}>{t(JST[k.status][0])}</Badge></li>)}
        </ul></>; })()}
      {job.artifacts?.length > 0 && <><h4>{t('الملفات')}</h4><ul>{job.artifacts.map((a, i) => <li key={i}>{a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a> : a.name}</li>)}</ul></>}
      <h4>{t('الخط الزمني')}{trace.length > 1 ? ` · ${trace.length} ${t('مهام في نفس الـtrace')}` : ''}</h4>
      <ol className="aiw-tl">
        {events.map((e) => (
          <li key={e.id}><span className="muted small" dir="ltr">{new Date(e.created_at).toLocaleTimeString()}</span> <b>{name(e.agent_id)}</b> <code>{e.type}</code> {e.message && <span dir="auto">— {e.message}</span>} <span className="muted small">({e.source})</span></li>
        ))}
      </ol>
      <details><summary className="muted small">{t('المدخلات')}</summary><pre className="aiw-pre" dir="auto">{JSON.stringify(job.input, null, 2)}</pre></details>
    </Modal>
  );
}
