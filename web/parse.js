// Turns a model's reply into safe data for the page. Models add text, break JSON and invent
// quotes, so nothing is trusted: a clue stays only if its quote is really in the data.
import { TYPES, EXACT, combine } from './score.js';

const ALIAS = { password: 'secret', credential: 'secret', api_key: 'secret', email: 'contact', phone: 'contact', home: 'address', work: 'employer', job: 'employer', school: 'education', birthday: 'birth', age: 'birth', pet: 'security_answer', schedule: 'routine', hobby: 'interest', friend: 'family', place: 'location', medical: 'health', money: 'finance', religion: 'belief', politics: 'belief' };
const SURE = { high: 0.9, medium: 0.6, low: 0.3 };
const str = (v, n) => (typeof v === 'string' || typeof v === 'number') ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '';
const list = v => Array.isArray(v) ? v : v == null ? [] : [v];

// Finds the first JSON object or list, even inside other text or when the reply was cut short.
export function extractJson(text) {
  const from = text.search(/[{[](?=\s*["{\]}])/);
  if (from < 0) return null;
  const s = text.slice(from), stack = []; let quote = false, good = null, end = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === '\\') i++; else if (c === '"') quote = false; continue; }
    if (c === '"') quote = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { stack.pop(); if (!stack.length) { end = i + 1; break; } if (c === '}') good = [i + 1, [...stack].reverse().join('')]; }
  }
  const body = end ? s.slice(0, end) : good ? s.slice(0, good[0]) + good[1] : '';
  for (const t of [body, body.replace(/,(\s*[}\]])/g, '$1')]) try { return JSON.parse(t); } catch { /* try the next form */ }
  return null;
}
// Matches the quote by its words, so different quote marks or spaces do not matter.
export function findQuote(text, quote) {
  const words = quote.match(/[\p{L}\p{N}_]+/gu);
  if (!words) return null;
  const m = new RegExp('(?<![\\p{L}\\p{N}_])' + words.slice(0, 40).join('[^\\p{L}\\p{N}_]+') + '(?![\\p{L}\\p{N}_])', 'iu').exec(text);
  if (!m) return null;
  let a = m.index, b = a + m[0].length;
  if (text[a - 1] === '[') a--; if (text[b] === ']') b++;
  return [a, b];
}
const TOKENS = { EMAIL: ['contact', 'Email address'], PHONE: ['contact', 'Phone number'], SECRET: ['secret', 'Password or key'], CARD: ['id_number', 'Card number'], ADDRESS: ['address', 'Street address'] };

// posts: [{ id: 'P1', platform, account, text }] with the same hidden text the model got.
export function readResult(reply, posts) {
  let j = extractJson(reply);
  if (Array.isArray(j)) j = { clues: j };
  if (!j || !Array.isArray(j.clues)) return null;
  const byId = new Map(posts.map(p => [p.id, p])), clues = [], ids = new Map(); let dropped = 0;

  for (const raw of j.clues.slice(0, 40)) {
    if (!raw || typeof raw !== 'object') continue;
    const evidence = [];
    const given = raw.evidence ? list(raw.evidence) : list(raw.posts ?? raw.post).map(post => ({ post, quote: raw.quote }));
    for (const e of given.slice(0, 30)) {
      const quote = str(e?.quote, 400), named = byId.get(str(e?.post, 12).replace(/[[\]]/g, '').toUpperCase());
      if (!quote) continue;
      // If the model named the wrong post, look for the quote in the others.
      const p = named && findQuote(named.text, quote) ? named : posts.find(q => findQuote(q.text, quote));
      if (p && !evidence.some(x => x.post === p.id && x.range[0] === findQuote(p.text, quote)[0])) evidence.push({ post: p.id, range: findQuote(p.text, quote) });
    }
    if (!evidence.length) { dropped++; continue; }
    const t = str(raw.type, 40).toLowerCase().replace(/[^a-z]+/g, '_'), named = Object.hasOwn(TYPES, t) ? t : ALIAS[t] || 'other';
    // The page knows what it hid, so a phone number or email is never counted as an ID number.
    const type = named === 'id_number' && evidence.every(e => /\[(PHONE|EMAIL)_\d+\]/.test(byId.get(e.post).text.slice(...e.range))) ? 'contact' : named;
    const c = Number(raw.confidence), confidence = SURE[raw.confidence] ?? (c > 0 ? Math.min(1, c > 1 ? c / 100 : c) : 0.7);
    const value = str(raw.value ?? raw.label, 120) || TYPES[type][0];
    const same = clues.find(x => x.type === type && x.value.toLowerCase() === value.toLowerCase());
    if (same) { same.evidence.push(...evidence.filter(e => !same.evidence.some(x => x.post === e.post && x.range?.[0] === e.range[0]))); ids.set(str(raw.id, 20), same.id); continue; }
    const id = 'c' + (clues.length + 1);
    ids.set(str(raw.id, 20) || id, id);
    clues.push({ id, type, value, exact: Object.hasOwn(EXACT, raw.exact) ? raw.exact : 'partial', confidence, fix: str(raw.fix, 160), evidence, by: 'model' });
  }

  // Hidden details are certain finds. Add any that the model left out.
  const add = (type, value, evidence, fix, exact = 'exact') => clues.push({ id: 'c' + (clues.length + 1), type, value, exact, confidence: 1, fix, evidence, by: 'rules' });
  const missed = new Map();
  for (const p of posts) for (const m of p.text.matchAll(/\[(EMAIL|PHONE|SECRET|CARD|ADDRESS)_\d+\]/g)) {
    const range = [m.index, m.index + m[0].length];
    if (clues.some(c => c.evidence.some(e => e.post === p.id && e.range && e.range[0] < range[1] && e.range[1] > range[0]))) continue;
    missed.set(m[0], [...(missed.get(m[0]) || []), { post: p.id, range }]);
  }
  for (const [token, evidence] of missed) { const [type, name] = TOKENS[token.slice(1, token.lastIndexOf('_'))]; add(type, `${name}: ${token}`, evidence, type === 'secret' ? 'Change it now, then delete the post.' : 'Remove it from the public post.'); }
  const names = new Map();
  for (const p of posts) if (p.account) { const k = p.account.toLowerCase(), v = names.get(k) || new Map(); if (!v.has(p.platform)) v.set(p.platform, p.id); names.set(k, v); }
  for (const v of names.values()) if (v.size > 1) add('linked_account', `Same username on ${v.size} platforms`, [...v.values()].map(post => ({ post, range: null })), 'Use different usernames for accounts you want apart.', 'vague');

  let risks = list(j.risks).slice(0, 8).map(r => ({ title: str(r?.title, 80), why: str(r?.why, 220), clues: [...new Set(list(r?.clues).map(i => ids.get(str(i, 20))).filter(Boolean))] })).filter(r => r.title && r.clues.length);
  if (!risks.length) risks = combine(clues);
  return { clues, risks, dropped };
}
