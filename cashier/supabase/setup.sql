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
    insert into orders (customer_id, customer_name, company, customer_phone, receiver_name, receiver_phone,
                        address, map_link, delivery_date, delivery_time, channel, source,
                        attributed_to, notes, payment_method, subtotal, discount, total, created_by)
    values (nullif(p_order->>'customer_id','')::uuid, p_order->>'customer_name', p_order->>'company', p_order->>'customer_phone',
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
      customer_id = coalesce(nullif(p_order->>'customer_id','')::uuid, customer_id),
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
  if (select status from orders where id = v_id) = 'delivered' then perform public._freeze_costs(v_id); end if;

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
                        material_id, qty, meta, payment_method, due_date, reference, notes, paid)
  values (v_date, p_expense->>'category', p_expense->>'group_name', coalesce(nullif(p_expense->>'kind',''),'opex'),
          p_expense->>'description', v_amt, nullif(p_expense->>'supplier_id','')::uuid, nullif(p_expense->>'vehicle_id','')::uuid,
          nullif(p_expense->>'order_id','')::uuid, v_mat, v_qty, coalesce(p_expense->'meta','{}'::jsonb),
          coalesce(p_expense->>'payment_method','cash'), nullif(p_expense->>'due_date','')::date,
          p_expense->>'reference', p_expense->>'notes', false)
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


