// BFB AI OS — shared integration contract v1 (pure JS: runs in the browser, Node tests and Deno edge functions).
// The SQL function public.ai_apply_event is the authority on the database side; this file mirrors its rules
// so the UI, the tests and the gateway agree. See cashier/docs/AI_OS_CONTRACT.md.

export const CONTRACT_VERSION = 'bfb.ai.v1';

export const JOB_STATUSES = ['queued', 'dispatched', 'running', 'awaiting_approval', 'succeeded', 'failed', 'cancel_requested', 'cancelled'];
export const TERMINAL = ['succeeded', 'failed', 'cancelled'];

// Event types n8n (or the gateway itself) may send for a job, and the job status each one moves to.
// null = the event is recorded on the timeline but does not change the status.
export const EVENT_STATUS = {
  'job.dispatched': 'dispatched',
  'job.started': 'running',
  'job.progress': null,
  'job.log': null,
  'approval.requested': 'awaiting_approval',
  'approval.resolved': 'running',
  'job.completed': 'succeeded',
  'job.failed': 'failed',
  'job.cancelled': 'cancelled',
};
export const EVENT_TYPES = Object.keys(EVENT_STATUS);

// Allowed status transitions (from -> to). Same table as ai_apply_event in SQL.
export const TRANSITIONS = {
  queued: ['dispatched', 'running', 'failed', 'cancelled', 'cancel_requested'],
  dispatched: ['running', 'awaiting_approval', 'succeeded', 'failed', 'cancelled', 'cancel_requested'],
  running: ['awaiting_approval', 'succeeded', 'failed', 'cancelled', 'cancel_requested'],
  awaiting_approval: ['running', 'succeeded', 'failed', 'cancelled', 'cancel_requested'],
  cancel_requested: ['cancelled', 'failed', 'succeeded'],
  succeeded: [], failed: [], cancelled: [],
};

export function nextStatus(current, eventType) {
  if (!(eventType in EVENT_STATUS)) return { ok: false, error: 'unknown_event_type' };
  const to = EVENT_STATUS[eventType];
  if (to === null || to === current) return { ok: true, status: current };
  if (!(TRANSITIONS[current] || []).includes(to)) return { ok: false, error: `invalid_transition:${current}->${to}` };
  return { ok: true, status: to };
}

// Validates an inbound event body (n8n -> CRM). Returns a list of problems; empty = valid.
export function validateEvent(e) {
  const errs = [];
  if (!e || typeof e !== 'object') return ['body must be a JSON object'];
  if (e.contract !== CONTRACT_VERSION) errs.push(`contract must be "${CONTRACT_VERSION}"`);
  if (typeof e.event_id !== 'string' || e.event_id.length < 8 || e.event_id.length > 120) errs.push('event_id: string 8-120 chars (idempotency key)');
  if (!EVENT_TYPES.includes(e.type)) errs.push(`type must be one of ${EVENT_TYPES.join(', ')}`);
  if (e.message != null && (typeof e.message !== 'string' || e.message.length > 4000)) errs.push('message: string up to 4000 chars');
  if (e.progress != null && !(Number.isInteger(e.progress) && e.progress >= 0 && e.progress <= 100)) errs.push('progress: integer 0-100');
  for (const k of ['input_tokens', 'output_tokens']) if (e.usage?.[k] != null && !(Number.isInteger(e.usage[k]) && e.usage[k] >= 0)) errs.push(`usage.${k}: integer >= 0`);
  for (const k of ['cost_usd', 'estimated_cost_usd']) if (e.usage?.[k] != null && !(typeof e.usage[k] === 'number' && e.usage[k] >= 0)) errs.push(`usage.${k}: number >= 0 or null`);
  if (e.sources != null && !(Array.isArray(e.sources) && e.sources.every((s) => s && typeof s.url === 'string' && /^https?:\/\//.test(s.url)))) errs.push('sources: [{url, title?, published_at?}] with http(s) urls');
  if (e.artifacts != null && !(Array.isArray(e.artifacts) && e.artifacts.every((a) => a && typeof a.name === 'string'))) errs.push('artifacts: [{name, url?, mime?, data?}]');
  if (e.type === 'approval.requested') {
    const a = e.approval;
    if (!a || typeof a.action !== 'string' || !a.action) errs.push('approval.action required');
    else if (a.content == null) errs.push('approval.content required (the exact content to approve)');
  }
  if (e.type === 'job.failed' && !(e.error && typeof e.error.code === 'string')) errs.push('error.code required on job.failed');
  if (e.records != null) errs.push(...validateRecords(e.records));
  return errs;
}

// Output records (v1.1, additive): what the agent actually produced. See AI_OS_CONTRACT.md "Records".
export const RECORD_KINDS = [
  'lead', 'research', 'email_draft', 'qc_review', 'campaign_enrollment', 'email_sent', 'reply', 'bounce', 'unsubscribe',
  'supplier', 'quote', 'comparison', 'rfq', 'po_draft', 'price_history', 'document', 'plan', 'content', 'note',
];
export function validateRecords(records) {
  if (!Array.isArray(records)) return ['records: array'];
  if (records.length > 200) return ['records: at most 200 per event'];
  const errs = [];
  records.forEach((r, i) => {
    if (!r || typeof r !== 'object') { errs.push(`records[${i}]: object`); return; }
    if (typeof r.kind !== 'string' || !/^[a-z][a-z_]{1,39}$/.test(r.kind)) errs.push(`records[${i}].kind: lowercase word (e.g. ${RECORD_KINDS.slice(0, 4).join(', ')})`);
    if (r.key != null && (typeof r.key !== 'string' || r.key.length > 300)) errs.push(`records[${i}].key: string up to 300 chars`);
    if (r.data != null && (typeof r.data !== 'object' || Array.isArray(r.data))) errs.push(`records[${i}].data: object`);
    if (r.cost_usd != null && !(typeof r.cost_usd === 'number' && r.cost_usd >= 0)) errs.push(`records[${i}].cost_usd: number >= 0`);
    if (r.sources != null && !(Array.isArray(r.sources) && r.sources.every((s) => s && typeof s.url === 'string' && /^https?:\/\//.test(s.url)))) errs.push(`records[${i}].sources: [{url}] with http(s) urls`);
  });
  return errs;
}

// Sub-task request from an orchestrating workflow (AI Manager).
export function validateSubtask(b) {
  const errs = [];
  if (!b || typeof b !== 'object') return ['body must be a JSON object'];
  if (b.contract !== CONTRACT_VERSION) errs.push(`contract must be "${CONTRACT_VERSION}"`);
  if (typeof b.agent_id !== 'string' || !/^[a-z_]{2,40}$/.test(b.agent_id)) errs.push('agent_id: agent id from the registry (e.g. lead_generation)');
  if (typeof b.message !== 'string' || !b.message.trim() || b.message.length > 8000) errs.push('message: non-empty string up to 8000 chars');
  if (b.idempotency_key != null && (typeof b.idempotency_key !== 'string' || b.idempotency_key.length < 8 || b.idempotency_key.length > 120)) errs.push('idempotency_key: string 8-120 chars');
  return errs;
}

// --- HMAC-SHA256 signing (Web Crypto: works in Deno, Node >= 18 and browsers) ---
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sign(secret, timestamp, rawBody) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}.${rawBody}`)));
}
const safeEq = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
export const MAX_SKEW_S = 300;
export async function verify(secret, timestamp, rawBody, signature, nowS = Math.floor(Date.now() / 1000)) {
  if (!secret) return { ok: false, error: 'secret_not_configured' };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > MAX_SKEW_S) return { ok: false, error: 'stale_or_missing_timestamp' };
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return { ok: false, error: 'bad_signature_format' };
  return safeEq(await sign(secret, timestamp, rawBody), signature) ? { ok: true } : { ok: false, error: 'bad_signature' };
}

// --- Agent status, derived only from real records (never stored as a fake value) ---
export const AGENT_STATUSES = ['working', 'idle', 'scheduled', 'awaiting_approval', 'error', 'paused', 'offline', 'not_configured'];
export function agentStatus(agent, jobs = [], approvals = [], now = Date.now()) {
  if (!agent.workflow_url) return 'not_configured';
  if (!agent.enabled) return 'offline';
  if (agent.paused) return 'paused';
  const mine = jobs.filter((j) => j.agent_id === agent.id);
  if (mine.some((j) => ['dispatched', 'running', 'cancel_requested'].includes(j.status))) return 'working';
  if (approvals.some((a) => a.agent_id === agent.id && a.status === 'pending') || mine.some((j) => j.status === 'awaiting_approval')) return 'awaiting_approval';
  if (mine.some((j) => j.status === 'queued')) return 'scheduled';
  const last = mine.filter((j) => TERMINAL.includes(j.status)).sort((a, b) => String(b.finished_at || b.created_at).localeCompare(String(a.finished_at || a.created_at)))[0];
  if (last && last.status === 'failed' && now - Date.parse(last.finished_at || last.created_at) < 24 * 3600e3) return 'error';
  return 'idle';
}

// Today's KPIs for one agent (or all when agentId is null), from job records only. Unknown costs stay null.
export function agentStats(jobs, agentId = null, now = new Date()) {
  const day = now.toISOString().slice(0, 10); const month = day.slice(0, 7);
  const mine = jobs.filter((j) => !agentId || j.agent_id === agentId);
  const today = mine.filter((j) => String(j.created_at).slice(0, 10) === day);
  const done = mine.filter((j) => j.status === 'succeeded'); const failed = mine.filter((j) => j.status === 'failed');
  const sumCost = (arr) => { const known = arr.map((j) => j.cost_actual_usd ?? j.cost_estimated_usd).filter((c) => c != null); return known.length ? known.reduce((s, c) => s + Number(c), 0) : null; };
  const durs = done.filter((j) => j.started_at && j.finished_at).map((j) => Date.parse(j.finished_at) - Date.parse(j.started_at));
  return {
    completed_today: today.filter((j) => j.status === 'succeeded').length,
    failed_today: today.filter((j) => j.status === 'failed').length,
    pending: mine.filter((j) => !TERMINAL.includes(j.status)).length,
    success_rate: done.length + failed.length ? done.length / (done.length + failed.length) : null,
    avg_duration_ms: durs.length ? durs.reduce((s, d) => s + d, 0) / durs.length : null,
    cost_today_usd: sumCost(today),
    cost_month_usd: sumCost(mine.filter((j) => String(j.created_at).slice(0, 7) === month)),
  };
}
