-- The live project's service_role has no default DML grants, so the ai-gateway
-- (service_role client) could not read the job it had just created.
grant select, insert, update on public.ai_agents, public.ai_jobs, public.ai_job_events, public.ai_approvals, public.ai_messages to service_role;
-- Read-only access for Hania's tools.
grant select on public.settings, public.orders, public.order_items, public.dues, public.materials, public.customers, public.leads to service_role;
