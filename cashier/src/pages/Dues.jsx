import React, { useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib/api.js';
import { dateShort, iso, money, PAY, paidOf } from '../lib/util.js';
import { Badge, Empty } from '../ui.jsx';
import { OrderModal } from './Orders.jsx';

export default function Dues() {
  const { data, act } = useApp();
  const [open, setOpen] = useState(null); const [method, setMethod] = useState('transfer');
  const today = iso();
  const dues = data.dues.filter((d) => !d.paid).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const total = dues.reduce((s, d) => s + Number(d.amount), 0);
  const unpaidOrders = data.orders.filter((o) => o.status !== 'cancelled' && paidOf(data, o.id) < o.total - 0.01 && !dues.some((d) => d.order_id === o.id));
  const ord = (id) => data.orders.find((o) => o.id === id);
  const pay = (d) => act(async () => {
    await api.saveRow('payments', { order_id: d.order_id, amount: Number(d.amount), method, paid_at: iso(), notes: 'سداد مستحق' });
    await api.saveRow('dues', { id: d.id, paid: true, paid_at: iso() });
  }, 'اتسجّل الدفع ✓');
  return (
    <>
      <div className="top"><h1>المدفوعات والمستحقات</h1></div>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="kpi hl"><small>إجمالي المستحقات</small><b>{money(total)}</b></div>
        <div className="kpi"><small>متأخر</small><b className="bad-t">{dues.filter((d) => d.due_date < today).length}</b></div>
        <div className="kpi"><small>النهاردة</small><b>{dues.filter((d) => d.due_date === today).length}</b></div>
      </div>
      <div className="card tw">
        <div className="row" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>مستحقات مجدولة</h3><span className="sp" /><span className="muted small">عند التحصيل بالطريقة:</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 120 }}><option value="cash">كاش</option><option value="transfer">تحويل</option><option value="cheque">شيك</option></select></div>
        {dues.length === 0 ? <Empty>مفيش مستحقات 🎉</Empty> : <table><thead><tr><th>الميعاد</th><th>الأوردر</th><th className="num">المبلغ</th><th /></tr></thead><tbody>
          {dues.map((d) => { const o = ord(d.order_id); const late = d.due_date < today; return (
            <tr key={d.id}><td><Badge kind={late ? 'bad' : d.due_date === today ? 'warn' : 'gray'}>{d.due_date === today ? 'النهاردة' : dateShort(d.due_date)}{late && ' · متأخر'}</Badge></td>
              <td><a href="#" onClick={(e) => { e.preventDefault(); setOpen(o); }}>#{o?.order_no} — {o?.company || o?.customer_name}</a></td>
              <td className="num b">{money(d.amount)}</td><td><button className="btn sm ok" onClick={() => pay(d)}>اتدفع ✓</button></td></tr>); })}
        </tbody></table>}
      </div>
      {unpaidOrders.length > 0 && <div className="card tw"><h3>أوردرات غير مدفوعة ومن غير ميعاد</h3><table><tbody>
        {unpaidOrders.map((o) => <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => setOpen(o)}><td>#{o.order_no}</td><td>{o.company || o.customer_name}</td><td>{dateShort(o.delivery_date)}</td><td className="num b bad-t">{money(o.total - paidOf(data, o.id))}</td></tr>)}
      </tbody></table></div>}
      {open && <OrderModal order={open} onClose={() => setOpen(null)} />}
    </>
  );
}
