// Edge Function لـn8n Outreach Agent: بترجّع الفرص الجاهزة للتواصل، بعد فلتر anti-collision
// (مستبعدة الفرص اللي في Conversation/Paused أو مخصصة لحد معيّن) عشان مايحصلش تواصل مكرر.
// محمية بسر مشترك (N8N_SECRET). Query params:
//   stage=new,researched          القيم المطلوبة في outreach_status (افتراضي: كله غير المستبعد)
//   exclude_stage=in_conversation,paused   (افتراضي ده بالظبط)
//   exclude_assigned_to=عبدالله    أسماء مفصولة بفاصلة تتستبعد
//   limit=50
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'x-n8n-secret', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405);

  const secret = Deno.env.get('N8N_SECRET');
  const url = new URL(req.url);
  const given = req.headers.get('x-n8n-secret') ?? url.searchParams.get('secret');
  if (!secret || given !== secret) return json({ error: 'unauthorized' }, 401);

  const stage = (url.searchParams.get('stage') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const excludeStage = (url.searchParams.get('exclude_stage') || 'in_conversation,paused').split(',').map((s) => s.trim()).filter(Boolean);
  const excludeAssigned = (url.searchParams.get('exclude_assigned_to') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let q = sb.from('leads').select('*, lead_contacts(*)').not('status', 'in', '(won,lost)').order('created_at', { ascending: true }).limit(limit);
  if (stage.length) q = q.in('outreach_status', stage);
  if (excludeStage.length) q = q.not('outreach_status', 'in', `(${excludeStage.join(',')})`);
  if (excludeAssigned.length) q = q.or(`assigned_to.is.null,assigned_to.not.in.(${excludeAssigned.join(',')})`);

  const { data, error } = await q;
  if (error) return json({ error: error.message }, 500);
  return json({ leads: data });
});
