/* ============================================================
   ASCEND — /api/generate  (Vercel serverless function)
   Proxies AI calls so your Anthropic API key never reaches
   visitors' browsers. Key comes from the ANTHROPIC_API_KEY
   environment variable set in the Vercel dashboard.
   ============================================================ */

/* Light rate limit. Serverless instances are short-lived, so this
   is per-instance (best-effort) — it still blunts abuse bursts. */
const WINDOW_MS = 60 * 60 * 1000;   // 1 hour
const MAX_PER_WINDOW = 15;          // generations per IP per hour
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) { hits.set(ip, list); return true; }
  list.push(now); hits.set(ip, list); return false;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: { message: 'POST only' } });
  }
  const API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!API_KEY) {
    return res.status(500).json({ error: { message: 'Server is missing ANTHROPIC_API_KEY — set it in Vercel → Project → Settings → Environment Variables, then redeploy.' } });
  }
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) {
    return res.status(429).json({ error: { message: 'Rate limit reached — try again in a while.' } });
  }
  try {
    // Only pass through what we expect; everything else is pinned server-side.
    const body = {
      model: 'claude-sonnet-4-6',
      max_tokens: Math.min(4096, Number(req.body?.max_tokens) || 4096),
      messages: req.body?.messages
    };
    if (!Array.isArray(body.messages) || !body.messages.length) {
      return res.status(400).json({ error: { message: 'Bad request: messages missing.' } });
    }
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    });
    const data = await r.json();
    return res.status(r.status).json(data);
  } catch (err) {
    console.error('[ASCEND] proxy error:', err.message);
    return res.status(502).json({ error: { message: 'Upstream AI service unreachable — try again.' } });
  }
};
