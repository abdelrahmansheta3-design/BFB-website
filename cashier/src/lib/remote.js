import { supabase } from './supabase.js';
import { markLogin, clearLogin, loginExpired } from './store.js';
import { initDevice, deviceLabel, deviceMessage } from './device.js';

const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

async function profile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
  return data && data.active && data.role !== 'pending' ? data : null;
}
const isAdminRole = (r) => ['owner', 'manager'].includes(r);

// تسجيل الجهاز: أول جهاز بيتعتمد لوحده، والباقي بيستنى موافقة. بيرجّع { status, ip }
async function checkDevice() {
  await initDevice();
  const { data, error } = await supabase.rpc('register_device', { p_label: deviceLabel() });
  if (error) throw new Error(error.message);
  return data;
}
const MSG_SENT = 'لو الإيميل ده مسموح عندنا هيوصله كود من ٦ أرقام خلال دقيقة.';
export const remote = {
  mode: 'live',
  async session() {
    await initDevice();
    const p = await profile(); if (!p) return null;
    if (loginExpired()) { await this.signOut(); return null; }   // الجلسة بتتجدد مع الاستخدام (راجع SESSION_HOURS)
    const dv = await checkDevice().catch(() => null);            // الجهاز لازم يكون معتمد والـIP مسموح
    if (!dv || dv.status !== 'approved') { await supabase.auth.signOut(); clearLogin(); return null; }
    markLogin(); supabase.rpc('touch_login').then(() => {}, () => {});     // استخدام فعلي = تمديد الجلسة من غير ما يطلب كود تاني
    return p;
  },
  // ١) بنسأل السيرفر: الإيميل مدعو؟ لو لأ ما نبعتش كود (عشان حصة الإرسال). والرسالة واحدة في الحالتين.
  async requestCode(email) {
    await initDevice();
    const e = email.trim().toLowerCase();
    const { data: allowed } = await supabase.rpc('login_allowed', { p_email: e });
    if (allowed !== true) return { sent: false, message: MSG_SENT };
    const { error } = await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
    if (error) throw new Error(/rate|seconds|limit/i.test(error.message) ? 'استنى دقيقة وجرّب تاني' : error.message);
    return { sent: true, message: MSG_SENT };
  },
  // ٢) الكود: ٦ أرقام. بعد النجاح بنتأكد إن الحساب مفعّل ودوره مش pending.
  async verifyCode(email, code) {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: String(code).trim(), type: 'email' });
    if (error) throw new Error('الكود غلط أو انتهت صلاحيته');
    const p = await profile();
    if (!p || p.role === 'pending') { await supabase.auth.signOut(); throw new Error('الإيميل ده مش مدعو للنظام — اطلب من المالك أو المدير يضيفك'); }
    const dv = await checkDevice();
    if (dv.status !== 'approved') { await supabase.auth.signOut(); clearLogin(); throw new Error(deviceMessage(dv)); }
    markLogin(); await supabase.rpc('touch_login'); await supabase.rpc('log_event', { p_action: 'login' }); return p;
  },
  async signOut() { try { await supabase.rpc('log_event', { p_action: 'logout' }); } catch { /* */ } clearLogin(); await supabase.auth.signOut(); },
  async load() {
    const p = await profile(); const admin = isAdminRole(p?.role); const acct = p?.role === 'accountant'; const fin = admin || acct;
    const sel = (t, q = '*') => supabase.from(t).select(q);
    const jobs = {
      settings: sel('settings').then(ok), boxes: sel('boxes').order('sort').then(ok), box_items: sel('box_items').order('sort').then(ok),
      materials: sel('materials').order('name').then(ok), orders: sel('orders', '*, order_items(*)').order('delivery_date', { ascending: false }).limit(1000).then(ok),
    };
    if (!acct) Object.assign(jobs, {
      day_closings: sel('day_closings').order('created_at', { ascending: false }).limit(500).then(ok),
      stock_movements: sel('stock_movements').order('created_at', { ascending: false }).limit(300).then(ok),
    });
    if (fin) Object.assign(jobs, {   // المالك والمدير والمحاسب (المحاسب قراءة بس — RLS في الداتابيس)
      payments: sel('payments').then(ok), dues: sel('dues').order('due_date').then(ok), supplier_items: sel('supplier_items').order('name').then(ok),
      customers: sel('customers').order('name').then(ok), suppliers: sel('suppliers').order('name').then(ok), vehicles: sel('vehicles').order('created_at').then(ok),
      expenses: sel('expenses').order('expense_date', { ascending: false }).limit(3000).then(ok), expense_payments: sel('expense_payments').then(ok),
      month_locks: sel('month_locks').then(ok), inventory_counts: sel('inventory_counts').then(ok),
      payroll: supabase.rpc('payroll_totals').then(ok).then((rows) => Object.fromEntries((rows || []).map((r) => [r.month, Number(r.total)]))),
    });
    if (admin) Object.assign(jobs, {
      user_devices: sel('user_devices').order('last_seen', { ascending: false }).then(ok),
      employees: sel('employees').order('created_at').then(ok), hr_adjustments: sel('hr_adjustments').then(ok),
      staff_invites: sel('staff_invites').order('created_at', { ascending: false }).then(ok), profiles: sel('profiles').order('created_at').then(ok),
      activity_log: sel('activity_log').order('created_at', { ascending: false }).limit(300).then(ok),
      leads: sel('leads').order('created_at', { ascending: false }).limit(500).then(ok),
      lead_contacts: sel('lead_contacts').then((r) => (r.error ? [] : r.data || [])),   // جداول اختيارية: لو مش موجودة ما توقفش التحميل
      lead_stage_history: sel('lead_stage_history').order('created_at', { ascending: false }).limit(1000).then((r) => (r.error ? [] : r.data || [])),
    });
    const keys = Object.keys(jobs); const vals = await Promise.all(Object.values(jobs));
    const out = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
    out.settings = out.settings[0] || { id: 1, data: {} };
    return out;
  },
  async saveRow(table, row) {
    const { id, ...rest } = row;
    if (table === 'box_items' && !id) return ok(await supabase.from(table).upsert(rest, { onConflict: 'box_id,material_id' }).select().single());
    if (id !== undefined && id !== null && id !== '') return ok(await supabase.from(table).update(rest).eq('id', id).select().single());
    return ok(await supabase.from(table).insert(rest).select().single());
  },
  async deleteRow(table, id) { if (table === 'expenses') return this.deleteExpense(id); ok(await supabase.from(table).delete().eq('id', id)); },
  async saveOrder(order, items) {
    const o = { ...order }; delete o.order_items;
    return ok(await supabase.rpc('save_order', { p_order: o, p_items: items }));
  },
  async setStatus(id, status) { ok(await supabase.rpc('set_order_status', { p_id: id, p_status: status })); },
  async updateLead(id, patch) { ok(await supabase.rpc('update_lead', { p_id: id, p_patch: patch })); },
  async deleteOrder(id) { ok(await supabase.rpc('delete_order', { p_id: id })); },
  async receiveStock(materialId, qty, note, unitCost) { ok(await supabase.rpc('receive_stock', { p_material: materialId, p_qty: qty, p_note: note || null, p_unit_cost: unitCost || null })); },
  async adjustStock(materialId, delta, note) { ok(await supabase.rpc('adjust_stock', { p_material: materialId, p_delta: delta, p_note: note || null })); },
  async recordExpense(exp, deposit = 0, method = 'cash') { return ok(await supabase.rpc('record_expense', { p_expense: exp, p_deposit: Number(deposit) || 0, p_method: method })); },
  async payExpense(id, amount, method = 'cash', note = '', date) { ok(await supabase.rpc('pay_expense', { p_expense: id, p_amount: Number(amount), p_method: method, p_note: note || null, p_date: date || new Date().toISOString().slice(0, 10) })); },
  async deleteExpense(id) { ok(await supabase.rpc('delete_expense', { p_id: id })); },
  async lockMonth(m) { ok(await supabase.rpc('lock_month', { p_month: m })); },
  async unlockMonth(m) { ok(await supabase.rpc('unlock_month', { p_month: m })); },
  async saveCounts(month, rows) { ok(await supabase.rpc('save_counts', { p_month: month, p_rows: rows })); },
  async closeDay(date, confirmed, notes = '', reasons = {}) { return ok(await supabase.rpc('close_day', { p_date: date, p_confirmed: confirmed === '' || confirmed == null ? null : Number(confirmed), p_notes: notes || null, p_reasons: reasons })); },
  async inviteStaff({ email, role, full_name }) { ok(await supabase.from('staff_invites').upsert({ email: email.trim().toLowerCase(), role, full_name: full_name || null, accepted_at: null }, { onConflict: 'email' })); },
  async approveDevice(id) { ok(await supabase.rpc('approve_device', { p_id: id })); },
  async revokeDevice(id) { ok(await supabase.rpc('revoke_device', { p_id: id })); },
  async setUserSecurity(userId, max, ip) { ok(await supabase.rpc('set_user_security', { p_user: userId, p_max: Number(max), p_ip: ip || '' })); },
  async cancelInvite(email) { ok(await supabase.from('staff_invites').delete().eq('email', email)); },
  async updateProfile(id, patch) { ok(await supabase.from('profiles').update(patch).eq('id', id)); },
  async log(action, details) { await supabase.rpc('log_event', { p_action: action, p_details: details || null }); },
};
