// Nối app với tiến trình nền (host.js). Không mở được tiến trình nền thì chạy Claude ngay trong app như trước, chỉ là tắt app thì phiên dừng.
const { T } = require('./i18n');
const net = require('net'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const host = require('./host');
const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = function bridge({ data, env, version, onEvent, onUsage }) {
  let conn = null, opening = null, local = null, wasPid = 0; const mine = new Set();      // mine: các phiên giao diện đang mở
  const event = (ev, ...args) => { if (ev === 'usage') return onUsage(...args); if (ev === 'chat:end') mine.delete(args[0]); onEvent(ev, ...args); };
  const read = () => { try { return JSON.parse(fs.readFileSync(host.info(data), 'utf8')); } catch { return null; } };
  function dial(h, peek) {
    return new Promise(ok => {
      const sock = net.connect(h.pipe), wait = new Map(); let n = 0, up = false; const t = setTimeout(() => sock.destroy(), 4000);
      const c = { pid: h.pid, sock, call: (call, args = []) => new Promise((yes, no) => { if (sock.destroyed) return no(new Error(T('mất nối'))); wait.set(++n, { yes, no }); sock.write(JSON.stringify({ n, call, args }) + '\n'); }) };
      sock.on('connect', () => sock.write(JSON.stringify({ token: h.token, peek, lang: T.lang() }) + '\n')); sock.on('error', () => {});
      host.lines(sock, m => {
        if (m.hi) { up = true; clearTimeout(t); c.proto = m.proto; c.ais = m.ais || []; return ok(c); }
        if (m.ev) return event(m.ev, ...m.args);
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
  async function call(name, args) {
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
    async live() { mine.clear(); if (!conn && !local) { const h = read(); if (!h || process.env.NAH_LOCAL) return []; if (h.proto !== host.PROTO) return []; const c = await dial(h); if (!c) { fs.rmSync(host.info(data), { force: true }); return []; } conn = c; wasPid = c.pid; } return (await get()).call('host:loose').catch(() => []); },
    done() { try { const l = JSON.parse(fs.readFileSync(host.done(data), 'utf8')); fs.rmSync(host.done(data), { force: true }); return l; } catch { return []; } },
    chats: async () => conn || local ? (conn || local).call('host:chats').catch(() => []) : [],
    lang: () => { conn?.call('host:lang', [T.lang()]).catch(() => {}); },
    pid: () => conn?.pid || 0, background: () => !!conn,
    // tắt app. keep: phiên đang dở chạy tiếp ngầm; không thì dừng hết
    async leave(keep) { if (local) { local.eng.stopAll(); return; } if (!conn) return; const c = conn; c.bye = true; if (!keep) await Promise.race([c.call('host:stop').catch(() => {}), sleep(1500)]); conn = null; c.sock.end(); },
  };
};
