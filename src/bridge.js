// Nối app với tiến trình nền (host.js). Không mở được tiến trình nền thì chạy Claude ngay trong app như trước, chỉ là tắt app thì phiên dừng.
const { T } = require('./i18n');
const net = require('net'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const host = require('./host'), CODE = require('./code');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Vừa cập nhật mà còn phiên chạy dở thì tiến trình nền bản cũ được giữ lại cho chúng chạy nốt. Rảnh hẳn chừng này thì thay nó.
// Bản cũ hơn không trả lời được là còn thông báo đợi gửi hay không, nên với nó thì đợi lâu hơn thời gian chờ báo.
const CALM = 4000, CALM_OLD = 18000;

module.exports = function bridge({ data, env, version, onEvent, onUsage }) {
  let moving = null, calm = 0, signing = 0;
  let conn = null, opening = null, local = null, wasPid = 0; const mine = new Set();      // mine: các phiên giao diện đang mở
  const event = (ev, ...args) => { if (ev === 'ai:signed') signing = 0; if (ev === 'usage') return onUsage(...args); if (ev === 'chat:end') mine.delete(args[0]); onEvent(ev, ...args); };
  const read = () => { try { return JSON.parse(fs.readFileSync(host.info(data), 'utf8')); } catch { return null; } };
  function dial(h, peek) {
    return new Promise(ok => {
      const sock = net.connect(h.pipe), wait = new Map(); let n = 0, up = false; const t = setTimeout(() => sock.destroy(), 4000);
      const c = { pid: h.pid, sock, wait, call: (call, args = []) => new Promise((yes, no) => { if (sock.destroyed) return no(new Error(T('mất nối'))); wait.set(++n, { yes, no }); sock.write(JSON.stringify({ n, call, args }) + '\n'); }) };
      sock.on('connect', () => sock.write(JSON.stringify({ token: h.token, peek, lang: T.lang() }) + '\n')); sock.on('error', () => {});
      host.lines(sock, m => {
        if (m.hi) { up = true; clearTimeout(t); c.proto = m.proto; c.code = m.code || ''; c.ais = m.ais || []; return ok(c); }
        if (m.ev) return c.held ? c.held.push(m) : event(m.ev, ...m.args);
        const w = wait.get(m.n); if (!w) return; wait.delete(m.n); 'no' in m ? w.no(new Error(m.no)) : w.yes(m.ok);
      });
      sock.on('close', () => {
        clearTimeout(t); if (!up) return ok(null); for (const w of wait.values()) w.no(new Error(T('mất nối'))); wait.clear();
        if (conn === c) { conn = null; if (!c.bye) for (const id of [...mine]) event('chat:end', id, T('Tiến trình nền của Nah Center vừa tắt. Gửi tin nhắn để tiếp tục.')); }
      });
    });
  }
  async function open() {
    if (process.env.NAH_LOCAL) return null;
    const h = read(); if (h) { const c = h.proto === host.PROTO && await dial(h); if (c) return c; if (h.proto === host.PROTO) fs.rmSync(host.info(data), { force: true }); }
    // bản cũ còn đang chạy nốt vài phiên bằng cách nói khác: để yên cho nó tự xong, mở một tiến trình mới bên cạnh
    if (h && h.proto !== host.PROTO) try { fs.renameSync(host.info(data), oldFile()); } catch {}
    try {
      const p = spawn(process.execPath, [path.join(__dirname, 'host.js'), data, version], { cwd: data, detached: true, stdio: 'ignore', windowsHide: true, env: { ...env(), ELECTRON_RUN_AS_NODE: '1', ...(process.env.NAH_HOST_PROTO ? { NAH_HOST_PROTO: process.env.NAH_HOST_PROTO } : {}) } });
      let dead = false; p.on('error', () => { dead = true; }); p.on('exit', () => { dead = true; }); p.unref();
      for (let i = 0; i < 150 && !dead; i++) { await sleep(60); const now = read(); if (now?.pid === p.pid) { const c = await dial(now); if (c) return c; } }
    } catch {}
    return null;
  }
  const oldFile = () => path.join(data, 'host-cu.json');
  async function get() {
    if (conn) return conn; if (local) return local;
    return opening ||= open().then(c => {
      opening = null; if (c) { wasPid = c.pid; return conn = c; }
      const eng = require('./engines')({ data, env, version, send: event, onUsage }); local = { local: true, eng, call: async (name, args = []) => name === 'host:chats' ? [...eng.chats.values()].map(c => ({ id: c.id, pid: c.pid, distro: c.wsl?.distro || '' })) : name === 'host:loose' ? (eng.loose(20000), eng.live()) : eng.calls[name](...args) }; return local;
    });
  }
  // phiên đang chạy nốt ở tiến trình nền bản cũ: không được mở thêm lần nữa
  async function inOld(sid) {
    let h; try { h = JSON.parse(fs.readFileSync(oldFile(), 'utf8')); } catch { return false; }
    const c = await dial(h, true); if (!c) { fs.rmSync(oldFile(), { force: true }); return false; }
    const w = await c.call('host:who').catch(() => null); c.sock.destroy(); return !!w?.live.some(x => x.sid === sid);
  }
  // ---------- thay tiến trình nền bản cũ ----------
  const stale = () => !!conn && conn.code !== CODE;
  async function gone(pid) { for (let i = 0; i < 50 && read()?.pid === pid; i++) await sleep(60); if (read()?.pid === pid) fs.rmSync(host.info(data), { force: true }); }
  // now: bạn bấm Đổi ngay, phiên đang chạy dở cũng dừng rồi chạy tiếp ở tiến trình mới. Các phiên đang mở được giao diện mở lại (reopen.js).
  function swap(now) {
    return moving ||= (async () => {
      const c = conn; if (!c) return false; let ok = false; c.bye = true; c.held = [];      // tin nó gửi lúc đang tắt thì giữ lại; nó không chịu tắt thì mới dùng tới
      try {
        if (now) ok = await c.call('host:stop').then(() => true); else if (c.wait.size) ok = false; else if (c.code) ok = await c.call('host:bow');
        else if (!(await c.call('host:who')).live.length) ok = await c.call('host:stop').then(() => true);
      } catch { ok = c.sock.destroyed; }
      if (!ok) { const l = c.held; c.bye = false; c.held = null; for (const m of l) event(m.ev, ...m.args); return false; }
      const had = [...mine]; mine.clear(); conn = null; c.sock.end(); await gone(c.pid); onEvent('host:moved', had); await get(); return true;
    })().finally(() => { moving = null; calm = 0; });
  }
  async function renew() {
    if (moving || !stale() || conn.wait.size || Date.now() < signing) { calm = 0; return; } const c = conn, w = await c.call('host:who').catch(() => null);
    if (conn !== c || !w || w.live.length) { calm = 0; return; } calm ||= Date.now(); if (Date.now() - calm >= (c.code ? CALM : CALM_OLD)) await swap();
  }
  setInterval(() => renew().catch(() => {}), 2000).unref?.();
  async function call(name, args) {
    await moving; if (/^(gpt|gem):login$/.test(name)) signing = Date.now() + 15 * 60e3; else if (/^(gpt|gem):cancel$/.test(name)) signing = 0;
    if (name === 'chat:stop') { mine.delete(args[0]); if (!conn && !local) return; }
    if (name === 'chat:start') { if (args[0].resume && await inOld(args[0].resume)) return { error: T('Phiên này đang chạy nốt bằng bản Nah Center trước. Đợi nó xong rồi bấm Thử lại.'), old: true }; mine.add(args[0].id); }
    // tiến trình nền của bản trước còn giữ phiên đang dở: nó chưa biết ChatGPT hay Gemini, đợi nó xong
    const kin = /^(gpt|gem):/.exec(name)?.[1] || /^(gpt|gem)-/.exec(String(args[0]?.resume || args[0] || ''))?.[1] || args[0]?.ai;
    if (kin && !(await get()).local && !conn?.ais.includes(kin)) { const error = T`Vài phiên đang chạy nốt bằng bản Nah Center trước. Đợi xong, tắt app mở lại là dùng được ${{ gpt: 'ChatGPT', gem: 'Gemini' }[kin]}.`; return name === 'chat:history' ? { error, messages: [] } : name === 'chat:pics' ? [] : { error, old: true }; }
    if (name.startsWith('sat:') && !(await get()).local && !conn?.ais.includes('sat')) return { error: T('Vài phiên đang chạy nốt bằng bản Nah Center trước. Đợi xong, tắt app mở lại là dùng được phần này.'), old: true };
    try { return await (await get()).call(name, args); }
    catch (e) { if (/^chat:(start|send)$/.test(name)) return name === 'chat:send' ? false : { error: e.message }; return name === 'chat:history' ? { error: e.message, messages: [] } : /^chat:(sessions|pics|mcp)$/.test(name) ? [] : { error: e.message }; }
  }
  return {
    call,
    // giao diện vừa mở: có phiên nào đang chạy dở từ trước không
    async live() { await moving; mine.clear(); if (!conn && !local) { const h = read(); if (!h || process.env.NAH_LOCAL) return []; if (h.proto !== host.PROTO) return []; const c = await dial(h); if (!c) { fs.rmSync(host.info(data), { force: true }); return []; } conn = c; wasPid = c.pid;
      if (stale() && await c.call('host:who').then(w => !w.live.length, () => false) && await swap(true)) return [];      // bản cũ ở lại chỉ để chờ điện thoại, không còn phiên nào chạy
    } return (await get()).call('host:loose').catch(() => []); },
    done() { try { const l = JSON.parse(fs.readFileSync(host.done(data), 'utf8')); fs.rmSync(host.done(data), { force: true }); return l; } catch { return []; } },
    chats: async () => conn || local ? (conn || local).call('host:chats').catch(() => []) : [],
    lang: () => { conn?.call('host:lang', [T.lang()]).catch(() => {}); },
    // tiến trình nền còn là bản trước không, và mấy phiên đang giữ nó lại
    async older() { if (!stale()) return null; const w = await conn.call('host:who').catch(() => null); return w && { n: w.live.length }; }, swap: () => swap(true),
    pid: () => conn?.pid || 0, background: () => !!conn,
    // tắt app. keep: phiên đang dở chạy tiếp ngầm; không thì dừng hết
    async leave(keep) { await moving; if (local) { local.eng.stopAll(); return; } if (!conn) return; const c = conn; c.bye = true; if (!keep) await Promise.race([c.call('host:stop').catch(() => {}), sleep(1500)]); conn = null; c.sock.end(); },
  };
};
