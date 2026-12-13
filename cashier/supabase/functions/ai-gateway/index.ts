// BFB AI gateway — the only door between the CRM and n8n (contract bfb.ai.v1, see cashier/docs/AI_OS_CONTRACT.md).
//
//   POST /ai-gateway/jobs                       CRM user (Supabase JWT)  -> create job + dispatch to the agent's workflow
//   POST /ai-gateway/jobs/:job_id/dispatch      CRM user (Supabase JWT)  -> dispatch a queued job (used after a retry)
//   POST /ai-gateway/jobs/:job_id/events        n8n (HMAC signed)         -> progress / approval request / result / failure
//   POST /ai-gateway/approvals/:id/consume      n8n (HMAC signed)         -> one-time permission for an external action
//   GET  /ai-gateway/health                     anyone                    -> what is configured (no secrets)
//
// Secrets (Supabase -> Edge Functions -> Secrets): AI_SHARED_SECRET (same value saved in n8n).
// SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { CONTRACT_VERSION, validateEvent, verify, sign } from '../_shared/ai-contract.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-bfb-device, x-bfb-timestamp, x-bfb-signature',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const err = (status: number, code: string, message: string, details?: unknown) => json({ contract: CONTRACT_VERSION, error: { code, message, details } }, status);

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SECRET = Deno.env.get('AI_SHARED_SECRET') ?? '';
const service = () => createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function signedBody(req: Request) {
  const raw = await req.text();
  const v = await verify(SECRET, req.headers.get('x-bfb-timestamp'), raw, req.headers.get('x-bfb-signature'));
  if (!v.ok) return { error: err(v.error === 'secret_not_configured' ? 503 : 401, v.error!, 'signature check failed') };
  try { return { body: JSON.parse(raw) }; } catch { return { error: err(400, 'bad_json', 'body is not JSON') }; }
}

let seq = 0;
const evId = (job: string, what: string) => `gw:${job}:${what}:${Date.now()}:${++seq}`;
const apply = (sb: ReturnType<typeof service>, job: string, type: string, extra: Record<string, unknown> = {}, source = 'gateway') =>
  sb.rpc('ai_apply_event', { p_job: job, p_event: { contract: CONTRACT_VERSION, event_id: evId(job, type), type, ...extra }, p_source: source });

// Test double: lets the whole pipeline be exercised with no n8n and no paid API. Jobs stay test_mode.
async function runMock(sb: ReturnType<typeof service>, job: any) {
  await apply(sb, job.id, 'job.started', { message: 'MOCK workflow started (no external call, no cost)' }, 'mock');
  await apply(sb, job.id, 'job.progress', { progress: 50, message: 'MOCK: read the request' }, 'mock');
  await apply(sb, job.id, 'job.completed', {
    summary: `TEST MODE — mock reply. No real agent is connected yet. Your request was: "${String(job.input?.message ?? '').slice(0, 300)}"`,
    usage: { model: 'mock', input_tokens: 0, output_tokens: 0, cost_usd: 0 },
  }, 'mock');
}

// A client that acts as the signed-in CRM user, so is_admin(), the device lock and RLS all apply.
function asUser(req: Request) {
  const auth = req.headers.get('authorization');
  if (!auth) return null;
  return createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: auth, ...(req.headers.get('x-bfb-device') ? { 'x-bfb-device': req.headers.get('x-bfb-device')! } : {}) } },
  });
}

async function createJob(req: Request) {
  const user = asUser(req);
  if (!user) return err(401, 'unauthenticated', 'sign in first');
  let b: any; try { b = await req.json(); } catch { return err(400, 'bad_json', 'body is not JSON'); }
  const { data, error } = await user.rpc('ai_create_job', { p_agent: b.agent_id, p_message: b.message, p_parent: b.parent_job_id ?? null, p_idem: b.idempotency_key ?? null });
  if (error) return err(400, 'rejected', error.message);
  if (data.duplicate) return json({ contract: CONTRACT_VERSION, ...data });
  return json({ contract: CONTRACT_VERSION, ...data, dispatch: await dispatch(data.job_id) });
}

// Exported shape of what n8n receives. Signed with the same HMAC scheme it uses to call back.
async function dispatch(jobId: string) {
  const sb = service();
  const { data: job } = await sb.from('ai_jobs').select('*').eq('id', jobId).single();
  const { data: agent } = await sb.from('ai_agents').select('*').eq('id', job.agent_id).single();
  const url = agent.workflow_url as string;
  if (url === 'mock://echo') { await runMock(sb, job); return { ok: true, mode: 'mock' }; }
  if (!SECRET) { await apply(sb, jobId, 'job.failed', { error: { code: 'gateway_secret_missing', message: 'AI_SHARED_SECRET is not set on the gateway' } }); return { ok: false, error: 'gateway_secret_missing' }; }
  const callback = `${URL_}/functions/v1/ai-gateway/jobs/${jobId}/events`;
  const payload = JSON.stringify({
    contract: CONTRACT_VERSION, type: 'job.dispatch', job_id: job.id, trace_id: job.trace_id, parent_job_id: job.parent_job_id,
    agent: { id: agent.id, name: agent.name, department: agent.department, title: agent.title, model: agent.model, instructions: agent.instructions,
             limits: { daily_budget_usd: agent.daily_budget_usd, max_retries: agent.max_retries }, approval_actions: agent.approval_actions, external_comm: agent.external_comm },
    input: job.input, test_mode: job.test_mode, retry_count: job.retry_count,
    callback_url: callback, approval_consume_url: `${URL_}/functions/v1/ai-gateway/approvals/{approval_id}/consume`,
  });
  const ts = String(Math.floor(Date.now() / 1000));
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-bfb-timestamp': ts, 'x-bfb-signature': await sign(SECRET, ts, payload), 'Idempotency-Key': job.id }, body: payload, signal: AbortSignal.timeout(15000) });
    if (!r.ok) { await apply(sb, jobId, 'job.failed', { error: { code: 'dispatch_http_' + r.status, message: `workflow answered HTTP ${r.status}` } }); return { ok: false, error: 'dispatch_http_' + r.status }; }
    await apply(sb, jobId, 'job.dispatched', { message: 'Sent to workflow' });
    return { ok: true, mode: 'n8n' };
  } catch (e) {
    await apply(sb, jobId, 'job.failed', { error: { code: 'dispatch_unreachable', message: String((e as Error).message).slice(0, 300) } });
    return { ok: false, error: 'dispatch_unreachable' };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const path = new URL(req.url).pathname.replace(/^.*\/ai-gateway/, '') || '/';
  try {
    if (req.method === 'GET' && path === '/health') {
      return json({ contract: CONTRACT_VERSION, ok: true, shared_secret_configured: Boolean(SECRET) });
    }
    if (req.method === 'POST' && path === '/jobs') return await createJob(req);

    let m = path.match(/^\/jobs\/([0-9a-f-]{36})\/dispatch$/);
    if (req.method === 'POST' && m) {
      const user = asUser(req); if (!user) return err(401, 'unauthenticated', 'sign in first');
      const { data: isAdmin } = await user.rpc('is_admin');
      if (!isAdmin) return err(403, 'forbidden', 'owner or manager only');
      const { data: job } = await service().from('ai_jobs').select('status').eq('id', m[1]).single();
      if (!job) return err(404, 'unknown_job', 'no such job');
      if (job.status !== 'queued') return err(409, 'not_queued', `job is ${job.status}`);
      return json({ contract: CONTRACT_VERSION, job_id: m[1], dispatch: await dispatch(m[1]) });
    }

    m = path.match(/^\/jobs\/([0-9a-f-]{36})\/events$/);
    if (req.method === 'POST' && m) {
      const s = await signedBody(req); if (s.error) return s.error;
      const problems = validateEvent(s.body);
      if (problems.length) return err(422, 'invalid_event', 'event does not match bfb.ai.v1', problems);
      const { data, error } = await service().rpc('ai_apply_event', { p_job: m[1], p_event: s.body, p_source: 'n8n' });
      if (error) return err(500, 'db_error', error.message);
      if (!data.ok) return err(data.error === 'unknown_job' ? 404 : 409, data.error, 'event rejected');
      return json({ contract: CONTRACT_VERSION, ...data });
    }

    m = path.match(/^\/approvals\/([0-9a-f-]{36})\/consume$/);
    if (req.method === 'POST' && m) {
      const s = await signedBody(req); if (s.error) return s.error;
      const { data, error } = await service().rpc('ai_consume_approval', { p_id: m[1], p_job: s.body?.job_id });
      if (error) return err(500, 'db_error', error.message);
      return json({ contract: CONTRACT_VERSION, ...data }, data.ok ? 200 : 403);
    }
    return err(404, 'not_found', 'unknown route');
  } catch (e) {
    return err(500, 'internal', String((e as Error).message).slice(0, 300));
  }
});
