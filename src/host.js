// Tiến trình nền giữ các phiên Claude, ChatGPT và Gemini. App nối vào đây qua một đường ống riêng trên máy; app tắt, cập nhật hay lỗi thì phiên đang dở vẫn chạy.
// Chạy bằng chính file của app ở chế độ Node, nên không cần cài thêm gì. Không còn app nào nối vào và không còn phiên nào chạy thì tự thoát.
// Cách nói chuyện: mỗi dòng một JSON. App gửi { n, call, args }, ở đây trả { n, ok } hoặc { n, no }, và tự gửi { ev, args } khi có gì mới.
const { T } = require('./i18n');
const net = require('net'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const PROTO = Number(process.env.NAH_HOST_PROTO) || 1;      // đổi khi app cũ và app mới không còn hiểu nhau
const lines = (sock, fn) => { let buf = ''; sock.setEncoding('utf8'); sock.on('data', d => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch { continue; } fn(m); } }); };
module.exports = { PROTO, lines, info: data => path.join(data, 'host.json'), done: data => path.join(data, 'done.json') };
if (require.main !== module) return;

const CODE = require('./code');      // tính ngay lúc mở, trước khi có bản cập nhật nào thay file
const DATA = process.argv[2], INFO = module.exports.info(DATA), DONE = module.exports.done(DATA), token = crypto.randomBytes(24).toString('hex'), name = `nahcenter-${crypto.randomBytes(8).toString('hex')}`;
const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), name + '.sock');
const log = e => { try { fs.appendFileSync(path.join(DATA, 'host.log'), `${new Date().toISOString()} ${e?.stack || e}\n`); } catch {} };
process.on('uncaughtException', log); process.on('unhandledRejection', log);
let app = null, bye = null, up = false;
const tell = o => { if (app && !app.destroyed) app.write(JSON.stringify(o) + '\n'); };
const eng = require('./engines')({ data: DATA, env: require('./env'), version: process.argv[3] || '', send: (ev, ...args) => { tell({ ev, args }); if (ev === 'chat:end') rest(); }, onUsage: (...args) => tell({ ev: 'usage', args }), onIdle: finished, onStop: () => rest(), here: () => !!app });
// phiên chạy xong lúc app đang tắt: ghi lại để lần mở sau app báo
function finished(x) { let all = []; try { all = JSON.parse(fs.readFileSync(DONE, 'utf8')); } catch {} try { fs.writeFileSync(DONE, JSON.stringify([...all.filter(y => y.sid !== x.sid), x].slice(-50))); } catch (e) { log(e); } setTimeout(rest, 50); }
// Satellite đang bật thì ở lại thêm một lúc sau khi việc xong, để điện thoại còn nhận thông báo và xem được kết quả
const idle = () => up && !app && !eng.chats.size && !eng.hold();
function rest() { if (!idle()) return clearTimeout(bye); clearTimeout(bye); bye = setTimeout(() => { if (idle()) quit(); }, 1500); }
function quit() {
  try { if (JSON.parse(fs.readFileSync(INFO, 'utf8')).pid === process.pid) fs.rmSync(INFO, { force: true }); } catch {}
  if (process.platform !== 'win32') fs.rmSync(pipe, { force: true }); process.exit(0);
}
const own = {      // mấy lệnh này giữ nguyên qua mọi phiên bản, để app mới vẫn hỏi được tiến trình nền của bản cũ
  'host:who': () => ({ proto: PROTO, pid: process.pid, live: eng.live(), code: CODE }),
  'host:loose': () => { eng.loose(20000); return eng.live(); },      // giao diện vừa tải lại: để nó nhận lại các phiên
  'host:chats': () => [...eng.chats.values()].map(c => ({ id: c.id, pid: c.pid, distro: c.wsl?.distro || '' })),
  'host:lang': l => { T.set(l); return true; },
  // app bản mới xin thay: chỉ nhường khi không còn gì chạy dở và không còn thông báo nào đang đợi gửi
  'host:bow': () => { if (eng.live().length || eng.telling()) return false; eng.stopAll(); setTimeout(quit, 300); return true; },
  'host:stop': () => { eng.stopAll(); setTimeout(quit, 300); return true; },
};
const server = net.createServer(sock => {
  let me = false;
  sock.on('error', () => {});
  lines(sock, async m => {
    if (!me) { if (m.token !== token) return sock.destroy(); me = true; if (!m.peek) { T.set(m.lang); app?.destroy(); app = sock; clearTimeout(bye); } return void sock.write(JSON.stringify({ hi: true, proto: PROTO, pid: process.pid, code: CODE, ais: ['gpt', 'gem', 'sat'] }) + '\n'); }
    const f = own[m.call] || (sock === app && eng.calls[m.call]), back = o => { if (!sock.destroyed) sock.write(JSON.stringify({ n: m.n, ...o }) + '\n'); };
    if (!f) return back({ no: T('Không có lệnh này.') });
    try { back({ ok: await f(...(m.args || [])) ?? null }); } catch (e) { back({ no: e.message }); }
  });
  sock.on('close', () => { if (app === sock) { app = null; eng.loose(0); up = true; rest(); } });
});
server.on('error', e => { log(e); process.exit(1); });
server.listen(pipe, () => { fs.writeFileSync(INFO + '.moi', JSON.stringify({ pid: process.pid, pipe, token, proto: PROTO }), { mode: 0o600 }); fs.renameSync(INFO + '.moi', INFO); eng.warm(); setTimeout(() => { up = true; rest(); }, 15000); });
process.on('SIGTERM', () => { eng.stopAll(); quit(); });
