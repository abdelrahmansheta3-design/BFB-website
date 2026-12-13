const { run, out } = require('/tmp/build/harness.js');
const kind = process.argv[3];
const job = { contract:'bfb.ai.v1', type:'job.dispatch', job_id:'11111111-2222-3333-4444-555555555555', trace_id:'t1', test_mode:true,
  agent:{ id: kind==='m'?'orchestrator':'quotation_analysis', model:'anthropic/claude-haiku-5.5', limits:{daily_budget_usd:1}},
  input:{ message: process.argv[4] }, callback_url:'https://x/jobs/1/events', subtask_url:'https://x/jobs/1/subtasks' };
(async () => {
  out['Verify signature'] = [{ json: { valid: true, job } }];
  let r = await run('Skip duplicates', []); console.log('dedup1', r.length);
  r = await run('Skip duplicates', []); console.log('dedup2 (should be 0)', r.length);
  console.log('started', JSON.parse((await run('Started: build', []))[0].json.raw).type);
  if (kind === 'm') {
    out['Plan (OpenRouter)'] = [{ json: { model:'m', usage:{prompt_tokens:10,completion_tokens:5,cost:0.001}, choices:[{message:{content:'```json\n{"intent":"x","language":"ar-EG","subtasks":[{"step_id":"1","agent_id":"email_copywriter","message":"write"},{"step_id":"2","agent_id":"lead_generation","message":"find"}],"summary_for_user":"تمام","missing_info":[]}\n```'}}]}}];
    const p = await run('Parse plan', out['Plan (OpenRouter)']); console.log('parse', p[0].json.has_subtasks, p[0].json.subtasks.length);
    const s = await run('Split sub-tasks', p); console.log('split', s.map(x=>x.json.raw));
    out['Open sub-task: send'] = [{ json: { job_id:'j2', trace_id:'t1', duplicate:false } }, { json: { contract:'bfb.ai.v1', error:{code:'agent_disabled', message:'off'} } }];
    const f = await run('Final: build', []); console.log(JSON.stringify(JSON.parse(f[0].json.raw), null, 1));
    // failure path
    out['Plan (OpenRouter)'] = [{ json: { error: { message: 'boom' } } }]; delete out['Open sub-task: send'];
    await run('Parse plan', out['Plan (OpenRouter)']); console.log(JSON.parse((await run('Final: build', []))[0].json.raw).type);
  } else {
    out['Extract details (AI)'] = [{ json: { model:'m', usage:{prompt_tokens:20,completion_tokens:30,cost:0.0004}, choices:[{message:{content:'{"action":"quote_comparison","input":{"quotes":[{"supplier":"Al Ain Eggs","product":"eggs","unit":"tray","unit_price_aed":12,"quantity":30},{"supplier":"Kibsons","product":"eggs","unit":"tray","unit_price_aed":11,"quantity":30,"delivery_fee_aed":25}]}}'}}]}}];
    const v = await run('Validate & Normalize Job', []); console.log('valid', v[0].json.valid, v[0].json.should_call_ai, v[0].json.job && v[0].json.job.action);
    out['OpenRouter (conditional)'] = [{ json: { model:'m', usage:{prompt_tokens:5,completion_tokens:5,cost:0.0002}, choices:[{message:{content:'{"notes":"Kibsons cheaper"}'}}]}}];
    const b = await run('Build Contract Response', v); console.log('status', b[0].json.status);
    const f = await run('Final: build', b); console.log(JSON.stringify(JSON.parse(f[0].json.raw), null, 1).slice(0, 2500));
  }
})().catch(e => { console.error('ERR', e); process.exit(1); });
