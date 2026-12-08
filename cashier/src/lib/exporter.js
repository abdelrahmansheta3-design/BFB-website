import writeExcelFile from 'write-excel-file/browser';

// sheets: [{ name, rows: [[cell,...], ...], widths?: [..] }] — الصف الأول هيتعمل هيدر
export async function exportXlsx(fileName, sheets) {
  const data = sheets.map((s) => ({
    sheet: s.name.slice(0, 30),
    columns: (s.widths || s.rows[0].map(() => 18)).map((width) => ({ width })),
    rightToLeft: true,
    data: s.rows.map((row, ri) => row.map((v) => {
      const isNum = typeof v === 'number';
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
