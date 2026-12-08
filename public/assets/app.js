'use strict';
/* =====================================================================
   ASCEND v2 — client
   ===================================================================== */
const $ = id => document.getElementById(id);
const qsa = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmtMB = b => (b / 1048576).toFixed(b < 1048576 ? 2 : 1) + ' MB';
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const safeName = s => String(s || '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Ascend';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* The website calls its own /api. The phone apps set window.ASCEND_API to the hosted site. */
const API = String(window.ASCEND_API || '').replace(/\/+$/, '');
const apiUrl = p => (API ? API + '/' : '') + p;
const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
function capPlugin(n) {
  const C = window.Capacitor; if (!C) return null;
  if (C.Plugins && C.Plugins[n]) return C.Plugins[n];
  return C.registerPlugin ? C.registerPlugin(n) : null;
}
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function toast(msg, err = false, ms = 4200, action) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  const span = document.createElement('span'); span.textContent = msg; t.appendChild(span);
  if (action) {
    const b = document.createElement('button'); b.className = 'tact'; b.textContent = action.label;
    b.addEventListener('click', () => { t.remove(); action.fn(); }); t.appendChild(b); ms = Math.max(ms, 7000);
  }
  $('toasts').appendChild(t);
  while ($('toasts').children.length > 2) $('toasts').firstChild.remove();
  setTimeout(() => t.remove(), ms);
}

/* ---------- storage (always guarded) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('ascend.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('ascend.' + k, JSON.stringify(v)); return true; } catch (_) { return false; } },
  del(k) { try { localStorage.removeItem('ascend.' + k); } catch (_) {} }
};

/* ---------- library loader: self-hosted first, CDN as fallback ---------- */
const LIBS = {
  pdfjs: { g: 'pdfjsLib', local: 'vendor/pdf.min.js', cdn: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js' },
  pdflib: { g: 'PDFLib', local: 'vendor/pdf-lib.min.js', cdn: 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js' },
  mammoth: { g: 'mammoth', local: 'vendor/mammoth.browser.min.js', cdn: 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js' },
  jspdf: { g: 'jspdf', local: 'vendor/jspdf.umd.min.js', cdn: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js' },
  docx: { g: 'docx', local: 'vendor/docx.min.js', cdn: 'https://cdn.jsdelivr.net/npm/docx@9.16.2/dist/index.iife.js' }
};
const libCache = {};
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => res(src); s.onerror = () => { s.remove(); rej(new Error('load ' + src)); };
    document.head.appendChild(s);
  });
}
function loadLib(name) {
  if (libCache[name]) return libCache[name];
  const L = LIBS[name];
  libCache[name] = (async () => {
    if (window[L.g]) return window[L.g];
    let from = 'local';
    try { await loadScript(L.local); if (!window[L.g]) throw new Error('missing'); }
    catch (_) { from = 'cdn'; await loadScript(L.cdn); }
    if (!window[L.g]) throw new Error('missing ' + name);
    if (name === 'pdfjs') {
      if (from === 'local') {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', location.href).href;
      } else {
        try {
          const code = await (await fetch('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js')).text();
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
        } catch (_) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; }
      }
    }
    return window[L.g];
  })();
  libCache[name].catch(() => { delete libCache[name]; });
  return libCache[name];
}
const libErr = name => new Error('Ascend couldn’t load a component it needs (' + name + '). Check your internet connection and try again.');

/* =====================================================================
   Background: drifting particles that part around the pointer
   ===================================================================== */
(function sky() {
  const cv = $('sky'), ctx = cv.getContext('2d');
  let W, H, pts = [], mouse = { x: -9999, y: -9999 }, raf;
  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(90, Math.floor(W * H / 19000));
    pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vy: -(0.12 + Math.random() * .35), vx: (Math.random() - .5) * .12, r: Math.random() * 1.5 + .5, c: Math.random() < .55 ? 0 : 1, p: Math.random() * 6.28 }));
  }
  addEventListener('resize', size); size();
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
  document.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });
  function frame(t) {
    ctx.clearRect(0, 0, W, H);
    const dark = document.documentElement.dataset.theme === 'dark';
    const PAL = dark ? ['47,212,184', '139,123,255'] : ['13,148,136', '99,91,255'], A = dark ? 1 : .75;
    for (const p of pts) {
      if (!reduced) {
        p.x += p.vx; p.y += p.vy;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < 14000) { const d = Math.sqrt(d2) || 1; p.x += dx / d * 1.3; p.y += dy / d * 1.3; }
        if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
        if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10;
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29);
      ctx.fillStyle = `rgba(${PAL[p.c]},${(.28 + .22 * Math.sin(t / 1000 + p.p)) * A})`; ctx.fill();
    }
    ctx.lineWidth = .6;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      if ((a.x - mouse.x) ** 2 + (a.y - mouse.y) ** 2 > 36000) continue;
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j], d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        if (d2 < 8500) { ctx.strokeStyle = dark ? `rgba(155,168,207,${(1 - d2 / 8500) * .3})` : `rgba(90,106,150,${(1 - d2 / 8500) * .22})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(frame); });
})();

/* =====================================================================
   Hero: the six-second screen
   ===================================================================== */
(function demo() {
  const el = $('screenDemo'), t = $('demoTime');
  let timer;
  function play() {
    if (reduced) { el.querySelector('.stampx').style.cssText = 'opacity:1;transform:translate(-50%,-50%) rotate(-12deg) scale(1)'; t.textContent = '0.0'; return; }
    el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
    const start = performance.now(); clearInterval(timer);
    timer = setInterval(() => {
      const left = Math.max(0, 6 - (performance.now() - start) / 1000);
      t.textContent = left.toFixed(1);
      if (!left) clearInterval(timer);
    }, 50);
  }
  setTimeout(play, 500);
  el.addEventListener('click', play);
})();

/* =====================================================================
   Mode switching, stepper
   ===================================================================== */
const MODES = ['studio', 'track', 'merge'];
function setMode(mode, { scroll = true } = {}) {
  if (!MODES.includes(mode)) mode = 'studio';
  qsa('.modes button').forEach(x => x.setAttribute('aria-selected', String(x.dataset.mode === mode)));
  MODES.forEach(m => { $('mode-' + m).hidden = m !== mode; });
  if (mode === 'track') renderRuns();
  if (scroll) scrollTo({ top: 0 });
  try { history.replaceState(null, '', mode === 'studio' ? location.pathname : '#' + mode); } catch (_) {}
}
qsa('.modes button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
qsa('[data-home]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); setMode('studio'); }));

function updateStepper() {
  const s1 = !!state.cv, s2 = $('jd').value.trim().length >= 80, s3 = !$('results').hidden;
  $('st1').className = s1 ? 'done' : 'now';
  $('st2').className = s2 ? 'done' : (s1 ? 'now' : '');
  $('st3').className = s3 ? 'done' : '';
  $('cvCard').classList.toggle('done', s1);
  $('jobCard').classList.toggle('done', s2);
  $('ctryLbl').textContent = $('country').value;
  document.body.classList.toggle('has-run', s3);
  renderTuneChips();
}
function renderTuneChips() {
  const c = [];
  if ($('oLength').value !== 'auto') c.push($('oLength').selectedOptions[0].text);
  if ($('oSeniority').value !== 'auto') c.push($('oSeniority').selectedOptions[0].text);
  if ($('oTone').value !== 'confident') c.push($('oTone').selectedOptions[0].text + ' tone');
  if ($('oLang').value !== 'English') c.push($('oLang').value);
  if ($('oCompany').value.trim()) c.push($('oCompany').value.trim());
  $('tuneChips').innerHTML = c.slice(0, 4).map(x => `<span>${esc(x)}</span>`).join('');
}

/* =====================================================================
   Industry / role lists
   ===================================================================== */
const AFC = ['Compliance (AML / CFT)', 'MLRO / Deputy MLRO', 'Financial Crime Investigations', 'KYC / CDD / Client Onboarding', 'Sanctions & Screening', 'Transaction Monitoring', 'Fraud Risk & Prevention', 'Regulatory Compliance & Advisory', 'Anti-Bribery & Corruption (ABC)', 'Trade-Based Money Laundering (TBML)', 'Risk Management', 'Internal Audit'];
const ROLES = {
  'Banking & Financial Services': AFC,
  'Islamic Banking & Finance': AFC.concat(['Shariah Compliance & Audit']),
  'FinTech & Payments': AFC.concat(['Payments Compliance']),
  'Insurance': ['Compliance (AML / CFT)', 'Financial Crime & Fraud', 'Regulatory Compliance', 'Underwriting Risk', 'Claims Investigation', 'Internal Audit'],
  'Asset & Wealth Management': AFC,
  'Crypto & Digital Assets': ['Crypto Compliance (AML / Travel Rule)', 'Blockchain Forensics & Investigations', 'Sanctions & Screening', 'KYC / KYB', 'Regulatory Affairs', 'Fraud & Scam Prevention'],
  'Big 4 / Consulting & Advisory': ['Financial Crime Advisory', 'Forensic & Integrity Services', 'Regulatory Compliance Consulting', 'Risk Consulting', 'Internal Audit & Controls', 'Deals / Due Diligence'],
  'Technology': ['Trust & Safety', 'Risk & Compliance', 'Fraud & Abuse Prevention', 'Security & GRC', 'Product / Program Management', 'Engineering', 'Data & Analytics'],
  'Government & Regulators': ['Financial Intelligence (FIU)', 'Supervision & Enforcement', 'Policy & Regulation', 'Investigations', 'Audit & Inspection'],
  'Healthcare & Pharma': ['Healthcare Compliance', 'Pharmacovigilance & Quality', 'Regulatory Affairs', 'Internal Audit', 'Fraud, Waste & Abuse'],
  'Energy & Commodities': ['Trade Compliance & Sanctions', 'KYC / Counterparty Due Diligence', 'HSE & Regulatory Compliance', 'Risk Management', 'Internal Audit'],
  'Other': ['Compliance', 'Risk Management', 'Internal Audit', 'Operations', 'Management', 'Specialist / Technical']
};
Object.keys(ROLES).forEach(k => $('industry').add(new Option(k, k)));
function fillRoles(keep) {
  const sel = $('roleSel'), prev = keep || sel.value;
  sel.innerHTML = '<option value="">Detect from the advert</option>';
  (ROLES[$('industry').value] || []).forEach(r => sel.add(new Option(r, r)));
  if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
}
$('industry').addEventListener('change', () => { fillRoles(); saveInputs(); });

/* =====================================================================
   State
   ===================================================================== */
const state = {
  cv: null,            // {kind:'text'|'images', text, images, name, sub, ic}
  run: null,           // current application
  doc: 'cv',
  view: 'edit',
  busy: false,
  abort: null,
  server: { available: false, serverKey: false, needsCode: false },
  undo: {},
  kwSel: new Set(),    // missing keywords the user picked to add
  captureId: null      // a saved-for-later job being tailored
};
const settings = { key: store.get('key', '') || sessionStorage.getItem('ascend.key') || '', code: store.get('code', '') };

function inputs() {
  return {
    jd: $('jd').value.trim(),
    url: $('jdUrl').value.trim(),
    country: $('country').value,
    industry: $('industry').value,
    role: $('roleSel').value,
    options: {
      company: $('oCompany').value.trim(), jobTitle: $('oTitle').value.trim(), manager: $('oManager').value.trim(),
      length: $('oLength').value, seniority: $('oSeniority').value, tone: $('oTone').value, language: $('oLang').value
    }
  };
}
function applyInputs(i) {
  if (!i) return;
  $('jd').value = i.jd || '';
  $('jdUrl').value = i.url || '';
  if (i.country) setCountry(i.country);
  $('industry').value = i.industry || '';
  fillRoles(i.role || '');
  const o = i.options || {};
  $('oCompany').value = o.company || ''; $('oTitle').value = o.jobTitle || ''; $('oManager').value = o.manager || '';
  if (o.length) $('oLength').value = o.length;
  if (o.seniority) $('oSeniority').value = o.seniority;
  if (o.tone) $('oTone').value = o.tone;
  $('oLang').value = o.language || 'English';
  jdCount();
}
const saveInputs = debounce(() => { store.set('inputs', inputs()); updateStepper(); }, 400);
['jd', 'country', 'roleSel', 'oCompany', 'oTitle', 'oManager', 'oLength', 'oSeniority', 'oTone', 'oLang'].forEach(id => $(id).addEventListener('input', saveInputs));
['country', 'roleSel', 'oLength', 'oSeniority', 'oTone', 'oLang'].forEach(id => $(id).addEventListener('change', saveInputs));

function jdCount() {
  const w = $('jd').value.trim().split(/\s+/).filter(Boolean).length;
  $('jdCount').textContent = w ? w.toLocaleString() + ' words' : '';
  updateStepper();
}
$('jd').addEventListener('input', jdCount);

/* =====================================================================
   CV input: upload or paste
   ===================================================================== */
qsa('[data-cvmode]').forEach(b => b.addEventListener('click', () => setCvMode(b.dataset.cvmode)));
function setCvMode(m) {
  qsa('[data-cvmode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.cvmode === m)));
  $('cvUploadBox').hidden = m !== 'upload' || !!state.cv;
  $('cvPasteBox').hidden = m !== 'paste';
  if (m === 'paste') { $('cvLoaded').hidden = true; if (state.cv && state.cv.kind === 'text') $('cvText').value = state.cv.text; $('cvText').focus(); updatePasteCount(); }
  else if (state.cv) $('cvLoaded').hidden = false;
}
function updatePasteCount() {
  const w = $('cvText').value.trim().split(/\s+/).filter(Boolean).length;
  $('cvTextCount').textContent = w ? w.toLocaleString() + ' words' : '';
}
$('cvText').addEventListener('input', updatePasteCount);
$('usePaste').addEventListener('click', () => {
  const text = $('cvText').value.trim();
  if (text.length < 120) { toast('That looks too short to be a full CV — paste every section.', true); return; }
  setCv({ kind: 'text', text, name: 'Pasted CV', sub: wordsOf(text) + ' words', ic: 'TXT' });
  setCvMode('upload');
});
const wordsOf = t => t.trim().split(/\s+/).filter(Boolean).length.toLocaleString();

function setCv(cv) {
  state.cv = cv;
  if (cv && cv.kind === 'text') store.set('cv', { kind: 'text', text: cv.text, name: cv.name, sub: cv.sub, ic: cv.ic });
  else store.del('cv');
  renderCv();
}
function renderCv() {
  const cv = state.cv;
  $('cvLoaded').hidden = !cv;
  $('cvUploadBox').hidden = !!cv || $('cvPasteBox').hidden === false;
  if (cv) {
    $('cvName').textContent = cv.name;
    $('cvSub').textContent = cv.sub;
    $('cvIc').textContent = cv.ic || 'DOC';
    $('viewCv').hidden = cv.kind !== 'text';
  }
  updateStepper();
}
$('replaceCv').addEventListener('click', () => $('cvFile').click());
$('forgetCv').addEventListener('click', () => { state.cv = null; store.del('cv'); $('cvText').value = ''; setCvMode('upload'); renderCv(); toast('Your CV has been removed from this device.'); });
$('viewCv').addEventListener('click', () => { $('cvDlgText').textContent = state.cv ? state.cv.text : ''; $('cvDlg').showModal(); });
qsa('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

function bindDrop(drop, input, onFiles) {
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => onFiles(Array.from((e.dataTransfer && e.dataTransfer.files) || [])));
  input.addEventListener('change', () => { const arr = Array.from(input.files || []); input.value = ''; onFiles(arr); });
}

async function imageToJpeg(src, max = 1568, q = .82) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That image could not be opened.')); i.src = src; });
  let w = img.naturalWidth, h = img.naturalHeight;
  if (w > max || h > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', q).split(',')[1];
}

async function readCv(files) {
  const imgs = files.filter(f => /^image\//.test(f.type));
  if (imgs.length && imgs.length === files.length) {
    const pick = imgs.slice(0, 4);
    const images = [];
    for (const f of pick) {
      const url = URL.createObjectURL(f);
      try { images.push({ media: 'image/jpeg', data: await imageToJpeg(url) }); } finally { URL.revokeObjectURL(url); }
    }
    return { kind: 'images', images, text: '', name: pick.length > 1 ? pick.length + ' photos of your CV' : pick[0].name, sub: (imgs.length > 4 ? 'First 4 of ' + imgs.length + ' photos' : pick.length + (pick.length > 1 ? ' pages' : ' page')) + ' — Ascend will read the image', ic: 'IMG' };
  }
  const file = files[0];
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    let pdfjs; try { pdfjs = await loadLib('pdfjs'); } catch (_) { throw libErr('PDF reader'); }
    let pdf;
    try { pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; }
    catch (e) { throw new Error(/password/i.test(e && e.message) ? 'This PDF is password-protected. Remove the password, or paste the text instead.' : 'This PDF could not be opened. Try exporting it again, or paste the text instead.'); }
    let text = '';
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      let line = '', lastY = null;
      for (const it of tc.items) {
        const y = it.transform ? Math.round(it.transform[5]) : null;
        if (lastY != null && y != null && Math.abs(y - lastY) > 2) { text += line.trim() + '\n'; line = ''; }
        line += it.str + (it.hasEOL ? '\n' : ' ');
        lastY = y;
      }
      text += line.trim() + '\n\n';
    }
    text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length >= 200) return { kind: 'text', text, name: file.name, sub: pdf.numPages + (pdf.numPages > 1 ? ' pages' : ' page') + ', ' + wordsOf(text) + ' words read', ic: 'PDF' };
    // scanned PDF → send page images
    const images = [];
    for (let p = 1; p <= Math.min(4, pdf.numPages); p++) {
      const page = await pdf.getPage(p);
      const v1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(2.2, 1568 / Math.max(v1.width, v1.height)) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: cx, viewport: vp }).promise;
      images.push({ media: 'image/jpeg', data: c.toDataURL('image/jpeg', .8).split(',')[1] });
    }
    return { kind: 'images', images, text: '', name: file.name, sub: 'Scanned PDF — Ascend will read ' + images.length + (images.length > 1 ? ' page images' : ' page image'), ic: 'PDF' };
  }
  if (name.endsWith('.docx')) {
    let m; try { m = await loadLib('mammoth'); } catch (_) { throw libErr('Word reader'); }
    try {
      const r = await m.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      const text = r.value.replace(/\n{3,}/g, '\n\n').trim();
      if (text.length < 120) throw new Error('short');
      return { kind: 'text', text, name: file.name, sub: wordsOf(text) + ' words read', ic: 'DOCX' };
    } catch (_) { throw new Error('This Word file could not be read. Save it again as .docx or PDF, or paste the text.'); }
  }
  if (name.endsWith('.doc')) throw new Error('Old .doc files can’t be read in the browser. Save it as .docx or PDF first.');
  if (name.endsWith('.pages')) throw new Error('Pages files can’t be read. Export it as PDF or Word first.');
  let text = await file.text();
  if (name.endsWith('.rtf')) text = text.replace(/\\par[d]?/g, '\n').replace(/\{\*?\\[^{}]+}|[{}]|\\[a-z]+-?\d* ?/gi, '');
  text = text.trim();
  if (text.length < 120) throw new Error('That file doesn’t contain enough text to be a CV.');
  return { kind: 'text', text, name: file.name, sub: wordsOf(text) + ' words read', ic: 'TXT' };
}

bindDrop($('cvDrop'), $('cvFile'), async files => {
  if (!files.length) return;
  $('cvUploadBox').hidden = false; $('cvLoaded').hidden = true;
  const drop = $('cvDrop'); const old = drop.innerHTML;
  drop.innerHTML = '<div class="spin"></div><strong>Reading your CV…</strong>';
  try {
    const cv = await readCv(files);
    drop.innerHTML = old;
    setCv(cv);
    if (cv.kind === 'images') toast('Got it. Ascend will read your CV from the image' + (cv.images.length > 1 ? 's' : '') + '.');
  } catch (e) {
    drop.innerHTML = old;
    renderCv();
    toast(e.message || 'That file could not be read.', true, 6500);
  }
});

/* =====================================================================
   Markup ↔ editor
   ===================================================================== */
const KIND = { cv: 'md', cover: 'letter', msg: 'letter', interview: 'md', linkedin: 'md', followup: 'md', fit: 'md', offer: 'md' };
const DOC_LABEL = { cv: 'CV', cover: 'Cover letter', msg: 'Recruiter message', interview: 'Interview prep', linkedin: 'LinkedIn', followup: 'Follow-up emails', fit: 'Fit report', offer: 'Negotiation prep' };
const KIT_DOCS = ['interview', 'linkedin', 'followup'];
const RTL = l => l === 'Arabic';
/* CV templates — all single-column and ATS-safe; they differ only in alignment, accent and density */
const TPL = {
  classic: { center: true, accent: [16, 24, 40], accentHex: '101828', hl: [15, 95, 99], hlHex: '0F5F63', body: 10, h1: 20, gap: 1 },
  modern: { center: false, accent: [15, 122, 115], accentHex: '0F7A73', hl: [15, 122, 115], hlHex: '0F7A73', body: 10, h1: 22, gap: 1 },
  compact: { center: true, accent: [16, 24, 40], accentHex: '101828', hl: [15, 95, 99], hlHex: '0F5F63', body: 9.3, h1: 18, gap: .78 }
};
const tplOf = run => TPL[(run && run.template) in TPL ? run.template : 'classic'];
const tplName = run => ((run && run.template) in TPL ? run.template : 'classic');
const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function mdToHtml(md) {
  let html = '', ul = false;
  const close = () => { if (ul) { html += '</ul>'; ul = false; } };
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  let sawH1 = false, sawContact = false;
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { close(); continue; }
    if (l.startsWith('### ')) { close(); html += `<h3>${inl(l.slice(4))}</h3>`; continue; }
    if (l.startsWith('## ')) { close(); html += `<h2>${inl(l.slice(3))}</h2>`; continue; }
    if (l.startsWith('# ')) { close(); html += `<h1>${inl(l.slice(2))}</h1>`; sawH1 = true; continue; }
    if (l.startsWith('> ')) { close(); html += `<p class="hl">${inl(l.slice(2))}</p>`; continue; }
    if (l.startsWith('~ ')) { close(); html += `<p class="ct">${inl(l.slice(2))}</p>`; sawContact = true; continue; }
    if (/^[-•*]\s+/.test(l)) { if (!ul) { html += '<ul>'; ul = true; } html += `<li>${inl(l.replace(/^[-•*]\s+/, ''))}</li>`; continue; }
    close();
    // a bare contact line right after the name
    if (sawH1 && !sawContact && !html.includes('<h2>') && /@|\+?\d[\d\s()-]{6,}|linkedin/i.test(l)) { html += `<p class="ct">${inl(l)}</p>`; sawContact = true; continue; }
    html += `<p>${inl(l)}</p>`;
  }
  close();
  return html;
}
function letterToHtml(t) {
  return String(t || '').replace(/\r/g, '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${p.split('\n').map(inl).join('<br>')}</p>`).join('');
}
function richText(node) {
  if (node.nodeType === 3) return node.nodeValue.replace(/ /g, ' ');
  if (node.nodeType !== 1) return '';
  const tag = node.tagName;
  if (tag === 'BR') return '\n';
  const inner = Array.from(node.childNodes).map(richText).join('');
  if ((tag === 'B' || tag === 'STRONG') && inner.trim()) return '**' + inner.trim() + '**';
  if ((tag === 'DIV' || tag === 'P') && node.parentNode && node.parentNode.tagName === 'LI') return '\n' + inner;
  return inner;
}
/* Editor DOM → typed lines {t:'h1'|'hl'|'ct'|'h2'|'h3'|'li'|'p'|'para', s} */
function paneLines(pane, kind) {
  const out = [];
  const push = (t, s) => { s = s.replace(/[ \t]+/g, ' ').trim(); if (s && s !== '****') out.push({ t, s }); };
  pane.childNodes.forEach(n => {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) push(kind === 'letter' ? 'para' : 'p', n.nodeValue); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (kind === 'letter') { const s = richText(n).replace(/\n+$/, ''); if (s.trim()) out.push({ t: 'para', s: s.split('\n').map(x => x.trim()).join('\n').trim() }); return; }
    if (tag === 'H1') push('h1', richText(n));
    else if (tag === 'H2') push('h2', richText(n));
    else if (tag === 'H3' || tag === 'H4') push('h3', richText(n));
    else if (tag === 'UL' || tag === 'OL') n.querySelectorAll('li').forEach(li => richText(li).split('\n').forEach(s => push('li', s)));
    else if (tag === 'P' && n.classList.contains('hl')) push('hl', richText(n));
    else if (tag === 'P' && n.classList.contains('ct')) push('ct', richText(n));
    else richText(n).split('\n').forEach(s => push('p', s));
  });
  return out;
}
function linesToMarkup(lines, kind) {
  if (kind === 'letter') return lines.map(l => l.s).join('\n\n');
  const pre = { h1: '# ', hl: '> ', ct: '~ ', h2: '## ', h3: '### ', li: '- ', p: '' };
  let out = '', prev = null;
  for (const l of lines) {
    if (prev && !(l.t === 'li' && prev === 'li')) out += '\n';
    out += pre[l.t] + l.s + '\n';
    prev = l.t;
  }
  return out.trim();
}
function markupLines(markup, kind) {
  const div = document.createElement('div');
  div.innerHTML = kind === 'letter' ? letterToHtml(markup) : mdToHtml(markup);
  return paneLines(div, kind);
}
const plain = s => s.replace(/\*\*(.+?)\*\*/g, '$1');
function linesToText(lines, kind) {
  if (kind === 'letter') return lines.map(l => plain(l.s)).join('\n\n');
  let out = '';
  for (const l of lines) {
    const s = plain(l.s);
    if (l.t === 'h2') out += '\n' + s.toUpperCase() + '\n';
    else if (l.t === 'h3') out += '\n' + s + '\n';
    else if (l.t === 'li') out += '• ' + s + '\n';
    else out += s + '\n';
  }
  return out.trim();
}

/* =====================================================================
   Server connection
   ===================================================================== */
async function checkServer() {
  try {
    const r = await fetch(apiUrl('api/health'), { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const j = await r.json();
    state.server = { available: true, serverKey: !!j.serverKey, needsCode: !!j.needsCode };
  } catch (_) { state.server = { available: false, serverKey: false, needsCode: false }; }
  renderSettings();
}
function renderSettings() {
  const s = state.server;
  const line = $('connLine');
  if (!s.available) { line.className = 'status-line bad'; $('connText').textContent = 'The Ascend server can’t be reached. AI features need the hosted site; the document merger works anywhere.'; }
  else if (s.serverKey) { line.className = 'status-line good'; $('connText').textContent = 'Connected. This site has its own AI key — nothing to set up.'; }
  else if (settings.key) { line.className = 'status-line good'; $('connText').textContent = 'Connected, using your API key.'; }
  else { line.className = 'status-line bad'; $('connText').textContent = 'Connected, but this site has no AI key. Add yours below.'; }
  const ready = s.available && (s.serverKey || !!settings.key) && (!s.needsCode || !!settings.code);
  $('connPill').className = 'conn ' + (ready ? 'good' : 'bad');
  $('connPillText').textContent = !s.available ? 'AI offline' : ready ? 'AI ready' : 'Setup needed';
  $('codeRow').hidden = !s.needsCode;
  $('keyRow').hidden = !s.available || s.serverKey;
  $('codeIn').value = settings.code || '';
  $('keyIn').value = settings.key || '';
  $('keyRemember').checked = !!store.get('key', '');
}
['settingsBtn', 'connPill'].forEach(id => $(id).addEventListener('click', () => { renderSettings(); $('settingsDlg').showModal(); }));
$('saveSettings').addEventListener('click', () => {
  settings.code = $('codeIn').value.trim();
  settings.key = $('keyIn').value.trim();
  store.set('code', settings.code);
  if ($('keyRemember').checked && settings.key) { store.set('key', settings.key); sessionStorage.removeItem('ascend.key'); }
  else { store.del('key'); try { settings.key ? sessionStorage.setItem('ascend.key', settings.key) : sessionStorage.removeItem('ascend.key'); } catch (_) {} }
  renderSettings();
  $('settingsDlg').close();
  toast('Settings saved.');
});
$('wipeBtn').addEventListener('click', () => {
  if (!confirm('Delete your saved CV, saved applications and settings from this device? This can’t be undone.')) return;
  Object.keys(localStorage).filter(k => k.startsWith('ascend.')).forEach(k => localStorage.removeItem(k));
  try { sessionStorage.removeItem('ascend.key'); } catch (_) {}
  location.reload();
});

/* =====================================================================
   Streaming client
   ===================================================================== */
async function streamTask(payload, onText, signal) {
  if (!state.server.available) throw Object.assign(new Error('The Ascend server can’t be reached. Open the hosted Ascend site to use the AI features.'), { code: 'offline' });
  const headers = { 'Content-Type': 'application/json' };
  if (settings.key) headers['x-user-key'] = settings.key;
  if (settings.code) headers['x-access-code'] = settings.code;
  let r;
  try { r = await fetch(apiUrl('api/generate'), { method: 'POST', headers, body: JSON.stringify(payload), signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Ascend couldn’t reach its server. Check your internet connection and try again.'); }
  if (!r.ok) {
    let j = {}; try { j = await r.json(); } catch (_) {}
    const err = new Error((j.error && j.error.message) || (r.status === 413 ? 'That CV is too large to send. Try a smaller file or paste the text.' : 'The server returned an error (' + r.status + '). Please try again.'));
    err.code = j.error && j.error.code; throw err;
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    full += dec.decode(value, { stream: true });
    onText && onText(full.replace(/@@@PING@@@/g, ''));
  }
  full = (full + dec.decode()).replace(/@@@PING@@@/g, '');
  return full;
}
function sections(text, partial = false) {
  const re = /@@@([A-Z]+)@@@/g, marks = [];
  let m;
  while ((m = re.exec(text))) marks.push({ name: m[1], start: m.index, end: re.lastIndex });
  const out = { _marks: marks.map(x => x.name), _current: marks.length ? marks[marks.length - 1].name : null };
  marks.forEach((mk, i) => {
    if (mk.name === 'PING') return;
    let s = text.slice(mk.end, i + 1 < marks.length ? marks[i + 1].start : text.length);
    if (partial && i + 1 === marks.length) s = s.replace(/@{1,3}[A-Z]*@{0,2}$/, '');
    out[mk.name] = s.trim();
  });
  return out;
}
function parseJSON(s, open, close) {
  if (!s) return null;
  const a = s.indexOf(open), b = s.lastIndexOf(close);
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (_) { return null; }
}
function handleAuthError(e) {
  if (e.code === 'access') { renderSettings(); $('settingsDlg').showModal(); setTimeout(() => $('codeIn').focus(), 50); }
  if (e.code === 'nokey') { renderSettings(); $('settingsDlg').showModal(); setTimeout(() => $('keyIn').focus(), 50); }
}

/* =====================================================================
   ATS keyword scoring (done in the browser, from the real text)
   ===================================================================== */
function norm(s) {
  return ' ' + String(s || '').toLowerCase()
    .replace(/\*\*/g, '').replace(/[‘’']/g, '')
    .replace(/\.(?![a-z0-9])/g, ' ')
    .replace(/[^a-z0-9+#&.]+/g, ' ')
    .replace(/\s+/g, ' ').trim() + ' ';
}
function hasTerm(nText, term) {
  const t = norm(term).trim();
  if (!t || t.length < 2) return false;
  if (nText.includes(' ' + t + ' ')) return true;
  if (t.endsWith('s') && t.length > 4 && nText.includes(' ' + t.slice(0, -1) + ' ')) return true;
  return nText.includes(' ' + t + 's ');
}
function kwHit(nText, k) { return [k.term].concat(k.alt || []).some(t => hasTerm(nText, t)); }
function scoreOf(text, kws) {
  if (!kws || !kws.length) return null;
  const n = norm(text);
  let got = 0, all = 0;
  kws.forEach(k => { const w = k.w; all += w; if (kwHit(n, k)) got += w; });
  return all ? Math.round(got / all * 100) : null;
}
function cleanKeywords(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  return arr.filter(k => k && typeof k.term === 'string' && k.term.trim()).map(k => ({
    term: k.term.trim().slice(0, 80),
    alt: Array.isArray(k.alt) ? k.alt.filter(x => typeof x === 'string').slice(0, 6) : [],
    w: [1, 2, 3].includes(+k.weight) ? +k.weight : 2,
    ev: k.evidence !== false
  })).filter(k => { const key = k.term.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 40);
}
function renderScore() {
  const run = state.run;
  if (!run || !run.keywords.length) { $('atsCard').hidden = true; $('kwCard').hidden = true; $('verdictCard').parentNode.classList.add('solo'); renderAtsCheck(); return; }
  $('atsCard').hidden = false; $('kwCard').hidden = false; $('verdictCard').parentNode.classList.remove('solo');
  const cvText = linesToText(markupLines(run.docs.cv || '', 'md'), 'md');
  const nNow = norm(cvText), nOrig = norm(run.sourceText || '');
  const now = scoreOf(cvText, run.keywords);
  const before = run.sourceText ? scoreOf(run.sourceText, run.keywords) : null;
  const evid = run.keywords.filter(k => k.ev), all = run.keywords.reduce((a, k) => a + k.w, 0);
  const ceil = all ? Math.round(evid.reduce((a, k) => a + k.w, 0) / all * 100) : 0;
  const C = 2 * Math.PI * 40;
  $('ringFg').setAttribute('stroke-dasharray', `${(now / 100) * C} ${C}`);
  $('ringCeil').setAttribute('stroke-dasharray', `${(Math.max(ceil, now) / 100) * C} ${C}`);
  $('scoreNow').textContent = now + '%';
  $('scoreBefore').innerHTML = before == null ? 'Original score not available for image CVs' : `Your original CV: <strong>${before}%</strong>`;
  $('scoreCeil').innerHTML = `Honest ceiling with your real experience: <strong>${ceil}%</strong>`;
  $('scoreDelta').textContent = before != null && now > before ? `▲ ${now - before} points after the rebuild` : '';
  const hits = run.keywords.filter(k => kwHit(nNow, k)).length;
  $('kwCount').textContent = `${hits} of ${run.keywords.length} matched`;
  const chips = run.keywords.slice().sort((a, b) => b.w - a.w).map(k => {
    const inNow = kwHit(nNow, k);
    const inOrig = run.sourceText ? kwHit(nOrig, k) : true;
    let cls, tip;
    if (inNow && !k.ev && !inOrig) { cls = 'chk'; tip = 'In your new CV but not found in your original — make sure it’s true'; }
    else if (inNow) { cls = 'in'; tip = k.confirmed ? 'Added after you confirmed you have this experience' : 'Found in your CV. Click to copy.'; }
    else if (k.ev) { cls = 'add'; tip = 'Your experience supports this but your CV doesn’t say it. Click to select, then add it.'; }
    else { cls = 'gap'; tip = 'Not evidenced in your CV. Select it only if it’s genuinely true.'; }
    const miss = !inNow, sel = miss && state.kwSel.has(k.term);
    return `<button class="chip ${cls}${sel ? ' sel' : ''}" data-w="${k.w}" data-term="${esc(k.term)}"${miss ? ' data-miss="1" aria-pressed="' + sel + '"' : ''} title="${esc(tip)}">${sel ? '✓ ' : miss ? '+ ' : ''}${esc(k.term)}</button>`;
  });
  $('kwChips').innerHTML = chips.join('');
  run.score = { now, before, ceil };
  [...state.kwSel].forEach(t => { if (!run.keywords.some(k => k.term === t && !kwHit(nNow, k))) state.kwSel.delete(t); });
  renderKwAct();
  renderAtsCheck();
}
function renderKwAct() {
  const n = state.kwSel.size;
  $('kwAct').hidden = !n;
  $('kwSelCount').textContent = n + ' selected';
}
$('kwChips').addEventListener('click', async e => {
  const b = e.target.closest('.chip'); if (!b) return;
  if (b.dataset.miss) {
    const t = b.dataset.term;
    state.kwSel.has(t) ? state.kwSel.delete(t) : state.kwSel.add(t);
    renderScore(); return;
  }
  try { await navigator.clipboard.writeText(b.dataset.term); toast('Copied “' + b.dataset.term + '”'); } catch (_) {}
});
$('kwClear').addEventListener('click', () => { state.kwSel.clear(); renderScore(); });
$('kwAdd').addEventListener('click', () => {
  if (!state.kwSel.size || state.busy) return;
  $('kwDlgList').innerHTML = [...state.kwSel].map(t => `<span class="chip add">${esc(t)}</span>`).join('');
  $('kwAgree').checked = false; $('kwConfirm').disabled = true;
  $('kwDlg').showModal();
});
$('kwAgree').addEventListener('change', () => { $('kwConfirm').disabled = !$('kwAgree').checked; });
$('kwConfirm').addEventListener('click', () => {
  if (!$('kwAgree').checked) return;
  $('kwDlg').close();
  const terms = [...state.kwSel];
  if (state.doc !== 'cv') { commitEdit(); state.doc = 'cv'; state.view = 'edit'; renderPaper(); }
  refine('Add confirmed keywords: ' + terms.join(', '), { addKeywords: terms });
});

/* =====================================================================
   Results rendering
   ===================================================================== */
function renderVerdict() {
  const v = (state.run && state.run.verdict) || {};
  const d = ['ADVANCE', 'MAYBE', 'REJECT'].includes(v.decision) ? v.decision : 'MAYBE';
  $('verdictCard').className = 'ins verdict ' + d;
  $('vStamp').className = 'vstamp ' + d;
  $('vStamp').textContent = { ADVANCE: 'Advance', MAYBE: 'Maybe', REJECT: 'Reject' }[d];
  $('vHeadline').textContent = v.headline || '';
  const li = arr => (Array.isArray(arr) ? arr : []).filter(x => typeof x === 'string' && x.trim()).map(x => `<li>${esc(x)}</li>`).join('');
  $('vReasons').innerHTML = li(v.reasons);
  $('vWhy').hidden = !$('vReasons').innerHTML;
  $('vFixes').innerHTML = li(v.fixes) || '<li>Rebuilt for this job.</li>';
  $('vVerify').innerHTML = li(v.verify);
  $('verifyCard').hidden = !$('vVerify').innerHTML;
  const r = state.run;
  const title = (r.inputs.options.jobTitle || v.jobTitle || '').trim(), co = (r.inputs.options.company || v.company || '').trim();
  $('resTitle').textContent = title ? (co ? `${title} at ${co}` : title) : (co || 'Your results');
  const o = r.inputs.options || {};
  const tags = [r.inputs.country, r.inputs.role, o.language && o.language !== 'English' ? o.language : '', r.cvName ? 'from ' + r.cvName : ''].filter(Boolean);
  $('resSub').innerHTML = tags.map(t => `<span class="tag">${esc(t)}</span>`).join('');
  renderStatusSelect();
}
function renderDocTabs() {
  qsa('.dtabs button').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.doc === state.doc));
    const has = !!(state.run && state.run.docs[b.dataset.doc]);
    b.querySelector('.dot') && b.querySelector('.dot').remove();
    if (!has && (KIT_DOCS.includes(b.dataset.doc) || b.dataset.doc === 'offer') && state.run && state.run.docs.cv) {
      const dt = document.createElement('span'); dt.className = 'dot'; dt.title = 'Not created yet'; b.appendChild(dt);
    }
  });
}
function renderPaper({ streaming = false } = {}) {
  const run = state.run, doc = state.doc, kind = KIND[doc];
  const markup = run && run.docs[doc];
  const paper = $('paper');
  const showKit = !markup && KIT_DOCS.includes(doc) && !streaming;
  const showOffer = !markup && doc === 'offer' && !streaming;
  const comparing = doc === 'cv' && state.view === 'compare' && !streaming && !!markup;
  $('kitEmpty').hidden = !showKit;
  $('offerEmpty').hidden = !showOffer;
  $('offerBtn').disabled = state.busy;
  paper.hidden = showKit || showOffer || comparing;
  $('comparePane').hidden = !comparing;
  $('cvTools').hidden = doc !== 'cv';
  qsa('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === (state.view || 'edit'))));
  $('tplSel').value = tplName(run);
  if (showKit) {
    $('kitTitle').textContent = { interview: 'Prepare for the interview', linkedin: 'Match your LinkedIn to this job', followup: 'Thank-you and follow-up emails' }[doc];
    $('kitBtn').disabled = state.busy;
  }
  const lang = run && run.inputs && run.inputs.options && run.inputs.options.language;
  paper.className = 'paper' + (kind === 'letter' ? ' letter' : '') + (doc === 'cv' ? ' tpl-' + tplName(run) : '') + (streaming ? ' streaming' : '');
  if (RTL(lang)) paper.setAttribute('dir', 'rtl'); else paper.removeAttribute('dir');
  paper.contentEditable = String(!streaming && !state.busy);
  paper.innerHTML = kind === 'letter' ? letterToHtml(markup || '') : mdToHtml(markup || '');
  if (doc === 'fit' && !markup) { paper.contentEditable = 'false'; paper.innerHTML = '<p style="color:#5b6478">This application was created before fit reports existed. Press Regenerate to get one.</p>'; }
  if (comparing) renderCompare();
  renderDocTabs();
  renderDocMeta();
  renderQuick();
  $('undoBtn').disabled = !(state.undo[doc] && state.undo[doc].length);
  $('revertBtn').disabled = !(run && run.original && run.original[doc] && run.original[doc] !== markup);
  ['copyBtn', 'pdfBtn', 'docxBtn'].forEach(id => $(id).disabled = !markup);
  $('refineBtn').disabled = !markup || state.busy;
}
function renderDocMeta() {
  const run = state.run, doc = state.doc;
  const markup = run && run.docs[doc];
  if (!markup) { $('docMeta').textContent = ''; return; }
  const words = linesToText(markupLines(markup, KIND[doc]), KIND[doc]).split(/\s+/).filter(Boolean).length;
  let extra = '';
  if (doc === 'cv') extra = ` — about ${Math.max(1, Math.round(words / 470 * 2) / 2)} page${words > 600 ? 's' : ''}`;
  if (doc === 'linkedin') { const m = markup.match(/## Headline\s*\n+([^\n]+)/i); if (m) extra = ` — headline ${plain(m[1]).length}/220 characters`; }
  $('docMeta').textContent = words.toLocaleString() + ' words' + extra;
}
const QUICK = {
  cv: ['Make it shorter', 'Fit on two pages', 'Stronger summary', 'More metrics up front', 'Emphasise leadership'],
  cover: ['Shorter', 'More formal', 'Warmer', 'Stronger opening line'],
  msg: ['Shorter', 'More direct ask', 'Warmer'],
  interview: ['Add harder questions', 'More regulatory scenarios', 'Shorter answers'],
  linkedin: ['Punchier headline', 'Shorter About', 'More keywords'],
  followup: ['Shorter', 'More formal', 'Add a networking note'],
  fit: ['Shorter', 'More candid'],
  offer: ['More assertive', 'Shorter scripts', 'More on allowances and benefits']
};

/* ---------- before / after compare ---------- */
function markTerms(root, terms) {
  const list = terms.map(t => t.trim()).filter(t => t.length > 2).sort((a, b) => b.length - a.length)
    .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!list.length) return;
  const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + list.join('|') + ')(?=$|[^\\p{L}\\p{N}])', 'giu');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const s = n.nodeValue; re.lastIndex = 0;
    if (!re.test(s)) continue;
    re.lastIndex = 0;
    const span = document.createElement('span');
    span.innerHTML = esc(s).replace(re, (m, pre, term) => pre + '<mark>' + term + '</mark>');
    n.replaceWith(...span.childNodes);
  }
}
function renderCompare() {
  const run = state.run;
  const terms = [];
  (run.keywords || []).forEach(k => { terms.push(k.term); (k.alt || []).forEach(a => terms.push(a)); });
  const orig = $('origText');
  orig.textContent = run.sourceText || 'Your original CV was read from images, so there is no text to compare. The rebuilt version is on the right.';
  if (run.sourceText) markTerms(orig, terms);
  const after = $('cmpPaper');
  after.className = 'paper tpl-' + tplName(run);
  const lang = run.inputs.options && run.inputs.options.language;
  if (RTL(lang)) after.setAttribute('dir', 'rtl'); else after.removeAttribute('dir');
  after.innerHTML = mdToHtml(run.docs.cv || '');
  markTerms(after, terms);
  const sc = run.score || {};
  $('cmpBefore').textContent = sc.before != null ? `— ${sc.before}% keyword match` : '';
  $('cmpAfter').textContent = sc.now != null ? `— ${sc.now}% keyword match` : '';
}
qsa('[data-view]').forEach(b => b.addEventListener('click', () => { commitEdit(); state.view = b.dataset.view; renderPaper(); }));
$('tplSel').addEventListener('change', () => {
  commitEdit();
  if (!state.run) return;
  state.run.template = $('tplSel').value;
  store.set('tpl', state.run.template);
  saveRun(state.run); renderPaper();
});
function renderQuick() {
  $('quick').innerHTML = (QUICK[state.doc] || []).map(q => `<button type="button" class="q">${esc(q)}</button>`).join('');
}
$('quick').addEventListener('click', e => { const b = e.target.closest('.q'); if (b) refine(b.textContent); });
$('refineForm').addEventListener('submit', e => { e.preventDefault(); const v = $('refineIn').value.trim(); if (v) refine(v); });

qsa('.dtabs button').forEach(b => b.addEventListener('click', () => { commitEdit(); state.doc = b.dataset.doc; renderPaper(); }));

/* live edits — committed to the document that was being edited, even if the tab changes */
let editDoc = null;
function commitEdit() {
  const run = state.run, doc = editDoc;
  editDoc = null;
  if (!run || !doc || doc !== state.doc) return;
  const kind = KIND[doc];
  run.docs[doc] = linesToMarkup(paneLines($('paper'), kind), kind);
  run.updated = Date.now();
  saveRun(run);
  if (doc === 'cv') renderScore();
  renderDocMeta();
  $('revertBtn').disabled = !(run.original[doc] && run.original[doc] !== run.docs[doc]);
}
const onEdit = debounce(commitEdit, 450);
$('paper').addEventListener('input', () => { if (state.busy) return; editDoc = state.doc; onEdit(); });
$('paper').addEventListener('paste', e => {
  e.preventDefault();
  const t = (e.clipboardData || window.clipboardData).getData('text/plain');
  document.execCommand('insertText', false, t);
});

function pushUndo(doc) {
  const m = state.run.docs[doc];
  if (!m) return;
  (state.undo[doc] = state.undo[doc] || []).push(m);
  if (state.undo[doc].length > 20) state.undo[doc].shift();
}
$('undoBtn').addEventListener('click', () => {
  commitEdit();
  const st = state.undo[state.doc]; if (!st || !st.length) return;
  state.run.docs[state.doc] = st.pop();
  saveRun(state.run); renderPaper(); if (state.doc === 'cv') renderScore();
  toast('Undone.');
});
$('revertBtn').addEventListener('click', () => {
  commitEdit();
  const run = state.run, doc = state.doc;
  if (!run.original[doc] || run.original[doc] === run.docs[doc]) return;
  pushUndo(doc);
  run.docs[doc] = run.original[doc];
  saveRun(run); renderPaper(); if (doc === 'cv') renderScore();
  toast('Back to the version Ascend first wrote. Undo brings your edits back.');
});

/* =====================================================================
   Main generation
   ===================================================================== */
const STAGES = ['start', 'VERDICT', 'FIT', 'KEYWORDS', 'CV', 'COVER', 'MESSAGE'];
function setStage(cur) {
  const i = STAGES.indexOf(cur);
  qsa('#stages li').forEach((li, k) => { li.className = k < i ? 'done' : (k === i ? 'active' : ''); });
}
let tick;
function startProgress() {
  $('progress').hidden = false; $('runbar').classList.add('busy'); setStage('start');
  const t0 = Date.now(); clearInterval(tick);
  tick = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    $('elapsed').textContent = s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';
  }, 500);
}
function stopProgress() { clearInterval(tick); $('progress').hidden = true; $('runbar').classList.remove('busy'); }
function setBusy(b) {
  state.busy = b;
  $('runBtn').disabled = b; $('regenBtn').disabled = b; $('kitBtn').disabled = b; $('refineBtn').disabled = b; $('offerBtn').disabled = b; $('kwAdd').disabled = b;
  $('paper').contentEditable = String(!b);
}
$('cancelBtn').addEventListener('click', () => state.abort && state.abort.abort());

function cvPayload() {
  const cv = state.cv;
  return cv.kind === 'images' ? { kind: 'images', images: cv.images } : { kind: 'text', text: cv.text };
}

async function runRewrite() {
  if (state.busy) return;
  if (!state.cv) { toast('Add your CV first — upload it or paste the text.', true); $('cvDrop').focus(); return; }
  const inp = inputs();
  if (inp.jd.length < 80) { toast('Paste the full job advert — it looks too short.', true); $('jd').focus(); return; }
  store.set('inputs', inp);
  const run = {
    id: uid(), created: Date.now(), updated: Date.now(), inputs: inp,
    sourceText: state.cv.kind === 'text' ? state.cv.text : '', cvName: state.cv.name,
    verdict: null, keywords: [], docs: {}, original: {},
    template: (state.run && state.run.template) || store.get('tpl', 'classic'),
    status: 'draft', appliedAt: '', followUp: '', notes: ''
  };
  const prevRun = state.run;
  state.abort = new AbortController();
  setBusy(true); startProgress();
  let shown = false, lastDraw = 0;
  const draw = text => {
    const now = Date.now(); if (now - lastDraw < 140) return; lastDraw = now;
    const S = sections(text, true);
    setStage(S._current || 'start');
    if ((S._marks.includes('FIT') || S._marks.includes('KEYWORDS')) && !run.verdict) run.verdict = parseJSON(S.VERDICT, '{', '}');
    if (S._marks.includes('KEYWORDS') && !run.fit) run.fit = cleanFit(parseJSON(S.FIT, '{', '}'));
    if (S._marks.includes('CV') && !run.keywords.length) run.keywords = cleanKeywords(parseJSON(S.KEYWORDS, '[', ']'));
    if (S.CV != null && S._current === 'CV') {
      run.docs.cv = S.CV;
      if (!shown) {
        shown = true; state.run = run; state.doc = 'cv'; state.undo = {};
        $('results').hidden = false; updateStepper();
        if (run.verdict) renderVerdict();
        renderFit();
        renderScore();
        $('results').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      }
      renderPaper({ streaming: true });
    }
  };
  try {
    const text = await streamTask({ task: 'rewrite', cv: cvPayload(), jd: inp.jd, country: inp.country, industry: inp.industry, role: inp.role, options: inp.options }, draw, state.abort.signal);
    const S = sections(text);
    const truncated = S._marks.includes('TRUNCATED');
    if (S.ERROR != null && !S.MESSAGE) throw new Error(S.ERROR.split('\n')[0] || 'The AI stopped unexpectedly. Please try again.');
    if (!S.CV || S.CV.length < 200) throw new Error('The AI reply didn’t include a complete CV. Please press the button again.');
    run.verdict = parseJSON(S.VERDICT, '{', '}') || run.verdict || {};
    run.fit = cleanFit(parseJSON(S.FIT, '{', '}')) || run.fit || null;
    run.keywords = cleanKeywords(parseJSON(S.KEYWORDS, '[', ']'));
    run.docs = { cv: S.CV, cover: S.COVER || '', msg: S.MESSAGE || '', fit: run.fit ? fitMarkup(run.fit) : '' };
    ['cover', 'msg', 'fit'].forEach(k => { if (!run.docs[k]) delete run.docs[k]; });
    if (state.captureId) {
      const cap = runsList().find(x => x.id === state.captureId);
      if (cap) { run.id = cap.id; run.notes = cap.notes || ''; run.followUp = cap.followUp || ''; run.created = cap.created || run.created; }
      state.captureId = null;
    }
    run.original = Object.assign({}, run.docs);
    state.run = run; state.doc = 'cv'; state.view = 'edit'; state.undo = {}; state.kwSel.clear();
    $('results').hidden = false;
    renderVerdict(); renderFit(); renderScore(); renderPaper();
    saveRun(run);
    if (!shown) $('results').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    if (truncated) toast('The reply was cut short, so the last document may be incomplete. Regenerate if it looks unfinished.', true, 7000);
    else toast('Done. Click into any document to edit it.');
  } catch (e) {
    if (e.name === 'AbortError') { toast('Cancelled.'); }
    else { toast(e.message || 'Something went wrong. Please try again.', true, 8000); handleAuthError(e); }
    if (!state.run || state.run === run) {
      if (prevRun) { state.run = prevRun; renderVerdict(); renderFit(); renderScore(); renderPaper(); }
      else { state.run = null; $('results').hidden = true; }
    }
  } finally {
    stopProgress(); setBusy(false); state.abort = null;
    if (state.run) renderPaper();
    updateStepper();
  }
}
$('runBtn').addEventListener('click', runRewrite);
$('regenBtn').addEventListener('click', () => {
  if (state.run) applyInputs(state.run.inputs);
  if (!state.cv) { toast('Add your CV again to regenerate — scanned CVs aren’t kept between visits.', true); scrollTo({ top: 0, behavior: 'smooth' }); return; }
  runRewrite();
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !$('mode-studio').hidden && !e.target.closest('#paper, #refineForm, dialog')) { e.preventDefault(); runRewrite(); }
});
$('newJobBtn').addEventListener('click', () => {
  clearJob();
  $('jd').scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => $('jd').focus(), 400);
});

/* ---------- interview + LinkedIn kit ---------- */
$('kitBtn').addEventListener('click', async () => {
  commitEdit();
  const run = state.run; if (!run || state.busy) return;
  state.abort = new AbortController();
  setBusy(true);
  $('kitEmpty').hidden = true;
  $('veil').hidden = false; $('veilText').textContent = 'Writing your interview prep, LinkedIn copy and follow-up emails… (about a minute)';
  const i = run.inputs;
  try {
    const text = await streamTask({ task: 'kit', cv: run.docs.cv, jd: i.jd, country: i.country, industry: i.industry, role: i.role, options: i.options }, null, state.abort.signal);
    const S = sections(text);
    if (S.ERROR != null && !S.INTERVIEW) throw new Error(S.ERROR.split('\n')[0]);
    if (!S.INTERVIEW && !S.LINKEDIN && !S.FOLLOWUP) throw new Error('The AI reply was empty. Please try again.');
    if (S.INTERVIEW) run.docs.interview = run.original.interview = S.INTERVIEW;
    if (S.LINKEDIN) run.docs.linkedin = run.original.linkedin = S.LINKEDIN;
    if (S.FOLLOWUP) run.docs.followup = run.original.followup = S.FOLLOWUP;
    const added = mergeStories(parseJSON(S.STORIES, '[', ']'), run);
    saveRun(run);
    toast('Interview prep, LinkedIn copy and follow-up emails are ready.' + (added ? ` ${added} interview ${added === 1 ? 'story' : 'stories'} added to your Story bank.` : ''));
  } catch (e) {
    if (e.name === 'AbortError') toast('Cancelled.'); else { toast(e.message, true, 7000); handleAuthError(e); }
  } finally { $('veil').hidden = true; setBusy(false); state.abort = null; renderPaper(); }
});

/* ---------- refine any document ---------- */
async function refine(instruction, opts = {}) {
  commitEdit();
  const run = state.run, doc = state.doc;
  if (!run || !run.docs[doc] || state.busy) return;
  const addKw = opts.addKeywords || null;
  state.abort = new AbortController();
  setBusy(true);
  $('veil').hidden = false; $('veilText').textContent = 'Revising: “' + instruction.slice(0, 60) + (instruction.length > 60 ? '…' : '') + '”';
  const i = run.inputs;
  try {
    const payload = { task: 'refine', doc, current: run.docs[doc], instruction, jd: i.jd, sourceCv: run.sourceText || '', country: i.country, industry: i.industry, role: i.role, options: i.options };
    if (addKw) Object.assign(payload, { confirmed: true, addKeywords: addKw });
    const text = await streamTask(payload, null, state.abort.signal);
    const S = sections(text);
    if (S.ERROR != null && !S.DOC) throw new Error(S.ERROR.split('\n')[0]);
    const out = (S.DOC || '').trim();
    if (out.length < 20) throw new Error('The AI didn’t return a revised document. Please try again.');
    pushUndo(doc);
    run.docs[doc] = out; run.updated = Date.now();
    if (addKw) {
      run.keywords.forEach(k => { if (addKw.includes(k.term)) { k.ev = true; k.confirmed = true; } });
      run.verdict = run.verdict || {};
      run.verdict.verify = (run.verdict.verify || []).filter(v => !/^You confirmed /.test(v))
        .concat('You confirmed you have experience with: ' + run.keywords.filter(k => k.confirmed).map(k => k.term).join(', ') + '. Be ready to give an example of each in interview.');
      state.kwSel.clear(); renderVerdict();
    }
    saveRun(run);
    $('refineIn').value = '';
    toast(addKw ? `Added ${addKw.length} keyword${addKw.length > 1 ? 's' : ''} to your CV. Undo brings back the previous version.` : 'Updated. Undo brings back the previous version.');
  } catch (e) {
    if (e.name === 'AbortError') toast('Cancelled.'); else { toast(e.message, true, 7000); handleAuthError(e); }
  } finally {
    $('veil').hidden = true; setBusy(false); state.abort = null;
    renderPaper(); if (doc === 'cv') renderScore();
  }
}

/* =====================================================================
   Copy & export
   ===================================================================== */
function currentLines() { commitEdit(); const k = KIND[state.doc]; return { kind: k, lines: markupLines(state.run.docs[state.doc] || '', k) }; }
function fileBase() {
  const run = state.run, v = run.verdict || {};
  const nameLine = markupLines(run.docs.cv || '', 'md').find(l => l.t === 'h1');
  const who = nameLine ? plain(nameLine.s) : 'Ascend';
  const co = run.inputs.options.company || v.company || '';
  return safeName(`${who} - ${DOC_LABEL[state.doc]}${co ? ' - ' + co : ''}`);
}
const usLetter = () => ['United States', 'Canada', 'Mexico'].includes((state.run && state.run.inputs.country) || '');
function blobToB64(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
}
async function download(blob, name) {
  if (isNative()) {
    try {
      const FS = capPlugin('Filesystem'), SH = capPlugin('Share');
      const w = await FS.writeFile({ path: name, data: await blobToB64(blob), directory: 'CACHE' });
      try { await SH.share({ title: name, files: [w.uri] }); } catch (e) { if (!/cancel/i.test(String(e && e.message))) await SH.share({ title: name, url: w.uri }); }
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Couldn’t save the file: ' + ((e && e.message) || e), true); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

$('copyBtn').addEventListener('click', async () => {
  const { kind, lines } = currentLines();
  try { await navigator.clipboard.writeText(linesToText(lines, kind)); toast(DOC_LABEL[state.doc] + ' copied.'); }
  catch (_) { toast('Your browser blocked copying. Select the text and copy it yourself.', true); }
});

function pdfSafe(s) {
  return plain(s).replace(/[‐‑‒−]/g, '-').replace(/→/g, '->').replace(/←/g, '<-')
    .replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[✓✔]/g, '').replace(/[​-‍﻿]/g, '')
    .replace(/ /g, ' ').replace(/ | /g, ' ');
}
$('pdfBtn').addEventListener('click', async () => {
  const { kind, lines } = currentLines();
  if (!lines.length) return;
  let J; try { J = await loadLib('jspdf'); } catch (_) { toast(libErr('PDF maker').message, true); return; }
  const fmt = usLetter() ? 'letter' : 'a4';
  const pdf = new J.jsPDF({ unit: 'pt', format: fmt });
  const PW = pdf.internal.pageSize.getWidth(), PH = pdf.internal.pageSize.getHeight();
  const M = 50, W = PW - M * 2, BOTTOM = PH - 50;
  let y = 56;
  const room = h => { if (y + h > BOTTOM) { pdf.addPage(); y = 56; } };
  const isCv = kind === 'md' && state.doc === 'cv';
  const T = isCv ? tplOf(state.run) : TPL.classic;
  const center = isCv && T.center;
  const G = T.gap, B = T.body;
  let nonLatin = false;
  const txt = s => { const t = pdfSafe(s); if (/[^\u0000-ɏ–-…€™]/.test(t)) nonLatin = true; return t; };
  pdf.setProperties({ title: fileBase(), creator: 'Ascend' });
  if (kind === 'letter') {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(11); pdf.setTextColor(25, 30, 45);
    for (const l of lines) {
      for (const para of txt(l.s).split('\n')) {
        const seg = pdf.splitTextToSize(para, W);
        for (const ln of seg) { room(15); pdf.text(ln, M, y); y += 15; }
      }
      y += 9;
    }
  } else {
    for (const l of lines) {
      const s = txt(l.s);
      const LH = B * 1.32;
      if (l.t === 'h1') {
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(T.h1); pdf.setTextColor(16, 24, 40);
        room(26); center ? pdf.text(s, PW / 2, y, { align: 'center' }) : pdf.text(s, M, y); y += T.h1;
      } else if (l.t === 'hl') {
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(B + .5); pdf.setTextColor(...T.hl);
        for (const ln of pdf.splitTextToSize(s, W)) { room(14); center ? pdf.text(ln, PW / 2, y, { align: 'center' }) : pdf.text(ln, M, y); y += LH + .3; }
      } else if (l.t === 'ct') {
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(B - .5); pdf.setTextColor(74, 82, 104);
        for (const ln of pdf.splitTextToSize(s, W)) { room(13); center ? pdf.text(ln, PW / 2, y, { align: 'center' }) : pdf.text(ln, M, y); y += LH - .7; }
        y += 2;
      } else if (l.t === 'h2') {
        y += 9 * G; room(26);
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(B + .5); pdf.setTextColor(...T.accent);
        pdf.text(s.toUpperCase(), M, y, { charSpace: .6 });
        pdf.setDrawColor(...T.accent); pdf.setLineWidth(isCv && !T.center ? 1.4 : .9); pdf.line(M, y + 4, PW - M, y + 4);
        y += 17 * G;
      } else if (l.t === 'h3') {
        y += 4 * G;
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(B + .5); pdf.setTextColor(16, 24, 40);
        const seg = pdf.splitTextToSize(s, W); room(seg.length * LH + 14);
        for (const ln of seg) { pdf.text(ln, M, y); y += LH + .3; }
      } else {
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(B); pdf.setTextColor(27, 34, 51);
        const ind = l.t === 'li' ? 13 : 0;
        const seg = pdf.splitTextToSize(s, W - ind);
        room(seg.length * LH);
        if (l.t === 'li') pdf.text('•', M + 2, y);
        for (const ln of seg) { pdf.text(ln, M + ind, y); y += LH; }
        y += (l.t === 'li' ? 1.5 : 3) * G;
      }
    }
  }
  pdf.save(fileBase() + '.pdf');
  toast(nonLatin ? 'PDF saved. Some non-Latin characters may not show in the PDF — use the Word export for those.' : 'PDF saved.', nonLatin, nonLatin ? 7000 : 3500);
});

$('docxBtn').addEventListener('click', async () => {
  const { kind, lines } = currentLines();
  if (!lines.length) return;
  let D; try { D = await loadLib('docx'); } catch (_) { toast(libErr('Word maker').message, true); return; }
  const { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, LevelFormat } = D;
  const rtl = RTL(state.run.inputs.options && state.run.inputs.options.language);
  const runs = (s, o = {}) => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(p => {
    const b = /^\*\*[^*]+\*\*$/.test(p);
    return new TextRun(Object.assign({ text: b ? p.slice(2, -2) : p }, o, b ? { bold: true } : {}, rtl ? { rightToLeft: true } : {}));
  });
  const isCv = state.doc === 'cv';
  const T = isCv ? tplOf(state.run) : TPL.classic;
  const center = isCv && T.center;
  const sz = n => Math.round(n * (T.body / 10)), sp = n => Math.round(n * T.gap);
  const P = o => new Paragraph(Object.assign(rtl ? { bidirectional: true } : {}, o));
  const side = rtl ? AlignmentType.RIGHT : AlignmentType.LEFT;
  const kids = [];
  if (kind === 'letter') {
    for (const l of lines) {
      const children = [];
      l.s.split('\n').forEach((p, i) => { if (i > 0) children.push(new TextRun({ text: '', break: 1 })); children.push(...runs(p, { size: 22 })); });
      kids.push(P({ children, alignment: side, spacing: { after: 200, line: 300 } }));
    }
  } else {
    for (const l of lines) {
      if (l.t === 'h1') kids.push(P({ children: runs(l.s, { bold: true, size: T.h1 * 2, color: '101828' }), alignment: center ? AlignmentType.CENTER : side, spacing: { after: 40 } }));
      else if (l.t === 'hl') kids.push(P({ children: runs(l.s, { bold: true, size: sz(22), color: T.hlHex }), alignment: center ? AlignmentType.CENTER : side, spacing: { after: 30 } }));
      else if (l.t === 'ct') kids.push(P({ children: runs(l.s, { size: sz(19), color: '4A5268' }), alignment: center ? AlignmentType.CENTER : side, spacing: { after: sp(120) } }));
      else if (l.t === 'h2') kids.push(P({ children: runs(l.s, { bold: true, size: sz(22), allCaps: true, color: T.accentHex }), alignment: side, spacing: { before: sp(220), after: sp(90) }, keepNext: true, border: { bottom: { style: BorderStyle.SINGLE, size: isCv && !T.center ? 12 : 8, color: T.accentHex, space: 2 } } }));
      else if (l.t === 'h3') kids.push(P({ children: runs(l.s, { bold: true, size: sz(21) }), alignment: side, spacing: { before: sp(140), after: sp(40) }, keepNext: true }));
      else if (l.t === 'li') kids.push(P({ children: runs(l.s, { size: sz(21) }), alignment: side, numbering: { reference: 'bul', level: 0 }, spacing: { after: sp(40) } }));
      else kids.push(P({ children: runs(l.s, { size: sz(21) }), alignment: side, spacing: { after: sp(80) } }));
    }
  }
  const size = usLetter() ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 };
  const doc = new Document({
    creator: 'Ascend', title: fileBase(),
    styles: { default: { document: { run: { font: 'Calibri', size: 21 } } } },
    numbering: { config: [{ reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] }] },
    sections: [{ properties: { page: { size, margin: { top: 1008, bottom: 1008, left: 1080, right: 1080 } } }, children: kids }]
  });
  download(await Packer.toBlob(doc), fileBase() + '.docx');
  toast('Word document saved.');
});

/* =====================================================================
   Applications (tracker)
   ===================================================================== */
const STATUS = [
  ['saved', 'Saved for later'], ['draft', 'Drafted'], ['applied', 'Applied'], ['interview', 'Interviewing'],
  ['offer', 'Offer'], ['rejected', 'Rejected'], ['withdrawn', 'Withdrawn']
];
const statusLabel = k => (STATUS.find(s => s[0] === k) || STATUS[0])[1];
const today = () => new Date().toISOString().slice(0, 10);
let tFilter = '';

function runsList() { return store.get('runs', []); }
function saveRun(run, { current = true } = {}) {
  const slim = Object.assign({}, run);
  let list = runsList().filter(r => r.id !== run.id);
  list.unshift(slim);
  list = list.slice(0, 40);
  while (list.length && !store.set('runs', list)) list.pop();
  if (current) store.set('current', run.id);
  renderSavedCount();
}
function patchRun(id, patch) {
  const list = runsList();
  const r = list.find(x => x.id === id); if (!r) return;
  Object.assign(r, patch);
  store.set('runs', list);
  if (state.run && state.run.id === id) Object.assign(state.run, patch);
}
function renderSavedCount() { $('savedCount').textContent = runsList().length; }
function renderStatusSelect() {
  const r = state.run; if (!r) return;
  $('runStatus').innerHTML = STATUS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  $('runStatus').value = r.status || 'draft';
}
/* Follow-up cadence (adapted from career-ops): a nudge a week after applying,
   a thank-you within a day of an interview and a check-in five days later. */
function cadence(r, st) {
  const patch = { status: st }; let msg = '';
  if (st === 'applied') {
    if (!r.appliedAt) patch.appliedAt = today();
    if (!r.followUp || r.followUp < today()) { patch.followUp = addDays(7); msg = 'Follow-up reminder set for a week from today.'; }
  } else if (st === 'interview') {
    patch.followUp = addDays(5);
    msg = 'Send the thank-you note within 24 hours (Follow-ups tab). Check-in reminder set for 5 days from now.';
  } else if (['offer', 'rejected', 'withdrawn'].includes(st)) {
    patch.followUp = '';
    if (st === 'offer') msg = 'Congratulations! The Negotiation tab will prepare you for the salary conversation.';
  }
  return { patch, msg };
}
$('runStatus').addEventListener('change', () => {
  const r = state.run; if (!r) return;
  const st = $('runStatus').value;
  const { patch, msg } = cadence(r, st);
  patchRun(r.id, patch);
  toast('Marked as ' + statusLabel(st).toLowerCase() + '.' + (msg ? ' ' + msg : ''), false, msg ? 7000 : 4200);
});

function renderStats(list) {
  const n = k => list.filter(r => (r.status || 'draft') === k).length;
  const cells = [
    ['', 'All', list.length, ''],
    ['saved', 'Saved for later', n('saved'), 's-saved'],
    ['applied', 'Applied', n('applied'), 's-applied'],
    ['interview', 'Interviewing', n('interview'), 's-interview'],
    ['offer', 'Offers', n('offer'), 's-offer'],
    ['due', 'Follow-ups due', list.filter(isDue).length, 's-interview']
  ];
  $('stats').innerHTML = cells.map(([k, l, v, c]) =>
    `<button class="stat" data-f="${k}" aria-pressed="${tFilter === k}"><b>${v}</b><span>${c ? `<i class="${c}"></i>` : ''}${l}</span></button>`).join('');
  renderInsights(list);
}
/* Funnel insights (adapted from career-ops' stats and pattern analysis) */
function renderInsights(list) {
  const sent = list.filter(r => ['applied', 'interview', 'offer', 'rejected'].includes(r.status));
  const responded = sent.filter(r => ['interview', 'offer'].includes(r.status));
  const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  const parts = [];
  if (sent.length) parts.push(`<b>${Math.round(responded.length / sent.length * 100)}%</b> interview rate (${responded.length} of ${sent.length} sent)`);
  const fitI = avg(responded.map(r => r.fit && r.fit.score).filter(Number.isFinite));
  const fitR = avg(list.filter(r => r.status === 'rejected').map(r => r.fit && r.fit.score).filter(Number.isFinite));
  if (fitI != null) parts.push(`average fit <b>${fitI.toFixed(1)}</b>/5 where you got interviews`);
  if (fitR != null) parts.push(`<b>${fitR.toFixed(1)}</b>/5 where you were rejected`);
  const ats = avg(list.map(r => r.score && r.score.now).filter(Number.isFinite));
  if (ats != null) parts.push(`average ATS match <b>${Math.round(ats)}%</b>`);
  if (sent.length >= 3 && fitI != null && fitR != null && fitR >= fitI) parts.push('your fit score isn’t predicting outcomes yet — the CV and outreach may matter more than the match');
  else if (sent.length >= 3 && fitI != null && fitR != null && fitR < fitI - .3) parts.push('aim for roles scoring 4.0+ — that’s where your interviews come from');
  $('insights').innerHTML = parts.length ? parts.join(' · ') : 'Mark applications as Applied, Interviewing or Rejected to see your interview rate and which fit scores lead to interviews.';
}
const isDue = r => r.followUp && r.followUp <= today() && !['offer', 'rejected', 'withdrawn'].includes(r.status);
function renderRuns() {
  const all = runsList(), cur = state.run && state.run.id;
  renderStats(all);
  const q = ($('tSearch').value || '').trim().toLowerCase();
  let list = all;
  if (tFilter === 'due') list = list.filter(isDue);
  else if (tFilter) list = list.filter(r => (r.status || 'draft') === tFilter);
  if (q) list = list.filter(r => {
    const v = r.verdict || {}, o = (r.inputs && r.inputs.options) || {};
    return [o.jobTitle, v.jobTitle, o.company, v.company, r.inputs && r.inputs.country, r.notes].join(' ').toLowerCase().includes(q);
  });
  if (!all.length) {
    $('runList').innerHTML = `<div class="empty"><div class="dic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16M3 9h5M3 14h5"/></svg></div>
      <h3>No applications yet</h3><p>Each time you rebuild your CV for a job, it lands here so you can track it through to an offer.</p>
      <button class="primary" data-go-studio>Tailor my CV for a job</button></div>`;
    return;
  }
  if (!list.length) { $('runList').innerHTML = '<p class="note" style="text-align:center;padding:30px">Nothing matches that filter.</p>'; return; }
  $('runList').innerHTML = list.map(r => {
    const v = r.verdict || {}, o = (r.inputs && r.inputs.options) || {};
    const title = o.jobTitle || v.jobTitle || 'Untitled role', co = o.company || v.company || '';
    const sc = r.score && r.score.now != null ? r.score.now + '%' : '';
    const d = new Date(r.created || r.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const st = r.status || 'draft';
    const fit = r.fit && Number.isFinite(r.fit.score) ? ` · fit ${r.fit.score.toFixed(1)}/5` : '';
    return `<article class="app${r.id === cur ? ' cur' : ''}" data-id="${r.id}">
      <div class="sc${sc ? '' : ' none'}" title="ATS keyword match">${sc || '—'}</div>
      <div class="tt"><b>${esc(title)}${co ? ' · ' + esc(co) : ''}</b>
        <small><span class="st-dot s-${st}"></span> ${esc(statusLabel(st))} · ${esc((r.inputs && r.inputs.country) || '')}${fit} · ${r.captured ? 'saved' : 'created'} ${esc(d)}${r.inputs && r.inputs.url ? ` · <a href="${esc(r.inputs.url)}" target="_blank" rel="noopener">posting</a>` : ''}</small></div>
      <div class="ra">
        <select data-k="status" aria-label="Status">${STATUS.map(([k, l]) => `<option value="${k}"${k === st ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn2" data-open>${r.captured ? 'Tailor CV' : 'Open'}</button>
        <button class="ghost icon-only danger" data-del aria-label="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      </div>
      <div class="more">
        <label>Applied <input type="date" data-k="appliedAt" value="${esc(r.appliedAt || '')}"></label>
        <label>Follow up <input type="date" data-k="followUp" value="${esc(r.followUp || '')}"></label>
        ${isDue(r) ? '<span class="due">Follow-up due — the Follow-ups tab has an email ready</span>' : ''}
      </div>
      <textarea data-k="notes" placeholder="Notes: who you spoke to, salary range, next steps…" aria-label="Notes">${esc(r.notes || '')}</textarea>
    </article>`;
  }).join('');
}
$('runList').addEventListener('click', e => {
  if (e.target.closest('[data-go-studio]')) { setMode('studio'); return; }
  const card = e.target.closest('.app'); if (!card) return;
  const id = card.dataset.id;
  if (e.target.closest('[data-open]')) { const r = runsList().find(x => x.id === id); if (r) { setMode('studio', { scroll: false }); loadRun(r); } }
  if (e.target.closest('[data-del]')) {
    if (!confirm('Delete this application and its documents?')) return;
    store.set('runs', runsList().filter(x => x.id !== id));
    if (state.run && state.run.id === id) { state.run = null; $('results').hidden = true; store.del('current'); updateStepper(); }
    renderRuns(); renderSavedCount();
  }
});
$('runList').addEventListener('change', e => {
  const el = e.target.closest('[data-k]'); if (!el) return;
  const id = el.closest('.app').dataset.id, k = el.dataset.k;
  let patch = { [k]: el.value };
  if (k === 'status') {
    const r = runsList().find(x => x.id === id);
    if (r) { const c = cadence(r, el.value); patch = c.patch; if (c.msg) toast(c.msg, false, 6000); }
  }
  patchRun(id, patch);
  if (k !== 'notes') renderRuns();
  if (state.run && state.run.id === id) renderStatusSelect();
});
$('runList').addEventListener('input', debounce(e => {
  const el = e.target.closest('textarea[data-k]'); if (!el) return;
  patchRun(el.closest('.app').dataset.id, { notes: el.value });
}, 500));
$('stats').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; tFilter = tFilter === b.dataset.f ? '' : b.dataset.f; renderRuns(); });
$('tSearch').addEventListener('input', debounce(renderRuns, 200));
$('trackNew').addEventListener('click', () => { setMode('studio'); clearJob(); setTimeout(() => $('jobCard').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }), 50); });
$('csvBtn').addEventListener('click', () => {
  const list = runsList();
  if (!list.length) { toast('Nothing to export yet.', true); return; }
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = [['Job title', 'Company', 'Country', 'Status', 'Fit score /5', 'ATS match %', 'Applied', 'Follow up', 'Created', 'Link', 'Notes']];
  list.forEach(r => {
    const v = r.verdict || {}, o = (r.inputs && r.inputs.options) || {};
    rows.push([o.jobTitle || v.jobTitle || '', o.company || v.company || '', r.inputs && r.inputs.country, statusLabel(r.status || 'draft'),
      r.fit && Number.isFinite(r.fit.score) ? r.fit.score : '', r.score && r.score.now != null ? r.score.now : '', r.appliedAt || '', r.followUp || '',
      new Date(r.created).toISOString().slice(0, 10), (r.inputs && r.inputs.url) || '', r.notes || '']);
  });
  download(new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }), 'Ascend applications ' + today() + '.csv');
  toast('Applications exported.');
});

function loadRun(r) {
  if (r.captured) {
    applyInputs(r.inputs); store.set('inputs', inputs());
    state.captureId = r.id;
    updateStepper();
    setTimeout(() => $(state.cv ? 'runbar' : 'cvCard').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' }), 30);
    toast(state.cv ? 'Job loaded. Press “Screen and rebuild my CV” when ready.' : 'Job loaded. Add your CV, then press “Screen and rebuild my CV”.');
    return;
  }
  state.run = r; state.doc = 'cv'; state.view = 'edit'; state.undo = {}; state.kwSel.clear(); state.captureId = null;
  r.original = r.original || Object.assign({}, r.docs);
  applyInputs(r.inputs);
  $('results').hidden = false;
  renderVerdict(); renderFit(); renderScore(); renderPaper(); updateStepper();
  store.set('current', r.id);
  setTimeout(() => $('results').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }), 30);
}

/* =====================================================================
   Document merger
   ===================================================================== */
const M = { items: [], url: null };
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImg = f => /^image\/(png|jpe?g|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name);
bindDrop($('mDrop'), $('mFiles'), files => {
  for (const f of files) {
    if (!isPdf(f) && !isImg(f)) { toast(`Skipped ${f.name} — only PDF and image files can be merged.`, true); continue; }
    const it = { id: uid(), file: f, kind: isPdf(f) ? 'pdf' : 'img', pages: isPdf(f) ? null : 1, thumb: '', err: '' };
    M.items.push(it); inspect(it);
  }
  drawList();
});
async function inspect(it) {
  try {
    if (it.kind === 'img') {
      it.thumb = URL.createObjectURL(it.file);
    } else {
      const pdfjs = await loadLib('pdfjs');
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await it.file.arrayBuffer()) }).promise;
      it.pages = pdf.numPages;
      const page = await pdf.getPage(1);
      const v = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: 120 / v.width });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: cx, viewport: vp }).promise;
      it.thumb = c.toDataURL('image/jpeg', .7);
    }
  } catch (e) {
    it.err = /password/i.test(e && e.message) ? 'Password-protected — remove the password first' : 'This PDF couldn’t be read';
  }
  drawList();
}
let dragId = null;
function drawList() {
  const ul = $('mList'); ul.innerHTML = '';
  M.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = 'fitem'; li.draggable = true; li.dataset.id = it.id;
    li.innerHTML = `<svg class="grip" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
      <div class="th" style="${it.thumb ? `background-image:url('${it.thumb}')` : ''}"></div>
      <div class="nf"><div title="${esc(it.file.name)}">${esc(it.file.name)}</div>
      <small class="${it.err ? 'err' : ''}">${it.err ? esc(it.err) : (it.pages == null ? 'Reading…' : it.pages + (it.pages > 1 ? ' pages' : ' page')) + ', ' + fmtMB(it.file.size)}</small></div>
      <button class="ib" data-act="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 15l6-6 6 6"/></svg></button>
      <button class="ib" data-act="down" aria-label="Move down" ${i === M.items.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></button>
      <button class="ib del" data-act="del" aria-label="Remove"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    li.addEventListener('dragstart', () => { dragId = it.id; li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { dragId = null; li.classList.remove('dragging'); });
    li.addEventListener('dragover', e => { e.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', e => {
      e.preventDefault(); li.classList.remove('over');
      if (!dragId || dragId === it.id) return;
      const from = M.items.findIndex(x => x.id === dragId), to = M.items.findIndex(x => x.id === it.id);
      const [moved] = M.items.splice(from, 1); M.items.splice(to, 0, moved); drawList();
    });
    ul.appendChild(li);
  });
  $('mHint').hidden = M.items.length < 2;
  $('mergeBtn').disabled = !M.items.some(x => !x.err);
}
$('mList').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('li').dataset.id, i = M.items.findIndex(x => x.id === id);
  if (b.dataset.act === 'up' && i > 0) [M.items[i - 1], M.items[i]] = [M.items[i], M.items[i - 1]];
  if (b.dataset.act === 'down' && i < M.items.length - 1) [M.items[i + 1], M.items[i]] = [M.items[i], M.items[i + 1]];
  if (b.dataset.act === 'del') { const [x] = M.items.splice(i, 1); if (x.kind === 'img' && x.thumb) URL.revokeObjectURL(x.thumb); }
  drawList();
});
qsa('input[name=q]').forEach(r => r.addEventListener('change', () => { $('customRow').hidden = r.value !== 'custom' || !r.checked; }));

const PRESETS = { high: { dpi: 150, q: .85, img: 2200 }, medium: { dpi: 120, q: .7, img: 1700 }, small: { dpi: 96, q: .55, img: 1250 }, xsmall: { dpi: 80, q: .42, img: 1000 } };
const A4 = [595.28, 841.89];
function fitBox(w, h, fitA4) {
  if (!fitA4) return { pw: w, ph: h, x: 0, y: 0, w, h };
  const land = w > h, [pw, ph] = land ? [A4[1], A4[0]] : A4, m = 24;
  const k = Math.min((pw - 2 * m) / w, (ph - 2 * m) / h);
  return { pw, ph, w: w * k, h: h * k, x: (pw - w * k) / 2, y: (ph - h * k) / 2 };
}
async function buildPdf(preset, fitA4, onStep) {
  const P = await loadLib('pdflib');
  const out = await P.PDFDocument.create();
  let n = 0;
  for (const it of M.items) {
    if (it.err) continue;
    onStep && onStep(++n);
    const buf = await it.file.arrayBuffer();
    if (it.kind === 'pdf') {
      if (!preset) {
        const src = await P.PDFDocument.load(buf, { ignoreEncryption: true });
        if (!fitA4) (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
        else {
          const emb = await out.embedPdf(src, src.getPageIndices());
          for (const ep of emb) { const b = fitBox(ep.width, ep.height, true); out.addPage([b.pw, b.ph]).drawPage(ep, { x: b.x, y: b.y, width: b.w, height: b.h }); }
        }
      } else {
        const pdfjs = await loadLib('pdfjs');
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: preset.dpi / 72 });
          const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: cx, viewport: vp }).promise;
          const jpg = await out.embedJpg(c.toDataURL('image/jpeg', preset.q));
          const b = fitBox(v1.width, v1.height, fitA4);
          out.addPage([b.pw, b.ph]).drawImage(jpg, { x: b.x, y: b.y, width: b.w, height: b.h });
          c.width = c.height = 0;
        }
      }
    } else {
      const url = URL.createObjectURL(it.file);
      try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Image could not be read: ' + it.file.name)); i.src = url; });
        let w = img.naturalWidth, h = img.naturalHeight; const max = preset ? preset.img : 2600;
        if (w > max || h > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
        const jpg = await out.embedJpg(c.toDataURL('image/jpeg', preset ? preset.q : .9));
        const b = fitBox(w * .75, h * .75, fitA4);
        out.addPage([b.pw, b.ph]).drawImage(jpg, { x: b.x, y: b.y, width: b.w, height: b.h });
      } finally { URL.revokeObjectURL(url); }
    }
  }
  return { bytes: await out.save(), pages: out.getPageCount() };
}
$('mergeBtn').addEventListener('click', async () => {
  const usable = M.items.filter(x => !x.err);
  if (!usable.length) return;
  const mode = (qsa('input[name=q]').find(r => r.checked) || {}).value || 'original';
  const fitA4 = $('fitA4').checked;
  $('mergeBtn').disabled = true; $('mResult').hidden = true;
  const step = n => { $('mStatus').textContent = `Adding file ${n} of ${usable.length}…`; };
  try {
    let res;
    if (mode === 'custom') {
      const target = Math.max(.2, parseFloat($('customMb').value) || 2) * 1048576;
      for (const key of ['high', 'medium', 'small', 'xsmall']) {
        $('mStatus').textContent = `Trying ${{ high: 'high', medium: 'balanced', small: 'email-friendly', xsmall: 'smallest' }[key]} quality…`;
        res = await buildPdf(PRESETS[key], fitA4);
        if (res.bytes.length <= target) break;
      }
      if (res.bytes.length > target) toast(`The smallest Ascend could reach is ${fmtMB(res.bytes.length)}. Remove a file or a few pages to get under ${fmtMB(target)}.`, true, 7000);
    } else res = await buildPdf(mode === 'original' ? null : PRESETS[mode], fitA4, step);
    if (M.url) URL.revokeObjectURL(M.url);
    const blob = new Blob([res.bytes], { type: 'application/pdf' });
    M.url = URL.createObjectURL(blob);
    const fname = safeName($('mName').value || 'Application documents') + '.pdf';
    const inSize = usable.reduce((s, x) => s + x.file.size, 0);
    download(blob, fname);
    $('mResult').hidden = false;
    $('mResult').innerHTML = `<strong>${esc(fname)}</strong>${res.pages} pages, ${fmtMB(inSize)} in and ${fmtMB(res.bytes.length)} out.<div style="margin-top:10px"><a class="link" href="${M.url}" download="${esc(fname)}">Download again</a></div>`;
    $('mStatus').textContent = '';
    toast('Merged PDF saved.');
  } catch (e) {
    console.error(e);
    $('mStatus').textContent = '';
    toast(/load|missing/.test(e.message) ? libErr('PDF tools').message : 'The merge failed: ' + e.message, true, 7000);
  } finally { $('mergeBtn').disabled = !M.items.some(x => !x.err); }
});

/* =====================================================================
   Theme
   ===================================================================== */
function setTheme(t, save = true) {
  t = t === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  if (save) store.set('theme', t);
  $('themeBtn').setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  qsa('meta[name="theme-color"]').forEach(m => { m.removeAttribute('media'); m.content = t === 'dark' ? '#08112A' : '#F5F7FB'; });
}
$('themeBtn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

/* =====================================================================
   The job: reset and import from a link
   ===================================================================== */
function setCountry(name, sel = $('country')) {
  if (!name) return false;
  const opt = [...sel.options].find(o => o.text.toLowerCase() === String(name).toLowerCase());
  if (opt) { sel.value = opt.value || opt.text; return true; }
  return false;
}
function clearJob() {
  $('jd').value = ''; $('jdUrl').value = '';
  $('oCompany').value = ''; $('oTitle').value = ''; $('oManager').value = '';
  $('industry').value = ''; fillRoles('');
  $('jdNote').hidden = true; state.captureId = null;
  jdCount(); store.set('inputs', inputs()); updateStepper();
}
$('jdReset').addEventListener('click', () => {
  const before = inputs();
  if (!before.jd && !before.url && !before.options.company && !before.options.jobTitle) { toast('The job section is already empty.'); return; }
  clearJob();
  $('jdUrl').focus();
  toast('Job details cleared.', false, 7000, { label: 'Undo', fn: () => { applyInputs(before); store.set('inputs', inputs()); updateStepper(); } });
});
async function fetchJob(url) {
  let r;
  try { r = await fetch(apiUrl('api/job'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }); }
  catch (_) { throw new Error('Ascend couldn’t reach its server to read the link. Paste the job description instead.'); }
  let j = {}; try { j = await r.json(); } catch (_) {}
  if (!r.ok) throw new Error((j.error && j.error.message) || 'That link couldn’t be read. Paste the job description instead.');
  return j;
}
function showJobNote(el, j) {
  const bits = [];
  if (j.closed) bits.push('<strong>Heads up: this posting looks closed.</strong>');
  bits.push(...(j.notes || []).map(esc));
  const words = (j.jd || '').split(/\s+/).filter(Boolean).length;
  if (words) bits.push(`Imported ${words.toLocaleString()} words${j.source ? ' from ' + esc(j.source) : ''}${j.location ? ' · ' + esc(j.location) : ''}${j.remote ? ' · remote' : ''}. Check it reads correctly.`);
  el.innerHTML = bits.join(' ');
  el.className = 'jdnote' + (j.closed ? ' warn' : '');
  el.hidden = false;
}
$('jdLinkForm').addEventListener('submit', async e => {
  e.preventDefault();
  const url = $('jdUrl').value.trim();
  if (!url) { toast('Paste the link to the job posting first.', true); $('jdUrl').focus(); return; }
  const btn = $('jdFetch'); btn.disabled = true; btn.textContent = 'Reading…';
  try {
    const j = await fetchJob(url);
    if (j.jd) $('jd').value = j.jd;
    if (j.title) $('oTitle').value = j.title;
    if (j.company) $('oCompany').value = j.company;
    const ctry = j.country && setCountry(j.country);
    $('jdUrl').value = j.url || url;
    jdCount(); store.set('inputs', inputs()); updateStepper();
    showJobNote($('jdNote'), j);
    if (j.jd) toast(`Job imported${j.title ? ': ' + j.title : ''}.${ctry ? ' Country set to ' + j.country + '.' : ' Check the country.'}`);
  } catch (err) {
    $('jdNote').className = 'jdnote warn'; $('jdNote').textContent = err.message; $('jdNote').hidden = false;
  } finally { btn.disabled = false; btn.textContent = 'Import'; }
});

/* =====================================================================
   Job fit report (adapted from career-ops' A–G evaluation)
   ===================================================================== */
const strArr = (a, n = 12) => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()).slice(0, n);
function cleanFit(f) {
  if (!f || typeof f !== 'object') return null;
  const score = Math.max(1, Math.min(5, Math.round((+f.score || 0) * 10) / 10));
  if (!Number.isFinite(score) || !(+f.score)) return null;
  return {
    score,
    rec: ['APPLY', 'STRETCH', 'SKIP'].includes(f.recommendation) ? f.recommendation : (score >= 4 ? 'APPLY' : score >= 3 ? 'STRETCH' : 'SKIP'),
    roleSummary: String(f.roleSummary || '').trim(), archetype: String(f.archetype || '').trim(),
    match: (Array.isArray(f.match) ? f.match : []).filter(m => m && m.req).slice(0, 12).map(m => ({
      req: String(m.req), w: [1, 2, 3].includes(+m.weight) ? +m.weight : 2,
      source: ['stated', 'implied', 'estimate'].includes(m.source) ? m.source : 'stated',
      status: ['strong', 'partial', 'gap'].includes(m.status) ? m.status : 'partial', note: String(m.note || '')
    })),
    level: String(f.level || '').trim(), comp: String(f.comp || '').trim(),
    angles: strArr(f.angles), blockers: strArr(f.blockers), legitimacy: strArr(f.legitimacy), titles: strArr(f.titles), upskill: strArr(f.upskill)
  };
}
const REC_LABEL = { APPLY: 'Apply', STRETCH: 'Stretch — apply with a strong angle', SKIP: 'Probably skip' };
function fitMarkup(f) {
  const L = [];
  L.push(`## Fit score: ${f.score.toFixed(1)} / 5 — ${REC_LABEL[f.rec]}`);
  if (f.roleSummary) L.push(f.roleSummary);
  if (f.archetype) L.push('Role type: ' + f.archetype);
  if (f.blockers.length) { L.push('', '## Possible blockers'); f.blockers.forEach(b => L.push('- ' + b)); }
  if (f.match.length) {
    L.push('', '## How your CV matches');
    const ST = { strong: 'Strong', partial: 'Partial', gap: 'Gap' }, W = { 3: 'must-have', 2: 'preferred', 1: 'nice to have' };
    f.match.forEach(m => L.push(`- **${ST[m.status]}** — ${m.req} (${W[m.w]}${m.source !== 'stated' ? ', ' + m.source : ''})${m.note ? ': ' + m.note : ''}`));
  }
  if (f.level) L.push('', '## Level strategy', f.level);
  if (f.comp) L.push('', '## Pay outlook (estimate — verify locally)', f.comp);
  if (f.angles.length) { L.push('', '## Angles to lead with'); f.angles.forEach(a => L.push('- ' + a)); }
  if (f.upskill.length) { L.push('', '## Closing the gaps'); f.upskill.forEach(a => L.push('- ' + a)); }
  if (f.legitimacy.length) { L.push('', '## About the posting'); f.legitimacy.forEach(a => L.push('- ' + a)); }
  if (f.titles.length) { L.push('', '## Also search for'); L.push(f.titles.join(' | ')); }
  return L.join('\n');
}
function renderFit() {
  const f = state.run && state.run.fit;
  $('fitCard').hidden = !f;
  $('verdictCard').parentNode.classList.toggle('three', !!f);
  if (!f) return;
  $('fitScore').textContent = f.score.toFixed(1);
  $('fitRec').textContent = REC_LABEL[f.rec];
  $('fitRec').className = 'rec r-' + f.rec;
  $('fitArch').textContent = f.archetype;
  $('fitBlock').hidden = !f.blockers.length;
  $('fitBlock').textContent = f.blockers.length ? `⚠ ${f.blockers.length} possible blocker${f.blockers.length > 1 ? 's' : ''}` : '';
}
$('fitCard').addEventListener('click', () => { commitEdit(); state.doc = 'fit'; renderPaper(); $('paperWrap').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); });

/* =====================================================================
   ATS check (deterministic, runs on the current CV text)
   ===================================================================== */
function atsChecks(run) {
  const lines = markupLines(run.docs.cv || '', 'md');
  if (!lines.length) return [];
  const out = [], add = (ok, text) => out.push({ ok, text });
  const ct = lines.filter(l => l.t === 'ct').map(l => l.s).join(' ');
  const email = /[\w.+-]+@[\w-]+\.[\w.-]+/.test(ct), phone = /\+?\d[\d\s().-]{6,}\d/.test(ct);
  add(email && phone, email && phone ? 'Email and phone are in the header' : 'Header is missing ' + [email ? '' : 'an email', phone ? '' : 'a phone number'].filter(Boolean).join(' and '));
  add(lines.some(l => l.t === 'hl'), lines.some(l => l.t === 'hl') ? 'Role-targeted headline under your name' : 'Add a headline under your name that mirrors the job title');
  const heads = lines.filter(l => l.t === 'h2').map(l => plain(l.s).toLowerCase());
  const need = [['experience', /experience|employment|work history|career/], ['education', /education|qualification|academic/], ['skills', /skill|competenc|expertise/], ['summary', /summary|profile|objective/]];
  const missing = need.filter(([, re]) => !heads.some(h => re.test(h))).map(([n]) => n);
  add(!missing.length, missing.length ? 'Missing standard section: ' + missing.join(', ') : 'Standard section headings ATS systems recognise');
  const years = lines.filter(l => l.t === 'h3').map(l => { const m = plain(l.s).match(/\b(19|20)\d{2}\b/); return m ? +m[0] : null; }).filter(Boolean);
  const ordered = years.every((y, i) => i === 0 || y <= years[i - 1]);
  add(ordered, ordered ? 'Roles in reverse-chronological order' : 'Roles aren’t in reverse-chronological order');
  const fmts = new Set(lines.filter(l => l.t === 'h3').map(l => /\b\d{1,2}\/\d{4}\b/.test(l.s) ? 'num' : /\b[A-Z][a-z]{2,8}\.? \d{4}\b/.test(l.s) ? 'month' : /\b\d{4}\b/.test(l.s) ? 'year' : 'none').filter(x => x !== 'none'));
  add(fmts.size <= 1, fmts.size <= 1 ? 'Dates use one consistent format' : 'Dates mix formats — use one (e.g. “Jan 2021 – Present”)');
  const body = lines.filter(l => l.t === 'li' || l.t === 'p').map(l => plain(l.s));
  const fp = body.filter(t => /(^|\s)(I|my|me|I’m|I've|I'm)(\s|$|[,.])/.test(t)).length;
  add(!fp, fp ? `${fp} line${fp > 1 ? 's use' : ' uses'} “I” or “my” — CVs read better without first person` : 'No first-person pronouns');
  const long = lines.filter(l => l.t === 'li' && plain(l.s).length > 230).length;
  add(!long, long ? `${long} bullet${long > 1 ? 's run' : ' runs'} past two lines — tighten so the result is seen first` : 'Bullets are short enough to scan');
  const words = linesToText(lines, 'md').split(/\s+/).filter(Boolean).length;
  const pages = Math.max(1, Math.round((words / 480) * 2) / 2);
  const c = run.inputs.country || '';
  const max = /United States/.test(c) ? 2 : /Qatar|Emirates|Saudi|Bahrain|Kuwait|Oman|Australia|New Zealand|India|Pakistan/.test(c) ? 3 : 2;
  add(pages <= max, pages <= max ? `About ${pages} page${pages > 1 ? 's' : ''} — right for ${c || 'most markets'}` : `About ${pages} pages — recruiters in ${c} usually expect ${max} or fewer`);
  const nCv = norm(linesToText(lines, 'md'));
  const mustMiss = (run.keywords || []).filter(k => k.w === 3 && !kwHit(nCv, k)).map(k => k.term);
  if ((run.keywords || []).length) add(!mustMiss.length, mustMiss.length ? `${mustMiss.length} must-have keyword${mustMiss.length > 1 ? 's' : ''} missing: ${mustMiss.slice(0, 3).join(', ')}${mustMiss.length > 3 ? '…' : ''}` : 'Every must-have keyword appears');
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(run.docs.cv || '');
  add(!emoji, emoji ? 'Remove emoji and symbols — some ATSs garble them' : 'Plain text, no graphics, tables or emoji');
  return out;
}
function renderAtsCheck() {
  const run = state.run;
  const items = run && run.docs.cv ? atsChecks(run) : [];
  $('atsCheckCard').hidden = !items.length;
  const pass = items.filter(i => i.ok).length;
  $('atsCheckCt').textContent = items.length ? `${pass} of ${items.length} passed` : '';
  $('atsCheck').innerHTML = items.sort((a, b) => a.ok - b.ok).map(i => `<li class="${i.ok ? 'ok' : 'no'}">${esc(i.text)}</li>`).join('');
}

/* =====================================================================
   Offer & negotiation prep (adapted from career-ops' negotiation scripts)
   ===================================================================== */
$('offerEmpty').addEventListener('submit', async e => {
  e.preventDefault();
  commitEdit();
  const run = state.run; if (!run || state.busy || !run.docs.cv) return;
  state.abort = new AbortController();
  setBusy(true);
  $('offerEmpty').hidden = true;
  $('veil').hidden = false; $('veilText').textContent = 'Preparing your negotiation plan…';
  const i = run.inputs;
  try {
    const text = await streamTask({ task: 'offer', cv: run.docs.cv, jd: i.jd, offer: $('offerIn').value.trim(), target: $('targetIn').value.trim(), country: i.country, industry: i.industry, role: i.role, options: i.options }, null, state.abort.signal);
    const S = sections(text);
    if (S.ERROR != null && !S.OFFER) throw new Error(S.ERROR.split('\n')[0]);
    if (!S.OFFER) throw new Error('The AI reply was empty. Please try again.');
    run.docs.offer = run.original.offer = S.OFFER;
    saveRun(run);
    toast('Negotiation prep is ready. It includes estimates — check them against local salary data.');
  } catch (err) {
    if (err.name === 'AbortError') toast('Cancelled.'); else { toast(err.message, true, 7000); handleAuthError(err); }
  } finally { $('veil').hidden = true; setBusy(false); state.abort = null; renderPaper(); }
});

/* =====================================================================
   Story bank (STAR+R stories collected across interview kits)
   ===================================================================== */
function storiesList() { return store.get('stories', []); }
function renderStoryCount() { $('storyCount').textContent = storiesList().length; }
function mergeStories(arr, run) {
  if (!Array.isArray(arr)) return 0;
  const list = storiesList();
  const key = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const have = new Set(list.map(x => key(x.title)));
  const v = run.verdict || {}, o = run.inputs.options || {};
  let added = 0;
  arr.filter(x => x && x.title && x.action).forEach(x => {
    if (have.has(key(x.title))) return;
    have.add(key(x.title)); added++;
    list.unshift({ id: uid(), title: String(x.title), situation: String(x.situation || ''), task: String(x.task || ''), action: String(x.action || ''),
      result: String(x.result || ''), reflection: String(x.reflection || ''), skills: strArr(x.skills, 8),
      job: o.jobTitle || v.jobTitle || '', company: o.company || v.company || '', created: Date.now() });
  });
  let trimmed = list.slice(0, 80);
  while (trimmed.length && !store.set('stories', trimmed)) trimmed.pop();
  renderStoryCount();
  return added;
}
function storyText(x) {
  return `${x.title}\nSituation: ${x.situation}\nTask: ${x.task}\nAction: ${x.action}\nResult: ${x.result}\nReflection: ${x.reflection}${x.skills.length ? '\nProves: ' + x.skills.join(', ') : ''}`;
}
function renderStories() {
  const q = ($('sSearch').value || '').trim().toLowerCase();
  const all = storiesList();
  const list = q ? all.filter(x => storyText(x).toLowerCase().includes(q)) : all;
  if (!all.length) {
    $('storyList').innerHTML = `<div class="empty"><div class="dic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6"/></svg></div>
      <h3>No stories yet</h3><p>Build an interview kit for any application and Ascend will save 4–6 STAR+R stories from your real experience here, ready to reuse.</p></div>`;
    return;
  }
  if (!list.length) { $('storyList').innerHTML = '<p class="note" style="text-align:center;padding:30px">No stories match.</p>'; return; }
  $('storyList').innerHTML = list.map(x => `<article class="story" data-id="${x.id}">
    <header><h3>${esc(x.title)}</h3><span class="hint">${esc([x.job, x.company].filter(Boolean).join(' · '))}</span></header>
    <dl>
      <dt>Situation</dt><dd>${esc(x.situation)}</dd><dt>Task</dt><dd>${esc(x.task)}</dd>
      <dt>Action</dt><dd>${esc(x.action)}</dd><dt>Result</dt><dd>${esc(x.result)}</dd>
      <dt>Reflection</dt><dd>${esc(x.reflection)}</dd>
    </dl>
    <footer><div class="chips">${x.skills.map(k => `<span class="chip in">${esc(k)}</span>`).join('')}</div>
      <span class="sp"></span><button class="ghost sm" data-copy>Copy</button><button class="ghost sm danger" data-sdel>Delete</button></footer>
  </article>`).join('');
}
$('storyList').addEventListener('click', async e => {
  const card = e.target.closest('.story'); if (!card) return;
  const x = storiesList().find(s => s.id === card.dataset.id); if (!x) return;
  if (e.target.closest('[data-copy]')) { try { await navigator.clipboard.writeText(storyText(x)); toast('Story copied.'); } catch (_) {} }
  if (e.target.closest('[data-sdel]')) {
    const list = storiesList().filter(s => s.id !== x.id); store.set('stories', list); renderStories(); renderStoryCount();
    toast('Story deleted.', false, 7000, { label: 'Undo', fn: () => { store.set('stories', [x].concat(storiesList())); renderStories(); renderStoryCount(); } });
  }
});
$('sSearch').addEventListener('input', debounce(renderStories, 200));
qsa('.subtabs button').forEach(b => b.addEventListener('click', () => {
  qsa('.subtabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
  $('sub-apps').hidden = b.dataset.sub !== 'apps';
  $('sub-stories').hidden = b.dataset.sub !== 'stories';
  if (b.dataset.sub === 'stories') renderStories();
}));

/* =====================================================================
   Save a job for later (career-ops "capture")
   ===================================================================== */
$('captureBtn').addEventListener('click', () => {
  $('capCountry').innerHTML = $('country').innerHTML;
  $('capCountry').value = $('country').value;
  ['capUrl', 'capTitle', 'capCo', 'capJd'].forEach(id => $(id).value = '');
  $('capNote').hidden = true;
  $('capDlg').showModal();
});
$('capLinkForm').addEventListener('submit', async e => {
  e.preventDefault();
  const url = $('capUrl').value.trim(); if (!url) return;
  const btn = $('capFetch'); btn.disabled = true; btn.textContent = 'Reading…';
  try {
    const j = await fetchJob(url);
    $('capJd').value = j.jd || ''; $('capTitle').value = j.title || ''; $('capCo').value = j.company || '';
    if (j.country) setCountry(j.country, $('capCountry'));
    $('capUrl').value = j.url || url;
    showJobNote($('capNote'), j);
  } catch (err) { $('capNote').className = 'jdnote warn'; $('capNote').textContent = err.message; $('capNote').hidden = false; }
  finally { btn.disabled = false; btn.textContent = 'Import'; }
});
$('capSave').addEventListener('click', () => {
  const jd = $('capJd').value.trim(), title = $('capTitle').value.trim(), co = $('capCo').value.trim();
  if (!jd && !$('capUrl').value.trim()) { toast('Add a link or paste the job description.', true); return; }
  const run = {
    id: uid(), created: Date.now(), updated: Date.now(), captured: true, status: 'saved', appliedAt: '', followUp: '', notes: '',
    inputs: { jd, url: $('capUrl').value.trim(), country: $('capCountry').value, industry: '', role: '',
      options: { company: co, jobTitle: title, manager: '', length: 'auto', seniority: 'auto', tone: 'confident', language: 'English' } },
    verdict: { jobTitle: title, company: co }, keywords: [], docs: {}, original: {}
  };
  saveRun(run, { current: false });
  $('capDlg').close();
  renderRuns();
  toast('Saved to Applications. Press “Tailor CV” on it when you’re ready.');
});

/* Installable app (not inside the native apps, which have their own shell) */
if ('serviceWorker' in navigator && !isNative() && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* =====================================================================
   Sample (fictional candidate and employer)
   ===================================================================== */
const SAMPLE_CV = `LAYLA HADDAD
Doha, Qatar | +974 5555 0142 | layla.haddad@example.com | linkedin.com/in/layla-haddad-example

PROFILE
Hard-working compliance professional with experience in AML and KYC at a commercial bank. Team player with good communication skills, looking for a new challenge in a growing organisation.

EXPERIENCE
Senior AML Analyst — Gulf Crescent Bank, Doha | Mar 2020 – Present
- Responsible for reviewing transaction monitoring alerts generated by Actimize
- Reviewed around 1,200 alerts a month and escalated suspicious cases
- Prepared STRs for submission to the FIU through goAML (45 filed in 2023)
- Did enhanced due diligence on high-risk customers including PEPs
- Helped update the AML policy after the 2022 QCB inspection
- Trained new joiners on alert handling

KYC Analyst — Pearl Coast Finance, Doha | Jun 2017 – Feb 2020
- Onboarded corporate and retail clients and performed CDD checks
- Screened customers against sanctions lists using World-Check
- Periodic reviews of customer files, cleared a backlog of 900 overdue reviews in 6 months

Customer Service Officer — Pearl Coast Finance | Aug 2015 – May 2017
- Handled customer queries and account opening

EDUCATION
BSc Finance — Qatar University, 2015

CERTIFICATIONS
CAMS — ACAMS, 2019
ICA Certificate in Compliance, 2021

LANGUAGES
Arabic (native), English (fluent)`;
const SAMPLE_JD = `AML Compliance Manager — Financial Crime Compliance
Northbridge Bank, Toronto (hybrid)

About the role
Northbridge Bank is looking for an AML Compliance Manager to lead a team of investigators and strengthen our transaction monitoring and sanctions programme. You will report to the Chief Anti-Money Laundering Officer.

What you'll do
- Lead and coach a team of 6 AML investigators handling escalated transaction monitoring alerts
- Own the quality of Suspicious Transaction Reports (STRs) filed with FINTRAC
- Oversee enhanced due diligence (EDD) for high-risk clients, including politically exposed persons (PEPs)
- Tune transaction monitoring scenarios and thresholds with the analytics team to reduce false positives
- Support regulatory examinations by FINTRAC and OSFI and remediate findings
- Maintain AML policies and procedures in line with the PCMLTFA
- Deliver AML and sanctions training across the first line

What you bring
- 7+ years in AML / financial crime compliance in a bank
- Hands-on experience with transaction monitoring systems such as Actimize
- Strong knowledge of KYC/CDD, sanctions screening and risk-based approach
- People leadership or team-lead experience
- CAMS certification required; CAMS-Audit or CFE an asset
- Excellent written communication and stakeholder management
- Bilingual English/French an asset`;
$('sampleBtn').addEventListener('click', () => {
  setCv({ kind: 'text', text: SAMPLE_CV, name: 'Sample CV — Layla Haddad (fictional)', sub: wordsOf(SAMPLE_CV) + ' words', ic: 'TXT' });
  setCvMode('upload');
  applyInputs({ jd: SAMPLE_JD, country: 'Canada', industry: 'Banking & Financial Services', role: 'Compliance (AML / CFT)', options: { company: 'Northbridge Bank', jobTitle: 'AML Compliance Manager' } });
  store.set('inputs', inputs()); updateStepper();
  $('cvCard').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  toast('Sample loaded. Press “Screen and rebuild my CV” to see the result.');
});
$('country').addEventListener('change', updateStepper);

/* =====================================================================
   Start-up
   ===================================================================== */
(function init() {
  applyInputs(store.get('inputs', null));
  const cv = store.get('cv', null);
  if (cv && cv.text) state.cv = cv;
  renderCv();
  renderSavedCount();
  const cur = store.get('current', null);
  const r = cur && runsList().find(x => x.id === cur && !x.captured);
  if (r) {
    state.run = r; r.original = r.original || Object.assign({}, r.docs);
    $('results').hidden = false;
    renderVerdict(); renderFit(); renderScore(); renderPaper();
  }
  updateStepper();
  checkServer();
  renderStoryCount();
  setTheme(document.documentElement.dataset.theme || 'light', false);
  const h = (location.hash || '').slice(1);
  if (MODES.includes(h) && h !== 'studio') setMode(h, { scroll: false });
})();
