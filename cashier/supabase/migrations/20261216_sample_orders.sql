-- أوردر "سامبل": من غير عميل، بسعر صفر، بيخصم المخزون زي أي أوردر، وما بيدخلش المبيعات ولا التحصيل.
-- آمن للتطبيق القديم: العمود له default false، والدالة بتتصرف زي الأول لو is_sample مش مبعوتة.
alter table public.orders add column if not exists is_sample boolean not null default false;

create or replace function public.save_order(p_order jsonb, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid := nullif(p_order->>'id','')::uuid;
  v_consumed boolean := false;
  v_sub numeric;
  v_disc numeric := coalesce(nullif(p_order->>'discount','')::numeric, 0);
  v_new boolean := false;
  v_sample boolean := coalesce(nullif(p_order->>'is_sample','')::boolean, false);
  v_name text := coalesce(nullif(btrim(p_order->>'customer_name'), ''), case when coalesce(nullif(p_order->>'is_sample','')::boolean, false) then 'سامبل' end);
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'الطلب لازم يكون فيه بوكس واحد على الأقل'; end if;

  select coalesce(sum((i->>'qty')::numeric * coalesce(nullif(i->>'unit_price','')::numeric,0)),0)
    into v_sub from jsonb_array_elements(p_items) i;
  if v_sample then v_sub := 0; v_disc := 0; end if;   -- السامبل بسعر صفر دايمًا

  if v_id is null then
    v_new := true;
    insert into orders (customer_id, customer_name, company, customer_phone, receiver_name, receiver_phone,
                        address, map_link, delivery_date, delivery_time, channel, source,
                        attributed_to, notes, payment_method, subtotal, discount, total, created_by, is_sample)
    values (nullif(p_order->>'customer_id','')::uuid, v_name, p_order->>'company', p_order->>'customer_phone',
            p_order->>'receiver_name', p_order->>'receiver_phone', p_order->>'address',
            p_order->>'map_link', (p_order->>'delivery_date')::date,
            nullif(p_order->>'delivery_time','')::time, p_order->>'channel', p_order->>'source',
            p_order->>'attributed_to', p_order->>'notes',
            coalesce(nullif(p_order->>'payment_method',''),'cash'),
            v_sub, v_disc, greatest(v_sub - v_disc, 0), auth.uid(), v_sample)
    returning id into v_id;
  else
    select stock_consumed into v_consumed from orders where id = v_id for update;
    if v_consumed then perform public._order_stock(v_id, 1); end if;  -- رجّع القديم
    update orders set
      customer_id = coalesce(nullif(p_order->>'customer_id','')::uuid, customer_id),
      customer_name = v_name, company = p_order->>'company',
      customer_phone = p_order->>'customer_phone', receiver_name = p_order->>'receiver_name',
      receiver_phone = p_order->>'receiver_phone', address = p_order->>'address',
      map_link = p_order->>'map_link', delivery_date = (p_order->>'delivery_date')::date,
      delivery_time = nullif(p_order->>'delivery_time','')::time, channel = p_order->>'channel',
      source = p_order->>'source', attributed_to = p_order->>'attributed_to',
      notes = p_order->>'notes', payment_method = coalesce(nullif(p_order->>'payment_method',''),'cash'),
      subtotal = v_sub, discount = v_disc, total = greatest(v_sub - v_disc, 0),
      is_sample = v_sample, updated_at = now()
    where id = v_id;
    delete from order_items where order_id = v_id;
  end if;

  insert into order_items (order_id, box_id, box_name, qty, unit_price, notes)
  select v_id, nullif(i->>'box_id','')::uuid,
         coalesce(i->>'box_name', (select name from boxes where id = nullif(i->>'box_id','')::uuid)),
         (i->>'qty')::int, case when v_sample then 0 else coalesce(nullif(i->>'unit_price','')::numeric,0) end, i->>'notes'
  from jsonb_array_elements(p_items) i;

  if v_consumed then perform public._order_stock(v_id, -1); end if;    -- اخصم الجديد
  if (select status from orders where id = v_id) = 'delivered' then perform public._freeze_costs(v_id); end if;

  perform public.log_event(case when v_new then 'order_created' else 'order_updated' end,
          jsonb_build_object('order_id', v_id, 'order_no', (select order_no from orders where id = v_id), 'sample', v_sample));
  return v_id;
end $function$;
