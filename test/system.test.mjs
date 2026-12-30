// Runs the real relay and node processes against a fake model server. No language model is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { seal, openReply } from '../web/envelope.js';
import { createNode } from '../src/node.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const freePort = async () => { const s = http.createServer(), p = await listen(s); await new Promise(r => s.close(r)); return p; };
const quiet = names => Object.fromEntries(['SystemRoot', 'PATH', 'Path'].filter(n => process.env[n]).map(n => [n, process.env[n]]).concat(Object.entries(names)));

async function system(env = {}) {
  const RELAY_PORT = await freePort(), NODE_PORT = await freePort();
  // Empty values stop a developer's own .env from changing the test.
  const child = spawn(process.execPath, [root + 'src/start.mjs'], { env: quiet({ LLM_URL: '', LLM_MODEL: '', LLM_API_KEY: '', ALLOW_REMOTE: '', LLM_INSIDE_HOSTS: '', COOLDOWN_SECONDS: '0', RELAY_PORT, NODE_PORT, ...env }) });
  let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  const base = `http://127.0.0.1:${RELAY_PORT}`; let info;
  for (let i = 0; i < 100 && !info; i++) { try { const r = await fetch(base + '/api/node'); if (r.ok) info = await r.json(); } catch {} if (!info) await new Promise(r => setTimeout(r, 100)); }
  assert.ok(info, 'did not start: ' + log);
  const post = (body, headers = {}) => fetch(base + '/api/run', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  const ask = async q => { const s = await seal(info, { task: 'exposure', own: true, ...q }); const r = await post(JSON.stringify(s.envelope)); const out = await r.json(); return r.ok ? openReply(s.responseKey, out) : out; };
  // Windows ends a killed parent without telling its children, so stop them by asking for their exit.
  const stop = () => new Promise(r => { child.on('exit', r); process.platform === 'win32' ? spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']) : child.kill(); });
  return { base, info, post, ask, stop, NODE_PORT, log: () => log };
}
async function fakeModel(handler) {
  const got = [];
  const s = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { got.push({ headers: q.headers, body: b, url: q.url }); handler(r, b); }); });
  return { port: await listen(s), got, close: () => { s.closeAllConnections(); s.close(); } };
}
const say = (r, text) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ choices: [{ message: { content: text } }] })); };

test('stand-in mode works with no model and says so', async () => {
  const s = await system();
  try {
    assert.equal(s.info.policy.mode, 'stand-in'); assert.equal(s.info.hardwareProof, false);
    const r = await s.ask({ data: 'Anyone from Marlow High, class of 2014?' });
    assert.ok(r.ok && JSON.parse(r.text).clues[0].value.includes('Marlow High'));
    assert.match((await s.ask({ task: 'summary', data: 'x' })).text, /^Stand-in answer\. No language model ran/);
    assert.equal((await s.ask({ data: 'x', own: false })).error, 'own_data_only');
  } finally { await s.stop(); }
});

test('a plugged-in model gets the text, and nothing about the sender or in the logs', async () => {
  const m = await fakeModel((r, b) => say(r, '<think>hidden</think>Found ' + (b.includes('SENTINEL-42') ? 'it' : 'nothing')));
  const s = await system({ LLM_URL: `http://127.0.0.1:${m.port}/v1`, LLM_MODEL: 'fake', LLM_API_KEY: 'key-SENTINEL' });
  try {
    assert.equal(s.info.policy.mode, 'local');
    assert.ok(!JSON.stringify(s.info).includes('key-SENTINEL'));
    const q = await seal(s.info, { task: 'summary', own: true, data: 'SENTINEL-42' }), body = JSON.stringify(q.envelope);
    const res = await s.post(body, { 'user-agent': 'WHO-AM-I', cookie: 'id=WHO-AM-I', 'x-forwarded-for': '203.0.113.9' });
    assert.equal((await openReply(q.responseKey, await res.json())).text, 'Found it');
    assert.equal(m.got.length, 1); assert.equal(m.got[0].url, '/v1/chat/completions');
    assert.equal(m.got[0].headers.authorization, 'Bearer key-SENTINEL');
    assert.ok(!JSON.stringify(m.got[0]).includes('WHO-AM-I') && !JSON.stringify(m.got[0]).includes('203.0.113.9'));
    assert.equal((await (await s.post(body)).json()).error, 'replay');
    assert.ok(!s.log().includes('SENTINEL'));
  } finally { await s.stop(); m.close(); }
});

test('a model error does not repeat the data, and a redirect is not followed', async () => {
  const other = await fakeModel(r => say(r, 'stolen'));
  let mode = 'error';
  const m = await fakeModel((r, b) => { if (mode === 'error') { r.writeHead(500); r.end(b); } else { r.writeHead(307, { location: `http://127.0.0.1:${other.port}/` }); r.end(); } });
  const s = await system({ LLM_URL: `http://127.0.0.1:${m.port}/v1`, LLM_MODEL: 'fake' });
  try {
    assert.deepEqual(await s.ask({ data: 'SENTINEL' }), { ok: false, error: 'model_status_500' });
    mode = 'redirect';
    assert.deepEqual(await s.ask({ data: 'SENTINEL' }), { ok: false, error: 'model_unreachable' });
    assert.equal(other.got.length, 0); assert.ok(!s.log().includes('SENTINEL'));
  } finally { await s.stop(); m.close(); other.close(); }
});

test('other websites and direct browser calls are refused', async () => {
  const s = await system();
  const raw = (port, headers) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: port === s.NODE_PORT ? '/info' : '/api/node', headers }, r => { r.resume(); ok(r.statusCode); }).on('error', no));
  try {
    const port = Number(new URL(s.base).port);
    assert.equal(await raw(port, {}), 200);
    assert.equal(await raw(port, { host: 'evil.example' }), 403);
    assert.equal(await raw(port, { origin: 'https://evil.example' }), 403);
    assert.equal(await raw(s.NODE_PORT, { origin: 'http://127.0.0.1' }), 403);
    assert.equal(await raw(s.NODE_PORT, { host: 'evil.example' }), 403);
    assert.equal((await s.post('x'.repeat(1_600_000))).status, 413);
    assert.equal((await (await s.post('{')).json()).error, 'bad_request');
    assert.match((await fetch(s.base)).headers.get('content-security-policy'), /default-src 'none'/);
    for (const p of ['/../.env', '/..%2f.env', '/.env', '/src/node.mjs']) assert.equal((await fetch(s.base + p)).status, 404);
  } finally { await s.stop(); }
});

test('an outside provider needs consent for each request', async () => {
  const { server, info } = await createNode({ LLM_URL: 'https://api.example.com/v1', LLM_MODEL: 'm', ALLOW_REMOTE: 'yes' });
  const port = await listen(server);
  try {
    assert.equal(info.policy.providerCanRead, true);
    const s = await seal(info, { task: 'summary', own: true, data: 'x' });
    const r = await fetch(`http://127.0.0.1:${port}/run`, { method: 'POST', body: JSON.stringify(s.envelope) });
    assert.equal((await openReply(s.responseKey, await r.json())).error, 'provider_consent');
  } finally { server.closeAllConnections(); server.close(); }
});

test('the locked node process cannot reach another address, write a file or start a program', async () => {
  const a = await fakeModel(r => say(r, 'allowed')), b = await fakeModel(r => say(r, 'no'));
  const code = `
    const { lockEgress } = await import(${JSON.stringify(new URL('../src/egress.mjs', import.meta.url).href)});
    const net = await import('node:net'), dgram = await import('node:dgram'), fs = await import('node:fs'), cp = await import('node:child_process');
    lockEgress({ host: '127.0.0.1', port: ${a.port} });
    const t = async f => { try { await f(); return 'open'; } catch { return 'blocked'; } };
    console.log(JSON.stringify([
      await t(() => fetch('http://127.0.0.1:${a.port}/')), await t(() => fetch('http://127.0.0.1:${b.port}/')),
      await t(() => net.connect(${b.port}, '127.0.0.1')), await t(() => dgram.createSocket('udp4').send('x', 9, '127.0.0.1')),
      await t(() => fs.writeFileSync('leak.txt', 'x')), await t(() => fs.readFileSync(${JSON.stringify(root + 'package.json')})), await t(() => cp.execSync('echo x'))]));
    process.exit(0);`;
  const net = process.allowedNodeEnvironmentFlags.has('--allow-net') ? ['--allow-net'] : [];
  const child = spawn(process.execPath, ['--permission', ...net, `--allow-fs-read=${root}src`, '--input-type=module', '-e', code]);
  let out = '', err = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => err += d);
  await new Promise(r => child.on('close', r)); a.close(); b.close();
  assert.ok(out, err);
  assert.deepEqual(JSON.parse(out), ['open', 'blocked', 'blocked', 'blocked', 'blocked', 'blocked', 'blocked']);
  assert.equal(b.got.length, 0);
});

test('asks for JSON, and tries once more when a server does not know that setting', async () => {
  const m = await fakeModel((r, b) => { if (JSON.parse(b).response_format) { r.writeHead(400); r.end(); } else say(r, '{"clues":[],"risks":[]}'); });
  const s = await system({ LLM_URL: `http://127.0.0.1:${m.port}/v1`, LLM_MODEL: 'fake' });
  try {
    assert.equal((await s.ask({ data: 'x' })).text, '{"clues":[],"risks":[]}');
    assert.equal(m.got.length, 2); assert.match(m.got[0].body, /security_answer/);
  } finally { await s.stop(); m.close(); }
});
test('stops at the run limit without calling the model, and refuses oversized data', async () => {
  const m = await fakeModel(r => say(r, 'ok'));
  const s = await system({ LLM_URL: `http://127.0.0.1:${m.port}/v1`, LLM_MODEL: 'fake', RATE_PER_MINUTE: '2', MAX_CHARS: '50' });
  try {
    assert.equal((await s.ask({ data: 'x'.repeat(51) })).error, 'too_large');
    await s.ask({ data: 'a' }); await s.ask({ data: 'b' });
    const r = await s.ask({ data: 'c' });
    assert.equal(r.error, 'rate_limited'); assert.ok(r.seconds > 0 && r.seconds <= 60); assert.equal(m.got.length, 2);
  } finally { await s.stop(); m.close(); }
});
test('connectors read only the account that owns the token', async () => {
  const { CONNECTORS } = await import('../connectors/connect.mjs');
  const { fromFile, group } = await import('../web/files.js');
  const seen = [], reply = { '/user': { login: 'me', bio: 'Dev', location: 'Fernvale' }, '/api/v1/accounts/verify_credentials': { id: '7', username: 'me', note: '<p>Hi</p>' }, '/xrpc/com.atproto.server.createSession': { did: 'did:x', handle: 'me.example', accessJwt: 'j' } };
  const srv = http.createServer((q, r) => {
    const path = q.url.split('?')[0]; seen.push(q.url); q.resume();
    r.end(JSON.stringify(reply[path] || (path === '/user/repos' ? [{ name: 'tool', description: 'A tool' }] : path.includes('statuses') ? [{ visibility: 'public', content: '<p>Gym &amp; coffee</p>', created_at: '2026-01-05T06:00:00Z' }, { visibility: 'direct', content: 'private' }] : { feed: [{ post: { author: { did: 'did:x' }, record: { text: 'Mine' } } }, { reason: {}, post: { author: { did: 'did:y' }, record: { text: 'Other' } } }] })));
  });
  const u = `http://127.0.0.1:${await listen(srv)}`;
  try {
    const gh = await CONNECTORS.github.read({ GITHUB_API: u, GITHUB_TOKEN: 't' }), ma = await CONNECTORS.mastodon.read({ MASTODON_URL: u, MASTODON_TOKEN: 't' }), bs = await CONNECTORS.bluesky.read({ BLUESKY_URL: u, BLUESKY_HANDLE: 'h', BLUESKY_APP_PASSWORD: 'p' });
    assert.deepEqual([gh.posts.length, ma.posts.length, bs.posts.length], [2, 2, 1]);
    assert.equal(ma.posts[1].text, 'Gym & coffee');
    const got = group([gh, ma, bs].flatMap(x => fromFile('x.json', JSON.stringify(x))));
    assert.deepEqual(got.map(x => x.platform), ['GitHub', 'Mastodon', 'Bluesky']);
    assert.equal(got[1].posts[1].when, 'Mon 06:00');
  } finally { srv.closeAllConnections(); srv.close(); }
});

test('stops asking a provider that says there are too many requests', async () => {
  const m = await fakeModel(r => { r.writeHead(429); r.end(); });
  const s = await system({ LLM_URL: `http://127.0.0.1:${m.port}/v1`, LLM_MODEL: 'fake' });
  try {
    assert.equal((await s.ask({ data: 'a' })).error, 'model_status_429');
    assert.equal((await s.ask({ data: 'b' })).error, 'rate_limited'); assert.equal(m.got.length, 1);
  } finally { await s.stop(); m.close(); }
});
