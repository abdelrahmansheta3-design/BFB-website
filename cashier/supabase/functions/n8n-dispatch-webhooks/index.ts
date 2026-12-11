// Edge Function مجدولة (cron): بتفضّي طابور webhook_queue وتبعت كل حدث لرابط الـn8n المظبوط
// في الإعدادات (settings.data.n8n_webhooks = { outreach_approved: '...', order_delivered: '...' }).
// محمية بنفس نمط CRON_SECRET المستخدم في payment-reminders — مش N8N_SECRET (ده عكسها: إحنا اللي بنتصل بـn8n).
// الأسرار المطلوبة: CRON_SECRET — SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY موجودين تلقائيًا.
import { createClient } from 'npm:@supabase/supabase-js@2';

const MAX_ATTEMPTS = 5;

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  const given = req.headers.get('x-cron-secret') ?? new URL(req.url).searchParams.get('secret');
  if (secret && given !== secret) return new Response('unauthorized', { status: 401 });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: s } = await sb.from('settings').select('data').eq('id', 1).single();
  const urls: Record<string, string> = s?.data?.n8n_webhooks ?? {};

  const { data: pending } = await sb.from('webhook_queue').select('*').is('sent_at', null).lt('attempts', MAX_ATTEMPTS).order('created_at').limit(50);
  if (!pending?.length) return new Response('nothing pending');

  let sent = 0; let failed = 0;
  for (const row of pending) {
    const target = urls[row.kind];
    if (!target) { await sb.from('webhook_queue').update({ attempts: row.attempts + 1, last_error: `no n8n webhook url configured for kind=${row.kind}` }).eq('id', row.id); failed++; continue; }
    try {
      const res = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: row.kind, ...row.payload }) });
      if (res.ok) { await sb.from('webhook_queue').update({ sent_at: new Date().toISOString() }).eq('id', row.id); sent++; }
      else { await sb.from('webhook_queue').update({ attempts: row.attempts + 1, last_error: `HTTP ${res.status}` }).eq('id', row.id); failed++; }
    } catch (e) {
      await sb.from('webhook_queue').update({ attempts: row.attempts + 1, last_error: String(e) }).eq('id', row.id); failed++;
    }
  }
  return new Response(`sent ${sent}, failed ${failed}`);
});
