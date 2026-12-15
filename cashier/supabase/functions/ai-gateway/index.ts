// BFB AI gateway — the only door between the CRM and n8n (contract bfb.ai.v1, see cashier/docs/AI_OS_CONTRACT.md).
//
//   POST /ai-gateway/jobs                       CRM user (Supabase JWT)  -> create job + dispatch to the agent's workflow
//   POST /ai-gateway/jobs/:job_id/dispatch      CRM user (Supabase JWT)  -> dispatch a queued job (used after a retry)
//   POST /ai-gateway/jobs/:job_id/events        n8n (HMAC signed)         -> progress / approval request / result / failure
//   POST /ai-gateway/approvals/:id/consume      n8n (HMAC signed)         -> one-time permission for an external action
//   GET  /ai-gateway/health                     anyone                    -> what is configured (no secrets)
//
// Secrets (Supabase -> Edge Functions -> Secrets): AI_SHARED_SECRET (same value saved in n8n),
// OPENROUTER_API_KEY (for built-in agents such as Hania: workflow_url = builtin://hania).
// SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { CONTRACT_VERSION, validateEvent, validateSubtask, verify, sign } from '../_shared/ai-contract.js';
import { TOOLS, HANIA_SYSTEM, dubaiToday, teamFor, teamPrompt, checkAssignment, ASSIGN_TOOL, checkCrmEntry, PROPOSE_TOOL } from '../_shared/hania-tools.js';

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

// Test doubles: exercise the whole pipeline (events, records, approvals, sub-tasks) with no n8n and no paid API.
// Everything they produce is clearly marked TEST and stays test_mode.
const applyRecords = (sb: ReturnType<typeof service>, job: string, records: unknown[]) => sb.rpc('ai_apply_records', { p_job: job, p_records: records });

const MOCK_DATA: Record<string, (job: any) => { records: any[]; summary: string; approval?: any }> = {
  echo: (job) => ({ records: [], summary: `TEST MODE — mock reply. No real agent is connected yet. Your request was: "${String(job.input?.message ?? '').slice(0, 300)}"` }),
  sales: (job) => {
    const t = String(job.id).slice(0, 8);
    return {
      summary: 'TEST MODE — mock sales run: 2 sample leads, 1 email draft, QC passed, waiting for your approval to send (nothing will be sent).',
      records: [
        { kind: 'research', key: `mock-research-${t}`, title: 'TEST · Sample Developer launch', data: { company: 'TEST Sample Developer', finding: 'Broker briefing for a new tower next week (sample).' }, sources: [{ url: 'https://example.com/test-launch' }] },
        { kind: 'lead', key: `mock-lead-a-${t}@example.com`, title: 'TEST · Head of Channel Partners', status: 'unverified', data: { name: 'TEST Contact A', company: 'TEST Sample Developer', title: 'Head of Channel Partners', email: `mock-lead-a-${t}@example.com`, linkedin: 'https://linkedin.com/in/test', website: 'https://example.com' } },
        { kind: 'lead', key: `mock-lead-b-${t}@example.com`, title: 'TEST · Broker Relations Manager', status: 'unverified', data: { name: 'TEST Contact B', company: 'TEST Sample Developer', title: 'Broker Relations Manager', email: `mock-lead-b-${t}@example.com` } },
        { kind: 'email_draft', key: `mock-email-${t}`, title: 'Your next broker briefing', status: 'awaiting_approval', data: { to: `mock-lead-a-${t}@example.com`, subject: 'Your next broker briefing', body: 'TEST draft — calm, under 90 words.', words: 74 } },
        { kind: 'qc_review', key: `mock-qc-${t}`, title: 'QC: PASS', status: 'pass', data: { checks: ['under 90 words', 'no discounts', 'no invented facts'], reviewer: 'mock' } },
      ],
      approval: { action: 'send_sales_email', target: 'TEST Sample Developer', recipients: [`mock-lead-a-${t}@example.com`], content: { subject: 'Your next broker briefing', body: 'TEST draft — calm, under 90 words.' }, purpose: 'TEST: shows how a send waits for your approval', estimated_cost_usd: 0 },
    };
  },
  procurement: (job) => {
    const t = String(job.id).slice(0, 8);
    return {
      summary: 'TEST MODE — mock procurement run: 2 sample suppliers, 2 quotes normalised per kg, 1 comparison.',
      records: [
        { kind: 'supplier', key: `mock-sup-a-${t}`, title: 'TEST Supplier A', data: { name: 'TEST Supplier A', type: 'distributor', city: 'Dubai', moq: '10 kg', payment_terms: '30 days' }, sources: [{ url: 'https://example.com/supplier-a' }] },
        { kind: 'supplier', key: `mock-sup-b-${t}`, title: 'TEST Supplier B', data: { name: 'TEST Supplier B', type: 'wholesaler', city: 'Sharjah', moq: '25 kg', payment_terms: 'cash' } },
        { kind: 'quote', key: `mock-q-a-${t}`, title: 'Halloumi 1 kg — A', data: { supplier: 'TEST Supplier A', product: 'Halloumi', pack: '1 kg', price_aed: 32, unit_price_aed: 32, unit: 'kg' } },
        { kind: 'quote', key: `mock-q-b-${t}`, title: 'Halloumi 2.5 kg — B', data: { supplier: 'TEST Supplier B', product: 'Halloumi', pack: '2.5 kg', price_aed: 72.5, unit_price_aed: 29, unit: 'kg' } },
        { kind: 'comparison', key: `mock-cmp-${t}`, title: 'Halloumi: B is 3 AED/kg cheaper', data: { product: 'Halloumi', best: 'TEST Supplier B', saving_per_unit_aed: 3, unit: 'kg', note: 'same product grade (sample)' } },
      ],
    };
  },
};

async function runMock(sb: ReturnType<typeof service>, job: any, kind: string) {
  const m = (MOCK_DATA[kind] ?? MOCK_DATA.echo)(job);
  await apply(sb, job.id, 'job.started', { message: `MOCK ${kind} workflow started (no external call, no cost)` }, 'mock');
  if (m.records.length) { await applyRecords(sb, job.id, m.records); await apply(sb, job.id, 'job.progress', { progress: 70, message: `MOCK: stored ${m.records.length} records` }, 'mock'); }
  if (m.approval) { await apply(sb, job.id, 'approval.requested', { message: 'MOCK: waiting for approval', approval: m.approval }, 'mock'); }
  await apply(sb, job.id, 'job.completed', { summary: m.summary, usage: { model: 'mock', input_tokens: 0, output_tokens: 0, cost_usd: 0 } }, 'mock');
}

// mock://manager: splits the request into sub-tasks for every enabled agent that runs a sales/procurement mock.
async function runMockManager(sb: ReturnType<typeof service>, job: any) {
  await apply(sb, job.id, 'job.started', { message: 'MOCK manager started' }, 'mock');
  const { data: agents } = await sb.from('ai_agents').select('id,name,workflow_url,enabled,paused').in('workflow_url', ['mock://sales', 'mock://procurement']);
  const kids: string[] = [];
  for (const a of (agents ?? []).filter((x: any) => x.enabled && !x.paused)) {
    const { data, error } = await sb.rpc('ai_create_child_job', { p_parent: job.id, p_agent: a.id, p_message: `TEST sub-task from manager: ${String(job.input?.message ?? '').slice(0, 200)}`, p_idem: `mockmgr:${job.id}:${a.id}` });
    if (error) { await apply(sb, job.id, 'job.log', { message: `Could not assign ${a.name}: ${error.message}` }, 'mock'); continue; }
    kids.push(a.name);
    await dispatch(data.job_id);
  }
  await apply(sb, job.id, 'job.completed', { summary: kids.length ? `TEST MODE — assigned to ${kids.join(', ')}. Open their timelines for results.` : 'TEST MODE — no agent runs mock://sales or mock://procurement, nothing to assign.', usage: { model: 'mock', cost_usd: 0 } }, 'mock');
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

// Built-in agent: Hania answers questions from CRM data with read-only tools, through OpenRouter.
const OR_KEY = Deno.env.get('OPENROUTER_API_KEY') ?? '';
const TABLES: Record<string, (sb: ReturnType<typeof service>) => Promise<unknown>> = {
  settings: async (sb) => (await sb.from('settings').select('data').eq('id', 1).single()).data?.data ?? {},
  orders: async (sb) => (await sb.from('orders').select('id,order_no,customer_name,company,delivery_date,delivery_time,status,total,order_items(qty)').order('delivery_date', { ascending: false }).limit(2000)).data ?? [],
  dues: async (sb) => (await sb.from('dues').select('order_id,amount,due_date,paid')).data ?? [],
  materials: async (sb) => (await sb.from('materials').select('name,stock,min_stock,unit,active')).data ?? [],
  customers: async (sb) => (await sb.from('customers').select('id')).data ?? [],
  leads: async (sb) => (await sb.from('leads').select('name,company,boxes,status,created_at').limit(1000)).data ?? [],
  ai_jobs: async (sb) => (await sb.from('ai_jobs').select('agent_id,status,created_at,cost_actual_usd,cost_estimated_usd').limit(3000)).data ?? [],
  suppliers: async (sb) => (await sb.from('suppliers').select('name,kind,phone,active')).data ?? [],
  ai_agents: async (sb) => (await sb.from('ai_agents').select('id,name,workflow_url,enabled,paused,department,title,description')).data ?? [],
};

// Photos the owner attached (private bucket ai-uploads) go to the model as short-lived signed links.
async function userContent(sb: ReturnType<typeof service>, job: any) {
  const text = String(job.input?.message ?? '');
  const paths: string[] = Array.isArray(job.input?.attachments) ? job.input.attachments.slice(0, 4) : [];
  if (!paths.length) return text;
  const parts: any[] = [{ type: 'text', text: text || 'See the attached photo(s).' }];
  for (const p of paths) {
    const { data } = await sb.storage.from('ai-uploads').createSignedUrl(p, 900);
    if (data?.signedUrl) parts.push({ type: 'image_url', image_url: { url: data.signedUrl } });
  }
  return parts;
}

// Built-in specialist (workflow_url = builtin://agent): one model call with the agent's own instructions. No outside contact.
async function runAgent(sb: ReturnType<typeof service>, job: any, agent: any) {
  if (!OR_KEY) { await apply(sb, job.id, 'job.failed', { error: { code: 'openrouter_key_missing', message: 'OPENROUTER_API_KEY is not set in Supabase secrets' } }); return { ok: false, error: 'openrouter_key_missing' }; }
  await apply(sb, job.id, 'job.started', { message: `${agent.name} is working` });
  const model = agent.model || 'anthropic/claude-sonnet-5.5';
  const system = `You are ${agent.name}, ${agent.title} at BFB (premium breakfast boxes for Dubai real-estate developers' broker briefings). ${agent.description ?? ''}\n`
    + (agent.instructions ? agent.instructions + '\n' : '')
    + 'Never invent facts, names, prices or sources. You cannot contact anyone: produce drafts and analysis only. Reply in the language of the task, ready for the owner to read.'
    + (job.test_mode ? '\nTEST MODE: nothing is sent to anyone.' : '');
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(120000),
    headers: { Authorization: `Bearer ${OR_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'BFB CRM' },
    body: JSON.stringify({ model, max_tokens: 4000, usage: { include: true }, messages: [{ role: 'system', content: system }, { role: 'user', content: await userContent(sb, job) }] }),
  });
  const body = await r.json().catch(() => ({}));
  const usage = { model: body.model ?? model, input_tokens: body.usage?.prompt_tokens ?? null, output_tokens: body.usage?.completion_tokens ?? null, cost_usd: typeof body.usage?.cost === 'number' ? body.usage.cost : null };
  if (!r.ok) { await apply(sb, job.id, 'job.failed', { error: { code: 'openrouter_' + r.status, message: String(body?.error?.message ?? r.statusText).slice(0, 300) }, usage }); return { ok: false, error: 'openrouter_' + r.status }; }
  const text = String(body.choices?.[0]?.message?.content ?? '').trim();
  if (!text) { await apply(sb, job.id, 'job.failed', { error: { code: 'empty_answer', message: 'The model returned no text (it may have run out of room). Try again.' }, usage }); return { ok: false, error: 'empty_answer' }; }
  await apply(sb, job.id, 'job.completed', { summary: text.slice(0, 8000), usage });
  return { ok: true, mode: 'builtin' };
}

async function runHania(sb: ReturnType<typeof service>, job: any, agent: any) {
  if (!OR_KEY) { await apply(sb, job.id, 'job.failed', { error: { code: 'openrouter_key_missing', message: 'OPENROUTER_API_KEY is not set in Supabase secrets' } }); return { ok: false, error: 'openrouter_key_missing' }; }
  await apply(sb, job.id, 'job.started', { message: 'Hania is reading the CRM data' });
  const today = dubaiToday();
  const { data: hist } = await sb.from('ai_messages').select('role,body,job_id').eq('agent_id', agent.id).order('created_at', { ascending: false }).limit(12);
  const history = (hist ?? []).reverse().filter((m: any) => m.job_id !== job.id && m.role !== 'system').map((m: any) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.body }));
  const cache: Record<string, unknown> = {}; const load = async (k: string) => (cache[k] ??= await TABLES[k](sb));
  const team = teamFor(await load('ai_agents') as any[], agent.id);
  const messages: any[] = [{ role: 'system', content: HANIA_SYSTEM(today) + '\n' + teamPrompt(team) + (agent.instructions ? `\nOwner's extra instructions: ${agent.instructions}` : '') }, ...history, { role: 'user', content: await userContent(sb, job) }];
  const tools = [...Object.entries(TOOLS).map(([name, t]: any) => ({ type: 'function', function: { name, description: t.description, parameters: t.parameters } })), ...(team.length ? [ASSIGN_TOOL] : []), PROPOSE_TOOL];
  const model = agent.model || 'anthropic/claude-sonnet-5.5';
  let assigned = 0;
  let inTok = 0, outTok = 0, cost: number | null = null;
  for (let round = 0; round < 5; round++) {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${OR_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'BFB CRM' },
      body: JSON.stringify({ model, messages, tools, max_tokens: 3000, usage: { include: true } }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      await apply(sb, job.id, 'job.failed', { error: { code: 'openrouter_' + r.status, message: String(body?.error?.message ?? r.statusText).slice(0, 300) }, usage: { model, input_tokens: inTok, output_tokens: outTok, cost_usd: cost } });
      return { ok: false, error: 'openrouter_' + r.status };
    }
    inTok += body.usage?.prompt_tokens ?? 0; outTok += body.usage?.completion_tokens ?? 0;
    if (typeof body.usage?.cost === 'number') cost = (cost ?? 0) + body.usage.cost;
    const msg = body.choices?.[0]?.message ?? {};
    if (!msg.tool_calls?.length) {
      await apply(sb, job.id, 'job.completed', { summary: String(msg.content ?? '').trim() || '—', usage: { model: body.model ?? model, input_tokens: inTok, output_tokens: outTok, cost_usd: cost } });
      return { ok: true, mode: 'builtin' };
    }
    messages.push(msg);
    for (const call of msg.tool_calls) {
      const t: any = (TOOLS as any)[call.function?.name];
      let result: unknown;
      if (call.function?.name === 'assign_task') {
        let args = {}; try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* */ }
        const c: any = checkAssignment(args, team, assigned);
        if (!c.ok) result = c;
        else {
          const { data, error } = await sb.rpc('ai_create_child_job', { p_parent: job.id, p_agent: c.agent.id, p_message: c.task, p_idem: `hania:${job.id}:${c.agent.id}:${assigned}` });
          if (error) result = { error: error.message };
          else {
            assigned++;
            if (!data.duplicate && Array.isArray(job.input?.attachments) && job.input.attachments.length) {   // the specialist sees the same photos
              const { data: cj } = await sb.from('ai_jobs').select('input').eq('id', data.job_id).single();
              await sb.from('ai_jobs').update({ input: { ...(cj?.input ?? {}), attachments: job.input.attachments } }).eq('id', data.job_id);
            }
            await apply(sb, job.id, 'job.log', { message: `Assigned to ${c.agent.name}` });
            const d: any = data.duplicate ? { ok: true } : await dispatch(data.job_id);
            result = d.ok ? { assigned_to: c.agent.name, job_id: data.job_id, status: 'working' } : { assigned_to: c.agent.name, error: d.error };
          }
        }
      }
      else if (call.function?.name === 'propose_crm_entry') {
        let args = {}; try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* */ }
        const c: any = checkCrmEntry(args);
        if (!c.ok) result = c;
        else {
          const { data: ap, error } = await sb.from('ai_approvals').insert({ job_id: job.id, trace_id: job.trace_id, agent_id: agent.id, action: 'crm_write',
            target: c.summary, content: c.content, purpose: 'Enter into the CRM after your approval', estimated_cost_usd: 0 }).select('id').single();
          result = error ? { error: error.message } : { approval_card_created: true, approval_id: ap.id, note: 'Nothing is written until the owner presses موافق in the approvals list.' };
          if (!error) await apply(sb, job.id, 'job.log', { message: `Approval card: ${c.summary}` });
        }
      }
      else if (!t) result = { error: 'unknown tool' };
      else {
        let args = {}; try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* */ }
        const data: Record<string, unknown> = {}; for (const k of t.needs) data[k] = await load(k);
        result = t.fn(args, data, today);
        await apply(sb, job.id, 'job.log', { message: `Read data: ${call.function.name}` });
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  await apply(sb, job.id, 'job.failed', { error: { code: 'too_many_tool_rounds', message: 'stopped after 5 rounds' }, usage: { model, input_tokens: inTok, output_tokens: outTok, cost_usd: cost } });
  return { ok: false, error: 'too_many_tool_rounds' };
}

async function createJob(req: Request) {
  const user = asUser(req);
  if (!user) return err(401, 'unauthenticated', 'sign in first');
  let b: any; try { b = await req.json(); } catch { return err(400, 'bad_json', 'body is not JSON'); }
  const { data, error } = await user.rpc('ai_create_job', { p_agent: b.agent_id, p_message: b.message, p_parent: b.parent_job_id ?? null, p_idem: b.idempotency_key ?? null });
  if (error) return err(400, 'rejected', error.message);
  if (data.duplicate) return json({ contract: CONTRACT_VERSION, ...data });
  const att = Array.isArray(b.attachments) ? b.attachments.filter((p: unknown) => typeof p === 'string' && /^[0-9a-f-]{36}\/[\w.\-]{1,120}$/.test(p)).slice(0, 4) : [];
  if (att.length) {
    const sb = service();
    const { data: j } = await sb.from('ai_jobs').select('input').eq('id', data.job_id).single();
    await sb.from('ai_jobs').update({ input: { ...(j?.input ?? {}), attachments: att } }).eq('id', data.job_id);
  }
  return json({ contract: CONTRACT_VERSION, ...data, dispatch: await dispatch(data.job_id) });
}

// Exported shape of what n8n receives. Signed with the same HMAC scheme it uses to call back.
async function dispatch(jobId: string) {
  const sb = service();
  const { data: job } = await sb.from('ai_jobs').select('*').eq('id', jobId).single();
  const { data: agent } = await sb.from('ai_agents').select('*').eq('id', job.agent_id).single();
  const url = agent.workflow_url as string;
  if (url === 'mock://manager') { await runMockManager(sb, job); return { ok: true, mode: 'mock' }; }
  if (url.startsWith('mock://')) { await runMock(sb, job, url.slice(7)); return { ok: true, mode: 'mock' }; }
  if (url === 'builtin://agent') {
    try { return await runAgent(sb, job, agent); }
    catch (e) { await apply(sb, jobId, 'job.failed', { error: { code: 'builtin_error', message: String((e as Error).message).slice(0, 300) } }); return { ok: false, error: 'builtin_error' }; }
  }
  if (url === 'builtin://hania') {
    try { return await runHania(sb, job, agent); }
    catch (e) { await apply(sb, jobId, 'job.failed', { error: { code: 'builtin_error', message: String((e as Error).message).slice(0, 300) } }); return { ok: false, error: 'builtin_error' }; }
  }
  if (!SECRET) { await apply(sb, jobId, 'job.failed', { error: { code: 'gateway_secret_missing', message: 'AI_SHARED_SECRET is not set on the gateway' } }); return { ok: false, error: 'gateway_secret_missing' }; }
  const callback = `${URL_}/functions/v1/ai-gateway/jobs/${jobId}/events`;
  const payload = JSON.stringify({
    contract: CONTRACT_VERSION, type: 'job.dispatch', job_id: job.id, trace_id: job.trace_id, parent_job_id: job.parent_job_id,
    agent: { id: agent.id, name: agent.name, department: agent.department, title: agent.title, model: agent.model, instructions: agent.instructions,
             limits: { daily_budget_usd: agent.daily_budget_usd, max_retries: agent.max_retries }, approval_actions: agent.approval_actions, external_comm: agent.external_comm },
    input: job.input, test_mode: job.test_mode, retry_count: job.retry_count,
    callback_url: callback, subtask_url: `${URL_}/functions/v1/ai-gateway/jobs/${jobId}/subtasks`, approval_consume_url: `${URL_}/functions/v1/ai-gateway/approvals/{approval_id}/consume`,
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
      return json({ contract: CONTRACT_VERSION, ok: true, shared_secret_configured: Boolean(SECRET), openrouter_configured: Boolean(OR_KEY) });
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
      let records = null;
      if (!data.duplicate && Array.isArray(s.body.records) && s.body.records.length) {
        const r = await service().rpc('ai_apply_records', { p_job: m[1], p_records: s.body.records });
        records = r.error ? { ok: false, error: r.error.message } : r.data;
      }
      return json({ contract: CONTRACT_VERSION, ...data, records });
    }

    // An orchestrating workflow (AI Manager) opens a sub-task for another agent. Signed like events.
    m = path.match(/^\/jobs\/([0-9a-f-]{36})\/subtasks$/);
    if (req.method === 'POST' && m) {
      const s = await signedBody(req); if (s.error) return s.error;
      const problems = validateSubtask(s.body);
      if (problems.length) return err(422, 'invalid_subtask', 'sub-task does not match bfb.ai.v1', problems);
      const { data, error } = await service().rpc('ai_create_child_job', { p_parent: m[1], p_agent: s.body.agent_id, p_message: s.body.message, p_idem: s.body.idempotency_key ?? null });
      if (error) return err(409, 'rejected', error.message);
      if (data.duplicate) return json({ contract: CONTRACT_VERSION, ...data });
      return json({ contract: CONTRACT_VERSION, ...data, dispatch: await dispatch(data.job_id) });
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
