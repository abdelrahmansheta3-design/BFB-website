// Same 17 roles as the SQL seed (migrations/20261213_ai_os_phase1.sql). Used only by demo mode (no Supabase).
export const AI_AGENT_SEED = [
{
"id": "manager",
"name": "Hania",
"department": "management",
"title": "AI General Manager",
"description": "Understands requests, assigns them to specialist agents, summarises results from real records.",
"worker": "manager",
"approval_actions": [],
"sort": 10
},
{
"id": "lead_generation",
"name": "Karim",
"department": "sales",
"title": "Lead Generation Agent",
"description": "Finds decision-makers at Dubai real-estate developers (Apollo). Never invents contact data.",
"worker": "sales_research",
"approval_actions": [
"paid_bulk_enrichment"
],
"sort": 20
},
{
"id": "developer_research",
"name": "Salma",
"department": "sales",
"title": "Developer Research Agent",
"description": "Researches launches, broker briefings and announcements, with source URLs and dates.",
"worker": "sales_research",
"approval_actions": [],
"sort": 21
},
{
"id": "email_copywriter",
"name": "Layla",
"department": "sales",
"title": "Email Copywriter Agent",
"description": "Writes personalised cold emails under 90 words in the approved BFB tone.",
"worker": "email_writer",
"approval_actions": [],
"sort": 22
},
{
"id": "email_outreach",
"name": "Omar",
"department": "sales",
"title": "Email Outreach Agent",
"description": "Enrols approved contacts in Instantly campaigns; marks Sent only on a verified event.",
"worker": "outreach_events",
"approval_actions": [
"send_sales_email",
"enrol_campaign"
],
"sort": 23
},
{
"id": "followup_response",
"name": "Hana",
"department": "sales",
"title": "Follow-up & Response Agent",
"description": "Tracks replies, bounces and unsubscribes; stops follow-ups when needed.",
"worker": "outreach_events",
"approval_actions": [
"send_sales_email"
],
"sort": 24
},
{
"id": "supplier_discovery",
"name": "Youssef",
"department": "procurement",
"title": "Supplier Discovery Agent",
"description": "Finds suppliers for a purchasing request.",
"worker": "procurement_research",
"approval_actions": [],
"sort": 30
},
{
"id": "supplier_research",
"name": "Mariam",
"department": "procurement",
"title": "Supplier Research Agent",
"description": "Checks supplier details, certifications and reliability evidence.",
"worker": "procurement_research",
"approval_actions": [],
"sort": 31
},
{
"id": "quotation_analysis",
"name": "Tarek",
"department": "procurement",
"title": "Quotation Analysis Agent",
"description": "Normalises prices per kg / litre / piece and compares like with like.",
"worker": "procurement_research",
"approval_actions": [],
"sort": 32
},
{
"id": "procurement",
"name": "Dina",
"department": "procurement",
"title": "Procurement Agent",
"description": "Prepares RFQs and draft purchase orders. No commitment without approval.",
"worker": "procurement_research",
"approval_actions": [
"send_supplier_message",
"commit_po"
],
"sort": 33
},
{
"id": "marketing_strategy",
"name": "Rana",
"department": "marketing",
"title": "Marketing Strategy Agent",
"description": "Future: campaign planning against the approved marketing plan.",
"worker": null,
"approval_actions": [
"publish_content"
],
"sort": 40
},
{
"id": "content_creation",
"name": "Adam",
"department": "marketing",
"title": "Content Creation Agent",
"description": "Future: drafts posts and scripts.",
"worker": null,
"approval_actions": [
"publish_content"
],
"sort": 41
},
{
"id": "campaign_analysis",
"name": "Farah",
"department": "marketing",
"title": "Campaign Analysis Agent",
"description": "Future: reads campaign results.",
"worker": null,
"approval_actions": [],
"sort": 42
},
{
"id": "operations",
"name": "Ali",
"department": "operations",
"title": "Operations Agent",
"description": "Future: daily operations summary from CRM records.",
"worker": null,
"approval_actions": [],
"sort": 50
},
{
"id": "production_planning",
"name": "Mona",
"department": "operations",
"title": "Production Planning Agent",
"description": "Future: prep lists from confirmed orders.",
"worker": null,
"approval_actions": [],
"sort": 51
},
{
"id": "delivery_coordination",
"name": "Hassan",
"department": "operations",
"title": "Delivery Coordination Agent",
"description": "Future: delivery schedule from orders.",
"worker": null,
"approval_actions": [],
"sort": 52
},
{
"id": "quality_control",
"name": "Yara",
"department": "quality",
"title": "Quality Control Agent",
"description": "Reviews other agents' outputs. Rule checks are deterministic; tone is checked once per email.",
"worker": "email_writer",
"approval_actions": [],
"sort": 60
}
];
