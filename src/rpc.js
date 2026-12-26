// Nói chuyện với một chương trình qua đường ống của nó, mỗi dòng một JSON (JSON-RPC). Dùng cho "codex app-server" và "agy acp".
// name: tên để báo lỗi. head: phần thêm vào mỗi tin gửi đi. on: tin và câu hỏi nó gửi sang. end: nó vừa tắt, kèm lý do.
const { T } = require('./i18n');
const { spawn } = require('child_process'), wsl = require('./wsl');
module.exports = function rpc({ exe, args, w, cwd, env, name, head = {}, on, end }) {
  const p = w ? wsl.talk(w, exe, args) : spawn(exe, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }), wait = new Map(); let n = 0, buf = '', err = '', dead = false;
  const put = o => { if (!dead) p.stdin.write(JSON.stringify({ ...head, ...o }) + '\n'); };
  const r = { pid: w ? 0 : p.pid, err: () => err.trim(), put,
    // ms: 0 là đợi bao lâu cũng được
    call: (method, params, ms = 60000) => new Promise((yes, no) => { if (dead) return no(new Error(T`${name} đã tắt.`)); const id = ++n, t = ms && setTimeout(() => { wait.delete(id); no(new Error(T`${name} không phản hồi.`)); }, ms); wait.set(id, { yes, no, t }); put({ id, method, ...(params === undefined ? {} : { params }) }); }),
    // đóng đầu vào thì nó tự dừng các lệnh của nó rồi thoát; cứng đầu thì tắt hẳn
    close: () => { try { p.stdin.end(); } catch {} const t = setTimeout(() => { try { p.kill(); } catch {} }, 2500); p.once('exit', () => clearTimeout(t)); } };
  p.stdin.on('error', () => {}); p.stdout.setEncoding('utf8'); p.stderr.on('data', d => { err = (err + String(d).replace(/\0/g, '').replace(/\x1b\[[\d;]*m/g, '')).slice(-1500); });
  p.stdout.on('data', d => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch { continue; } if (!m || typeof m !== 'object') continue;
    if (m.pid && !m.method && m.id === undefined) { r.pid = m.pid; continue; }
    if (m.method) { try { on(m.method, m.params || {}, m.id); } catch (e) { console.error(name + ':', m.method, e.stack); } continue; }
    const x = wait.get(m.id); if (!x) continue; wait.delete(m.id); clearTimeout(x.t); m.error ? x.no(Object.assign(new Error(m.error.message), { code: m.error.code, data: m.error.data })) : x.yes(m.result); } });
  const gone = why => { if (dead) return; dead = true; for (const x of wait.values()) { clearTimeout(x.t); x.no(new Error(err.trim() || why)); } wait.clear(); end?.(err.trim() || why); };
  p.on('error', e => gone(e.message)); p.on('exit', () => setTimeout(gone, 30, T`${name} đã tắt.`));
  return r;
};
