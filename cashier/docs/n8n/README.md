# n8n agent template (bfb.ai.v1)

`bfb-agent-template.json` — import in n8n (Workflows → Import from file). One copy per agent (or per consolidated worker).

What it already does: verifies the CRM's HMAC signature and 5-minute timestamp, answers 200 at once (401 if unsigned),
sends `job.started`, runs one OpenRouter call with the model chosen in the CRM (`agent.model`), then sends
`job.completed` (with tokens and real cost) or `job.failed`. All callbacks are signed.

Set up:
1. The secret: paste AI_SHARED_SECRET once, in the node "🔑 Secret (paste AI_SHARED_SECRET here)". All 4 Crypto nodes read it from there.
   (It will appear in n8n execution logs of that node; turn off saving successful executions in workflow settings if you prefer.)
2. OpenRouter: create a Header Auth credential (name `Authorization`, value `Bearer <key>`) and select it on the AGENT WORK node.
3. Change the Webhook path per agent (e.g. `bfb-v1-sales`), activate the workflow, copy the **Production URL**
   into CRM → مساحة AI → agent → الإعدادات.
4. Replace the AGENT WORK node with the agent's real steps. Before any external action: send `approval.requested`,
   then call `approval_consume_url` (signed, body `{"job_id": ...}`) and act only if `execute_for_real` is true.

Status: generated to match the contract; **not yet run inside n8n** (no n8n access from the build environment).
