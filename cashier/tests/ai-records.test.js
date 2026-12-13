// Phase 2: agent output records, CRM lead promotion, and orchestration sub-tasks (real migrations on PGlite).
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const P1 = readFileSync(new URL('../supabase/migrations/20261213_ai_os_phase1.sql', import.meta.url), 'utf8');
const P2 = readFileSync(new URL('../supabase/migrations/20261214_ai_os_phase2_records.sql', import.meta.url), 'utf8');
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
create table public.customers (id uuid primary key default gen_random_uuid());
create table public.leads (id uuid primary key default gen_random_uuid(), name text not null, phone text, email text, company text, message text,
  boxes int, source text not null default 'website', status text not null default 'new', notes text, converted_customer_id uuid,
  created_at timestamptz default now(), updated_at timestamptz default now());
`;

let db;
const as = async (uid) => db.query(`select set_config('test.uid', $1, false)`, [uid || '']);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const fails = async (sql, params) => { try { await db.query(sql, params); return null; } catch (e) { return e.message; } };
const ev = (job, type, extra = {}) => one(`select public.ai_apply_event($1, $2::jsonb) r`, [job, JSON.stringify({ contract: 'bfb.ai.v1', event_id: `${type}:${job}:${Math.random()}`, type, ...extra })]).then((x) => x.r);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(P1);
  await db.exec(P2);
  await db.exec(`update ai_agents set workflow_url = 'mock://echo', enabled = true, daily_budget_usd = 100
                 where id in ('manager','lead_generation','email_copywriter','procurement')`);
}, 60000);

const newJob = async (agent, msg = 'test') => { await as(OWNER); return (await one(`select ai_create_job($1, $2) r`, [agent, msg])).r.job_id; };
const recs = (job, list) => one(`select ai_apply_records($1, $2::jsonb) r`, [job, JSON.stringify(list)]).then((x) => x.r);

describe('records', () => {
  it('stores records against the job, agent and trace', async () => {
    const job = await newJob('email_copywriter');
    const r = await recs(job, [{ kind: 'email_draft', key: 'draft-1', title: 'Briefing breakfast', status: 'draft', data: { subject: 'Hi', body: 'x' } }]);
    expect(r).toMatchObject({ ok: true, stored: 1 });
    const row = await one(`select r.agent_id, r.kind, r.trace_id = j.trace_id same, r.test_mode from ai_records r join ai_jobs j on j.id = r.job_id where external_key = 'draft-1'`);
    expect(row).toMatchObject({ agent_id: 'email_copywriter', kind: 'email_draft', same: true, test_mode: true });
  });
  it('the same key updates instead of duplicating and merges data', async () => {
    const job = await newJob('email_copywriter');
    const r = await recs(job, [{ kind: 'email_draft', key: 'draft-1', status: 'approved', data: { qc: 'PASS' } }]);
    expect(r).toMatchObject({ ok: true, stored: 0, updated: 1 });
    const row = await one(`select status, data from ai_records where external_key = 'draft-1'`);
    expect(row.status).toBe('approved');
    expect(row.data).toMatchObject({ subject: 'Hi', qc: 'PASS' });
  });
  it('rejects a bad kind and more than 200 records', async () => {
    const job = await newJob('email_copywriter');
    expect((await recs(job, [{ kind: 'DROP TABLE' }])).error).toMatch(/bad_record_kind/);
    expect((await recs(job, Array.from({ length: 201 }, () => ({ kind: 'note' })))).error).toMatch(/too_many/);
  });
  it('a lead record is added once to CRM leads (dedup by email, case-insensitive)', async () => {
    const job = await newJob('lead_generation');
    await recs(job, [{ kind: 'lead', data: { name: 'Sara A', company: 'Samana', email: 'Sara@Samana.ae', title: 'Head of Channel Partners' } }]);
    const job2 = await newJob('lead_generation');
    const r = await recs(job2, [{ kind: 'lead', data: { email: 'sara@samana.ae', phone: '+9715' } }]);
    expect(r).toMatchObject({ stored: 0, updated: 1 });
    expect((await one(`select count(*)::int n from leads where lower(email) = 'sara@samana.ae'`)).n).toBe(1);
    const l = await one(`select source, company from leads where lower(email) = 'sara@samana.ae'`);
    expect(l).toMatchObject({ source: 'ai:lead_generation:test', company: 'Samana' });
    expect((await one(`select lead_id is not null linked from ai_records where external_key = 'sara@samana.ae'`)).linked).toBe(true);
  });
  it('the CRM user cannot call ai_apply_records', async () => {
    await as(OWNER);
    const job = await newJob('lead_generation');
    await db.exec(`set role authenticated`);
    const e = await fails(`select ai_apply_records('${job}', '[]')`);
    await db.exec(`reset role`);
    expect(e).toMatch(/permission denied/);
  });
});

describe('sub-tasks (orchestration)', () => {
  it('the manager opens a sub-task for another agent on the same trace', async () => {
    const parent = await newJob('manager', 'find leads and write emails');
    const r = (await one(`select ai_create_child_job($1, 'lead_generation', 'find 5 developers') r`, [parent])).r;
    const kid = await one(`select parent_job_id, trace_id, status, test_mode from ai_jobs where id = $1`, [r.job_id]);
    const p = await one(`select trace_id from ai_jobs where id = $1`, [parent]);
    expect(kid).toMatchObject({ parent_job_id: parent, status: 'queued', test_mode: true });
    expect(kid.trace_id).toBe(p.trace_id);
    const e = await one(`select source, message from ai_job_events where job_id = $1`, [r.job_id]);
    expect(e).toMatchObject({ source: 'gateway', message: 'Sub-task created by manager' });
  });
  it('refuses not-configured agents, self-assignment, finished parents and deep chains', async () => {
    const parent = await newJob('manager');
    expect(await fails(`select ai_create_child_job($1, 'supplier_research', 'x')`, [parent])).toMatch(/not configured/);
    expect(await fails(`select ai_create_child_job($1, 'manager', 'x')`, [parent])).toMatch(/itself/);
    let cur = parent; const chain = ['lead_generation', 'email_copywriter', 'procurement'];
    for (const a of chain) cur = (await one(`select ai_create_child_job($1, $2, 'x') r`, [cur, a])).r.job_id;
    expect(await fails(`select ai_create_child_job($1, 'manager', 'x')`, [cur])).toMatch(/depth/);
    await db.query(`update ai_jobs set status = 'succeeded' where id = $1`, [parent]);
    expect(await fails(`select ai_create_child_job($1, 'lead_generation', 'x')`, [parent])).toMatch(/parent job is succeeded/);
  });
  it('the emergency stop blocks sub-tasks too', async () => {
    const parent = await newJob('manager');
    await db.query(`update settings set data = data || '{"ai_kill_switch": true}' where id = 1`);
    expect(await fails(`select ai_create_child_job($1, 'lead_generation', 'x')`, [parent])).toMatch(/emergency/);
    await db.query(`update settings set data = data - 'ai_kill_switch' where id = 1`);
  });
  it('ai_create_job still works as before and accepts the new mock urls', async () => {
    await as(OWNER);
    await db.query(`select ai_set_agent('supplier_research', '{"workflow_url":"mock://procurement"}')`);
    expect(await fails(`select ai_set_agent('supplier_research', '{"workflow_url":"mock://evil"}')`)).toMatch(/workflow_url/);
    const r = (await one(`select ai_create_job('email_copywriter', 'hello') r`)).r;
    expect(r.duplicate).toBe(false);
  });
});
