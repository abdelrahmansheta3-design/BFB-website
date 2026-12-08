import { hasSupabase } from './supabase.js';
import { local } from './local.js';
import { remote } from './remote.js';
export const api = hasSupabase ? remote : local;
export const isDemo = !hasSupabase;
