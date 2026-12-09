import { createClient } from '@supabase/supabase-js';
import { deviceHash } from './device.js';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const hasSupabase = Boolean(url && key);
// كل طلب بيشيل هيدر الجهاز، والسيرفر (my_role) بيتحقق منه مع الـIP قبل ما يرجّع أي بيانات
export const supabase = hasSupabase ? createClient(url, key, { global: { fetch: (input, init = {}) => { const h = new Headers(init.headers); const d = deviceHash(); if (d) h.set('x-bfb-device', d); return fetch(input, { ...init, headers: h }); } } }) : null;
