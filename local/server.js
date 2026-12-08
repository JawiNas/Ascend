/* ============================================================
   ASCEND — local server (Windows / Mac / Linux)
   Runs the whole app on this computer: the website plus the same
   /api endpoints the hosted version uses. No installs beyond
   Node.js 18 or newer.

   Your Anthropic API key goes in a file called ".env" next to this
   file:   ANTHROPIC_API_KEY=sk-ant-...
   (or leave it out and paste the key in the app's Settings).
   ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

/* In the download, public/ and api/ sit next to this file; in the repo they are one level up. */
const ROOT = fs.existsSync(path.join(__dirname, 'public')) ? __dirname : path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const API_DIR = path.join(ROOT, 'api');

/* ---- read .env (KEY=value lines) ---- */
for (const f of ['.env', 'ascend.env']) {
  const p = path.join(__dirname, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const [major] = process.versions.node.split('.').map(Number);
if (major < 18) {
  console.error(`\n  Ascend needs Node.js 18 or newer (you have ${process.versions.node}).\n  Download the LTS version from https://nodejs.org and run this again.\n`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2'
};

const handlers = {};
function handler(name) {
  if (!/^[a-z]+$/.test(name)) return null;
  const file = path.join(API_DIR, name + '.js');
  if (!fs.existsSync(file)) return null;
  return handlers[name] || (handlers[name] = require(file));
}

const server = http.createServer((req, res) => {
  let u;
  try { u = new URL(req.url, 'http://localhost'); } catch (_) { res.statusCode = 400; return res.end(); }

  if (u.pathname.startsWith('/api/')) {
    const fn = handler(u.pathname.slice(5));
    if (!fn) { res.statusCode = 404; return res.end('Not found'); }
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 30 * 1024 * 1024) { res.statusCode = 413; res.end(); req.destroy(); } else chunks.push(c); });
    req.on('end', async () => {
      if (res.writableEnded) return;
      try { req.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch (_) { req.body = {}; }
      try { await fn(req, res); }
      catch (e) { console.error(e); if (!res.headersSent) { res.statusCode = 500; res.end('Server error'); } }
    });
    return;
  }

  let rel = decodeURIComponent(u.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(data);
  });
});

let port = Number(process.env.PORT) || 4321;
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && port < 4340) { port++; server.listen(port, '127.0.0.1'); return; }
  console.error(e); process.exit(1);
});
server.on('listening', () => {
  const url = `http://localhost:${port}`;
  const key = (process.env.ANTHROPIC_API_KEY || '').trim();
  const box = ['Ascend is running at ' + url, 'Keep this window open while you use it.', 'Close it (or press Ctrl+C) to stop Ascend.'];
  const w = Math.max(...box.map(l => l.length)) + 4;
  console.log('\n  ┌' + '─'.repeat(w) + '┐');
  box.forEach(l => console.log('  │  ' + l.padEnd(w - 2) + '│'));
  console.log('  └' + '─'.repeat(w) + '┘');
  console.log(key ? '\n  AI key: found in .env\n' : '\n  AI key: not set — paste your key in the app under Settings (gear icon).\n');
  if (!process.env.NO_BROWSER) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd, () => {});
  }
});
server.listen(port, '127.0.0.1');
