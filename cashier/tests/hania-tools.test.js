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
