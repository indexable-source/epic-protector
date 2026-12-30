import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { newNodeKey, seal, open, sealReply, openReply } from '../web/envelope.js';
import { redact, restore } from '../web/redact.js';
import { readZip, readFiles, fromText, fromFile, LIMIT } from '../web/files.js';
import { extractJson, findQuote, readResult } from '../web/parse.js';
import { score } from '../web/score.js';
import { SAMPLES } from '../web/samples.js';
import { makePolicy } from '../src/policy.mjs';
import { makeLimits, makeLimiter } from '../src/limit.mjs';

test('a sealed request opens only with the right key and an unchanged header', async () => {
  const key = await newNodeKey(), other = await newNodeKey();
  const { envelope, responseKey } = await seal({ ...key, policyId: 'p' }, { data: 'SENTINEL' });
  assert.ok(!JSON.stringify(envelope).includes('SENTINEL'));
  const o = await open(key, envelope);
  assert.equal(o.message.data, 'SENTINEL');
  assert.deepEqual(await openReply(responseKey, await sealReply(o.responseKey, { ok: 1 })), { ok: 1 });
  await assert.rejects(open(other, envelope));
  await assert.rejects(open(key, { ...envelope, policyId: 'x' }));
  await assert.rejects(open(key, { ...envelope, ts: envelope.ts + 1 }));
});
test('sealed size does not show the exact length', async () => {
  const key = await newNodeKey(), size = async n => (await seal({ ...key, policyId: 'p' }, { data: 'a'.repeat(n) })).envelope.ct.length;
  assert.equal(await size(1), await size(3000));
});
test('hides contact details and secrets, and puts them back', () => {
  const text = 'Mail a.b@mail.example or 555 0142, +1 415-555-0123. api_key = "demo-not-a-real-key" ghp_abcdefghijklmnopqrstuvwxyz12 at 22 Hill Lane, born 9 Feb 1998, card 4111 1111 1111 1111, ip 10.0.0.7, @kit_sample. Again a.b@mail.example';
  const r = redact(text);
  for (const s of ['a.b@', '555 0142', '415-555', 'demo-not', 'ghp_', 'Hill Lane', '1998', '4111', '10.0.0.7', 'kit_sample']) assert.ok(!r.text.includes(s), s + ' in ' + r.text);
  assert.equal(r.counts.EMAIL, 1);
  assert.equal(restore(r.text, r.map), text);
});
test('hides the words the user names, whole words only', () => {
  const r = redact('Lily met lily at Lilydale (Lily).', 'Lily, C++');
  assert.ok(!/\blily\b/i.test(r.text)); assert.ok(r.text.includes('Lilydale'));
});
test('text that already looks like a token is not swapped for a real value', () => {
  const r = redact('[EMAIL_1] then x@y.example');
  assert.equal(restore(r.text, r.map), '(EMAIL_1) then x@y.example');
});
test('normal numbers, clock times and years stay readable', () => {
  const t = 'Ran 5.2 km at 6:05am, class of 2014, room 512.';
  assert.equal(redact(t).text, t);
});
test('every sample hides and restores cleanly', () => { for (const [, , t] of SAMPLES) { const r = redact(t); assert.equal(restore(r.text, r.map), t); } });

function zip(entries) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text, method = 8] of entries) {
    const n = Buffer.from(name), raw = Buffer.from(text), c = method ? deflateRawSync(raw) : raw;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(method, 8); l.writeUInt32LE(c.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50); d.writeUInt16LE(method, 10); d.writeUInt32LE(c.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(l, n, c); dir.push(d, n); at += 30 + n.length + c.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  const b = Buffer.concat([...parts, cd, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
test('reads a ZIP export, skips other files and stops a ZIP bomb', async () => {
  const z = await readZip(zip([['posts.json', '{"a":1}'], ['p/photo.jpg', 'x'], ['note.txt', 'plain', 0], ['page.html', '<script>bad()</script><p>Hello</p>']]));
  assert.deepEqual(z.files.map(f => f.name), ['posts.json', 'note.txt', 'page.html']);
  assert.deepEqual(z.skipped, ['p/photo.jpg']);
  assert.ok(z.files[2].text.includes('Hello') && !z.files[2].text.includes('bad'));
  const bomb = await readZip(zip([['big.txt', 'a'.repeat(30_000_000)]]));
  assert.ok(bomb.files[0].text.length <= LIMIT);
  await assert.rejects(readZip(new ArrayBuffer(40)));
});
test('an outside model stays blocked until it is allowed', async () => {
  const at = (LLM_URL, more) => makePolicy({ LLM_URL, LLM_MODEL: 'm', ...more });
  assert.equal((await makePolicy({})).shown.mode, 'stand-in');
  assert.equal((await at('http://127.0.0.1:11434/v1')).shown.mode, 'local');
  await assert.rejects(at('https://api.example.com/v1'), /ALLOW_REMOTE/);
  const far = await at('https://api.example.com/v1', { ALLOW_REMOTE: 'yes' });
  assert.equal(far.shown.providerCanRead, true); assert.equal(far.target.port, 443);
  await assert.rejects(at('http://api.example.com/v1', { ALLOW_REMOTE: 'yes' }), /https/);
  await assert.rejects(at('http://127.0.0.1.evil.example/v1'), /ALLOW_REMOTE/);
  await assert.rejects(at('http://user:pw@127.0.0.1/v1'));
  await assert.rejects(at('file:///etc/passwd'));
  await assert.rejects(at('http://127.0.0.1:11434/v1', { LLM_MODEL: 'big-model:120b-cloud' }), /cloud model/);
  assert.equal((await at('http://ollama:11434/v1', { LLM_INSIDE_HOSTS: 'ollama' })).shown.mode, 'local');
});

const POSTS = [{ id: 'P1', platform: 'X', account: '@a', text: 'Gym at 6am, mail [EMAIL_1]' }, { id: 'P2', platform: 'Reddit', account: '@b', text: 'Leg day. Gym at 6am again' }, { id: 'P3', platform: 'X', account: '@a', text: 'Biscuit\u2019s first beach day' }];
const at = id => POSTS.find(p => p.id === id).platform;
const clue = (id, type, posts, more) => ({ id, type, exact: 'exact', confidence: 1, evidence: posts.map(post => ({ post, range: null })), ...more });

test('reads JSON inside other text, with a stray comma, or cut short', () => {
  const ok = '{"clues":[{"id":"c1"}],"risks":[]}';
  assert.deepEqual(extractJson('Sure! ```json\n' + ok + '\n``` Hope it helps {x}'), JSON.parse(ok));
  assert.deepEqual(extractJson('{"clues":[{"id":"c1"},],}'), { clues: [{ id: 'c1' }] });
  assert.deepEqual(extractJson('{"clues":[{"id":"c1"},{"id":"c2","va'), { clues: [{ id: 'c1' }] });
  assert.equal(extractJson('no json here'), null);
  assert.equal(readResult('no json here', POSTS), null);
});
test('drops invented quotes, fixes wrong post numbers and adds missed details', () => {
  assert.deepEqual(findQuote('a [EMAIL_1] b', '[EMAIL_1]'), [2, 11]);
  const r = readResult(JSON.stringify({ clues: [
    { id: 'a', type: 'Routine', value: 'Gym 6am', exact: 'exact', confidence: 90, evidence: [{ post: 'P1', quote: 'gym at 6AM' }, { post: 'P9', quote: 'Leg day' }] },
    { id: 'b', type: 'health', value: 'Invented', evidence: [{ post: 'P1', quote: 'has asthma' }] },
    { id: 'c', type: 'pet', value: 'Biscuit', evidence: [{ post: 'P3', quote: "Biscuit's first" }] }, null, 'x'
  ], risks: [{ title: 'T', why: 'W', clues: ['a', 'b', 'c'] }, { title: 'Nothing', clues: ['b'] }] }), POSTS);
  assert.equal(r.dropped, 1);
  assert.deepEqual(r.clues.map(c => [c.type, c.by]), [['routine', 'model'], ['security_answer', 'model'], ['contact', 'rules']]);
  assert.deepEqual(r.clues[0].evidence.map(e => e.post), ['P1', 'P2']); assert.equal(r.clues[0].confidence, 0.9);
  assert.deepEqual(r.risks, [{ title: 'T', why: 'W', clues: ['c1', 'c2'] }]);
});
test('the score grows with sensitivity, repeats, platforms and joined clues, and never above 100', () => {
  const n = (c, r = []) => score(c, r, at).total;
  assert.equal(n([]), 0);
  assert.ok(n([clue('a', 'health', ['P1'])]) > n([clue('a', 'interest', ['P1'])]));
  assert.ok(n([clue('a', 'routine', ['P1', 'P3'])]) > n([clue('a', 'routine', ['P1'])]));
  assert.ok(n([clue('a', 'routine', ['P1', 'P2'])]) > n([clue('a', 'routine', ['P1', 'P3'])]));
  const two = [clue('a', 'routine', ['P1']), clue('b', 'location', ['P2'])];
  assert.ok(n(two, [{ clues: ['a', 'b'] }]) > n(two));
  assert.ok(n([clue('a', 'secret', ['P1'])]) >= 65);
  const many = Array.from({ length: 40 }, (_, i) => clue('c' + i, 'secret', ['P1', 'P2', 'P3']));
  assert.ok(n(many) <= 100);
});
test('each fix lowers the score or leaves it, and the parts add up', () => {
  const c = [clue('a', 'secret', ['P1', 'P2']), clue('b', 'routine', ['P2']), clue('c', 'interest', ['P3'])], r = [{ clues: ['a', 'b'] }], cut = new Set(); let last = 101;
  for (const id of ['', 'c', 'a', 'b']) { cut.add(id); const s = score(c, r, at, cut); assert.ok(s.total <= last); assert.equal(Object.values(s.parts).reduce((a, b) => a + b), s.total); last = s.total; }
  assert.equal(last, 0);
});
test('joins exports from several platforms and leaves out files about other people', async () => {
  const f = (name, text) => new File([text], name);
  const r = await readFiles([
    f('tweets.js', 'window.YTD.tweets.part0 = [{"tweet":{"full_text":"Gym time","created_at":"Mon Jan 05 06:05:00 +0000 2026"}}]'),
    f('instagram_posts_1.json', JSON.stringify([{ media: [{ title: 'Caf\u00c3\u00a9 again', creation_timestamp: 1767592800 }] }])),
    f('comments.csv', 'id,date,subreddit,body\n1,2026-01-05 07:00:00 UTC,gym,"Legs, again"\n'),
    f('activities.csv', 'Activity ID,Activity Date,Activity Name,Distance\n9,"Jan 5, 2026, 6:10:00 AM",Morning Run,5.2\n'),
    f('Connections.csv', 'First Name,Email\nPat,pat@x.example\n'), f('evil.js', 'alert(1)')
  ]);
  const by = Object.fromEntries(r.sources.map(s => [s.platform, s.posts[0]]));
  assert.deepEqual(by.X, { text: 'Gym time', when: 'Mon 06:05' });
  assert.equal(by.Instagram.text, 'Caf\u00e9 again');
  assert.equal(by.Reddit.text, 'Legs, again');
  assert.equal(by.Strava.text, 'Activity Name: Morning Run, Distance: 5.2');
  assert.deepEqual(r.skipped, ['Connections.csv', 'evil.js']);
  assert.equal(fromFile('own.json', '{"platform":"MyApp","account":"@me","posts":["Hello there"]}')[0].platform, 'MyApp');
  assert.deepEqual(fromText('Chirp @a: One\nChirp bio: Two\nplain line', 'X').map(s => [s.platform, s.posts.length]), [['Chirp', 2], ['X', 1]]);
});

test('limits runs by gap, minute and day, and pauses after repeated tries', () => {
  assert.deepEqual(makeLimits({ RATE_PER_DAY: '-1', MAX_CHARS: 'x' }), { perMinute: 5, perDay: 50, gapSeconds: 3, maxChars: 20_000 });
  const a = makeLimiter({ perMinute: 2, perDay: 3, gapSeconds: 3 });
  assert.equal(a.take(0), 0); assert.equal(a.take(1000), 2); assert.equal(a.take(3000), 0);
  assert.equal(a.take(10_000), 50); assert.equal(a.take(60_000), 0); assert.equal(a.take(130_000), 86_270);
  const b = makeLimiter({ perMinute: 1, perDay: 99 });
  b.take(0); for (let i = 0; i < 4; i++) assert.ok(b.take(1000) <= 60);
  assert.equal(b.take(1000), 600); assert.ok(b.take(300_000) > 0); assert.equal(b.take(602_000), 0);
});

test('a hidden phone number is a contact detail, even if the model calls it an ID number', () => {
  const r = readResult(JSON.stringify({ clues: [{ id: 'a', type: 'id_number', value: 'Phone', evidence: [{ post: 'P1', quote: '[PHONE_1]' }] }, { id: 'b', type: 'id_number', value: 'Passport', evidence: [{ post: 'P1', quote: 'passport X1' }] }] }), [{ id: 'P1', platform: 'X', account: '', text: 'Call [PHONE_1], passport X1' }]);
  assert.deepEqual(r.clues.map(c => c.type), ['contact', 'id_number']);
});
