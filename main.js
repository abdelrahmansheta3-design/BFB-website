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

// English page text lives in index.html; it is read once here so the page can switch back from Arabic.
const EN = {};
$$('[data-t]').forEach(el => { if (!(el.dataset.t in EN)) EN[el.dataset.t] = el.innerHTML; });
$$('[data-t-ph]').forEach(el => { EN[el.dataset.tPh] = el.placeholder; });
$$('[data-t-alt]').forEach(el => { EN[el.dataset.tAlt] = el.alt; });
$$('[data-t-label]').forEach(el => { EN[el.dataset.tLabel] = el.getAttribute('aria-label'); });
const t = k => (T[lang] && T[lang][k]) ?? T.en[k] ?? EN[k] ?? k;
const tf = (k, v) => Object.keys(v).reduce((s, x) => s.replace('{' + x + '}', v[x]), t(k));
const num = n => n.toLocaleString('en');
const aed = n => (lang === 'ar' ? num(n) + ' ' + t('card.cur') : 'AED ' + num(n));
// The headline keeps its highlighted word even when the text comes from content.json.
const hl = s => s.replace(/<\/?em>/g, '').replace(/(attention|بانتباه)/, '<em>$1</em>');

function applyLang(l) {
  lang = l; html.lang = l; html.dir = l === 'ar' ? 'rtl' : 'ltr';
  $$('[data-t]').forEach(el => { const v = t(el.dataset.t); el.innerHTML = el.dataset.t === 'hero.title' ? hl(v) : v; });
  $$('[data-t-ph]').forEach(el => { el.placeholder = t(el.dataset.tPh); });
  $$('[data-t-alt]').forEach(el => { el.alt = t(el.dataset.tAlt); });
  $$('[data-t-label]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.tLabel)); });
  const lb = $('#langBtn'); lb.textContent = t('lang.btn'); lb.lang = l === 'ar' ? 'en' : 'ar'; lb.setAttribute('aria-label', t('lang.aria'));
  $('#burger').setAttribute('aria-label', t('burger'));
  $('#waLink').href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(t('wa.hello'));
  renderProducts(); renderQtyRows(); renderTimes(); onType(false); update(); renderEta();
  setTeam(team); renderChips(); paintChips(); paintSum(); paintDone();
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
    return `<article class="card" id="p-${b.id}">
      <div class="ph"><img src="${b.image ? esc(b.image) : `images/${b.img}-560.webp`}" ${b.image ? '' : `srcset="images/${b.img}-560.webp 560w, images/${b.img}-900.webp 900w"`} sizes="(max-width: 620px) 90vw, 380px" width="560" height="490" alt="${esc(c.name + ', ' + c.type)}" loading="lazy"><span class="ok" aria-hidden="true">✓</span></div>
      <div class="bd">
        <span class="type">${esc(c.type)}</span>
        <h3>${esc(c.name)}</h3>
        <p class="desc">${esc(c.desc)}</p>
        <div class="row"><span class="price">${esc(aed(b.price))} <small>${esc(t('card.perBox'))}</small></span><span class="kcal"><span dir="ltr">${num(b.kcal)}</span> ${esc(t('card.kcal'))}</span></div>
        <details data-id="${b.id}"${open.includes(b.id) ? ' open' : ''}><summary>${esc(t('card.ing'))}</summary>
          <ul>${c.ing.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="p-label">${esc(t('card.label'))}</p></details>
        <div class="act" data-act="${b.id}"></div>
      </div>
    </article>`;
  }).join('');
}
function renderAct(id) {
  const box = $(`[data-act="${id}"]`); if (!box) return;
  const want = qty[id] > 0 ? 'step' : 'btn';
  if (box.dataset.mode === want) { const i = box.querySelector('input'); if (i && document.activeElement !== i) i.value = qty[id]; return; }
  box.dataset.mode = want;
  box.innerHTML = want === 'btn'
    ? `<button type="button" class="btn block" data-select="${id}">${esc(t('card.select'))}</button>`
    : `<div class="act-step"><span class="p-sel">✓ ${esc(t('card.selected'))}</span>${stepper(id, 'card')}</div>`;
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
    const art = $(`#p-${b.id}`); if (art) art.classList.toggle('sel', qty[b.id] > 0);
  });
  const n = total(), sum = subtotal();
  $('#fTotal').textContent = aed(sum);
  $('#selection').hidden = n === 0;
  $('#selText').textContent = selList().join(' · ');
  $('#selTotal').textContent = aed(sum);
  if (n > LARGE && f.type.value === 'standard') { setType('50plus'); note(t('f.note.auto')); }
}
function setQty(id, v) { qty[id] = Math.max(0, Math.min(999, Math.round(Number(v) || 0))); update(); }
const focusForm = () => setTimeout(() => $('#f-name').focus({ preventScroll: true }), still ? 0 : 700);
const addLine = line => { const m = f.message; if (!m.value.includes(line)) m.value = (m.value ? m.value.trim() + '\n' : '') + line; };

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
  if (sel) {
    track('select_item', { item_id: sel.dataset.select });
    setQty(sel.dataset.select, 1);
    const i = $(`[data-act="${sel.dataset.select}"] input`); if (i) i.focus();
    return;
  }
  const go = e.target.closest('[data-go-type]');
  if (go) { setType(go.dataset.goType); note(''); focusForm(); }
  if (e.target.closest('#selGo')) focusForm();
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

// ---- Earliest delivery (Dubai time) ----
const TZ = 'Asia/Dubai';
const dubai = d => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: p.weekday };
};
// The Dubai date 48 hours from now, moved to Monday if it falls on a Sunday (kitchen closed).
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

// ---- Delivery time: 15-minute slots while the kitchen runs (6:30 to 14:00) ----
function renderTimes() {
  const sel = f.delivery_time, keep = sel.value;
  let h = `<option value="">${esc(t('f.timePick'))}</option>`;
  for (let m = 6 * 60 + 30; m <= 14 * 60; m += 15) {
    const hr = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0'), h12 = ((hr + 11) % 12) + 1;
    const value = `${h12}:${mm} ${hr < 12 ? 'AM' : 'PM'}`;
    const shown = lang === 'ar' ? `${h12}:${mm} ${hr < 12 ? 'صباحًا' : (hr < 13 ? 'ظهرًا' : 'مساءً')}` : value;
    h += `<option value="${value}"${value === keep ? ' selected' : ''}>${shown}</option>`;
  }
  sel.innerHTML = h;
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
  // A built box in the requirements counts as a choice, so a standard enquiry can be just a custom box.
  const noBoxes = std && total() === 0 && !f.message.value.includes(t('custom.line'));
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

// ---- Header and menu ----
const burger = $('#burger'), menu = $('#menu');
burger.onclick = () => { const o = burger.getAttribute('aria-expanded') !== 'true'; burger.setAttribute('aria-expanded', o); menu.classList.toggle('open', o); };
menu.addEventListener('click', e => { if (e.target.closest('a')) { burger.setAttribute('aria-expanded', 'false'); menu.classList.remove('open'); } });
addEventListener('scroll', () => $('#hdr').classList.toggle('sc', scrollY > 8), { passive: true });

// ---- Project QR cards (decorative) ----
$$('canvas.qr').forEach(c => {
  const n = 25, s = c.width / n, x = c.getContext('2d'); let seed = 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#1E3A2F';
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const fin = (i < 8 && j < 8) || (i > n - 9 && j < 8) || (i < 8 && j > n - 9); if (!fin && r() > .5) x.fillRect(i * s, j * s, s + .5, s + .5); }
  const fd = (a, b) => { x.fillStyle = '#1E3A2F'; x.fillRect(a*s, b*s, 7*s, 7*s); x.fillStyle = '#fff'; x.fillRect((a+1)*s, (b+1)*s, 5*s, 5*s); x.fillStyle = '#E35D0B'; x.fillRect((a+2)*s, (b+2)*s, 3*s, 3*s); };
  fd(0, 0); fd(n - 7, 0); fd(0, n - 7);
});

// ---- Project film: drop an MP4 into the <video> in index.html and the phone plays it ----
const film = $('#film'), screen = $('#screen');
if (film.querySelector('source')) screen.classList.add('has-video');
$('#playBtn').addEventListener('click', () => { if (screen.classList.contains('has-video')) film.paused ? film.play() : film.pause(); });
film.addEventListener('play', () => screen.classList.add('playing'));
film.addEventListener('pause', () => screen.classList.remove('playing'));
film.addEventListener('timeupdate', () => { if (film.duration) $('.bar i').style.width = (film.currentTime / film.duration * 100) + '%'; });

// ---- Team-size calculator: one box per person, priced on the first box ----
let team = 20; const range = $('#tRange'), TMIN = +range.min, TMAX = +range.max;
function setTeam(n) {
  n = Math.max(TMIN, Math.min(TMAX, Math.round(n))); team = n;
  range.value = n; range.style.setProperty('--p', ((n - TMIN) / (TMAX - TMIN) * 100) + '%');
  const base = BOXES[0];
  $('#tNum').textContent = n;
  $('#tTotal').innerHTML = tf('calc.total', { n, p: esc(aed(n * base.price)) });
  $('#tNote').textContent = tf('calc.note', { type: base[lang].type, price: aed(base.price) });
}
range.addEventListener('input', () => setTeam(Number(range.value)));
$('#tGo').addEventListener('click', () => { addLine(tf('calc.msg', { n: team })); track('team_size_quote', { team }); focusForm(); });

// ---- Build your box: every choice drops into its place. Drawings stand in until the real food photos. ----
const ITEMS = [
  { id:'baguette', g:'bread', en:'Baguette', ar:'باجيت', c:'#d79a52', n:1, sh:'long' },
  { id:'toast', g:'bread', en:'Toast', ar:'توست', c:'#ead19e', n:4, sh:'sq' },
  { id:'ciabatta', g:'bread', en:'Ciabatta', ar:'شاباتا', c:'#e6cf9f', n:2, sh:'cia' },
  { id:'croissant', g:'bread', en:'Croissant', ar:'كرواسون', c:'#dc9a45', n:2, sh:'cro' },
  { id:'mini', g:'bread', en:'Mini sandwiches', ar:'ميني ساندويتش', c:'#e7bd78', n:4, sh:'bun' },
  { id:'long', g:'bread', en:'Long sesame bread', ar:'عيش طويل بالسمسم', c:'#c9873f', n:1, sh:'long' },
  { id:'simit', g:'bread', en:'Simit', ar:'سميت', c:'#c27a35', n:2, sh:'ring' },
  { id:'turkey', g:'fill', en:'Smoked turkey', ar:'تركي مدخن', c:'#efb3a1' },
  { id:'mortadella', g:'fill', en:'Mortadella', ar:'مرتديلا', c:'#e7919a' },
  { id:'pastrami', g:'fill', en:'Pastrami', ar:'بسطرمة', c:'#9c3b33' },
  { id:'coldcuts', g:'fill', en:'Cold cuts', ar:'لحمة باردة', c:'#b86b5a' },
  { id:'chicken', g:'fill', en:'Chicken', ar:'تشيكن', c:'#e3b062' },
  { id:'crispy', g:'fill', en:'Crispy chicken', ar:'تشيكن كرسبي', c:'#c98a3a' },
  { id:'cheese', g:'fill', en:'Cheese', ar:'جبنة', c:'#f2c94c' },
  { id:'luncheon', g:'fill', en:'Luncheon', ar:'لانشون', c:'#d98c8c' },
  { id:'lettuce', g:'veg', en:'Lettuce', ar:'خس', c:'#7cb342' },
  { id:'rocket', g:'veg', en:'Rocket', ar:'جرجير', c:'#3e7d2b' },
  { id:'tomato', g:'veg', en:'Tomato', ar:'طماطم', c:'#e2453b' },
  { id:'cucumber', g:'veg', en:'Cucumber', ar:'خيار', c:'#a8d08d' },
  { id:'cashew', g:'side', en:'Cashews', ar:'كاجو', v:'v-nuts' },
  { id:'fruit', g:'side', en:'Fruit', ar:'فاكهة', v:'v-fruit' },
  { id:'salad', g:'side', en:'Mixed salad', ar:'ميكس سلطة', v:'v-salad' },
  { id:'cookies', g:'side', en:'Cookies', ar:'كوكيز', v:'v-cookies' },
  { id:'cupcake', g:'side', en:'Cupcake', ar:'كب كيك', v:'v-cupcake' },
  { id:'crackers', g:'side', en:'Crackers', ar:'كراكرز', v:'v-crackers' },
  { id:'olives', g:'side', en:'Olives and cheese', ar:'زيتون وجبن', v:'v-olives' },
  { id:'spreads', g:'side', en:'Honey, jam, butter and qishta', ar:'عسل ومربى وزبدة وقشطة', v:'v-spreads' },
  { id:'cake', g:'side', en:'Mini cake', ar:'كيكة صغيرة', v:'v-cake' },
  { id:'oats', g:'extra', en:'Overnight oats', ar:'أوفرنايت أوتس', v:'v-oats' },
  { id:'yogurt', g:'extra', en:'Yogurt', ar:'زبادي', v:'v-yogurt' },
  { id:'dates', g:'extra', en:'Dates and nuts', ar:'تمر ومكسرات', v:'v-dates' },
  { id:'orange', g:'juice', en:'Orange juice', ar:'عصير برتقال', j:['#f39a1c','#ffc045'] },
  { id:'grapefruit', g:'juice', en:'Grapefruit juice', ar:'عصير جريب فروت', j:['#e0485f','#ff8f87'] },
  { id:'apple', g:'juice', en:'Apple juice', ar:'عصير تفاح', j:['#b8700f','#e3a536'] }
];
const MULTI = { veg: 4, side: 3 };
const cs = { bread:'baguette', fill:'turkey', veg:['lettuce','tomato'], side:['cashew','fruit','cookies'], extra:'oats', juice:'orange' };
let closed = false, hintKey = '';
const byId = id => ITEMS.find(i => i.id === id);
const node = (h, anim) => { const tp = document.createElement('template'); tp.innerHTML = h.trim(); const n = tp.content.firstElementChild; if (anim) n.classList.add(anim); return n; };
function sandwichHTML() {
  const b = byId(cs.bread), layers = [];
  ['lettuce','rocket'].filter(v => cs.veg.includes(v)).forEach(v => layers.push([byId(v).c, 8]));
  if (cs.fill) layers.push([byId(cs.fill).c, 16]);
  ['tomato','cucumber'].filter(v => cs.veg.includes(v)).forEach(v => layers.push([byId(v).c, 8]));
  let at = 26; const stops = [`${b.c} 0 26%`];
  layers.forEach(([c, h]) => { stops.push(`${c} ${at}% ${at + h}%`); at += h; });
  stops.push(`${b.c} ${at}% 100%`);
  return `<div class="sw-set sh-${b.sh}">${`<i style="background:linear-gradient(to bottom,${stops.join(',')})"></i>`.repeat(b.n)}</div>`;
}
const itemHTML = it => it.j ? `<div class="v-juice" style="--j1:${it.j[0]};--j2:${it.j[1]}"><span>BFB</span></div>` : `<div class="${it.v}"></div>`;
function paintSandwich(anim) { const slot = $('#sm'); slot.innerHTML = ''; if (cs.bread) slot.append(node(sandwichHTML(), anim)); }
function paintSingle(slotId, id, anim) { const slot = $('#' + slotId); slot.innerHTML = ''; slot.dataset.id = id || ''; if (id) slot.append(node(itemHTML(byId(id)), anim)); }
const paintSides = newId => ['s0','s1','s2'].forEach((sid, i) => { const id = cs.side[i]; if ($('#' + sid).dataset.id !== (id || '')) paintSingle(sid, id, id === newId ? 'drop' : null); });
const renderChips = () => $$('.chips').forEach(box => { box.innerHTML = ITEMS.filter(i => i.g === box.dataset.group).map(i => `<button class="ch" type="button" data-item="${i.id}" aria-pressed="false">${esc(i[lang])}</button>`).join(''); });
const picked = it => MULTI[it.g] ? cs[it.g].includes(it.id) : cs[it.g] === it.id;
const paintChips = () => $$('.ch').forEach(c => c.setAttribute('aria-pressed', picked(byId(c.dataset.item))));
const nm = id => byId(id)[lang];
const boxParts = () => { const sep = lang === 'ar' ? '، ' : ', ';
  return [cs.bread && [nm(cs.bread), cs.fill && nm(cs.fill)].filter(Boolean).join(' + '), cs.veg.map(nm).join(sep), cs.side.map(nm).join(sep), cs.extra && nm(cs.extra), cs.juice && nm(cs.juice)].filter(Boolean); };
const paintSum = () => { const p = boxParts(); $('#cSum').innerHTML = p.length ? `<b>${esc(t('custom.in'))}</b> ${esc(p.join(' · '))}` : esc(t('custom.empty')); };
const paintDone = () => { $('#cDone').textContent = t(closed ? 'custom.ready' : 'custom.done'); $('#cAdd').hidden = !closed; };
const openBox = () => { $('#cBox').classList.remove('closed'); closed = false; paintDone(); };
const hint = k => { hintKey = k; $('#cHint').textContent = k ? t(k) : ''; };
$('#custom').addEventListener('click', e => {
  const c = e.target.closest('.ch'); if (!c) return; openBox(); hint('');
  const it = byId(c.dataset.item), g = it.g;
  if (MULTI[g]) {
    if (cs[g].includes(it.id)) cs[g] = cs[g].filter(x => x !== it.id);
    else if (cs[g].length >= MULTI[g]) { if (g === 'side') hint('custom.full'); return; }
    else cs[g].push(it.id);
    if (g === 'side') paintSides(cs[g].includes(it.id) ? it.id : null); else paintSandwich('pop-in');
  } else {
    cs[g] = cs[g] === it.id ? null : it.id;
    if (g === 'bread') paintSandwich('drop');
    else if (g === 'fill') paintSandwich('pop-in');
    else paintSingle(g === 'extra' ? 'se' : 'sj', cs[g], 'drop');
  }
  paintChips(); paintSum();
});
$('#cReset').addEventListener('click', () => {
  cs.bread = cs.fill = cs.extra = cs.juice = null; cs.veg = []; cs.side = [];
  ['sm','sj','se','s0','s1','s2'].forEach(s => { $('#' + s).innerHTML = ''; $('#' + s).dataset.id = ''; });
  openBox(); paintChips(); paintSum(); hint('');
});
$('#cDone').addEventListener('click', () => {
  if (!cs.bread) { hint('custom.needMain'); return; }
  const b = $('#cBox'); b.classList.remove('closed'); void b.offsetWidth; b.classList.add('closed'); closed = true; hint(''); paintDone();
  track('custom_box_built', { bread: cs.bread });
});
$('#cAdd').addEventListener('click', () => { addLine(t('custom.line') + ': ' + boxParts().join(' · ')); track('custom_box_added'); focusForm(); });
paintSandwich(null); paintSingle('se', cs.extra); paintSingle('sj', cs.juice); paintSides(null);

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
  if (h.image) { const img = $('#heroImg'), u = rel(h.image); if (img && !img.getAttribute('src').endsWith(u)) { img.removeAttribute('srcset'); img.src = u; } }
  const k = c.contact || {};
  if (k.whatsapp) { WA = String(k.whatsapp).replace(/\D/g, ''); $$('a[href*="wa.me/"]').forEach(a => { a.href = a.href.replace(/wa\.me\/\d+/, 'wa.me/' + WA); }); }
  if (k.phone) { const tel = 'tel:' + k.phone.replace(/[^+\d]/g, ''); $$('a[href^="tel:"]').forEach(a => { a.href = tel; a.textContent = k.phone; }); $$('#waLink em').forEach(e => { e.textContent = k.phone; }); }
  if (k.email) { MAIL = k.email; $$('a[href^="mailto:"]').forEach(a => { a.href = 'mailto:' + MAIL; if (a.id !== 'mailLink') a.textContent = MAIL; }); $$('#mailLink em').forEach(e => { e.textContent = MAIL; }); }
  if (k.hours_en) T.en['c.hours'] = k.hours_en;
  if (k.hours_ar) T.ar['c.hours'] = k.hours_ar;
  applyLang(lang);
}
fetch('content.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(c => { if (c) applyContent(c); }).catch(() => {});

// ---- Sections below the first screen rise in as they enter; anything already on screen stays put. ----
if (!still && 'IntersectionObserver' in window) {
  const countUp = b => { const end = parseInt(b.textContent, 10), t0 = performance.now();
    const tick = now => { const k = Math.min(1, (now - t0) / 1200); b.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))) + '%'; if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick); };
  ['.stats .stat', '.steps4 .step', '#products .card', '.order-line .ol'].forEach(sel => $$(sel).forEach((el, i) => el.style.setProperty('--rd', (i * .09) + 's')));
  const io = new IntersectionObserver(es => es.forEach(x => {
    if (!x.isIntersecting) return;
    x.target.classList.add('in'); io.unobserve(x.target);
    const b = x.target.matches('.stat') && x.target.querySelector('b'); if (b) countUp(b);
  }), { rootMargin: '0px 0px -8% 0px' });
  $$('.head, .stat, .bridge, .step, #products .card, .calc, .builder, .ol, .panel, .enq').forEach(el => {
    if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('js-rv'); io.observe(el); }
  });
}

$('#langBtn').onclick = () => applyLang(lang === 'ar' ? 'en' : 'ar');
$('#yr').textContent = new Date().getFullYear();
let start = new URLSearchParams(location.search).get('lang');
if (start !== 'ar' && start !== 'en') { try { start = localStorage.getItem('bfb-lang'); } catch (e) { start = null; } }
applyLang(start === 'ar' ? 'ar' : 'en');
}
