/* ============================================================
   ASCEND — POST /api/job   { url }
   Reads a job posting from its link and returns clean text.
   Order of preference:
     1. Greenhouse / Lever public job APIs (exact, structured)
     2. schema.org JobPosting data embedded in the page (most ATSs
        and job boards publish this for Google Jobs)
     3. The page's visible text
   Also reports signs that the posting is closed or expired.
   Only public http(s) addresses are fetched (no private networks).
   ============================================================ */
const dns = require('dns').promises;
const net = require('net');
const L = require('./_lib');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MAX_BYTES = 3 * 1024 * 1024;

const ISO = {
  QA: 'Qatar', AE: 'United Arab Emirates', SA: 'Saudi Arabia', BH: 'Bahrain', KW: 'Kuwait', OM: 'Oman', JO: 'Jordan', EG: 'Egypt',
  CA: 'Canada', US: 'United States', MX: 'Mexico', GB: 'United Kingdom', UK: 'United Kingdom', IE: 'Ireland', DE: 'Germany',
  AT: 'Austria', CH: 'Switzerland', NL: 'Netherlands', BE: 'Belgium', FR: 'France', ES: 'Spain', PT: 'Portugal', IT: 'Italy',
  SE: 'Sweden', NO: 'Norway', DK: 'Denmark', FI: 'Finland', LU: 'Luxembourg', PL: 'Poland', SG: 'Singapore', HK: 'Hong Kong',
  IN: 'India', PK: 'Pakistan', MY: 'Malaysia', JP: 'Japan', AU: 'Australia', NZ: 'New Zealand', ZA: 'South Africa',
  NG: 'Nigeria', KE: 'Kenya', BR: 'Brazil'
};
const NAMES = Object.values(ISO);
const ALIASES = { 'usa': 'United States', 'united states of america': 'United States', 'uae': 'United Arab Emirates', 'ksa': 'Saudi Arabia', 'england': 'United Kingdom', 'great britain': 'United Kingdom', 'britain': 'United Kingdom' };
function countryOf(v) {
  if (!v) return '';
  if (typeof v === 'object') v = v.name || v.addressCountry || '';
  v = String(v).trim();
  if (ISO[v.toUpperCase()]) return ISO[v.toUpperCase()];
  const low = v.toLowerCase();
  if (ALIASES[low]) return ALIASES[low];
  return NAMES.find(n => n.toLowerCase() === low) || '';
}
function countryFromText(s) {
  const low = ' ' + String(s || '').toLowerCase() + ' ';
  const hit = NAMES.find(n => low.includes(' ' + n.toLowerCase()));
  if (hit) return hit;
  for (const [a, n] of Object.entries(ALIASES)) if (low.includes(' ' + a + ' ') || low.includes(' ' + a + ',')) return n;
  const cities = { doha: 'Qatar', dubai: 'United Arab Emirates', 'abu dhabi': 'United Arab Emirates', riyadh: 'Saudi Arabia', jeddah: 'Saudi Arabia', toronto: 'Canada', montreal: 'Canada', vancouver: 'Canada', london: 'United Kingdom', 'new york': 'United States', singapore: 'Singapore', dublin: 'Ireland', manama: 'Bahrain' };
  for (const [c, n] of Object.entries(cities)) if (low.includes(c)) return n;
  return '';
}

/* ---------- safety: only public addresses ---------- */
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') ||
    (v.startsWith('::ffff:') && privateIp(v.slice(7)));
}
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new UserErr('Only http and https links can be read.');
  if (u.username || u.password) throw new UserErr('Links with passwords can’t be read.');
  if (u.port && !['80', '443'].includes(u.port)) throw new UserErr('That link uses an unusual port and can’t be read.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new UserErr('That address isn’t a public website.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => { throw new UserErr('That website couldn’t be found. Check the link.'); });
  if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new UserErr('That address isn’t a public website.');
}
class UserErr extends Error {}

async function get(url, accept) {
  let u = new URL(url); const start = u.href; let hops = 0;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(u);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12000);
    let r;
    try {
      r = await fetch(u.href, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': UA, accept: accept || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en;q=0.9' } });
    } catch (e) {
      clearTimeout(timer);
      throw new UserErr(ac.signal.aborted ? 'That website took too long to answer.' : 'That website couldn’t be reached.');
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      clearTimeout(timer);
      u = new URL(r.headers.get('location'), u); hops++;
      continue;
    }
    const reader = r.body && r.body.getReader();
    const chunks = []; let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_BYTES) { ac.abort(); break; }
        chunks.push(value);
      }
    }
    clearTimeout(timer);
    const body = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
    return { status: r.status, url: u.href, body, type: r.headers.get('content-type') || '', redirected: hops > 0 && u.href !== start };
  }
  throw new UserErr('That link redirects too many times.');
}

/* ---------- HTML → text ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', bull: '•', hellip: '…', middot: '·' };
function decode(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
    return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m;
  });
}
function htmlToText(html) {
  let s = String(html || '');
  s = s.replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<li[^>]*>/gi, '\n- ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|section|article|h[1-6]|ul|ol|li|tr|header|footer|blockquote)>/gi, '\n');
  s = s.replace(/<(h[1-6])[^>]*>/gi, '\n\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decode(s);
  return s.split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim()).filter((l, i, a) => l || (a[i - 1] && a[i - 1].trim()))
    .join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n\n(?=- )/g, '\n').trim();
}

/* ---------- extractors ---------- */
function findJobPosting(html) {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data;
    try { data = JSON.parse(m[1].trim()); } catch (_) { try { data = JSON.parse(decode(m[1].trim())); } catch (__) { continue; } }
    const stack = [data];
    while (stack.length) {
      const d = stack.pop();
      if (!d || typeof d !== 'object') continue;
      if (Array.isArray(d)) { stack.push(...d); continue; }
      const t = d['@type'];
      if (t === 'JobPosting' || (Array.isArray(t) && t.includes('JobPosting'))) return d;
      if (d['@graph']) stack.push(d['@graph']);
    }
  }
  return null;
}
function fromJsonLd(jp) {
  const org = jp.hiringOrganization && (jp.hiringOrganization.name || jp.hiringOrganization);
  const locs = [].concat(jp.jobLocation || []);
  const addr = locs.map(l => l && l.address).filter(Boolean)[0] || {};
  const country = countryOf(addr.addressCountry) || countryOf((jp.applicantLocationRequirements || {}).name);
  const location = [addr.addressLocality, addr.addressRegion, typeof addr.addressCountry === 'string' ? addr.addressCountry : ''].filter(Boolean).join(', ');
  return {
    title: decode(String(jp.title || '')).trim(),
    company: typeof org === 'string' ? decode(org).trim() : '',
    country, location,
    jd: htmlToText(decode(String(jp.description || ''))),
    validThrough: jp.validThrough || '',
    remote: jp.jobLocationType === 'TELECOMMUTE'
  };
}
async function greenhouse(u) {
  const m = u.hostname.match(/(^|\.)greenhouse\.io$/) && u.pathname.match(/^\/(?:embed\/job_app\?for=)?([^/]+)\/jobs\/(\d+)/);
  const forParam = u.searchParams.get('for'), tok = u.searchParams.get('token');
  const board = m ? m[1] : forParam, id = m ? m[2] : tok;
  if (!board || !id) return null;
  const r = await get(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${encodeURIComponent(id)}`, 'application/json');
  if (r.status === 404) return null; // board name may differ from the link; read the page instead
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body);
  const loc = (j.location && j.location.name) || '';
  return { title: j.title || '', company: j.company_name || '', location: loc, country: countryFromText(loc), jd: htmlToText(decode(j.content || '')), source: 'Greenhouse' };
}
async function lever(u) {
  const m = u.hostname === 'jobs.lever.co' && u.pathname.match(/^\/([^/]+)\/([0-9a-f-]{36})/i);
  if (!m) return null;
  const r = await get(`https://api.lever.co/v0/postings/${encodeURIComponent(m[1])}/${m[2]}`, 'application/json');
  if (r.status === 404) return null;
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body);
  const parts = [j.descriptionPlain || htmlToText(j.description || '')];
  (j.lists || []).forEach(l => parts.push('\n' + htmlToText(l.text || '') + '\n' + htmlToText(l.content || '')));
  if (j.additionalPlain) parts.push('\n' + j.additionalPlain);
  const loc = (j.categories && j.categories.location) || '';
  return { title: j.text || '', company: m[1].replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), location: loc, country: countryOf(j.country) || countryFromText(loc), jd: parts.join('\n').trim(), source: 'Lever' };
}

async function workable(u) {
  if (!/(^|\.)workable\.com$/.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/([^/]+)\/(?:jobs\/view|j)\/([A-Za-z0-9]+)/);
  if (!m) return null;
  const r = await get(`https://apply.workable.com/api/v2/accounts/${encodeURIComponent(m[1])}/jobs/${encodeURIComponent(m[2])}`, 'application/json');
  if (r.status === 404) return { closed: true, jd: '', notes: ['Workable says this job no longer exists — it has probably been filled or taken down.'] };
  if (r.status !== 200) return null;
  const j = JSON.parse(r.body);
  const loc = j.location || {};
  const parts = [htmlToText(j.description || '')];
  if (j.requirements) parts.push('\nRequirements\n' + htmlToText(j.requirements));
  if (j.benefits) parts.push('\nBenefits\n' + htmlToText(j.benefits));
  return {
    title: j.title || '', company: '', location: [loc.city, loc.region, loc.country].filter(Boolean).join(', '),
    country: countryOf(loc.countryCode) || countryOf(loc.country), jd: parts.join('\n').trim(), source: 'Workable',
    remote: !!j.remote, closed: j.state && j.state !== 'published'
  };
}

const CLOSED = /no longer accepting applications|this job (?:has )?expired|job (?:posting )?(?:is )?no longer available|position has been filled|this (?:job|position|vacancy) (?:is|has been) closed|applications? (?:are |is )?(?:now )?closed|vacancy has expired|role has been filled/i;

module.exports = async (req, res) => {
  if (L.cors(req, res)) return;
  if (req.method !== 'POST' && req.method !== 'GET') return L.fail(res, 405, 'method', 'Use POST.');
  if (L.rateLimited('job', L.clientIp(req), 40, 60 * 60 * 1000)) return L.fail(res, 429, 'rate', 'Too many links read in the last hour. Paste the job text instead.');
  let raw = String((req.body && req.body.url) || new URL(req.url, 'http://x').searchParams.get('url') || '').trim();
  if (!raw) return L.fail(res, 400, 'input', 'Paste the link to the job posting.');
  if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  let u;
  try { u = new URL(raw); } catch (_) { return L.fail(res, 400, 'input', 'That doesn’t look like a web link.'); }
  if (raw.length > 2000) return L.fail(res, 400, 'input', 'That link is too long.');

  const notes = [];
  try {
    let out = null;
    try { out = (await greenhouse(u)) || (await lever(u)) || (await workable(u)); } catch (e) { if (e instanceof UserErr) throw e; out = null; }

    if (!out) {
      const r = await get(u.href);
      const host = new URL(r.url).hostname;
      if (/linkedin\.com$/.test(host) && (r.status === 999 || r.status === 429 || /authwall|login/i.test(r.url))) {
        throw new UserErr('LinkedIn blocks automatic reading. Open the posting, select the whole description, copy it, and paste it into the job box.');
      }
      const lastSeg = (u.pathname.split('/').filter(Boolean).pop() || '').toLowerCase();
      const wentElsewhere = r.redirected && lastSeg.length > 3 && !r.url.toLowerCase().includes(lastSeg);
      if (r.status === 404 || r.status === 410 || /[?&]error=true/.test(r.url)) {
        out = { closed: true, jd: '', notes: ['The link returns “page not found” — the posting has probably been taken down.'] };
      } else if (wentElsewhere && !findJobPosting(r.body)) {
        out = { closed: true, jd: '', notes: ['The link now redirects to a general careers page instead of the job — the posting has probably closed.'] };
      } else if (r.status >= 400) {
        throw new UserErr(`That website refused the request (error ${r.status}). Copy the job description from the page and paste it instead.`);
      } else if (/json/.test(r.type)) {
        throw new UserErr('That link points to data, not a job page. Use the link you’d open in a browser.');
      } else {
        const jp = findJobPosting(r.body);
        if (jp) { out = fromJsonLd(jp); out.source = 'structured job data'; }
        else {
          const main = (r.body.match(/<main[\s\S]*?<\/main>/i) || r.body.match(/<article[\s\S]*?<\/article>/i) || [r.body])[0];
          const titleTag = (r.body.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || r.body.match(/<title[^>]*>([^<]+)/i) || [])[1] || '';
          const site = (r.body.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i) || [])[1] || '';
          const jd = htmlToText(main);
          out = { title: decode(titleTag).split(/\s[|–-]\s/)[0].trim(), company: decode(site).trim(), country: countryFromText(jd.slice(0, 1500)), location: '', jd, source: 'page text' };
          notes.push('This page has no structured job data, so Ascend read its visible text. Check the job box and delete anything that isn’t part of the advert.');
        }
        if (CLOSED.test(r.body.replace(/<[^>]+>/g, ' ').slice(0, 400000))) out.closed = true;
      }
    }

    if (!out.country && out.location) out.country = countryFromText(out.location);
    if (out.validThrough) {
      const t = Date.parse(out.validThrough);
      if (Number.isFinite(t) && t < Date.now()) { out.closed = true; notes.push('The posting’s closing date (' + String(out.validThrough).slice(0, 10) + ') has passed.'); }
    }
    if (out.closed && !(out.notes || []).length && !notes.some(n => /clos|passed|filled/.test(n))) notes.push('The page says this job is closed or no longer accepting applications.');
    const jd = String(out.jd || '').slice(0, 40000);
    if (!out.closed && jd.length < 200) {
      throw new UserErr('Ascend couldn’t find the job description on that page (it may load only after sign-in). Copy the description from the page and paste it instead.');
    }
    return L.sendJson(res, 200, {
      ok: true, url: u.href, title: (out.title || '').slice(0, 160), company: (out.company || '').slice(0, 120),
      country: out.country || '', location: (out.location || '').slice(0, 160), remote: !!out.remote,
      jd, closed: !!out.closed, source: out.source || '', notes: (out.notes || []).concat(notes)
    });
  } catch (e) {
    if (e instanceof UserErr) return L.fail(res, 422, 'fetch', e.message);
    console.error('[ascend] job fetch', e && e.message);
    return L.fail(res, 502, 'fetch', 'Ascend couldn’t read that link. Copy the job description from the page and paste it instead.');
  }
};

module.exports._t = { findJobPosting, fromJsonLd, htmlToText, countryOf, countryFromText, privateIp, CLOSED };
