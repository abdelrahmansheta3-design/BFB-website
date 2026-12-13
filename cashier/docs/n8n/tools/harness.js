const fs = require('fs'); const crypto = require('crypto');
const wf = JSON.parse(fs.readFileSync(process.argv[2]));
const byName = Object.fromEntries(wf.nodes.map(n => [n.name, n]));
// syntax check every code node
for (const n of wf.nodes) if (n.type.endsWith('.code')) { try { new (Object.getPrototypeOf(async function(){}).constructor)('$','$input','$getWorkflowStaticData', n.parameters.jsCode); } catch (e) { console.log('SYNTAX', n.name, e.message); process.exit(1); } }
// connections sanity
for (const [a, v] of Object.entries(wf.connections)) { if (!byName[a]) throw 'missing src ' + a; for (const outs of v.main) for (const t of outs) if (!byName[t.node]) throw 'missing dst ' + t.node; }
const out = {}; const static_ = {};
const mk = items => ({ first: () => items[0], all: () => items, item: items[0] });
const $ = n => { if (!(n in out)) throw new Error('not executed ' + n); return mk(out[n]); };
async function run(name, input) {
  const n = byName[name]; const AF = Object.getPrototypeOf(async function(){}).constructor;
  const fn = new AF('$', '$input', '$getWorkflowStaticData', n.parameters.jsCode);
  const inp = mk(input);
  let r;
  if (n.parameters.mode === 'runOnceForEachItem') { r = []; for (const it of input) { const x = await new AF('$','$input','$getWorkflowStaticData', n.parameters.jsCode)($, { item: it, first: () => it, all: () => input }, () => static_); r.push(x); } }
  else r = await fn($, inp, () => static_);
  out[name] = r; return r;
}
module.exports = { run, out, crypto };
