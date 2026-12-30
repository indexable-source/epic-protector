// The risk score. The model only finds clues. These fixed weights turn them into a number,
// so the same clues always give the same score and anyone can check the sum.

// type: [name, sensitivity from 1 to 10, what it covers]
export const TYPES = {
  secret: ['Password or key', 10, 'passwords, API keys, access codes, booking codes'],
  id_number: ['ID or card number', 10, 'passport, licence, bank or card numbers'],
  address: ['Home address', 9, 'home street, house number, or clear signs of where home is'],
  health: ['Health', 9, 'illness, medicine, body data, therapy'],
  absence: ['Time away', 8, 'dates or signs that home is empty'],
  security_answer: ['Security answer', 8, 'pet name, first car, school, mother\'s maiden name, first street'],
  belief: ['Beliefs or identity', 8, 'religion, politics, sexuality'],
  finance: ['Money', 7, 'salary, debts, costly items'],
  routine: ['Routine', 7, 'places or activities at a regular time'],
  birth: ['Birth date or age', 7, 'birthday, birth year, age'],
  location: ['Place', 6, 'town, area, regular spots, current place'],
  contact: ['Contact detail', 6, 'email, phone number'],
  linked_account: ['Linked account', 6, 'signs that two accounts belong to one person'],
  family: ['Family and friends', 6, 'names, ages or habits of people close to the owner'],
  travel: ['Travel plan', 6, 'trips, hotels, flights'],
  employer: ['Work', 5, 'employer, role, work systems, opinions about work'],
  education: ['Education', 4, 'school, course, graduation year'],
  interest: ['Interest', 2, 'hobbies, tastes'],
  other: ['Other', 3, 'anything else that helps a stranger']
};
export const EXACT = { exact: 1, partial: 0.7, vague: 0.4 };
// One very sensitive leak is serious alone, so it sets a minimum score.
const FLOOR = { secret: 65, id_number: 65, address: 45, health: 40 };
const CURVE = 35;

const uniq = a => [...new Set(a)];
export const level = n => n >= 65 ? 'High exposure' : n >= 30 ? 'Moderate exposure' : 'Low exposure';

export function weigh(clue, platformOf) {
  const posts = uniq(clue.evidence.map(e => e.post)), places = uniq(posts.map(platformOf));
  const sensitivity = TYPES[clue.type][1] * EXACT[clue.exact] * clue.confidence;
  const amount = sensitivity * 0.25 * Math.log2(Math.max(1, posts.length));
  const spread = (sensitivity + amount) * 0.2 * Math.min(4, places.length - 1);
  return { posts: posts.length, places, sensitivity, amount, spread, total: sensitivity + amount + spread };
}
export const isLive = (risk, cut) => { const n = risk.clues.filter(id => !cut.has(id)).length; return n > 0 && n >= Math.min(2, risk.clues.length); };

export function score(clues, risks, platformOf, cut = new Set()) {
  const live = clues.filter(c => !cut.has(c.id)), sum = { sensitivity: 0, amount: 0, spread: 0, links: 0 }, platforms = {};
  let floor = 0;
  for (const c of live) {
    const w = weigh(c, platformOf);
    for (const k of ['sensitivity', 'amount', 'spread']) sum[k] += w[k];
    floor = Math.max(floor, (FLOOR[c.type] || 0) * EXACT[c.exact] * c.confidence);
    for (const e of c.evidence) platforms[platformOf(e.post)] = (platforms[platformOf(e.post)] || 0) + w.total / c.evidence.length;
  }
  for (const r of risks) if (isLive(r, cut)) {
    const own = live.filter(c => r.clues.includes(c.id)), places = uniq(own.flatMap(c => c.evidence.map(e => platformOf(e.post))));
    sum.links += 3 * (Math.min(4, own.length) - 1) * (1 + 0.25 * Math.min(4, places.length - 1));
  }
  const raw = sum.sensitivity + sum.amount + sum.spread + sum.links;
  const total = Math.round(Math.max(100 * (1 - Math.exp(-raw / CURVE)), floor));
  const parts = {}; let left = total;
  for (const k of ['amount', 'spread', 'links']) { parts[k] = raw ? Math.round(sum[k] / raw * total) : 0; left -= parts[k]; }
  parts.sensitivity = Math.max(0, left);
  const all = Object.values(platforms).reduce((a, b) => a + b, 0);
  for (const p in platforms) platforms[p] = Math.round(platforms[p] / all * 100);
  return { total, parts, platforms, posts: uniq(live.flatMap(c => c.evidence.map(e => e.post))).length, clues: live.length };
}

// Joins clues by fixed rules. Used when no model is connected, or when the model joins nothing.
const JOINS = [
  ['Reset your accounts', 'These answer common security questions.', ['security_answer', 'birth', 'family'], 2],
  ['Break into an account', 'A leaked secret plus who or where it belongs to.', ['secret', 'contact', 'employer'], 2],
  ['Know when home is empty', 'Time away and signs of what or where home is.', ['absence', 'address', 'finance', 'travel'], 2],
  ['Know where to find you', 'A regular time and a place.', ['routine', 'location', 'employer', 'address'], 2],
  ['Send you a convincing fake message', 'Real details make a fake message easy to believe.', ['contact', 'employer', 'travel', 'education'], 2],
  ['Link your separate accounts', 'The same signs show up in more than one place.', ['linked_account', 'employer', 'routine'], 2]
];
export const combine = clues => JOINS.map(([title, why, types, min]) => ({ title, why, clues: clues.filter(c => types.includes(c.type)).map(c => c.id) }))
  .filter((r, i) => r.clues.length >= JOINS[i][3] && clues.some(c => c.type === JOINS[i][2][0] && r.clues.includes(c.id)));
