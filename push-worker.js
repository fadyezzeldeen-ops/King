// سيرفر إشعارات ملك الاسكرينات (Cloudflare Worker)
// محتاج: KV binding اسمه KV ، وسرّين: OWNER_KEY (موبايل صاحب المحل) و SEND_KEY (لاب البيع)
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function vapidKeys(env) {
  let k = await env.KV.get('vapid', 'json');
  if (!k) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    k = { priv: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
    await env.KV.put('vapid', JSON.stringify(k));
  }
  return k;
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8));
}
// تشفير الرسالة (RFC 8291)
async function encrypt(sub, text) {
  const uaPub = unb64(sub.keys.p256dh), auth = unb64(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, join(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), asPub, data);
}
async function push(sub, message, vapid, subject) {
  const part = (o) => b64(enc.encode(JSON.stringify(o)));
  const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: subject });
  const key = await crypto.subtle.importKey('jwk', vapid.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: `vapid t=${unsigned}.${b64(sig)}, k=${vapid.pub}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' },
    body: await encrypt(sub, JSON.stringify(message))
  });
  return res.status;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!env.KV || !env.OWNER_KEY || !env.SEND_KEY) return reply({ error: 'ناقص KV أو OWNER_KEY أو SEND_KEY' }, 500);
    const url = new URL(request.url);
    const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    let pass = '';
    try { pass = decodeURIComponent(given); } catch (e) {}
    const owner = pass === env.OWNER_KEY, sender = owner || pass === env.SEND_KEY;
    const vapid = await vapidKeys(env);
    if (url.pathname === '/key') return reply({ key: vapid.pub });
    if (request.method !== 'POST') return reply({ ok: true });
    const body = await request.json().catch(() => ({}));
    let subs = (await env.KV.get('subs', 'json')) || [];
    if (url.pathname === '/subscribe') {
      if (!owner) return reply({ error: 'كلمة السر غلط' }, 401);
      const sub = body.subscription;
      if (!sub || !sub.endpoint || !sub.keys) return reply({ error: 'اشتراك ناقص' }, 400);
      if (!subs.some(s => s.endpoint === sub.endpoint)) {
        subs = subs.concat(sub).slice(-10);
        await env.KV.put('subs', JSON.stringify(subs));
      }
      if (!body.test) return reply({ ok: true });
      const status = await push(sub, { title: 'ملك الاسكرينات', body: '✅ الإشعارات اشتغلت' }, vapid, url.origin);
      return reply({ ok: status < 300, status });
    }
    if (url.pathname === '/send') {
      if (!sender) return reply({ error: 'كلمة السر غلط' }, 401);
      const message = { title: String(body.title || 'ملك الاسكرينات').slice(0, 100), body: String(body.body || '').slice(0, 600), tag: String(body.tag || Date.now()).slice(0, 200) };
      const results = await Promise.all(subs.map(s => push(s, message, vapid, url.origin).catch(() => 0)));
      const alive = subs.filter((s, i) => results[i] !== 404 && results[i] !== 410);
      if (alive.length !== subs.length) await env.KV.put('subs', JSON.stringify(alive));
      const sent = results.filter(r => r >= 200 && r < 300).length;
      // لو مفيش ولا إشعار وصل، اللاب يحتفظ بالرسالة ويعيد المحاولة
      return reply({ sent, total: alive.length }, sent || !alive.length ? 200 : 502);
    }
    return reply({ error: 'مش موجود' }, 404);
  }
};
