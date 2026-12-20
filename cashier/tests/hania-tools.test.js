import { describe, it, expect } from 'vitest';
import { checkCapacity, ordersSummary, duesSummary, stockAlerts, dubaiToday, addDays } from '../supabase/functions/_shared/hania-tools.js';

const today = '2026-12-13'; // a Sunday
const o = (id, date, qty, status = 'new', total = qty * 70) => ({ id, order_no: id, customer_name: 'C' + id, company: 'Dev' + id, delivery_date: date, status, total, order_items: [{ qty }] });

describe('Hania capacity tool (same rules as نقدر ناخد؟)', () => {
  it('says plainly when daily capacity is not set', () => {
    expect(checkCapacity({ boxes: 100 }, { settings: {}, orders: [] }, today).fact).toBe('daily_capacity_not_set');
  });
  it('100 boxes: earliest standard date respects 48h and skips Sunday', () => {
    const r = checkCapacity({ boxes: 100 }, { settings: { daily_capacity: 150 }, orders: [o(1, '2026-12-15', 80)] }, today);
    // 15th has only 70 free -> next working day is the 16th
    expect(r.earliest_standard).toBe('2026-12-16');
    expect(r.earliest_rush_tomorrow_or_later).toBe('2026-12-14');
  });
  it('checks a requested date: booked, free, 48h rule, Sunday', () => {
    const r = checkCapacity({ boxes: 100, date: '2026-12-14' }, { settings: { daily_capacity: 150 }, orders: [o(1, '2026-12-14', 60), o(2, '2026-12-14', 30, 'cancelled')] }, today);
    expect(r.requested).toMatchObject({ booked: 60, free: 90, fits_capacity: false, meets_48h_rule: false });
    expect(checkCapacity({ boxes: 10, date: '2026-12-20' }, { settings: { daily_capacity: 150 }, orders: [] }, today).requested.is_sunday).toBe(true);
  });
  it('rejects a non-positive box count', () => {
    expect(checkCapacity({ boxes: 0 }, { settings: { daily_capacity: 150 }, orders: [] }, today).error).toBeTruthy();
  });
});

describe('Hania data summaries', () => {
  it('orders summary excludes cancelled from boxes and revenue', () => {
    const r = ordersSummary({ from: '2026-12-01', to: '2026-12-31' }, { orders: [o(1, '2026-12-14', 20), o(2, '2026-12-15', 30, 'cancelled')] }, today);
    expect(r.orders).toBe(2); expect(r.boxes).toBe(20); expect(r.revenue_total_aed).toBe(1400);
  });
  it('dues split into overdue / today / next 7 days', () => {
    const r = duesSummary({}, { orders: [o(1, '2026-12-01', 20)], dues: [
      { order_id: 1, amount: 500, due_date: '2026-12-10', paid: false }, { order_id: 1, amount: 200, due_date: today, paid: false },
      { order_id: 1, amount: 100, due_date: '2026-12-18', paid: false }, { order_id: 1, amount: 900, due_date: '2026-12-01', paid: true }] }, today);
    expect(r.open_total_aed).toBe(800); expect(r.overdue).toHaveLength(1); expect(r.due_today).toHaveLength(1); expect(r.due_next_7_days).toHaveLength(1);
  });
  it('stock alerts', () => {
    const r = stockAlerts({}, { materials: [{ name: 'Bread', stock: 0, min_stock: 10 }, { name: 'Cheese', stock: 5, min_stock: 10 }, { name: 'Box', stock: 50, min_stock: 10 }] });
    expect(r.out_of_stock).toEqual(['Bread']); expect(r.low[0].name).toBe('Cheese');
  });
  it('Dubai date helpers', () => {
    expect(dubaiToday(new Date('2026-12-13T21:00:00Z'))).toBe('2026-12-14');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

import { teamFor, checkAssignment, teamPrompt } from '../supabase/functions/_shared/hania-tools.js';
describe('Hania assigns work to the team', () => {
  const agents = [
    { id: 'manager', name: 'Hania', enabled: true, workflow_url: 'builtin://hania' },
    { id: 'email_copywriter', name: 'Layla', department: 'sales', description: 'writes emails', enabled: true, workflow_url: 'https://n8n/x' },
    { id: 'lead_generation', name: 'Karim', enabled: false, workflow_url: null },
    { id: 'quotation_analysis', name: 'Tarek', enabled: true, paused: true, workflow_url: 'https://n8n/y' },
  ];
  const team = teamFor(agents);
  it('team = enabled, connected, not paused, not Hania', () => { expect(team.map((a) => a.id)).toEqual(['email_copywriter']); expect(teamPrompt(team)).toContain('Layla'); });
  it('accepts an id or a name', () => {
    expect(checkAssignment({ agent_id: 'email_copywriter', task: 'Write an email to Samana' }, team).ok).toBe(true);
    expect(checkAssignment({ agent_id: 'layla', task: 'Write an email to Samana' }, team).agent.id).toBe('email_copywriter');
  });
  it('refuses agents off the team, empty tasks, and more than 5', () => {
    expect(checkAssignment({ agent_id: 'lead_generation', task: 'Find leads please' }, team).error).toMatch(/not on the connected team/);
    expect(checkAssignment({ agent_id: 'email_copywriter', task: 'x' }, team).error).toBeTruthy();
    expect(checkAssignment({ agent_id: 'email_copywriter', task: 'Write it now' }, team, 5).error).toBeTruthy();
  });
});

import { checkCrmEntry, crmReference } from '../supabase/functions/_shared/hania-tools.js';
describe('Hania proposes CRM entries (written only after approval)', () => {
  it('expense: needs a positive amount, cleans numbers, keeps only known fields', () => {
    const r = checkCrmEntry({ kind: 'expense', data: { amount: '1,250.50 AED', supplier_name: 'Al Ain Farms', expense_date: '2026-12-14', hack: 'x' } });
    expect(r.ok).toBe(true); expect(r.content.data.amount).toBe(1250.5); expect(r.content.data.hack).toBeUndefined();
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 0 } }).error).toBeTruthy();
  });
  it('expense: credit needs a due date; bad dates and methods refused', () => {
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, payment_method: 'credit' } }).error).toMatch(/due_date/);
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, expense_date: '14/12/2026' } }).error).toBeTruthy();
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, payment_method: 'bitcoin' } }).error).toBeTruthy();
  });
  it('expense can add the purchase to inventory (material + qty) and carries VAT', () => {
    const r = checkCrmEntry({ kind: 'expense', data: { amount: '41.97', supplier_name: 'Carrefour', vat_amount: '2', material_name: 'Puck cream cheese', qty: '900', material_unit: 'g', material_category: 'food' } });
    expect(r.ok).toBe(true); expect(r.content.data.qty).toBe(900); expect(r.content.data.vat_amount).toBe(2); expect(r.summary).toMatch(/Puck/);
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, material_name: 'Eggs' } }).error).toMatch(/qty/);
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, material_name: 'Eggs', qty: 5, material_unit: 'kg' } }).error).toMatch(/g, ml or pcs/);
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, vat_amount: 11 } }).error).toMatch(/vat_amount/);
    expect(checkCrmEntry({ kind: 'expense', data: { amount: 10, qty: 5, material_unit: 'g' } }).content.data.qty).toBeUndefined();   // qty without a material is dropped
  });
  it('material: name and a g/ml/pcs unit are required', () => {
    expect(checkCrmEntry({ kind: 'material', data: { name: 'Feta', unit: 'g' } }).content.data.category).toBe('food');
    expect(checkCrmEntry({ kind: 'material', data: { name: 'Feta', unit: 'kg' } }).error).toBeTruthy();
    expect(checkCrmEntry({ kind: 'material', data: { unit: 'g' } }).error).toBeTruthy();
    expect(checkCrmEntry({ kind: 'material', data: { name: 'Box', unit: 'pcs', category: 'metal' } }).error).toBeTruthy();
  });
  it('supplier and supplier_item need names; unknown kinds refused', () => {
    expect(checkCrmEntry({ kind: 'supplier', data: {} }).error).toBeTruthy();
    expect(checkCrmEntry({ kind: 'supplier_item', data: { supplier_name: 'A', name: 'Eggs', price: '12' } }).content.data.price).toBe(12);
    expect(checkCrmEntry({ kind: 'order', data: {} }).error).toBeTruthy();
  });
  it('reference lists active suppliers and expense groups', () => {
    const r = crmReference({}, { suppliers: [{ name: 'A', kind: 'x' }, { name: 'B', active: false }], settings: { expense_groups: [{ name: 'Food', kind: 'cogs', items: ['Eggs'] }] }, materials: [] });
    expect(r.suppliers.map((s) => s.name)).toEqual(['A']); expect(r.expense_groups[0].items).toEqual(['Eggs']);
  });
});
