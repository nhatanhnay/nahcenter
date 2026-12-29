// Nối ra Nah Link, chương trình trung gian bạn tự chạy trên VPS (github.com/nhatanhnay/nahlink). Máy này gọi ra và giữ một đường nối, nên nhà không phải mở cổng nào.
// Tin nhắn với điện thoại mã hóa AES-256-GCM bằng khóa riêng của từng thiết bị; Nah Link chỉ chuyển. Khóa đó sinh trên điện thoại và được gửi sang bọc trong mã ghép, mà mã ghép không đi qua Nah Link.
const { T } = require('../i18n');
const crypto = require('crypto'), http = require('http'), https = require('https');
const SALT = 'nah-link', ROUNDS = 600000, ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';      // không có I, L, O, U cho khỏi nhầm

const aad = (...x) => Buffer.from(x.join('|'));
const seal = (key, o, tag) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(tag); return Buffer.concat([iv, c.update(JSON.stringify(o), 'utf8'), c.final(), c.getAuthTag()]).toString('base64url'); };
const open = (key, s, tag) => { try { const b = Buffer.from(String(s), 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(tag); d.setAuthTag(b.subarray(-16)); return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8')); } catch { return null; } };
// 12 ký tự là 60 bit, lại qua 600.000 vòng PBKDF2: ai ghi lại được tin ghép cũng không dò ra nổi
const newCode = () => Array.from({ length: 12 }, () => ABC[crypto.randomInt(32)]).join('');
const stretch = code => new Promise((ok, no) => crypto.pbkdf2(code, SALT, ROUNDS, 32, 'sha256', (e, k) => e ? no(e) : ok(k)));
// "https://link.tenmien.com#khóa", đúng như cai.sh in ra
function parse(s) { const m = /^(https?):\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(:\d+)?\/?#([0-9a-f]{32,128})$/i.exec(String(s || '').trim()); if (!m || (m[1].toLowerCase() === 'http' && !/^(localhost|127\.0\.0\.1)$/i.test(m[2]))) return null; return { url: `${m[1]}://${m[2]}${m[3] || ''}`.toLowerCase(), key: m[4].toLowerCase() }; }

// at: { url, key, room }. page(): trang cho điện thoại { hash, files }. onMessage(m) trả về chuỗi để đưa lại cho điện thoại
function link({ at, page, onMessage, onHub = () => {} }) {
  let state = 'connecting', failed = '', cur = null, timer = null, quiet = null, wait = 1000, off = false, sent = '';
  const head = { Authorization: 'Bearer ' + at.key, 'X-Room': at.room }, web = at.url.startsWith('https:') ? https : http, agent = new web.Agent({ keepAlive: true, maxSockets: 6 });
  const post = (p, o) => new Promise((yes, no) => { const b = JSON.stringify(o), q = web.request(at.url + p, { method: 'POST', agent, timeout: 20000, headers: { ...head, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) } }, r => { r.resume(); r.on('end', () => r.statusCode === 200 ? yes() : no(new Error(String(r.statusCode)))); }); q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', no); q.end(b); });
  const why = e => /ENOTFOUND|EAI_AGAIN/.test(e.code) ? T('Không tìm thấy địa chỉ này. Kiểm tra tên miền hoặc mạng.') : e.code === 'ECONNREFUSED' ? T('VPS không nhận kết nối. Kiểm tra Nah Link và cổng 443.') : /ETIMEDOUT|timeout|EHOSTUNREACH|ENETUNREACH/.test(e.code + e.message) ? T('VPS không trả lời. Kiểm tra tường lửa có mở cổng 443 chưa.') : /CERT|SSL|TLS|self.signed|altname/i.test(e.code + e.message) ? T('Trang chưa có chứng chỉ https đúng. Vừa cài xong thì đợi một phút.') : e.message;
  function again(msg, slow) { clearTimeout(quiet); cur?.destroy(); cur = null; if (off) return; state = 'connecting'; if (msg) failed = msg; clearTimeout(timer); timer = setTimeout(dial, slow ? 30000 : wait); wait = Math.min(wait * 2, 30000); }
  const beat = q => { clearTimeout(quiet); quiet = setTimeout(() => q.destroy(new Error('timeout')), 50000); };      // Nah Link gửi một dòng trống mỗi 20 giây
  async function publish(have) { const p = page(); sent = p.hash; if (have !== p.hash) await post('/pc/trang', p); }
  function dial() {
    if (off) return; let done = false; const end = (m, slow) => { if (!done) { done = true; if (cur === q || !cur) again(m, slow); } };
    const q = web.get(at.url + '/pc/nghe', { agent: false, timeout: 15000, headers: head }, r => {
      if (r.statusCode === 401) { r.resume(); return end(T('Khóa nối không đúng. Lấy lại mã nối trên VPS bằng lệnh có --new-key.'), true); }
      if (r.statusCode !== 200 || !/ndjson/.test(r.headers['content-type'] || '')) { r.resume(); return end(r.statusCode >= 502 ? T('Trên VPS, Nah Link đang không chạy.') : T('Địa chỉ này trả lời nhưng không phải Nah Link.')); }
      q.setTimeout(0); beat(q); let buf = ''; r.setEncoding('utf8');
      r.on('data', d => {
        beat(q); buf += d; if (buf.length > 1e6) return q.destroy();
        for (let i; (i = buf.indexOf('\n')) >= 0;) {
          const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l) continue; let m; try { m = JSON.parse(l); } catch { continue; }
          if (m.nahLink) onHub(m.nahLink), publish(m.page).then(() => { if (cur === q) { state = 'on'; failed = ''; wait = 1000; } }, e => q.destroy(e));
          else if (m.i) onMessage(m.m).then(x => post('/pc/dap', { i: m.i, m: x })).catch(() => {});
        }
      });
      r.on('close', () => end()); r.on('error', () => {});
    });
    cur = q; q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', e => end(why(e))); q.on('close', () => end());
  }
  dial();
  return { route: () => ({ state, url: at.url, failed }), refresh() { if (state === 'on' && page().hash !== sent) publish().catch(() => {}); }, stop() { off = true; clearTimeout(timer); clearTimeout(quiet); cur?.destroy(); agent.destroy(); } };
}
module.exports = { link, parse, seal, open, aad, newCode, stretch };
