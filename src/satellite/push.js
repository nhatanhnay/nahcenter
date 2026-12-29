// Gửi thông báo tới thiết bị đã bật, theo chuẩn Web Push (RFC 8030, 8291, 8292), chỉ dùng crypto có sẵn của Node.
// Tin đi qua máy chủ thông báo của hãng làm trình duyệt (Chrome: Google, Edge: Microsoft). Nội dung được mã hóa ngay tại đây bằng khóa
// của thiết bị nhận, nên hãng chỉ biết lúc gửi, cỡ tin và thiết bị nào nhận.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const b64 = b => Buffer.from(b).toString('base64url'), raw = s => Buffer.from(String(s || ''), 'base64url');

// Chỉ gửi tới máy chủ thông báo thật, để không ai mượn Satellite gọi tới địa chỉ khác
const HOSTS = [/^fcm\.googleapis\.com$/, /\.notify\.windows\.com$/, /\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/];
function valid(sub) {
  try {
    const u = new URL(sub.endpoint), p = raw(sub.p256dh);
    return u.protocol === 'https:' && !u.port && HOSTS.some(h => h.test(u.hostname)) && sub.endpoint.length < 2000 && p.length === 65 && p[0] === 4 && raw(sub.auth).length === 16;
  } catch { return false; }
}

function encrypt(sub, text, { salt = crypto.randomBytes(16), key } = {}) {
  const me = crypto.createECDH('prime256v1'); if (key) me.setPrivateKey(key); else me.generateKeys();
  const theirs = raw(sub.p256dh), mine = me.getPublicKey(), hkdf = (s, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, s, info, n));
  const ikm = hkdf(raw(sub.auth), me.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12));
  const size = Buffer.alloc(4); size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([mine.length]), mine, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

module.exports = function push(dir, { fetch = globalThis.fetch, waits = [0, 5e3, 30e3, 120e3] } = {}) {
  const file = path.join(dir, 'khoa-thong-bao.json'); let jwk;
  try { jwk = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(jwk), { mode: 0o600 });
  }
  const priv = crypto.createPrivateKey({ key: jwk, format: 'jwk' }), pub = b64(Buffer.concat([Buffer.from([4]), raw(jwk.x), raw(jwk.y)]));
  function vapid(endpoint) {
    const body = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://localhost' }].map(o => b64(JSON.stringify(o))).join('.');
    return `vapid t=${body}.${b64(crypto.sign('sha256', Buffer.from(body), { key: priv, dsaEncoding: 'ieee-p1363' }))}, k=${pub}`;
  }
  return {
    key: pub,
    // 'ok', 'gone' (thiết bị đã tắt thông báo) hoặc 'fail'. still: còn đáng gửi không, hỏi lại trước mỗi lần thử
    async send(sub, note, { ttl = 3600, topic = '', still = () => true } = {}) {
      for (const w of waits) {
        if (w) await new Promise(r => setTimeout(r, w)); if (!still()) return 'fail';
        try {
          const r = await fetch(sub.endpoint, { method: 'POST', body: encrypt(sub, JSON.stringify(note)), redirect: 'error', signal: AbortSignal.timeout(15000),
            headers: { Authorization: vapid(sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high', ...(topic ? { Topic: topic } : {}) } });
          if (r.ok) return 'ok'; if (r.status === 404 || r.status === 410) return 'gone';
          if (r.status < 500 && r.status !== 429) { console.error(`Máy chủ thông báo từ chối: ${r.status}`); return 'fail'; }
        } catch {}
      }
      return 'fail';
    },
  };
};
Object.assign(module.exports, { valid, encrypt });
