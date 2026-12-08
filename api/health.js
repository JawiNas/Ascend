/* ============================================================
   ASCEND — GET /api/health
   Tells the page how this server is set up (so it can hide the
   API-key box). With ?check=1 it also makes a tiny live call to
   confirm the key, model and settings work end to end.
   ============================================================ */
const L = require('./_lib');

module.exports = async (req, res) => {
  if (L.cors(req, res)) return;
  const info = {
    ok: true,
    serverKey: !!(process.env.ANTHROPIC_API_KEY || '').trim(),
    needsCode: !!(process.env.ACCESS_CODE || '').trim(),
    model: L.MODEL
  };
  const url = new URL(req.url, 'http://x');
  if (url.searchParams.get('check') !== '1') return L.sendJson(res, 200, info);

  if (!L.accessOk(req)) return L.fail(res, 401, 'access', 'Access code required.');
  const auth = L.getKey(req);
  if (!auth) return L.sendJson(res, 200, { ...info, live: false, message: 'No API key configured.' });
  if (L.rateLimited('check', L.clientIp(req), 6, 60 * 60 * 1000)) {
    return L.fail(res, 429, 'rate', 'Too many checks — try again later.');
  }
  const task = {
    system: 'Reply with the single word OK.',
    messages: [{ role: 'user', content: 'Connection check.' }],
    max_tokens: 400,
    effort: 'low'
  };
  try {
    const r = await L.callAnthropic({ key: auth.key, task, stream: false });
    let raw = null;
    try { raw = await r.json(); } catch (_) {}
    if (!r.ok) {
      return L.sendJson(res, 200, { ...info, live: false, upstreamStatus: r.status, message: L.friendlyUpstream(r.status, raw, auth.source) });
    }
    return L.sendJson(res, 200, { ...info, live: true, upstreamStatus: r.status, stop: raw && raw.stop_reason });
  } catch (e) {
    return L.sendJson(res, 200, { ...info, live: false, message: 'Could not reach the AI service.' });
  }
};
