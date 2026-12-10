import writeExcelFile from 'write-excel-file/browser';

// بيانات مدخلة من موظفين (اسم عميل/مورد، وصف مصروف...) ممكن تبدأ بـ = أو + أو - أو @ وتتفسّر
// كصيغة لما المالك يفتح الملف في Excel. بنحط علامة اقتباس قبلها فتتعامل كنص بس (حماية من حقن الصيغ).
const safeCell = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v);

// sheets: [{ name, rows: [[cell,...], ...], widths?: [..] }] — الصف الأول هيتعمل هيدر
export async function exportXlsx(fileName, sheets) {
  const data = sheets.map((s) => ({
    sheet: s.name.slice(0, 30),
    columns: (s.widths || s.rows[0].map(() => 18)).map((width) => ({ width })),
    rightToLeft: true,
    data: s.rows.map((row, ri) => row.map((raw) => {
      const v = safeCell(raw); const isNum = typeof v === 'number';
      const head = ri === 0 || (s.boldRows || []).includes(ri);
      return { value: v ?? '', type: isNum ? Number : String, fontWeight: head ? 'bold' : undefined, backgroundColor: ri === 0 ? '#F06101' : undefined, textColor: ri === 0 ? '#FFFFFF' : undefined, format: isNum && !Number.isInteger(v) ? '#,##0.00' : undefined, align: 'right' };
    })),
  }));
  await writeExcelFile(data).toFile(fileName.endsWith('.xlsx') ? fileName : fileName + '.xlsx');
}

const esc = (v) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// PDF: بنبني صفحة تقرير مخصوصة وبنفتح نافذة الطباعة → "حفظ كـ PDF"
// sections: [{ title, rows: [[..]] , boldRows?: [index], summary?: [[label, value, kind?]] }]
export function exportPdf(title, subtitle, sections) {
  document.getElementById('print-root')?.remove();
  const root = document.createElement('div'); root.id = 'print-root';
  root.innerHTML = `
    <div class="pr-head"><img src="logo.jpg" alt="" /><div><h1>${esc(title)}</h1><p>${esc(subtitle || '')}</p></div><span>${new Date().toLocaleDateString('ar-AE-u-nu-latn', { dateStyle: 'long' })}</span></div>
    ${sections.map((s) => `
      ${s.title ? `<h2>${esc(s.title)}</h2>` : ''}
      ${s.summary ? `<div class="pr-sum">${s.summary.map(([l, v, k]) => `<div class="${k || ''}"><small>${esc(l)}</small><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
      ${s.rows ? `<table><thead><tr>${s.rows[0].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.slice(1).map((r, i) => `<tr class="${(s.boldRows || []).includes(i + 1) ? 'bold' : ''}">${r.map((c) => `<td>${esc(typeof c === 'number' ? (Math.round(c * 100) / 100).toLocaleString('en-US') : c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
    `).join('')}`;
  document.body.appendChild(root);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  try { window.print(); } catch { done(); }
}

// طباعة إيصال شيك + إيصال إيداع ورا بعض (عشان يتدبّسوا سوا بعد الطباعة)
export function printChequeDeposit({ who, amount, reference, chequeType, dueDate, paidAt, note }) {
  const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US');
  const today = new Date().toLocaleDateString('ar-AE-u-nu-latn', { dateStyle: 'long' });
  const slip = (label) => `
    <div class="pr-head"><img src="logo.jpg" alt="" /><div><h1>${esc(label)}</h1><p>${esc(who || '')}</p></div><span>${today}</span></div>
    <table><tbody>
      <tr><td>رقم الشيك</td><td><b>${esc(reference || '—')}</b></td></tr>
      <tr><td>نوع الشيك</td><td>${chequeType === 'pdc' ? 'آجل (PDC)' : 'فوري (CPC)'}</td></tr>
      ${chequeType === 'pdc' ? `<tr><td>تاريخ الاستحقاق</td><td>${esc(dueDate || '—')}</td></tr>` : ''}
      <tr><td>المبلغ</td><td><b>${money(amount)}</b></td></tr>
      <tr><td>تاريخ القيد</td><td>${esc(paidAt || '')}</td></tr>
      ${note ? `<tr><td>ملاحظة</td><td>${esc(note)}</td></tr>` : ''}
    </tbody></table>
    <p style="margin-top:30px">التوقيع: ________________________</p>`;
  printHtml(`<div class="chq-slip">${slip('إيصال شيك')}</div><div class="chq-slip" style="page-break-before:always">${slip('إيصال إيداع')}</div>`, { cls: 'chq' });
}

// طباعة HTML جاهز (ملصقات...). pageSize مثلًا 'A6' — بنضيف @page مؤقتًا وبنشيله بعد الطباعة.
export function printHtml(html, { pageSize = 'A4', cls = '' } = {}) {
  document.getElementById('print-root')?.remove(); document.getElementById('print-page')?.remove();
  const root = document.createElement('div'); root.id = 'print-root'; root.className = cls; root.innerHTML = html; document.body.appendChild(root);
  const st = document.createElement('style'); st.id = 'print-page'; st.textContent = `@page{size:${pageSize};margin:0}`; document.head.appendChild(st);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.remove(); st.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  try { window.print(); } catch { done(); }
}
