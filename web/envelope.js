// Encryption between the browser and the private node. Runs in both, using WebCrypto only.
// Each request makes a new key pair, so one leaked request key opens one request.
const te = new TextEncoder(), td = new TextDecoder();
const curve = { name: 'ECDH', namedCurve: 'P-256' };
const BLOCK = 4096;

export const b64 = bytes => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
export const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export const hash = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? te.encode(data) : data))].map(b => b.toString(16).padStart(2, '0')).join('');

// Padding hides the exact length from the relay.
function pad(text) {
  const raw = te.encode(text), out = new Uint8Array(Math.ceil((raw.length + 4) / BLOCK) * BLOCK);
  new DataView(out.buffer).setUint32(0, raw.length);
  out.set(raw, 4);
  return out;
}
function unpad(buf) {
  const n = new DataView(buf).getUint32(0);
  if (n > buf.byteLength - 4) throw new Error('bad padding');
  return td.decode(new Uint8Array(buf, 4, n));
}

async function keysFor(privateKey, publicKey, epk, nodeKey) {
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const make = way => crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: te.encode(`epic-protector/1 ${way} ${epk} ${nodeKey}`) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { request: await make('request'), response: await make('response') };
}
// The header is readable but cannot be changed: it is checked when the message is opened.
const header = m => te.encode(JSON.stringify([m.v, m.keyId, m.policyId, m.ts, m.epk]));

export async function newNodeKey() {
  const pair = await crypto.subtle.generateKey(curve, false, ['deriveBits']); // the private key cannot be exported
  const publicKey = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { privateKey: pair.privateKey, publicKey, keyId: (await hash(publicKey)).slice(0, 16) };
}

export async function seal(info, message, now = Date.now()) {
  const nodePub = await crypto.subtle.importKey('raw', unb64(info.publicKey), curve, false, []);
  const pair = await crypto.subtle.generateKey(curve, false, ['deriveBits']);
  const out = { v: 1, keyId: info.keyId, policyId: info.policyId, ts: now, epk: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
  const keys = await keysFor(pair.privateKey, nodePub, out.epk, info.publicKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  out.iv = b64(iv);
  out.ct = b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header(out) }, keys.request, pad(JSON.stringify(message))));
  return { envelope: out, responseKey: keys.response };
}

export async function open(nodeKey, m) {
  const epub = await crypto.subtle.importKey('raw', unb64(m.epk), curve, false, []);
  const keys = await keysFor(nodeKey.privateKey, epub, m.epk, nodeKey.publicKey);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m.iv), additionalData: header(m) }, keys.request, unb64(m.ct));
  return { message: JSON.parse(unpad(plain)), responseKey: keys.response };
}

export async function sealReply(key, reply) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pad(JSON.stringify(reply)))) };
}
export async function openReply(key, r) {
  return JSON.parse(unpad(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(r.iv) }, key, unb64(r.ct))));
}
