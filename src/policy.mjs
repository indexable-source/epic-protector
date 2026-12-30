// Decides where data may go. The answer is fixed at start and shown to the user before each run.
import { hash } from '../web/envelope.js';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export class ConfigError extends Error {}

export async function makePolicy(env = {}) {
  const url = (env.LLM_URL || '').trim(), model = (env.LLM_MODEL || '').trim();
  if (!url) return finish({ mode: 'stand-in', host: null, model: null, providerCanRead: false }, null);

  let u;
  try { u = new URL(url); } catch { throw new ConfigError('LLM_URL is not a valid address.'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new ConfigError('LLM_URL must start with http:// or https://.');
  if (u.username || u.password || u.search || u.hash) throw new ConfigError('LLM_URL must not contain a login, a query or a fragment. Put the key in LLM_API_KEY.');
  if (!model) throw new ConfigError('Set LLM_MODEL too.');

  const inside = (env.LLM_INSIDE_HOSTS || '').split(',').map(s => s.trim()).filter(Boolean);
  // Some local servers pass certain models on to a cloud service. Their names end in "cloud".
  const forwards = /[-:]cloud$/i.test(model);
  const near = LOOPBACK.has(u.hostname) || inside.includes(u.hostname);
  const remote = !near || forwards;
  if (remote && env.ALLOW_REMOTE !== 'yes')
    throw new ConfigError(`${forwards && near ? `The model "${model}" looks like a cloud model` : `${u.hostname} is outside this machine`}, so its operator can read your data. Set ALLOW_REMOTE=yes if you accept that.`);
  if (!near && u.protocol !== 'https:') throw new ConfigError('An outside address must use https://.');

  const port = Number(u.port) || (u.protocol === 'https:' ? 443 : 80);
  const target = { url: u.href.replace(/\/+$/, '') + '/chat/completions', host: u.hostname.replace(/^\[|\]$/g, ''), port, key: env.LLM_API_KEY || '', model };
  return finish({ mode: remote ? 'remote' : 'local', host: u.host, model, providerCanRead: remote }, target);
}

async function finish(shown, target) {
  return { shown, target, policyId: (await hash(JSON.stringify(shown))).slice(0, 16) };
}
