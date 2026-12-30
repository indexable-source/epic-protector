// Reads dropped files in the browser, including a ZIP export from a platform.
const TEXT = /\.(txt|md|csv|json|js|html?|log|xml|ya?ml)$/i;
export const LIMIT = 200_000;
const MAX_FILES = 300, MAX_ZIP = 50_000_000;

const strip = (name, s) => /\.html?$/i.test(name) ? s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(?:p|div|li|tr|h\d|td)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, ' ') : s;
// These files are mostly about other people, so they are left out.
const OTHERS = /(^|[\/_ -])(connections|contacts|messages?|inbox|followers?|following|friends|direct[-_ ]messages?|address_?book)([\/_. -]|$)/i;

async function inflate(bytes, max) {
  const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    parts.push(value); n += value.length;
    if (n > max) { await r.cancel(); break; } // stops a ZIP that unpacks to something huge
  }
  return new Blob(parts).text();
}
export async function readZip(buf, max = LIMIT) {
  const d = new DataView(buf), end = buf.byteLength - 22;
  let e = end; while (e >= 0 && e > end - 65536 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0 || d.getUint32(e, true) !== 0x06054b50) throw new Error('This ZIP cannot be read.');
  let at = d.getUint32(e + 16, true); const count = d.getUint16(e + 10, true), out = [], skipped = []; let left = max;
  for (let i = 0; i < count && at + 46 <= buf.byteLength && d.getUint32(at, true) === 0x02014b50; i++) {
    const flags = d.getUint16(at + 8, true), method = d.getUint16(at + 10, true), size = d.getUint32(at + 20, true), nl = d.getUint16(at + 28, true), start = d.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nl));
    at += 46 + nl + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
    if (name.endsWith('/')) continue;
    if (!TEXT.test(name) || flags & 1 || ![0, 8].includes(method) || left <= 0 || out.length >= MAX_FILES) { skipped.push(name); continue; }
    const from = start + 30 + d.getUint16(start + 26, true) + d.getUint16(start + 28, true), raw = new Uint8Array(buf, from, size);
    const text = strip(name, method ? await inflate(raw, left * 4) : new TextDecoder().decode(raw)).slice(0, left);
    left -= text.length; out.push({ name, text });
  }
  return { files: out, skipped };
}

export const PLATFORMS = ['X', 'Instagram', 'Facebook', 'Reddit', 'LinkedIn', 'GitHub', 'Strava', 'TikTok', 'YouTube', 'Mastodon', 'Bluesky', 'Notes'];
const MADE_UP = ['Chirp', 'Snapgram', 'Threadit', 'DevLog', 'Stridely', 'WorkLoop'];
const SIGNS = [['X', /window\.YTD|twitter|\btweets?\b/i], ['Instagram', /instagram/i], ['Facebook', /facebook|your_posts/i], ['Reddit', /reddit/i], ['LinkedIn', /linkedin|(^|\/)(shares|positions|profile|education|skills)\.csv/i], ['Strava', /strava|(^|\/)activities\.csv/i], ['GitHub', /github/i], ['TikTok', /tiktok/i], ['YouTube', /youtube/i], ['Mastodon', /mastodon/i], ['Bluesky', /bluesky|bsky/i]];
const detect = (path, text) => (SIGNS.find(([, re]) => re.test(path)) || SIGNS.find(([, re]) => re.test(text.slice(0, 300))) || ['Notes'])[0];

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Keeps the weekday and the clock time as written. A full date is not needed to show a routine.
function when(v) {
  if (v == null || v === '') return '';
  if (/^\d{10}(\d{3})?$/.test(String(v))) v = new Date(Number(v) * (String(v).length === 10 ? 1000 : 1)).toISOString();
  const s = String(v), t = /(?<![\d:])(\d{1,2}):(\d{2})(?::\d{2})?(\s?[AP]M)?/i.exec(s), d = new Date(s);
  return [isNaN(d) ? '' : DAYS[/Z$|[+]0000/.test(s) || /^\d{4}-\d{2}-\d{2}$/.test(s) ? d.getUTCDay() : d.getDay()], t ? `${t[1]}:${t[2]}${t[3] || ''}` : ''].filter(Boolean).join(' ');
}
// Some exports store UTF-8 text as single bytes. This puts accents and emoji back.
const mend = s => { if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s; try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, c => c.charCodeAt(0))); } catch { return s; } };

const WORDS = ['full_text', 'title', 'caption', 'text', 'body', 'selftext', 'content', 'post', 'comment', 'message', 'name', 'description', 'bio', 'location', 'company', 'email', 'website'];
const TIMES = ['created_at', 'creation_timestamp', 'timestamp', 'taken_at', 'date', 'created', 'createdAt', 'time'];
function fromJson(v, out = [], depth = 0, at = '') {
  if (depth > 12 || out.length >= MAX_POSTS) return out;
  if (Array.isArray(v)) { v.forEach(x => fromJson(x, out, depth + 1, at)); return out; }
  if (!v || typeof v !== 'object') return out;
  const t = when(TIMES.map(k => v[k]).find(x => typeof x === 'string' || typeof x === 'number')) || at;
  const said = [...new Set(WORDS.map(k => v[k]).filter(x => typeof x === 'string' && x.trim().length > 1))];
  const pairs = Object.entries(v).filter(([, x]) => typeof x?.value === 'string' && x.value.trim()).map(([k, x]) => `${k}: ${x.value}`);
  if (said.length || pairs.length) out.push({ text: mend([...said, ...pairs].join('. ')), when: t });
  for (const x of Object.values(v)) if (x && typeof x === 'object') fromJson(x, out, depth + 1, t);
  return out;
}
export function readCsv(s) {
  const rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += c; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  return rows.filter(r => r.some(x => x.trim()));
}
function fromCsv(s) {
  const [head, ...rows] = readCsv(s);
  if (!rows.length) return [];
  const skip = /(^|\b|_)(id|ids|url|link|permalink|filename|media|ip)(\b|_|$)/i, date = head.findIndex(h => /date|time|created/i.test(h) && !/elapsed|moving/i.test(h));
  const main = head.map((h, i) => /^(title|body|text|caption|comment|sharecommentary|content|message)$/i.test(h.trim()) ? i : -1).filter(i => i >= 0);
  return rows.map(r => ({ when: when(r[date]), text: main.length ? main.map(i => r[i]).filter(x => x?.trim()).join('. ') : head.map((h, i) => i !== date && !skip.test(h) && r[i]?.trim() ? `${h.trim()}: ${r[i].trim()}` : '').filter(Boolean).slice(0, 12).join(', ') }));
}
// Reads lines such as "Chirp @name: text". Other lines go to the platform the user chose.
const LINE = new RegExp(`^(${[...PLATFORMS, ...MADE_UP].join('|')})(?: (@[\\w.]+))?((?: \\w+){0,2}): (.+)$`);
export function fromText(text, platform = 'Notes') {
  return group(text.split(/\r?\n/).filter(l => l.trim()).map(l => { const m = LINE.exec(l.trim()); return m ? { platform: m[1], account: m[2] || '', text: (m[3] ? m[3].trim() + ': ' : '') + m[4] } : { platform, account: '', text: l.trim() }; }));
}
export const MAX_POSTS = 400;
// Collects posts into one entry for each account.
export function group(items) {
  const out = [];
  for (const p of items) {
    const text = String(p.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (text.length < 2) continue;
    const platform = String(p.platform || 'Notes').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 24) || 'Notes', account = String(p.account || '').trim().slice(0, 60);
    // A line with no username joins the account that is already open on that platform.
    let s = out.find(x => x.platform === platform && (x.account === account || !account));
    if (!s) out.push(s = { platform, account, posts: [] });
    if (!s.posts.some(x => x.text === text && x.when === (p.when || ''))) s.posts.push({ text, when: p.when || '' });
  }
  return out;
}
export function fromFile(path, text) {
  const platform = detect(path, text);
  if (/\.js$/i.test(path) && !/^\s*window\.YTD/.test(text)) return null;
  let v;
  if (/\.jso?n?$/i.test(path)) try { v = JSON.parse(text.replace(/^\uFEFF/, '').replace(/^\s*window\.YTD[\w.]*\s*=\s*/, '')); } catch { return null; }
  // The open format that connectors and other tools can write. See docs/IMPORT.md.
  const packs = v?.sources ?? (v?.platform && v.posts ? [v] : null);
  if (Array.isArray(packs)) return packs.flatMap(s => (Array.isArray(s?.posts) ? s.posts : []).map(p => ({ platform: s.platform, account: s.account, text: typeof p === 'string' ? p : p?.text, when: when(p?.date) })));
  if (v !== undefined) return fromJson(v).map(p => ({ platform, ...p }));
  if (/\.csv$/i.test(path)) return fromCsv(text).map(p => ({ platform: /^[^\n]*\bsubreddit\b/i.test(text) ? 'Reddit' : platform, ...p }));
  return fromText(text, platform).flatMap(s => s.posts.map(p => ({ platform: s.platform, account: s.account, ...p })));
}
export async function readFiles(list) {
  const files = [], skipped = [], items = [];
  for (const f of list) {
    if (/\.zip$/i.test(f.name)) {
      if (f.size > MAX_ZIP) throw new Error('This ZIP is over 50 MB.');
      const z = await readZip(await f.arrayBuffer(), LIMIT * 10); files.push(...z.files.map(x => ({ ...x, name: f.name + '/' + x.name }))); skipped.push(...z.skipped);
    } else if (TEXT.test(f.name)) files.push({ name: f.name, text: strip(f.name, await f.slice(0, LIMIT * 10).text()) });
    else skipped.push(f.name);
  }
  let used = 0;
  for (const f of files) {
    const got = OTHERS.test(f.name) ? null : fromFile(f.name, f.text);
    if (got?.length) { items.push(...got); used++; } else skipped.push(f.name);
  }
  return { sources: group(items), count: used, skipped };
}
