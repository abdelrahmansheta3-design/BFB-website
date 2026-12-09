import { ls } from './store.js';

// الجهاز = توكن عشوائي محفوظ على المتصفح. بنبعت SHA-256 بتاعه بس (في هيدر x-bfb-device) والسيرفر بيقارنه بالأجهزة المعتمدة.
const KEY = 'bfb_device_token';
let hash = '';
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function initDevice() {
  if (hash) return hash;
  let t = ls.get(KEY);
  if (!t) { const a = new Uint8Array(32); crypto.getRandomValues(a); t = hex(a); ls.set(KEY, t); }
  hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  return hash;
}
export const deviceHash = () => hash;
export function deviceLabel() {
  const u = navigator.userAgent || '';
  const b = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'متصفح';
  const os = /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Android/.test(u) ? 'Android' : /Mac OS/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'جهاز';
  return `${b} على ${os}`;
}
export function deviceMessage(r) {
  if (r.status === 'pending') return 'الجهاز ده جديد، واتبعت طلب موافقة للمالك/المدير. جرّب تاني بعد ما يوافق.';
  if (r.status === 'revoked') return 'الجهاز ده اتلغى. اطلب من المالك/المدير يعتمده تاني.';
  if (r.status === 'ip_blocked') return `الدخول لحسابك مسموح من مكان العمل بس. الـIP بتاعك دلوقتي: ${r.ip || 'غير معروف'}.`;
  return 'الحساب ده مالوش صلاحية دخول.';
}
