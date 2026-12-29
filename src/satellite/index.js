// Nah Satellite: xem các project này từ điện thoại hay máy khác, chỉ để xem. Mặc định tắt.
// Nằm trong tiến trình nền, nên app đã đóng mà phiên còn chạy thì điện thoại vẫn xem được và vẫn được báo.
// Chỉ nghe trên 127.0.0.1; Tailscale đưa điện thoại vào, và thiết bị nào cũng phải ghép bằng mã trước.
const { T } = require('../i18n');
const fs = require('fs'), path = require('path');
const PORT = Number(process.env.NAH_SAT_PORT) || 4874, EVERY = 2000, STAY = 30 * 60e3;      // STAY: app đang tắt mà việc vừa xong thì ở lại thêm chừng này cho điện thoại xem kết quả

module.exports = function satellite({ data, chats, live, here, onRest = () => {} }) {
  const file = path.join(data, 'state.json'); let on = false, up = null, error = '', timer = null, again = null, tabs = null, state = {}, stamp = '', busy = false, endAt = 0, sending = 0; const ended = new Map();
  function saved() { try { const s = fs.statSync(file), k = s.mtimeMs + ' ' + s.size; if (k !== stamp) { state = JSON.parse(fs.readFileSync(file, 'utf8')); stamp = k; } } catch {} return state; }
  function turn() {
    const run = new Set(live().map(x => x.id)), all = [...chats.values()];
    if (busy && !run.size) endAt = Date.now(); busy = !!run.size; if (!here()) tabs = null;
    for (const c of all) if (run.has(c.id)) ended.delete(c.sid || c.id);
    up.last = up.look({ app: here(), tabs, state: saved(), ended,
      live: all.map(c => ({ sid: c.sid || c.id, cwd: c.cwd, title: c.title || c.wish || '', busy: run.has(c.id), since: c.turn ? c.since : 0, asks: [...c.asks.values()].map(a => a.show.name), bad: !!c.said?.bad })) });
    up.step(up.look.watch); if (!here() && !chats.size) onRest();
  }
  function start() {
    if (up) return; const push = require('./push')(path.join(data, 'satellite')), look = require('./look')(); error = '';
    const srv = require('./server')({ dir: path.join(data, 'satellite'), port: PORT, push, look: () => up.last });
    up = { srv, look, step: require('./alerts')(a => { sending++; srv.tell(a).finally(() => sending--); }), last: null }; turn(); timer = setInterval(turn, EVERY); listen();
  }
  // cổng cố định vì Tailscale nhớ nó; app khác đang giữ thì thử lại
  function listen() { const s = up?.srv; if (!s) return; s.start().then(() => { error = ''; }, e => { if (up?.srv !== s) return; error = e.code === 'EADDRINUSE' ? T`Cổng ${PORT} đang bị app khác dùng. Tắt app đó, Nah Center sẽ tự thử lại.` : e.message; again = setTimeout(listen, 5000); }); }
  function stop() { clearInterval(timer); clearTimeout(again); up?.srv.stop(); up = null; tabs = null; error = ''; }
  const net = require('./tailscale')(PORT);
  const calls = {
    'sat:state': () => ({ on, tabs: !!tabs }),
    'sat:set': async v => { on = !!v; if (on) start(); else { stop(); await net.unlink(); } return { on }; },
    'sat:tabs': l => { if (on) tabs = Array.isArray(l) ? l : null; return true; },
    // mọi thứ bảng "Xem trên điện thoại" cần. fresh: lấy mã ghép mới
    'sat:info': async fresh => {
      if (!on || !up) return { on: false }; if (fresh) up.srv.newCode(); const route = await net.route(); if (!up) return { on: false };
      const code = up.srv.code(); return { on, error, route, devices: up.srv.devices(), code, qr: route.state === 'on' && code ? require('./qr')(`${route.url}/#ma=${code.text}`) : null, get: require('./qr')('https://tailscale.com/download') };
    },
    'sat:link': () => net.link(),
    'sat:drop': id => { up?.srv.drop(String(id)); return true; },
  };
  // vừa mở tiến trình nền: lần trước đang bật thì bật lại
  if (saved().sat) { on = true; setImmediate(() => on && start()); }
  return { calls, stop, over: x => { if (on) ended.set(x.sid, !!x.bad); }, hold: () => on && !!up && up.srv.devices().length > 0 && (sending > 0 || up.step.pending() || (endAt > 0 && Date.now() - endAt < STAY)) };
};
