-- BFB AI OS — Phase 2: agent output records + child jobs (orchestration)
-- Additive only: one new table, new functions, two functions replaced with supersets.
--
-- ai_records = everything an agent actually produced, one row per item, so each agent profile
-- can show exactly what it did: leads, emails, sends, replies, suppliers, quotations, comparisons...
-- Workflows send them inside any event as "records": [...]; the gateway stores them here.

create table if not exists public.ai_records (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references public.ai_jobs on delete cascade,
  trace_id     uuid not null,
  agent_id     text not null references public.ai_agents,
  kind         text not null check (kind ~ '^[a-z][a-z_]{1,39}$'),
  external_key text,                       -- dedup key from the workflow (e.g. email, apollo id, supplier+product)
  title        text,
  status       text,
  data         jsonb not null default '{}',
  sources      jsonb not null default '[]',
  cost_usd     numeric(12,6),
  lead_id      uuid references public.leads on delete set null,
  test_mode    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists ai_records_key_uq on public.ai_records (kind, external_key) where external_key is not null;
create index if not exists ai_records_agent_idx on public.ai_records (agent_id, created_at desc);
create index if not exists ai_records_job_idx on public.ai_records (job_id);
alter table public.ai_records enable row level security;
drop policy if exists p_ai_records_read on public.ai_records;
create policy p_ai_records_read on public.ai_records for select using (public.is_admin());
revoke all on public.ai_records from anon;
grant select on public.ai_records to authenticated;
grant select, insert, update on public.ai_records to service_role;
grant select, insert, update on public.leads to service_role;

-- Store records sent by a workflow. Service role only (called by the gateway after a valid signed event).
-- kind 'lead' with a real email or company is also added to the CRM leads list (dedup by email).
create or replace function public.ai_apply_records(p_job uuid, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; r jsonb; v_kind text; v_key text; v_lead uuid; v_email text; n_new int := 0; n_upd int := 0; v_id uuid; v_ins boolean;
begin
  if p_records is null or jsonb_typeof(p_records) <> 'array' then return jsonb_build_object('ok', true, 'stored', 0); end if;
  if jsonb_array_length(p_records) > 200 then return jsonb_build_object('ok', false, 'error', 'too_many_records (max 200 per event)'); end if;
  select * into j from ai_jobs where id = p_job;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_job'); end if;
  for r in select * from jsonb_array_elements(p_records) loop
    v_kind := lower(coalesce(r->>'kind', ''));
    if v_kind !~ '^[a-z][a-z_]{1,39}$' then return jsonb_build_object('ok', false, 'error', 'bad_record_kind:' || v_kind); end if;
    v_key := nullif(trim(coalesce(r->>'key', '')), '');
    v_lead := null;
    if v_kind = 'lead' then
      v_email := lower(nullif(trim(coalesce(r->'data'->>'email', '')), ''));
      if v_key is null then v_key := coalesce(v_email, lower(nullif(trim(concat_ws('|', r->'data'->>'company', r->'data'->>'name')), ''))); end if;
      if v_email is not null then select id into v_lead from leads where lower(email) = v_email limit 1; end if;
      if v_lead is null and coalesce(r->'data'->>'company', r->'data'->>'name', '') <> '' then
        insert into leads (name, phone, email, company, message, source, notes)
        values (coalesce(nullif(r->'data'->>'name', ''), r->'data'->>'company'), r->'data'->>'phone', v_email, r->'data'->>'company',
                nullif(concat_ws(' · ', r->'data'->>'title', r->'data'->>'linkedin', r->'data'->>'website'), ''),
                'ai:' || j.agent_id || case when j.test_mode then ':test' else '' end,
                'Found by AI agent ' || j.agent_id || ' (trace ' || j.trace_id || ')')
        returning id into v_lead;
      end if;
    end if;
    insert into ai_records as x (job_id, trace_id, agent_id, kind, external_key, title, status, data, sources, cost_usd, lead_id, test_mode)
    values (j.id, j.trace_id, j.agent_id, v_kind, v_key, left(r->>'title', 300), left(r->>'status', 60),
            coalesce(r->'data', '{}'), coalesce(r->'sources', '[]'), (r->>'cost_usd')::numeric, v_lead, j.test_mode)
    on conflict (kind, external_key) where external_key is not null do update set
      job_id = excluded.job_id, trace_id = excluded.trace_id, agent_id = excluded.agent_id,
      title = coalesce(excluded.title, x.title), status = coalesce(excluded.status, x.status),
      data = x.data || excluded.data, sources = x.sources || excluded.sources,
      cost_usd = coalesce(excluded.cost_usd, x.cost_usd), lead_id = coalesce(x.lead_id, excluded.lead_id), updated_at = now()
    returning x.id, (x.xmax = 0) into v_id, v_ins;
    if v_ins then n_new := n_new + 1; else n_upd := n_upd + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'stored', n_new, 'updated', n_upd);
end $$;

-- Shared job creation (checks kill switch, configuration, limits, budget). Internal.
create or replace function public._ai_new_job(p_agent text, p_message text, p_parent uuid, p_idem text, p_by uuid, p_source text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a ai_agents; j ai_jobs; n_today int; cost_today numeric; v_trace uuid; v_test boolean;
begin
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
  v_test := public.ai_test_mode();
  if p_parent is not null then
    select trace_id, test_mode or v_test into v_trace, v_test from ai_jobs where id = p_parent;
  end if;
  insert into ai_jobs (trace_id, parent_job_id, agent_id, title, input, idempotency_key, test_mode, model, created_by)
  values (coalesce(v_trace, gen_random_uuid()), p_parent, a.id, left(trim(p_message), 140),
          jsonb_build_object('message', trim(p_message), 'instructions', a.instructions), p_idem, v_test, a.model, p_by)
  returning * into j;
  insert into ai_messages (agent_id, role, body, job_id, created_by)
  values (a.id, case when p_parent is null then 'user' else 'system' end,
          case when p_parent is null then trim(p_message) else 'Assigned by ' || p_source || ': ' || trim(p_message) end, j.id, p_by);
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, source)
  values ('crm:' || j.id || ':created', j.id, j.trace_id, a.id, 'job.created', 'queued',
          case when p_parent is null then 'Task created in CRM' else 'Sub-task created by ' || p_source end, case when p_parent is null then 'crm' else 'gateway' end);
  return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', false);
end $$;
revoke all on function public._ai_new_job(text, text, uuid, text, uuid, text) from public, anon, authenticated;

-- Same signature and behaviour as Phase 1, now through the shared helper.
create or replace function public.ai_create_job(p_agent text, p_message text, p_parent uuid default null, p_idem text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return public._ai_new_job(p_agent, p_message, p_parent, p_idem, auth.uid(), 'crm');
end $$;

-- An orchestrating workflow (AI Manager) asks the CRM to open a sub-task for another agent.
-- Service role only (gateway, signed). Same trace; depth <= 3; <= 20 sub-tasks per parent.
create or replace function public.ai_create_child_job(p_parent uuid, p_agent text, p_message text, p_idem text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p ai_jobs; depth int := 0; cur uuid; n_kids int;
begin
  select * into p from ai_jobs where id = p_parent;
  if not found then raise exception 'unknown parent job'; end if;
  if p.status in ('succeeded','failed','cancelled','cancel_requested') then raise exception 'parent job is %', p.status; end if;
  if p.agent_id = p_agent then raise exception 'an agent cannot assign a sub-task to itself'; end if;
  cur := p.parent_job_id;
  while cur is not null loop depth := depth + 1; select parent_job_id into cur from ai_jobs where id = cur; end loop;
  if depth >= 3 then raise exception 'sub-task depth limit (3) reached'; end if;
  select count(*) into n_kids from ai_jobs where parent_job_id = p_parent;
  if n_kids >= 20 then raise exception 'sub-task limit (20) reached for this job'; end if;
  return public._ai_new_job(p_agent, p_message, p_parent, p_idem, null, p.agent_id);
end $$;

revoke all on function public.ai_apply_records(uuid, jsonb), public.ai_create_child_job(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ai_apply_records(uuid, jsonb), public.ai_create_child_job(uuid, text, text, text), public._ai_new_job(text, text, uuid, text, uuid, text) to service_role;

-- Allow the new test doubles in agent settings.
create or replace function public.ai_set_agent(p_id text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare before ai_agents;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into before from ai_agents where id = p_id; if not found then raise exception 'unknown agent'; end if;
  if p_patch ? 'external_comm' and public.my_role() <> 'owner' then raise exception 'only the owner can change external communication permission'; end if;
  if (p_patch ? 'workflow_url') and coalesce(trim(p_patch->>'workflow_url'),'') !~ '^(https://|mock://(echo|sales|procurement|manager)$|builtin://hania$|$)' then
    raise exception 'workflow_url must be https://, mock://echo|sales|procurement|manager or builtin://hania';
  end if;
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
  perform public._ai_audit('ai_agent_config', jsonb_build_object('agent', p_id, 'patch', p_patch - 'instructions',
    'instructions_changed', p_patch ? 'instructions'));
end $$;
