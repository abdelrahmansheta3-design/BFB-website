// Edge Function لـn8n Research Agent: بتسجّل فرصة جديدة (+ جهات اتصال اختياريًا) في الـPipeline.
// محمية بسر مشترك (N8N_SECRET) — مش anon عام زي new-lead، لازم الهيدر x-n8n-secret أو ?secret=.
// الأسرار المطلوبة: N8N_SECRET — SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY موجودين تلقائيًا.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-n8n-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const secret = Deno.env.get('N8N_SECRET');
  const given = req.headers.get('x-n8n-secret') ?? new URL(req.url).searchParams.get('secret');
  if (!secret || given !== secret) return json({ error: 'unauthorized' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }

  const name = str(body.name, 200);
  if (!name) return json({ error: 'name required' }, 400);
  const boxesNum = Number(body.boxes);
  const headcountNum = Number(body.expected_headcount);

  const row: Record<string, unknown> = {
    name, phone: str(body.phone, 50), email: str(body.email, 200), company: str(body.company, 200),
    message: str(body.message, 2000), boxes: Number.isFinite(boxesNum) && boxesNum > 0 ? Math.round(boxesNum) : null,
    source: str(body.source, 100) || 'n8n', notes: str(body.notes, 2000) || null,
    research_context: str(body.research_context, 8000) || null,
    assigned_to: str(body.assigned_to, 100) || null,
    next_action: str(body.next_action, 500) || null,
    next_action_due_date: str(body.next_action_due_date, 10) || null,
    event_date: str(body.event_date, 10) || null,
    expected_headcount: Number.isFinite(headcountNum) && headcountNum > 0 ? Math.round(headcountNum) : null,
  };

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: lead, error } = await sb.from('leads').insert(row).select().single();
  if (error) return json({ error: error.message }, 500);

  const contacts = Array.isArray(body.contacts) ? body.contacts : [];
  if (contacts.length) {
    const rows = contacts.slice(0, 20).map((c: any) => ({
      lead_id: lead.id, name: str(c?.name, 200), title: str(c?.title, 200) || null,
      phone: str(c?.phone, 50) || null, email: str(c?.email, 200) || null, is_primary: !!c?.is_primary,
    })).filter((c: any) => c.name);
    if (rows.length) await sb.from('lead_contacts').insert(rows);
  }

  return json({ ok: true, id: lead.id });
});
