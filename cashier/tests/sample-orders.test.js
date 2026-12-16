// أوردر سامبل: السعر صفر، من غير عميل، وبيتخصم من المخزون زي أي أوردر. بيشغّل دالة save_order الحقيقية من الـmigration على PGlite.
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const MIGRATION = readFileSync(new URL('../supabase/migrations/20261216_sample_orders.sql', import.meta.url), 'utf8');
const BOX = '00000000-0000-0000-0000-0000000000b1';

const STUBS = `
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function public.is_admin() returns boolean language sql stable as $$ select true $$;
create function public.log_event(a text, b jsonb) returns void language sql as $$ select 1 $$;
create function public._freeze_costs(o uuid) returns void language sql as $$ select 1 $$;
create function public._order_stock(o uuid, s int) returns void language sql as $$ select 1 $$;
create table public.boxes (id uuid primary key, name text);
create table public.orders (
  id uuid primary key default gen_random_uuid(), order_no bigserial, customer_id uuid, customer_name text not null, company text,
  customer_phone text, receiver_name text, receiver_phone text, address text, map_link text, delivery_date date not null, delivery_time time,
  channel text, source text, attributed_to text, notes text, status text not null default 'new', subtotal numeric not null default 0,
  discount numeric not null default 0, total numeric not null default 0, payment_method text not null default 'cash',
  stock_consumed boolean not null default false, created_by uuid, updated_at timestamptz default now());
create table public.order_items (id uuid primary key default gen_random_uuid(), order_id uuid, box_id uuid, box_name text, qty int, unit_price numeric, notes text);
insert into boxes values ('${BOX}', 'BFB Test');
`;
let db;
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const order = (extra = {}) => ({ customer_name: 'Acme', delivery_date: '2026-12-20', discount: 5, notes: 'تعليمات', ...extra });
const items = [{ box_id: BOX, qty: 4, unit_price: 70, notes: null }];
const save = (o, it = items) => one('select public.save_order($1::jsonb, $2::jsonb) id', [JSON.stringify(o), JSON.stringify(it)]).then((r) => r.id);

beforeAll(async () => { db = new PGlite(); await db.exec(STUBS); await db.exec(MIGRATION); }, 60000);

describe('sample orders', () => {
  it('a normal order is unchanged: priced, discounted, not a sample', async () => {
    const id = await save(order());
    const o = await one('select * from orders where id = $1', [id]);
    expect(o.is_sample).toBe(false); expect(Number(o.subtotal)).toBe(280); expect(Number(o.total)).toBe(275); expect(o.customer_name).toBe('Acme');
  });
  it('a sample is free even if the client sends prices and a discount, and needs no customer name', async () => {
    const id = await save(order({ is_sample: true, customer_name: '', discount: 50 }));
    const o = await one('select * from orders where id = $1', [id]);
    expect(o.is_sample).toBe(true); expect(o.customer_name).toBe('سامبل');
    expect(Number(o.subtotal)).toBe(0); expect(Number(o.discount)).toBe(0); expect(Number(o.total)).toBe(0);
    expect(o.notes).toBe('تعليمات');
    expect(Number((await one('select unit_price from order_items where order_id = $1', [id])).unit_price)).toBe(0);
  });
  it('a non-sample order still needs a customer name', async () => {
    await expect(save(order({ customer_name: '' }))).rejects.toThrow();
  });
  it('turning a sample into a normal order (and back) re-prices it', async () => {
    const id = await save(order({ is_sample: true, customer_name: '' }));
    await save({ ...order({ is_sample: false }), id });
    expect(Number((await one('select total from orders where id = $1', [id])).total)).toBe(275);
    await save({ ...order({ is_sample: true }), id });
    const o = await one('select total, is_sample from orders where id = $1', [id]);
    expect(Number(o.total)).toBe(0); expect(o.is_sample).toBe(true);
  });
  it('the old client (no is_sample key) keeps working', async () => {
    const o = order(); delete o.is_sample;
    const id = await save(o);
    expect((await one('select is_sample from orders where id = $1', [id])).is_sample).toBe(false);
  });
});
