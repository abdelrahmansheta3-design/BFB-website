-- =====================================================================
--  BFB Breakfast Box — Cashier & Operations System
--  شغّل الملف ده مرة واحدة في Supabase → SQL Editor
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1) المستخدمين والصلاحيات
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  username    text unique,
  full_name   text,
  role        text not null default 'pending'
              check (role in ('owner','manager','cashier','pending')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('owner','manager'), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('owner','manager','cashier'), false)
$$;

-- أول حساب يتعمل على النظام بيبقى "مالك" تلقائيًا، والباقي "معلّق" لحد ما المالك/المدير يحدد دوره
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text := 'pending';
begin
  if not exists (select 1 from profiles) then
    v_role := 'owner';
  elsif public.is_admin() and new.raw_user_meta_data ? 'role' then
    v_role := new.raw_user_meta_data->>'role';
  end if;
  insert into profiles (id, username, full_name, role)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          v_role);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2) الإعدادات
-- ---------------------------------------------------------------------
create table if not exists public.settings (
  id    int primary key default 1 check (id = 1),
  data  jsonb not null default '{}'::jsonb
);
insert into public.settings (id, data) values (1, jsonb_build_object(
  'reminder_email', '',
  'attribution_options', jsonb_build_array('عبدالرحمن', 'سوشيال ميديا', 'المالك'),
  'source_options', jsonb_build_array('واتساب', 'مكالمة', 'انستجرام', 'تيك توك', 'سناب شات', 'فيسبوك', 'لينكد إن', 'جوجل', 'ترشيح عميل', 'عميل متكرر'),
  'packages', jsonb_build_array(jsonb_build_object('people',15,'price',1050), jsonb_build_object('people',30,'price',2100), jsonb_build_object('people',45,'price',3150), jsonb_build_object('people',60,'price',4200)),
  'commission_person', 'عبدالرحمن',
  'commission_per_box', 0.5,
  'commission_threshold', 1000,
  'commission_period', 'monthly',
  'lead_hours', 48,
  'currency', 'درهم'
)) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 3) البوكسات والخامات والوصفات
-- ---------------------------------------------------------------------
create table if not exists public.boxes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  price       numeric(10,2) not null default 0,
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.materials (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  category        text not null default 'food' check (category in ('food','packaging','other')),
  unit            text not null default 'g' check (unit in ('g','ml','pcs')),
  stock           numeric(14,2) not null default 0,
  min_stock       numeric(14,2) not null default 0,   -- حد التنبيه (يحدده المالك/المدير)
  purchase_price  numeric(10,2) not null default 0,   -- سعر الشراء
  price_per       numeric(10,2) not null default 1000,-- السعر لكل كام وحدة (1000 = لكل كجم/لتر، 1 = للقطعة)
  supplier        text,
  notes           text,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table if not exists public.box_items (
  id          uuid primary key default gen_random_uuid(),
  box_id      uuid not null references public.boxes on delete cascade,
  material_id uuid not null references public.materials on delete restrict,
  qty         numeric(10,2) not null check (qty > 0),  -- بالجرام / المل / القطعة
  note        text,
  sort        int not null default 0,
  unique (box_id, material_id)
);

-- ---------------------------------------------------------------------
-- 4) الطلبات
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        bigserial unique,
  customer_name   text not null,
  company         text,
  customer_phone  text,
  receiver_name   text,
  receiver_phone  text,
  address         text,
  map_link        text,
  delivery_date   date not null,
  delivery_time   time,
  channel         text,                 -- اتلقى الطلب منين (واتساب / مكالمة ...)
  source          text,                 -- العميل عرفنا منين (سوشيال ميديا ...)
  attributed_to   text,                 -- الطلب باسم مين
  notes           text,
  status          text not null default 'new'
                  check (status in ('new','preparing','ready','delivered','cancelled')),
  subtotal        numeric(12,2) not null default 0,
  discount        numeric(12,2) not null default 0,
  total           numeric(12,2) not null default 0,
  payment_method  text not null default 'cash'
                  check (payment_method in ('cash','transfer','cheque','deferred','credit')),
  stock_consumed  boolean not null default false,
  created_by      uuid references public.profiles,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists orders_delivery_idx on public.orders (delivery_date);

create table if not exists public.order_items (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders on delete cascade,
  box_id      uuid references public.boxes on delete set null,
  box_name    text not null,
  qty         int not null check (qty > 0),
  unit_price  numeric(10,2) not null default 0,
  notes       text
);

-- ---------------------------------------------------------------------
-- 5) الفلوس: المدفوع + المستحق (آجل / كريدت)
-- ---------------------------------------------------------------------
create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.orders on delete cascade,
  amount      numeric(12,2) not null check (amount > 0),
  method      text not null check (method in ('cash','transfer','cheque','card','other')),
  paid_at     date not null default current_date,
  reference   text,      -- رقم الشيك / رقم التحويل
  notes       text,
  created_by  uuid references public.profiles,
  created_at  timestamptz not null default now()
);

create table if not exists public.dues (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders on delete cascade,
  amount            numeric(12,2) not null check (amount > 0),
  due_date          date not null,
  paid              boolean not null default false,
  paid_at           date,
  reminder_sent_at  date,
  notes             text,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6) حركة المخزون
-- ---------------------------------------------------------------------
create table if not exists public.stock_movements (
  id           uuid primary key default gen_random_uuid(),
  material_id  uuid not null references public.materials on delete cascade,
  delta        numeric(14,2) not null,
  kind         text not null check (kind in ('receive','consume','return','adjust')),
  order_id     uuid references public.orders on delete set null,
  unit_cost    numeric(10,2),
  note         text,
  created_by   uuid references public.profiles,
  created_by_name text,
  created_at   timestamptz not null default now()
);

create or replace function public.apply_stock_movement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update materials set stock = stock + new.delta where id = new.material_id;
  return new;
end $$;
drop trigger if exists stock_movement_apply on public.stock_movements;
create trigger stock_movement_apply after insert on public.stock_movements
  for each row execute function public.apply_stock_movement();

-- ---------------------------------------------------------------------
-- 7) الموارد البشرية
-- ---------------------------------------------------------------------
create table if not exists public.employees (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null,
  job_title       text,
  phone           text,
  user_id         uuid references public.profiles on delete set null,
  monthly_salary  numeric(10,2) not null default 0,
  start_date      date,
  shift_start     time,
  hours_per_day   numeric(4,1) not null default 8,
  days_off        int[] not null default '{0}',   -- 0 = الأحد ... 6 = السبت
  active          boolean not null default true,
  notes           text,
  created_at      timestamptz not null default now()
);

create table if not exists public.hr_adjustments (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees on delete cascade,
  month        date not null,                       -- أول يوم في الشهر
  kind         text not null check (kind in ('deduction','bonus')),
  amount       numeric(10,2) not null check (amount > 0),
  reason       text,
  created_by   uuid references public.profiles,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 8) سجل النشاط (مين فتح السيستم إمتى وعمل إيه)
-- ---------------------------------------------------------------------
create table if not exists public.activity_log (
  id          bigserial primary key,
  user_id     uuid references public.profiles on delete set null,
  user_name   text,
  role        text,
  action      text not null,
  details     jsonb,
  created_at  timestamptz not null default now()
);

-- =====================================================================
--  الدوال (RPC)
-- =====================================================================
create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(full_name, username) from profiles where id = auth.uid()
$$;

create or replace function public.log_event(p_action text, p_details jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  insert into activity_log (user_id, user_name, role, action, details)
  values (auth.uid(), public.my_name(), public.my_role(), p_action, p_details);
end $$;

-- خصم / إرجاع خامات طلب من المخزون (داخلي)
create or replace function public._order_stock(p_order uuid, p_sign int)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into stock_movements (material_id, delta, kind, order_id, note, created_by, created_by_name)
  select bi.material_id,
         p_sign * sum(bi.qty * oi.qty),
         case when p_sign < 0 then 'consume' else 'return' end,
         p_order,
         'طلب #' || (select order_no from orders where id = p_order),
         auth.uid(), public.my_name()
  from order_items oi
  join box_items bi on bi.box_id = oi.box_id
  where oi.order_id = p_order
  group by bi.material_id;
end $$;

-- حفظ طلب (جديد أو تعديل) — للمالك/المدير فقط
create or replace function public.save_order(p_order jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p_order->>'id','')::uuid;
  v_consumed boolean := false;
  v_sub numeric;
  v_disc numeric := coalesce(nullif(p_order->>'discount','')::numeric, 0);
  v_new boolean := false;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'الطلب لازم يكون فيه بوكس واحد على الأقل'; end if;

  select coalesce(sum((i->>'qty')::numeric * coalesce(nullif(i->>'unit_price','')::numeric,0)),0)
    into v_sub from jsonb_array_elements(p_items) i;

  if v_id is null then
    v_new := true;
    insert into orders (customer_name, company, customer_phone, receiver_name, receiver_phone,
                        address, map_link, delivery_date, delivery_time, channel, source,
                        attributed_to, notes, payment_method, subtotal, discount, total, created_by)
    values (p_order->>'customer_name', p_order->>'company', p_order->>'customer_phone',
            p_order->>'receiver_name', p_order->>'receiver_phone', p_order->>'address',
            p_order->>'map_link', (p_order->>'delivery_date')::date,
            nullif(p_order->>'delivery_time','')::time, p_order->>'channel', p_order->>'source',
            p_order->>'attributed_to', p_order->>'notes',
            coalesce(nullif(p_order->>'payment_method',''),'cash'),
            v_sub, v_disc, greatest(v_sub - v_disc, 0), auth.uid())
    returning id into v_id;
  else
    select stock_consumed into v_consumed from orders where id = v_id for update;
    if v_consumed then perform public._order_stock(v_id, 1); end if;  -- رجّع القديم
    update orders set
      customer_name = p_order->>'customer_name', company = p_order->>'company',
      customer_phone = p_order->>'customer_phone', receiver_name = p_order->>'receiver_name',
      receiver_phone = p_order->>'receiver_phone', address = p_order->>'address',
      map_link = p_order->>'map_link', delivery_date = (p_order->>'delivery_date')::date,
      delivery_time = nullif(p_order->>'delivery_time','')::time, channel = p_order->>'channel',
      source = p_order->>'source', attributed_to = p_order->>'attributed_to',
      notes = p_order->>'notes', payment_method = coalesce(nullif(p_order->>'payment_method',''),'cash'),
      subtotal = v_sub, discount = v_disc, total = greatest(v_sub - v_disc, 0), updated_at = now()
    where id = v_id;
    delete from order_items where order_id = v_id;
  end if;

  insert into order_items (order_id, box_id, box_name, qty, unit_price, notes)
  select v_id, nullif(i->>'box_id','')::uuid,
         coalesce(i->>'box_name', (select name from boxes where id = nullif(i->>'box_id','')::uuid)),
         (i->>'qty')::int, coalesce(nullif(i->>'unit_price','')::numeric,0), i->>'notes'
  from jsonb_array_elements(p_items) i;

  if v_consumed then perform public._order_stock(v_id, -1); end if;    -- اخصم الجديد

  perform public.log_event(case when v_new then 'order_created' else 'order_updated' end,
          jsonb_build_object('order_id', v_id, 'order_no', (select order_no from orders where id = v_id)));
  return v_id;
end $$;

-- تغيير حالة الطلب — الكاشير يقدر يحضّر/يجهّز/يسلّم، والإلغاء للإدارة بس
create or replace function public.set_order_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_consumed boolean;
  v_needs boolean := p_status in ('ready','delivered');
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  if p_status = 'cancelled' and not public.is_admin() then raise exception 'الإلغاء للإدارة فقط'; end if;
  select stock_consumed into v_consumed from orders where id = p_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;

  if v_needs and not v_consumed then
    perform public._order_stock(p_id, -1);
  elsif not v_needs and v_consumed then
    perform public._order_stock(p_id, 1);
  end if;

  update orders set status = p_status, stock_consumed = v_needs, updated_at = now() where id = p_id;
  perform public.log_event('order_status', jsonb_build_object('order_id', p_id,
          'order_no', (select order_no from orders where id = p_id), 'status', p_status));
end $$;

create or replace function public.delete_order(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_no bigint;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select order_no into v_no from orders where id = p_id;
  if (select stock_consumed from orders where id = p_id) then perform public._order_stock(p_id, 1); end if;
  delete from orders where id = p_id;
  perform public.log_event('order_deleted', jsonb_build_object('order_no', v_no));
end $$;

-- استلام بضاعة (الكاشير يقدر يضيف بس، ما يقدرش يخصم)
create or replace function public.receive_stock(p_material uuid, p_qty numeric, p_note text default null, p_unit_cost numeric default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'الكمية لازم تكون أكبر من صفر'; end if;
  insert into stock_movements (material_id, delta, kind, unit_cost, note, created_by, created_by_name)
  values (p_material, p_qty, 'receive', p_unit_cost, p_note, auth.uid(), public.my_name());
  perform public.log_event('stock_received', jsonb_build_object('material', (select name from materials where id = p_material), 'qty', p_qty));
end $$;

-- تعديل يدوي للمخزون (زيادة أو نقص) — للإدارة فقط
create or replace function public.adjust_stock(p_material uuid, p_delta numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_delta = 0 then return; end if;
  insert into stock_movements (material_id, delta, kind, note, created_by, created_by_name)
  values (p_material, p_delta, 'adjust', p_note, auth.uid(), public.my_name());
  perform public.log_event('stock_adjusted', jsonb_build_object('material', (select name from materials where id = p_material), 'delta', p_delta));
end $$;

-- =====================================================================
--  الصلاحيات (Row Level Security)
-- =====================================================================
alter table public.profiles        enable row level security;
alter table public.settings        enable row level security;
alter table public.boxes           enable row level security;
alter table public.materials       enable row level security;
alter table public.box_items       enable row level security;
alter table public.orders          enable row level security;
alter table public.order_items     enable row level security;
alter table public.payments        enable row level security;
alter table public.dues            enable row level security;
alter table public.stock_movements enable row level security;
alter table public.employees       enable row level security;
alter table public.hr_adjustments  enable row level security;
alter table public.activity_log    enable row level security;

-- profiles
drop policy if exists p_profiles_sel on public.profiles;
create policy p_profiles_sel on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists p_profiles_upd on public.profiles;
create policy p_profiles_upd on public.profiles for update using (public.is_admin()) with check (public.is_admin());

-- جداول يقراها كل الستاف ويعدّلها المالك/المدير
do $$
declare t text;
begin
  foreach t in array array['settings','boxes','materials','box_items','orders','order_items','stock_movements'] loop
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_sel', t);
    execute format('create policy %I on public.%I for select using (public.is_staff())', 'p_'||t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_adm', t);
    execute format('create policy %I on public.%I for all using (public.is_admin()) with check (public.is_admin())', 'p_'||t||'_adm', t);
  end loop;
  -- جداول للمالك/المدير فقط
  foreach t in array array['payments','dues','employees','hr_adjustments','activity_log'] loop
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_adm', t);
    execute format('create policy %I on public.%I for all using (public.is_admin()) with check (public.is_admin())', 'p_'||t||'_adm', t);
  end loop;
end $$;

-- الطلبات تتحدّث عند الكاشير لحظيًا
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.materials; exception when duplicate_object then null; end;
  end if;
end $$;

-- =====================================================================
--  الموردين والمصاريف والمركبات (إضافة)
-- =====================================================================
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null, kind text not null default 'أخرى', phone text, notes text,
  active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null, plate text, purchase_price numeric(12,2) not null default 0, purchase_date date,
  notes text, active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null, description text,
  amount numeric(12,2) not null check (amount > 0),
  supplier_id uuid references public.suppliers on delete set null,
  vehicle_id uuid references public.vehicles on delete set null,
  order_id uuid references public.orders on delete set null,
  payment_method text not null default 'cash',
  paid boolean not null default true, paid_at date,
  reference text, notes text,
  created_by uuid references public.profiles default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (expense_date);

alter table public.suppliers enable row level security;
alter table public.vehicles  enable row level security;
alter table public.expenses  enable row level security;
do $$ declare t text; begin
  foreach t in array array['suppliers','vehicles','expenses'] loop
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_adm', t);
    execute format('create policy %I on public.%I for all using (public.is_admin()) with check (public.is_admin())', 'p_'||t||'_adm', t);
  end loop;
end $$;

update public.settings set data = jsonb_build_object(
  'expense_categories', jsonb_build_array('خامات أكل','مشروبات','تغليف وكراتين','إيجار','مرتبات','توصيل ونقل','تسويق وإعلانات','كهرباء ومياه','بنزين','صيانة مركبات','تأمين وترخيص مركبات','مخالفات','شراء مركبة','أخرى')
) || data where id = 1;
