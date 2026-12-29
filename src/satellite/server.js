// Trang cho điện thoại. Mọi thiết bị phải ghép bằng mã trước khi thấy gì. Trả lời và duyệt chỉ chạy với thiết bị có ctl, bật ở máy tính.
// Hai đường vào: qua Tailscale thì điện thoại gọi thẳng vào cổng ở đây, giữ khóa trong cookie; qua Nah Link (link.js) thì chỉ nhận tin đã mã hóa.
const { T } = require('../i18n');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { valid } = require('./push'), L = require('./link');
const WEB = path.join(__dirname, 'web');
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json; charset=utf-8' };
const FILES = new Map(['index.html', 'app.js', 'chat.js', 'en.js', 'i18n.js', 'style.css', 'sw.js', 'app.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-mask.png', 'icon-badge.png', 'khung.html'].map(f => [f === 'index.html' ? '/' : '/' + f, f]));
const HEAD = { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; frame-src 'self' blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' };
// khung cho file HTML: chạy ở một nguồn riêng không tên, không thấy khóa, cookie hay trang Satellite, và không ra được mạng
const FRAME = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
// đọc sẵn vào bộ nhớ, để một tiến trình nền luôn đưa ra trọn một bản. V: dấu của bản này, điện thoại thấy khác thì tự tải lại trang
const SRC = new Map([...FILES.values()].map(f => [f, fs.readFileSync(f === 'i18n.js' ? path.join(__dirname, '..', f) : path.join(WEB, f))]));
const V = [...SRC].reduce((h, [f, b]) => h.update(f + '\0').update(b), crypto.createHash('sha256')).digest('hex').slice(0, 12);
const COOKIE = '__Host-nah', CODE_LIFE = 5 * 60e3, TRIES = 5, IDLE = 90 * 86400e3;
const hash = s => crypto.createHash('sha256').update(s).digest('hex'), same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const nameOf = ua => /Android/i.test(ua) ? T('Điện thoại Android') : /iPhone/i.test(ua) ? 'iPhone' : /iPad/i.test(ua) ? 'iPad' : /Windows/i.test(ua) ? T('Máy Windows') : /Macintosh/i.test(ua) ? T('Máy Mac') : /Linux/i.test(ua) ? T('Máy Linux') : T('Thiết bị khác');
const body = q => new Promise((yes, no) => { let b = ''; q.setEncoding('utf8'); q.on('data', d => { b += d; if (b.length > 40000) { no(new Error('dài quá')); q.destroy(); } }); q.on('end', () => { try { yes(JSON.parse(b || '{}')); } catch (e) { no(e); } }); q.on('error', no); });

module.exports = function server({ look, dir, port, push, talk }) {
  // thiết bị đã ghép. Qua Tailscale: hash là dấu băm của khóa. Qua Nah Link: key là khóa mã hóa chung. push: nơi nhận thông báo và những gì thiết bị đó muốn được báo
  const file = path.join(dir, 'thiet-bi.json'); let list = [], code = null;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.moi', JSON.stringify(list, null, 2), { mode: 0o600 }); fs.renameSync(file + '.moi', file); };
  // 90 ngày không dùng thì tự gỡ
  const used = d => { const now = Date.now(); if (now - (d.seen || d.at) > 3600e3) { d.seen = now; save(); } return d; }, fresh = () => { const l = list.filter(d => Date.now() - (d.seen || d.at) < IDLE); if (l.length !== list.length) { list = l; save(); } }; fresh();
  const find = key => { const h = hash(String(key || '')); let got = null; for (const d of list) if (d.hash && same(h, d.hash)) got = d; return got; };
  const live = () => code && Date.now() < code.until ? code : null;
  const add = (ua, o) => { fresh(); const d = { id: crypto.randomBytes(6).toString('hex'), name: nameOf(ua), at: Date.now(), ...o }; list.push(d); save(); return d; };
  async function deliver(d, a, ttl) {
    const sub = d.push.sub, got = await push.send(sub, a.note, { ttl, topic: a.topic, still: a.still });
    if (got === 'gone' && d.push?.sub.endpoint === sub.endpoint) { delete d.push; save(); } return got;
  }
  // những gì một thiết bị đã ghép gọi được, đi đường nào cũng vậy: [mã trạng thái, trả lời]
  async function api(me, post, url, o, lane) {
    const wants = () => ({ key: push.key, want: me.push?.want || null });
    if (!post && url === '/api/look') return [200, { ...look(), lang: T.lang(), v: V }];
    if (!post && url === '/api/push') return [200, wants()];
    if (post && url === '/api/push') {
      const { sub, want } = o; if (!valid(sub)) return [400, { error: T('Trình duyệt này dùng máy chủ thông báo chưa được hỗ trợ.') }];
      me.push = { sub: { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, want: { need: !!want?.need, done: !!want?.done } }; save(); return [200, wants()];
    }
    if (post && url === '/api/push/off') { delete me.push; save(); return [200, wants()]; }
    if (post && url === '/api/push/test') return [200, { sent: me.push ? await deliver(me, { note: { tag: 'thu', title: 'Nah Satellite', body: T('Thông báo đã bật trên thiết bị này.') } }, 60) : 'gone' }];
    if (post && url === '/api/chat') return talk.chat(me, o);
    if (post && url === '/api/step') return talk.step(o);
    if (post && url === '/api/outs') return talk.outs(o, lane);
    if (post && url === '/api/file') return talk.file(o, lane);
    if (post && url === '/api/project') return talk.project(o);
    if (post && url === '/api/say') return talk.say(me, o);
    if (post && url === '/api/answer') return talk.answer(me, o);
    return [404, {}];
  }

  // ---------- qua Nah Link ----------
  // ai đó ghi lại tin cũ rồi gửi lại thì bị bỏ qua: tin quá 90 giây là hết hạn, trong 90 giây thì mỗi mã tin chỉ nhận một lần
  const ids = new Map(), once = (d, i) => { const l = ids.get(d) || []; if (typeof i !== 'string' || i.length < 16 || l.includes(i)) return false; l.push(i); if (l.length > 400) l.shift(); ids.set(d, l); return true; };
  // file đi từng khúc vì mỗi tin qua Nah Link có hạn; Nah Link bản đầu nhận khúc nhỏ hơn và chưa cho trang hiện ảnh
  let hub = 1; const lane = () => hub > 1 ? { max: 25, part: 400e3 } : { max: 25, part: 140e3, old: true };
  async function relay(m) {
    let o; try { o = JSON.parse(m); } catch { return '{}'; } if (!o || typeof o !== 'object') return '{}';
    if (o.p) {      // ghép: chỉ mở được bằng khóa suy ra từ mã đang hiện trên máy tính
      const c = live(); if (!c?.key) return JSON.stringify({ no: 'code' }); const key = await c.key, x = L.open(key, o.p, L.aad('ghep')); if (!x || code !== c) return JSON.stringify({ no: 'code' });
      const k = Buffer.from(String(x.k), 'base64url'); if (k.length !== 32) return '{}'; code = null; const d = add(String(x.ua), { link: true, key: k.toString('base64url') }); return JSON.stringify({ c: L.seal(k, { id: d.id }, L.aad('ghep-xong')) });
    }
    const d = list.find(x => x.link && x.id === o.d); if (!d) return JSON.stringify({ no: 'device' });
    const k = Buffer.from(d.key, 'base64url'), x = L.open(k, o.c, L.aad('di', d.id)); if (!x) return JSON.stringify({ no: 'device' }); if (!once(d.id, x.i)) return '{}';
    const back = (s, j) => JSON.stringify({ c: L.seal(k, { s, j }, L.aad('ve', d.id, x.i)) }); if (!(Math.abs(x.t - Date.now()) < 90e3)) return back(425, { at: Date.now() });      // đồng hồ điện thoại lệch: cho nó biết giờ ở đây để gửi lại
    used(d); try { return back(...await api(d, !!x.post, String(x.url), x.o || {}, lane())); } catch { return back(400, {}); }
  }

  // ---------- qua Tailscale ----------
  const send = (r, status, o, more) => { r.writeHead(status, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...more }); r.end(JSON.stringify(o)); };
  async function answer(q, r) {
    const url = q.url.split('?')[0], post = q.method === 'POST', me = find(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(q.headers.cookie || '')?.[1]);
    // trang web khác không gửi được kiểu application/json sang đây nếu không được phép, và ở đây không cho phép ai
    if (post && !/^application\/json/.test(q.headers['content-type'] || '')) return send(r, 403, {});
    if (post && url === '/api/pair') {
      const got = String((await body(q)).code || '').replace(/\D/g, ''), c = live();
      if (!c || c.key) return send(r, 410, { error: T('Mã đã hết hạn. Lấy mã mới trong Nah Center.') });
      if (!same(got, c.text)) { if (--c.left <= 0) { code = null; return send(r, 410, { error: T('Sai nhiều lần nên mã đã bị hủy. Lấy mã mới trong Nah Center.') }); } return send(r, 400, { error: T`Mã chưa đúng, còn ${c.left} lần thử.` }); }
      code = null; const key = crypto.randomBytes(32).toString('base64url'); add(q.headers['user-agent'] || '', { hash: hash(key) });
      return send(r, 200, { ok: true }, { 'Set-Cookie': `${COOKIE}=${key}; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Strict` });
    }
    if (url.startsWith('/api/')) { if (!me) return send(r, 401, { pair: true }); return send(r, ...await api(used(me), post, url, post ? await body(q) : {}, { max: 100, part: 2e6 })); }
    const f = FILES.get(url); if (!f || (q.method !== 'GET' && q.method !== 'HEAD')) return send(r, 404, {});
    const b = web(f, 'tail'); r.writeHead(200, { ...HEAD, 'Content-Type': TYPE[f.split('.').pop()], ...(f === 'khung.html' ? { 'Content-Security-Policy': FRAME } : {}), 'Cache-Control': 'no-cache' }); r.end(q.method === 'HEAD' ? undefined : b);
  }
  function web(f, way) {
    const b = SRC.get(f);
    return f === 'index.html' ? String(b).replace('lang="vi"', `lang="${T.lang()}" data-way="${way}" data-v="${V}"`) : f === 'app.webmanifest' ? JSON.stringify({ ...JSON.parse(b), lang: T.lang(), description: T('Xem mọi project trong Nah Center') }) : b;
  }
  let s = null, kept = {};
  return {
    start: () => new Promise((yes, no) => { s = http.createServer((q, r) => { answer(q, r).catch(() => { if (!r.headersSent) send(r, 400, {}); }); }); s.once('error', no); s.listen(port, '127.0.0.1', () => { s.off('error', no); yes(s.address().port); }); }),
    stop() { s?.close(); s?.closeAllConnections(); s = null; },
    relay, hub(v) { hub = v; },
    // cả trang gói lại để đưa lên Nah Link
    page() { if (kept.lang === T.lang()) return kept.page; const files = {}; for (const [u, f] of FILES) files[u] = { type: TYPE[f.split('.').pop()], data: Buffer.from(web(f, 'link')).toString('base64'), csp: f === 'khung.html' ? FRAME : HEAD['Content-Security-Policy'] }; kept = { lang: T.lang(), page: { hash: hash(JSON.stringify(files)), files } }; return kept.page; },
    newCode(way) { code = way === 'link' ? { text: L.newCode(), until: Date.now() + CODE_LIFE } : { text: String(crypto.randomInt(1e6)).padStart(6, '0'), until: Date.now() + CODE_LIFE, left: TRIES }; if (way === 'link') code.key = L.stretch(code.text); },
    code: () => { const c = live(); return c && { text: c.text, until: c.until }; }, noCode() { code = null; },
    devices: () => { fresh(); return list.map(({ id, name, at, push, link, seen, ctl }) => ({ id, name, ctl: !!ctl, at, seen: seen || at, push: !!push, link: !!link })); },
    ctl(id, v) { const d = list.find(d => d.id === id); if (d) { d.ctl = v; save(); } },
    drop(id) { list = list.filter(d => d.id !== id); ids.delete(id); save(); },
    tell: a => Promise.all(list.filter(d => d.push?.want?.[a.kind]).map(d => deliver(d, a, a.kind === 'need' ? 4 * 3600 : 3600))),
  };
};
