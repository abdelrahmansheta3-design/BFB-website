-- Hania v2: built-in specialist agents, photos in chat, and CRM entries that are written only after the owner approves.

-- 1) Relay only real results to Hania's chat (not the "Assigned by manager" note).
create or replace function public._ai_relay_to_manager() returns trigger
language plpgsql security definer set search_path = public as $$
declare parent_agent text; who text;
begin
  if new.agent_id = 'manager' or new.job_id is null then return new; end if;
  if not (new.role = 'agent' or (new.role = 'system' and new.body like 'Task failed%')) then return new; end if;
  select p.agent_id into parent_agent from ai_jobs c join ai_jobs p on p.id = c.parent_job_id where c.id = new.job_id;
  if parent_agent is distinct from 'manager' then return new; end if;
  select name into who from ai_agents where id = new.agent_id;
  insert into ai_messages (agent_id, role, body, job_id)
  values ('manager', new.role, coalesce(who, new.agent_id) || ': ' || new.body, new.job_id);
  return new;
end $$;

-- 2) Agents can run inside the CRM gateway (builtin://agent): one model call with the agent's instructions.
create or replace function public.ai_set_agent(p_id text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare before ai_agents;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into before from ai_agents where id = p_id; if not found then raise exception 'unknown agent'; end if;
  if p_patch ? 'external_comm' and public.my_role() <> 'owner' then raise exception 'only the owner can change external communication permission'; end if;
  if (p_patch ? 'workflow_url') and coalesce(trim(p_patch->>'workflow_url'),'') !~ '^(https://|mock://(echo|sales|procurement|manager)$|builtin://(hania|agent)$|$)' then
    raise exception 'workflow_url must be https://, mock://echo|sales|procurement|manager, builtin://agent or builtin://hania';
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

-- 3) Private bucket for photos the owner sends in the AI chat (invoices, price lists, cards).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ai-uploads', 'ai-uploads', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/gif'])
on conflict (id) do nothing;
drop policy if exists "ai uploads: admins add" on storage.objects;
create policy "ai uploads: admins add" on storage.objects for insert to authenticated
  with check (bucket_id = 'ai-uploads' and public.is_admin());
drop policy if exists "ai uploads: admins read" on storage.objects;
create policy "ai uploads: admins read" on storage.objects for select to authenticated
  using (bucket_id = 'ai-uploads' and public.is_admin());

-- 4) The write itself. Runs inside ai_decide_approval, as the approving owner/manager, so the normal
--    CRM rules (record_expense, is_admin) apply. Only these kinds exist; anything else is refused.
create or replace function public._ai_find_supplier(p_name text, p_kind text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if coalesce(trim(p_name), '') = '' then return null; end if;
  select id into v from suppliers where lower(trim(name)) = lower(trim(p_name)) order by active desc, created_at limit 1;
  if v is null then
    insert into suppliers (name, kind, phone, email, address, notes, active)
    values (trim(p_name), coalesce(nullif(trim(p_kind), ''), 'أخرى'), '', '', '', 'Added by Hania (owner approved)', true)
    returning id into v;
  end if;
  return v;
end $$;

create or replace function public._ai_exec_crm_write(p_content jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare k text := p_content->>'kind'; d jsonb := coalesce(p_content->'data', '{}'::jsonb); v_sup uuid; v_id uuid; v_exp jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if k = 'supplier' then
    if coalesce(trim(d->>'name'), '') = '' then raise exception 'supplier name is missing'; end if;
    select id into v_sup from suppliers where lower(trim(name)) = lower(trim(d->>'name')) limit 1;
    if v_sup is null then
      insert into suppliers (name, kind, phone, email, address, notes, active)
      values (trim(d->>'name'), coalesce(nullif(trim(d->>'kind'), ''), 'أخرى'), coalesce(d->>'phone', ''), coalesce(d->>'email', ''),
              coalesce(d->>'address', ''), coalesce(d->>'notes', ''), true) returning id into v_sup;
      return 'supplier added: ' || (d->>'name');
    end if;
    update suppliers set kind = coalesce(nullif(trim(d->>'kind'), ''), kind), phone = coalesce(nullif(d->>'phone', ''), phone),
      email = coalesce(nullif(d->>'email', ''), email), address = coalesce(nullif(d->>'address', ''), address),
      notes = case when coalesce(d->>'notes', '') = '' then notes else trim(both from coalesce(notes, '') || E'\n' || (d->>'notes')) end
    where id = v_sup;
    return 'supplier updated: ' || (d->>'name');
  elsif k = 'expense' then
    if coalesce((d->>'amount')::numeric, 0) <= 0 then raise exception 'amount is missing'; end if;
    v_sup := public._ai_find_supplier(d->>'supplier_name', d->>'supplier_kind');
    v_exp := jsonb_build_object(
      'expense_date', coalesce(nullif(d->>'expense_date', ''), to_char(now() at time zone 'Asia/Dubai', 'YYYY-MM-DD')),
      'category', coalesce(nullif(d->>'category', ''), 'أخرى'), 'group_name', nullif(d->>'group_name', ''), 'kind', coalesce(nullif(d->>'kind', ''), 'opex'),
      'description', d->>'description', 'amount', (d->>'amount')::numeric, 'supplier_id', v_sup,
      'payment_method', coalesce(nullif(d->>'payment_method', ''), 'cash'), 'due_date', nullif(d->>'due_date', ''),
      'reference', d->>'reference', 'notes', concat_ws(' · ', nullif(d->>'notes', ''), 'Entered by Hania (owner approved)'),
      'meta', jsonb_build_object('source', 'hania'));
    v_id := public.record_expense(v_exp, coalesce((d->>'deposit')::numeric, 0), coalesce(nullif(d->>'deposit_method', ''), 'cash'));
    return 'expense recorded: ' || (d->>'amount') || ' AED' || coalesce(' · ' || (d->>'supplier_name'), '');
  elsif k = 'supplier_item' then
    v_sup := public._ai_find_supplier(d->>'supplier_name', d->>'supplier_kind');
    if v_sup is null then raise exception 'supplier name is missing'; end if;
    if coalesce(trim(d->>'name'), '') = '' then raise exception 'item name is missing'; end if;
    insert into supplier_items (supplier_id, name, unit, price, notes, active)
    values (v_sup, trim(d->>'name'), nullif(d->>'unit', ''), nullif(d->>'price', '')::numeric, coalesce(d->>'notes', ''), true);
    return 'supplier price added: ' || (d->>'name') || coalesce(' = ' || (d->>'price') || ' AED', '');
  end if;
  raise exception 'unknown CRM entry kind %', k;
end $$;
revoke all on function public._ai_exec_crm_write(jsonb), public._ai_find_supplier(text, text) from public, anon, authenticated;

-- 5) Approving a "crm_write" performs it at once (one time), and tells Hania's chat what was written.
create or replace function public.ai_decide_approval(p_id uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare ap ai_approvals; res text;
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
  if ap.action = 'crm_write' then
    if p_decision = 'approved' then
      if public.ai_kill_switch() then raise exception 'AI emergency stop is on'; end if;
      res := public._ai_exec_crm_write(ap.content);
      update ai_approvals set status = 'consumed', consumed_at = now() where id = p_id;
      insert into ai_messages (agent_id, role, body, job_id) values (ap.agent_id, 'agent', '✓ ' || res, ap.job_id);
    else
      insert into ai_messages (agent_id, role, body, job_id)
      values (ap.agent_id, 'system', 'Not entered (' || p_decision || '): ' || coalesce(p_note, ''), ap.job_id);
    end if;
  end if;
end $$;
