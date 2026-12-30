// Draws the result: posts, clues and risks, with arrows between them, and a score that follows each fix.
import { TYPES, weigh, score, level, isLive } from './score.js';
import { restore } from './redact.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)');
// All text goes in as text, never as HTML, because posts and model replies are not trusted.
export const el = (tag, cls = '', ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e; };
const PARTS = [['sensitivity', 'How sensitive'], ['amount', 'Repeated'], ['spread', 'Many platforms'], ['links', 'Joined up']];
let R = null, cut = new Set(), seen = 0, joined = 0, timers = [], shown = 0;
const later = (f, ms) => timers.push(setTimeout(f, ms));
const platformOf = id => R.byId.get(id).platform;
const real = s => restore(s, R.map);

export function reset() { timers.forEach(clearTimeout); timers = []; R = null; cut = new Set(); $('result').hidden = true; paint(null); }
export function show(result, posts, map) {
  reset();
  R = { ...result, map, posts, byId: new Map(posts.map(p => [p.id, p])) };
  R.weight = new Map(R.clues.map(c => [c.id, weigh(c, platformOf)]));
  R.clues.sort((a, b) => R.weight.get(b.id).total - R.weight.get(a.id).total);
  build(); $('result').hidden = false;
  seen = joined = 0;
  if (calm.matches) { seen = R.clues.length; joined = R.risks.length; return draw(); }
  draw();
  const step = Math.min(330, 3000 / Math.max(1, R.clues.length));
  R.clues.forEach((_, i) => later(() => { seen = i + 1; draw(); }, 400 + i * step));
  R.risks.forEach((_, i) => later(() => { joined = i + 1; draw(); }, 700 + R.clues.length * step + i * 450));
}
function build() {
  const used = R.posts.filter(p => R.clues.some(c => c.evidence.some(e => e.post === p.id)));
  // Posts sit near the clues they lead to, so fewer arrows cross.
  const place = p => { const n = R.clues.map((c, i) => c.evidence.some(e => e.post === p.id) ? i : -1).filter(i => i >= 0); return n.reduce((a, b) => a + b, 0) / n.length; };
  used.sort((a, b) => place(a) - place(b));
  $('posts').classList.toggle('few', used.length < 4);
  $('posts').replaceChildren(...used.map(p => {
    const ranges = R.clues.flatMap(c => c.evidence.filter(e => e.post === p.id && e.range).map(e => ({ id: c.id, a: e.range[0], b: e.range[1] })));
    const at = [...new Set([0, p.text.length, ...ranges.flatMap(r => [r.a, r.b])])].sort((a, b) => a - b), q = el('q');
    for (let i = 0; i < at.length - 1; i++) {
      const text = real(p.text.slice(at[i], at[i + 1])), ids = ranges.filter(r => r.a <= at[i] && r.b >= at[i + 1]).map(r => r.id);
      if (ids.length) { const m = el('mark', '', text); m.dataset.c = ids.join(' '); q.append(m); } else q.append(text);
    }
    const e = el('div', 'post on', el('small', '', el('span', '', [p.platform, p.account].filter(Boolean).join(' ')), el('span', '', p.when || '')), q); e.id = 'post-' + p.id; return e;
  }));
  const rest = R.posts.length - used.length;
  if (rest) $('posts').append(el('p', 'more', `${rest} more ${rest === 1 ? 'post' : 'posts'} with no clue found.`));
  $('clues').replaceChildren(...R.clues.map(c => { const e = el('div', 'clue', el('div'), el('button')); e.id = 'clue-' + c.id; e.dataset.c = c.id; e.lastChild.onclick = () => { cut.has(c.id) ? cut.delete(c.id) : cut.add(c.id); draw(); }; return e; }));
  $('ends').replaceChildren(...R.risks.map((r, i) => { const e = el('div', 'end', el('h3', '', real(r.title)), el('p')); e.id = 'end-' + i; return e; }));
  if (!R.clues.length) $('clues').append(el('p', 'more', 'No clues found. That is a good sign, but the check can miss things.'));
  if (!R.risks.length) $('ends').append(el('p', 'more', 'These clues do not join up into anything a stranger could use.'));
  $('sums').replaceChildren(...R.clues.map(c => { const w = R.weight.get(c.id); return el('tr', '', ...[real(c.value), TYPES[c.type][0], TYPES[c.type][1], c.exact, Math.round(c.confidence * 100) + '%', w.posts, w.places.length, w.total.toFixed(1)].map(x => el('td', '', String(x)))); }));
  $('svg').replaceChildren();
}
function draw() {
  if (!R) return;
  const live = R.clues.slice(0, seen), ends = R.risks.slice(0, joined), now = score(live, ends, platformOf, cut);
  R.clues.forEach((c, i) => {
    const e = $('clue-' + c.id), off = cut.has(c.id), w = R.weight.get(c.id), sens = TYPES[c.type][1];
    e.classList.toggle('on', i < seen); e.classList.toggle('cut', off); e.inert = i >= seen;
    const drop = now.total - score(live, ends, platformOf, new Set([...cut, c.id])).total;
    const dots = el('span', 'dots', ...Array.from({ length: 10 }, (_, k) => el('i', k < sens ? 'f' : ''))); dots.title = `Sensitivity ${sens} of 10`;
    const where = w.posts > 1 ? ` in ${w.posts} posts${w.places.length > 1 ? ` on ${w.places.length} platforms` : ''}` : '';
    e.firstChild.replaceChildren(el('b', '', real(c.value)), el('span', '', dots, TYPES[c.type][0] + where), el('span', '', ...(off ? ['Counted as fixed'] : [el('em', '', drop ? `-${drop} ` : ''), real(c.fix || 'Edit or delete the post.')])));
    e.lastChild.textContent = off ? 'Undo' : 'Fix'; e.lastChild.setAttribute('aria-label', `${off ? 'Undo fix for' : 'Fix'} ${real(c.value)}`);
  });
  R.risks.forEach((r, i) => { const e = $('end-' + i), open = isLive(r, cut); e.classList.toggle('on', i < joined); e.classList.toggle('shut', !open); e.lastChild.textContent = open ? real(r.why) : 'Closed. Too little is left to go on.'; });
  document.querySelectorAll('#posts mark').forEach(m => m.classList.toggle('cut', m.dataset.c.split(' ').every(id => cut.has(id))));
  const share = Object.entries(now.platforms).sort((a, b) => b[1] - a[1]), open = R.risks.filter(r => isLive(r, cut)).length;
  const fact = (b, text, n) => { const f = el('div', 'fact', el('b', '', b), text); if (n != null) { const i = el('i'); i.style.width = n + '%'; f.append(el('div', 'meter', i)); } return f; };
  $('facts').replaceChildren(fact(`${now.posts} of ${R.posts.length} posts`, 'give something away'), fact(`${now.clues} ${now.clues === 1 ? 'clue' : 'clues'}`, `${open} ${open === 1 ? 'risk' : 'risks'} still open`), ...share.slice(0, 6).map(([p, n]) => fact(p, `${n}% of what leaks`, n)), ...(R.dropped ? [fact(`${R.dropped} removed`, 'The model gave a quote that is not in your posts')] : []));
  paint(now); threads();
}
function paint(s) {
  const bar = $('bar'), legend = $('legend');
  if (!bar.children.length) { PARTS.forEach(() => { bar.append(el('i')); legend.append(el('i')); }); }
  PARTS.forEach(([k, name], i) => { bar.children[i].style.width = (s?.parts[k] || 0) + '%'; legend.children[i].textContent = s ? `${name} ${s.parts[k]}` : name; });
  $('risk').textContent = s ? level(s.total) : 'Not checked yet';
  const to = s?.total || 0, from = shown, t0 = performance.now();
  clearInterval(paint.t); shown = to;
  if (calm.matches || from === to) { $('num').textContent = to; return; }
  paint.t = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 450); $('num').textContent = Math.round(from + (to - from) * k); if (k === 1) clearInterval(paint.t); }, 30);
}
const NS = 'http://www.w3.org/2000/svg';
export function threads() {
  const svg = $('svg'), box = $('board').getBoundingClientRect();
  if (!R || !box.width || getComputedStyle(svg).display === 'none') return;
  const L = [];
  const line = (from, to, id, on, off) => { const f = from.getBoundingClientRect(), t = to.getBoundingClientRect(), x1 = f.right - box.left, y1 = f.top + f.height / 2 - box.top, x2 = t.left - box.left - 9, y2 = t.top + t.height / 2 - box.top, m = (x2 - x1) / 2; L.push({ d: `M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`, head: `M${x2 - 1} ${y2 - 6}l10 6l-10 6z`, id, cls: (on ? ' on' : '') + (off ? ' cut' : '') }); };
  R.clues.forEach((c, i) => new Set(c.evidence.map(e => e.post)).forEach(p => line($('post-' + p), $('clue-' + c.id), c.id, i < seen, cut.has(c.id))));
  R.risks.forEach((r, i) => r.clues.forEach(id => line($('clue-' + id), $('end-' + i), id, i < joined, cut.has(id) || !isLive(r, cut))));
  while (svg.children.length < L.length * 3) { const p = document.createElementNS(NS, 'path'); if (svg.children.length % 3 !== 2) p.setAttribute('pathLength', '1'); svg.append(p); }
  L.forEach((l, i) => ['th', 'flow', 'head'].forEach((k, n) => { const p = svg.children[i * 3 + n], cls = k + l.cls + (p.classList.contains('hot') ? ' hot' : ''); p.dataset.c = l.id; p.setAttribute('d', n === 2 ? l.head : l.d); if (p.getAttribute('class') !== cls) p.setAttribute('class', cls); }));
}
const glow = ids => { $('svg').classList.toggle('dim', !!ids); document.querySelectorAll('#svg path').forEach(p => p.classList.toggle('hot', !!ids?.includes(p.dataset.c))); document.querySelectorAll('#posts mark').forEach(m => m.classList.toggle('hotm', !!ids?.some(i => m.dataset.c.split(' ').includes(i)))); };
$('board').addEventListener('pointerover', e => { const t = e.target.closest('.clue.on, mark'); glow(t ? t.dataset.c.split(' ') : null); });
$('board').addEventListener('pointerleave', () => glow(null));
new ResizeObserver(threads).observe($('board'));
paint(null);
