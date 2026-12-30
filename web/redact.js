// Hides obvious private details in the browser, before anything is sealed or sent.
// Rules miss things. That is why the page shows the exact text and asks before sending.
const luhn = s => { let sum = 0; [...s.replace(/\D/g, '')].reverse().forEach((c, i) => { let d = +c; if (i % 2 && (d *= 2) > 9) d -= 9; sum += d; }); return sum % 10 === 0; };
const RULES = [
  ['SECRET', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ['SECRET', /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bAKIA[A-Z0-9]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g],
  ['SECRET', /((?:api[_-]?key|secret|token|passw(?:or)?d|wi-?fi(?: password)?)["']?\s*[:=]\s*)(["']?)([^\s"',;]{4,})\2/gi, 3],
  ['EMAIL', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['CARD', /\b\d(?:[ -]?\d){12,18}\b/g, 0, luhn],
  ['IP', /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g],
  ['DATE', /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{4}|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4})\b/g],
  ['PHONE', /(?<![\w.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?)?\d{3,5}(?:[ .-]\d{3,5}){1,3}(?![\w.]*\w)/g],
  ['ADDRESS', /\b\d{1,5}[A-Za-z]? (?:[A-Z][a-z]+ ){1,3}(?:Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Drive|Dr|Row|Close|Court|Way|Place)\b/g],
  ['HANDLE', /(?<![\w@.])@[A-Za-z0-9_.]{2,30}\b/g]
];
// Pass the same state for several texts, so one detail gets one token everywhere.
export const newState = () => ({ map: {}, ids: new Map(), counts: {} });
export function redact(text, words = '', rules = true, state = newState()) {
  const { map, ids, counts } = state;
  const token = (kind, value) => {
    const k = kind + '\0' + value;
    if (!ids.has(k)) { const t = `[${kind}_${counts[kind] = (counts[kind] || 0) + 1}]`; ids.set(k, t); map[t] = value; }
    return ids.get(k);
  };
  // Work around tokens already placed, so one rule never edits another rule's token.
  const each = (s, re, f) => s.split(/(\[[A-Z]+_\d+\])/).map((p, i) => i % 2 ? p : p.replace(re, f)).join('');
  // Tokens already in the user's text get different brackets, so they cannot be mixed up with ours.
  let out = text.replace(/\[([A-Z]+_\d+)\]/g, '($1)');
  const own = [...new Set(words.split(',').map(w => w.trim()).filter(w => w.length > 1))].sort((a, b) => b.length - a.length);
  for (const w of own) out = each(out, new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), m => token('HIDDEN', m));
  for (const [kind, re, group, ok] of rules ? RULES : [])
    out = each(out, re, (m, ...g) => { if (ok && !ok(m)) return m; const v = group ? g[group - 1] : m, i = m.lastIndexOf(v); return m.slice(0, i) + token(kind, v) + m.slice(i + v.length); });
  return { text: out, map, counts };
}
// Puts the real details back in the answer. This happens only in the browser.
export const restore = (text, map) => text.replace(/\[[A-Z]+_\d+\]/g, t => Object.hasOwn(map, t) ? map[t] : t);
