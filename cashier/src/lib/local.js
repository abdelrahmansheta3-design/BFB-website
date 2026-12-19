// وضع التجربة: كل البيانات على المتصفح (localStorage). بيتستخدم لو Supabase مش متظبط.
import { seedData } from './seed.js';
import { AI_AGENT_SEED } from './ai-seed.js';
import { uid, iso, matCostPerUnit, groupOf, DEFAULT_GROUPS } from './util.js';
import { ls, markLogin, clearLogin, loginExpired } from './store.js';
import { initDevice, deviceHash, deviceLabel, deviceMessage } from './device.js';

const KEY = 'bfb_demo_v1';
const SES = 'bfb_demo_session';
let db = null;
let otp = null;
const load = () => { if (!db) { try { db = JSON.parse(ls.get(KEY)); } catch { /* */ } } if (!db) { db = seedData(); save(); } migrate(db); return db; };
const OLD_ITEM = { 'خامات أكل': 'أكل', 'مشروبات': 'مياه', 'تغليف وكراتين': 'كراتين', 'صيانة مركبات': 'صيانة عربية', 'تأمين وترخيص مركبات': 'تأمين وترخيص', 'توصيل ونقل': 'توصيل ونقل', 'تسويق وإعلانات': 'سوشيال ميديا' };
function migrate(d) {
  ['suppliers', 'vehicles', 'expenses', 'expense_payments', 'month_locks', 'inventory_counts', 'day_closings', 'staff_invites', 'customers', 'supplier_items', 'user_devices', 'leads', 'lead_contacts', 'lead_stage_history', 'webhook_queue', 'ai_jobs', 'ai_job_events', 'ai_approvals', 'ai_messages'].forEach((k) => { d[k] ||= []; });
  if (!d.ai_agents) d.ai_agents = AI_AGENT_SEED.map((a) => ({ ...a, model: null, workflow_url: null, enabled: false, paused: false, instructions: '', daily_budget_usd: 1, monthly_budget_usd: 20, max_tasks_per_day: 20, max_retries: 2, external_comm: false }));
  d.leads.forEach((l) => { l.outreach_status ||= 'new'; });
  if (!d.customers.length || d.orders.some((o) => !o.customer_id)) d.orders.forEach((o) => {
    if (o.customer_id) return; const key = (c) => `${c.name}|${c.company || ''}|${c.phone || ''}`;
    let c = d.customers.find((x) => key(x) === `${o.customer_name}|${o.company || ''}|${o.customer_phone || ''}`);
    if (!c) { c = { id: uid(), name: o.customer_name, company: o.company || '', title: '', phone: o.customer_phone || '', email: '', address: o.address || '', notes: '', credit_limit: null, active: true, created_at: new Date().toISOString() }; d.customers.push(c); }
    o.customer_id = c.id;
  });
  d.profiles.forEach((p) => { if (!p.email) p.email = `${p.username}@bfb.demo`; });
  d.materials.forEach((m) => { m.specs ||= {}; m.packs ||= []; });
  d.profiles.forEach((p) => { p.max_devices ||= 1; p.allowed_ip ??= ''; }); d.settings.data.device_lock ??= true;
  d.materials.forEach((m) => { if (m.avg_cost == null) { m.avg_cost = (Number(m.purchase_price) || 0) / (Number(m.price_per) || 1); m.last_cost = m.avg_cost; } });
  d.settings.data.expense_groups ||= DEFAULT_GROUPS; d.settings.data.due_alert_days ??= 3;
  const groups = d.settings.data.expense_groups;
  d.expenses.forEach((e) => {
    if (OLD_ITEM[e.category]) e.category = OLD_ITEM[e.category];
    if (!e.kind) { const g = groupOf(groups, e.category); e.group_name = g?.name; e.kind = g?.kind || 'opex'; e.meta ||= {}; }
    if (!d.expense_payments.some((p) => p.expense_id === e.id) && e.paid) d.expense_payments.push({ id: uid(), expense_id: e.id, amount: e.amount, method: ['cash', 'transfer', 'cheque', 'card'].includes(e.payment_method) ? e.payment_method : 'other', paid_at: e.paid_at || e.expense_date, note: '' });
  });
}
// إجمالي المرتبات الشهري (للمحاسب: من غير تفاصيل كل موظف)
const payrollTotals = (d) => { const out = {}; const now = new Date();
  for (let i = 0; i < 37; i++) { const dt = new Date(now.getFullYear(), now.getMonth() - i, 15); const m = dt.toISOString().slice(0, 7); let t = 0;
    d.employees.filter((e) => e.active && (!e.start_date || e.start_date.slice(0, 7) <= m)).forEach((e) => { t += Number(e.monthly_salary) + d.hr_adjustments.filter((a) => a.employee_id === e.id && a.month.slice(0, 7) === m).reduce((s, a) => s + (a.kind === 'bonus' ? 1 : -1) * Number(a.amount), 0); }); out[m] = t; }
  return out; };
// وضع التجربة: نفس منطق السيرفر. الـIP هنا ثابت (203.0.113.7) ولو عايز تجرّب غيره: localStorage bfb_demo_ip
const demoIp = () => ls.get('bfb_demo_ip') || '203.0.113.7';
async function registerDevice(p) {
  await initDevice(); const d = load(); const h = deviceHash(); const ip = demoIp(); const now = new Date().toISOString();
  const alog = (action, details) => { d.activity_log.unshift({ id: uid(), user_id: p.id, user_name: p.full_name, role: p.role, action, details, created_at: now }); };
  if (p.allowed_ip && !p.allowed_ip.split(',').map((x) => x.trim()).includes(ip)) { alog('login_blocked_ip', { ip }); save(); return { status: 'ip_blocked', ip }; }
  let dev = d.user_devices.find((x) => x.user_id === p.id && x.device_hash === h); let status;
  if (dev) { dev.last_seen = now; dev.ip = ip; status = dev.status; }
  else {
    const first = !d.user_devices.some((x) => x.user_id === p.id && x.status === 'approved'); status = first ? 'approved' : 'pending';
    d.user_devices.push({ id: uid(), user_id: p.id, device_hash: h, label: deviceLabel(), ip, status, first_seen: now, last_seen: now, approved_at: first ? now : null });
    alog(first ? 'device_registered' : 'device_pending', { label: deviceLabel(), ip });
  }
  if (d.settings.data.device_lock === false) status = 'approved';
  save(); return { status, ip };
}
const monthOf = (d) => String(d).slice(0, 7);
const assertOpen = (date) => { if (date && load().month_locks.some((l) => l.month === monthOf(date))) throw new Error(`شهر ${monthOf(date)} مقفول — المالك بس يقدر يفتحه`); };
const freeze = (o) => { const d = load(); (o.order_items || []).forEach((oi) => { oi.cost_snapshot = d.box_items.filter((b) => b.box_id === oi.box_id).reduce((s, b) => { const m = d.materials.find((x) => x.id === b.material_id); return s + (m ? matCostPerUnit(m) * b.qty : 0); }, 0); }); };
const unfreeze = (o) => (o.order_items || []).forEach((oi) => { oi.cost_snapshot = null; });
const save = () => ls.set(KEY, JSON.stringify(db));
const me = () => load().profiles.find((p) => p.id === ls.get(SES));
const isAdmin = () => ['owner', 'manager'].includes(me()?.role);
const need = (ok) => { if (!ok) throw new Error('مش مسموح'); };

const log = (action, details) => {
  const u = me(); load().activity_log.unshift({ id: uid(), user_id: u?.id, user_name: u?.full_name, role: u?.role, action, details, created_at: new Date().toISOString() });
  db.activity_log = db.activity_log.slice(0, 500);
};

function orderStock(orderId, sign) {
  const d = load(); const o = d.orders.find((x) => x.id === orderId); const need = {};
  (o.order_items || []).forEach((oi) => d.box_items.filter((b) => b.box_id === oi.box_id).forEach((b) => { need[b.material_id] = (need[b.material_id] || 0) + b.qty * oi.qty; }));
  Object.entries(need).forEach(([mid, q]) => {
    const m = d.materials.find((x) => x.id === mid); if (!m) return;
    m.stock = Math.round((m.stock + sign * q) * 100) / 100;
    d.stock_movements.unshift({ id: uid(), material_id: mid, delta: sign * q, kind: sign < 0 ? 'consume' : 'return', order_id: orderId, note: 'طلب #' + o.order_no, created_by_name: me()?.full_name, created_at: new Date().toISOString() });
  });
}

export const local = {
  mode: 'demo',
  async session() {
    const p = me(); if (!p || !p.active) return null;
    if (loginExpired()) { ls.del(SES); clearLogin(); return null; }     // الجلسة ١٢ ساعة
    const dv = await registerDevice(p); if (dv.status !== 'approved') { ls.del(SES); clearLogin(); return null; }   // جهاز معتمد + IP مسموح
    return strip(p);
  },
  // وضع التجربة: الكود بيظهر على الشاشة بدل الإيميل
  async requestCode(email) {
    const e = email.trim().toLowerCase(); const d = load();
    const known = d.profiles.find((x) => x.email === e && x.active) || d.staff_invites.find((x) => x.email === e);
    if (!known) return { sent: false, demoError: 'الإيميل ده مش مدعو (وضع التجربة). جرّب owner@bfb.demo أو manager@bfb.demo أو cashier@bfb.demo' };
    const code = String(Math.floor(100000 + Math.random() * 900000)); otp = { email: e, code, at: Date.now(), tries: 0 };
    return { sent: true, demoCode: code, message: 'وضع التجربة: الكود ظاهر تحت بدل ما يوصل على الإيميل.' };
  },
  // وضع التجربة: أي مستخدم تجريبي بكلمة المرور demo1234
  async signInPassword(email, password) {
    const e = email.trim().toLowerCase(); const d = load(); const bad = 'الإيميل أو كلمة المرور غلط';
    const p = d.profiles.find((x) => x.email === e); if (!p || password !== 'demo1234') throw new Error(bad);
    if (!p.active) throw new Error('الحساب موقوف');
    const dv = await registerDevice(p); if (dv.status !== 'approved') throw new Error(deviceMessage(dv));
    ls.set(SES, p.id); markLogin(); log('login'); save(); return strip(p);
  },
  async setStaffPassword() { throw new Error('مش متاح في وضع التجربة'); },
  async verifyCode(email, code) {
    const e = email.trim().toLowerCase(); const d = load();
    if (!otp || otp.email !== e) throw new Error('اطلب كود الأول');
    if (otp.tries >= 5) throw new Error('محاولات كتير — اطلب كود جديد');
    if (Date.now() - otp.at > 10 * 60 * 1000) throw new Error('الكود انتهت صلاحيته');
    if (String(code).trim() !== otp.code) { otp.tries++; throw new Error('الكود غلط أو انتهت صلاحيته'); }
    otp = null;
    let p = d.profiles.find((x) => x.email === e);
    if (!p) { const inv = d.staff_invites.find((x) => x.email === e); p = { id: uid(), username: e.split('@')[0], email: e, full_name: inv.full_name || e.split('@')[0], role: inv.role, active: true }; d.profiles.push(p); inv.accepted_at = new Date().toISOString(); }
    if (!p.active) throw new Error('الحساب موقوف');
    const dv = await registerDevice(p); if (dv.status !== 'approved') throw new Error(deviceMessage(dv));
    ls.set(SES, p.id); markLogin(); log('login'); save(); return strip(p);
  },
  async signOut() { log('logout'); save(); ls.del(SES); clearLogin(); },
  async load() {
    const d = load(); const admin = isAdmin(); const acct = me()?.role === 'accountant'; const fin = admin || acct;
    const out = { settings: d.settings, boxes: d.boxes, box_items: d.box_items, materials: d.materials, orders: d.orders };
    if (!acct) Object.assign(out, { day_closings: d.day_closings.filter((c) => admin || c.user_id === me()?.id), stock_movements: d.stock_movements.slice(0, 300) });
    if (fin) Object.assign(out, { payments: d.payments, dues: d.dues, supplier_items: d.supplier_items, customers: d.customers, suppliers: d.suppliers, vehicles: d.vehicles, expenses: d.expenses, expense_payments: d.expense_payments, month_locks: d.month_locks, inventory_counts: d.inventory_counts, payroll: payrollTotals(d) });
    if (admin) Object.assign(out, { user_devices: d.user_devices, employees: d.employees, hr_adjustments: d.hr_adjustments, staff_invites: d.staff_invites, profiles: d.profiles.map(strip), activity_log: d.activity_log.slice(0, 300), leads: d.leads || [], lead_contacts: d.lead_contacts || [], lead_stage_history: d.lead_stage_history || [] });
    return JSON.parse(JSON.stringify(out));
  },
  async saveRow(table, row) {
    need(isAdmin()); const d = load(); const t = d[table]; const r = { ...row };
    if (table === 'settings') { d.settings = { id: 1, data: r.data }; save(); return; }
    if (table === 'expenses') { assertOpen(r.expense_date); const old = t.find((x) => x.id === r.id); if (old) assertOpen(old.expense_date); }
    if (!r.id) r.id = uid();
    let i = t.findIndex((x) => x.id === r.id);
    if (i < 0 && table === 'box_items') i = t.findIndex((x) => x.box_id === r.box_id && x.material_id === r.material_id);
    if (i >= 0) t[i] = { ...t[i], ...r, id: t[i].id }; else t.push(r);
    save(); return r;
  },
  async deleteRow(table, id) { need(isAdmin()); if (table === 'expenses') return this.deleteExpense(id); const d = load(); d[table] = d[table].filter((x) => x.id !== id); save(); },
  async updateLead(id, patch) {
    need(isAdmin()); const d = load(); d.leads = d.leads || []; d.lead_stage_history = d.lead_stage_history || []; d.webhook_queue = d.webhook_queue || [];
    const l = d.leads.find((x) => x.id === id); if (!l) return;
    const who = me()?.full_name || me()?.username || 'نظام';
    for (const field of ['status', 'outreach_status']) {
      if (patch[field] !== undefined && patch[field] !== l[field]) {
        d.lead_stage_history.push({ id: uid(), lead_id: id, field, from_value: l[field], to_value: patch[field], changed_by: who, created_at: new Date().toISOString() });
        if (field === 'outreach_status' && patch[field] === 'approved') {
          d.webhook_queue.push({ id: uid(), kind: 'outreach_approved', payload: { lead_id: id, name: l.name, company: l.company, email: l.email, phone: l.phone, generated_subject: l.generated_subject, generated_body: l.generated_body }, created_at: new Date().toISOString(), sent_at: null, attempts: 0 });
        }
      }
    }
    Object.assign(l, patch, { updated_at: new Date().toISOString() }); save();
  },
  async saveOrder(order, items) {
    need(isAdmin()); const d = load(); if (!items.length) throw new Error('الطلب لازم يكون فيه بوكس واحد على الأقل');
    const subtotal = items.reduce((s, i) => s + i.qty * (Number(i.unit_price) || 0), 0); const discount = Number(order.discount) || 0;
    let o = order.id ? d.orders.find((x) => x.id === order.id) : null; const isNew = !o;
    assertOpen(order.delivery_date); if (o) assertOpen(o.delivery_date);
    if (o && o.stock_consumed) orderStock(o.id, 1);
    if (!o) { o = { id: uid(), order_no: Math.max(1000, ...d.orders.map((x) => x.order_no)) + 1, status: 'new', stock_consumed: false, created_at: new Date().toISOString(), created_by: me()?.id }; d.orders.push(o); }
    Object.assign(o, order, { id: o.id, order_no: o.order_no, status: o.status, stock_consumed: o.stock_consumed, subtotal, discount, total: Math.max(subtotal - discount, 0), updated_at: new Date().toISOString() });
    o.order_items = items.map((i) => ({ id: uid(), box_id: i.box_id, box_name: i.box_name, qty: Number(i.qty), unit_price: Number(i.unit_price) || 0, notes: i.notes || '' }));
    if (o.stock_consumed) orderStock(o.id, -1);
    if (o.status === 'delivered') freeze(o);
    log(isNew ? 'order_created' : 'order_updated', { order_no: o.order_no }); save(); return o.id;
  },
  async setStatus(id, status) {
    const d = load(); need(me()); const o = d.orders.find((x) => x.id === id);
    if (status === 'cancelled') need(isAdmin());
    assertOpen(o.delivery_date);
    const needs = ['ready', 'delivered'].includes(status);
    if (needs && !o.stock_consumed) orderStock(id, -1); else if (!needs && o.stock_consumed) orderStock(id, 1);
    o.status = status; o.stock_consumed = needs; o.updated_at = new Date().toISOString();
    if (status === 'delivered') freeze(o); else unfreeze(o);
    log('order_status', { order_no: o.order_no, status }); save();
  },
  async deleteOrder(id) {
    need(isAdmin()); const d = load(); const o = d.orders.find((x) => x.id === id); assertOpen(o.delivery_date); if (o.stock_consumed) orderStock(id, 1);
    d.orders = d.orders.filter((x) => x.id !== id); d.payments = d.payments.filter((p) => p.order_id !== id); d.dues = d.dues.filter((p) => p.order_id !== id);
    log('order_deleted', { order_no: o.order_no }); save();
  },
  async receiveStock(materialId, qty, note, unitCost) {
    const d = load(); need(me()); if (!(qty > 0)) throw new Error('الكمية لازم تكون أكبر من صفر');
    const m = d.materials.find((x) => x.id === materialId); m.stock = Math.round((m.stock + qty) * 100) / 100;
    d.stock_movements.unshift({ id: uid(), material_id: materialId, delta: qty, kind: 'receive', unit_cost: unitCost, note, created_by_name: me()?.full_name, created_at: new Date().toISOString() });
    log('stock_received', { material: m.name, qty }); save();
  },
  async adjustStock(materialId, delta, note) {
    need(isAdmin()); const d = load(); const m = d.materials.find((x) => x.id === materialId); m.stock = Math.round((m.stock + delta) * 100) / 100;
    d.stock_movements.unshift({ id: uid(), material_id: materialId, delta, kind: 'adjust', note, created_by_name: me()?.full_name, created_at: new Date().toISOString() });
    log('stock_adjusted', { material: m.name, delta }); save();
  },
  async recordExpense(exp, deposit = 0, method = 'cash') {
    need(isAdmin()); const d = load(); const amt = Number(exp.amount); if (!(amt > 0)) throw new Error('اكتب المبلغ');
    const date = exp.expense_date || iso(); assertOpen(date);
    const credit = exp.payment_method === 'credit';
    const e = { ...exp, id: uid(), expense_date: date, amount: amt, kind: exp.kind || 'opex', meta: exp.meta || {}, created_at: new Date().toISOString() };
    d.expenses.push(e);
    const pay = credit ? Math.min(Math.max(Number(deposit) || 0, 0), amt) : amt;
    if (pay > 0) d.expense_payments.push({ id: uid(), expense_id: e.id, amount: pay, method: credit ? method : exp.payment_method, paid_at: date, note: '' });
    const qty = Number(e.qty);
    if (e.material_id && qty > 0) {
      const m = d.materials.find((x) => x.id === e.material_id); const unit = amt / qty;
      m.avg_cost = m.stock > 0 && m.avg_cost > 0 ? (m.stock * m.avg_cost + qty * unit) / (m.stock + qty) : unit; m.last_cost = unit;
      m.stock = Math.round((m.stock + qty) * 100) / 100;
      d.stock_movements.unshift({ id: uid(), material_id: m.id, delta: qty, kind: 'receive', unit_cost: unit, note: 'مشتريات (مصروف)', created_by_name: me()?.full_name, created_at: new Date().toISOString() });
    }
    log('expense_recorded', { amount: amt, category: exp.category }); save(); return e.id;
  },
  async payExpense(id, amount, method = 'cash', note = '', date) {
    need(isAdmin()); const d = load(); const e = d.expenses.find((x) => x.id === id); if (!e) throw new Error('المصروف غير موجود');
    const paid = d.expense_payments.filter((p) => p.expense_id === id).reduce((s, p) => s + Number(p.amount), 0);
    const amt = Number(amount); if (!(amt > 0)) throw new Error('اكتب المبلغ');
    if (amt > Number(e.amount) - paid + 0.005) throw new Error(`المبلغ أكبر من المتبقي (${Math.round((e.amount - paid) * 100) / 100})`);
    d.expense_payments.push({ id: uid(), expense_id: id, amount: amt, method, paid_at: date || iso(), note }); log('expense_paid', { amount: amt }); save();
  },
  async deleteExpense(id) {
    need(isAdmin()); const d = load(); const e = d.expenses.find((x) => x.id === id); if (!e) return; assertOpen(e.expense_date);
    if (e.material_id && Number(e.qty) > 0) { const m = d.materials.find((x) => x.id === e.material_id); if (m) { m.stock = Math.round((m.stock - e.qty) * 100) / 100; d.stock_movements.unshift({ id: uid(), material_id: m.id, delta: -e.qty, kind: 'adjust', note: 'إلغاء مشتريات (مسح مصروف)', created_by_name: me()?.full_name, created_at: new Date().toISOString() }); } }
    d.expenses = d.expenses.filter((x) => x.id !== id); d.expense_payments = d.expense_payments.filter((p) => p.expense_id !== id); log('expense_deleted', { amount: e.amount }); save();
  },
  async lockMonth(m) { need(isAdmin()); const d = load(); if (!d.month_locks.some((l) => l.month === m)) d.month_locks.push({ month: m, locked_by: me()?.id, locked_at: new Date().toISOString() }); log('month_locked', { month: m }); save(); },
  async unlockMonth(m) { need(me()?.role === 'owner'); const d = load(); d.month_locks = d.month_locks.filter((l) => l.month !== m); log('month_unlocked', { month: m }); save(); },
  async saveCounts(month, rows) {
    need(isAdmin()); const d = load(); assertOpen(month + '-01');
    rows.forEach((r) => { const m = d.materials.find((x) => x.id === r.material_id); if (!m) return; const row = { month, material_id: r.material_id, qty: Number(r.qty), value: Math.round(Number(r.qty) * matCostPerUnit(m) * 100) / 100, created_at: new Date().toISOString() };
      const i = d.inventory_counts.findIndex((c) => c.month === month && c.material_id === r.material_id); if (i >= 0) d.inventory_counts[i] = { ...d.inventory_counts[i], ...row }; else d.inventory_counts.push({ id: uid(), ...row }); });
    log('counts_saved', { month }); save();
  },
  // تقفيل يوم الكاشير: insert-only — ما فيش تعديل ولا مسح. العدد المتوقع بيتحسب هنا مش من الواجهة.
  async closeDay(date, confirmed, notes = '', reasons = {}) {
    const d = load(); need(me()); const n = Number(confirmed);
    if (!Number.isFinite(n) || n < 0 || confirmed === '' || confirmed == null) throw new Error('اكتب عدد الأوردرات اللي سلّمتها');
    const day = d.orders.filter((o) => o.delivery_date === date);
    const delivered = day.filter((o) => o.status === 'delivered');
    for (const o of day.filter((x) => !['delivered', 'cancelled'].includes(x.status))) if (!String(reasons[o.id] || '').trim()) throw new Error(`حدد سبب عدم تسليم أوردر #${o.order_no}`);
    if (n !== delivered.length && !String(notes || '').trim()) throw new Error(`العدد (${n}) مختلف عن السيستم (${delivered.length}) — اكتب السبب`);
    const boxes = {}; delivered.forEach((o) => o.order_items.forEach((i) => { boxes[i.box_name] = (boxes[i.box_name] || 0) + i.qty; }));
    const c = { id: uid(), date, user_id: me()?.id, user_name: me()?.full_name, expected_count: delivered.length, confirmed_count: n, order_ids: delivered.map((o) => o.id), details: { reasons, boxes }, notes: notes || '', discrepancy: n !== delivered.length, created_at: new Date().toISOString() };
    d.day_closings.unshift(c); log('day_closed', { date, expected: delivered.length, confirmed: n, discrepancy: c.discrepancy }); save(); return c.id;
  },
  async inviteStaff({ email, role, full_name }) {
    need(isAdmin()); const d = load(); const e = email.trim().toLowerCase(); if (role === 'owner') need(me()?.role === 'owner');
    d.staff_invites = d.staff_invites.filter((x) => x.email !== e); d.staff_invites.unshift({ email: e, role, full_name: full_name || '', created_at: new Date().toISOString(), accepted_at: null }); save();
  },
  async approveDevice(id) {
    need(isAdmin()); const d = load(); const dv = d.user_devices.find((x) => x.id === id); if (!dv) throw new Error('الجهاز غير موجود'); const p = d.profiles.find((x) => x.id === dv.user_id);
    if (p.role === 'owner') need(me()?.role === 'owner');
    if (dv.status !== 'approved' && d.user_devices.filter((x) => x.user_id === p.id && x.status === 'approved').length >= p.max_devices) throw new Error(`وصل للحد الأقصى (${p.max_devices}) أجهزة — الغي جهاز أو زوّد الحد`);
    dv.status = 'approved'; dv.approved_by = me()?.id; dv.approved_at = new Date().toISOString(); log('device_approved', { user: p.full_name, label: dv.label }); save();
  },
  async revokeDevice(id) { need(isAdmin()); const d = load(); const dv = d.user_devices.find((x) => x.id === id); if (!dv) return; const p = d.profiles.find((x) => x.id === dv.user_id); if (p.role === 'owner') need(me()?.role === 'owner'); dv.status = 'revoked'; log('device_revoked', { user: p.full_name, label: dv.label }); save(); },
  async setUserSecurity(userId, max, ip) { need(isAdmin()); const d = load(); const p = d.profiles.find((x) => x.id === userId); if (p.role === 'owner') need(me()?.role === 'owner'); if (!(max >= 1 && max <= 20)) throw new Error('عدد الأجهزة من ١ لـ ٢٠'); p.max_devices = Number(max); p.allowed_ip = String(ip || '').replace(/\s/g, ''); log('security_changed', { user: p.full_name, max: p.max_devices, ip: p.allowed_ip }); save(); },
  async cancelInvite(email) { need(isAdmin()); const d = load(); d.staff_invites = d.staff_invites.filter((x) => x.email !== email); save(); },
  async updateProfile(id, patch) { need(isAdmin()); const p = load().profiles.find((x) => x.id === id); if (p.role === 'owner' || patch.role === 'owner') need(me()?.role === 'owner'); Object.assign(p, patch); save(); },
  // ===== AI OS — demo mode: same rules as the SQL functions, only the mock workflow can run =====
  async loadAI() {
    need(isAdmin()); const d = load(); const sd = d.settings.data;
    return { agents: [...d.ai_agents].sort((a, b) => a.sort - b.sort), jobs: [...d.ai_jobs].reverse(), events: d.ai_job_events, approvals: [...d.ai_approvals].reverse(), messages: d.ai_messages, records: d.ai_records || [], kill: sd.ai_kill_switch === true, testMode: sd.ai_test_mode !== false };
  },
  async aiUpload() { throw new Error('demo mode: photo upload needs the real CRM'); },
  async aiSend(agentId, message) {
    need(isAdmin()); const d = load(); const a = d.ai_agents.find((x) => x.id === agentId); const now = new Date().toISOString();
    if (!String(message || '').trim()) throw new Error('message is empty');
    if (d.settings.data.ai_kill_switch) throw new Error('AI emergency stop is on');
    if (!a.workflow_url) throw new Error(`agent ${a.name} is not configured (no workflow connected)`);
    if (!a.enabled) throw new Error(`agent ${a.name} is disabled`); if (a.paused) throw new Error(`agent ${a.name} is paused`);
    if (a.workflow_url !== 'mock://echo') throw new Error('demo mode can only run the mock workflow (mock://echo)');
    const j = { id: uid(), trace_id: uid(), parent_job_id: null, agent_id: a.id, title: message.trim().slice(0, 140), input: { message: message.trim() }, status: 'queued', progress: null, retry_count: 0, test_mode: true, artifacts: [], sources: [], created_at: now, cost_actual_usd: null, cost_estimated_usd: null };
    d.ai_jobs.push(j); d.ai_messages.push({ id: uid(), agent_id: a.id, role: 'user', body: message.trim(), job_id: j.id, created_at: now });
    const ev = (type, status, msg, source = 'mock') => { j.status = status; d.ai_job_events.push({ id: d.ai_job_events.length + 1, event_id: uid(), job_id: j.id, trace_id: j.trace_id, agent_id: a.id, type, status, message: msg, data: {}, source, created_at: new Date().toISOString() }); };
    ev('job.created', 'queued', 'Task created in CRM', 'crm'); save();
    setTimeout(() => { ev('job.started', 'running', 'MOCK workflow started (no external call, no cost)'); j.started_at = new Date().toISOString(); j.progress = 50; save(); }, 800);
    setTimeout(() => {
      const sum = `TEST MODE — mock reply. No real agent is connected yet. Your request was: "${message.trim().slice(0, 300)}"`;
      ev('job.completed', 'succeeded', null); j.output_summary = sum; j.progress = 100; j.finished_at = new Date().toISOString(); j.model = 'mock'; j.cost_actual_usd = 0;
      d.ai_messages.push({ id: uid(), agent_id: a.id, role: 'agent', body: sum, job_id: j.id, created_at: j.finished_at }); save();
    }, 2200);
    return { job_id: j.id, trace_id: j.trace_id };
  },
  async aiRetry() { throw new Error('demo mode: retry needs the real gateway'); },
  async aiCancel(id) { need(isAdmin()); const d = load(); const j = d.ai_jobs.find((x) => x.id === id); if (['succeeded', 'failed', 'cancelled'].includes(j.status)) throw new Error('job already ' + j.status); j.status = j.status === 'queued' ? 'cancelled' : 'cancel_requested'; save(); return j.status; },
  async aiSetAgent(id, patch) {
    need(isAdmin()); const a = load().ai_agents.find((x) => x.id === id);
    if ('workflow_url' in patch && patch.workflow_url && !/^(https:\/\/|mock:\/\/(echo|sales|procurement|manager)$|builtin:\/\/hania$)/.test(patch.workflow_url)) throw new Error('workflow_url must be https:// or mock://echo');
    if ('external_comm' in patch) need(me()?.role === 'owner');
    Object.assign(a, patch, { workflow_url: 'workflow_url' in patch ? (patch.workflow_url || null) : a.workflow_url }); log('ai_agent_config', { agent: id }); save();
  },
  async aiDecide(id, decision, note) { need(isAdmin()); const ap = load().ai_approvals.find((x) => x.id === id); if (ap.status !== 'pending') throw new Error('approval already ' + ap.status); if (decision !== 'approved' && !note) throw new Error('write a reason'); Object.assign(ap, { status: decision, decision_note: note, decided_at: new Date().toISOString() }); save(); },
  async aiKill(on) { need(isAdmin()); if (!on) need(me()?.role === 'owner'); load().settings.data.ai_kill_switch = on; log(on ? 'ai_emergency_stop_on' : 'ai_emergency_stop_off'); save(); },
  async log(action, details) { log(action, details); save(); },
  reset() { ls.del(KEY); db = null; },
};
const strip = ({ password, ...p }) => p;
