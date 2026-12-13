import json, uuid, copy, sys
src, dst = sys.argv[1], sys.argv[2]
w = json.load(open(src))
U = lambda: str(uuid.uuid4())
N = {n['name']: n for n in w['nodes']}
CFG = "🔑 Sales config"
REF = f"$('{CFG}').first().json"
def envsub(s): 
    for k in ['AI_SHARED_SECRET','BFB_CRM_GATEWAY','BFB_IDEMPOTENCY_DIR','OPENROUTER_API_KEY','APOLLO_API_KEY','INSTANTLY_API_KEY','INSTANTLY_CAMPAIGN_ID','BFB_ALLOW_APOLLO_ENRICHMENT','BFB_ALLOW_LIVE_OUTREACH']:
        s = s.replace(f"$env.{k}", f"{REF}.{k}")
    return s.replace("env[k]=$env[k]", f"env[k]={REF}[k]")
# 1) Verify: no fs, staticData dedup
v = N['Verify HMAC and deduplicate']['parameters']
c = envsub(v['jsCode'])
c = c.replace("const fs=require('fs');", "")
c = c.replace(f"const dir={REF}.BFB_IDEMPOTENCY_DIR;", "")
c = c.replace("if(!secret||!base||!dir)", "if(!secret||!base||secret==='PASTE_YOUR_AI_SHARED_SECRET_HERE')")
old = c[c.index("fs.mkdirSync"):c.index("return [{json:{status:202")]
c = c.replace(old, "const st=$getWorkflowStaticData('global');st.seen=st.seen||{};const now=Date.now();for(const k of Object.keys(st.seen))if(now-st.seen[k]>7*864e5)delete st.seen[k];if(st.seen[j.job_id])return [{json:{status:200,accepted:false,reply:{ok:true,duplicate:true}}}];st.seen[j.job_id]=now;\n ")
assert 'fs.' not in c and '$env' not in c
v['jsCode'] = c
# 2) state machine: env from config; AI-only steps run for real in test mode (no outside contact); message fallback
for nm in ['Initialize CRM job', 'Next step', 'Initialize test fixture']:
    p = N[nm]['parameters']; c = envsub(p['jsCode'])
    c = c.replace("if(test){let f", "if(test&&!['research','writer','qc'].includes(s.action)){let f")
    c = c.replace("company:clip(l.company||l.Developer,180)", "company:clip(l.company||l.Developer||i.message,180)")
    c = c.replace("if(s.action==='writer'){s.lead=lead();if(!validEmail(s.lead.email)||!s.lead.company)return fail('missing_input','Valid business email and company required')",
                  "if(s.action==='writer'){s.lead=lead();if(!s.lead.company)return fail('missing_input','Company or request text required')")
    assert '$env' not in c, nm
    p['jsCode'] = c
# 3) HTTP: OpenRouter via credential, others by expression without $env for openrouter
h = N['Provider or CRM HTTP']
hp = h['parameters']
hp['jsonHeaders'] = envsub(hp['jsonHeaders']).replace(
    f"'Authorization':'Bearer '+($json.request.kind === 'openrouter'?{REF}.OPENROUTER_API_KEY:{REF}.INSTANTLY_API_KEY)",
    f"'Authorization':'Bearer '+{REF}.INSTANTLY_API_KEY")
assert '$env' not in hp['jsonHeaders'] and 'OPENROUTER' not in hp['jsonHeaders']
orn = copy.deepcopy(h); orn['id'] = U(); orn['name'] = 'OpenRouter HTTP'
orn['position'] = [h['position'][0], h['position'][1] + 200]
orn['parameters']['jsonHeaders'] = "={{ JSON.stringify({'Content-Type':'application/json'}) }}"
orn['parameters']['authentication'] = 'genericCredentialType'; orn['parameters']['genericAuthType'] = 'httpHeaderAuth'
orn['notes'] = 'Credential: the same OpenRouter Header Auth as the agent template.'
ifo = {"id": U(), "name": "OpenRouter call?", "type": "n8n-nodes-base.if", "typeVersion": 1,
       "position": [h['position'][0] - 200, h['position'][1] + 100],
       "parameters": {"conditions": {"string": [{"value1": "={{ $json.request.kind }}", "value2": "openrouter"}]}}}
# 4) config node after webhook
cfg = {"id": U(), "name": CFG, "type": "n8n-nodes-base.set", "typeVersion": 3.4,
       "position": [N['CRM Dispatch']['position'][0] + 100, N['CRM Dispatch']['position'][1] + 220],
       "parameters": {"mode": "manual", "includeOtherFields": True, "options": {}, "assignments": {"assignments": [
           {"id": U(), "name": k, "value": val, "type": "string"} for k, val in [
               ("AI_SHARED_SECRET", "PASTE_YOUR_AI_SHARED_SECRET_HERE"),
               ("BFB_CRM_GATEWAY", "https://hpltmrmpjxndassbwudx.supabase.co/functions/v1/ai-gateway"),
               ("OPENROUTER_API_KEY", "via-n8n-credential"),
               ("APOLLO_API_KEY", ""), ("INSTANTLY_API_KEY", ""), ("INSTANTLY_CAMPAIGN_ID", ""),
               ("BFB_ALLOW_APOLLO_ENRICHMENT", "false"), ("BFB_ALLOW_LIVE_OUTREACH", "false")]]}},
       "notes": "Same AI_SHARED_SECRET as Supabase. Apollo/Instantly keys stay empty until those agents go live."}
w['nodes'] += [cfg, orn, ifo]
C = w['connections']
C['CRM Dispatch'] = {"main": [[{"node": CFG, "type": "main", "index": 0}]]}
C[CFG] = {"main": [[{"node": 'Verify HMAC and deduplicate', "type": "main", "index": 0}]]}
C['Wait for approval?']['main'][1] = [{"node": "OpenRouter call?", "type": "main", "index": 0}]
C['OpenRouter call?'] = {"main": [[{"node": "OpenRouter HTTP", "type": "main", "index": 0}], [{"node": "Provider or CRM HTTP", "type": "main", "index": 0}]]}
C['OpenRouter HTTP'] = {"main": [[{"node": "Collect HTTP response", "type": "main", "index": 0}]]}
for n in w['nodes']:
    if n['type'].endswith('stickyNote'):
        n['parameters']['content'] = "## BFB Sales — bfb.ai.v1 (n8n Cloud port)\nGPT's state machine. Ported by Claude: config node instead of $env, workflow static data instead of fs locks, OpenRouter via n8n credential. Test mode: research/writer/QC use real AI (no outside contact); Apollo/Instantly/outreach stay synthetic. Live outreach OFF."
w['name'] = "BFB Sales (bfb.ai.v1) — GPT logic, n8n Cloud port"
w.setdefault('settings', {})['timezone'] = 'Asia/Dubai'
w.pop('id', None); w['active'] = False
json.dump(w, open(dst, 'w'), ensure_ascii=False, indent=2); print('ok')
