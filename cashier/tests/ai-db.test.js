// Runs the real Phase 1 migration on an in-memory Postgres (PGlite) with small stubs for the
// existing CRM objects it depends on (profiles, settings, activity_log, is_admin, my_role, my_name, auth.uid).
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const MIGRATION = readFileSync(new URL('../supabase/migrations/20261213_ai_os_phase1.sql', import.meta.url), 'utf8');
const OWNER = '00000000-0000-0000-0000-000000000001';
const CASHIER = '00000000-0000-0000-0000-000000000002';

const STUBS = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.profiles (id uuid primary key, role text, full_name text, active boolean default true);
create table public.settings (id int primary key, data jsonb not null default '{}'::jsonb);
create table public.activity_log (id bigserial primary key, user_id uuid, user_name text, role text, action text, details jsonb, created_at timestamptz default now());
create function public.my_role() returns text language sql stable as $$ select role from profiles where id = auth.uid() and active $$;
create function public.my_name() returns text language sql stable as $$ select full_name from profiles where id = auth.uid() $$;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(public.my_role() in ('owner','manager'), false) $$;
insert into auth.users values ('${OWNER}'), ('${CASHIER}');
insert into profiles values ('${OWNER}', 'owner', 'Owner'), ('${CASHIER}', 'cashier', 'Cashier');
insert into settings values (1, '{}');
`;

let db;
const as = async (uid) => db.query(`select set_config('test.uid', $1, false)`, [uid || '']);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const fails = async (sql, params) => { try { await db.query(sql, params); return null; } catch (e) { return e.message; } };
const ev = (job, type, extra = {}) => one(`select public.ai_apply_event($1, $2::jsonb) r`, [job, JSON.stringify({ contract: 'bfb.ai.v1', event_id: `${type}:${job}:${Math.random()}`, type, ...extra })]).then((x) => x.r);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(MIGRATION);
  await db.exec(`update ai_agents set workflow_url = 'mock://echo', enabled = true, external_comm = true, daily_budget_usd = 100 where id in ('email_copywriter','manager')`);
}, 60000);

describe('agent registry', () => {
  it('seeds 17 roles (16 approved + QC) and all except the test ones are Not Configured', async () => {
    expect((await one(`select count(*)::int n from ai_agents`)).n).toBe(17);
    expect((await one(`select count(*)::int n from ai_agents where workflow_url is null`)).n).toBe(15);
  });
  it('re-running the migration is safe (idempotent, no duplicate rows)', async () => {
    await db.exec(MIGRATION);
    expect((await one(`select count(*)::int n from ai_agents`)).n).toBe(17);
  });
});

describe('access control', () => {
  it('a cashier cannot create jobs or change agents', async () => {
    await as(CASHIER);
    expect(await fails(`select ai_create_job('manager', 'hi')`)).toMatch(/not allowed/);
    expect(await fails(`select ai_set_agent('manager', '{"enabled":false}')`)).toMatch(/not allowed/);
  });
  it('anonymous cannot create jobs', async () => {
    await as(null);
    expect(await fails(`select ai_create_job('manager', 'hi')`)).toMatch(/not allowed/);
  });
  it('rejects non-https workflow urls', async () => {
    await as(OWNER);
    expect(await fails(`select ai_set_agent('lead_generation', '{"workflow_url":"http://evil.example"}')`)).toMatch(/https/);
  });
  it('config changes are written to the audit log', async () => {
    await as(OWNER);
    await db.query(`select ai_set_agent('manager', '{"model":"test/model"}')`);
    const r = await one(`select action, details from activity_log order by id desc limit 1`);
    expect(r.action).toBe('ai_agent_config');
    expect(r.details.agent).toBe('manager');
  });
});

describe('job lifecycle', () => {
  it('refuses a Not Configured agent honestly', async () => {
    await as(OWNER);
    expect(await fails(`select ai_create_job('lead_generation', 'find 5 leads')`)).toMatch(/not configured/);
  });
  it('creates a job in test mode with a trace id, a user message and a created event', async () => {
    await as(OWNER);
    const { r } = await one(`select ai_create_job('manager', 'Show me every email sent today') r`);
    const j = await one(`select * from ai_jobs where id = $1`, [r.job_id]);
    expect(j.status).toBe('queued'); expect(j.test_mode).toBe(true); expect(j.trace_id).toBe(r.trace_id);
    expect((await one(`select count(*)::int n from ai_messages where job_id = $1 and role = 'user'`, [r.job_id])).n).toBe(1);
    expect((await one(`select type from ai_job_events where job_id = $1`, [r.job_id])).type).toBe('job.created');
  });
  it('idempotency key returns the same job instead of a duplicate', async () => {
    await as(OWNER);
    const a = (await one(`select ai_create_job('manager', 'x', null, 'idem-1') r`)).r;
    const b = (await one(`select ai_create_job('manager', 'x', null, 'idem-1') r`)).r;
    expect(b.job_id).toBe(a.job_id); expect(b.duplicate).toBe(true);
  });
  it('applies events in order, records usage and cost, and posts the result to the conversation', async () => {
    await as(OWNER);
    const { job_id } = (await one(`select ai_create_job('email_copywriter', 'draft for Samana') r`)).r;
    expect((await ev(job_id, 'job.dispatched')).status).toBe('dispatched');
    expect((await ev(job_id, 'job.started')).status).toBe('running');
    expect((await ev(job_id, 'job.progress', { progress: 40, message: 'researching' })).status).toBe('running');
    const done = await ev(job_id, 'job.completed', { summary: 'Draft ready', usage: { model: 'anthropic/claude', input_tokens: 1200, output_tokens: 150, cost_usd: 0.0042 }, sources: [{ url: 'https://example.com/a' }] });
    expect(done.status).toBe('succeeded');
    const j = await one(`select * from ai_jobs where id = $1`, [job_id]);
    expect(Number(j.cost_actual_usd)).toBeCloseTo(0.0042); expect(j.input_tokens).toBe(1200); expect(j.progress).toBe(100);
    expect(j.sources).toHaveLength(1); expect(j.finished_at).not.toBeNull();
    expect((await one(`select body from ai_messages where job_id = $1 and role = 'agent'`, [job_id])).body).toBe('Draft ready');
  });
  it('unknown cost stays null, not zero', async () => {
    await as(OWNER);
    const { job_id } = (await one(`select ai_create_job('manager', 'no cost info') r`)).r;
    await ev(job_id, 'job.started');
    expect((await ev(job_id, 'job.completed', { summary: 'ok' })).status).toBe('succeeded');
    expect((await one(`select cost_actual_usd from ai_jobs where id = $1`, [job_id])).cost_actual_usd).toBeNull();
  });
  it('a resent event (same event_id) is ignored', async () => {
    await as(OWNER);
    const { job_id } = (await one(`select ai_create_job('manager', 'dup events') r`)).r;
    const body = JSON.stringify({ contract: 'bfb.ai.v1', event_id: 'fixed-event-123', type: 'job.progress', usage: { cost_usd: 1 } });
    await db.query(`select ai_apply_event($1, $2::jsonb)`, [job_id, body]);
    const second = (await one(`select ai_apply_event($1, $2::jsonb) r`, [job_id, body])).r;
    expect(second.duplicate).toBe(true);
    expect(Number((await one(`select cost_actual_usd from ai_jobs where id = $1`, [job_id])).cost_actual_usd)).toBe(1);
  });
  it('a job cannot jump from queued straight to completed', async () => {
    await as(OWNER);
    const { job_id } = (await one(`select ai_create_job('manager', 'jump') r`)).r;
    expect((await ev(job_id, 'job.completed')).error).toBe('invalid_transition:queued->succeeded');
  });
  it('rejects invalid transitions (e.g. completed -> running)', async () => {
    await as(OWNER);
    const { job_id } = (await one(`select ai_create_job('manager', 'transition') r`)).r;
    await ev(job_id, 'job.started');
    expect((await ev(job_id, 'job.completed', { summary: 'done' })).status).toBe('succeeded');
    expect((await ev(job_id, 'job.started')).error).toMatch(/invalid_transition:succeeded->running/);
  });
  it('the CRM user cannot call the gateway-only function', async () => {
    // privilege check: authenticated has no EXECUTE on ai_apply_event
    const r = await one(`select has_function_privilege('authenticated', 'public.ai_apply_event(uuid, jsonb, text)', 'execute') p`);
    expect(r.p).toBe(false);
  });
});

describe('cancel, retry, budget, emergency stop', () => {
  it('cancel of a queued job is confirmed at once; of a running job it is only requested', async () => {
    await as(OWNER);
    const q = (await one(`select ai_create_job('manager', 'cancel me') r`)).r;
    expect((await one(`select ai_cancel_job($1) r`, [q.job_id])).r).toBe('cancelled');
    const r = (await one(`select ai_create_job('manager', 'cancel running') r`)).r;
    await ev(r.job_id, 'job.started');
    expect((await one(`select ai_cancel_job($1) r`, [r.job_id])).r).toBe('cancel_requested');
    expect((await ev(r.job_id, 'job.cancelled')).status).toBe('cancelled');
  });
  it('retry makes a new job on the same trace, and respects max_retries', async () => {
    await as(OWNER);
    await db.query(`update ai_agents set max_retries = 1 where id = 'manager'`);
    const a = (await one(`select ai_create_job('manager', 'will fail') r`)).r;
    await ev(a.job_id, 'job.failed', { error: { code: 'rate_limited', message: '429' } });
    const b = (await one(`select ai_retry_job($1) r`, [a.job_id])).r;
    expect(b.trace_id).toBe(a.trace_id); expect(b.job_id).not.toBe(a.job_id);
    expect(await fails(`select ai_retry_job($1)`, [a.job_id])).toMatch(/already retried/);
    await ev(b.job_id, 'job.failed', { error: { code: 'rate_limited' } });
    expect(await fails(`select ai_retry_job($1)`, [b.job_id])).toMatch(/retry limit/);
  });
  it('daily budget blocks new jobs once spent', async () => {
    await as(OWNER);
    await db.query(`update ai_agents set daily_budget_usd = 0.01 where id = 'email_copywriter'`);
    const { job_id } = (await one(`select ai_create_job('email_copywriter', 'expensive') r`)).r;
    await ev(job_id, 'job.started');
    await ev(job_id, 'job.completed', { usage: { cost_usd: 0.02 } });
    expect(await fails(`select ai_create_job('email_copywriter', 'one more')`)).toMatch(/daily budget/);
    await db.query(`update ai_agents set daily_budget_usd = 100 where id = 'email_copywriter'`);
  });
  it('emergency stop blocks new jobs; only the owner can turn it off', async () => {
    await as(OWNER);
    await db.query(`select ai_set_kill_switch(true)`);
    expect(await fails(`select ai_create_job('manager', 'blocked')`)).toMatch(/emergency stop/);
    await db.query(`update profiles set role = 'manager' where id = $1`, [CASHIER]); await as(CASHIER);
    expect(await fails(`select ai_set_kill_switch(false)`)).toMatch(/only the owner/);
    await as(OWNER); await db.query(`select ai_set_kill_switch(false)`);
    await db.query(`update profiles set role = 'cashier' where id = $1`, [CASHIER]);
  });
});

describe('approval enforcement (backend, not just buttons)', () => {
  let job, ap;
  beforeAll(async () => {
    await as(OWNER);
    job = (await one(`select ai_create_job('email_copywriter', 'send to Samana') r`)).r.job_id;
    await ev(job, 'job.started');
    ap = (await ev(job, 'approval.requested', { approval: { action: 'send_sales_email', target: 'Samana', recipients: ['x@example.com'], content: { subject: 'Hi', body: 'Short email' }, purpose: 'first touch' } })).approval_id;
  });
  it('job waits for approval and the request is stored with its exact content', async () => {
    expect((await one(`select status from ai_jobs where id = $1`, [job])).status).toBe('awaiting_approval');
    expect((await one(`select content from ai_approvals where id = $1`, [ap])).content.subject).toBe('Hi');
  });
  it('n8n cannot consume a pending approval', async () => {
    expect((await one(`select ai_consume_approval($1, $2) r`, [ap, job])).r.error).toBe('not_approved:pending');
  });
  it('rejecting needs a reason', async () => {
    await as(OWNER);
    expect(await fails(`select ai_decide_approval($1, 'rejected', '')`, [ap])).toMatch(/reason/);
  });
  it('approved -> consumable exactly once, and test mode says do not execute for real', async () => {
    await as(OWNER);
    await db.query(`select ai_decide_approval($1, 'approved')`, [ap]);
    const first = (await one(`select ai_consume_approval($1, $2) r`, [ap, job])).r;
    expect(first.ok).toBe(true); expect(first.test_mode).toBe(true); expect(first.execute_for_real).toBe(false);
    expect((await one(`select ai_consume_approval($1, $2) r`, [ap, job])).r.error).toBe('already_consumed');
  });
  it('an agent without external permission can never consume', async () => {
    await as(OWNER);
    await db.query(`update ai_agents set external_comm = false where id = 'email_copywriter'`);
    await ev(job, 'approval.resolved');
    const ap2 = (await ev(job, 'approval.requested', { approval: { action: 'send_sales_email', content: { body: 'b' } } })).approval_id;
    await db.query(`select ai_decide_approval($1, 'approved')`, [ap2]);
    expect((await one(`select ai_consume_approval($1, $2) r`, [ap2, job])).r.error).toBe('agent_has_no_external_permission');
  });
  it('emergency stop blocks consumption of an approved action', async () => {
    await as(OWNER);
    await db.query(`update ai_agents set external_comm = true where id = 'email_copywriter'`);
    await ev(job, 'approval.resolved');
    const ap3 = (await ev(job, 'approval.requested', { approval: { action: 'send_sales_email', content: { body: 'c' } } })).approval_id;
    await db.query(`select ai_decide_approval($1, 'approved')`, [ap3]);
    await db.query(`select ai_set_kill_switch(true)`);
    expect((await one(`select ai_consume_approval($1, $2) r`, [ap3, job])).r.error).toBe('emergency_stop');
    await db.query(`select ai_set_kill_switch(false)`);
  });
});
