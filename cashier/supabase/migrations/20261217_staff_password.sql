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
