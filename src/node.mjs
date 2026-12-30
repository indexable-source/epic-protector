// The private node. It alone can open a request. It holds data in memory for one call and writes nothing.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { newNodeKey, open, sealReply, hash } from '../web/envelope.js';
import { makePolicy, ConfigError } from './policy.mjs';
import { lockEgress } from './egress.mjs';
import { makeLimits, makeLimiter } from './limit.mjs';
import { runModel, ModelError, TASKS } from './model.mjs';

const MAX_BODY = 1_500_000, WINDOW = 5 * 60_000;
const PARTS = ['node.mjs', 'policy.mjs', 'egress.mjs', 'model.mjs', 'limit.mjs', '../web/envelope.js', '../web/score.js'];
class Refused extends Error {}

export async function createNode(env) {
  const policy = await makePolicy(env), key = await newNodeKey(), seen = new Map(), limits = makeLimits(env), limiter = makeLimiter(limits);
  const codeHash = await hash(PARTS.map(p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')).join('\0'));
  const info = { v: 1, keyId: key.keyId, publicKey: key.publicKey, policyId: policy.policyId, policy: policy.shown, limits, codeHash, hardwareProof: false };
  const names = new Set(['127.0.0.1', 'localhost', ...(env.NODE_NAMES || '').split(',').filter(Boolean)]);

  async function run(body) {
    let m; try { m = JSON.parse(body); } catch { throw new Refused('bad_request'); }
    if (m?.v !== 1 || m.keyId !== key.keyId) throw new Refused('node_restarted');
    if (m.policyId !== policy.policyId) throw new Refused('policy_changed');
    const now = Date.now();
    if (!(Math.abs(now - m.ts) < WINDOW)) throw new Refused('clock');
    let opened; try { opened = await open(key, m); } catch { throw new Refused('cannot_open'); }
    // Checked after opening, so only real requests are remembered.
    for (const [k, t] of seen) if (now - t > 2 * WINDOW) seen.delete(k);
    if (seen.has(m.epk)) throw new Refused('replay');
    seen.set(m.epk, now);
    let reply;
    try {
      const q = check(opened.message), seconds = policy.target ? limiter.take() : 0;
      reply = seconds ? { ok: false, error: 'rate_limited', seconds } : { ok: true, text: await runModel(policy.target, q) };
    }
    catch (e) {
      if (e.message === 'model_status_429') limiter.backOff();
      reply = { ok: false, error: e instanceof ModelError || e instanceof Refused ? e.message : 'failed' };
    }
    return sealReply(opened.responseKey, reply);
  }
  function check(q) {
    if (!q || !Object.hasOwn(TASKS, q.task) || typeof q.data !== 'string' || !q.data.trim()) throw new Refused('bad_request');
    if (q.data.length > limits.maxChars) throw new Refused('too_large');
    if (q.task === 'ask' && (typeof q.question !== 'string' || !q.question.trim() || q.question.length > 2000)) throw new Refused('bad_request');
    if (q.own !== true) throw new Refused('own_data_only');
    if (policy.shown.providerCanRead && q.acceptProvider !== true) throw new Refused('provider_consent');
    return q;
  }

  const server = http.createServer((req, res) => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
    // Browsers must come through the relay, so anything with an Origin is turned away.
    if (req.headers.origin || !names.has((req.headers.host || '').replace(/:\d+$/, ''))) return send(403, { error: 'forbidden' });
    if (req.method === 'GET' && req.url === '/info') return send(200, info);
    if (req.method !== 'POST' || req.url !== '/run') return send(404, { error: 'not_found' });
    const parts = []; let size = 0, over = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { if (!over) { over = true; parts.length = 0; send(413, { error: 'too_large' }); } } else parts.push(c); });
    req.on('error', () => {});
    req.on('end', () => { if (!over) run(Buffer.concat(parts).toString('utf8')).then(r => send(200, r), e => send(400, { error: e instanceof Refused ? e.message : 'failed' })); });
  });
  return { server, info, policy };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('src/node.mjs')) {
  try {
    const node = await createNode(process.env);
    lockEgress(node.policy.target);
    delete process.env.LLM_API_KEY;
    node.server.listen(Number(process.env.NODE_PORT) || 8788, process.env.NODE_BIND || '127.0.0.1');
    node.server.on('error', e => { console.error('Private node could not start:', e.code); process.exit(1); });
  } catch (e) {
    console.error('Private node did not start.', e instanceof ConfigError ? e.message : e.code || e.name);
    process.exit(1);
  }
}
