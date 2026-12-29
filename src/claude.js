// Phần của phiên nằm trong app: chuyển lệnh sang nơi chạy Claude, ChatGPT và Gemini (engines.js, thường ở tiến trình nền), đo RAM, tìm và đính kèm file.
const { T } = require('./i18n');
const { app, ipcMain, dialog, net, shell } = require('electron'), os = require('os');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const wsl = require('./wsl');
const ram = require('./ram'), machine = require('./machine'), { bundledCli } = require('./engine');
const CALLS = ['remote', 'start', 'send', 'answer', 'interrupt', 'model', 'mode', 'effort', 'flags', 'state', 'rewind', 'style', 'mcp', 'mcpset', 'stoptask', 'sessions', 'history', 'pics', 'rename', 'search', 'usage'];

const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

module.exports = function setupChats({ send, getWin, env, isDir, onUsage, wslTerms }) {
  const accounts = require('./accounts')({ bundledCli, env });
  const bridge = require('./bridge')({ data: app.getPath('userData'), env, version: app.getVersion(), onEvent: (ev, ...a) => ev === 'open:url' ? /^https?:\/\//i.test(a[0]) && shell.openExternal(a[0]) : send(ev, ...a), onUsage });
  // bản cài sẵn mà chưa có Claude Code (lúc cài bị mất mạng, hoặc vừa cập nhật): tải từ npm rồi mới mở phiên
  const ROOT = path.join(__dirname, '..'), packed = require('../bin/update').packed(ROOT); let ready = !packed, fetching = null;
  async function libs() {
    const l = require('../bin/libs'); if (ready || !l.missing(ROOT).length) { ready = true; return ''; }
    fetching ||= l.ensure(ROOT, { fetch: net.fetch, say: o => { if (o.all > 5e6) send('libs', Math.round(100 * o.got / o.all)); } }).then(() => { ready = true; return ''; }, e => T`Chưa tải được Claude Code (${e.message}). Kiểm tra mạng rồi bấm Thử lại.`).finally(() => { fetching = null; send('libs', null); });
    return fetching;
  }
  for (const c of CALLS) ipcMain.handle('chat:' + c, async (_, ...a) => { if (!ready) {      // chưa đủ thư viện thì chưa mở tiến trình nền, vì nó sẽ nhớ mãi là không có
      if (c === 'start') { const error = await libs(); if (error) return { error }; } else if (!require('../bin/libs').missing(ROOT).length) ready = true; else return c === 'history' ? { messages: [] } : c === 'send' ? false : /^(sessions|pics|mcp)$/.test(c) ? [] : {};
    } return bridge.call('chat:' + c, a); });
  ipcMain.on('chat:stop', (_, id) => bridge.call('chat:stop', [id]));
  // Nah Satellite. ask: bạn đang mở bảng, thiếu thư viện thì tải; không thì thôi, để lần sau
  async function sat(c, a = [], ask) {
    if (!ready) { if (ask) { const error = await libs(); if (error) return { error }; } else if (require('../bin/libs').missing(ROOT).length) return {}; else ready = true; }
    return bridge.call('sat:' + c, a);
  }
  // ChatGPT và Gemini: hỏi tình trạng, đăng nhập, tải chương trình của họ về lần đầu
  for (const k of ['gpt', 'gem']) for (const c of ['status', 'login', 'code', 'cancel', 'logout']) ipcMain.handle(`${k}:${c}`, (_, ...a) => bridge.call(`${k}:${c}`, a));
  const agy = require('./agy-bin')(), BIN = { gpt: [require('./codex-bin')(app.getPath('userData')), 'Codex'], gem: [agy, 'Antigravity CLI'] }, getting = new Map();
  ipcMain.handle('ai:get', (_, ai, place, how) => {
    const k = `${ai} ${place}`, [bin, name] = BIN[ai]; if (!getting.has(k)) getting.set(k, bin[how === 'update' ? 'update' : 'get'](place, { fetch: net.fetch, say: pct => send('ai:got', ai, place, pct) }).then(() => ({}), e => ({ error: how === 'update' ? T`Chưa cập nhật được ${name} (${e.message}).` : T`Chưa tải được ${name} (${e.message}).` })).finally(() => getting.delete(k)));
    return getting.get(k);
  });
  ipcMain.handle('ai:size', async (_, place) => { try { return await agy.latest(place, net.fetch); } catch { return null; } });
  ipcMain.handle('save-text', async (_, cwd, name, text) => {
    const r = await dialog.showSaveDialog(getWin(), { title: T('Lưu hội thoại'), defaultPath: path.join(cwd, name), filters: [{ name: 'Markdown', extensions: ['md', 'txt'] }] });
    if (r.canceled || !r.filePath) return ''; await fs.promises.writeFile(r.filePath, text); return path.basename(r.filePath);
  });
  // RAM của cả app và mọi phiên, đo một lượt cho mỗi nơi (Windows, từng WSL). at: distro của project đang mở.
  // Số của cả WSL chỉ đo khi có phiên hay terminal đang mở trong đó, vì hỏi thêm thì WSL không tự ngủ được.
  ipcMain.handle('ram:all', async (_, at) => {
    const out = {}, by = new Map(); for (const { id, pid, distro: d } of await bridge.chats()) { if (!by.has(d)) by.set(d, []); by.get(d).push([id, pid]); }
    for (const d of wslTerms()) if (!by.has(d)) by.set(d, []);
    const inWsl = [...by.keys()].filter(Boolean); if (!inWsl.includes(at)) at = inWsl[0] || '';      // đang xem project Windows thì vẫn đo WSL, miễn là có gì đó chạy trong đó
    let sys = null, tmp = null;
    await Promise.all([...by].map(async ([d, list]) => {
      const [got, t] = await Promise.all([ram.measureAll(d, list.map(x => x[1])).catch(() => new Map()), d && d === at ? ram.tmpOf(d).catch(() => null) : null]);
      for (const [id, pid] of list) out[id] = got.get(pid) || null; if (d && d === at) { sys = got.sys || null; tmp = t && { ...t, dir: wsl.toUnc(d, '/tmp') }; }
    }));
    const win = process.platform === 'win32', more = [...ram.helpers(), ...machine.helpers(), ...(bridge.pid() ? [{ pid: bridge.pid(), exe: process.execPath }] : [])], ws = win ? await ram.privateWs([process.execPath, ...more.map(x => x.exe)].map(f => path.basename(f))) : null;
    const pss = async pid => +(/^Pss:\s+(\d+)/m.exec(await fs.promises.readFile(`/proc/${pid}/smaps_rollup`, 'utf8').catch(() => '')) || [0, 0])[1];
    const mine = await Promise.all([...app.getAppMetrics().map(m => win ? ws.get(m.pid) ?? Math.min(m.memory.privateBytes, m.memory.workingSetSize) : pss(m.pid)), ...more.map(x => win ? ws.get(x.pid) || 0 : pss(x.pid))]);
    return { app: mine.reduce((a, b) => a + b, 0) / 1024, machine: os.totalmem() / 1048576, left: os.freemem() / 1048576, chats: out, at, sys, tmp };
  });
  ipcMain.handle('chat:ram', async (_, id) => { const c = (await bridge.chats()).find(c => c.id === id); return c ? ram.measure(c.distro, c.pid) : null; });

  // ---------- file: nhắc bằng @ và đính kèm ----------
  const lists = new Map();
  function walk(root) {
    const out = [], skip = new Set(['node_modules', '.git', 'dist', 'build', '.venv', 'venv', '__pycache__', '.next', 'target']);
    const go = (dir, d) => {
      let es; try { es = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
      for (const e of es) {
        if (out.length > 20000) return;
        const p = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) { if (d < 7 && !skip.has(e.name)) go(p, d + 1); } else out.push(p);
      }
    };
    go('', 0); return out;
  }
  function filesOf(cwd) {
    const old = lists.get(cwd);
    if (old && Date.now() - old.at < 15000) return old.p;
    const w = wsl.parse(cwd);
    const p = w ? wsl.git(w, ['ls-files', '-co', '--exclude-standard']).then(o => o ? o.split('\n').filter(Boolean) : walk(cwd)) : new Promise(ok => execFile('git', ['ls-files', '-co', '--exclude-standard'], { cwd, maxBuffer: 32e6, windowsHide: true, timeout: 5000 },
      (e, out) => ok(e || !out ? walk(cwd) : out.split('\n').filter(Boolean))));
    lists.set(cwd, { at: Date.now(), p });
    return p;
  }
  ipcMain.handle('chat:files', async (_, cwd, q) => {
    if (!await isDir(cwd)) return [];
    q = q.toLowerCase();
    const score = f => { const l = f.toLowerCase(), b = l.slice(l.lastIndexOf('/') + 1); return b.startsWith(q) ? 0 : b.includes(q) ? 1 : l.includes(q) ? 2 : 9; };
    return (await filesOf(cwd)).map(f => [score(f), f]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 10).map(x => x[1]);
  });
  function attach(files, cwd) {
    const w = wsl.parse(cwd);
    return files.map(real => {
      const f = real, seen = w ? wsl.inside(real, w.distro) : real;
      const type = IMG[path.extname(f).toLowerCase()];
      try { if (type && fs.statSync(f).size < 20e6) return { path: seen, name: path.basename(f), type, data: fs.readFileSync(f).toString('base64') }; } catch {}
      return { path: seen, name: path.basename(f) };
    });
  }
  ipcMain.handle('chat:attach', (_, files, cwd) => attach(files, cwd));
  ipcMain.handle('chat:pickfiles', async (_, cwd) => {
    const r = await dialog.showOpenDialog(getWin(), { title: T('Đính kèm file'), buttonLabel: T('Đính kèm'), defaultPath: cwd, properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : attach(r.filePaths, cwd);
  });
  // tìm theo tên khi đường dẫn không khớp; file ảnh sinh ra thường bị .gitignore nên phải quét cả thư mục
  async function findFile(cwd, file, base) {
    const pick = l => l.find(f => f.endsWith('/' + file) || f === file) || l.find(f => f === base || f.endsWith('/' + base));
    const hit = pick(await filesOf(cwd)); if (hit) return hit;
    const w = wsl.parse(cwd); if (!w) return pick(walk(cwd));
    return pick((await wsl.find(w, base)).split('\n').map(f => f.replace(/^\.\//, '')).filter(Boolean));
  }
  // tên trần mà git bỏ qua (ảnh, video sinh ra): quét folder một lượt cho cả nhóm
  async function findNames(cwd, names) {
    const w = wsl.parse(cwd), all = w ? (await wsl.find(w, ...names.slice(0, 20))).split('\n') : walk(cwd);
    return new Set(all.map(f => f.slice(f.lastIndexOf('/') + 1).trim()).filter(f => names.includes(f)));
  }
  require('./guides')({ ipcMain, filesOf });
  ipcMain.handle('acct:status', (_, place) => accounts.status(place));
  return { accounts, findFile, filesOf, findNames, bridge, sat, stopAll: () => { ram.stop(); machine.watch(false); }, bundledCli };
};
