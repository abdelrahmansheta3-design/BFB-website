// يتبعت كل يوم الصبح: إيميل بالمستحقات اللي ميعادها النهاردة أو متأخرة.
// الأسرار المطلوبة: RESEND_API_KEY (من resend.com) — SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY موجودين تلقائيًا.
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async () => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: s } = await sb.from('settings').select('data').eq('id', 1).single();
  const to = s?.data?.reminder_email;
  if (!to) return new Response('no reminder_email set');
  const today = new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 10); // توقيت الإمارات
  const { data: dues } = await sb.from('dues').select('*, orders(order_no, customer_name, company)')
    .eq('paid', false).lte('due_date', today).order('due_date');
  if (!dues?.length) return new Response('nothing due');
  const rows = dues.map((d: any) =>
    `<tr><td>${d.due_date === today ? 'النهاردة' : d.due_date + ' (متأخر)'}</td><td>#${d.orders?.order_no} — ${d.orders?.company || d.orders?.customer_name}</td><td><b>${d.amount}</b> درهم</td></tr>`).join('');
  const total = dues.reduce((a: number, d: any) => a + Number(d.amount), 0);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('REMINDER_FROM') ?? 'BFB <onboarding@resend.dev>', to: [to],
      subject: `BFB — ${dues.length} مستحقات (${total} درهم)`,
      html: `<div dir="rtl" style="font-family:sans-serif"><h3>مستحقات الدفع</h3><table cellpadding="6" border="1" style="border-collapse:collapse">${rows}</table></div>`,
    }),
  });
  if (res.ok) await sb.from('dues').update({ reminder_sent_at: today }).in('id', dues.map((d: any) => d.id));
  return new Response(res.ok ? 'sent' : await res.text(), { status: res.ok ? 200 : 500 });
});
