// يتبعت كل يوم الصبح إيميل واحد فيه:
//  ١) مستحقات العملاء اللي ميعادها النهاردة أو متأخرة
//  ٢) مستحقات الموردين اللي ميعادها خلال N يوم (إعداد "نبّه قبل الميعاد بـ N يوم") أو متأخرة
// الأسرار المطلوبة: RESEND_API_KEY (من resend.com) — SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY موجودين تلقائيًا.
import { createClient } from 'npm:@supabase/supabase-js@2';

const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const table = (rows: string[]) => `<table cellpadding="6" border="1" style="border-collapse:collapse">${rows.join('')}</table>`;

Deno.serve(async (req) => {
  // محمية بسر مشترك (CRON_SECRET): من غيره أي حد معاه المفتاح العام بس يقدر يشغّلها ويستهلك حصة الإيميل.
  // اتظبط الـcron scheduler يبعت الهيدر ده، أو اتصل بالدالة بـ ?secret=... لو مش متاح تضيف هيدر.
  const secret = Deno.env.get('CRON_SECRET');
  const given = req.headers.get('x-cron-secret') ?? new URL(req.url).searchParams.get('secret');
  if (secret && given !== secret) return new Response('unauthorized', { status: 401 });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: s } = await sb.from('settings').select('data').eq('id', 1).single();
  const to = s?.data?.reminder_email;
  if (!to) return new Response('no reminder_email set');
  const alertDays = Number(s?.data?.due_alert_days ?? 3);
  const today = new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 10); // توقيت الإمارات

  // العملاء
  const { data: dues } = await sb.from('dues').select('*, orders(order_no, customer_name, company)')
    .eq('paid', false).lte('due_date', today).order('due_date');

  // الموردين: المصروف له due_date، والمتبقي = المبلغ − مجموع الدفعات. ما نبعتش تذكير اتبعت النهاردة بالفعل.
  const { data: exps } = await sb.from('expenses').select('id, amount, due_date, category, description, reminder_sent_at, suppliers(name)')
    .not('due_date', 'is', null).lte('due_date', addDays(today, alertDays))
    .or(`reminder_sent_at.is.null,reminder_sent_at.lt.${today}`).order('due_date');
  const ids = (exps ?? []).map((e: any) => e.id);
  const { data: pays } = ids.length ? await sb.from('expense_payments').select('expense_id, amount').in('expense_id', ids) : { data: [] };
  const paid: Record<string, number> = {};
  (pays ?? []).forEach((p: any) => { paid[p.expense_id] = (paid[p.expense_id] ?? 0) + Number(p.amount); });
  const supDues = (exps ?? []).map((e: any) => ({ ...e, remaining: Number(e.amount) - (paid[e.id] ?? 0) })).filter((e: any) => e.remaining > 0.004);

  if (!dues?.length && !supDues.length) return new Response('nothing due');

  const when = (d: string) => (d < today ? `${d} (متأخر)` : d === today ? 'النهاردة — ادفع' : d);
  let html = '<div dir="rtl" style="font-family:sans-serif">';
  if (dues?.length) html += `<h3>مستحقات العملاء (تحصيل)</h3>${table(dues.map((d: any) => `<tr><td>${when(d.due_date)}</td><td>#${d.orders?.order_no} — ${d.orders?.company || d.orders?.customer_name}</td><td><b>${d.amount}</b> درهم</td></tr>`))}`;
  if (supDues.length) html += `<h3>مستحقات الموردين (دفع)</h3>${table(supDues.map((e: any) => `<tr><td>${when(e.due_date)}</td><td>${e.suppliers?.name ?? e.category}</td><td>${e.description ?? ''}</td><td><b>${e.remaining.toFixed(2)}</b> درهم</td></tr>`))}`;
  html += '</div>';

  const subject = `BFB — ${dues?.length ? `${dues.length} تحصيل` : ''}${dues?.length && supDues.length ? ' · ' : ''}${supDues.length ? `${supDues.length} دفع لموردين` : ''}`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: Deno.env.get('REMINDER_FROM') ?? 'BFB <onboarding@resend.dev>', to: [to], subject, html }),
  });
  if (res.ok && dues?.length) await sb.from('dues').update({ reminder_sent_at: today }).in('id', dues.map((d: any) => d.id));
  if (res.ok && supDues.length) await sb.from('expenses').update({ reminder_sent_at: today }).in('id', supDues.map((e: any) => e.id));
  return new Response(res.ok ? 'sent' : await res.text(), { status: res.ok ? 200 : 500 });
});
