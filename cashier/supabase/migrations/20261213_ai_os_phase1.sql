-- ======================================================================
-- BFB AI OS — Phase 1 (contract bfb.ai.v1): agent registry, jobs, events, approvals, conversations.
-- Additive only: creates new ai_* tables and functions. Touches no existing table or row.
-- Rollback: see cashier/docs/AI_OS_MASTER_PLAN.md ("Rollback").
-- ======================================================================

create table if not exists public.ai_agents (
  id                 text primary key,                       -- slug, e.g. 'lead_generation'
  name               text not null,
  department         text not null check (department in ('management','sales','procurement','marketing','operations','quality')),
  title              text not null,
  description        text,
  responsibilities   text[] not null default '{}',
  worker             text,                                   -- consolidated workflow this role runs on
  model              text,                                   -- OpenRouter model id, e.g. anthropic/claude-sonnet-...
  workflow_url       text,                                   -- n8n webhook; null = Not Configured; 'mock://echo' = test double
  enabled            boolean not null default false,
  paused             boolean not null default false,
  instructions       text,
  daily_budget_usd   numeric(10,2) not null default 1,
  monthly_budget_usd numeric(10,2) not null default 20,
  max_tasks_per_day  int not null default 20,
  max_retries        int not null default 2,
  approval_actions   text[] not null default '{}',           -- actions that always need human approval
  external_comm      boolean not null default false,         -- may this agent contact people outside BFB at all
  tools              text[] not null default '{}',
  sort               int not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.ai_jobs (
  id                  uuid primary key default gen_random_uuid(),
  trace_id            uuid not null default gen_random_uuid(),
  parent_job_id       uuid references public.ai_jobs on delete set null,
  agent_id            text not null references public.ai_agents,
  title               text not null,
  input               jsonb not null default '{}'::jsonb,
  status              text not null default 'queued' check (status in ('queued','dispatched','running','awaiting_approval','succeeded','failed','cancel_requested','cancelled')),
  progress            int check (progress between 0 and 100),
  idempotency_key     text unique,
  retry_count         int not null default 0,
  test_mode           boolean not null default true,
  output_summary      text,
  output              jsonb,
  artifacts           jsonb not null default '[]'::jsonb,
  sources             jsonb not null default '[]'::jsonb,
  error               jsonb,
  model               text,
  input_tokens        int,
  output_tokens       int,
  cost_estimated_usd  numeric(12,6),
  cost_actual_usd     numeric(12,6),
  created_by          uuid references auth.users on delete set null,
  created_at          timestamptz not null default now(),
  dispatched_at       timestamptz,
  started_at          timestamptz,
  finished_at         timestamptz,
  updated_at          timestamptz not null default now()
);
create index if not exists ai_jobs_agent_idx on public.ai_jobs (agent_id, created_at desc);
create index if not exists ai_jobs_trace_idx on public.ai_jobs (trace_id);
create index if not exists ai_jobs_open_idx on public.ai_jobs (status) where status not in ('succeeded','failed','cancelled');

create table if not exists public.ai_job_events (
  id          bigserial primary key,
  event_id    text not null unique,                          -- sender's idempotency key: a resent event is ignored
  job_id      uuid not null references public.ai_jobs on delete cascade,
  trace_id    uuid not null,
  agent_id    text not null,
  type        text not null,
  status      text,                                          -- job status after this event
  message     text,
  data        jsonb not null default '{}'::jsonb,
  source      text not null default 'n8n' check (source in ('n8n','gateway','crm','mock')),
  created_at  timestamptz not null default now()
);
create index if not exists ai_job_events_job_idx on public.ai_job_events (job_id, id);

create table if not exists public.ai_approvals (
  id                 uuid primary key default gen_random_uuid(),
  job_id             uuid not null references public.ai_jobs on delete cascade,
  trace_id           uuid not null,
  agent_id           text not null,
  action             text not null,                          -- e.g. send_sales_email, send_supplier_message, commit_po
  target             text,                                   -- customer / supplier / lead name
  recipients         jsonb not null default '[]'::jsonb,
  content            jsonb not null,                         -- exact content being approved
  supporting         jsonb not null default '{}'::jsonb,
  estimated_cost_usd numeric(12,6),
  purpose            text,
  status             text not null default 'pending' check (status in ('pending','approved','rejected','revision_requested','consumed')),
  decided_by         uuid references auth.users on delete set null,
  decided_at         timestamptz,
  decision_note      text,
  consumed_at        timestamptz,                            -- set once, when the external action is executed
  created_at         timestamptz not null default now()
);
create index if not exists ai_approvals_pending_idx on public.ai_approvals (status) where status = 'pending';

create table if not exists public.ai_messages (
  id          uuid primary key default gen_random_uuid(),
  agent_id    text not null references public.ai_agents,
  role        text not null check (role in ('user','agent','system')),
  body        text not null,
  job_id      uuid references public.ai_jobs on delete set null,
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists ai_messages_agent_idx on public.ai_messages (agent_id, created_at);

-- RLS: owner/manager read everything; all writes go through the functions below.
do $$ declare t text; begin
  foreach t in array array['ai_agents','ai_jobs','ai_job_events','ai_approvals','ai_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_sel', t);
    execute format('create policy %I on public.%I for select using (public.is_admin())', 'p_'||t||'_sel', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------- helpers ----------
create or replace function public.ai_kill_switch() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'ai_kill_switch')::boolean from settings where id = 1), false)
$$;
create or replace function public.ai_test_mode() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'ai_test_mode')::boolean from settings where id = 1), true)   -- on unless explicitly turned off
$$;
create or replace function public._ai_audit(p_action text, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into activity_log (user_id, user_name, role, action, details)
  values (auth.uid(), coalesce(public.my_name(), 'ai-gateway'), coalesce(public.my_role(), 'system'), p_action, p_details)
$$;

-- ---------- CRM-side actions (owner / manager) ----------
create or replace function public.ai_create_job(p_agent text, p_message text, p_parent uuid default null, p_idem text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a ai_agents; j ai_jobs; n_today int; cost_today numeric; v_trace uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if coalesce(trim(p_message), '') = '' then raise exception 'message is empty'; end if;
  if p_idem is not null then
    select * into j from ai_jobs where idempotency_key = p_idem;
    if found then return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', true); end if;
  end if;
  select * into a from ai_agents where id = p_agent;
  if not found then raise exception 'unknown agent %', p_agent; end if;
  if public.ai_kill_switch() then raise exception 'AI emergency stop is on'; end if;
  if coalesce(a.workflow_url, '') = '' then raise exception 'agent % is not configured (no workflow connected)', a.name; end if;
  if not a.enabled then raise exception 'agent % is disabled', a.name; end if;
  if a.paused then raise exception 'agent % is paused', a.name; end if;
  select count(*), sum(coalesce(cost_actual_usd, cost_estimated_usd)) into n_today, cost_today
    from ai_jobs where agent_id = a.id and created_at >= date_trunc('day', now());
  if n_today >= a.max_tasks_per_day then raise exception 'daily task limit reached for % (%)', a.name, a.max_tasks_per_day; end if;
  if coalesce(cost_today, 0) >= a.daily_budget_usd then raise exception 'daily budget reached for % ($%)', a.name, a.daily_budget_usd; end if;
  if p_parent is not null then select trace_id into v_trace from ai_jobs where id = p_parent; end if;
  insert into ai_jobs (trace_id, parent_job_id, agent_id, title, input, idempotency_key, test_mode, model, created_by)
  values (coalesce(v_trace, gen_random_uuid()), p_parent, a.id, left(trim(p_message), 140),
          jsonb_build_object('message', trim(p_message), 'instructions', a.instructions), p_idem, public.ai_test_mode(), a.model, auth.uid())
  returning * into j;
  insert into ai_messages (agent_id, role, body, job_id, created_by) values (a.id, 'user', trim(p_message), j.id, auth.uid());
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, source)
  values ('crm:' || j.id || ':created', j.id, j.trace_id, a.id, 'job.created', 'queued', 'Task created in CRM', 'crm');
  return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', false);
end $$;

create or replace function public.ai_set_agent(p_id text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare before ai_agents;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into before from ai_agents where id = p_id; if not found then raise exception 'unknown agent'; end if;
  if p_patch ? 'external_comm' and public.my_role() <> 'owner' then raise exception 'only the owner can change external communication permission'; end if;
  update ai_agents set
    model              = case when p_patch ? 'model' then nullif(trim(p_patch->>'model'), '') else model end,
    workflow_url       = case when p_patch ? 'workflow_url' then nullif(trim(p_patch->>'workflow_url'), '') else workflow_url end,
    enabled            = coalesce((p_patch->>'enabled')::boolean, enabled),
    paused             = coalesce((p_patch->>'paused')::boolean, paused),
    instructions       = case when p_patch ? 'instructions' then p_patch->>'instructions' else instructions end,
    daily_budget_usd   = coalesce((p_patch->>'daily_budget_usd')::numeric, daily_budget_usd),
    monthly_budget_usd = coalesce((p_patch->>'monthly_budget_usd')::numeric, monthly_budget_usd),
    max_tasks_per_day  = coalesce((p_patch->>'max_tasks_per_day')::int, max_tasks_per_day),
    max_retries        = coalesce((p_patch->>'max_retries')::int, max_retries),
    external_comm      = coalesce((p_patch->>'external_comm')::boolean, external_comm),
    updated_at         = now()
  where id = p_id;
  if (p_patch ? 'workflow_url') and coalesce(p_patch->>'workflow_url','') !~ '^(https://|mock://echo$|builtin://hania$|$)' then
    raise exception 'workflow_url must be https://, mock://echo or builtin://hania';
  end if;
  perform public._ai_audit('ai_agent_config', jsonb_build_object('agent', p_id, 'patch', p_patch - 'instructions',
    'instructions_changed', p_patch ? 'instructions'));
end $$;

create or replace function public.ai_set_kill_switch(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if not p_on and public.my_role() <> 'owner' then raise exception 'only the owner can turn the emergency stop off'; end if;
  update settings set data = data || jsonb_build_object('ai_kill_switch', p_on) where id = 1;
  perform public._ai_audit(case when p_on then 'ai_emergency_stop_on' else 'ai_emergency_stop_off' end, null);
end $$;

create or replace function public.ai_decide_approval(p_id uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare ap ai_approvals;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_decision not in ('approved','rejected','revision_requested') then raise exception 'bad decision'; end if;
  if p_decision in ('rejected','revision_requested') and coalesce(trim(p_note), '') = '' then raise exception 'write a reason'; end if;
  select * into ap from ai_approvals where id = p_id for update;
  if not found then raise exception 'unknown approval'; end if;
  if ap.status <> 'pending' then raise exception 'approval already %', ap.status; end if;
  update ai_approvals set status = p_decision, decided_by = auth.uid(), decided_at = now(), decision_note = p_note where id = p_id;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values ('crm:' || p_id || ':' || p_decision, ap.job_id, ap.trace_id, ap.agent_id, 'approval.decided',
          (select status from ai_jobs where id = ap.job_id), 'Approval ' || p_decision, jsonb_build_object('approval_id', p_id, 'note', p_note), 'crm');
  perform public._ai_audit('ai_approval_' || p_decision, jsonb_build_object('approval', p_id, 'job', ap.job_id, 'action', ap.action));
end $$;

create or replace function public.ai_cancel_job(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; v text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into j from ai_jobs where id = p_id for update;
  if not found then raise exception 'unknown job'; end if;
  if j.status in ('succeeded','failed','cancelled') then raise exception 'job already %', j.status; end if;
  -- a queued job never reached n8n, so cancelling is confirmed at once; otherwise n8n must confirm with job.cancelled
  v := case when j.status = 'queued' then 'cancelled' else 'cancel_requested' end;
  update ai_jobs set status = v, finished_at = case when v = 'cancelled' then now() end, updated_at = now() where id = p_id;
  update ai_approvals set status = 'rejected', decision_note = 'job cancelled', decided_at = now(), decided_by = auth.uid()
   where job_id = p_id and status = 'pending';
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, source)
  values ('crm:' || p_id || ':' || v, j.id, j.trace_id, j.agent_id, case when v = 'cancelled' then 'job.cancelled' else 'job.cancel_requested' end, v,
          case when v = 'cancelled' then 'Cancelled before dispatch' else 'Cancellation requested; waiting for the workflow to confirm' end, 'crm');
  perform public._ai_audit('ai_job_cancel', jsonb_build_object('job', p_id, 'result', v));
  return v;
end $$;

-- Retry = a NEW job (new id, same trace, parent = failed job). Approvals are never copied, so a retry
-- cannot reuse an approval that was already consumed: no duplicate emails or purchase orders.
create or replace function public.ai_retry_job(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; a ai_agents; nj ai_jobs;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into j from ai_jobs where id = p_id;
  if not found then raise exception 'unknown job'; end if;
  if j.status <> 'failed' then raise exception 'only failed jobs can be retried'; end if;
  select * into a from ai_agents where id = j.agent_id;
  if j.retry_count >= a.max_retries then raise exception 'retry limit reached (%)', a.max_retries; end if;
  if public.ai_kill_switch() then raise exception 'AI emergency stop is on'; end if;
  if exists (select 1 from ai_jobs where parent_job_id = p_id and retry_count = j.retry_count + 1) then raise exception 'already retried'; end if;
  insert into ai_jobs (trace_id, parent_job_id, agent_id, title, input, test_mode, model, retry_count, created_by, idempotency_key)
  values (j.trace_id, j.id, j.agent_id, j.title, j.input, public.ai_test_mode(), a.model, j.retry_count + 1, auth.uid(), 'retry:' || j.id || ':' || (j.retry_count + 1))
  returning * into nj;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values ('crm:' || nj.id || ':created', nj.id, nj.trace_id, nj.agent_id, 'job.created', 'queued', 'Retry #' || nj.retry_count, jsonb_build_object('retry_of', j.id), 'crm');
  return jsonb_build_object('job_id', nj.id, 'trace_id', nj.trace_id);
end $$;

-- ---------- gateway-only (service_role): events from n8n ----------
create or replace function public.ai_apply_event(p_job uuid, p_event jsonb, p_source text default 'n8n') returns jsonb
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; v_type text := p_event->>'type'; v_to text; v_new text; v_ap uuid;
begin
  if exists (select 1 from ai_job_events where event_id = p_event->>'event_id') then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  select * into j from ai_jobs where id = p_job for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_job'); end if;
  v_to := case v_type
    when 'job.dispatched' then 'dispatched' when 'job.started' then 'running'
    when 'approval.requested' then 'awaiting_approval' when 'approval.resolved' then 'running'
    when 'job.completed' then 'succeeded' when 'job.failed' then 'failed' when 'job.cancelled' then 'cancelled'
    when 'job.progress' then null when 'job.log' then null
    else 'INVALID' end;
  if v_to = 'INVALID' then return jsonb_build_object('ok', false, 'error', 'unknown_event_type'); end if;
  v_new := coalesce(v_to, j.status);
  if v_new <> j.status and not (
       (j.status = 'queued' and v_new in ('dispatched','running','failed','cancelled'))
    or (j.status = 'dispatched' and v_new in ('running','awaiting_approval','succeeded','failed','cancelled'))
    or (j.status = 'running' and v_new in ('awaiting_approval','succeeded','failed','cancelled'))
    or (j.status = 'awaiting_approval' and v_new in ('running','succeeded','failed','cancelled'))
    or (j.status = 'cancel_requested' and v_new in ('cancelled','failed','succeeded'))) then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition:' || j.status || '->' || v_new);
  end if;
  if v_type = 'approval.requested' then
    insert into ai_approvals (job_id, trace_id, agent_id, action, target, recipients, content, supporting, estimated_cost_usd, purpose)
    values (j.id, j.trace_id, j.agent_id, p_event->'approval'->>'action', p_event->'approval'->>'target',
            coalesce(p_event->'approval'->'recipients', '[]'), p_event->'approval'->'content',
            coalesce(p_event->'approval'->'supporting', '{}'), (p_event->'approval'->>'estimated_cost_usd')::numeric, p_event->'approval'->>'purpose')
    returning id into v_ap;
  end if;
  update ai_jobs set
    status = v_new,
    progress = coalesce((p_event->>'progress')::int, case when v_new = 'succeeded' then 100 else progress end),
    dispatched_at = case when v_new = 'dispatched' then coalesce(dispatched_at, now()) else dispatched_at end,
    started_at = case when v_new = 'running' then coalesce(started_at, now()) else started_at end,
    finished_at = case when v_new in ('succeeded','failed','cancelled') then now() else finished_at end,
    output_summary = coalesce(p_event->>'summary', output_summary),
    output = coalesce(p_event->'output', output),
    artifacts = artifacts || coalesce(p_event->'artifacts', '[]'),
    sources = sources || coalesce(p_event->'sources', '[]'),
    error = case when v_type = 'job.failed' then p_event->'error' else error end,
    model = coalesce(p_event->'usage'->>'model', model),
    input_tokens = coalesce(input_tokens, 0) + coalesce((p_event->'usage'->>'input_tokens')::int, 0),
    output_tokens = coalesce(output_tokens, 0) + coalesce((p_event->'usage'->>'output_tokens')::int, 0),
    cost_actual_usd = case when p_event->'usage'->>'cost_usd' is null then cost_actual_usd
                           else coalesce(cost_actual_usd, 0) + (p_event->'usage'->>'cost_usd')::numeric end,
    cost_estimated_usd = case when p_event->'usage'->>'estimated_cost_usd' is null then cost_estimated_usd
                           else coalesce(cost_estimated_usd, 0) + (p_event->'usage'->>'estimated_cost_usd')::numeric end,
    updated_at = now()
  where id = j.id;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values (p_event->>'event_id', j.id, j.trace_id, j.agent_id, v_type, v_new, p_event->>'message',
          (p_event - 'event_id' - 'type' - 'message' - 'contract') || case when v_ap is null then '{}'::jsonb else jsonb_build_object('approval_id', v_ap) end,
          p_source);
  if v_type in ('job.completed','job.failed') then
    insert into ai_messages (agent_id, role, body, job_id)
    values (j.agent_id, case when v_type = 'job.completed' then 'agent' else 'system' end,
            coalesce(p_event->>'summary', p_event->>'message', case when v_type = 'job.failed' then 'Task failed: ' || coalesce(p_event->'error'->>'message', p_event->'error'->>'code') else 'Done' end), j.id);
  end if;
  return jsonb_build_object('ok', true, 'status', v_new, 'approval_id', v_ap);
end $$;

-- n8n calls this (through the gateway) right before an external action (send email, message a supplier, commit a PO).
-- It returns ok exactly once per approved approval; test mode and the emergency stop block real execution.
create or replace function public.ai_consume_approval(p_id uuid, p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ap ai_approvals; j ai_jobs; a ai_agents;
begin
  select * into ap from ai_approvals where id = p_id for update;
  if not found or ap.job_id <> p_job then return jsonb_build_object('ok', false, 'error', 'unknown_approval'); end if;
  if ap.status = 'consumed' then return jsonb_build_object('ok', false, 'error', 'already_consumed'); end if;
  if ap.status <> 'approved' then return jsonb_build_object('ok', false, 'error', 'not_approved:' || ap.status); end if;
  select * into j from ai_jobs where id = p_job;
  select * into a from ai_agents where id = j.agent_id;
  if public.ai_kill_switch() then return jsonb_build_object('ok', false, 'error', 'emergency_stop'); end if;
  if j.status in ('cancel_requested','cancelled') then return jsonb_build_object('ok', false, 'error', 'job_cancelled'); end if;
  if not a.external_comm then return jsonb_build_object('ok', false, 'error', 'agent_has_no_external_permission'); end if;
  update ai_approvals set status = 'consumed', consumed_at = now() where id = p_id;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values ('gw:' || p_id || ':consumed', j.id, j.trace_id, j.agent_id, 'approval.consumed', j.status,
          case when j.test_mode then 'Approval used in TEST MODE: workflow must not execute the real action' else 'Approval used: external action authorised once' end,
          jsonb_build_object('approval_id', p_id, 'test_mode', j.test_mode), 'gateway');
  return jsonb_build_object('ok', true, 'test_mode', j.test_mode, 'execute_for_real', not j.test_mode);
end $$;

revoke all on function public.ai_apply_event(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.ai_consume_approval(uuid, uuid) from public, anon, authenticated;
revoke all on function public._ai_audit(text, jsonb) from public, anon, authenticated;
grant execute on function public.ai_apply_event(uuid, jsonb, text), public.ai_consume_approval(uuid, uuid) to service_role;
grant execute on function public.ai_create_job(text, text, uuid, text), public.ai_set_agent(text, jsonb), public.ai_set_kill_switch(boolean),
  public.ai_decide_approval(uuid, text, text), public.ai_cancel_job(uuid), public.ai_retry_job(uuid), public.ai_kill_switch(), public.ai_test_mode() to authenticated;

-- ---------- seed: the 16 approved roles, all Not Configured until a workflow is connected ----------
insert into public.ai_agents (id, name, department, title, description, worker, approval_actions, sort) values
  ('manager',              'Hania',  'management',  'AI General Manager',          'Understands requests, assigns them to specialist agents, summarises results from real records.', 'manager', '{}', 10),
  ('lead_generation',      'Karim',  'sales',       'Lead Generation Agent',       'Finds decision-makers at Dubai real-estate developers (Apollo). Never invents contact data.', 'sales_research', '{paid_bulk_enrichment}', 20),
  ('developer_research',   'Salma',  'sales',       'Developer Research Agent',    'Researches launches, broker briefings and announcements, with source URLs and dates.', 'sales_research', '{}', 21),
  ('email_copywriter',     'Layla',  'sales',       'Email Copywriter Agent',      'Writes personalised cold emails under 90 words in the approved BFB tone.', 'email_writer', '{}', 22),
  ('email_outreach',       'Omar',   'sales',       'Email Outreach Agent',        'Enrols approved contacts in Instantly campaigns; marks Sent only on a verified event.', 'outreach_events', '{send_sales_email,enrol_campaign}', 23),
  ('followup_response',    'Hana',   'sales',       'Follow-up & Response Agent',  'Tracks replies, bounces and unsubscribes; stops follow-ups when needed.', 'outreach_events', '{send_sales_email}', 24),
  ('supplier_discovery',   'Youssef','procurement', 'Supplier Discovery Agent',    'Finds suppliers for a purchasing request.', 'procurement_research', '{}', 30),
  ('supplier_research',    'Mariam', 'procurement', 'Supplier Research Agent',     'Checks supplier details, certifications and reliability evidence.', 'procurement_research', '{}', 31),
  ('quotation_analysis',   'Tarek',  'procurement', 'Quotation Analysis Agent',    'Normalises prices per kg / litre / piece and compares like with like.', 'procurement_research', '{}', 32),
  ('procurement',          'Dina',   'procurement', 'Procurement Agent',           'Prepares RFQs and draft purchase orders. No commitment without approval.', 'procurement_research', '{send_supplier_message,commit_po}', 33),
  ('marketing_strategy',   'Rana',   'marketing',   'Marketing Strategy Agent',    'Future: campaign planning against the approved marketing plan.', null, '{publish_content}', 40),
  ('content_creation',     'Adam',   'marketing',   'Content Creation Agent',      'Future: drafts posts and scripts.', null, '{publish_content}', 41),
  ('campaign_analysis',    'Farah',  'marketing',   'Campaign Analysis Agent',     'Future: reads campaign results.', null, '{}', 42),
  ('operations',           'Ali',    'operations',  'Operations Agent',            'Future: daily operations summary from CRM records.', null, '{}', 50),
  ('production_planning',  'Mona',   'operations',  'Production Planning Agent',   'Future: prep lists from confirmed orders.', null, '{}', 51),
  ('delivery_coordination','Hassan', 'operations',  'Delivery Coordination Agent', 'Future: delivery schedule from orders.', null, '{}', 52),
  ('quality_control',      'Yara',   'quality',     'Quality Control Agent',       'Reviews other agents'' outputs. Rule checks are deterministic; tone is checked once per email.', 'email_writer', '{}', 60)
on conflict (id) do nothing;
