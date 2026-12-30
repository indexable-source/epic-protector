// Fetches your own posts from a platform into imports/<platform>.json. Drop that file on the page.
// Each connector asks "who owns this token" and reads only that account. It takes no username to look up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const get = async (url, token, init = {}) => {
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000), ...init, headers: { accept: 'application/json', 'user-agent': 'epic-protector', ...(token && { authorization: `Bearer ${token}` }), ...init.headers } });
  if (!r.ok) throw new Error(`${new URL(url).host} returned error ${r.status}. Check the token.`);
  return r.json();
};
const plain = html => String(html ?? '').replace(/<br\s*\/?>|<\/p>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const said = o => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('. ');

export const CONNECTORS = {
  github: { needs: ['GITHUB_TOKEN'], async read(env) {
    const base = env.GITHUB_API || 'https://api.github.com', me = await get(base + '/user', env.GITHUB_TOKEN);
    const repos = await get(base + '/user/repos?visibility=public&affiliation=owner&sort=updated&per_page=50', env.GITHUB_TOKEN);
    return { platform: 'GitHub', account: '@' + me.login, posts: [{ text: 'Profile. ' + said({ Name: me.name, Bio: me.bio, Company: me.company, Location: me.location, Email: me.email, Website: me.blog }) }, ...repos.map(r => ({ text: `Project ${r.name}. ${r.description || ''}`, date: r.pushed_at }))] };
  } },
  mastodon: { needs: ['MASTODON_URL', 'MASTODON_TOKEN'], async read(env) {
    const base = new URL(env.MASTODON_URL).origin, me = await get(base + '/api/v1/accounts/verify_credentials', env.MASTODON_TOKEN);
    const posts = await get(`${base}/api/v1/accounts/${encodeURIComponent(me.id)}/statuses?limit=40&exclude_reblogs=true`, env.MASTODON_TOKEN);
    return { platform: 'Mastodon', account: '@' + me.username, posts: [{ text: `Profile. ${me.display_name}. ${plain(me.note)}` }, ...posts.filter(p => ['public', 'unlisted'].includes(p.visibility)).map(p => ({ text: plain(p.content), date: p.created_at }))] };
  } },
  bluesky: { needs: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'], async read(env) {
    const base = env.BLUESKY_URL || 'https://bsky.social';
    const s = await get(base + '/xrpc/com.atproto.server.createSession', null, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD }) });
    const f = await get(`${base}/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(s.did)}&limit=100`, s.accessJwt);
    return { platform: 'Bluesky', account: '@' + s.handle, posts: f.feed.filter(x => !x.reason && x.post.author.did === s.did).map(x => ({ text: x.post.record.text, date: x.post.record.createdAt })) };
  } }
};

if (process.argv[1]?.replace(/\\/g, '/').endsWith('connectors/connect.mjs')) {
  const name = process.argv[2], c = Object.hasOwn(CONNECTORS, name ?? '') ? CONNECTORS[name] : null;
  if (!c) console.log(`Usage: npm run connect -- <platform>\n\n${Object.entries(CONNECTORS).map(([k, v]) => `  ${k.padEnd(10)} needs ${v.needs.join(' and ')}`).join('\n')}\n\nSet these in your shell. They are used once and are not saved.`);
  else {
    const missing = c.needs.filter(n => !process.env[n]);
    try {
      if (missing.length) throw new Error(`Set ${missing.join(' and ')} first.`);
      const out = await c.read(process.env), dir = fileURLToPath(new URL('../imports/', import.meta.url));
      mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}${name}.json`, JSON.stringify(out, null, 2));
      console.log(`Saved ${out.posts.length} posts to imports/${name}.json. Drop it on the page, then delete it.`);
    } catch (e) { console.error(e.message); process.exitCode = 1; }
  }
}
