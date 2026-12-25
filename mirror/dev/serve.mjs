// Local preview of the backend page: a mirror build served over a local copy of the page's data files, with a
// stand-in for the page platform and the same limits (no other sites inside the page, no outside connections).
//
//   node mirror/dev/serve.mjs [--root dist-mirror] [--data mirror/.cache/page] [--seed mirror/dev/seed.json]
//                             [--port 4175] [--inject extra.js] [--report out.json]
//
// --inject adds one more script to the page (a test driver); --report is where POST /__dev/report is written.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const here = new URL('.', import.meta.url).pathname.replace(/%20/g, ' ');
const root = resolve(arg('root', 'dist-mirror')), data = resolve(arg('data', 'mirror/.cache/page'));
const seedFile = arg('seed', here + 'seed.json'), inject = arg('inject', ''), report = arg('report', ''), port = +arg('port', '4175');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
// What the page platform allows: its own files, inline code, fonts from Google, and nothing else from outside.
const CSP = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self'";

const inside = (dir, path) => { const p = resolve(dir, '.' + path); return p === dir || p.startsWith(dir + sep) ? p : null; };
const find = async (path) => { for (const dir of [root, data]) { const p = inside(dir, path); if (p) try { return { body: await readFile(p), p }; } catch { /* next folder */ } } return null; };

async function page() {
  let html = String((await find('/index.html'))?.body ?? '');
  const seed = await readFile(seedFile, 'utf8').catch(() => '{}');
  const head = `<script>window.__DEV_SEED__=${seed.replace(/</g, '\\u003c')}</script><script src="/__dev/claude-fake.js"></script>`;
  html = html.includes('<head>') ? html.replace('<head>', () => '<head>' + head) : head + html;
  return inject ? html.replace('</body>', () => '<script src="/__dev/inject.js"></script></body>') : html;
}

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'POST' && path === '/__dev/report') {
      let body = ''; for await (const c of req) body += c;
      if (report) await writeFile(report, body);
      res.writeHead(204).end(); return;
    }
    if (path === '/__dev/claude-fake.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'] }).end(await readFile(here + 'claude-fake.js')); return; }
    if (path === '/__dev/inject.js' && inject) { res.writeHead(200, { 'Content-Type': TYPES['.js'] }).end(await readFile(inject)); return; }
    if (path === '/' || path === '/index.html') { res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' }).end(await page()); return; }
    const hit = await find(path);
    if (!hit) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not in this page: ' + path); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(hit.p)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(hit.body);
  } catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain' }).end(String(e)); }
}).listen(port, '127.0.0.1', () => console.log(`Backend page preview: http://localhost:${port}/  (code: ${root}, data: ${data})`));
