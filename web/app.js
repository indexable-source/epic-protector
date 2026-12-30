import { seal, openReply } from './envelope.js';
import { redact, restore, newState } from './redact.js';
import { readFiles, fromText, group, PLATFORMS, LIMIT, MAX_POSTS } from './files.js';
import { SAMPLES } from './samples.js';
import { readResult } from './parse.js';
import { show, reset, threads, el } from './board.js';

const $ = id => document.getElementById(id);
const ERRORS = {
  node_unreachable: 'The private node is not running. Start it again with npm start.',
  node_restarted: 'The private node restarted, so its old key is gone. Press send again.',
  policy_changed: 'The model setting changed since you checked it. Read the new notice, then send again.',
  replay: 'This request was already used. Press send again.', clock: 'The clock on this device looks wrong.',
  cannot_open: 'The node could not open this request.', too_large: 'That is too much data. Remove a platform and try again.',
  own_data_only: 'Tick the box to confirm this is your own data.', provider_consent: 'Tick the box to accept that the provider can read this.',
  model_unreachable: 'Could not connect to the model. Check the network, and that LLM_URL is right.',
  model_timeout: 'The model took over two minutes, so the node stopped waiting.', model_bad_reply: 'The model sent a reply this tool cannot read.',
  model_status_429: 'The model provider says there are too many requests, or the quota is used up. Wait a minute and try again.'
};
const explain = (c, s) => c === 'rate_limited' ? `Too many runs. Try again in ${s > 7200 ? Math.ceil(s / 3600) + ' hours' : s > 90 ? Math.ceil(s / 60) + ' minutes' : s + (s === 1 ? ' second' : ' seconds')}.` : ERRORS[c] || (/^model_status_40[13]$/.test(c) ? 'The model refused the key. It may have expired. Check LLM_API_KEY.' : /^model_status_/.test(c) ? `The model returned error ${c.slice(13)}.` : 'Something went wrong. Nothing was kept.');

let info = null, sources = [], sample = -1, clean = null, busy = false, job = 0, view = 0, done = false;
const trail = (id, text) => { $(id).querySelector('code').textContent = text; };
const say = (text, cls = '') => { $('answer').className = cls; $('answer').textContent = text; };

function go(n) {
  view = n;
  [0, 1, 2].forEach(i => { $('v' + i).hidden = i !== n; i === n ? $('s' + i).setAttribute('aria-current', 'step') : $('s' + i).removeAttribute('aria-current'); });
  if (n === 2) threads();
}
async function loadNode() {
  let next = null;
  try { const r = await fetch('/api/node'); if (r.ok) next = await r.json(); } catch { /* shown below */ }
  if (next?.policyId !== info?.policyId) $('accept').checked = false; // consent counts for one destination only
  info = next;
  const t = $('trust'), p = info?.policy, tell = (cls, a, b) => { t.className = cls; t.children[0].textContent = a; t.children[1].textContent = b; };
  if (!p) tell('down', 'The private node is not running', 'Start it with npm start, then reload this page.');
  else if (p.mode === 'stand-in') tell('', 'Stand-in mode. No model connected', 'Simple rules answer, so you can see the flow. Nothing leaves this machine.');
  else if (p.mode === 'local') tell('local', `Local model: ${p.model}`, `Runs at ${p.host}. Nothing is sent to an outside service by this tool.`);
  else tell('remote', `Caution: ${p.host} can read this`, `${p.model} is an outside service. Sealing protects the trip there, not the data from the provider.`);
  $('p-model').className = p?.providerCanRead ? 'sees' : '';
  $('p-model').children[1].textContent = !p ? 'Unknown until the node is running' : p.mode === 'stand-in' ? 'None connected. Rules run in the node' : p.mode === 'local' ? `${p.model} on this machine` : `${p.host} can read and may keep it`;
  $('accept-row').hidden = !p?.providerCanRead;
  $('accept-row').querySelector('span').textContent = p?.providerCanRead ? `I accept that ${p.host} can read the text shown here` : '';
  $('limits').textContent = info ? `Limit: ${info.limits.perMinute} runs a minute, ${info.limits.perDay} a day and ${info.limits.maxChars.toLocaleString()} characters a run. Code fingerprint ${info.codeHash.slice(0, 12)}, reported by the node itself. This is not hardware proof, as in Apple's Private Cloud Compute.` : '';
  check();
}
const ICONS = [[/^(Instagram|Snapgram|TikTok|YouTube)$/, 'M10 14h24v18H10z M22 18a5 5 0 1 0 .01 0z'], [/^(GitHub|DevLog)$/, 'M18 14l-8 8 8 8M26 14l8 8-8 8'], [/^(Strava|Stridely)$/, 'M10 31l8-14 6 9 5-7 5 12'], [/^(LinkedIn|WorkLoop)$/, 'M10 17h24v14H10zM18 17v-4h8v4'], [/^(Notes)$/, 'M11 15h22M11 22h22M11 29h14'], [/./, 'M10 13h24v15H20l-6 6v-6h-4z']];
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), r = document.createElementNS(ns, 'rect'), p = document.createElementNS(ns, 'path');
  const set = (e, o) => { for (const k in o) e.setAttribute(k, o[k]); };
  set(s, { viewBox: '0 0 44 44', 'aria-hidden': 'true' }); set(r, { width: 44, height: 44, rx: 9, fill: '#0f1f1b' });
  set(p, { d: ICONS.find(([re]) => re.test(name))[1], fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linejoin': 'round' });
  s.append(r, p); return s;
}
function tiles() {
  const out = sources.map((s, i) => { const b = el('button', '', 'Remove'); b.setAttribute('aria-label', `Remove ${s.platform} ${s.account}`); b.onclick = () => { sources.splice(i, 1); changed(); }; return el('div', 'tile', icon(s.platform), el('div', '', el('b', '', [s.platform, s.account].filter(Boolean).join(' ')), el('span', '', `${s.posts.length} ${s.posts.length === 1 ? 'post' : 'posts'}. ${s.posts[0].text}`)), b); });
  if (out.length) { const b = el('button', '', 'Next: check what is sent'); b.id = 'go'; b.onclick = () => go(1); out.push(b); } else out.push(el('div', 'none', 'Nothing added yet. Pick a made-up person, or add your own posts.'));
  $('tiles').replaceChildren(...out);
  [...$('samples').children].forEach((b, i) => i === sample ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
}
// Builds the numbered lines that are sent. Usernames never go: the page compares them itself.
function check() {
  const state = newState(), posts = [], max = info?.limits.maxChars ?? LIMIT; let size = 0, left = 0;
  const depth = Math.max(0, ...sources.map(s => s.posts.length));
  // Take posts from each platform in turn, so a large export does not push out the others.
  for (let i = 0; i < depth; i++) for (const s of sources) {
    const p = s.posts[i]; if (!p) continue;
    const text = $('hide').checked || $('words').value.trim() ? redact(p.text, $('words').value, $('hide').checked, state).text : p.text;
    const cost = text.length + s.platform.length + p.when.length + 16;
    if (posts.length >= MAX_POSTS || size + cost > max) { left++; continue; }
    size += cost; posts.push({ s, when: p.when, text });
  }
  const ordered = sources.flatMap(s => posts.filter(p => p.s === s)).map((p, i) => ({ id: 'P' + (i + 1), platform: p.s.platform, account: p.s.account, when: p.when, text: p.text }));
  clean = { posts: ordered, map: state.map, text: ordered.map(p => `[${p.id}] ${p.platform}${p.when ? ` (${p.when})` : ''}: ${p.text}`).join('\n') };
  $('preview').replaceChildren(...clean.text.split('\n').filter(Boolean).map(l => { const e = el('p'), i = l.indexOf(' '); e.append(el('b', '', l.slice(1, i - 1))); l.slice(i + 1).split(/(\[[A-Z]+_\d+\])/).forEach((x, k) => e.append(k % 2 && Object.hasOwn(clean.map, x) ? el('span', 'token', x) : x)); return e; }));
  const n = Object.keys(clean.map).length;
  $('hidden').textContent = ordered.length ? `${ordered.length} posts, ${n} ${n === 1 ? 'detail' : 'details'} hidden.${left ? ` ${left} posts left out because of the size limit.` : ''} Hiding can miss things, so read this first.` : 'Nothing to send yet.';
  ready();
}
function changed() { job++; busy = false; done = false; document.body.classList.remove('busy'); ['p-you', 'p-relay', 'p-node', 'p-model'].forEach(i => trail(i, '')); reset(); say(''); tiles(); check(); }
function ready() {
  const q = $('task').value === 'ask', p = info?.policy;
  $('question').hidden = !q;
  $('run').disabled = busy || !info || !clean?.posts.length || !$('own').checked || (q && !$('question').value.trim()) || (p.providerCanRead && !$('accept').checked);
  $('run').textContent = busy ? 'Working' : p?.providerCanRead ? `Send to ${p.host}` : 'Run privately';
  $('s1').disabled = !sources.length; $('s2').disabled = !done && !busy;
}
async function run() {
  const me = ++job, sent = clean, using = info, task = $('task').value;
  busy = true; reset(); document.body.classList.add('busy'); ready(); go(2); say(`Reading ${sent.posts.length} posts from ${new Set(sent.posts.map(p => p.platform)).size} platforms.`);
  try {
    const { envelope, responseKey } = await seal(using, { task, question: $('question').value, data: sent.text, own: $('own').checked, acceptProvider: $('accept').checked });
    trail('p-you', `${sent.text.length} characters, ${Object.keys(sent.map).length} hidden`);
    trail('p-relay', envelope.ct.slice(0, 60)); trail('p-node', ''); trail('p-model', '');
    const r = await fetch('/api/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(envelope) }), out = await r.json();
    if (me !== job) return;
    if (!r.ok) { if (['node_restarted', 'policy_changed', 'node_unreachable'].includes(out.error)) await loadNode(); throw new Error(out.error); }
    const reply = await openReply(responseKey, out);
    if (me !== job) return;
    if (!reply.ok) throw Object.assign(new Error(reply.error), { seconds: reply.seconds });
    trail('p-node', sent.text.slice(0, 60)); trail('p-model', using.policy.mode === 'stand-in' ? 'Nothing sent' : 'Same text as the node');
    const result = task === 'exposure' ? readResult(reply.text, sent.posts) : null;
    if (result) { say(using.policy.mode === 'stand-in' ? 'No language model ran. These clues come from simple rules.' : ''); show(result, sent.posts, sent.map); }
    else say((task === 'exposure' ? 'The model did not follow the format, so there is no score. Try again, or use a stronger model. It said:\n\n' : '') + restore(reply.text, sent.map), 'text');
  } catch (e) { if (me === job) say(explain(e.message, e.seconds), 'bad'); }
  finally { if (me === job) { busy = false; done = true; document.body.classList.remove('busy'); ready(); } }
}
function addSources(more) {
  if (sample >= 0) { sources = []; sample = -1; } // never mix made-up people with real posts
  sources = group([...sources, ...more].flatMap(s => s.posts.map(p => ({ platform: s.platform, account: s.account, ...p }))));
  $('own').checked = false; changed(); go(0);
}
async function take(files) {
  if (!files.length) return;
  try {
    const r = await readFiles(files);
    if (r.sources.length) addSources(r.sources);
    $('note').textContent = `${r.count} ${r.count === 1 ? 'file' : 'files'} read.${r.skipped.length ? ` ${r.skipped.length} skipped: not readable posts, or mostly about other people.` : ''}`;
  } catch (e) { $('note').textContent = e.message; }
}
function pick(i) { sample = i; sources = fromText(SAMPLES[i][2]); $('own').checked = true; changed(); go(view === 2 ? 1 : view); }

$('samples').append(...SAMPLES.map(([name, who], i) => { const b = el('button', '', name, el('span', '', who)); b.onclick = () => pick(i); return b; }));
$('platform').append(...PLATFORMS.map(p => el('option', '', p))); $('platform').value = 'Notes';
$('addtext').onclick = () => { const s = fromText($('paste').value, $('platform').value); if (s.length) { $('paste').value = ''; addSources(s); $('note').textContent = 'Posts added.'; } };
$('words').oninput = $('hide').onchange = () => { if (done || busy) changed(); else check(); };
for (const id of ['task', 'own', 'accept']) $(id).onchange = ready;
$('question').oninput = ready;
$('run').onclick = run;
[0, 1, 2].forEach(i => { $('s' + i).onclick = () => go(i); });
$('file').onchange = e => { take([...e.target.files]); e.target.value = ''; };
$('clear').onclick = () => { sources = []; sample = -1; $('paste').value = $('words').value = $('question').value = ''; $('own').checked = $('accept').checked = false; changed(); go(0); };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); take([...e.dataTransfer.files]); });
go(0); pick(0); loadNode();
