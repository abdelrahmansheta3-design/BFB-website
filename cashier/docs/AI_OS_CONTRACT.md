# BFB AI OS — Integration contract `bfb.ai.v1`

**Owner:** Claude Code (CRM side). GPT (sales workflows), Meta AI (procurement workflows) and Gemini (manager/router)
must follow this file exactly. Changes need a new version string; v1 stays supported.
Code that enforces it: `supabase/functions/_shared/ai-contract.js` (shared rules), `supabase/functions/ai-gateway/index.ts`
(HTTP), `public.ai_apply_event` / `public.ai_consume_approval` (database, the final authority).

## 1. Endpoints

Base: `https://<project-ref>.supabase.co/functions/v1/ai-gateway`

| Method | Path | Caller | Auth |
| --- | --- | --- | --- |
| POST | `/jobs` | CRM user | Supabase JWT (owner/manager, approved device) |
| POST | `/jobs/{job_id}/dispatch` | CRM user | Supabase JWT (owner/manager) — dispatches a queued job (after retry) |
| POST | `/jobs/{job_id}/events` | n8n | HMAC (below) |
| POST | `/approvals/{approval_id}/consume` | n8n | HMAC (below) |
| GET | `/health` | anyone | none; returns no secrets |

The old names map like this: `POST /api/ai/jobs` → `/jobs`; `POST /api/ai/jobs/:job_id/events` → `/jobs/{job_id}/events`.
The n8n webhook URL of each agent (e.g. `/webhook/bfb-v1-sales`) is stored per agent in `ai_agents.workflow_url`
and edited from **AI Workspace → agent → Settings**. Several agents may share one workflow URL (consolidated workers);
the workflow routes on `agent.id`.

## 2. Authentication (server to server, both directions)

Shared secret `AI_SHARED_SECRET` — stored as a Supabase Edge Function secret and as an n8n credential. Never in the frontend.

```
x-bfb-timestamp: <unix seconds>
x-bfb-signature: hex( HMAC_SHA256( secret, "<timestamp>.<raw request body>" ) )
```

Rejected when the timestamp is more than 300 s away from server time, or the signature does not match.
The CRM signs its dispatch to n8n the same way, so n8n must verify it before doing anything.

## 3. CRM → n8n: dispatch

```json
{
  "contract": "bfb.ai.v1", "type": "job.dispatch",
  "job_id": "uuid", "trace_id": "uuid", "parent_job_id": "uuid|null",
  "agent": { "id": "lead_generation", "name": "Karim", "department": "sales", "title": "...", "model": "anthropic/...",
             "instructions": "...", "limits": { "daily_budget_usd": 1, "max_retries": 2 },
             "approval_actions": ["paid_bulk_enrichment"], "external_comm": false },
  "input": { "message": "Find 20 marketing directors ...", "instructions": "..." },
  "test_mode": true, "retry_count": 0,
  "callback_url": ".../ai-gateway/jobs/<job_id>/events",
  "approval_consume_url": ".../ai-gateway/approvals/{approval_id}/consume"
}
```
Header `Idempotency-Key: <job_id>`: n8n must ignore a second dispatch with the same key.
Answer HTTP 2xx within 15 s (do the work asynchronously). Non-2xx or timeout marks the job `failed`.

## 4. n8n → CRM: events

```json
{
  "contract": "bfb.ai.v1",
  "event_id": "unique-per-event (8-120 chars)",
  "type": "job.started | job.progress | job.log | approval.requested | approval.resolved | job.completed | job.failed | job.cancelled",
  "message": "short human summary (no chain-of-thought)",
  "progress": 0-100,
  "summary": "final answer shown in the chat (on job.completed)",
  "output": { "any": "structured result" },
  "sources": [{ "url": "https://...", "title": "...", "published_at": "2026-12-01" }],
  "artifacts": [{ "name": "comparison.xlsx", "url": "https://...", "mime": "..." }],
  "usage": { "model": "anthropic/...", "input_tokens": 1200, "output_tokens": 150, "cost_usd": 0.0042, "estimated_cost_usd": null },
  "error": { "code": "rate_limited", "message": "..." },
  "approval": { "action": "send_sales_email", "target": "Samana", "recipients": ["name@dev.ae"],
                "content": { "subject": "...", "body": "..." }, "supporting": {}, "estimated_cost_usd": null, "purpose": "..." }
}
```

Rules:
- `event_id` is the idempotency key. A resent event returns `{"ok":true,"duplicate":true}` and changes nothing.
- Unknown cost = `null` (never 0). `usage` values add up across events of the same job.
- `error.code` is required on `job.failed`. `approval.content` (the exact text to approve) is required on `approval.requested`.
- Sources must be `http(s)` links. Never invent sources, contacts or projects.

Responses: `200 {ok, status, approval_id?}` · `401` bad signature · `404 unknown_job` · `409 invalid_transition:<from>-><to>` ·
`422 invalid_event` (with a list of problems) · `503 secret_not_configured`. Errors are `{ "contract", "error": { "code", "message", "details" } }`.

## 5. Status machine

| From | Allowed to |
| --- | --- |
| queued | dispatched, running, failed, cancelled |
| dispatched | running, awaiting_approval, succeeded, failed, cancelled |
| running | awaiting_approval, succeeded, failed, cancelled |
| awaiting_approval | running, succeeded, failed, cancelled |
| cancel_requested | cancelled, failed, succeeded |
| succeeded / failed / cancelled | — (final) |

Event → status: `job.dispatched`→dispatched, `job.started`→running, `approval.requested`→awaiting_approval,
`approval.resolved`→running, `job.completed`→succeeded, `job.failed`→failed, `job.cancelled`→cancelled; progress/log keep the status.

Cancelling from the CRM: a queued job is cancelled at once; any other job becomes `cancel_requested`
and is only `cancelled` when n8n sends `job.cancelled`. Retry creates a **new** job (same trace, `parent_job_id` = failed job).

## 6. External actions need a one-time approval (enforced on the server)

Before sending an email, messaging a supplier, enrolling a contact in a live campaign, a paid bulk enrichment over limits,
publishing content or committing a PO, the workflow must:

1. send `approval.requested` with the exact content → the CRM shows it in the approval list;
2. wait until the owner decides (poll is not needed: n8n can wait on its own webhook, or re-check later);
3. call `POST /approvals/{id}/consume` with body `{"job_id": "..."}` (HMAC signed).

`consume` returns `{"ok":true,"test_mode":true|false,"execute_for_real":false|true}` **once**. Any second call returns
`already_consumed`. It refuses when the approval is not `approved`, the job is cancelled, the emergency stop is on,
or the agent's `external_comm` permission is off. **If `execute_for_real` is false, the workflow must not perform the real action**
(test mode). This is how retries can never resend an email or duplicate a purchase order.

## 7. Test mode and emergency stop
- `settings.data.ai_test_mode` (default **true**) is copied onto every job as `test_mode`.
- `settings.data.ai_kill_switch` blocks new jobs, retries and every `consume`. Owner or manager can switch it on; only the owner can switch it off.
- `workflow_url = mock://echo` runs a built-in test double inside the gateway: no network, no cost, marked `source = mock`.
