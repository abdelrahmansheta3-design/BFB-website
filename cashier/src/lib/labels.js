import QRCode from 'qrcode';
import { boxCount, timeOnly } from './util.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// لينك الخريطة: لينك الموقع المثبّت لو موجود (أدق)، وإلا بحث بالعنوان
export const mapUrl = (o) => (o.map_link && o.map_link.trim()) || (o.address && o.address.trim() ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address.trim())}` : '');
export const qrKind = (o) => ((o.map_link && o.map_link.trim()) ? 'pin' : (o.address && o.address.trim()) ? 'search' : 'none');

export async function labelHtml(o) {
  const url = mapUrl(o);
  const svg = url ? await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }) : '';
  const boxes = (o.order_items || []).map((i) => `<span><b>${i.qty}</b> × ${esc(i.box_name)}</span>`).join('');
  const phones = [o.receiver_phone && `${o.receiver_name ? esc(o.receiver_name) + ': ' : 'المستلم: '}<b dir="ltr">${esc(o.receiver_phone)}</b>`, o.customer_phone && `العميل: <b dir="ltr">${esc(o.customer_phone)}</b>`].filter(Boolean);
  return `<div class="lb">
    <div class="lb-h"><img src="logo.jpg" alt=""/><b>BFB</b><span class="lb-no">#${o.order_no}</span><span class="lb-t">${esc(timeOnly(o.delivery_time) || '')}</span></div>
    <div class="lb-n">${esc(o.company || o.customer_name)}</div>
    ${o.company ? `<div class="lb-c">${esc(o.customer_name)}</div>` : ''}
    ${phones.map((p) => `<div class="lb-p">📞 ${p}</div>`).join('')}
    ${o.address ? `<div class="lb-a">📍 ${esc(o.address)}</div>` : ''}
    <div class="lb-b">${boxes}<em>${boxCount(o)} بوكس</em></div>
    ${o.notes ? `<div class="lb-note">📝 ${esc(o.notes)}</div>` : ''}
    <div class="lb-q">${svg ? `<div class="qr">${svg}</div><small>امسح الكود ← الخريطة</small>` : '<small>مفيش عنوان — مفيش QR</small>'}</div>
  </div>`;
}
export const buildLabels = (orders) => Promise.all(orders.map(labelHtml));
