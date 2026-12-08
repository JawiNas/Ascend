/* ============================================================
   ASCEND — shared server helpers (files starting with "_" are
   not deployed as endpoints by Vercel).
   ============================================================ */
const crypto = require('crypto');

const MODEL = process.env.ASCEND_MODEL || 'claude-sonnet-5-5';
const API_BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
const API_VERSION = '2023-06-01';

/* ---- best-effort per-IP rate limiting (per warm instance) ---- */
const buckets = new Map();
function rateLimited(bucket, ip, max, windowMs) {
  const key = bucket + ':' + ip;
  const now = Date.now();
  const list = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { buckets.set(key, list); return true; }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 5000) buckets.clear(); // keep memory bounded
  return false;
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    (req.socket && req.socket.remoteAddress) || 'unknown';
}

/* Server key first; otherwise a key the visitor pasted in Settings. */
function getKey(req) {
  const server = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (server) return { key: server, source: 'server' };
  const user = String(req.headers['x-user-key'] || '').trim();
  if (user) return { key: user, source: 'user' };
  return null;
}

/* Optional access code (set ACCESS_CODE in Vercel to require it). */
function accessOk(req) {
  const code = (process.env.ACCESS_CODE || '').trim();
  if (!code) return true;
  const given = String(req.headers['x-access-code'] || '').trim();
  const a = crypto.createHash('sha256').update(code).digest();
  const b = crypto.createHash('sha256').update(given).digest();
  return crypto.timingSafeEqual(a, b);
}

/* The Android/iOS apps run the page from a local origin and call this
   server across origins. Only those app origins are allowed. Returns
   true when it has answered a preflight request. */
const APP_ORIGINS = ['capacitor://localhost', 'ionic://localhost', 'https://localhost', 'http://localhost'];
function cors(req, res) {
  const o = String(req.headers.origin || '');
  if (APP_ORIGINS.includes(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-user-key, x-access-code');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return true; }
  return false;
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
function fail(res, status, code, message) {
  sendJson(res, status, { error: { code, message } });
}

/* Translate upstream API errors into plain English for the page. */
function friendlyUpstream(status, raw, keySource) {
  const msg = (raw && raw.error && raw.error.message) || '';
  if (status === 401 || status === 403) {
    return keySource === 'user'
      ? 'That API key was rejected by Anthropic. Check it in Settings.'
      : 'The site’s Anthropic API key was rejected. The owner needs to update ANTHROPIC_API_KEY in Vercel.';
  }
  if (status === 402 || /credit|billing|balance/i.test(msg)) {
    return 'The Anthropic account behind this site is out of credit. Top up at console.anthropic.com → Billing.';
  }
  if (status === 429) return 'The AI service is rate-limiting requests right now. Wait a minute and try again.';
  if (status === 529 || status >= 500) return 'The AI service is busy right now. Please try again in a moment.';
  if (status === 413) return 'That CV file is too large to send. Try a smaller file or paste the text instead.';
  return msg ? 'AI request failed: ' + msg : 'AI request failed (HTTP ' + status + ').';
}

/* Build a Messages API request body. */
function buildBody(task, stream) {
  const body = {
    model: MODEL,
    max_tokens: task.max_tokens,
    system: task.system,
    messages: task.messages
  };
  if (task.effort) body.output_config = { effort: task.effort };
  if (stream) body.stream = true;
  return body;
}

/* Call Anthropic. Retries once on overload/5xx, and once without
   output_config if the API rejects that field. Returns the fetch Response. */
async function callAnthropic({ key, task, stream, signal }) {
  let body = buildBody(task, stream);
  for (let attempt = 0; attempt < 3; attempt++) {
    const resp = await fetch(API_BASE + '/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION
      },
      body: JSON.stringify(body),
      signal
    });
    if (resp.ok) return resp;
    if (resp.status === 400 && body.output_config) {
      const text = await resp.clone().text();
      if (/output_config|effort/i.test(text)) { delete body.output_config; continue; }
    }
    if ((resp.status === 529 || resp.status >= 500) && attempt === 0) {
      await new Promise(r => setTimeout(r, 1500));
      continue;
    }
    return resp;
  }
}

module.exports = {
  MODEL, rateLimited, clientIp, getKey, accessOk, sendJson, fail, cors,
  friendlyUpstream, callAnthropic, buildBody
};
