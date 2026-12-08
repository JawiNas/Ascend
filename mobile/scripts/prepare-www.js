/* Copies the website (../public) into www/ for the phone apps and points
   the app's AI calls at the hosted Ascend server.
   Override the server with:  ASCEND_API_URL=https://your-site.vercel.app */
const fs = require('fs');
const path = require('path');

const API = (process.env.ASCEND_API_URL || 'https://ascend-snowy-phi.vercel.app').replace(/\/+$/, '');
const src = path.join(__dirname, '..', '..', 'public');
const out = path.join(__dirname, '..', 'www');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });
fs.rmSync(path.join(out, 'sw.js'), { force: true });

const file = path.join(out, 'index.html');
let html = fs.readFileSync(file, 'utf8');
const marker = "window.ASCEND_API = window.ASCEND_API || '';";
if (!html.includes(marker)) throw new Error('API marker not found in index.html');
html = html.replace(marker, `window.ASCEND_API = ${JSON.stringify(API)};`);
html = html.replace(/<link rel="manifest"[^>]*>\s*/, '');
html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1.0">',
  '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">');
fs.writeFileSync(file, html);
console.log('www/ ready — AI server:', API);
