# BFB AI Operating System — master implementation plan

Source of truth for the AI OS inside the BFB CRM (`cashier/`). New requirements are added here; approved ones are never removed,
only moved between phases. Independent engineering assessment (Arabic):
https://claude.ai/artifact/Jrh2YGpMaX8CLpS5j4aqAt · Integration contract: [AI_OS_CONTRACT.md](AI_OS_CONTRACT.md).

## 1. Business context (short)
BFB sells premium individual breakfast boxes to Dubai real-estate developers for broker briefings: delivered 30 minutes before,
developer-branded sleeve, QR to a 30-second project video. Target buyers: marketing, events, broker-relations and channel-sales
leaders at roughly 50 developers. As of 2026-12-13 the CRM has 1 user, 0 orders, 0 customers, 0 leads.

## 2. Architecture decisions (and why)
| Decision | Reason |
| --- | --- |
| CRM (Supabase) is the single source of truth; Google Sheets is a one-way view | two-way sync is the main source of duplicates and conflicts |
| One gateway Edge Function, HMAC signed both ways | no service-role key in n8n; one place to validate |
| Status of an agent is computed from job records, never stored | no fake or stale "working" indicators |
| Polling (4 s while a task is open, 30 s otherwise) instead of WebSockets | one user; simplest reliable option |
| 17 roles in the registry, 4 real workers (manager, sales research, email writer, procurement research) + outreach events | per-role monitoring without 17 workflows |
| Approvals enforced by `ai_consume_approval` (one-time, server side) | buttons alone are not enforcement; retries cannot resend |
| Test mode on by default + emergency stop | nothing external happens by accident |
| Deterministic QC rules first (word count, no prices, required fields, arithmetic); one model pass for tone, max 2 revisions | cheaper and predictable; no endless loops |

## 3. Phases and status
Legend: ✅ done and tested · 🧪 done, awaiting credentials or third-party workflows · ⏳ not started

### Phase 1 — foundations (this branch: `claude/ai-os-phase1`)
| Item | Status |
| --- | --- |
| Contract v1 (endpoints, schemas, events, statuses, auth, errors) | ✅ |
| Agent registry with 17 roles, all Not Configured | ✅ |
| Jobs, events, approvals, conversations tables + RLS + RPCs | ✅ live on Supabase (2026-12-13) |
| Gateway Edge Function (create, dispatch, events, consume, health, mock) | ✅ deployed; secrets set; n8n round trip verified with Layla (2026-12-13) |
| Hania (built-in manager, read-only CRM tools via OpenRouter) | ✅ live |
| 5 text agents on the shared n8n template (Layla, Yara, Rana, Adam, Tarek) | ✅ live, test mode |
| AI Workspace page: chat per agent, status, tasks, timeline, approvals, settings, emergency stop | ✅ tested in demo mode (desktop + mobile) |
| Budget/limit enforcement (tasks/day, $/day), retries limit, audit log | ✅ |

### Phase 2 — outputs & orchestration (2026-12-13)
| Item | Status |
| --- | --- |
| `ai_records` table + `records` in events (contract v1.1) + leads auto-added to CRM leads (dedup by email) | ✅ tested (PGlite) |
| Sub-tasks: `POST /jobs/{id}/subtasks`, depth/limit/kill-switch checks, same trace | ✅ tested |
| Outputs tab per agent (leads, emails, sends, replies, suppliers, quotes, comparisons…), related tasks in the timeline | ✅ tested in demo mode |
| Mocks: `mock://sales`, `mock://procurement`, `mock://manager` | ✅ |
| Still to do: Approval Center page with history and filters, cost dashboard by department, trace search | ⏳ |

### Phase 3 — leads
Apply the existing pipeline schema in `schema.sql` (lead_contacts, lead_stage_history, webhook_queue, extra lead columns) ·
new fields (LinkedIn, Apollo ID, verification, score, research sources) · unique keys on normalised email / LinkedIn / Apollo ID ·
lead table with filters and CSV/Excel export · Lead Generation KPIs · Google Sheets one-way sync (map real columns first;
A–G untouched; Lead ID column appended). ⏳ Needs: sheet access, Apollo plan with API.

### Phase 4 — sales workflows
Email drafts with version history (AI vs human), QC results, approval → Instantly enrolment, verified sent/bounce/reply/unsubscribe
events, suppression list, follow-up stop rules. ⏳ Needs: GPT workflows on contract v1, Instantly account, separate sending domain.

### Phase 5 — procurement
Purchase requests, supplier comparison with normalised unit prices and price-type labels (published / quoted / estimated / unavailable),
RFQ and draft PO documents. ⏳ Needs: Meta AI workflows on contract v1.

### Phase 6 — manager, dashboard, costs
Gemini router on contract v1, executive dashboard (workforce, sales, procurement, cost by agent/department/task, budget left),
security review, end-to-end tests. ⏳

### Phase 7 — marketing & operations agents, performance, production readiness. ⏳

## 3b. Who builds what (owner decision, 2026-12-13)
| Builder | Scope | Delivers | Connects to the CRM through |
| --- | --- | --- | --- |
| GPT | Sales: Apollo, research, email writing, QC, Instantly v2, 8:00 Dubai daily run, Google Sheet | n8n workflows, prompts, docs | the shared template; leads/emails/sends as `records`; sends only after `approval_consume_url` says ok |
| Manus | Procurement: suppliers, quotes (PDF/Excel/image), normalisation, RFQ, PO data | n8n workflows, prompts, docs | the shared template; suppliers/quotes/comparisons as `records`; supplier messages need approval |
| Gemini | AI Manager orchestration | n8n workflows, routing logic | `subtask_url` to assign agents; Hania stays the chat front door in the CRM |
| Claude Code | CRM, database, gateway, AI Workspace, outputs, approvals, costs, integration and testing | this repo | — |

Integration rule for every delivered workflow: start from `docs/n8n/bfb-agent-template.json`, keep the signature check and the
signed callbacks, replace only the AGENT WORK part, report real results as `records`, never send without a consumed approval.
Each delivery gets a technical review here before it is connected.

Open integration risks: (1) Google Sheet must have one writer (recommend CRM → Sheet); (2) Hania vs Gemini manager overlap —
Hania remains the chat, Gemini's workflow plugs in as the router; (3) workflows must report `email_sent` only on a verified event.

## 4. Database (Phase 1)
`ai_agents` (registry & config) · `ai_jobs` (one row per task; trace_id, parent_job_id, status, usage, cost, test_mode) ·
`ai_job_events` (timeline; unique `event_id`) · `ai_approvals` (exact content, decision, one-time `consumed_at`) ·
`ai_messages` (conversation per agent). Read: owner/manager via RLS. Write: only through `ai_*` functions.
Migration: `supabase/migrations/20261213_ai_os_phase1.sql` (also appended to `schema.sql`; `setup.sql` regenerated).

## 5. Configuration
1. Apply the migration (Supabase SQL editor or `apply_migration`).
2. Deploy `ai-gateway` with **verify JWT off** (n8n calls it with HMAC, the function checks JWT itself for CRM routes), including `_shared/ai-contract.js`.
3. Set secret `AI_SHARED_SECRET` (long random string) in Supabase and in n8n.
4. In AI Workspace → agent → Settings: paste the n8n webhook URL, model, budgets; tick Enabled. `mock://echo` = test without n8n.
5. Keep `ai_test_mode` true until each workflow passes its tests; turning it off is a settings change the owner makes explicitly.

## 6. Deployment of the CRM page
Build `cd cashier && npx vite build --base=./` and copy `dist/` to `gh-pages:/admin/` — **only after the owner approves**,
and only after the migration is live (otherwise the page shows a clear "tables missing" message; other pages are unaffected).

## 7. Rollback
- Frontend: redeploy the previous `dist` from branch `claude/admin-orders`.
- Database (removes only AI data):
  ```sql
  drop table if exists ai_messages, ai_approvals, ai_job_events, ai_jobs, ai_agents cascade;
  drop function if exists ai_create_job, ai_set_agent, ai_set_kill_switch, ai_decide_approval, ai_cancel_job, ai_retry_job,
    ai_apply_event, ai_consume_approval, ai_kill_switch, ai_test_mode, _ai_audit;
  ```
- Phase 2 only: `drop table if exists ai_records; drop function if exists ai_apply_records, ai_create_child_job, _ai_new_job;`
  then re-run the Phase 1 `ai_create_job` and `ai_set_agent` definitions.
- Gateway: delete the `ai-gateway` function.

## 8. Testing
`cd cashier && npm test` — 59 tests: contract rules, HMAC, agent status, and the real migration on in-memory Postgres
(access control, idempotency, transitions, cost null vs 0, cancel/retry, budgets, emergency stop, one-time approvals,
test-mode execution flag). UI checked in demo mode on 1400×900 (Arabic) and 390×844 (English).
Not yet tested: the gateway on Supabase (not deployed), real n8n calls, Google Sheets, Apollo, Instantly.

## 9. Known limitations
- Existing app warning: `App.jsx` calls `useLang()` after an early return (React hooks order warning, pre-existing).
- Demo mode cannot retry (needs the gateway) and runs only the mock workflow.
- Monthly budget is shown but only the daily budget blocks new jobs in Phase 1.
- Pipeline schema for leads is in `schema.sql` but not on the live database (Phase 3).
