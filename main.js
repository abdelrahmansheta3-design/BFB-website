{
// ---- Settings ----
let WA = '971504881263';
let MAIL = 'customercare@bfb-meals.com';
// Enquiry delivery: FormSubmit forwards each enquiry to the email above.
// It needs a one-time activation: the first enquiry sends an activation email to that inbox.
// Until then the form shows the WhatsApp/email fallback, never a success message.
const formEndpoint = () => 'https://formsubmit.co/ajax/' + MAIL;
const LARGE = 50;           // more than this many boxes = large order
const LEAD_HOURS = 48;      // order at least 48 hours before the meeting
// Google Analytics 4: paste the Measurement ID (looks like G-XXXXXXXXXX). Empty = no analytics loaded.
const GA_ID = 'G-SH8ZTHEYK1';

if (GA_ID) {
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  gtag('js', new Date()); gtag('config', GA_ID);
}
const track = (name, params = {}) => { if (window.gtag) gtag('event', name, params); };

const html = document.documentElement;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let lang = 'en';
const qty = Object.fromEntries(BOXES.map(b => [b.id, 0]));

const EN = {};
$$('[data-t]').forEach(el => { if (!(el.dataset.t in EN)) EN[el.dataset.t] = el.innerHTML; });
$$('[data-t-ph]').forEach(el => { EN[el.dataset.tPh] = el.placeholder; });
$$('[data-t-alt]').forEach(el => { EN[el.dataset.tAlt] = el.alt; });
const t = k => (T[lang] && T[lang][k]) ?? T.en[k] ?? EN[k] ?? k;
const num = n => n.toLocaleString('en');
const aed = n => (lang === 'ar' ? num(n) + ' ' + t('card.cur') : 'AED ' + num(n));

function applyLang(l) {
  lang = l; html.lang = l; html.dir = l === 'ar' ? 'rtl' : 'ltr';
  $$('[data-t]').forEach(el => { el.innerHTML = t(el.dataset.t); });
  $$('[data-t-ph]').forEach(el => { el.placeholder = t(el.dataset.tPh); });
  $$('[data-t-alt]').forEach(el => { el.alt = t(el.dataset.tAlt); });
  const lb = $('#langBtn'); lb.textContent = t('lang.btn'); lb.lang = l === 'ar' ? 'en' : 'ar'; lb.setAttribute('aria-label', t('lang.aria'));
  $('#burger').setAttribute('aria-label', t('burger'));
  $('#waLink').href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(t('wa.hello'));
  renderProducts(); renderQtyRows(); renderTimes(); onType(false); update(); renderEta();
  try { localStorage.setItem('bfb-lang', l); } catch (e) {}
}

// ---- Products ----
const stepper = (id, where) => {
  const b = BOXES.find(x => x.id === id), name = b[lang].name;
  return `<div class="stepper" data-where="${where}">
    <button type="button" data-step="-1" data-id="${id}" aria-label="${esc(t('qty.dec') + ': ' + name)}">−</button>
    <input type="number" inputmode="numeric" min="0" max="999" value="${qty[id]}" data-qty="${id}" aria-label="${esc(t('qty.of') + ' ' + name)}">
    <button type="button" data-step="1" data-id="${id}" aria-label="${esc(t('qty.inc') + ': ' + name)}">+</button>
  </div>`;
};
function renderProducts() {
  const open = $$('#products details[open]').map(d => d.dataset.id);
  $('#products').innerHTML = BOXES.map(b => {
    const c = b[lang];
    return `<article class="product" id="p-${b.id}">
      <div class="p-photo"><img src="${b.image ? esc(b.image) : `images/${b.img}-560.webp`}" ${b.image ? '' : `srcset="images/${b.img}-560.webp 560w, images/${b.img}-900.webp 900w"`} sizes="(max-width: 860px) 90vw, 360px" width="560" height="490" alt="${esc(c.name + ', ' + c.type)}" loading="lazy"></div>
      <p class="p-type">${esc(c.type)}</p>
      <h3>${esc(c.name)}</h3>
      <p class="p-desc">${esc(c.desc)}</p>
      <p class="p-meta"><span class="p-price">${esc(aed(b.price))} <small>${esc(t('card.perBox'))}</small></span><span class="p-kcal"><span dir="ltr">${num(b.kcal)}</span> ${esc(t('card.kcal'))}</span></p>
      <details data-id="${b.id}"${open.includes(b.id) ? ' open' : ''}><summary>${esc(t('card.ing'))}</summary>
        <ul>${c.ing.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="p-label">${esc(t('card.label'))}</p></details>
      <div class="p-act" data-act="${b.id}"></div>
    </article>`;
  }).join('');
}
function renderAct(id) {
  const box = $(`[data-act="${id}"]`); if (!box) return;
  const want = qty[id] > 0 ? 'step' : 'btn';
  if (box.dataset.mode === want) { const i = box.querySelector('input'); if (i && document.activeElement !== i) i.value = qty[id]; return; }
  box.dataset.mode = want;
  box.innerHTML = want === 'btn'
    ? `<button type="button" class="btn line sm" data-select="${id}">${esc(t('card.select'))}</button>`
    : `<span class="p-sel">✓ ${esc(t('card.selected'))}</span>${stepper(id, 'card')}`;
}
function renderQtyRows() {
  $('#qtyRows').innerHTML = BOXES.map(b => `<div class="qrow"><span><b>${esc(b[lang].name)}</b> <small>${esc(b[lang].type)} · ${esc(aed(b.price))}</small></span>${stepper(b.id, 'form')}</div>`).join('');
}

const total = () => BOXES.reduce((s, b) => s + qty[b.id], 0);
const subtotal = () => BOXES.reduce((s, b) => s + qty[b.id] * b.price, 0);
const selList = () => BOXES.filter(b => qty[b.id] > 0).map(b => `${qty[b.id]} × ${b[lang].name}`);

function update() {
  BOXES.forEach(b => {
    renderAct(b.id);
    $$(`input[data-qty="${b.id}"]`).forEach(i => { if (document.activeElement !== i) i.value = qty[b.id]; });
  });
  const n = total(), sum = subtotal();
  $('#fTotal').textContent = aed(sum);
  const sel = $('#selection'); sel.hidden = n === 0;
  $('#selText').textContent = selList().join(' · ');
  $('#selTotal').textContent = aed(sum);
  const f = $('#enq');
  if (n > LARGE && f.type.value === 'standard') { setType('50plus'); note(t('f.note.auto')); }
}
function setQty(id, v) { qty[id] = Math.max(0, Math.min(999, Math.round(Number(v) || 0))); update(); }

document.addEventListener('click', e => {
  const link = e.target.closest('a[href]');
  if (link) {
    const h = link.getAttribute('href');
    if (h.includes('wa.me/')) track('whatsapp_click', { link_location: link.closest('footer') ? 'footer' : (link.closest('section')?.id || 'page') });
    else if (h.startsWith('mailto:')) track('email_click');
    else if (h.startsWith('tel:')) track('phone_click');
  }
  const s = e.target.closest('[data-step]');
  if (s) { setQty(s.dataset.id, qty[s.dataset.id] + Number(s.dataset.step)); return; }
  const sel = e.target.closest('[data-select]');
  if (sel) { track('select_item', { item_id: sel.dataset.select }); setQty(sel.dataset.select, 1); const i = $(`[data-act="${sel.dataset.select}"] input`); if (i) i.focus(); return; }
  const go = e.target.closest('[data-go-type]');
  if (go) { setType(go.dataset.goType); note(''); setTimeout(() => $('#f-name').focus({ preventScroll: true }), still ? 0 : 700); }
  if (e.target.closest('#selGo')) setTimeout(() => $('#f-name').focus({ preventScroll: true }), still ? 0 : 700);
});
document.addEventListener('input', e => { const i = e.target.closest('input[data-qty]'); if (i) setQty(i.dataset.qty, i.value); });
document.addEventListener('change', e => { const i = e.target.closest('input[data-qty]'); if (i) i.value = qty[i.dataset.qty]; });

// ---- Enquiry type ----
const f = $('#enq');
function note(msg) { const n = $('#typeNote'); n.textContent = msg; n.hidden = !msg; }
function setType(v) { const r = f.querySelector(`input[name=type][value="${v}"]`); if (r) { r.checked = true; onType(); } }
function onType(clearNote = true) {
  const v = f.type.value, std = v === 'standard';
  $('#whenRow').hidden = $('#timeNote').hidden = v === 'contract';
  f.date.required = f.delivery_time.required = std;
  const opt = std ? '' : ` <span class="opt">${esc(t('f.optional'))}</span>`;
  $('#dateField label').innerHTML = esc(t('f.date')) + opt;
  $('#timeField label').innerHTML = esc(t('f.time')) + opt;
  $('#qtyOpt').hidden = std;
  $('#fsubmit').firstElementChild.textContent = t(std ? 'f.submit.standard' : 'f.submit.other');
  if (clearNote && v !== '50plus') note('');
}
f.addEventListener('change', e => { if (e.target.name === 'type') onType(); });

// ---- Dubai time: live clock line and earliest delivery ----
const TZ = 'Asia/Dubai';
const dubai = d => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: p.weekday };
};
// Earliest delivery morning: the Dubai date 48 hours from now, moved to Monday if it falls on a Sunday (kitchen closed).
function earliest() {
  const x = dubai(new Date(Date.now() + LEAD_HOURS * 3600e3));
  const day = new Date(Date.UTC(x.y, x.m - 1, x.d, 8));
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
  return day;
}
const isoUTC = d => d.toISOString().slice(0, 10);
function renderEta() {
  const d = earliest();
  const txt = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).format(d);
  $$('[data-eta]').forEach(el => { el.textContent = t('eta').replace('{d}', txt); });
  f.date.min = isoUTC(d);
}

// ---- Delivery time: easy 15-minute slots while the kitchen runs (6:30 to 14:00) ----
function renderTimes() {
  const sel = f.delivery_time, keep = sel.value;
  let html = `<option value="">${esc(t('f.timePick'))}</option>`;
  for (let m = 6 * 60 + 30; m <= 14 * 60; m += 15) {
    const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0'), h12 = ((h + 11) % 12) + 1;
    const value = `${h12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
    const shown = lang === 'ar' ? `${h12}:${mm} ${h < 12 ? 'صباحًا' : (h < 13 ? 'ظهرًا' : 'مساءً')}` : value;
    html += `<option value="${value}"${value === keep ? ' selected' : ''}>${shown}</option>`;
  }
  sel.innerHTML = html;
}

// ---- Submit ----
const typeName = v => ({ standard: t('f.t1'), '50plus': t('f.t2'), contract: t('f.t3') }[v]);
function enquiryText(v) {
  const boxes = selList();
  return [t('k.head'), '',
    t('k.type') + ': ' + typeName(v.type),
    t('k.name') + ': ' + v.name, t('k.company') + ': ' + v.company, t('k.phone') + ': ' + v.phone,
    v.email ? t('k.email') + ': ' + v.email : '',
    boxes.length ? t('k.boxes') + ': ' + boxes.join(', ') : '',
    boxes.length ? t('k.subtotal') + ': ' + aed(subtotal()) : '',
    v.date ? t('k.date') + ': ' + v.date : '', v.delivery_time ? t('k.time') + ': ' + v.delivery_time : '', v.message ? t('k.msg') + ': ' + v.message : ''
  ].filter((x, i) => x || i === 1).join('\n');
}
function show(kind, inner) { const s = $('#fstatus'); s.hidden = false; s.className = 'status ' + kind; s.innerHTML = inner; s.focus(); }

f.addEventListener('submit', async e => {
  e.preventDefault();
  const v = f.type.value, std = v === 'standard';
  f.phone.setCustomValidity(/^[+0-9\s()-]{8,}$/.test(f.phone.value.trim()) ? '' : 'bad');
  f.date.setCustomValidity(f.date.value && f.date.value < f.date.min ? 'early' : '');
  const fields = [f.name, f.company, f.phone, f.email, f.date, f.delivery_time];
  const bad = fields.filter(el => el.willValidate && !el.closest('[hidden]') && !el.checkValidity());
  fields.forEach(el => el.setAttribute('aria-invalid', bad.includes(el)));
  const noBoxes = std && total() === 0;
  $('#qtys').classList.toggle('bad', noBoxes);
  const msgs = [];
  if (bad.some(el => el !== f.date && el !== f.delivery_time)) msgs.push(t('f.err.fields'));
  if (bad.includes(f.date)) msgs.push(t('f.err.date'));
  if (bad.includes(f.delivery_time)) msgs.push(t('f.err.time'));
  if (noBoxes) msgs.push(t('f.err.qty'));
  const err = $('#ferr'); err.hidden = !msgs.length; err.textContent = msgs.join(' ');
  if (msgs.length) { (bad[0] || $('#qtyRows input')).focus(); return; }
  if (f._honey.value) return;

  const data = Object.fromEntries(new FormData(f)); delete data._honey;
  const text = enquiryText(data);
  const subj = t(std ? 'mail.subj.standard' : 'mail.subj.other');
  const btn = $('#fsubmit'); btn.disabled = true; btn.firstElementChild.textContent = t('f.sending');
  let ok = false; const sum0 = subtotal();
  try {
    const r = await fetch(formEndpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ _subject: subj, _template: 'table', _captcha: 'false', language: lang, enquiry_type: typeName(v), ...data,
        boxes: selList().join(', '), boxes_subtotal: total() ? aed(subtotal()) : '' }) });
    const j = await r.json().catch(() => ({}));
    ok = r.ok && (j.success === true || j.success === 'true');
  } catch (err2) { ok = false; }
  btn.disabled = false; onType(false);
  if (ok) {
    f.reset(); BOXES.forEach(b => { qty[b.id] = 0; }); onType(); update();
    track('generate_lead', { enquiry_type: v, currency: 'AED', value: sum0 });
    show('ok', `<p>${esc(t(std ? 'ok.standard' : 'ok.other'))}</p>`);
  } else {
    track('enquiry_fallback', { enquiry_type: v });
    const wa = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text);
    const mail = 'mailto:' + MAIL + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(text);
    show('fail', `<p>${esc(t('f.fail'))}</p><div class="st-btns"><a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">${esc(t('f.failWa'))}</a><a class="btn sm line" href="${esc(mail)}">${esc(t('f.failMail'))}</a></div>`);
  }
});
f.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid') === 'true' && e.target.checkValidity()) e.target.setAttribute('aria-invalid', 'false'); });

// ---- Header, menu, reveal ----
const burger = $('#burger'), menu = $('#menu');
burger.onclick = () => { const o = burger.getAttribute('aria-expanded') !== 'true'; burger.setAttribute('aria-expanded', o); menu.classList.toggle('open', o); };
menu.addEventListener('click', e => { if (e.target.closest('a')) { burger.setAttribute('aria-expanded', 'false'); menu.classList.remove('open'); } });
addEventListener('scroll', () => $('#hdr').classList.toggle('sc', scrollY > 8), { passive: true });
if (still || !('IntersectionObserver' in window)) $$('.rv').forEach(el => el.classList.add('in'));
else {
  const rv = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); rv.unobserve(x.target); } }), { rootMargin: '0px 0px -6% 0px' });
  $$('.rv').forEach(el => rv.observe(el));
}

// ---- Timeline: each time darkens as the reader reaches it, and stays (the morning moves on) ----
if (still || !('IntersectionObserver' in window)) $$('.tl-step').forEach(el => el.classList.add('on'));
else {
  const tl = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('on'); tl.unobserve(x.target); } }), { rootMargin: '-30% 0px -55% 0px' });
  $$('.tl-step').forEach(el => tl.observe(el));
}

// ---- Editable content (content.json, edited with Pages CMS). Defaults above stay if it can't load. ----
const rel = p => String(p || '').replace(/^\//, '');
function applyContent(c) {
  if (c.boxes && c.boxes.length) {
    BOXES.splice(0, BOXES.length, ...c.boxes.filter(b => b.id).map(b => ({
      id: b.id, price: Number(b.price) || 0, kcal: Number(b.kcal) || 0, image: rel(b.image),
      en: { name: b.name_en || '', type: b.type_en || '', desc: b.desc_en || '', ing: b.ing_en || [] },
      ar: { name: b.name_ar || b.name_en || '', type: b.type_ar || '', desc: b.desc_ar || '', ing: b.ing_ar || [] }
    })));
    BOXES.forEach(b => { if (!(b.id in qty)) qty[b.id] = 0; });
    Object.keys(qty).forEach(k => { if (!BOXES.some(b => b.id === k)) delete qty[k]; });
  }
  const h = c.hero || {};
  if (h.title_en) T.en['hero.title'] = h.title_en;
  if (h.title_ar) T.ar['hero.title'] = h.title_ar;
  if (h.lead_en) T.en['hero.lead'] = h.lead_en;
  if (h.lead_ar) T.ar['hero.lead'] = h.lead_ar;
  if (h.image) { const img = $('.hero-pic img'), src = $('.hero-pic source'); const u = rel(h.image);
    if (img && !img.getAttribute('src').endsWith(u)) { img.removeAttribute('srcset'); img.src = u; if (src) src.srcset = u; } }
  const k = c.contact || {};
  if (k.whatsapp) { WA = String(k.whatsapp).replace(/\D/g, ''); $$('a[href*="wa.me/"]').forEach(a => { a.href = a.href.replace(/wa\.me\/\d+/, 'wa.me/' + WA); }); }
  if (k.phone) { const tel = 'tel:' + k.phone.replace(/[^+\d]/g, ''); $$('a[href^="tel:"]').forEach(a => { a.href = tel; a.textContent = k.phone; }); $$('#waLink em').forEach(e => { e.textContent = k.phone; }); }
  if (k.email) { MAIL = k.email; $$('a[href^="mailto:"]').forEach(a => { a.href = 'mailto:' + MAIL; if (a.id !== 'mailLink') a.textContent = MAIL; }); $$('#mailLink em').forEach(e => { e.textContent = MAIL; }); }
  if (k.hours_en) T.en['c.hours'] = k.hours_en;
  if (k.hours_ar) T.ar['c.hours'] = k.hours_ar;
  applyLang(lang);
}
fetch('content.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(c => { if (c) applyContent(c); }).catch(() => {});

$('#langBtn').onclick = () => applyLang(lang === 'ar' ? 'en' : 'ar');
$('#yr').textContent = new Date().getFullYear();
let start = new URLSearchParams(location.search).get('lang');
if (start !== 'ar' && start !== 'en') { try { start = localStorage.getItem('bfb-lang'); } catch (e) { start = null; } }
applyLang(start === 'ar' ? 'ar' : 'en');
}
