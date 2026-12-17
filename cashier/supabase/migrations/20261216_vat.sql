-- ضريبة القيمة المضافة (VAT) على المشتريات: المبلغ المسجّل شامل الضريبة، والعمود ده بيحدد الجزء اللي منه ضريبة (بيتسترد من الهيئة).
-- بدون قيمة = صفر (زي الأول). ضريبة المبيعات بتتحسب من إجمالي الأوردرات (السعر شامل VAT) في صفحة الأرباح والخسائر.
alter table public.expenses add column if not exists vat_amount numeric(12,2) not null default 0 check (vat_amount >= 0);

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
