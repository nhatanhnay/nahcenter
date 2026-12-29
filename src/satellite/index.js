// Nah Satellite: xem các project này từ điện thoại hay máy khác, đọc hội thoại, và trả lời hay duyệt nếu bạn bật cho thiết bị đó. Mặc định tắt.
// Nằm trong tiến trình nền, nên app đã đóng mà phiên còn chạy thì điện thoại vẫn xem được và vẫn được báo.
// Điện thoại vào bằng một trong hai đường: Tailscale (chỉ nghe trên 127.0.0.1, Tailscale đưa vào), hoặc Nah Link trên VPS của bạn (máy này gọi ra). Thiết bị nào cũng phải ghép bằng mã trước.
const { T } = require('../i18n'), L = require('./link');
// nạp hết từ đầu: app cập nhật thay file trong lúc tiến trình nền còn chạy, nạp dần thì thành nửa bản cũ nửa bản mới
const makeTalk = require('./talk'), makePush = require('./push'), makeLook = require('./look'), makeServer = require('./server'), makeAlerts = require('./alerts'), qrOf = require('./qr');
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const PORT = Number(process.env.NAH_SAT_PORT) || 4874, EVERY = 2000, STAY = 30 * 60e3;      // STAY: app đang tắt mà việc vừa xong thì ở lại thêm chừng này cho điện thoại xem kết quả

module.exports = function satellite({ data, chats, live, here, engine = {}, send, onRest = () => {} }) {
  const file = path.join(data, 'state.json'), dir = path.join(data, 'satellite'), WAY = path.join(dir, 'duong.json');
  let way = { way: 'tail' }; try { way = { ...way, ...JSON.parse(fs.readFileSync(WAY, 'utf8')) }; } catch {}      // { way: 'tail' | 'link', url, key, room }
  const talk = makeTalk({ dir, data, chats, calls: engine, send, here });
  const keep = o => { way = { ...way, ...o }; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(WAY + '.moi', JSON.stringify(way), { mode: 0o600 }); fs.renameSync(WAY + '.moi', WAY); };
  let on = false, up = null, error = '', timer = null, again = null, tabs = null, state = {}, stamp = '', busy = false, endAt = 0, sending = 0; const ended = new Map();
  function saved() { try { const s = fs.statSync(file), k = s.mtimeMs + ' ' + s.size; if (k !== stamp) { state = JSON.parse(fs.readFileSync(file, 'utf8')); stamp = k; } } catch {} return state; }
  function turn() {
    const run = new Set(live().map(x => x.id)), all = [...chats.values()];
    if (busy && !run.size) endAt = Date.now(); busy = !!run.size; if (!here()) tabs = null;
    for (const c of all) if (run.has(c.id)) ended.delete(c.sid || c.id);
    up.last = up.look({ app: here(), tabs, state: saved(), ended,
      live: all.map(c => ({ sid: c.sid || c.id, cwd: c.cwd, title: c.title || c.wish || '', busy: run.has(c.id), since: c.turn ? c.since : 0, asks: [...c.asks.values()].map(a => a.show.name), bad: !!c.said?.bad })) });
    up.step(up.look.watch); up.link?.refresh(); if (!here() && !chats.size) onRest();
  }
  function start() {
    if (up) return; const push = makePush(dir), look = makeLook(talk.learn); error = '';
    const srv = makeServer({ dir, port: PORT, push, talk, look: () => up.last });
    up = { srv, look, step: makeAlerts(a => { sending++; srv.tell(a).finally(() => sending--); }), last: null }; turn(); timer = setInterval(turn, EVERY); enter();
  }
  function enter() { if (way.way === 'tail') listen(); else if (way.url) up.link = L.link({ at: way, page: up.srv.page, onMessage: up.srv.relay, onHub: up.srv.hub }); }
  function exit() { clearTimeout(again); error = ''; up?.link?.stop(); if (up) up.link = null; up?.srv.stop(); up?.srv.noCode(); }
  // cổng cố định vì Tailscale nhớ nó; app khác đang giữ thì thử lại
  function listen() { const s = up?.srv; if (!s || way.way !== 'tail') return; s.start().then(() => { error = ''; }, e => { if (up?.srv !== s || way.way !== 'tail') return; error = e.code === 'EADDRINUSE' ? T`Cổng ${PORT} đang bị app khác dùng. Tắt app đó, Nah Center sẽ tự thử lại.` : e.message; again = setTimeout(listen, 5000); }); }
  function stop() { clearInterval(timer); exit(); up = null; tabs = null; }
  const net = require('./tailscale')(PORT);
  const calls = {
    'sat:state': () => ({ on, tabs: !!tabs }),
    'sat:set': async v => { on = !!v; if (on) start(); else { stop(); await net.unlink(); } return { on }; },
    'sat:tabs': l => { if (on) tabs = Array.isArray(l) ? l : null; return true; },
    // mọi thứ bảng "Xem trên điện thoại" cần. fresh: lấy mã ghép mới
    'sat:info': async fresh => {
      if (!on || !up) return { on: false }; if (fresh) up.srv.newCode(way.way); const route = way.way === 'tail' ? await net.route() : up.link ? up.link.route() : { state: 'none' }; if (!up) return { on: false };
      const code = up.srv.code(); return { on, way: way.way, error, route, devices: up.srv.devices(), log: talk.log(), code, qr: route.state === 'on' && code ? qrOf(`${route.url}/#ma=${code.text}${way.way === 'link' ? '.' + way.room : ''}`) : null, get: way.way === 'tail' ? qrOf('https://tailscale.com/download') : null };
    },
    // đổi đường vào. at: mã nối "https://địa-chỉ#khóa" mà Nah Link in ra; '' là quên Nah Link đang dùng
    'sat:way': async (w, at) => {
      const o = at ? L.parse(at) : null; if (at && !o) return { error: T('Mã nối chưa đúng. Nó có dạng https://địa-chỉ#khóa, chép nguyên dòng mà Nah Link in ra.') };
      exit(); if (w === 'link' && way.way === 'tail') await net.unlink();
      keep({ way: w === 'link' ? 'link' : 'tail', ...(o ? { ...o, room: way.url === o.url && way.room || crypto.randomBytes(5).toString('hex') } : at === '' ? { url: '', key: '' } : {}) }); if (on && up) enter(); return {};
    },
    'sat:link': () => net.link(),
    // cho một thiết bị trả lời và duyệt; chỉ bật được từ app trên máy này
    'sat:ctl': (id, v) => { up?.srv.ctl(String(id), !!v); return true; },
    'sat:drop': id => { up?.srv.drop(String(id)); return true; },
  };
  // vừa mở tiến trình nền: lần trước đang bật thì bật lại
  if (saved().sat) { on = true; setImmediate(() => on && start()); }
  return { calls, stop, over: x => { if (on) ended.set(x.sid, !!x.bad); }, telling: () => !!up && (sending > 0 || up.step.pending()), hold: () => on && !!up && up.srv.devices().length > 0 && (sending > 0 || up.step.pending() || (endAt > 0 && Date.now() - endAt < STAY)) };
};
