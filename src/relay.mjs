// The relay. It serves the page and passes sealed requests on. It cannot open them,
// it drops every header that could identify the sender, and it logs nothing.
import http from 'node:http';
import { readFileSync } from 'node:fs';

const FILES = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], ...Object.fromEntries(['app', 'board', 'envelope', 'files', 'parse', 'redact', 'samples', 'score'].map(n => [`/${n}.js`, [n + '.js', 'text/javascript']])) };
const HEADERS = {
  // The page may talk only to this relay. Text in an answer cannot load an image or a link target.
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin'
};
const MAX_BODY = 1_500_000;

export function createRelay({ nodeUrl, port }) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const pass = async (res, path, body) => {
    try {
      const r = await fetch(nodeUrl + path, { method: body ? 'POST' : 'GET', body, redirect: 'error', headers: body ? { 'content-type': 'application/json' } : {} });
      const out = await r.text();
      res.writeHead(r.status, { ...HEADERS, 'content-type': 'application/json' }); res.end(out);
    } catch { res.writeHead(502, { ...HEADERS, 'content-type': 'application/json' }); res.end('{"error":"node_unreachable"}'); }
  };
  return http.createServer((req, res) => {
    const no = (code, error) => { res.writeHead(code, { ...HEADERS, 'content-type': 'application/json' }); res.end(JSON.stringify({ error })); };
    if (!hosts.has(req.headers.host)) return no(403, 'forbidden');
    if (req.headers.origin && !hosts.has(req.headers.origin.replace(/^http:\/\//, ''))) return no(403, 'forbidden');
    if (req.method === 'GET' && Object.hasOwn(FILES, req.url)) {
      const [file, type] = FILES[req.url];
      res.writeHead(200, { ...HEADERS, 'content-type': type + '; charset=utf-8' });
      return res.end(readFileSync(new URL('../web/' + file, import.meta.url)));
    }
    if (req.method === 'GET' && req.url === '/api/node') return pass(res, '/info');
    if (req.method !== 'POST' || req.url !== '/api/run') return no(404, 'not_found');
    const parts = []; let size = 0, over = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { if (!over) { over = true; parts.length = 0; no(413, 'too_large'); } } else parts.push(c); });
    req.on('error', () => {});
    req.on('end', () => { if (!over) pass(res, '/run', Buffer.concat(parts)); });
  });
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('src/relay.mjs')) {
  const port = Number(process.env.RELAY_PORT) || 8787;
  const s = createRelay({ nodeUrl: process.env.NODE_URL || `http://127.0.0.1:${Number(process.env.NODE_PORT) || 8788}`, port });
  s.on('error', e => { console.error('Relay could not start:', e.code === 'EADDRINUSE' ? `port ${port} is in use` : e.code); process.exit(1); });
  s.listen(port, process.env.RELAY_BIND || '127.0.0.1');
}
