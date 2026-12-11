import { uid, iso, addDays, DEFAULT_GROUPS, groupOf } from './util.js';

// خامات من جداول التكلفة اللي بعتها. السعر لكل 1000 (كجم/لتر) أو لكل قطعة.
const M = (name, unit, price, per, extra = {}) => ({
  id: uid(), name, unit, category: 'food', stock: 0, min_stock: 0,
  purchase_price: price, price_per: per, avg_cost: price / per, last_cost: price / per, supplier: '', notes: '', active: true, ...extra,
});
export function seedData() {
  const m = {
    nuts: M('مكسرات مشكلة (كاجو + لوز + فستق)', 'g', 70, 1000),
    straw: M('فراولة', 'g', 24, 1000),
    kiwi: M('كيوي', 'g', 18, 1000),
    pine: M('أناناس', 'g', 12, 1000),
    melon: M('شمام / كنتالوب', 'g', 8, 1000),
    cookies: M('كوكيز', 'pcs', 2.5, 1),
    toast: M('خبز توست', 'pcs', 0.3, 1, { packs: [{ name: 'كيس', size: 20 }] }),
    feno: M('رغيف فينو / ساندوتش سمسم طويل', 'pcs', 2.5, 1),
    turkey: M('تركي مدخن / لانشون', 'g', 45, 1000),
    cheese: M('جبنة شرائح', 'g', 40, 1000),
    lettuce: M('خس', 'g', 12, 1000),
    tomato: M('طماطم', 'g', 8, 1000),
    mayo: M('مايونيز / صوص خفيف', 'g', 18, 1000),
    juice: M('عصير برتقال', 'ml', 8, 1000),
    olives: M('زيتون أخضر', 'g', 25.98, 1000),
    cherry: M('طماطم كرزية', 'g', 31.96, 1000),
    cheddar: M('شيدر مكعبات', 'g', 84.95, 1000),
    cucumber: M('خيار', 'g', 17.96, 1000),
    minicake: M('ميني كيك', 'g', 42.58, 1000),
    honey: M('عسل', 'g', 67.16, 1000),
    jam: M('مربى', 'g', 37.27, 1000),
    butter: M('زبدة', 'g', 64.95, 1000),
    cream: M('قشطة', 'g', 35.56, 1000),
    samit: M('سميط', 'pcs', 4.49, 1),
    // تغليف (أسعار تقديرية، عدّلها)
    outer: M('بوكس خارجي', 'pcs', 0, 1, { category: 'packaging', specs: { 'المقاس': '30×20×6 سم' } }),
    c88: M('علبة 8×8 سم', 'pcs', 0, 1, { category: 'packaging', specs: { 'المقاس': '8×8 سم', 'السعة': '200 مل' }, packs: [{ name: 'كرتونة', size: 500 }] }),
    bottle: M('زجاجة عصير', 'pcs', 0, 1, { category: 'packaging' }),
    napkin: M('مناديل', 'pcs', 0, 1, { category: 'packaging' }),
  };
  const mk = (name, description, sort, price) => ({ id: uid(), name, description, price, active: true, sort });
  const b1 = mk('BFB Gathering', 'مكسرات، فراولة، كيوي، أناناس، شمام، ميني كيك، خبز توست، تركي مدخن، جبنة شرائح، خس، مايونيز، عصير برتقال — 1,190 سعرة', 3, 70);
  const b2 = mk('BFB Sunrise', 'مكسرات، فراولة، كيوي، أناناس، شمام، ميني كيك، رغيف طويل، تركي مدخن، جبنة شرائح، خس، طماطم، مايونيز، عصير برتقال — 990 سعرة', 1, 70);
  const b3 = mk('BFB Boost', 'سميط، زيتون، جبنة شرائح، طماطم كرزية، شيدر مكعبات، خيار، ميني كيك، عصير برتقال، عسل، مربى، زبدة، قشطة — 1,455 سعرة', 2, 80);
  const rec = (box, list) => list.map(([k, qty], i) => ({ id: uid(), box_id: box.id, material_id: m[k].id, qty, note: '', sort: i }));
  const box_items = [
    ...rec(b1, [['nuts', 60], ['straw', 35], ['kiwi', 30], ['pine', 35], ['melon', 40], ['cookies', 3], ['toast', 4], ['turkey', 60], ['cheese', 60], ['lettuce', 25], ['mayo', 20], ['juice', 200]]),
    ...rec(b2, [['nuts', 60], ['straw', 35], ['kiwi', 30], ['pine', 35], ['melon', 40], ['cookies', 3], ['feno', 1], ['turkey', 80], ['cheese', 60], ['lettuce', 25], ['tomato', 40], ['mayo', 20], ['juice', 200]]),
    ...rec(b3, [['olives', 30], ['cheese', 30], ['cherry', 40], ['cheddar', 20], ['cucumber', 40], ['minicake', 25], ['honey', 15], ['jam', 15], ['butter', 10], ['cream', 15], ['samit', 2], ['juice', 200]]),
  ];
  const profiles = [
    { id: uid(), username: 'owner', email: 'owner@bfb.demo', full_name: 'المالك', role: 'owner', active: true },
    { id: uid(), username: 'manager', email: 'manager@bfb.demo', full_name: 'عبدالرحمن (مدير)', role: 'manager', active: true },
    { id: uid(), username: 'cashier', email: 'cashier@bfb.demo', full_name: 'الكاشير', role: 'cashier', active: true },
  ];
  // أوردرات تجريبية عشان تشوف الشكل
  const today = iso();
  const mkOrder = (n, o, items) => ({
    id: uid(), order_no: n, company: '', customer_phone: '', receiver_name: '', receiver_phone: '', address: '', map_link: '',
    delivery_time: '09:00', channel: 'واتساب', source: 'واتساب', attributed_to: 'عبدالرحمن', notes: '',
    status: 'new', discount: 0, payment_method: 'cash', stock_consumed: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    ...o,
    subtotal: items.reduce((s, i) => s + i.qty * i.unit_price, 0),
    total: items.reduce((s, i) => s + i.qty * i.unit_price, 0) - (o.discount || 0),
    order_items: items.map((i) => ({ id: uid(), ...i })),
  });
  const orders = [
    mkOrder(1001, { customer_name: 'أحمد السيد', company: 'شركة النخبة للعقارات', receiver_name: 'منى', receiver_phone: '0501234567', address: 'برج الأفق، مكتب 1204، بزنس باي، دبي', delivery_date: today, delivery_time: '08:30', notes: 'من غير مكسرات في ٣ بوكسات', attributed_to: 'سوشيال ميديا', source: 'انستجرام' },
      [{ box_id: b1.id, box_name: b1.name, qty: 10, unit_price: 70 }, { box_id: b3.id, box_name: b3.name, qty: 5, unit_price: 80 }]),
    mkOrder(1002, { customer_name: 'سارة', company: 'مكتب الرؤية للمحاماة', receiver_name: 'سارة', receiver_phone: '0559876543', address: 'الخليج التجاري، دبي', delivery_date: today, delivery_time: '10:00', status: 'preparing' },
      [{ box_id: b2.id, box_name: b2.name, qty: 8, unit_price: 70 }]),
    mkOrder(1003, { customer_name: 'خالد المنصوري', company: 'مجموعة الأفق', receiver_name: 'خالد', receiver_phone: '0521112233', address: 'شارع الشيخ زايد، دبي', delivery_date: addDays(today, 1), delivery_time: '09:00', channel: 'مكالمة', payment_method: 'credit' },
      [{ box_id: b1.id, box_name: b1.name, qty: 20, unit_price: 70 }]),
    mkOrder(1004, { customer_name: 'نور', company: 'ستارت أب هب', delivery_date: addDays(today, 2), delivery_time: '09:30', source: 'ترشيح عميل' },
      [{ box_id: b3.id, box_name: b3.name, qty: 12, unit_price: 80 }]),
  ];
  const dues = [{ id: uid(), order_id: orders[2].id, amount: orders[2].total, due_date: today, paid: false, paid_at: null, reminder_sent_at: null, notes: '' }];
  const employees = [
    { id: uid(), full_name: 'محمد (شيف)', job_title: 'شيف', phone: '', user_id: null, monthly_salary: 3000, start_date: addDays(today, -60), shift_start: '06:00', hours_per_day: 8, days_off: [0], active: true, notes: '' },
  ];
  // رصيد تجريبي (في النظام الحقيقي بيبدأ صفر وانت تدخله)
  Object.values(m).forEach((x) => { x.stock = x.unit === 'pcs' ? 400 : 30000; x.min_stock = x.unit === 'pcs' ? 60 : 4000; });
  m.cheddar.stock = 1500; m.honey.stock = 2500; m.toast.stock = 20;
  const sup = (name, kind, phone) => ({ id: uid(), name, kind, phone, notes: '', active: true });
  const suppliers = [sup('الفطيم للخضار والفواكه', 'أكل', ''), sup('مصنع الكراتين الذهبي', 'تغليف وكراتين', ''), sup('محطة بنزين الإمارات', 'مركبات', '')];
  const supplier_items = [
    { id: uid(), supplier_id: suppliers[0].id, name: 'فراولة', material_id: m.straw.id, unit: 'كجم', price: 24, notes: '', active: true },
    { id: uid(), supplier_id: suppliers[0].id, name: 'كيوي', material_id: m.kiwi.id, unit: 'كجم', price: 18, notes: '', active: true },
    { id: uid(), supplier_id: suppliers[1].id, name: 'علبة 8×8 سم', material_id: m.c88.id, unit: 'كرتونة', price: 250, notes: '500 علبة في الكرتونة', active: true },
  ];
  const van = { id: uid(), name: 'فان التوصيل', plate: 'دبي A 12345', purchase_price: 45000, purchase_date: addDays(today, -90), notes: '', active: true };
  const ex = (days, category, amount, extra = {}) => { const g = groupOf(DEFAULT_GROUPS, category); return { id: uid(), expense_date: addDays(today, days), category, group_name: g?.name, kind: g?.kind || 'opex', description: '', amount, supplier_id: null, vehicle_id: null, order_id: null, material_id: null, qty: null, meta: {}, payment_method: 'cash', due_date: null, reference: '', notes: '', created_at: new Date().toISOString(), ...extra }; };
  const expenses = [
    ex(-5, 'أكل', 1000, { description: 'مشتريات فاكهة وخضار', supplier_id: suppliers[0].id }),
    ex(-4, 'كراتين', 650, { description: '١٠٠٠ بوكس', supplier_id: suppliers[1].id, payment_method: 'credit', due_date: addDays(today, 2) }),
    ex(-3, 'إيجار', 3500, { description: 'إيجار المطبخ' }),
    ex(-2, 'بنزين', 180, { vehicle_id: van.id, supplier_id: suppliers[2].id }),
    ex(-1, 'صيانة عربية', 320, { vehicle_id: van.id, description: 'تغيير زيت' }),
  ];
  const expense_payments = expenses.map((e) => ({ id: uid(), expense_id: e.id, amount: e.payment_method === 'credit' ? 200 : e.amount, method: e.payment_method === 'credit' ? 'transfer' : 'cash', paid_at: e.expense_date, note: '' }));

  // الفرص (Leads) — أمثلة على مراحل مختلفة من الـPipeline (بند ٣)
  const lead1 = { id: uid(), name: 'ريم خليفة', phone: '0557778899', email: 'reem@novatech.ae', company: 'نوفا تك', message: 'محتاجين بوكسات فطار لمؤتمر الشركة', boxes: 60, source: 'website', status: 'new', notes: '', outreach_status: 'new', assigned_to: null, research_context: null, generated_subject: null, generated_body: null, next_action: 'اتصال أول للتأكد من التاريخ والعدد', next_action_due_date: addDays(today, 1), loss_reason: null, quote_amount: null, event_date: addDays(today, 10), expected_headcount: 60, converted_customer_id: null, created_at: addDays(today, -1) + 'T10:00:00Z', updated_at: addDays(today, -1) + 'T10:00:00Z' };
  const lead2 = { id: uid(), name: 'فهد العامري', phone: '0501239876', email: 'fahad@skylineholdings.ae', company: 'سكاي لاين القابضة', message: '', boxes: 120, source: 'n8n', status: 'contacted', notes: 'شركة كبيرة — فرصة تعاقد شهري محتمل', outreach_status: 'drafted', assigned_to: 'عبدالرحمن', research_context: 'شركة مقاولات بـ٣٠٠ موظف، بتعمل بريفينج شهري لمدراء الفروع. اللينكدإن بتاع المدير التنفيذي بيوضح اهتمام بالاستدامة.', generated_subject: 'بوكسات فطار صحية لفريق سكاي لاين', generated_body: 'صباح الخير أستاذ فهد، شفنا إن سكاي لاين بتهتم بصحة الموظفين... هل تحبوا نرسل عينة بوكس تجربة؟', next_action: 'مراجعة الرسالة واعتمادها للإرسال', next_action_due_date: addDays(today, 0), loss_reason: null, quote_amount: null, event_date: null, expected_headcount: 300, converted_customer_id: null, created_at: addDays(today, -4) + 'T09:00:00Z', updated_at: addDays(today, -1) + 'T12:00:00Z' };
  const lead3 = { id: uid(), name: 'سارة يوسف', phone: '0521230000', email: 'sara@brightstart.ae', company: 'برايت ستارت للتعليم', message: '', boxes: 25, source: 'linkedin', status: 'quoted', notes: '', outreach_status: 'in_conversation', assigned_to: 'عبدالرحمن', research_context: 'مدرسة خاصة — بتسأل عن بوكسات يومية للمعلمين.', generated_subject: null, generated_body: null, next_action: 'إرسال عرض سعر نهائي بعد موافقتها على العدد', next_action_due_date: addDays(today, 2), loss_reason: null, quote_amount: 1750, event_date: null, expected_headcount: 25, converted_customer_id: null, created_at: addDays(today, -7) + 'T11:00:00Z', updated_at: addDays(today, -2) + 'T14:00:00Z' };
  const leads = [lead1, lead2, lead3];
  const lead_contacts = [
    { id: uid(), lead_id: lead2.id, name: 'منيرة سالم', title: 'مديرة الموارد البشرية', phone: '0509991122', email: 'mounira@skylineholdings.ae', is_primary: false, notes: 'هي اللي بتنسّق المواعيد فعليًا', created_at: addDays(today, -3) + 'T09:00:00Z' },
  ];
  const lead_stage_history = [
    { id: uid(), lead_id: lead2.id, field: 'status', from_value: 'new', to_value: 'contacted', changed_by: 'عبدالرحمن', created_at: addDays(today, -3) + 'T09:30:00Z' },
    { id: uid(), lead_id: lead2.id, field: 'outreach_status', from_value: 'new', to_value: 'researched', changed_by: 'n8n', created_at: addDays(today, -2) + 'T08:00:00Z' },
    { id: uid(), lead_id: lead2.id, field: 'outreach_status', from_value: 'researched', to_value: 'drafted', changed_by: 'n8n', created_at: addDays(today, -1) + 'T08:30:00Z' },
    { id: uid(), lead_id: lead3.id, field: 'status', from_value: 'new', to_value: 'quoted', changed_by: 'عبدالرحمن', created_at: addDays(today, -2) + 'T14:00:00Z' },
    { id: uid(), lead_id: lead3.id, field: 'outreach_status', from_value: 'new', to_value: 'in_conversation', changed_by: 'عبدالرحمن', created_at: addDays(today, -2) + 'T14:00:00Z' },
  ];

  return {
    suppliers, supplier_items, vehicles: [van], expenses, expense_payments, month_locks: [], inventory_counts: [], day_closings: [], staff_invites: [], leads, lead_contacts, lead_stage_history, webhook_queue: [],
    settings: { id: 1, data: {
      reminder_email: '', attribution_options: ['عبدالرحمن', 'سوشيال ميديا', 'المالك'],
      source_options: ['واتساب', 'مكالمة', 'انستجرام', 'تيك توك', 'سناب شات', 'فيسبوك', 'لينكد إن', 'جوجل', 'ترشيح عميل', 'عميل متكرر'],
      packages: [{ people: 15, price: 1050 }, { people: 30, price: 2100 }, { people: 45, price: 3150 }, { people: 60, price: 4200 }], expense_groups: DEFAULT_GROUPS, due_alert_days: 3, commission_person: 'عبدالرحمن', commission_per_box: 0.5, commission_threshold: 1000, lead_hours: 48, currency: 'درهم',
    } },
    boxes: [b1, b2, b3], materials: Object.values(m), box_items, orders, payments: [], dues, employees, hr_adjustments: [],
    stock_movements: [], activity_log: [], profiles,
  };
}
