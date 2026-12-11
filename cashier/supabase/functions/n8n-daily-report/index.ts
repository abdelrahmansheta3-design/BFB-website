// Edge Function لـn8n Daily Report Agent (بيتشغّل ٥ العصر): بترجّع أرقام النهاردة —
// المبيعات المسلّمة، البوكسات المسلّمة، والهالك (خصومات مخزون يدوية سالبة النهاردة).
// محمية بسر مشترك (N8N_SECRET). Query param اختياري: date=YYYY-MM-DD (افتراضي: النهاردة بتوقيت الإمارات).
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

  const date = url.searchParams.get('date') || new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 10); // توقيت الإمارات
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: orders } = await sb.from('orders').select('total, order_items(qty, box_name)').eq('delivery_date', date).eq('status', 'delivered');
  const salesTotal = (orders ?? []).reduce((s: number, o: any) => s + Number(o.total), 0);
  const boxesDelivered = (orders ?? []).reduce((s: number, o: any) => s + (o.order_items ?? []).reduce((a: number, i: any) => a + i.qty, 0), 0);

  const dayStart = `${date}T00:00:00+04:00`; const dayEnd = `${date}T23:59:59+04:00`;
  const { data: waste } = await sb.from('stock_movements').select('delta, note, materials(name, unit)')
    .eq('kind', 'adjust').lt('delta', 0).gte('created_at', dayStart).lte('created_at', dayEnd);
  const wasteRows = (waste ?? []).map((w: any) => ({ material: w.materials?.name, unit: w.materials?.unit, qty: -Number(w.delta), note: w.note }));

  return json({ date, sales_total: Math.round(salesTotal * 100) / 100, boxes_delivered: boxesDelivered, waste: wasteRows, orders_delivered: (orders ?? []).length });
});
