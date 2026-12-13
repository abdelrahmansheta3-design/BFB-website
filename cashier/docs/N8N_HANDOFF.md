# n8n handoff — GPT / Manus / Gemini workflows (2026-12-13)

State: 3 workflows rebuilt for **n8n Cloud** (sheta.app.n8n.cloud) on the template pattern
(🔑 Secret node + Crypto nodes or `crypto` in Code, no `$env`, no `fs`, OpenRouter via Header Auth credential).
All tested locally with mocks (tools/*.js). NOT yet imported into n8n.

| File (cashier/docs/n8n/) | Source | Webhook path | CRM agents |
| --- | --- | --- | --- |
| bfb-v1-procurement.json | Manus core logic, wrapped in bfb.ai.v1 | /webhook/bfb-v1-procurement | Tarek (quotation_analysis), Mariam (supplier_research), Youssef (supplier_discovery), Dina (procurement) |
| bfb-v1-manager.json | Gemini plan, rebuilt | /webhook/bfb-v1-manager | Nour (orchestrator, new row, disabled) |
| bfb-v1-sales.json | GPT state machine, ported | /webhook/bfb-v1-sales | Salma (developer_research), Karim (lead_generation), Omar, Hana. Keep Layla/Yara on bfb-v1-agent |

Sales port notes: config node `🔑 Sales config` holds AI_SHARED_SECRET + gateway URL (Apollo/Instantly keys empty);
static-data dedup instead of fs locks; test mode runs real AI for research/writer/QC, fixtures for Apollo/Instantly/outreach.
Unverified: that n8n Cloud allows `require('crypto')` in Code nodes (sales file uses it; manager/procurement don't).

## Remaining steps
1. Import each JSON in n8n (Import from File). Paste AI_SHARED_SECRET into the 🔑 node (copy from the template workflow).
2. In every OpenRouter node pick the existing OpenRouter Header Auth credential.
3. Publish; copy each Production URL.
4. Set `ai_agents.workflow_url` (+ enabled) for the agents above — from CRM Settings or SQL (Supabase hpltmrmpjxndassbwudx).
5. Test one job per workflow from the CRM AI Workspace (test mode stays on).
