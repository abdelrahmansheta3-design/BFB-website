// Edge Function عامة (من غير تسجيل دخول) — الموقع بيبعتلها لما حد يملا فورم استفسار/تواصل.
// بتسجّل Lead جديد في السيستم وتبعت إيميل تنبيه للمالك.
// الأسرار المطلوبة: RESEND_API_KEY — SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY موجودين تلقائيًا.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: CORS });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return new Response('bad json', { status: 400, headers: CORS }); }

  const name = String(body.name ?? '').trim().slice(0, 200);
  if (!name) return new Response(JSON.stringify({ error: 'الاسم مطلوب' }), { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });
  const phone = String(body.phone ?? '').trim().slice(0, 50);
  const email = String(body.email ?? '').trim().slice(0, 200);
  const company = String(body.company ?? '').trim().slice(0, 200);
  const message = String(body.message ?? '').trim().slice(0, 2000);
  const boxesNum = Number(body.boxes);
  const boxes = Number.isFinite(boxesNum) && boxesNum > 0 ? Math.round(boxesNum) : null;
  const source = String(body.source ?? 'website').trim().slice(0, 100) || 'website';

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: row, error } = await sb.from('leads').insert({ name, phone, email, company, message, boxes, source }).select().single();
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } });

  const { data: s } = await sb.from('settings').select('data').eq('id', 1).single();
  const to = s?.data?.reminder_email;
  if (to && Deno.env.get('RESEND_API_KEY')) {
    const big = boxes && boxes > 50 ? '<p style="color:#c24d00"><b>⚠ أوردر كبير (أكتر من ٥٠ بوكس) — محتاج عرض سعر ومتابعة.</b></p>' : '';
    const html = `<div dir="rtl" style="font-family:sans-serif">
      <h3>استفسار جديد من ${esc(source)}</h3>
      ${big}
      <p><b>الاسم:</b> ${esc(name)}</p>
      ${phone ? `<p><b>التليفون:</b> ${esc(phone)}</p>` : ''}
      ${email ? `<p><b>الإيميل:</b> ${esc(email)}</p>` : ''}
      ${company ? `<p><b>الشركة:</b> ${esc(company)}</p>` : ''}
      ${boxes ? `<p><b>عدد البوكسات المطلوب:</b> ${boxes}</p>` : ''}
      ${message ? `<p><b>الرسالة:</b> ${esc(message)}</p>` : ''}
    </div>`;
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: Deno.env.get('REMINDER_FROM') ?? 'BFB <onboarding@resend.dev>', to: [to], subject: `BFB — استفسار جديد: ${name}`, html }),
    }).catch(() => {});
  }

  return new Response(JSON.stringify({ ok: true, id: row.id }), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
});
