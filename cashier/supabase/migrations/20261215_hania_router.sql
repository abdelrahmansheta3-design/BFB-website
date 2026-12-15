-- Hania is the owner's single interface: when an agent finishes a task that Hania assigned,
-- copy its result (or failure) into Hania's chat so the owner reads everything in one place.
create or replace function public._ai_relay_to_manager() returns trigger
language plpgsql security definer set search_path = public as $$
declare parent_agent text; who text;
begin
  if new.agent_id = 'manager' or new.role not in ('agent', 'system') or new.job_id is null then return new; end if;
  select p.agent_id into parent_agent from ai_jobs c join ai_jobs p on p.id = c.parent_job_id where c.id = new.job_id;
  if parent_agent is distinct from 'manager' then return new; end if;
  select name into who from ai_agents where id = new.agent_id;
  insert into ai_messages (agent_id, role, body, job_id)
  values ('manager', new.role, coalesce(who, new.agent_id) || ': ' || new.body, new.job_id);
  return new;
end $$;
revoke all on function public._ai_relay_to_manager() from public, anon, authenticated;
drop trigger if exists ai_relay_to_manager on public.ai_messages;
create trigger ai_relay_to_manager after insert on public.ai_messages
  for each row execute function public._ai_relay_to_manager();

-- The separate orchestrator agent (Nour) is folded into Hania.
update public.ai_agents set enabled = false, paused = true where id = 'orchestrator';
