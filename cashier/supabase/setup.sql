-- ======================================================================
--  BFB — إعداد قاعدة البيانات كاملة (الجداول + الصلاحيات + البوكسات والخامات)
--  الصقه كله في Supabase → SQL Editor واضغط Run مرة واحدة.
--  بعده، قبل أي دخول، شغّل السطر ده بإيميلك (عشان تبقى المالك):
--    insert into staff_invites (email, role, full_name) values ('your@email.com', 'owner', 'اسمك');
-- ======================================================================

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
-- الدعوات (لازم تتعرّف قبل الـtrigger اللي تحت)
alter table public.profiles add column if not exists email text;
create table if not exists public.staff_invites (
  email       text primary key check (email = lower(email)),
  role        text not null check (role in ('owner','manager','cashier')),
  full_name   text,
  invited_by  uuid references public.profiles default auth.uid(),
  created_at  timestamptz not null default now(),
  accepted_at timestamptz
);
-- ملحوظة: profiles.last_login_at (الجلسة ١٢ ساعة) متضافة تحت بعد إنشاء جدول profiles.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(new.email); v_inv staff_invites%rowtype; v_role text := 'pending'; v_name text; v_claimed boolean;
begin
  select * into v_inv from staff_invites where email = v_email;
  if found then                                   -- مدعو: ياخد الدور اللي اتحدد في الدعوة
    v_role := v_inv.role; v_name := v_inv.full_name;
    update staff_invites set accepted_at = now() where email = v_email;
  elsif not exists (select 1 from staff_invites) then
    -- أول حساب على نظام فاضي = مالك. تحديث ذرّي (UPDATE ... WHERE ... RETURNING) بيضمن إن
    -- أول حد يوصل هنا بس هو اللي ياخد الدور ده، حتى لو اتنين حاولوا يسجّلوا في نفس اللحظة
    -- أو حد سجّل قبل ما صاحب النظام يضيف دعوته (مفيش نافذة زمنية مفتوحة خالص).
    update settings set data = jsonb_set(data, '{owner_claimed}', 'true'::jsonb)
      where id = 1 and coalesce((data->>'owner_claimed')::boolean, false) = false
      returning true into v_claimed;
    if coalesce(v_claimed, false) then v_role := 'owner'; end if;
  end if;                                         -- غير كده: pending (ومالوش دخول)
  insert into profiles (id, username, full_name, role, email)
  values (new.id, split_part(v_email, '@', 1), coalesce(nullif(v_name, ''), split_part(v_email, '@', 1)), v_role, v_email);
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
  'owner_claimed', false,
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
  cheque_type text check (cheque_type in ('pdc','cpc')),   -- شيك آجل (PDC) أو فوري (CPC)
  cheque_due_date date,  -- تاريخ استحقاق الشيك (لو PDC)
  deposited   boolean not null default false,
  deposited_at date,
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
  if not public.is_staff() then raise exception 'not allowed'; end if;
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
-- أوردر سامبل: من غير عميل، بسعر صفر، بيخصم المخزون، ومش بيدخل المبيعات (migration 20261216_sample_orders)
alter table public.orders add column if not exists is_sample boolean not null default false;
create or replace function public.save_order(p_order jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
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
      subtotal = v_sub, discount = v_disc, total = greatest(v_sub - v_disc, 0), is_sample = v_sample, updated_at = now()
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
  if (select status from orders where id = p_id) = 'cancelled' and not public.is_admin() then
    raise exception 'الأوردر ده ملغي — المالك أو المدير بس يقدروا يرجّعوه'; end if;

  if v_needs and not v_consumed then
    perform public._order_stock(p_id, -1);
  elsif not v_needs and v_consumed then
    perform public._order_stock(p_id, 1);
  end if;

  update orders set status = p_status, stock_consumed = v_needs, updated_at = now() where id = p_id;
  if p_status = 'delivered' then perform public._freeze_costs(p_id);
  else update order_items set cost_snapshot = null where order_id = p_id; end if;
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
alter table public.payments add column if not exists cheque_type text check (cheque_type in ('pdc','cpc'));
alter table public.payments add column if not exists cheque_due_date date;
alter table public.payments add column if not exists deposited   boolean not null default false;
alter table public.payments add column if not exists deposited_at date;
alter table public.expense_payments add column if not exists reference text;
alter table public.expense_payments add column if not exists cheque_type text check (cheque_type in ('pdc','cpc'));
alter table public.expense_payments add column if not exists cheque_due_date date;
alter table public.expense_payments add column if not exists deposited  boolean not null default false;
alter table public.expense_payments add column if not exists deposited_at date;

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

-- =====================================================================
--  الدفعة ١: تكلفة بمتوسط مرجّح، دفعات المصاريف، الجرد، قفل الشهر
-- =====================================================================
alter table public.materials add column if not exists avg_cost  numeric(14,6) not null default 0;  -- متوسط مرجّح لوحدة القياس (جرام/مل/قطعة)
alter table public.materials add column if not exists last_cost numeric(14,6) not null default 0;  -- آخر سعر شراء
update public.materials set avg_cost = purchase_price / nullif(price_per, 0) where avg_cost = 0 and purchase_price > 0;

alter table public.order_items add column if not exists cost_snapshot numeric(12,4);  -- تكلفة البوكس الواحد وقت التسليم (مجمّدة)

alter table public.expenses add column if not exists kind        text not null default 'opex' check (kind in ('goods','opex','capital'));
alter table public.expenses add column if not exists reminder_sent_at date;  -- آخر يوم اتبعت فيه تذكير للمورد ده
alter table public.expenses add column if not exists group_name  text;
alter table public.expenses add column if not exists due_date    date;
alter table public.expenses add column if not exists material_id uuid references public.materials on delete set null;
alter table public.expenses add column if not exists qty         numeric(14,2);                       -- كمية الشراء بوحدة الخامة الأساسية
alter table public.expenses add column if not exists meta        jsonb not null default '{}'::jsonb;  -- منصة/حملة التسويق وغيره
alter table public.expenses add column if not exists cheque_type text check (cheque_type in ('pdc','cpc'));
alter table public.expenses add column if not exists cheque_due_date date;
alter table public.expenses add column if not exists deposited  boolean not null default false;
alter table public.expenses add column if not exists deposited_at date;
-- ملاحظة: عمود paid القديم مبقاش بيتستخدم — "اتدفع" بيتحسب من expense_payments.

create table if not exists public.expense_payments (
  id          uuid primary key default gen_random_uuid(),
  expense_id  uuid not null references public.expenses on delete cascade,
  amount      numeric(12,2) not null check (amount > 0),
  method      text not null default 'cash' check (method in ('cash','transfer','cheque','card','other')),
  paid_at     date not null default current_date,
  reference   text,      -- رقم الشيك / رقم التحويل
  cheque_type text check (cheque_type in ('pdc','cpc')),
  cheque_due_date date,
  deposited   boolean not null default false,
  deposited_at date,
  note        text,
  created_by  uuid references public.profiles default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists expense_payments_exp_idx on public.expense_payments (expense_id);
-- المصاريف القديمة المدفوعة تاخد دفعة كاملة (مرة واحدة)
insert into public.expense_payments (expense_id, amount, method, paid_at)
select e.id, e.amount, case when e.payment_method in ('cash','transfer','cheque','card') then e.payment_method else 'other' end, coalesce(e.paid_at, e.expense_date)
from public.expenses e where e.paid and not exists (select 1 from public.expense_payments p where p.expense_id = e.id);

create table if not exists public.month_locks (
  month      text primary key check (month ~ '^\d{4}-\d{2}$'),
  locked_by  uuid references public.profiles default auth.uid(),
  locked_at  timestamptz not null default now()
);
create table if not exists public.inventory_counts (
  id          uuid primary key default gen_random_uuid(),
  month       text not null check (month ~ '^\d{4}-\d{2}$'),
  material_id uuid not null references public.materials on delete cascade,
  qty         numeric(14,2) not null check (qty >= 0),
  value       numeric(14,2) not null default 0,
  counted_by  uuid references public.profiles default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (month, material_id)
);

alter table public.expense_payments enable row level security;
alter table public.month_locks      enable row level security;
alter table public.inventory_counts enable row level security;
drop policy if exists p_expense_payments_adm on public.expense_payments;
create policy p_expense_payments_adm on public.expense_payments for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_inventory_counts_adm on public.inventory_counts;
create policy p_inventory_counts_adm on public.inventory_counts for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_month_locks_sel on public.month_locks;
create policy p_month_locks_sel on public.month_locks for select using (public.is_staff());   -- الكتابة من خلال الدوال بس

-- ---- قفل الشهر: أي تعديل على أوردرات/مصاريف/جرد شهر مقفول بيترفض ----
create or replace function public._month_locked(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from month_locks where month = to_char(d, 'YYYY-MM'))
$$;
create or replace function public.trg_lock_orders() returns trigger language plpgsql as $$
begin
  if tg_op in ('UPDATE','DELETE') and public._month_locked(old.delivery_date) then
    raise exception 'شهر % مقفول — المالك بس يقدر يفتحه', to_char(old.delivery_date, 'YYYY-MM'); end if;
  if tg_op in ('INSERT','UPDATE') and public._month_locked(new.delivery_date) then
    raise exception 'شهر % مقفول — المالك بس يقدر يفتحه', to_char(new.delivery_date, 'YYYY-MM'); end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create or replace function public.trg_lock_expenses() returns trigger language plpgsql as $$
begin
  if tg_op in ('UPDATE','DELETE') and public._month_locked(old.expense_date) then
    raise exception 'شهر % مقفول — المالك بس يقدر يفتحه', to_char(old.expense_date, 'YYYY-MM'); end if;
  if tg_op in ('INSERT','UPDATE') and public._month_locked(new.expense_date) then
    raise exception 'شهر % مقفول — المالك بس يقدر يفتحه', to_char(new.expense_date, 'YYYY-MM'); end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create or replace function public.trg_lock_counts() returns trigger language plpgsql as $$
declare m text := coalesce(new.month, old.month);
begin
  if public._month_locked((m || '-01')::date) then raise exception 'شهر % مقفول — المالك بس يقدر يفتحه', m; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists lock_orders   on public.orders;
create trigger lock_orders   before insert or update or delete on public.orders           for each row execute function public.trg_lock_orders();
drop trigger if exists lock_expenses on public.expenses;
create trigger lock_expenses before insert or update or delete on public.expenses         for each row execute function public.trg_lock_expenses();
drop trigger if exists lock_counts   on public.inventory_counts;
create trigger lock_counts   before insert or update or delete on public.inventory_counts for each row execute function public.trg_lock_counts();

create or replace function public.lock_month(p_month text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  insert into month_locks (month, locked_by) values (p_month, auth.uid()) on conflict do nothing;
  perform public.log_event('month_locked', jsonb_build_object('month', p_month));
end $$;
create or replace function public.unlock_month(p_month text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'owner' then raise exception 'المالك بس يقدر يفتح شهر مقفول'; end if;
  delete from month_locks where month = p_month;
  perform public.log_event('month_unlocked', jsonb_build_object('month', p_month));
end $$;

-- ---- تجميد تكلفة الأوردر وقت التسليم ----
create or replace function public._freeze_costs(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  update order_items oi set cost_snapshot = (
    select coalesce(sum(bi.qty * case when m.avg_cost > 0 then m.avg_cost else coalesce(m.purchase_price / nullif(m.price_per, 0), 0) end), 0)
    from box_items bi join materials m on m.id = bi.material_id where bi.box_id = oi.box_id)
  where oi.order_id = p_order;
end $$;

-- ---- تسجيل مصروف (ولو خامة مربوطة بالمخزون: يزوّد المخزون ويحدّث متوسط التكلفة) ----
alter table public.expenses add column if not exists vat_amount numeric(12,2) not null default 0 check (vat_amount >= 0);   -- VAT المسجّل على المشتريات (20261216_vat)
create or replace function public.record_expense(p_expense jsonb, p_deposit numeric default 0, p_method text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_amt numeric := (p_expense->>'amount')::numeric;
  v_mat uuid := nullif(p_expense->>'material_id','')::uuid; v_qty numeric := nullif(p_expense->>'qty','')::numeric;
  v_date date := coalesce(nullif(p_expense->>'expense_date','')::date, current_date);
  v_credit boolean := coalesce(p_expense->>'payment_method','cash') = 'credit';
  v_pay numeric; v_m materials%rowtype; v_unit numeric; v_avg numeric;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'اكتب المبلغ'; end if;
  insert into expenses (expense_date, category, group_name, kind, description, amount, supplier_id, vehicle_id, order_id,
                        material_id, qty, meta, payment_method, due_date, reference, notes, paid, vat_amount)
  values (v_date, p_expense->>'category', p_expense->>'group_name', coalesce(nullif(p_expense->>'kind',''),'opex'),
          p_expense->>'description', v_amt, nullif(p_expense->>'supplier_id','')::uuid, nullif(p_expense->>'vehicle_id','')::uuid,
          nullif(p_expense->>'order_id','')::uuid, v_mat, v_qty, coalesce(p_expense->'meta','{}'::jsonb),
          coalesce(p_expense->>'payment_method','cash'), nullif(p_expense->>'due_date','')::date,
          p_expense->>'reference', p_expense->>'notes', false,
          least(greatest(coalesce(nullif(p_expense->>'vat_amount','')::numeric, 0), 0), v_amt))
  returning id into v_id;

  v_pay := case when v_credit then least(greatest(coalesce(p_deposit,0),0), v_amt) else v_amt end;
  if v_pay > 0 then
    insert into expense_payments (expense_id, amount, method, paid_at)
    values (v_id, v_pay, case when v_credit then coalesce(p_method,'cash') else p_expense->>'payment_method' end, v_date);
  end if;

  if v_mat is not null and v_qty > 0 then
    select * into v_m from materials where id = v_mat for update;
    v_unit := v_amt / v_qty;
    v_avg := case when v_m.stock > 0 and v_m.avg_cost > 0 then (v_m.stock * v_m.avg_cost + v_qty * v_unit) / (v_m.stock + v_qty) else v_unit end;
    update materials set avg_cost = v_avg, last_cost = v_unit where id = v_mat;
    insert into stock_movements (material_id, delta, kind, unit_cost, note, created_by, created_by_name)
    values (v_mat, v_qty, 'receive', v_unit, 'مشتريات (مصروف)', auth.uid(), public.my_name());
  end if;
  perform public.log_event('expense_recorded', jsonb_build_object('amount', v_amt, 'category', p_expense->>'category'));
  return v_id;
end $$;

create or replace function public.pay_expense(p_expense uuid, p_amount numeric, p_method text default 'cash', p_note text default null, p_date date default current_date)
returns void language plpgsql security definer set search_path = public as $$
declare v_amt numeric; v_paid numeric;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select amount into v_amt from expenses where id = p_expense for update;
  if not found then raise exception 'المصروف غير موجود'; end if;
  select coalesce(sum(amount),0) into v_paid from expense_payments where expense_id = p_expense;
  if p_amount is null or p_amount <= 0 then raise exception 'اكتب المبلغ'; end if;
  if p_amount > v_amt - v_paid + 0.005 then raise exception 'المبلغ أكبر من المتبقي (%)', v_amt - v_paid; end if;
  insert into expense_payments (expense_id, amount, method, paid_at, note) values (p_expense, p_amount, coalesce(p_method,'cash'), p_date, p_note);
  perform public.log_event('expense_paid', jsonb_build_object('expense_id', p_expense, 'amount', p_amount));
end $$;

create or replace function public.delete_expense(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e expenses%rowtype;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into e from expenses where id = p_id;
  if not found then return; end if;
  if e.material_id is not null and coalesce(e.qty,0) > 0 then   -- رجّع المخزون اللي دخل مع الشراء
    insert into stock_movements (material_id, delta, kind, note, created_by, created_by_name)
    values (e.material_id, -e.qty, 'adjust', 'إلغاء مشتريات (مسح مصروف)', auth.uid(), public.my_name());
  end if;
  delete from expenses where id = p_id;
  perform public.log_event('expense_deleted', jsonb_build_object('amount', e.amount, 'category', e.category));
end $$;

create or replace function public.save_counts(p_month text, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  insert into inventory_counts (month, material_id, qty, value, counted_by)
  select p_month, (r->>'material_id')::uuid, (r->>'qty')::numeric,
         round((r->>'qty')::numeric * case when m.avg_cost > 0 then m.avg_cost else coalesce(m.purchase_price / nullif(m.price_per,0), 0) end, 2), auth.uid()
  from jsonb_array_elements(p_rows) r join materials m on m.id = (r->>'material_id')::uuid
  on conflict (month, material_id) do update set qty = excluded.qty, value = excluded.value, counted_by = excluded.counted_by, created_at = now();
  perform public.log_event('counts_saved', jsonb_build_object('month', p_month));
end $$;

update public.settings set data = jsonb_build_object(
  'due_alert_days', 3,
  'expense_groups', jsonb_build_array(
    jsonb_build_object('name','خامات وبضاعة','kind','goods','form','material','items', jsonb_build_array('مكسرات مشكلة (كاجو+لوز+فستق)','فراولة','كيوي','أناناس','شمام/كنتالوب','ميني كيك/معجنة حلوة','رغيف فينو/ساندوتش سمسم طويل','تركي مدخن/لانشون','جبنة شرائح','خس','طماطم','مايونيز/صوص خفيف','مياه','عصير','علب','كراتين')),
    jsonb_build_object('name','تسويق','kind','opex','form','marketing','items', jsonb_build_array('سوشيال ميديا','إعلانات مدفوعة','تصوير ومحتوى','مطبوعات')),
    jsonb_build_object('name','إيجار ومرافق','kind','opex','form','general','items', jsonb_build_array('إيجار','كهرباء ومياه','إنترنت وتليفون')),
    jsonb_build_object('name','مرتبات وعمالة','kind','opex','form','general','items', jsonb_build_array('مرتبات','عمولة','مكافآت')),
    jsonb_build_object('name','نقل وتوصيل','kind','opex','form','general','items', jsonb_build_array('توصيل ونقل')),
    jsonb_build_object('name','صيانة ومعدات','kind','opex','form','general','items', jsonb_build_array('صيانة مطبخ','أدوات ومعدات')),
    jsonb_build_object('name','استهلاك المطبخ','kind','opex','form','general','items', jsonb_build_array('مياه شرب','شاي','قهوة','سكر'))
  )) || data where id = 1;

-- فرض تحديث مجموعات المصاريف على التركيبات الموجودة (شيل المركبات + ضيف خامات المنيو + استهلاك المطبخ)
update public.settings set data = jsonb_set(data, '{expense_groups}', jsonb_build_array(
    jsonb_build_object('name','خامات وبضاعة','kind','goods','form','material','items', jsonb_build_array('مكسرات مشكلة (كاجو+لوز+فستق)','فراولة','كيوي','أناناس','شمام/كنتالوب','ميني كيك/معجنة حلوة','رغيف فينو/ساندوتش سمسم طويل','تركي مدخن/لانشون','جبنة شرائح','خس','طماطم','مايونيز/صوص خفيف','مياه','عصير','علب','كراتين')),
    jsonb_build_object('name','تسويق','kind','opex','form','marketing','items', jsonb_build_array('سوشيال ميديا','إعلانات مدفوعة','تصوير ومحتوى','مطبوعات')),
    jsonb_build_object('name','إيجار ومرافق','kind','opex','form','general','items', jsonb_build_array('إيجار','كهرباء ومياه','إنترنت وتليفون')),
    jsonb_build_object('name','مرتبات وعمالة','kind','opex','form','general','items', jsonb_build_array('مرتبات','عمولة','مكافآت')),
    jsonb_build_object('name','نقل وتوصيل','kind','opex','form','general','items', jsonb_build_array('توصيل ونقل')),
    jsonb_build_object('name','صيانة ومعدات','kind','opex','form','general','items', jsonb_build_array('صيانة مطبخ','أدوات ومعدات')),
    jsonb_build_object('name','استهلاك المطبخ','kind','opex','form','general','items', jsonb_build_array('مياه شرب','شاي','قهوة','سكر'))
  )) where id = 1;

-- =====================================================================
--  الدفعة ٢: تقفيل يوم الكاشير (insert-only — الكتابة من خلال close_day() بس)
-- =====================================================================
create table if not exists public.day_closings (
  id              uuid primary key default gen_random_uuid(),
  date            date not null,
  user_id         uuid references public.profiles default auth.uid(),
  user_name       text,
  expected_count  int not null,       -- عدد الأوردرات المسلّمة حسب السيستم (محسوب في السيرفر)
  confirmed_count int not null,       -- اللي الكاشير أكّده (زي الإمضاء)
  order_ids       uuid[] not null default '{}',
  details         jsonb not null default '{}'::jsonb,   -- أسباب الأوردرات اللي ما اتسلّمتش + البوكسات المسلّمة
  notes           text,
  discrepancy     boolean not null default false,
  created_at      timestamptz not null default now()
);
create unique index if not exists day_closings_date_unique on public.day_closings (date);
create index if not exists day_closings_date_idx on public.day_closings (date);
alter table public.day_closings enable row level security;
drop policy if exists p_day_closings_sel on public.day_closings;
create policy p_day_closings_sel on public.day_closings for select using (public.is_admin() or user_id = auth.uid());
-- مفيش policy للـ insert/update/delete: محدش يقدر يعدّل أو يمسح تقفيل، حتى المالك.

create or replace function public.close_day(p_date date, p_confirmed int, p_notes text default null, p_reasons jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_expected int; v_ids uuid[]; v_p record; v_id uuid; v_boxes jsonb;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  if exists (select 1 from day_closings where date = p_date) then raise exception 'اليوم ده اتقفل قبل كده — المالك/المدير بس يقدروا يصلّحوا تقفيل غلط من السجل'; end if;
  if p_confirmed is null or p_confirmed < 0 then raise exception 'اكتب عدد الأوردرات اللي سلّمتها'; end if;
  select count(*), coalesce(array_agg(id), '{}') into v_expected, v_ids from orders where delivery_date = p_date and status = 'delivered';
  for v_p in select id, order_no from orders where delivery_date = p_date and status not in ('delivered','cancelled') loop
    if coalesce(nullif(trim(p_reasons->>(v_p.id::text)), ''), '') = '' then raise exception 'حدد سبب عدم تسليم أوردر #%', v_p.order_no; end if;
  end loop;
  if p_confirmed <> v_expected and coalesce(trim(p_notes), '') = '' then
    raise exception 'العدد (%) مختلف عن السيستم (%) — اكتب السبب', p_confirmed, v_expected; end if;
  select coalesce(jsonb_object_agg(box_name, q), '{}'::jsonb) into v_boxes from (
    select oi.box_name, sum(oi.qty) q from order_items oi join orders o on o.id = oi.order_id
    where o.delivery_date = p_date and o.status = 'delivered' group by oi.box_name) x;
  insert into day_closings (date, user_id, user_name, expected_count, confirmed_count, order_ids, details, notes, discrepancy)
  values (p_date, auth.uid(), public.my_name(), v_expected, p_confirmed, v_ids,
          jsonb_build_object('reasons', coalesce(p_reasons, '{}'::jsonb), 'boxes', v_boxes), p_notes, p_confirmed <> v_expected)
  returning id into v_id;
  perform public.log_event('day_closed', jsonb_build_object('date', p_date, 'expected', v_expected, 'confirmed', p_confirmed, 'discrepancy', p_confirmed <> v_expected));
  return v_id;
end $$;

-- =====================================================================
--  الدفعة ٣: الدخول بالإيميل + OTP، والمستخدمين بالدعوة
-- =====================================================================
alter table public.profiles add column if not exists email text;
alter table public.profiles drop constraint if exists profiles_username_key;       -- المستخدم بقى بالإيميل
create unique index if not exists profiles_email_key on public.profiles (lower(email));
update public.profiles p set email = lower(u.email) from auth.users u where u.id = p.id and p.email is null;

-- (جدول staff_invites متعرّف فوق قبل الـtrigger)
alter table public.staff_invites enable row level security;
drop policy if exists p_staff_invites_adm on public.staff_invites;
create policy p_staff_invites_adm on public.staff_invites for all
  using (public.is_admin() and (role <> 'owner' or public.my_role() = 'owner'))
  with check (public.is_admin() and (role <> 'owner' or public.my_role() = 'owner'));   -- دعوة مالك: للمالك بس

-- الواجهة بتسأل قبل ما تبعت الكود: مدعو؟ (عشان الإيميلات الغريبة ما تاخدش من حصة الإرسال)
create or replace function public.login_allowed(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_invites where email = lower(trim(p_email)))
      or exists (select 1 from profiles where lower(email) = lower(trim(p_email)) and active and role <> 'pending')
      or (not exists (select 1 from profiles) and not exists (select 1 from staff_invites))
$$;
grant execute on function public.login_allowed(text) to anon, authenticated;

-- تقوية: المدير ما يقدرش يرقّي حد لمالك ولا يعدّل مالك
drop policy if exists p_profiles_upd on public.profiles;
create policy p_profiles_upd on public.profiles for update
  using (public.is_admin() and (role <> 'owner' or public.my_role() = 'owner'))
  with check (public.is_admin() and (role <> 'owner' or public.my_role() = 'owner'));

-- =====================================================================
--  دفعة أ: حساب العملاء (بيانات العميل بتتحط مرة وبتتربط بأوردراته)
-- =====================================================================
create table if not exists public.customers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  company       text,
  title         text,              -- المسمى الوظيفي (مدير مشتريات...)
  phone         text,
  email         text,
  address       text,
  notes         text,
  credit_limit  numeric(12,2),     -- حد الكريديت (اختياري)
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index if not exists customers_phone_idx on public.customers (phone);
alter table public.orders add column if not exists customer_id uuid references public.customers on delete set null;
create index if not exists orders_customer_idx on public.orders (customer_id);

alter table public.customers enable row level security;
drop policy if exists p_customers_adm on public.customers;
create policy p_customers_adm on public.customers for all using (public.is_admin()) with check (public.is_admin());

-- الأوردرات القديمة: نعمل عميل لكل (اسم + شركة + تليفون) ونربطهم (بيتنفذ مرة وبعدين ما بيعملش حاجة)
insert into public.customers (name, company, phone)
select distinct on (lower(customer_name), lower(coalesce(company,'')), coalesce(customer_phone,'')) customer_name, nullif(company,''), nullif(customer_phone,'')
from public.orders where customer_id is null;
update public.orders o set customer_id = c.id from public.customers c
where o.customer_id is null and c.name = o.customer_name and coalesce(c.company,'') = coalesce(o.company,'') and coalesce(c.phone,'') = coalesce(o.customer_phone,'');

-- =====================================================================
--  دفعة ب: موردين موسّعين + وحدات مفتوحة + مقاسات/خصائص الخامات
-- =====================================================================
alter table public.suppliers add column if not exists email   text;
alter table public.suppliers add column if not exists address text;
-- suppliers.kind نص حر (من غير check) — النوع بتكتبه بنفسك

alter table public.materials add column if not exists specs jsonb not null default '{}'::jsonb;   -- خصائص حرة: {"المقاس":"8×8 سم","السعة":"200 مل",...}
alter table public.materials add column if not exists packs jsonb not null default '[]'::jsonb;   -- وحدات شراء حرة: [{"name":"كرتونة","size":24}] (size بوحدة الخامة الأساسية)

create table if not exists public.supplier_items (
  id          uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers on delete cascade,
  name        text not null,
  material_id uuid references public.materials on delete set null,   -- ربط اختياري بصنف في المخزون
  unit        text,                                                    -- وحدة البيع: نص حر (كجم، كرتونة، قطعة…)
  price       numeric(12,2),
  notes       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists supplier_items_sup_idx on public.supplier_items (supplier_id);
alter table public.supplier_items enable row level security;
drop policy if exists p_supplier_items_adm on public.supplier_items;
create policy p_supplier_items_adm on public.supplier_items for all using (public.is_admin()) with check (public.is_admin());

-- =====================================================================
--  دفعة ج: دور "محاسب" — قراءة فقط للحسابات (مفيش أي كتابة)
-- =====================================================================
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner','manager','cashier','accountant','pending'));
alter table public.staff_invites drop constraint if exists staff_invites_role_check;
alter table public.staff_invites add constraint staff_invites_role_check check (role in ('owner','manager','cashier','accountant'));

create or replace function public.is_finance() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('owner','manager','accountant'), false)
$$;
create or replace function public.is_accountant() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'accountant', false)
$$;

-- المحاسب يقدر يسجّل دخوله في سجل النشاط (الكتابة التانية كلها ممنوعة)
create or replace function public.log_event(p_action text, p_details jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_staff() or public.is_accountant()) then raise exception 'not allowed'; end if;
  insert into activity_log (user_id, user_name, role, action, details)
  values (auth.uid(), public.my_name(), public.my_role(), p_action, p_details);
end $$;

-- جداول العمليات اللي كان بيقراها الستاف: المحاسب كمان يقراها (أوردرات، بوكسات، خامات للتكلفة، إعدادات)
do $$ declare t text; begin
  foreach t in array array['orders','order_items','boxes','box_items','materials','settings'] loop
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_sel', t);
    execute format('create policy %I on public.%I for select using (public.is_staff() or public.is_accountant())', 'p_'||t||'_sel', t);
  end loop;
  -- جداول الحسابات: قراءة للمحاسب (الكتابة للمالك/المدير بس من policies الموجودة)
  foreach t in array array['payments','dues','expenses','expense_payments','suppliers','supplier_items','customers','vehicles','inventory_counts'] loop
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_acct', t);
    execute format('create policy %I on public.%I for select using (public.is_accountant())', 'p_'||t||'_acct', t);
  end loop;
end $$;
drop policy if exists p_month_locks_sel on public.month_locks;
create policy p_month_locks_sel on public.month_locks for select using (public.is_staff() or public.is_accountant());

-- المحاسب مايشوفش مرتب كل موظف: بس إجمالي المرتبات الشهري (بيتحسب هنا في السيرفر)
create or replace function public.payroll_totals() returns table(month text, total numeric)
language sql stable security definer set search_path = public as $$
  select to_char(m, 'YYYY-MM'),
    coalesce((select sum(e.monthly_salary) from employees e where e.active and (e.start_date is null or to_char(e.start_date,'YYYY-MM') <= to_char(m,'YYYY-MM'))), 0)
    + coalesce((select sum(case when a.kind = 'bonus' then a.amount else -a.amount end) from hr_adjustments a join employees e on e.id = a.employee_id
                where e.active and (e.start_date is null or to_char(e.start_date,'YYYY-MM') <= to_char(m,'YYYY-MM')) and to_char(a.month,'YYYY-MM') = to_char(m,'YYYY-MM')), 0)
  from generate_series(date_trunc('month', current_date) - interval '36 months', date_trunc('month', current_date), interval '1 month') m
  where public.is_finance()
$$;

-- =====================================================================
--  دفعة هـ: الأجهزة المعتمدة + IP ثابت اختياري لكل مستخدم
--  الفحص بيحصل في السيرفر مع كل طلب (my_role): من غير جهاز معتمد/IP صح = ولا بيانات.
-- =====================================================================
alter table public.profiles add column if not exists max_devices int not null default 1 check (max_devices between 1 and 20);
alter table public.profiles add column if not exists allowed_ip  text;     -- IP واحد أو أكتر مفصولين بفاصلة. فاضي = من أي مكان
alter table public.profiles add column if not exists last_login_at timestamptz;  -- للجلسة ١٢ ساعة (مفروضة من السيرفر، مش بس من المتصفح)
update public.profiles set last_login_at = now() where last_login_at is null;    -- ما يقفلش على مستخدمين موجودين وقت الترقية

create or replace function public.touch_login() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  update profiles set last_login_at = now() where id = auth.uid();
end $$;

create table if not exists public.user_devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles on delete cascade,
  device_hash  text not null,                 -- SHA-256 لتوكن عشوائي محفوظ على الجهاز (التوكن نفسه ما بيتخزنش هنا)
  label        text,                          -- مثال: Safari على Mac
  ip           text,                          -- آخر IP شوفناه
  status       text not null default 'pending' check (status in ('pending','approved','revoked')),
  first_seen   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  approved_by  uuid references public.profiles,
  approved_at  timestamptz,
  unique (user_id, device_hash)
);
alter table public.user_devices enable row level security;
drop policy if exists p_user_devices_sel on public.user_devices;
create policy p_user_devices_sel on public.user_devices for select using (user_id = auth.uid() or public.is_admin());
-- مفيش policy كتابة: الاعتماد والإلغاء من خلال الدوال بس

-- بنقرا IP العميل من cf-connecting-ip بس — الهيدر ده Cloudflare (اللي وراه Supabase) هو اللي
-- بيحطه ويستبدل أي قيمة العميل حاول يبعتها، فمينفعش حد يزوّره. ما بنثقش في x-forwarded-for
-- لوحده لأن العميل بيقدر يحطه بنفسه في الطلب ويتجاوز به تقييد الـIP (ثغرة انتحال).
create or replace function public.client_ip() returns text language sql stable as $$
  select nullif(trim((nullif(current_setting('request.headers', true), '')::json)->>'cf-connecting-ip'), '')
$$;
create or replace function public.device_hash() returns text language sql stable as $$
  select nullif((nullif(current_setting('request.headers', true), '')::json)->>'x-bfb-device', '')
$$;

-- my_role: بيرجّع الدور بس لو الجهاز معتمد، والـIP مسموح، والجلسة لسه في حدود ١٢ ساعة من آخر دخول
-- (مفروضة هنا في السيرفر — مش بس بتوقيت المتصفح اللي أي حد معاه الـtoken يقدر يتخطاه)
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select p.role from profiles p
  where p.id = auth.uid() and p.active
    and (p.role = 'pending'
         or not coalesce((select (data->>'device_lock')::boolean from settings where id = 1), true)
         or exists (select 1 from user_devices d where d.user_id = p.id and d.status = 'approved' and d.device_hash = public.device_hash()))
    and (coalesce(p.allowed_ip, '') = '' or public.client_ip() = any (string_to_array(replace(p.allowed_ip, ' ', ''), ',')))
    and (p.role = 'pending' or p.last_login_at is null or now() - p.last_login_at < interval '30 days')
$$;

-- الواجهة بتنادي ده بعد كل دخول وعند فتح التطبيق: بيسجّل الجهاز ويقول حالته
create or replace function public.register_device(p_label text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_hash text := public.device_hash(); v_ip text := public.client_ip(); v_p profiles%rowtype; v_d user_devices%rowtype; v_status text; v_name text;
begin
  if v_uid is null then raise exception 'not allowed'; end if;
  if v_hash is null then raise exception 'الجهاز مش معرّف — حدّث الصفحة وجرّب تاني'; end if;
  select * into v_p from profiles where id = v_uid and active;
  if not found or v_p.role = 'pending' then return jsonb_build_object('status', 'no_access'); end if;
  v_name := coalesce(v_p.full_name, v_p.username);
  if coalesce(v_p.allowed_ip, '') <> '' and not (v_ip = any (string_to_array(replace(v_p.allowed_ip, ' ', ''), ','))) then
    insert into activity_log (user_id, user_name, role, action, details) values (v_uid, v_name, v_p.role, 'login_blocked_ip', jsonb_build_object('ip', v_ip));
    return jsonb_build_object('status', 'ip_blocked', 'ip', v_ip);
  end if;
  select * into v_d from user_devices where user_id = v_uid and device_hash = v_hash for update;
  if found then
    update user_devices set last_seen = now(), ip = v_ip, label = coalesce(p_label, label) where id = v_d.id;
    v_status := v_d.status;
  elsif not exists (select 1 from user_devices where user_id = v_uid and status = 'approved') then
    insert into user_devices (user_id, device_hash, label, ip, status, approved_at) values (v_uid, v_hash, p_label, v_ip, 'approved', now());
    insert into activity_log (user_id, user_name, role, action, details) values (v_uid, v_name, v_p.role, 'device_registered', jsonb_build_object('label', p_label, 'ip', v_ip));
    v_status := 'approved';
  else
    insert into user_devices (user_id, device_hash, label, ip, status) values (v_uid, v_hash, p_label, v_ip, 'pending');
    insert into activity_log (user_id, user_name, role, action, details) values (v_uid, v_name, v_p.role, 'device_pending', jsonb_build_object('label', p_label, 'ip', v_ip));
    v_status := 'pending';
  end if;
  if not coalesce((select (data->>'device_lock')::boolean from settings where id = 1), true) then v_status := 'approved'; end if;
  return jsonb_build_object('status', v_status, 'ip', v_ip);
end $$;

create or replace function public.approve_device(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_d user_devices%rowtype; v_p profiles%rowtype;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into v_d from user_devices where id = p_id; if not found then raise exception 'الجهاز غير موجود'; end if;
  select * into v_p from profiles where id = v_d.user_id;
  if v_p.role = 'owner' and public.my_role() <> 'owner' then raise exception 'أجهزة المالك للمالك بس'; end if;
  if v_d.status <> 'approved' and (select count(*) from user_devices where user_id = v_d.user_id and status = 'approved') >= v_p.max_devices then
    raise exception 'وصل للحد الأقصى (%) أجهزة — الغي جهاز أو زوّد الحد', v_p.max_devices; end if;
  update user_devices set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_id;
  perform public.log_event('device_approved', jsonb_build_object('user', v_p.full_name, 'label', v_d.label));
end $$;

create or replace function public.revoke_device(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_d user_devices%rowtype; v_p profiles%rowtype;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into v_d from user_devices where id = p_id; if not found then return; end if;
  select * into v_p from profiles where id = v_d.user_id;
  if v_p.role = 'owner' and public.my_role() <> 'owner' then raise exception 'أجهزة المالك للمالك بس'; end if;
  update user_devices set status = 'revoked' where id = p_id;
  perform public.log_event('device_revoked', jsonb_build_object('user', v_p.full_name, 'label', v_d.label));
end $$;

create or replace function public.set_user_security(p_user uuid, p_max int, p_ip text) returns void
language plpgsql security definer set search_path = public as $$
declare v_p profiles%rowtype;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into v_p from profiles where id = p_user; if not found then raise exception 'المستخدم غير موجود'; end if;
  if v_p.role = 'owner' and public.my_role() <> 'owner' then raise exception 'إعدادات المالك للمالك بس'; end if;
  if p_max < 1 or p_max > 20 then raise exception 'عدد الأجهزة من ١ لـ ٢٠'; end if;
  update profiles set max_devices = p_max, allowed_ip = nullif(replace(trim(coalesce(p_ip, '')), ' ', ''), '') where id = p_user;
  perform public.log_event('security_changed', jsonb_build_object('user', v_p.full_name, 'max', p_max, 'ip', nullif(trim(coalesce(p_ip, '')), '')));
end $$;

update public.settings set data = jsonb_build_object('device_lock', true) || data where id = 1;
-- تثبيت للتركيبات القديمة: لو فيه مالك موجود بالفعل، قفل نافذة "أول حساب = مالك" نهائيًا
update public.settings set data = jsonb_set(data, '{owner_claimed}',
  to_jsonb(coalesce((data->>'owner_claimed')::boolean, false) or exists (select 1 from profiles where role = 'owner')))
  where id = 1;

-- =====================================================================
--  إصلاح مهم: صلاحيات الجداول الأساسية (GRANT) لدور authenticated
--  من غيره Postgres بيرفض أي قراءة/كتابة حتى لو الـRLS بتسمح — النظام كان
--  هيفضل "Permission denied" حتى للمالك. الـRLS فوق هي اللي بتحدد مين يشوف
--  إيه بالظبط؛ الصلاحية دي شرط أساسي قبلها بس، ومش بتوسّع أي حاجة.
--  anon عمدًا من غير صلاحيات جداول خالص — قبل تسجيل الدخول مفيش قراءة بيانات.
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- =====================================================================
--  الفرص (Leads): استفسارات من الموقع — بتتسجل من edge function بالـservice role،
--  مش من الواجهة مباشرة، فمفيش داعي لصلاحية anon/authenticated على الجدول ده.
-- =====================================================================
create table if not exists public.leads (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text,
  email       text,
  company     text,
  message     text,
  boxes       int,                  -- عدد البوكسات المطلوب لو مذكور في الاستفسار
  source      text not null default 'website',   -- الموقع / حملة إعلانية / غيره
  status      text not null default 'new' check (status in ('new','contacted','quoted','won','lost')),
  notes       text,
  converted_customer_id uuid references public.customers on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists leads_status_idx on public.leads (status);
alter table public.leads enable row level security;
drop policy if exists p_leads_staff on public.leads;
create policy p_leads_staff on public.leads for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.update_lead(p_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update leads set
    status = coalesce(p_patch->>'status', status),
    notes = coalesce(p_patch->>'notes', notes),
    converted_customer_id = coalesce(nullif(p_patch->>'converted_customer_id','')::uuid, converted_customer_id),
    updated_at = now()
  where id = p_id;
end $$;
grant execute on function public.update_lead(uuid, jsonb) to authenticated;

-- =====================================================================
--  بند ٣: الفرص (Leads) تبقى Pipeline حقيقي + ربط n8n
--  (شركة + أكتر من جهة اتصال + سجل تغيير المراحل + حقول الـAgents + طابور Webhooks للـn8n)
-- =====================================================================

-- حقول الـAgents على الفرصة: outreach_status نص حر عمدًا (مش check) عشان يتطور مع الـn8n workflows
-- من غير ما نحتاج migration كل مرة. القيم المتوقعة دلوقتي: new, researched, drafted, approved,
-- in_conversation, replied, paused, meeting_booked, won, lost — بس السيرفر مايفرضهاش.
alter table public.leads add column if not exists outreach_status text not null default 'new';
alter table public.leads add column if not exists research_context text;       -- ملخص بحث الـResearch Agent
alter table public.leads add column if not exists generated_subject text;      -- عنوان الإيميل اللي الـAgent سوّده
alter table public.leads add column if not exists generated_body text;         -- متن الإيميل اللي الـAgent سوّده
alter table public.leads add column if not exists next_action text;            -- الخطوة الجاية (حر)
alter table public.leads add column if not exists next_action_due_date date;
alter table public.leads add column if not exists assigned_to text;            -- اسم حر (زي attributed_to في الأوردرات)
alter table public.leads add column if not exists loss_reason text;
alter table public.leads add column if not exists quote_amount numeric(12,2);
alter table public.leads add column if not exists event_date date;             -- تاريخ المناسبة اللي العميل محتاج الكاترينج ليها
alter table public.leads add column if not exists expected_headcount int;      -- العدد المتوقع للمناسبة
create index if not exists leads_outreach_status_idx on public.leads (outreach_status);

-- أكتر من جهة اتصال لنفس الشركة (اسم الفرصة name/phone/email نفسه بيفضل "جهة الاتصال الأساسية")
create table if not exists public.lead_contacts (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads on delete cascade,
  name        text not null,
  title       text,
  phone       text,
  email       text,
  is_primary  boolean not null default false,
  notes       text,
  created_at  timestamptz not null default now()
);
create index if not exists lead_contacts_lead_idx on public.lead_contacts (lead_id);
alter table public.lead_contacts enable row level security;
drop policy if exists p_lead_contacts_adm on public.lead_contacts;
create policy p_lead_contacts_adm on public.lead_contacts for all using (public.is_admin()) with check (public.is_admin());

-- سجل تغييرات المرحلة (status / outreach_status) — بيتسجّل تلقائيًا من trigger، مفيش كتابة يدوية
create table if not exists public.lead_stage_history (
  id          bigserial primary key,
  lead_id     uuid not null references public.leads on delete cascade,
  field       text not null,     -- 'status' أو 'outreach_status'
  from_value  text,
  to_value    text,
  changed_by  text,              -- اسم المستخدم من الواجهة، أو 'n8n'/'system' لو من الـservice role
  created_at  timestamptz not null default now()
);
create index if not exists lead_stage_history_lead_idx on public.lead_stage_history (lead_id);
alter table public.lead_stage_history enable row level security;
drop policy if exists p_lead_stage_history_sel on public.lead_stage_history;
create policy p_lead_stage_history_sel on public.lead_stage_history for select using (public.is_admin());

-- طابور Webhooks للـn8n: الدالة الطرفية (edge function مجدولة بالـCRON_SECRET) بتفضّي الطابور ده
-- وتبعت كل صف لرابط الـn8n المظبوط في الإعدادات. التصميم ده (طابور + تفضية دورية) أضمن من نداء مباشر
-- وقت الحدث، لأنه بيضمن وصول كل حدث حتى لو n8n كان واقع وقتها.
create table if not exists public.webhook_queue (
  id          bigserial primary key,
  kind        text not null check (kind in ('outreach_approved','order_delivered')),
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  attempts    int not null default 0,
  last_error  text
);
create index if not exists webhook_queue_pending_idx on public.webhook_queue (kind) where sent_at is null;
alter table public.webhook_queue enable row level security;
drop policy if exists p_webhook_queue_sel on public.webhook_queue;
create policy p_webhook_queue_sel on public.webhook_queue for select using (public.is_admin());

grant select, insert, update, delete on table public.lead_contacts, public.lead_stage_history, public.webhook_queue to authenticated;

-- trigger: أي تغيير في status/outreach_status على الفرصة بيتسجّل في السجل، ولما outreach_status
-- يبقى 'approved' بيتحط حدث في طابور الـwebhooks (Outreach Agent يبدأ من ناحية n8n)
create or replace function public.trg_lead_stage_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into lead_stage_history (lead_id, field, from_value, to_value, changed_by)
    values (new.id, 'status', old.status, new.status, coalesce(public.my_name(), 'n8n'));
  end if;
  if new.outreach_status is distinct from old.outreach_status then
    insert into lead_stage_history (lead_id, field, from_value, to_value, changed_by)
    values (new.id, 'outreach_status', old.outreach_status, new.outreach_status, coalesce(public.my_name(), 'n8n'));
    if new.outreach_status = 'approved' then
      insert into webhook_queue (kind, payload) values ('outreach_approved', jsonb_build_object(
        'lead_id', new.id, 'name', new.name, 'company', new.company, 'email', new.email, 'phone', new.phone,
        'generated_subject', new.generated_subject, 'generated_body', new.generated_body));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists lead_stage_log on public.leads;
create trigger lead_stage_log after update on public.leads for each row execute function public.trg_lead_stage_log();

-- trigger: أوردر يتسلّم → حدث في طابور الـwebhooks (متابعة بعد ٢٤ ساعة من ناحية n8n)
create or replace function public.trg_order_delivered_webhook() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    insert into webhook_queue (kind, payload) values ('order_delivered', jsonb_build_object(
      'order_id', new.id, 'order_no', new.order_no, 'customer_name', new.customer_name, 'company', new.company,
      'customer_phone', new.customer_phone, 'delivery_date', new.delivery_date, 'total', new.total));
  end if;
  return new;
end $$;
drop trigger if exists order_delivered_webhook on public.orders;
create trigger order_delivered_webhook after update on public.orders for each row execute function public.trg_order_delivered_webhook();

-- update_lead: نسخة موسّعة تدعم حقول الـPipeline والـAgents الجديدة
create or replace function public.update_lead(p_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update leads set
    status = coalesce(p_patch->>'status', status),
    outreach_status = coalesce(p_patch->>'outreach_status', outreach_status),
    company = coalesce(nullif(p_patch->>'company',''), company),
    notes = coalesce(p_patch->>'notes', notes),
    assigned_to = coalesce(nullif(p_patch->>'assigned_to', ''), assigned_to),
    research_context = coalesce(p_patch->>'research_context', research_context),
    generated_subject = coalesce(p_patch->>'generated_subject', generated_subject),
    generated_body = coalesce(p_patch->>'generated_body', generated_body),
    next_action = coalesce(p_patch->>'next_action', next_action),
    next_action_due_date = coalesce(nullif(p_patch->>'next_action_due_date','')::date, next_action_due_date),
    loss_reason = coalesce(p_patch->>'loss_reason', loss_reason),
    quote_amount = coalesce(nullif(p_patch->>'quote_amount','')::numeric, quote_amount),
    event_date = coalesce(nullif(p_patch->>'event_date','')::date, event_date),
    expected_headcount = coalesce(nullif(p_patch->>'expected_headcount','')::int, expected_headcount),
    converted_customer_id = coalesce(nullif(p_patch->>'converted_customer_id','')::uuid, converted_customer_id),
    updated_at = now()
  where id = p_id;
end $$;

-- n8n Research Agent بيسجّل فرصة جديدة (+ جهات اتصال اختياريًا) من خلال edge function بسر مشترك،
-- بالـservice role مباشرة على الجدول — مفيش داعي لدالة RPC هنا، الـinsert بيعدّي من خلال الـservice role
-- اللي بيتجاوز الـRLS أصلًا (الـedge function هي طبقة الحماية، راجع supabase/functions/n8n-*).

-- ====================== AI OS Phase 1 (bfb.ai.v1) ======================
-- ======================================================================
-- BFB AI OS — Phase 1 (contract bfb.ai.v1): agent registry, jobs, events, approvals, conversations.
-- Additive only: creates new ai_* tables and functions. Touches no existing table or row.
-- Rollback: see cashier/docs/AI_OS_MASTER_PLAN.md ("Rollback").
-- ======================================================================

create table if not exists public.ai_agents (
  id                 text primary key,                       -- slug, e.g. 'lead_generation'
  name               text not null,
  department         text not null check (department in ('management','sales','procurement','marketing','operations','quality')),
  title              text not null,
  description        text,
  responsibilities   text[] not null default '{}',
  worker             text,                                   -- consolidated workflow this role runs on
  model              text,                                   -- OpenRouter model id, e.g. anthropic/claude-sonnet-...
  workflow_url       text,                                   -- n8n webhook; null = Not Configured; 'mock://echo' = test double
  enabled            boolean not null default false,
  paused             boolean not null default false,
  instructions       text,
  daily_budget_usd   numeric(10,2) not null default 1,
  monthly_budget_usd numeric(10,2) not null default 20,
  max_tasks_per_day  int not null default 20,
  max_retries        int not null default 2,
  approval_actions   text[] not null default '{}',           -- actions that always need human approval
  external_comm      boolean not null default false,         -- may this agent contact people outside BFB at all
  tools              text[] not null default '{}',
  sort               int not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.ai_jobs (
  id                  uuid primary key default gen_random_uuid(),
  trace_id            uuid not null default gen_random_uuid(),
  parent_job_id       uuid references public.ai_jobs on delete set null,
  agent_id            text not null references public.ai_agents,
  title               text not null,
  input               jsonb not null default '{}'::jsonb,
  status              text not null default 'queued' check (status in ('queued','dispatched','running','awaiting_approval','succeeded','failed','cancel_requested','cancelled')),
  progress            int check (progress between 0 and 100),
  idempotency_key     text unique,
  retry_count         int not null default 0,
  test_mode           boolean not null default true,
  output_summary      text,
  output              jsonb,
  artifacts           jsonb not null default '[]'::jsonb,
  sources             jsonb not null default '[]'::jsonb,
  error               jsonb,
  model               text,
  input_tokens        int,
  output_tokens       int,
  cost_estimated_usd  numeric(12,6),
  cost_actual_usd     numeric(12,6),
  created_by          uuid references auth.users on delete set null,
  created_at          timestamptz not null default now(),
  dispatched_at       timestamptz,
  started_at          timestamptz,
  finished_at         timestamptz,
  updated_at          timestamptz not null default now()
);
create index if not exists ai_jobs_agent_idx on public.ai_jobs (agent_id, created_at desc);
create index if not exists ai_jobs_trace_idx on public.ai_jobs (trace_id);
create index if not exists ai_jobs_open_idx on public.ai_jobs (status) where status not in ('succeeded','failed','cancelled');

create table if not exists public.ai_job_events (
  id          bigserial primary key,
  event_id    text not null unique,                          -- sender's idempotency key: a resent event is ignored
  job_id      uuid not null references public.ai_jobs on delete cascade,
  trace_id    uuid not null,
  agent_id    text not null,
  type        text not null,
  status      text,                                          -- job status after this event
  message     text,
  data        jsonb not null default '{}'::jsonb,
  source      text not null default 'n8n' check (source in ('n8n','gateway','crm','mock')),
  created_at  timestamptz not null default now()
);
create index if not exists ai_job_events_job_idx on public.ai_job_events (job_id, id);

create table if not exists public.ai_approvals (
  id                 uuid primary key default gen_random_uuid(),
  job_id             uuid not null references public.ai_jobs on delete cascade,
  trace_id           uuid not null,
  agent_id           text not null,
  action             text not null,                          -- e.g. send_sales_email, send_supplier_message, commit_po
  target             text,                                   -- customer / supplier / lead name
  recipients         jsonb not null default '[]'::jsonb,
  content            jsonb not null,                         -- exact content being approved
  supporting         jsonb not null default '{}'::jsonb,
  estimated_cost_usd numeric(12,6),
  purpose            text,
  status             text not null default 'pending' check (status in ('pending','approved','rejected','revision_requested','consumed')),
  decided_by         uuid references auth.users on delete set null,
  decided_at         timestamptz,
  decision_note      text,
  consumed_at        timestamptz,                            -- set once, when the external action is executed
  created_at         timestamptz not null default now()
);
create index if not exists ai_approvals_pending_idx on public.ai_approvals (status) where status = 'pending';

create table if not exists public.ai_messages (
  id          uuid primary key default gen_random_uuid(),
  agent_id    text not null references public.ai_agents,
  role        text not null check (role in ('user','agent','system')),
  body        text not null,
  job_id      uuid references public.ai_jobs on delete set null,
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists ai_messages_agent_idx on public.ai_messages (agent_id, created_at);

-- RLS: owner/manager read everything; all writes go through the functions below.
do $$ declare t text; begin
  foreach t in array array['ai_agents','ai_jobs','ai_job_events','ai_approvals','ai_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'p_'||t||'_sel', t);
    execute format('create policy %I on public.%I for select using (public.is_admin())', 'p_'||t||'_sel', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------- helpers ----------
create or replace function public.ai_kill_switch() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'ai_kill_switch')::boolean from settings where id = 1), false)
$$;
create or replace function public.ai_test_mode() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (data->>'ai_test_mode')::boolean from settings where id = 1), true)   -- on unless explicitly turned off
$$;
create or replace function public._ai_audit(p_action text, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into activity_log (user_id, user_name, role, action, details)
  values (auth.uid(), coalesce(public.my_name(), 'ai-gateway'), coalesce(public.my_role(), 'system'), p_action, p_details)
$$;

-- ---------- CRM-side actions (owner / manager) ----------
create or replace function public.ai_create_job(p_agent text, p_message text, p_parent uuid default null, p_idem text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a ai_agents; j ai_jobs; n_today int; cost_today numeric; v_trace uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if coalesce(trim(p_message), '') = '' then raise exception 'message is empty'; end if;
  if p_idem is not null then
    select * into j from ai_jobs where idempotency_key = p_idem;
    if found then return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', true); end if;
  end if;
  select * into a from ai_agents where id = p_agent;
  if not found then raise exception 'unknown agent %', p_agent; end if;
  if public.ai_kill_switch() then raise exception 'AI emergency stop is on'; end if;
  if coalesce(a.workflow_url, '') = '' then raise exception 'agent % is not configured (no workflow connected)', a.name; end if;
  if not a.enabled then raise exception 'agent % is disabled', a.name; end if;
  if a.paused then raise exception 'agent % is paused', a.name; end if;
  select count(*), sum(coalesce(cost_actual_usd, cost_estimated_usd)) into n_today, cost_today
    from ai_jobs where agent_id = a.id and created_at >= date_trunc('day', now());
  if n_today >= a.max_tasks_per_day then raise exception 'daily task limit reached for % (%)', a.name, a.max_tasks_per_day; end if;
  if coalesce(cost_today, 0) >= a.daily_budget_usd then raise exception 'daily budget reached for % ($%)', a.name, a.daily_budget_usd; end if;
  if p_parent is not null then select trace_id into v_trace from ai_jobs where id = p_parent; end if;
  insert into ai_jobs (trace_id, parent_job_id, agent_id, title, input, idempotency_key, test_mode, model, created_by)
  values (coalesce(v_trace, gen_random_uuid()), p_parent, a.id, left(trim(p_message), 140),
          jsonb_build_object('message', trim(p_message), 'instructions', a.instructions), p_idem, public.ai_test_mode(), a.model, auth.uid())
  returning * into j;
  insert into ai_messages (agent_id, role, body, job_id, created_by) values (a.id, 'user', trim(p_message), j.id, auth.uid());
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, source)
  values ('crm:' || j.id || ':created', j.id, j.trace_id, a.id, 'job.created', 'queued', 'Task created in CRM', 'crm');
  return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', false);
end $$;

create or replace function public.ai_set_agent(p_id text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare before ai_agents;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into before from ai_agents where id = p_id; if not found then raise exception 'unknown agent'; end if;
  if p_patch ? 'external_comm' and public.my_role() <> 'owner' then raise exception 'only the owner can change external communication permission'; end if;
  update ai_agents set
    model              = case when p_patch ? 'model' then nullif(trim(p_patch->>'model'), '') else model end,
    workflow_url       = case when p_patch ? 'workflow_url' then nullif(trim(p_patch->>'workflow_url'), '') else workflow_url end,
    enabled            = coalesce((p_patch->>'enabled')::boolean, enabled),
    paused             = coalesce((p_patch->>'paused')::boolean, paused),
    instructions       = case when p_patch ? 'instructions' then p_patch->>'instructions' else instructions end,
    daily_budget_usd   = coalesce((p_patch->>'daily_budget_usd')::numeric, daily_budget_usd),
    monthly_budget_usd = coalesce((p_patch->>'monthly_budget_usd')::numeric, monthly_budget_usd),
    max_tasks_per_day  = coalesce((p_patch->>'max_tasks_per_day')::int, max_tasks_per_day),
    max_retries        = coalesce((p_patch->>'max_retries')::int, max_retries),
    external_comm      = coalesce((p_patch->>'external_comm')::boolean, external_comm),
    updated_at         = now()
  where id = p_id;
  if (p_patch ? 'workflow_url') and coalesce(p_patch->>'workflow_url','') !~ '^(https://|mock://echo$|builtin://hania$|$)' then
    raise exception 'workflow_url must be https://, mock://echo or builtin://hania';
  end if;
  perform public._ai_audit('ai_agent_config', jsonb_build_object('agent', p_id, 'patch', p_patch - 'instructions',
    'instructions_changed', p_patch ? 'instructions'));
end $$;

create or replace function public.ai_set_kill_switch(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if not p_on and public.my_role() <> 'owner' then raise exception 'only the owner can turn the emergency stop off'; end if;
  update settings set data = data || jsonb_build_object('ai_kill_switch', p_on) where id = 1;
  perform public._ai_audit(case when p_on then 'ai_emergency_stop_on' else 'ai_emergency_stop_off' end, null);
end $$;

create or replace function public.ai_decide_approval(p_id uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare ap ai_approvals;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_decision not in ('approved','rejected','revision_requested') then raise exception 'bad decision'; end if;
  if p_decision in ('rejected','revision_requested') and coalesce(trim(p_note), '') = '' then raise exception 'write a reason'; end if;
  select * into ap from ai_approvals where id = p_id for update;
  if not found then raise exception 'unknown approval'; end if;
  if ap.status <> 'pending' then raise exception 'approval already %', ap.status; end if;
  update ai_approvals set status = p_decision, decided_by = auth.uid(), decided_at = now(), decision_note = p_note where id = p_id;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values ('crm:' || p_id || ':' || p_decision, ap.job_id, ap.trace_id, ap.agent_id, 'approval.decided',
          (select status from ai_jobs where id = ap.job_id), 'Approval ' || p_decision, jsonb_build_object('approval_id', p_id, 'note', p_note), 'crm');
  perform public._ai_audit('ai_approval_' || p_decision, jsonb_build_object('approval', p_id, 'job', ap.job_id, 'action', ap.action));
end $$;

create or replace function public.ai_cancel_job(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; v text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into j from ai_jobs where id = p_id for update;
  if not found then raise exception 'unknown job'; end if;
  if j.status in ('succeeded','failed','cancelled') then raise exception 'job already %', j.status; end if;
  -- a queued job never reached n8n, so cancelling is confirmed at once; otherwise n8n must confirm with job.cancelled
  v := case when j.status = 'queued' then 'cancelled' else 'cancel_requested' end;
  update ai_jobs set status = v, finished_at = case when v = 'cancelled' then now() end, updated_at = now() where id = p_id;
  update ai_approvals set status = 'rejected', decision_note = 'job cancelled', decided_at = now(), decided_by = auth.uid()
   where job_id = p_id and status = 'pending';
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, source)
  values ('crm:' || p_id || ':' || v, j.id, j.trace_id, j.agent_id, case when v = 'cancelled' then 'job.cancelled' else 'job.cancel_requested' end, v,
          case when v = 'cancelled' then 'Cancelled before dispatch' else 'Cancellation requested; waiting for the workflow to confirm' end, 'crm');
  perform public._ai_audit('ai_job_cancel', jsonb_build_object('job', p_id, 'result', v));
  return v;
end $$;

-- Retry = a NEW job (new id, same trace, parent = failed job). Approvals are never copied, so a retry
-- cannot reuse an approval that was already consumed: no duplicate emails or purchase orders.
create or replace function public.ai_retry_job(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; a ai_agents; nj ai_jobs;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into j from ai_jobs where id = p_id;
  if not found then raise exception 'unknown job'; end if;
  if j.status <> 'failed' then raise exception 'only failed jobs can be retried'; end if;
  select * into a from ai_agents where id = j.agent_id;
  if j.retry_count >= a.max_retries then raise exception 'retry limit reached (%)', a.max_retries; end if;
  if public.ai_kill_switch() then raise exception 'AI emergency stop is on'; end if;
  if exists (select 1 from ai_jobs where parent_job_id = p_id and retry_count = j.retry_count + 1) then raise exception 'already retried'; end if;
  insert into ai_jobs (trace_id, parent_job_id, agent_id, title, input, test_mode, model, retry_count, created_by, idempotency_key)
  values (j.trace_id, j.id, j.agent_id, j.title, j.input, public.ai_test_mode(), a.model, j.retry_count + 1, auth.uid(), 'retry:' || j.id || ':' || (j.retry_count + 1))
  returning * into nj;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values ('crm:' || nj.id || ':created', nj.id, nj.trace_id, nj.agent_id, 'job.created', 'queued', 'Retry #' || nj.retry_count, jsonb_build_object('retry_of', j.id), 'crm');
  return jsonb_build_object('job_id', nj.id, 'trace_id', nj.trace_id);
end $$;

-- ---------- gateway-only (service_role): events from n8n ----------
create or replace function public.ai_apply_event(p_job uuid, p_event jsonb, p_source text default 'n8n') returns jsonb
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; v_type text := p_event->>'type'; v_to text; v_new text; v_ap uuid;
begin
  if exists (select 1 from ai_job_events where event_id = p_event->>'event_id') then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  select * into j from ai_jobs where id = p_job for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_job'); end if;
  v_to := case v_type
    when 'job.dispatched' then 'dispatched' when 'job.started' then 'running'
    when 'approval.requested' then 'awaiting_approval' when 'approval.resolved' then 'running'
    when 'job.completed' then 'succeeded' when 'job.failed' then 'failed' when 'job.cancelled' then 'cancelled'
    when 'job.progress' then null when 'job.log' then null
    else 'INVALID' end;
  if v_to = 'INVALID' then return jsonb_build_object('ok', false, 'error', 'unknown_event_type'); end if;
  v_new := coalesce(v_to, j.status);
  if v_new <> j.status and not (
       (j.status = 'queued' and v_new in ('dispatched','running','failed','cancelled'))
    or (j.status = 'dispatched' and v_new in ('running','awaiting_approval','succeeded','failed','cancelled'))
    or (j.status = 'running' and v_new in ('awaiting_approval','succeeded','failed','cancelled'))
    or (j.status = 'awaiting_approval' and v_new in ('running','succeeded','failed','cancelled'))
    or (j.status = 'cancel_requested' and v_new in ('cancelled','failed','succeeded'))) then
    return jsonb_build_object('ok', false, 'error', 'invalid_transition:' || j.status || '->' || v_new);
  end if;
  if v_type = 'approval.requested' then
    insert into ai_approvals (job_id, trace_id, agent_id, action, target, recipients, content, supporting, estimated_cost_usd, purpose)
    values (j.id, j.trace_id, j.agent_id, p_event->'approval'->>'action', p_event->'approval'->>'target',
            coalesce(p_event->'approval'->'recipients', '[]'), p_event->'approval'->'content',
            coalesce(p_event->'approval'->'supporting', '{}'), (p_event->'approval'->>'estimated_cost_usd')::numeric, p_event->'approval'->>'purpose')
    returning id into v_ap;
  end if;
  update ai_jobs set
    status = v_new,
    progress = coalesce((p_event->>'progress')::int, case when v_new = 'succeeded' then 100 else progress end),
    dispatched_at = case when v_new = 'dispatched' then coalesce(dispatched_at, now()) else dispatched_at end,
    started_at = case when v_new = 'running' then coalesce(started_at, now()) else started_at end,
    finished_at = case when v_new in ('succeeded','failed','cancelled') then now() else finished_at end,
    output_summary = coalesce(p_event->>'summary', output_summary),
    output = coalesce(p_event->'output', output),
    artifacts = artifacts || coalesce(p_event->'artifacts', '[]'),
    sources = sources || coalesce(p_event->'sources', '[]'),
    error = case when v_type = 'job.failed' then p_event->'error' else error end,
    model = coalesce(p_event->'usage'->>'model', model),
    input_tokens = coalesce(input_tokens, 0) + coalesce((p_event->'usage'->>'input_tokens')::int, 0),
    output_tokens = coalesce(output_tokens, 0) + coalesce((p_event->'usage'->>'output_tokens')::int, 0),
    cost_actual_usd = case when p_event->'usage'->>'cost_usd' is null then cost_actual_usd
                           else coalesce(cost_actual_usd, 0) + (p_event->'usage'->>'cost_usd')::numeric end,
    cost_estimated_usd = case when p_event->'usage'->>'estimated_cost_usd' is null then cost_estimated_usd
                           else coalesce(cost_estimated_usd, 0) + (p_event->'usage'->>'estimated_cost_usd')::numeric end,
    updated_at = now()
  where id = j.id;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values (p_event->>'event_id', j.id, j.trace_id, j.agent_id, v_type, v_new, p_event->>'message',
          (p_event - 'event_id' - 'type' - 'message' - 'contract') || case when v_ap is null then '{}'::jsonb else jsonb_build_object('approval_id', v_ap) end,
          p_source);
  if v_type in ('job.completed','job.failed') then
    insert into ai_messages (agent_id, role, body, job_id)
    values (j.agent_id, case when v_type = 'job.completed' then 'agent' else 'system' end,
            coalesce(p_event->>'summary', p_event->>'message', case when v_type = 'job.failed' then 'Task failed: ' || coalesce(p_event->'error'->>'message', p_event->'error'->>'code') else 'Done' end), j.id);
  end if;
  return jsonb_build_object('ok', true, 'status', v_new, 'approval_id', v_ap);
end $$;

-- n8n calls this (through the gateway) right before an external action (send email, message a supplier, commit a PO).
-- It returns ok exactly once per approved approval; test mode and the emergency stop block real execution.
create or replace function public.ai_consume_approval(p_id uuid, p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ap ai_approvals; j ai_jobs; a ai_agents;
begin
  select * into ap from ai_approvals where id = p_id for update;
  if not found or ap.job_id <> p_job then return jsonb_build_object('ok', false, 'error', 'unknown_approval'); end if;
  if ap.status = 'consumed' then return jsonb_build_object('ok', false, 'error', 'already_consumed'); end if;
  if ap.status <> 'approved' then return jsonb_build_object('ok', false, 'error', 'not_approved:' || ap.status); end if;
  select * into j from ai_jobs where id = p_job;
  select * into a from ai_agents where id = j.agent_id;
  if public.ai_kill_switch() then return jsonb_build_object('ok', false, 'error', 'emergency_stop'); end if;
  if j.status in ('cancel_requested','cancelled') then return jsonb_build_object('ok', false, 'error', 'job_cancelled'); end if;
  if not a.external_comm then return jsonb_build_object('ok', false, 'error', 'agent_has_no_external_permission'); end if;
  update ai_approvals set status = 'consumed', consumed_at = now() where id = p_id;
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, data, source)
  values ('gw:' || p_id || ':consumed', j.id, j.trace_id, j.agent_id, 'approval.consumed', j.status,
          case when j.test_mode then 'Approval used in TEST MODE: workflow must not execute the real action' else 'Approval used: external action authorised once' end,
          jsonb_build_object('approval_id', p_id, 'test_mode', j.test_mode), 'gateway');
  return jsonb_build_object('ok', true, 'test_mode', j.test_mode, 'execute_for_real', not j.test_mode);
end $$;

revoke all on function public.ai_apply_event(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.ai_consume_approval(uuid, uuid) from public, anon, authenticated;
revoke all on function public._ai_audit(text, jsonb) from public, anon, authenticated;
grant execute on function public.ai_apply_event(uuid, jsonb, text), public.ai_consume_approval(uuid, uuid) to service_role;
grant execute on function public.ai_create_job(text, text, uuid, text), public.ai_set_agent(text, jsonb), public.ai_set_kill_switch(boolean),
  public.ai_decide_approval(uuid, text, text), public.ai_cancel_job(uuid), public.ai_retry_job(uuid), public.ai_kill_switch(), public.ai_test_mode() to authenticated;

-- ---------- seed: the 16 approved roles, all Not Configured until a workflow is connected ----------
insert into public.ai_agents (id, name, department, title, description, worker, approval_actions, sort) values
  ('manager',              'Hania',  'management',  'AI General Manager',          'Understands requests, assigns them to specialist agents, summarises results from real records.', 'manager', '{}', 10),
  ('lead_generation',      'Karim',  'sales',       'Lead Generation Agent',       'Finds decision-makers at Dubai real-estate developers (Apollo). Never invents contact data.', 'sales_research', '{paid_bulk_enrichment}', 20),
  ('developer_research',   'Salma',  'sales',       'Developer Research Agent',    'Researches launches, broker briefings and announcements, with source URLs and dates.', 'sales_research', '{}', 21),
  ('email_copywriter',     'Layla',  'sales',       'Email Copywriter Agent',      'Writes personalised cold emails under 90 words in the approved BFB tone.', 'email_writer', '{}', 22),
  ('email_outreach',       'Omar',   'sales',       'Email Outreach Agent',        'Enrols approved contacts in Instantly campaigns; marks Sent only on a verified event.', 'outreach_events', '{send_sales_email,enrol_campaign}', 23),
  ('followup_response',    'Hana',   'sales',       'Follow-up & Response Agent',  'Tracks replies, bounces and unsubscribes; stops follow-ups when needed.', 'outreach_events', '{send_sales_email}', 24),
  ('supplier_discovery',   'Youssef','procurement', 'Supplier Discovery Agent',    'Finds suppliers for a purchasing request.', 'procurement_research', '{}', 30),
  ('supplier_research',    'Mariam', 'procurement', 'Supplier Research Agent',     'Checks supplier details, certifications and reliability evidence.', 'procurement_research', '{}', 31),
  ('quotation_analysis',   'Tarek',  'procurement', 'Quotation Analysis Agent',    'Normalises prices per kg / litre / piece and compares like with like.', 'procurement_research', '{}', 32),
  ('procurement',          'Dina',   'procurement', 'Procurement Agent',           'Prepares RFQs and draft purchase orders. No commitment without approval.', 'procurement_research', '{send_supplier_message,commit_po}', 33),
  ('marketing_strategy',   'Rana',   'marketing',   'Marketing Strategy Agent',    'Future: campaign planning against the approved marketing plan.', null, '{publish_content}', 40),
  ('content_creation',     'Adam',   'marketing',   'Content Creation Agent',      'Future: drafts posts and scripts.', null, '{publish_content}', 41),
  ('campaign_analysis',    'Farah',  'marketing',   'Campaign Analysis Agent',     'Future: reads campaign results.', null, '{}', 42),
  ('operations',           'Ali',    'operations',  'Operations Agent',            'Future: daily operations summary from CRM records.', null, '{}', 50),
  ('production_planning',  'Mona',   'operations',  'Production Planning Agent',   'Future: prep lists from confirmed orders.', null, '{}', 51),
  ('delivery_coordination','Hassan', 'operations',  'Delivery Coordination Agent', 'Future: delivery schedule from orders.', null, '{}', 52),
  ('quality_control',      'Yara',   'quality',     'Quality Control Agent',       'Reviews other agents'' outputs. Rule checks are deterministic; tone is checked once per email.', 'email_writer', '{}', 60)
on conflict (id) do nothing;

-- The live project's service_role has no default DML grants, so the ai-gateway
-- (service_role client) could not read the job it had just created.
grant select, insert, update on public.ai_agents, public.ai_jobs, public.ai_job_events, public.ai_approvals, public.ai_messages to service_role;
-- Read-only access for Hania's tools.
grant select on public.settings, public.orders, public.order_items, public.dues, public.materials, public.customers, public.leads to service_role;
-- BFB AI OS — Phase 2: agent output records + child jobs (orchestration)
-- Additive only: one new table, new functions, two functions replaced with supersets.
--
-- ai_records = everything an agent actually produced, one row per item, so each agent profile
-- can show exactly what it did: leads, emails, sends, replies, suppliers, quotations, comparisons...
-- Workflows send them inside any event as "records": [...]; the gateway stores them here.

create table if not exists public.ai_records (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references public.ai_jobs on delete cascade,
  trace_id     uuid not null,
  agent_id     text not null references public.ai_agents,
  kind         text not null check (kind ~ '^[a-z][a-z_]{1,39}$'),
  external_key text,                       -- dedup key from the workflow (e.g. email, apollo id, supplier+product)
  title        text,
  status       text,
  data         jsonb not null default '{}',
  sources      jsonb not null default '[]',
  cost_usd     numeric(12,6),
  lead_id      uuid references public.leads on delete set null,
  test_mode    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists ai_records_key_uq on public.ai_records (kind, external_key) where external_key is not null;
create index if not exists ai_records_agent_idx on public.ai_records (agent_id, created_at desc);
create index if not exists ai_records_job_idx on public.ai_records (job_id);
alter table public.ai_records enable row level security;
drop policy if exists p_ai_records_read on public.ai_records;
create policy p_ai_records_read on public.ai_records for select using (public.is_admin());
revoke all on public.ai_records from anon;
grant select on public.ai_records to authenticated;
grant select, insert, update on public.ai_records to service_role;
grant select, insert, update on public.leads to service_role;

-- Store records sent by a workflow. Service role only (called by the gateway after a valid signed event).
-- kind 'lead' with a real email or company is also added to the CRM leads list (dedup by email).
create or replace function public.ai_apply_records(p_job uuid, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j ai_jobs; r jsonb; v_kind text; v_key text; v_lead uuid; v_email text; n_new int := 0; n_upd int := 0; v_id uuid; v_ins boolean;
begin
  if p_records is null or jsonb_typeof(p_records) <> 'array' then return jsonb_build_object('ok', true, 'stored', 0); end if;
  if jsonb_array_length(p_records) > 200 then return jsonb_build_object('ok', false, 'error', 'too_many_records (max 200 per event)'); end if;
  select * into j from ai_jobs where id = p_job;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_job'); end if;
  for r in select * from jsonb_array_elements(p_records) loop
    v_kind := lower(coalesce(r->>'kind', ''));
    if v_kind !~ '^[a-z][a-z_]{1,39}$' then return jsonb_build_object('ok', false, 'error', 'bad_record_kind:' || v_kind); end if;
    v_key := nullif(trim(coalesce(r->>'key', '')), '');
    v_lead := null;
    if v_kind = 'lead' then
      v_email := lower(nullif(trim(coalesce(r->'data'->>'email', '')), ''));
      if v_key is null then v_key := coalesce(v_email, lower(nullif(trim(concat_ws('|', r->'data'->>'company', r->'data'->>'name')), ''))); end if;
      if v_email is not null then select id into v_lead from leads where lower(email) = v_email limit 1; end if;
      if v_lead is null and coalesce(r->'data'->>'company', r->'data'->>'name', '') <> '' then
        insert into leads (name, phone, email, company, message, source, notes)
        values (coalesce(nullif(r->'data'->>'name', ''), r->'data'->>'company'), r->'data'->>'phone', v_email, r->'data'->>'company',
                nullif(concat_ws(' · ', r->'data'->>'title', r->'data'->>'linkedin', r->'data'->>'website'), ''),
                'ai:' || j.agent_id || case when j.test_mode then ':test' else '' end,
                'Found by AI agent ' || j.agent_id || ' (trace ' || j.trace_id || ')')
        returning id into v_lead;
      end if;
    end if;
    insert into ai_records as x (job_id, trace_id, agent_id, kind, external_key, title, status, data, sources, cost_usd, lead_id, test_mode)
    values (j.id, j.trace_id, j.agent_id, v_kind, v_key, left(r->>'title', 300), left(r->>'status', 60),
            coalesce(r->'data', '{}'), coalesce(r->'sources', '[]'), (r->>'cost_usd')::numeric, v_lead, j.test_mode)
    on conflict (kind, external_key) where external_key is not null do update set
      job_id = excluded.job_id, trace_id = excluded.trace_id, agent_id = excluded.agent_id,
      title = coalesce(excluded.title, x.title), status = coalesce(excluded.status, x.status),
      data = x.data || excluded.data, sources = x.sources || excluded.sources,
      cost_usd = coalesce(excluded.cost_usd, x.cost_usd), lead_id = coalesce(x.lead_id, excluded.lead_id), updated_at = now()
    returning x.id, (x.xmax = 0) into v_id, v_ins;
    if v_ins then n_new := n_new + 1; else n_upd := n_upd + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'stored', n_new, 'updated', n_upd);
end $$;

-- Shared job creation (checks kill switch, configuration, limits, budget). Internal.
create or replace function public._ai_new_job(p_agent text, p_message text, p_parent uuid, p_idem text, p_by uuid, p_source text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a ai_agents; j ai_jobs; n_today int; cost_today numeric; v_trace uuid; v_test boolean;
begin
  if coalesce(trim(p_message), '') = '' then raise exception 'message is empty'; end if;
  if p_idem is not null then
    select * into j from ai_jobs where idempotency_key = p_idem;
    if found then return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', true); end if;
  end if;
  select * into a from ai_agents where id = p_agent;
  if not found then raise exception 'unknown agent %', p_agent; end if;
  if public.ai_kill_switch() then raise exception 'AI emergency stop is on'; end if;
  if coalesce(a.workflow_url, '') = '' then raise exception 'agent % is not configured (no workflow connected)', a.name; end if;
  if not a.enabled then raise exception 'agent % is disabled', a.name; end if;
  if a.paused then raise exception 'agent % is paused', a.name; end if;
  select count(*), sum(coalesce(cost_actual_usd, cost_estimated_usd)) into n_today, cost_today
    from ai_jobs where agent_id = a.id and created_at >= date_trunc('day', now());
  if n_today >= a.max_tasks_per_day then raise exception 'daily task limit reached for % (%)', a.name, a.max_tasks_per_day; end if;
  if coalesce(cost_today, 0) >= a.daily_budget_usd then raise exception 'daily budget reached for % ($%)', a.name, a.daily_budget_usd; end if;
  v_test := public.ai_test_mode();
  if p_parent is not null then
    select trace_id, test_mode or v_test into v_trace, v_test from ai_jobs where id = p_parent;
  end if;
  insert into ai_jobs (trace_id, parent_job_id, agent_id, title, input, idempotency_key, test_mode, model, created_by)
  values (coalesce(v_trace, gen_random_uuid()), p_parent, a.id, left(trim(p_message), 140),
          jsonb_build_object('message', trim(p_message), 'instructions', a.instructions), p_idem, v_test, a.model, p_by)
  returning * into j;
  insert into ai_messages (agent_id, role, body, job_id, created_by)
  values (a.id, case when p_parent is null then 'user' else 'system' end,
          case when p_parent is null then trim(p_message) else 'Assigned by ' || p_source || ': ' || trim(p_message) end, j.id, p_by);
  insert into ai_job_events (event_id, job_id, trace_id, agent_id, type, status, message, source)
  values ('crm:' || j.id || ':created', j.id, j.trace_id, a.id, 'job.created', 'queued',
          case when p_parent is null then 'Task created in CRM' else 'Sub-task created by ' || p_source end, case when p_parent is null then 'crm' else 'gateway' end);
  return jsonb_build_object('job_id', j.id, 'trace_id', j.trace_id, 'duplicate', false);
end $$;
revoke all on function public._ai_new_job(text, text, uuid, text, uuid, text) from public, anon, authenticated;

-- Same signature and behaviour as Phase 1, now through the shared helper.
create or replace function public.ai_create_job(p_agent text, p_message text, p_parent uuid default null, p_idem text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return public._ai_new_job(p_agent, p_message, p_parent, p_idem, auth.uid(), 'crm');
end $$;

-- An orchestrating workflow (AI Manager) asks the CRM to open a sub-task for another agent.
-- Service role only (gateway, signed). Same trace; depth <= 3; <= 20 sub-tasks per parent.
create or replace function public.ai_create_child_job(p_parent uuid, p_agent text, p_message text, p_idem text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p ai_jobs; depth int := 0; cur uuid; n_kids int;
begin
  select * into p from ai_jobs where id = p_parent;
  if not found then raise exception 'unknown parent job'; end if;
  if p.status in ('succeeded','failed','cancelled','cancel_requested') then raise exception 'parent job is %', p.status; end if;
  if p.agent_id = p_agent then raise exception 'an agent cannot assign a sub-task to itself'; end if;
  cur := p.parent_job_id;
  while cur is not null loop depth := depth + 1; select parent_job_id into cur from ai_jobs where id = cur; end loop;
  if depth >= 3 then raise exception 'sub-task depth limit (3) reached'; end if;
  select count(*) into n_kids from ai_jobs where parent_job_id = p_parent;
  if n_kids >= 20 then raise exception 'sub-task limit (20) reached for this job'; end if;
  return public._ai_new_job(p_agent, p_message, p_parent, p_idem, null, p.agent_id);
end $$;

revoke all on function public.ai_apply_records(uuid, jsonb), public.ai_create_child_job(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ai_apply_records(uuid, jsonb), public.ai_create_child_job(uuid, text, text, text), public._ai_new_job(text, text, uuid, text, uuid, text) to service_role;

-- Allow the new test doubles in agent settings.
create or replace function public.ai_set_agent(p_id text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare before ai_agents;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into before from ai_agents where id = p_id; if not found then raise exception 'unknown agent'; end if;
  if p_patch ? 'external_comm' and public.my_role() <> 'owner' then raise exception 'only the owner can change external communication permission'; end if;
  if (p_patch ? 'workflow_url') and coalesce(trim(p_patch->>'workflow_url'),'') !~ '^(https://|mock://(echo|sales|procurement|manager)$|builtin://hania$|$)' then
    raise exception 'workflow_url must be https://, mock://echo|sales|procurement|manager or builtin://hania';
  end if;
  update ai_agents set
    model              = case when p_patch ? 'model' then nullif(trim(p_patch->>'model'), '') else model end,
    workflow_url       = case when p_patch ? 'workflow_url' then nullif(trim(p_patch->>'workflow_url'), '') else workflow_url end,
    enabled            = coalesce((p_patch->>'enabled')::boolean, enabled),
    paused             = coalesce((p_patch->>'paused')::boolean, paused),
    instructions       = case when p_patch ? 'instructions' then p_patch->>'instructions' else instructions end,
    daily_budget_usd   = coalesce((p_patch->>'daily_budget_usd')::numeric, daily_budget_usd),
    monthly_budget_usd = coalesce((p_patch->>'monthly_budget_usd')::numeric, monthly_budget_usd),
    max_tasks_per_day  = coalesce((p_patch->>'max_tasks_per_day')::int, max_tasks_per_day),
    max_retries        = coalesce((p_patch->>'max_retries')::int, max_retries),
    external_comm      = coalesce((p_patch->>'external_comm')::boolean, external_comm),
    updated_at         = now()
  where id = p_id;
  perform public._ai_audit('ai_agent_config', jsonb_build_object('agent', p_id, 'patch', p_patch - 'instructions',
    'instructions_changed', p_patch ? 'instructions'));
end $$;

-- ===== 20261217_staff_password: دخول بإيميل + كلمة مرور =====
-- دخول بإيميل + كلمة مرور (من غير إيميل كود): المالك/المدير بيحدد كلمة مرور لأي مستخدم مدعو من صفحة "الفريق".
-- لو المستخدم لسه ما اتعملوش حساب دخول، الدالة بتعمله (والـtrigger handle_new_user بيعمله profile بالدور اللي في الدعوة).
-- كلمة المرور بتتخزّن مشفّرة (bcrypt) زي أي حساب في Supabase Auth، ومش بتتسجّل في أي لوج.
create or replace function public.set_staff_password(p_email text, p_password text) returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_email text := lower(btrim(p_email)); v_uid uuid; v_new boolean := false; v_inv_role text; v_prof_role text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'كلمة المرور لازم تكون 8 حروف أو أرقام على الأقل'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'الإيميل مش صحيح'; end if;
  select role into v_inv_role from staff_invites where email = v_email;
  select role into v_prof_role from profiles where lower(email) = v_email;
  if v_inv_role is null and v_prof_role is null then raise exception 'الإيميل ده مش مدعو — ضيفه كمستخدم الأول'; end if;
  if 'owner' in (coalesce(v_inv_role, ''), coalesce(v_prof_role, '')) and public.my_role() <> 'owner' then
    raise exception 'المالك بس يقدر يغيّر كلمة مرور مالك';
  end if;

  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then
    v_uid := gen_random_uuid(); v_new := true;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                            created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
            extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_uid, v_uid::text,
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false), 'email', now(), now(), now());
  else
    update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
           email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = v_uid;
  end if;
  perform public.log_event('staff_password_set', jsonb_build_object('email', v_email, 'new_account', v_new));
  return case when v_new then 'created' else 'updated' end;
end $$;
revoke all on function public.set_staff_password(text, text) from public, anon;
grant execute on function public.set_staff_password(text, text) to authenticated;


-- ====================== بيانات البداية (seed) ======================
-- بيانات البداية: البوكسات التلاتة + الخامات + الكميات (من جداول التكلفة). الرصيد صفر — ادخله من صفحة المخزون.
-- أسعار البيع من الموقع: Sunrise 70 / Boost 80 / Gathering 70.
insert into boxes (id,name,description,price,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','BFB Gathering','مكسرات، فراولة، كيوي، أناناس، شمام، ميني كيك، خبز توست، تركي مدخن، جبنة شرائح، خس، مايونيز، عصير برتقال — 1,190 سعرة',70,3);
insert into boxes (id,name,description,price,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','BFB Sunrise','مكسرات، فراولة، كيوي، أناناس، شمام، ميني كيك، رغيف طويل، تركي مدخن، جبنة شرائح، خس، طماطم، مايونيز، عصير برتقال — 990 سعرة',70,1);
insert into boxes (id,name,description,price,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','BFB Boost','سميط، زيتون، جبنة شرائح، طماطم كرزية، شيدر مكعبات، خيار، ميني كيك، عصير برتقال، عسل، مربى، زبدة، قشطة — 1,455 سعرة',80,2);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('0dbce62c-5131-4457-952d-e64efe279148','مكسرات مشكلة (كاجو + لوز + فستق)','food','g',0,0,70,1000,0.07,0.07);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('0cb01c6e-c98f-4e17-a652-cc9733176de1','فراولة','food','g',0,0,24,1000,0.024,0.024);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('f8e098c7-927f-4833-ba46-514b7a635187','كيوي','food','g',0,0,18,1000,0.018,0.018);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('3a9eaaec-e830-4951-9863-c3181002e2aa','أناناس','food','g',0,0,12,1000,0.012,0.012);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('b37edb68-497f-4b46-a68a-fb9c865d24d3','شمام / كنتالوب','food','g',0,0,8,1000,0.008,0.008);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('3d1a6a1e-2c50-4893-b86d-65be55215803','كوكيز','food','pcs',0,0,2.5,1,2.5,2.5);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('eff5c005-b0b6-466b-a9ba-07523abbab8c','خبز توست','food','pcs',0,0,0.3,1,0.3,0.3);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('30ec9b16-a2a9-4a5b-a5ef-3e5fe6f35b10','رغيف فينو / ساندوتش سمسم طويل','food','pcs',0,0,2.5,1,2.5,2.5);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('54ac0ac3-403f-4abe-84c2-95175285b232','تركي مدخن / لانشون','food','g',0,0,45,1000,0.045,0.045);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('4487027d-30cc-4be6-a756-8a1c2b4c31b6','جبنة شرائح','food','g',0,0,40,1000,0.04,0.04);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('92757eaf-c4fe-476b-8236-6f9b663d0d43','خس','food','g',0,0,12,1000,0.012,0.012);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('0ce7c7df-6bef-44c4-806d-6c2684988a94','طماطم','food','g',0,0,8,1000,0.008,0.008);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('c91efab1-008b-4e0a-a2fe-a54145114606','مايونيز / صوص خفيف','food','g',0,0,18,1000,0.018,0.018);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('e8fc8570-f8f6-4225-ad90-237be65f4c5b','عصير برتقال','food','ml',0,0,8,1000,0.008,0.008);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('6ffed8fc-c519-4a75-8620-cd9deb5a5774','زيتون أخضر','food','g',0,0,25.98,1000,0.02598,0.02598);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('05ce2cad-3d79-4285-83a7-90ad178f64a9','طماطم كرزية','food','g',0,0,31.96,1000,0.03196,0.03196);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('cd4b020f-fe13-4ea2-a545-f87afb171bf8','شيدر مكعبات','food','g',0,0,84.95,1000,0.08495,0.08495);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('ce54ea27-9f90-4b17-bab1-76bb1420b932','خيار','food','g',0,0,17.96,1000,0.01796,0.01796);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('d334a72b-210a-4e11-bae5-8058183113a5','ميني كيك','food','g',0,0,42.58,1000,0.04258,0.04258);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('ca04327e-923e-4400-ad98-bc105ceb1d40','عسل','food','g',0,0,67.16,1000,0.06716,0.06716);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('a929beb2-23f5-43f5-876d-ea2e246438df','مربى','food','g',0,0,37.27,1000,0.037270000000000005,0.037270000000000005);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('2caec79f-bd39-4fa2-8d14-874508b0b08f','زبدة','food','g',0,0,64.95,1000,0.06495000000000001,0.06495000000000001);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('191928a6-855b-4ea2-8cc8-275fef7085a7','قشطة','food','g',0,0,35.56,1000,0.03556,0.03556);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('d37c95e5-6a73-4761-9b5b-1fec0474f810','سميط','food','pcs',0,0,4.49,1,4.49,4.49);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('4397dad7-4554-42fa-884f-a9ed26c8e7d5','بوكس خارجي','packaging','pcs',0,0,0,1,0,0);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('79835e4b-426d-4bff-b4d1-2b86114c2379','علبة 8×8 سم','packaging','pcs',0,0,0,1,0,0);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('0b1c87f0-6842-4876-8620-49024eea3fd4','زجاجة عصير','packaging','pcs',0,0,0,1,0,0);
insert into materials (id,name,category,unit,stock,min_stock,purchase_price,price_per,avg_cost,last_cost) values ('ea9aa694-440b-493e-ad47-791d6652275a','مناديل','packaging','pcs',0,0,0,1,0,0);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','0dbce62c-5131-4457-952d-e64efe279148',60,0);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','0cb01c6e-c98f-4e17-a652-cc9733176de1',35,1);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','f8e098c7-927f-4833-ba46-514b7a635187',30,2);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','3a9eaaec-e830-4951-9863-c3181002e2aa',35,3);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','b37edb68-497f-4b46-a68a-fb9c865d24d3',40,4);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','3d1a6a1e-2c50-4893-b86d-65be55215803',3,5);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','eff5c005-b0b6-466b-a9ba-07523abbab8c',4,6);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','54ac0ac3-403f-4abe-84c2-95175285b232',60,7);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','4487027d-30cc-4be6-a756-8a1c2b4c31b6',60,8);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','92757eaf-c4fe-476b-8236-6f9b663d0d43',25,9);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','c91efab1-008b-4e0a-a2fe-a54145114606',20,10);
insert into box_items (box_id,material_id,qty,sort) values ('44b4f31a-6eb7-49be-ac2b-72b04d929bfa','e8fc8570-f8f6-4225-ad90-237be65f4c5b',200,11);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','0dbce62c-5131-4457-952d-e64efe279148',60,0);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','0cb01c6e-c98f-4e17-a652-cc9733176de1',35,1);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','f8e098c7-927f-4833-ba46-514b7a635187',30,2);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','3a9eaaec-e830-4951-9863-c3181002e2aa',35,3);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','b37edb68-497f-4b46-a68a-fb9c865d24d3',40,4);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','3d1a6a1e-2c50-4893-b86d-65be55215803',3,5);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','30ec9b16-a2a9-4a5b-a5ef-3e5fe6f35b10',1,6);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','54ac0ac3-403f-4abe-84c2-95175285b232',80,7);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','4487027d-30cc-4be6-a756-8a1c2b4c31b6',60,8);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','92757eaf-c4fe-476b-8236-6f9b663d0d43',25,9);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','0ce7c7df-6bef-44c4-806d-6c2684988a94',40,10);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','c91efab1-008b-4e0a-a2fe-a54145114606',20,11);
insert into box_items (box_id,material_id,qty,sort) values ('04b27089-d0fe-4fd5-a311-fe9423af3465','e8fc8570-f8f6-4225-ad90-237be65f4c5b',200,12);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','6ffed8fc-c519-4a75-8620-cd9deb5a5774',30,0);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','4487027d-30cc-4be6-a756-8a1c2b4c31b6',30,1);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','05ce2cad-3d79-4285-83a7-90ad178f64a9',40,2);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','cd4b020f-fe13-4ea2-a545-f87afb171bf8',20,3);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','ce54ea27-9f90-4b17-bab1-76bb1420b932',40,4);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','d334a72b-210a-4e11-bae5-8058183113a5',25,5);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','ca04327e-923e-4400-ad98-bc105ceb1d40',15,6);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','a929beb2-23f5-43f5-876d-ea2e246438df',15,7);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','2caec79f-bd39-4fa2-8d14-874508b0b08f',10,8);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','191928a6-855b-4ea2-8cc8-275fef7085a7',15,9);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','d37c95e5-6a73-4761-9b5b-1fec0474f810',2,10);
insert into box_items (box_id,material_id,qty,sort) values ('1e81244a-56ca-4868-a3bb-498bfc71ef89','e8fc8570-f8f6-4225-ad90-237be65f4c5b',200,11);


