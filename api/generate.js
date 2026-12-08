/* ============================================================
   ASCEND — POST /api/generate
   Builds the prompt server-side, calls Claude with streaming and
   relays only the answer text to the browser as it is written.

   Stream protocol (text/plain): the model's text, plus
     @@@PING@@@        keep-alive while the model is thinking (ignored)
     @@@ERROR@@@msg    something went wrong mid-stream
     @@@TRUNCATED@@@   the answer hit the length limit
   ============================================================ */
const L = require('./_lib');
const { buildTask, BadInput } = require('./_prompts');

module.exports = async (req, res) => {
  if (L.cors(req, res)) return;
  if (req.method !== 'POST') return L.fail(res, 405, 'method', 'Use POST.');
  if (!L.accessOk(req)) return L.fail(res, 401, 'access', 'This Ascend site needs an access code. Enter it in Settings.');

  const auth = L.getKey(req);
  if (!auth) return L.fail(res, 401, 'nokey', 'No AI key is configured. Add ANTHROPIC_API_KEY in Vercel, or paste your own key in Settings.');

  const ip = L.clientIp(req);
  if (auth.source === 'server' && L.rateLimited('gen', ip, 25, 60 * 60 * 1000)) {
    return L.fail(res, 429, 'rate', 'You’ve reached the hourly limit for this site. Please try again later.');
  }

  let task;
  try {
    task = buildTask(req.body);
  } catch (e) {
    if (e instanceof BadInput) return L.fail(res, 400, 'input', e.message);
    console.error('[ascend] build error', e);
    return L.fail(res, 400, 'input', 'The request could not be read.');
  }

  /* Stop paying for tokens if the visitor closes the tab or presses Cancel. */
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableFinished) ac.abort(); });

  let upstream;
  try {
    upstream = await L.callAnthropic({ key: auth.key, task, stream: true, signal: ac.signal });
  } catch (e) {
    if (ac.signal.aborted) return;
    console.error('[ascend] upstream unreachable', e && e.message);
    return L.fail(res, 502, 'upstream', 'The AI service could not be reached. Please try again.');
  }
  if (!upstream.ok) {
    let raw = null;
    try { raw = await upstream.json(); } catch (_) {}
    console.error('[ascend] upstream error', upstream.status, raw && raw.error && raw.error.message);
    return L.fail(res, upstream.status === 401 || upstream.status === 403 ? 502 : upstream.status,
      'upstream', L.friendlyUpstream(upstream.status, raw, auth.source));
  }

  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let lastWrite = Date.now();
  const write = s => { if (!res.writableEnded) { res.write(s); lastWrite = Date.now(); } };
  const ping = setInterval(() => { if (Date.now() - lastWrite > 7000) write('@@@PING@@@'); }, 2500);

  let stopReason = null;
  const handleEvent = block => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let ev;
      try { ev = JSON.parse(data); } catch (_) { continue; }
      if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
        write(ev.delta.text);
      } else if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason) {
        stopReason = ev.delta.stop_reason;
      } else if (ev.type === 'error') {
        const m = (ev.error && ev.error.message) || 'The AI stream was interrupted.';
        write('\n@@@ERROR@@@' + (/overload/i.test(m) ? 'The AI service is busy right now. Please try again in a moment.' : m));
      }
    }
  };

  try {
    const reader = upstream.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        handleEvent(buf.slice(0, i));
        buf = buf.slice(i + 2);
      }
    }
    if (buf.trim()) handleEvent(buf);
    if (stopReason === 'max_tokens') write('\n@@@TRUNCATED@@@');
    if (stopReason === 'refusal') write('\n@@@ERROR@@@The AI declined to process this request. Check that the CV and job description are genuine and try again.');
  } catch (e) {
    if (!ac.signal.aborted) {
      console.error('[ascend] stream error', e && e.message);
      write('\n@@@ERROR@@@The connection to the AI service dropped. Please try again.');
    }
  } finally {
    clearInterval(ping);
    if (!res.writableEnded) res.end();
  }
};
