-- Hania can now (after the owner presses موافق on each card):
--   * create an inventory item           kind 'material'
--   * put a purchase into stock          kind 'expense' + material_name + qty (record_expense already updates stock and average cost)
--   * record the VAT part of an invoice  kind 'expense' + vat_amount
--   * link a supplier price to a material kind 'supplier_item' + material_name
-- Everything still runs inside ai_decide_approval as the approving owner/manager (is_admin) and only for approved cards.
create or replace function public._ai_exec_crm_write(p_content jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare k text := p_content->>'kind'; d jsonb := coalesce(p_content->'data', '{}'::jsonb); v_sup uuid; v_id uuid; v_exp jsonb; v_mat uuid; v_qty numeric; v_made boolean := false;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if k = 'supplier' then
    if coalesce(trim(d->>'name'), '') = '' then raise exception 'supplier name is missing'; end if;
    select id into v_sup from suppliers where lower(trim(name)) = lower(trim(d->>'name')) limit 1;
    if v_sup is null then
      insert into suppliers (name, kind, phone, email, address, notes, active)
      values (trim(d->>'name'), coalesce(nullif(trim(d->>'kind'), ''), 'أخرى'), coalesce(d->>'phone', ''), coalesce(d->>'email', ''),
              coalesce(d->>'address', ''), coalesce(d->>'notes', ''), true) returning id into v_sup;
      return 'supplier added: ' || (d->>'name');
    end if;
    update suppliers set kind = coalesce(nullif(trim(d->>'kind'), ''), kind), phone = coalesce(nullif(d->>'phone', ''), phone),
      email = coalesce(nullif(d->>'email', ''), email), address = coalesce(nullif(d->>'address', ''), address),
      notes = case when coalesce(d->>'notes', '') = '' then notes else trim(both from coalesce(notes, '') || E'\n' || (d->>'notes')) end
    where id = v_sup;
    return 'supplier updated: ' || (d->>'name');
  elsif k = 'material' then
    if coalesce(trim(d->>'name'), '') = '' then raise exception 'material name is missing'; end if;
    if coalesce(d->>'unit', '') not in ('g', 'ml', 'pcs') then raise exception 'material unit must be g, ml or pcs'; end if;
    select id into v_mat from materials where lower(trim(name)) = lower(trim(d->>'name')) limit 1;
    if v_mat is not null then return 'material already exists: ' || (d->>'name'); end if;
    insert into materials (name, category, unit, price_per, notes)
    values (trim(d->>'name'), coalesce(nullif(d->>'category', ''), 'food'), d->>'unit', case when d->>'unit' = 'pcs' then 1 else 1000 end,
            coalesce(nullif(d->>'notes', ''), 'Added by Hania (owner approved)'));
    return 'material added: ' || (d->>'name') || ' (' || (d->>'unit') || ')';
  elsif k = 'expense' then
    if coalesce((d->>'amount')::numeric, 0) <= 0 then raise exception 'amount is missing'; end if;
    v_sup := public._ai_find_supplier(d->>'supplier_name', d->>'supplier_kind');
    if coalesce(trim(d->>'material_name'), '') <> '' then      -- the purchase also goes into inventory
      v_qty := nullif(d->>'qty', '')::numeric;
      if coalesce(v_qty, 0) <= 0 then raise exception 'qty is missing'; end if;
      select id into v_mat from materials where lower(trim(name)) = lower(trim(d->>'material_name')) and active order by created_at limit 1;
      if v_mat is null then
        if coalesce(d->>'material_unit', '') not in ('g', 'ml', 'pcs') then raise exception 'a new material needs material_unit (g, ml or pcs)'; end if;
        insert into materials (name, category, unit, price_per, notes)
        values (trim(d->>'material_name'), coalesce(nullif(d->>'material_category', ''), 'food'), d->>'material_unit',
                case when d->>'material_unit' = 'pcs' then 1 else 1000 end, 'Added by Hania (owner approved)') returning id into v_mat;
        v_made := true;
      end if;
    end if;
    v_exp := jsonb_build_object(
      'expense_date', coalesce(nullif(d->>'expense_date', ''), to_char(now() at time zone 'Asia/Dubai', 'YYYY-MM-DD')),
      'category', coalesce(nullif(d->>'category', ''), 'أخرى'), 'group_name', nullif(d->>'group_name', ''), 'kind', coalesce(nullif(d->>'kind', ''), 'opex'),
      'description', d->>'description', 'amount', (d->>'amount')::numeric, 'supplier_id', v_sup,
      'payment_method', coalesce(nullif(d->>'payment_method', ''), 'cash'), 'due_date', nullif(d->>'due_date', ''),
      'reference', d->>'reference', 'notes', concat_ws(' · ', nullif(d->>'notes', ''), 'Entered by Hania (owner approved)'),
      'meta', jsonb_build_object('source', 'hania'),
      'vat_amount', coalesce(nullif(d->>'vat_amount', '')::numeric, 0), 'material_id', v_mat, 'qty', v_qty);
    v_id := public.record_expense(v_exp, coalesce((d->>'deposit')::numeric, 0), coalesce(nullif(d->>'deposit_method', ''), 'cash'));
    return 'expense recorded: ' || (d->>'amount') || ' AED' || coalesce(' · ' || (d->>'supplier_name'), '')
      || case when v_mat is not null then ' · stock +' || v_qty || ' ' || (select unit from materials where id = v_mat) || ' ' || (d->>'material_name') || case when v_made then ' (new material)' else '' end else '' end;
  elsif k = 'supplier_item' then
    v_sup := public._ai_find_supplier(d->>'supplier_name', d->>'supplier_kind');
    if v_sup is null then raise exception 'supplier name is missing'; end if;
    if coalesce(trim(d->>'name'), '') = '' then raise exception 'item name is missing'; end if;
    if coalesce(trim(d->>'material_name'), '') <> '' then
      select id into v_mat from materials where lower(trim(name)) = lower(trim(d->>'material_name')) and active order by created_at limit 1;
    end if;
    insert into supplier_items (supplier_id, name, material_id, unit, price, notes, active)
    values (v_sup, trim(d->>'name'), v_mat, nullif(d->>'unit', ''), nullif(d->>'price', '')::numeric, coalesce(d->>'notes', ''), true);
    return 'supplier price added: ' || (d->>'name') || coalesce(' = ' || (d->>'price') || ' AED', '');
  end if;
  raise exception 'unknown CRM entry kind %', k;
end $$;
revoke all on function public._ai_exec_crm_write(jsonb) from public, anon, authenticated;
