const fs=require('fs'),crypto=require('crypto');
const w=JSON.parse(fs.readFileSync('/tmp/out/bfb-v1-sales.json'));const N=Object.fromEntries(w.nodes.map(n=>[n.name,n]));
const AF=Object.getPrototypeOf(async function(){}).constructor;
const base='https://hpltmrmpjxndassbwudx.supabase.co/functions/v1/ai-gateway', secret='s3cr3t';
const cfg={AI_SHARED_SECRET:secret,BFB_CRM_GATEWAY:base,OPENROUTER_API_KEY:'via-n8n-credential',BFB_ALLOW_APOLLO_ENRICHMENT:'false'};
const st={};const out={};
const $=n=>{if(n==='🔑 Sales config')return{first:()=>({json:cfg})};return{first:()=>out[n][0],item:out[n][0]}};
const run=(nm,items,ctx={})=>{out[nm]=null;const r=new AF('$','$input','$json','$getWorkflowStaticData','require',N[nm].parameters.jsCode).call(ctx,$,{first:()=>items[0],all:()=>items},items[0]?.json,()=>st,require);return r.then(x=>(out[nm]=x,x));};
(async()=>{
 for(const agent of ['developer_research','email_copywriter','lead_generation']){
 const id=crypto.randomUUID();
 const job={contract:'bfb.ai.v1',type:'job.dispatch',job_id:id,trace_id:crypto.randomUUID(),test_mode:true,agent:{id:agent,limits:{daily_budget_usd:1}},input:{message:'Samana Developers'},callback_url:base+'/jobs/'+id+'/events',approval_consume_url:base+'/approvals/{approval_id}/consume'};
 const raw=JSON.stringify(job),ts=String(Math.floor(Date.now()/1000));
 const sig=crypto.createHmac('sha256',secret).update(ts+'.'+raw).digest('hex');
 const item={json:{headers:{'x-bfb-timestamp':ts,'x-bfb-signature':sig,'idempotency-key':id},body:job},binary:{data:{}}};
 const v=await run('Verify HMAC and deduplicate',[item],{helpers:{getBinaryDataBuffer:async()=>Buffer.from(raw)}});
 const v2=await run('Verify HMAC and deduplicate',[item],{helpers:{getBinaryDataBuffer:async()=>Buffer.from(raw)}});
 console.log(agent,'verify',v[0].json.status,'dup',v2[0].json.reply);
 out['Verify HMAC and deduplicate']=v;
 let cur=await run('Initialize CRM job',v);
 for(let k=0;k<20;k++){const p=(await run('Next step',cur))[0].json; out['Next step']=[{json:p}];
  if(p.done){console.log(' done',JSON.stringify(p.output||'').slice(0,200));break;}
  if(p.wait){console.log(' wait');break;}
  const r=p.request;let body;
  if(r.kind==='crm'){const e=JSON.parse(r.body);const ok=crypto.createHmac('sha256',secret).update(r.timestamp+'.'+r.body).digest('hex')===r.signature;console.log(' ->',e.type,ok?'signed':'BADSIG',e.records?e.records[0].kind+':'+JSON.stringify(e.records[0].data).slice(0,120):'',e.error?JSON.stringify(e.error):'');body={ok:true};}
  else {console.log(' ->',r.kind,JSON.parse(r.body).model);body={model:'m',usage:{cost:0.001,prompt_tokens:1,completion_tokens:1},choices:[{message:{content:'{"subject":"Beyond the briefing","body":"Hi, brokers attend many briefings. Would a branded breakfast box help yours stand out?"}'}}]};}
  cur=[{json:{s:p.s,res:{statusCode:200,body}}}];}
 }})().catch(e=>{console.error(e);process.exit(1)});
