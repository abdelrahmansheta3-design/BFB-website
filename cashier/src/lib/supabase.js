import { createClient } from '@supabase/supabase-js';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const hasSupabase = Boolean(url && key);
export const supabase = hasSupabase ? createClient(url, key) : null;
// عميل تاني بدون حفظ جلسة — بنستخدمه لإنشاء حساب كاشير من غير ما نخرج من حساب المدير
export const tempClient = hasSupabase ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
