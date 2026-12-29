// Trang cho điện thoại. Mọi thiết bị phải ghép bằng mã 6 số trước khi thấy gì; không có lệnh nào điều khiển phiên.
const { T } = require('../i18n');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { valid } = require('./push');
const WEB = path.join(__dirname, 'web');
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json; charset=utf-8' };
const FILES = new Map(['index.html', 'app.js', 'en.js', 'i18n.js', 'style.css', 'sw.js', 'app.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-mask.png', 'icon-badge.png'].map(f => [f === 'index.html' ? '/' : '/' + f, f]));
const HEAD = { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' };
const COOKIE = '__Host-nah', CODE_LIFE = 5 * 60e3, TRIES = 5;
const hash = s => crypto.createHash('sha256').update(s).digest('hex'), same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const nameOf = ua => /Android/i.test(ua) ? T('Điện thoại Android') : /iPhone/i.test(ua) ? 'iPhone' : /iPad/i.test(ua) ? 'iPad' : /Windows/i.test(ua) ? T('Máy Windows') : /Macintosh/i.test(ua) ? T('Máy Mac') : /Linux/i.test(ua) ? T('Máy Linux') : T('Thiết bị khác');
const body = q => new Promise((yes, no) => { let b = ''; q.setEncoding('utf8'); q.on('data', d => { b += d; if (b.length > 4000) { no(new Error('dài quá')); q.destroy(); } }); q.on('end', () => { try { yes(JSON.parse(b || '{}')); } catch (e) { no(e); } }); q.on('error', no); });

module.exports = function server({ look, dir, port, push }) {
  // thiết bị đã ghép: chỉ lưu dấu băm của khóa. push: nơi nhận thông báo và những gì thiết bị đó muốn được báo
  const file = path.join(dir, 'thiet-bi.json'); let list = [], code = null;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.moi', JSON.stringify(list, null, 2), { mode: 0o600 }); fs.renameSync(file + '.moi', file); };
  const find = key => { const h = hash(String(key || '')); let got = null; for (const d of list) if (same(h, d.hash)) got = d; return got; };
  const live = () => code && Date.now() < code.until ? code : null;
  async function deliver(d, a, ttl) {
    const sub = d.push.sub, got = await push.send(sub, a.note, { ttl, topic: a.topic, still: a.still });
    if (got === 'gone' && d.push?.sub.endpoint === sub.endpoint) { delete d.push; save(); } return got;
  }

  const send = (r, status, o, more) => { r.writeHead(status, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...more }); r.end(JSON.stringify(o)); };
  async function answer(q, r) {
    const url = q.url.split('?')[0], post = q.method === 'POST', me = find(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(q.headers.cookie || '')?.[1]);
    // trang web khác không gửi được kiểu application/json sang đây nếu không được phép, và ở đây không cho phép ai
    if (post && !/^application\/json/.test(q.headers['content-type'] || '')) return send(r, 403, {});
    if (post && url === '/api/pair') {
      const got = String((await body(q)).code || '').replace(/\D/g, ''), c = live();
      if (!c) return send(r, 410, { error: T('Mã đã hết hạn. Lấy mã mới trong Nah Center.') });
      if (!same(got, c.text)) { if (--c.left <= 0) { code = null; return send(r, 410, { error: T('Sai nhiều lần nên mã đã bị hủy. Lấy mã mới trong Nah Center.') }); } return send(r, 400, { error: T`Mã chưa đúng, còn ${c.left} lần thử.` }); }
      code = null; const key = crypto.randomBytes(32).toString('base64url'); list.push({ id: crypto.randomBytes(6).toString('hex'), name: nameOf(q.headers['user-agent'] || ''), at: Date.now(), hash: hash(key) }); save();
      return send(r, 200, { ok: true }, { 'Set-Cookie': `${COOKIE}=${key}; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Strict` });
    }
    if (url.startsWith('/api/')) {
      if (!me) return send(r, 401, { pair: true }); const wants = () => ({ key: push.key, want: me.push?.want || null });
      if (!post && url === '/api/look') return send(r, 200, { ...look(), lang: T.lang() });
      if (!post && url === '/api/push') return send(r, 200, wants());
      if (post && url === '/api/push') {
        const { sub, want } = await body(q); if (!valid(sub)) return send(r, 400, { error: T('Trình duyệt này dùng máy chủ thông báo chưa được hỗ trợ.') });
        me.push = { sub: { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, want: { need: !!want?.need, done: !!want?.done } }; save(); return send(r, 200, wants());
      }
      if (post && url === '/api/push/off') { delete me.push; save(); return send(r, 200, wants()); }
      if (post && url === '/api/push/test') return send(r, 200, { sent: me.push ? await deliver(me, { note: { tag: 'thu', title: 'Nah Satellite', body: T('Thông báo đã bật trên thiết bị này.') } }, 60) : 'gone' });
      return send(r, 404, {});
    }
    const f = FILES.get(url); if (!f || (q.method !== 'GET' && q.method !== 'HEAD')) return send(r, 404, {});
    let b = fs.readFileSync(f === 'i18n.js' ? path.join(__dirname, '..', f) : path.join(WEB, f));
    if (f === 'index.html') b = String(b).replace('lang="vi"', `lang="${T.lang()}"`); else if (f === 'app.webmanifest') b = JSON.stringify({ ...JSON.parse(b), lang: T.lang(), description: T('Xem mọi project trong Nah Center') });
    r.writeHead(200, { ...HEAD, 'Content-Type': TYPE[f.split('.').pop()], 'Cache-Control': 'no-cache' }); r.end(q.method === 'HEAD' ? undefined : b);
  }
  const s = http.createServer((q, r) => { answer(q, r).catch(() => { if (!r.headersSent) send(r, 400, {}); }); });
  return {
    start: () => new Promise((yes, no) => { s.once('error', no); s.listen(port, '127.0.0.1', () => { s.off('error', no); yes(s.address().port); }); }),
    stop() { s.close(); s.closeAllConnections(); },
    newCode() { code = { text: String(crypto.randomInt(1e6)).padStart(6, '0'), until: Date.now() + CODE_LIFE, left: TRIES }; },
    code: () => { const c = live(); return c && { text: c.text, until: c.until }; },
    devices: () => list.map(({ id, name, at, push }) => ({ id, name, at, push: !!push })),
    drop(id) { list = list.filter(d => d.id !== id); save(); },
    tell: a => Promise.all(list.filter(d => d.push?.want?.[a.kind]).map(d => deliver(d, a, a.kind === 'need' ? 4 * 3600 : 3600))),
  };
};
