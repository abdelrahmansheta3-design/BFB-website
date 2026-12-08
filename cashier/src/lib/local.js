// وضع التجربة: كل البيانات على المتصفح (localStorage). بيتستخدم لو Supabase مش متظبط.
import { seedData } from './seed.js';
import { uid } from './util.js';

const mem = {};
const ls = {
  get: (k) => { let v = null; try { v = localStorage.getItem(k); } catch { /* */ } return v ?? mem[k] ?? null; },
  set: (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); } catch { /* */ } },
  del: (k) => { delete mem[k]; try { localStorage.removeItem(k); } catch { /* */ } },
};
const KEY = 'bfb_demo_v1';
const SES = 'bfb_demo_session';
let db = null;
const load = () => { if (!db) { try { db = JSON.parse(ls.get(KEY)); } catch { /* */ } } if (!db) { db = seedData(); save(); } ['suppliers', 'vehicles', 'expenses'].forEach((k) => { db[k] ||= []; }); return db; };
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
  async session() { const p = me(); return p && p.active ? strip(p) : null; },
  async signIn(username, password) {
    const p = load().profiles.find((x) => x.username === username.trim().toLowerCase() && x.password === password && x.active);
    if (!p) throw new Error('اسم المستخدم أو كلمة السر غلط');
    ls.set(SES, p.id); log('login'); save(); return strip(p);
  },
  async signUpFirst() { throw new Error('وضع التجربة: استخدم owner / 1234'); },
  async signOut() { log('logout'); save(); ls.del(SES); },
  async load() {
    const d = load(); const admin = isAdmin();
    const out = { settings: d.settings, boxes: d.boxes, box_items: d.box_items, materials: d.materials, orders: d.orders, stock_movements: d.stock_movements.slice(0, 300) };
    if (admin) Object.assign(out, { payments: d.payments, dues: d.dues, employees: d.employees, hr_adjustments: d.hr_adjustments, suppliers: d.suppliers, vehicles: d.vehicles, expenses: d.expenses, profiles: d.profiles.map(strip), activity_log: d.activity_log.slice(0, 300) });
    return JSON.parse(JSON.stringify(out));
  },
  async saveRow(table, row) {
    need(isAdmin()); const d = load(); const t = d[table]; const r = { ...row };
    if (table === 'settings') { d.settings = { id: 1, data: r.data }; save(); return; }
    if (!r.id) r.id = uid();
    let i = t.findIndex((x) => x.id === r.id);
    if (i < 0 && table === 'box_items') i = t.findIndex((x) => x.box_id === r.box_id && x.material_id === r.material_id);
    if (i >= 0) t[i] = { ...t[i], ...r, id: t[i].id }; else t.push(r);
    save(); return r;
  },
  async deleteRow(table, id) { need(isAdmin()); const d = load(); d[table] = d[table].filter((x) => x.id !== id); save(); },
  async saveOrder(order, items) {
    need(isAdmin()); const d = load(); if (!items.length) throw new Error('الطلب لازم يكون فيه بوكس واحد على الأقل');
    const subtotal = items.reduce((s, i) => s + i.qty * (Number(i.unit_price) || 0), 0); const discount = Number(order.discount) || 0;
    let o = order.id ? d.orders.find((x) => x.id === order.id) : null; const isNew = !o;
    if (o && o.stock_consumed) orderStock(o.id, 1);
    if (!o) { o = { id: uid(), order_no: Math.max(1000, ...d.orders.map((x) => x.order_no)) + 1, status: 'new', stock_consumed: false, created_at: new Date().toISOString(), created_by: me()?.id }; d.orders.push(o); }
    Object.assign(o, order, { id: o.id, order_no: o.order_no, status: o.status, stock_consumed: o.stock_consumed, subtotal, discount, total: Math.max(subtotal - discount, 0), updated_at: new Date().toISOString() });
    o.order_items = items.map((i) => ({ id: uid(), box_id: i.box_id, box_name: i.box_name, qty: Number(i.qty), unit_price: Number(i.unit_price) || 0, notes: i.notes || '' }));
    if (o.stock_consumed) orderStock(o.id, -1);
    log(isNew ? 'order_created' : 'order_updated', { order_no: o.order_no }); save(); return o.id;
  },
  async setStatus(id, status) {
    const d = load(); need(me()); const o = d.orders.find((x) => x.id === id);
    if (status === 'cancelled') need(isAdmin());
    const needs = ['ready', 'delivered'].includes(status);
    if (needs && !o.stock_consumed) orderStock(id, -1); else if (!needs && o.stock_consumed) orderStock(id, 1);
    o.status = status; o.stock_consumed = needs; o.updated_at = new Date().toISOString();
    log('order_status', { order_no: o.order_no, status }); save();
  },
  async deleteOrder(id) {
    need(isAdmin()); const d = load(); const o = d.orders.find((x) => x.id === id); if (o.stock_consumed) orderStock(id, 1);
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
  async createUser({ username, password, full_name, role }) {
    need(isAdmin()); const d = load(); username = username.trim().toLowerCase();
    if (d.profiles.some((p) => p.username === username)) throw new Error('اسم المستخدم موجود');
    d.profiles.push({ id: uid(), username, password, full_name, role, active: true }); save();
  },
  async updateProfile(id, patch) { need(isAdmin()); const p = load().profiles.find((x) => x.id === id); Object.assign(p, patch); save(); },
  async log(action, details) { log(action, details); save(); },
  reset() { ls.del(KEY); db = null; },
};
const strip = ({ password, ...p }) => p;
