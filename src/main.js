const { T } = require('./i18n');
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session, protocol, net, clipboard, ClipboardItem, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const pty = require('node-pty');
const wsl = require('./wsl');

const WIN = process.platform === 'win32';
// Tên hiện trên thông báo và menu; dữ liệu vẫn nằm ở folder "nahcenter".
// Bản cũ tên là Trạm: lần đầu mở thì chép danh sách project sang.
const DATA = app.getPath('userData'), OLD = path.join(app.getPath('appData'), 'tram');
app.setPath('userData', DATA); app.setName('Nah Center');
if (!fs.existsSync(path.join(DATA, 'state.json')) && fs.existsSync(path.join(OLD, 'state.json'))) try {
  fs.mkdirSync(DATA, { recursive: true });
  for (const f of ['usage.json', 'state.json']) if (fs.existsSync(path.join(OLD, f))) fs.copyFileSync(path.join(OLD, f), path.join(DATA, f));
} catch (e) { console.error(T('dữ liệu cũ:'), e.message); }
// V8 ưu tiên ít RAM: đo được bớt khoảng 50 MB sau vài câu trả lời dài, vẽ một câu rất dài chậm thêm khoảng 20 ms
app.commandLine.appendSwitch('js-flags', '--optimize-for-size');
const stateFile = () => path.join(app.getPath('userData'), 'state.json');
// ngôn ngữ: máy đã dùng từ trước thì giữ tiếng Việt, máy mới thì theo Windows. Đặt trước khi nạp các phần khác, vì có câu được dựng sẵn lúc nạp.
{ const s = loadState(); if (!s.lang && !process.env.NAH_LANG) { s.lang = s.projects?.length || /^vi\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'vi' : 'en'; try { fs.mkdirSync(DATA, { recursive: true }); saveState({ lang: s.lang }); } catch {} } T.set(process.env.NAH_LANG || s.lang); }
let win = null;
let ready = false;
let forceClose = false;
let touched = 0, atWork = 0;            // số terminal người dùng đã gõ lệnh vào, số phiên Claude đang làm dở
let keepRun = true;         // tắt app thì phiên đang dở chạy tiếp trong tiến trình nền
const ptys = new Map();
const pending = foldersFrom(process.argv);

function foldersFrom(argv) {
  return argv.filter(a => a.startsWith('--folder=')).map(a => a.slice(9)).filter(isDir);
}
function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }
const isDirA = p => fs.promises.stat(p).then(s => s.isDirectory(), () => false);   // WSL đang ngủ có thể mất vài giây

// ---------- shell và công cụ có trên máy ----------
function which(name) {
  const exts = WIN ? (process.env.PATHEXT || '.EXE;.CMD').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const f = path.join(dir, name + ext.toLowerCase());
      if (fs.existsSync(f)) return f;
    }
  }
  return null;
}
function findShells() {
  const list = [];
  const add = (id, name, file, args = []) => { if (file) list.push({ id, name, file, args }); };
  if (WIN) {
    add('pwsh', 'PowerShell 7', which('pwsh'), ['-NoLogo', '-NoExit', '-Command', PS_INIT]);
    add('powershell', 'Windows PowerShell', which('powershell'), ['-NoLogo', '-NoExit', '-Command', PS_INIT]);
    add('cmd', 'Command Prompt', process.env.ComSpec || which('cmd'));
    const bash = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]
      .filter(Boolean).map(d => path.join(d, 'Git', 'bin', 'bash.exe')).find(f => fs.existsSync(f));
    add('gitbash', 'Git Bash', bash, ['--login', '-i']);
    add('wsl', 'WSL', which('wsl'));
  } else {
    add('pwsh', 'PowerShell 7', which('pwsh'), ['-NoLogo', '-NoExit', '-Command', PS_INIT]);
    const sh = process.env.SHELL || '/bin/bash';
    add('default', path.basename(sh), sh);
  }
  return list;
}
let shells = [];
const TOOLS = [['claude', 'Claude Code'], ['codex', 'Codex'], ['agy', 'Antigravity CLI'], ['opencode', 'OpenCode']];

// ---------- usage của Claude ----------
// File settings này chỉ áp dụng cho các phiên mở trong Nah Center (claude --settings),
// không sửa ~/.claude/settings.json của người dùng.
const usageFile = () => path.join(app.getPath('userData'), 'usage.json');
const claudeSettings = () => path.join(app.getPath('userData'), 'claude-settings.json');
const slash = p => p.replace(/\\/g, '/');
function readUsage() { try { return JSON.parse(fs.readFileSync(usageFile(), 'utf8')); } catch { return null; } }
// usage theo nơi đăng nhập, khóa là "|" cho Windows, "<tên bản WSL>|" cho WSL; file trên là của Windows, do status line trong terminal ghi
const usagesFile = () => path.join(app.getPath('userData'), 'usages.json');
function readUsages() { let m = {}; try { m = JSON.parse(fs.readFileSync(usagesFile(), 'utf8')); } catch {} return m; }
function setupUsage() {
  let own = {};
  try {
    const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    own = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).statusLine || {};
  } catch {}
  const command = `node "${slash(path.join(__dirname, 'usage-statusline.js'))}" "${slash(usageFile())}"`;
  fs.writeFileSync(claudeSettings(), JSON.stringify({ remoteControlAtStartup: loadState().remote !== false, ...(which('node') ? { statusLine: { ...own, type: 'command', command } } : {}) }, null, 2));      // máy không có Node.js thì usage chỉ lấy từ các phiên trong app
  fs.unwatchFile(usageFile());
  fs.watchFile(usageFile(), { interval: 2000 }, () => { const u = readUsage(); if (u) keepUsage('|', u); });
}
// Trong PowerShell, gõ "claude" như bình thường cũng được kèm file settings trên.
// Lệnh con như "claude update" hay "claude mcp" được chuyển thẳng, không thêm gì.
const PS_INIT = "function global:claude { $c = Get-Command claude -CommandType Application,ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1; "
  + T("if (-not $c) { Write-Error 'Không tìm thấy lệnh claude'; return }; $a = @($args); ")
  + "if ($a.Count -eq 0 -or $a[0] -notmatch '^[a-z][a-z-]*$') { $a = @('--settings', $env:NAH_CLAUDE_SETTINGS) + $a }; "
  + "if ($MyInvocation.ExpectingInput) { $input | & $c @a } else { & $c @a } }";

// ---------- git ----------
async function branchOf(dir) {
  const read = f => fs.promises.readFile(f, 'utf8');
  try {
    let git = path.join(dir, '.git');
    if (!await isDirA(git)) {
      const to = (await read(git)).replace('gitdir:', '').trim(), w = wsl.parse(dir);
      git = w && to.startsWith('/') ? wsl.toUnc(w.distro, to) : path.resolve(dir, to);
    }
    const head = (await read(path.join(git, 'HEAD'))).trim();
    return head.startsWith('ref: refs/heads/') ? head.slice(16) : head.slice(0, 7);
  } catch { return ''; }
}

// ---------- lưu trạng thái ----------
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; }
}
function saveState(patch) {
  const next = { ...loadState(), ...patch };
  const tmp = stateFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, stateFile());
}

const cleanEnv = require('./env');
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };

// ---------- tab trang web ----------
// Trang lạ chạy với quyền thấp nhất: không preload, không Node, phiên lưu riêng, không camera/micro/vị trí.
const WEB = /^https?:/i, ALLOW = ['fullscreen', 'clipboard-sanitized-write'];
function guardWeb(host) {
  const s = session.fromPartition('persist:web');
  s.setPermissionRequestHandler((_wc, what, ok) => ok(ALLOW.includes(what)));
  s.setPermissionCheckHandler((_wc, what) => ALLOW.includes(what));
  host.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload; Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false });
    if (params.partition !== 'persist:web' || !WEB.test(params.src)) e.preventDefault();
  });
  host.on('did-attach-webview', (_e, wc) => {
    wc.setWindowOpenHandler(({ url }) => { if (WEB.test(url)) send('web:open', wc.id, url); return { action: 'deny' }; });
    for (const ev of ['will-navigate', 'will-redirect']) wc.on(ev, e => { if (e.isMainFrame && !WEB.test(e.url)) e.preventDefault(); });
    // Ctrl + lăn chuột phóng to trang. Electron không báo hướng lăn trong webview, nên cài một bộ nghe nhỏ ở vùng tách khỏi mã của trang.
    wc.on('dom-ready', () => wc.executeJavaScriptInIsolatedWorld(90, [{ code: `addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();console.debug('nah-zoom'+(e.deltaY<0?'+':'-'))},{capture:true,passive:false})` }]).catch(() => {}));
    wc.on('console-message', e => { const m = /^nah-zoom([+-])$/.exec(e.message); if (m) wc.setZoomLevel(Math.max(-4, Math.min(6, wc.getZoomLevel() + (m[1] === '+' ? 0.5 : -0.5)))); });
    wc.on('before-input-event', (e, i) => {
      if (i.type !== 'keyDown') return;
      const nav = wc.navigationHistory, only = i.control && !i.alt;
      if (i.key === 'F5' || (only && !i.shift && i.code === 'KeyR')) { e.preventDefault(); wc.reload(); }
      else if (i.alt && !i.control && /^Arrow(Left|Right)$/.test(i.code)) { e.preventDefault(); i.code === 'ArrowLeft' ? nav.goBack() : nav.goForward(); }
      else if (only && (i.code === 'Tab' || (i.shift ? /^Key[TWJOAEHB]$/ : /^(Digit[1-9]|KeyL)$/).test(i.code))) { e.preventDefault(); host.focus(); send('web:key', { code: i.code, shift: i.shift }); }
    });
  });
}

function createWindow() {
  const { bounds, maximized } = loadState();
  win = new BrowserWindow({
    width: 1440, height: 900, ...(bounds || {}), minWidth: 760, minHeight: 480,
    title: 'Nah Center', backgroundColor: '#181818', show: false, icon: path.join(__dirname, 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#181818', symbolColor: '#cccccc', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, webviewTag: true, plugins: true },      // plugins: khung xem PDF có sẵn của Chromium
  });
  if (maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  guardWeb(win.webContents);
  win.webContents.on('will-frame-navigate', e => { if (!e.isMainFrame && WEB.test(e.url)) { e.preventDefault(); send('web:open', 0, e.url); } });      // link trong trang HTML đang xem
  win.on('focus', () => { win.flashFrame(false); toasts.clearAll(); });
  win.on('close', e => {
    const st = loadState(), back = atWork > 0 && st.keep !== false && chats.bridge.background() && !(updating && update.install); keepRun = back;      // cài lại thư viện thì tiến trình nền cũng phải tắt
    if (!forceClose && (touched > 0 || (atWork > 0 && !(back && st.keepAsk === false)))) {
      const lost = [touched && T`${touched} terminal`, atWork && !back && T`${atWork} phiên`].filter(Boolean).join(T(' và '));
      if (back) {
        const r = dialog.showMessageBoxSync(win, {
          type: 'question', buttons: [T('Để chạy ngầm'), T('Dừng hết rồi đóng'), T('Ở lại')], defaultId: 0, cancelId: 2, noLink: true,
          message: T`${atWork} phiên đang làm dở`,
          detail: T`Để chạy ngầm thì các phiên làm tiếp khi app đã tắt, mở lại Nah Center là thấy kết quả.${lost ? T` ${lost} đang có việc sẽ bị dừng.` : ''}`,
        });
        if (r === 2) { e.preventDefault(); if (updating) saveState({ cut: undefined }); updating = false; return; } keepRun = r === 0; if (!keepRun && updating) saveState({ cut: undefined });      // bạn chọn dừng hết thì mở lại không tự chạy tiếp
      } else if (dialog.showMessageBoxSync(win, {
        type: 'question', buttons: [T('Đóng'), T('Ở lại')], defaultId: 1, cancelId: 1, noLink: true, message: T('Đóng Nah Center?'),
        detail: T`${lost} đang có việc sẽ bị dừng. Danh sách project và các phiên vẫn được giữ.`,
      }) === 1) { e.preventDefault(); if (updating) saveState({ cut: undefined }); updating = false; return; }
    }
    saveState({ bounds: win.getNormalBounds(), maximized: win.isMaximized() });
  });
  win.on('closed', () => { win = null; killAll(); });
  // giao diện lỗi giữa chừng thì nạp lại, phiên đang chạy không bị ảnh hưởng
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit' || !win || Date.now() - lastCrash < 20000) return; lastCrash = Date.now(); console.error(T('giao diện dừng:'), d.reason); setTimeout(() => win?.reload(), 300); });
}
let lastCrash = 0, left = null;
const leave = () => left ||= chats.bridge.leave(keepRun);
function killAll() {
  chats.stopAll(); leave();
  for (const p of ptys.values()) { try { p.kill(); } catch {} }
  ptys.clear();
}

// ---------- IPC ----------
ipcMain.handle('init', async () => {
  // tải lại giao diện thì terminal cũ không còn ai xem
  if (ready) { for (const p of ptys.values()) try { p.kill(); } catch {} ptys.clear(); }
  ready = true; const s = loadState(), live = await chats.bridge.live(); setTimeout(keepSat, 1500);
  return {
    // project WSL được kiểm tra sau, để cửa sổ không phải đợi WSL khởi động
    projects: await Promise.all((s.projects || []).map(async p => wsl.parse(p.path) ? { ...p, ...about(p.path), branch: '' }
      : { ...p, ...about(p.path), missing: !await isDirA(p.path), branch: await branchOf(p.path) })),
    remote: s.remote !== false, startMode: s.startMode || (s.newMode && s.newMode !== 'default' ? s.newMode : 'auto'), notify: s.notify !== false, links: s.links, sizes: s.sizes, flags: s.flags, marks: s.marks, mapShare: s.mapShare, mapTop: s.mapTop, models: s.models, commands: s.commands, ais: s.ais, distros: await wsl.distros(),
    layout: s.layout, shellId: s.shellId, collapsed: s.collapsed,
    shells: shells.map(({ id, name }) => ({ id, name,
      // các shell không có hàm claude ở trên thì menu + ghi rõ --settings; WSL không đọc được đường dẫn này
      claudeArgs: ['cmd', 'gitbash', 'default'].includes(id) ? `--settings "${slash(claudeSettings())}"` : '' })),
    usages: readUsages(), acct: await oneLogin(s),
    tools: TOOLS.filter(([c]) => which(c)).map(([cmd, name]) => ({ cmd, name })),
    hasCode: !!which('code'),
    add: await describe(pending.splice(0)), live, done: chats.bridge.done(), keep: s.keep !== false, sat: !!s.sat, drafts: s.drafts || {},
    platform: process.platform, version: app.getVersion(), autoUpdate: s.autoUpdate !== false, meters: s.meters !== false, autoGo: s.autoGo !== false, updated: await justUpdated(), ...reopen(s),
    build: WIN ? Number(os.release().split('.')[2]) : 0,
  };
});
// chuyển từ bản 1.7 (mỗi project một tài khoản) về một đăng nhập cho mỗi nơi
async function oneLogin(s) {
  if (!s.accts) return s.acct;
  const acct = {}, extra = []; for (const [place, l] of Object.entries(s.accts)) for (const { id, ...a } of l) if (id) extra.push([place, id]); else acct[place] = a;
  const us = readUsages(); for (const k of Object.keys(us)) if (!k.endsWith('|')) delete us[k]; try { fs.writeFileSync(usagesFile(), JSON.stringify(us)); } catch {}
  saveState({ acct }); Promise.all(extra.map(x => chats.accounts.dropExtra(...x))).then(() => saveState({ accts: undefined }));      // đăng xuất chưa xong mà tắt app thì lần sau làm lại
  return acct;
}
function about(p) { const w = wsl.parse(p); return { wsl: w ? w.distro : '', root: w ? w.dir : p }; }
async function describe(list) {
  const out = await Promise.all(list.map(async raw => {
    const w = wsl.parse(raw), p = w ? wsl.toUnc(w.distro, w.dir) : raw;
    return await isDirA(p) && { path: p, name: path.basename(p) || p, branch: await branchOf(p), ...about(p) };
  }));
  return out.filter(Boolean);
}
// folder mở gần đây trong VS Code, kể cả folder mở qua WSL
ipcMain.handle('recent', async () => {
  const root = path.join(app.getPath('appData'), 'Code', 'User', 'workspaceStorage'), names = await fs.promises.readdir(root).catch(() => []);
  const ds = await wsl.distros(), seen = new Map();
  await Promise.all(names.map(async n => {
    try {
      const { folder } = JSON.parse(await fs.promises.readFile(path.join(root, n, 'workspace.json'), 'utf8'));
      if (!folder) return;
      const time = (await fs.promises.stat(path.join(root, n, 'state.vscdb')).catch(() => fs.promises.stat(path.join(root, n)))).mtimeMs;
      const remote = /^vscode-remote:\/\/wsl(?:%2B|\+)([^/]+)(\/.*)$/i.exec(folder);
      let p, sub;
      if (remote) {
        const d = ds.find(x => x.toLowerCase() === decodeURIComponent(remote[1]).toLowerCase()); if (!d) return;
        sub = decodeURIComponent(remote[2]); p = wsl.toUnc(d, sub); sub = `${d}: ${sub}`;
      } else if (folder.startsWith('file://')) sub = p = require('url').fileURLToPath(folder);
      else return;
      if (!seen.has(p) || seen.get(p).time < time) seen.set(p, { path: p, name: path.basename(p), sub, time });
    } catch {}
  }));
  return [...seen.values()].sort((a, b) => b.time - a.time).slice(0, 25);
});
ipcMain.handle('describe', (_, list) => describe(list));
// chat thường: Claude Code luôn cần một folder để đứng, nên dùng riêng nah-chat trong folder home. File Claude tạo ra cũng nằm ở đó.
ipcMain.handle('loose', async (_, distro) => {
  try {
    const home = distro ? (await wsl.probe(distro))?.home : os.homedir(); if (!home) return { error: T`Không gọi được WSL (${distro}).` };
    const dir = distro ? wsl.toUnc(distro, home + '/nah-chat') : path.join(home, 'nah-chat'); await fs.promises.mkdir(dir, { recursive: true });
    return { ...(await describe([dir]))[0], name: T('Trò chuyện'), loose: true };
  } catch (e) { return { error: T`Không tạo được folder nah-chat: ${e.message}` }; }
});
ipcMain.handle('branches', (_, list) => Promise.all(list.map(branchOf)));
ipcMain.handle('pick', async (_, distro) => {
  const at = distro ? { defaultPath: wsl.toUnc(distro, (await wsl.probe(distro))?.home || '/home') } : {};
  const r = await dialog.showOpenDialog(win, {
    ...at, title: T('Chọn một hoặc nhiều folder project'), buttonLabel: T('Thêm'),
    properties: ['openDirectory', 'multiSelections'],
  });
  return r.canceled ? [] : describe(r.filePaths);
});
ipcMain.handle('confirm', async (_, message, detail, ok, alt) => {
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: [ok, ...(alt ? [alt] : []), T('Hủy')], defaultId: alt ? 2 : 1, cancelId: alt ? 2 : 1, noLink: true, message, detail,
  });
  return alt ? [1, 2, 0][r.response] : r.response === 0;      // có nút thứ hai thì trả 1, 2, hoặc 0 là hủy
});
ipcMain.on('lang', e => { e.returnValue = T.lang(); });
ipcMain.on('save', (_, patch) => {
  saveState(patch); if (patch.lang && patch.lang !== T.lang()) { T.set(patch.lang); chats.bridge.lang(); win?.reload(); return; } if ('remote' in patch) try { setupUsage(); } catch {}
  if (patch.notify) toasts.show({ id: 'thu', title: T('Thông báo đã bật'), body: T('Khi bạn ở app khác, Nah Center báo ở đây lúc một phiên cần bạn hoặc vừa xong.'), test: true });
  else if (patch.notify === false) toasts.clearAll();
});
// ---------- Nah Satellite: xem từ điện thoại, chạy trong tiến trình nền (satellite/) ----------
let tabsNow = null;
const satOn = () => !!loadState().sat && !left;
// tên và trạng thái từng tab như ở cột trái, không có nội dung; tắt Satellite thì không gửi đi đâu
ipcMain.on('tabs', (_, projects) => { tabsNow = projects; if (satOn()) chats.sat('tabs', [projects]); });
ipcMain.handle('sat:info', async (_, fresh) => { const r = await chats.sat('info', [!!fresh], true); return r && r.on ? { ...r, older: await chats.bridge.older() } : r; });
// thay ngay tiến trình nền bản cũ, giao diện đã hỏi bạn trước
ipcMain.handle('host:swap', () => chats.bridge.swap());
ipcMain.handle('sat:set', async (_, v) => { saveState({ sat: !!v }); const r = await chats.sat('set', [!!v], true); if (r?.error) saveState({ sat: false }); else keepSat(); return r; });
ipcMain.handle('sat:link', () => chats.sat('link', [], true));
ipcMain.handle('sat:way', (_, w, at) => chats.sat('way', at === undefined ? [w] : [w, at], true));
ipcMain.handle('sat:ctl', (_, id, v) => chats.sat('ctl', [id, !!v], true));
ipcMain.handle('sat:drop', (_, id) => chats.sat('drop', [id], true));
// tiến trình nền có thể vừa mở lại: bảo đảm nó đang chạy và có trạng thái các tab
async function keepSat() { if (!satOn()) return; const s = await chats.sat('state'); if (s?.on && !s.tabs && tabsNow && satOn()) chats.sat('tabs', [tabsNow]); }
setInterval(keepSat, 10000);
fs.rm(path.join(DATA, 'tabs.json'), { force: true }, () => {});      // bản trước ghi trạng thái các tab ra đây, giờ không cần nữa
ipcMain.on('touched', (_, n, work) => { touched = n; atWork = work || 0; });
// ---------- tự cập nhật từ GitHub ----------
const up = require('../bin/update'), ROOT = path.join(__dirname, '..');
const seen = process.argv.find(a => a.startsWith('--da-xet='))?.slice(9), flagFile = () => path.join(app.getPath('userData'), 'ban-moi');
let update = { state: '' }, updating = false;
async function checkUpdate() {
  const s = await up.check(ROOT, true, net.fetch).catch(e => ({ state: 'error', why: e.message })); update = { ...s, at: Date.now() };
  try { if (s.state === 'new') fs.writeFileSync(flagFile(), '1'); else if (s.state !== 'error') fs.rmSync(flagFile(), { force: true }); } catch {}
  send('update', update); return update;
}
ipcMain.handle('update:check', checkUpdate);
// tắt app rồi để launcher thay file và mở lại
// Bản cài sẵn không cần Node.js: chính file của app chạy được như Node.
const nodeExe = () => up.packed(ROOT) ? process.execPath : which('node');
function relaunch() {
  const node = nodeExe(); if (!node) return false;
  spawn(node, [path.join(ROOT, 'bin', 'nah.js'), `--cap-nhat=${process.pid}`, ...pending.map(f => `--folder=${f}`)], { cwd: up.packed(ROOT) ? DATA : ROOT, detached: true, stdio: 'ignore', windowsHide: true, env: { ...cleanEnv(), ...(up.packed(ROOT) ? { ELECTRON_RUN_AS_NODE: '1' } : {}) } }).unref(); return true;
}
ipcMain.handle('update:apply', (_, sure) => { if (update.state !== 'new' || !nodeExe()) return false; updating = true; if (sure && (!atWork || update.install || (loadState().keep !== false && chats.bridge.background()))) forceClose = true; saveState({ cut: Date.now() }); app.quit(); return true; });
app.on('will-quit', () => { try { if (fs.readFileSync(up.pidFile, 'utf8') === String(process.pid)) fs.rmSync(up.pidFile, { force: true }); } catch {} if (updating) { updating = false; relaunch(); } });
// app mở lại sau khi cập nhật: những tab đang mở lúc đó, để giao diện mở lại hết (reopen.js). cut: chính lần cập nhật làm app tắt, nên phiên bị dừng giữa chừng thì chạy tiếp
let gave = false;
function reopen(s) { if (gave) return {}; gave = true; const cut = !!s.cut && Date.now() - s.cut < 60 * 60e3; if (s.cut) saveState({ cut: undefined }); return seen ? { open: s.open || null, cut } : {}; }
async function justUpdated() { if (!seen) return null; if (seen === 'loi') return { error: true }; const news = await up.newsSince(ROOT, seen); return news ? { news } : null; }
ipcMain.on('notify', (_, o) => toasts.show(o));
ipcMain.on('unnotify', (_, id) => toasts.clear(id));
ipcMain.on('attention', () => { if (win && !win.isFocused()) win.flashFrame(true); });
ipcMain.on('open-url', (_, url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); });
ipcMain.on('reveal', (_, dir) => { if (isDir(dir)) shell.openPath(dir); else if (fs.existsSync(dir)) shell.showItemInFolder(dir); });
ipcMain.on('pulse', (_, on) => require('./machine').watch(!!on, send));
ipcMain.on('code', (_, dir) => {
  const w = wsl.parse(dir);
  if (w) return void shell.openExternal(`vscode://vscode-remote/wsl+${encodeURIComponent(w.distro)}${uriPath(w.dir)}`);
  if (!isDir(dir)) return;
  // chạy "code ." với cwd là folder, nên đường dẫn không bao giờ đi qua shell
  spawn('code .', { cwd: dir, shell: true, detached: !WIN, stdio: 'ignore', windowsHide: true }).on('error', () => {});
});

// số liệu lấy thẳng từ phiên chat, mới hơn số của status line nên ghi đè luôn
function keepUsage(key, u) {
  const m = { ...readUsages(), [key]: u }; try { fs.writeFileSync(usagesFile(), JSON.stringify(m)); } catch {}
  send('usage', key, u);
}
// now: số đi kèm câu trả lời vừa xong. Còn số hỏi riêng thì có khi cũ: lúc máy chủ bận, Claude Code đưa lại số lần trước của riêng phiên đó.
// Trong cùng một cửa sổ mức dùng chỉ tăng, nên số hỏi riêng mà thấp hơn số vừa nhận thì bỏ.
function onUsage(r, key, now) {
  if (/^(gpt|gem3?):/.test(key)) { const was = readUsages()[key] || {}; return keepUsage(key, { five: r.five || was.five, week: r.week || was.week }); }      // ChatGPT, Gemini: codex.js và agy.js đã đổi sẵn
  const one = (u, was) => {
    if (typeof u?.utilization !== 'number') return was; const n = { pct: u.utilization, reset: u.resets_at ? Date.parse(u.resets_at) / 1000 : 0, at: Date.now() };
    return !now && was && n.pct < was.pct && Math.abs(n.reset - was.reset) < 120 && n.at - was.at < 30 * 60e3 ? was : n;
  };
  const old = readUsages()[key] || {}, next = { five: one(r.five_hour, old.five), week: one(r.seven_day, old.week) };
  if (key === '|') try { fs.writeFileSync(usageFile(), JSON.stringify(next)); } catch {}
  keepUsage(key, next);
}
const { setup: setupToasts, fixPins } = require('./toasts'), toasts = setupToasts({ getWin: () => win, enabled: () => loadState().notify !== false, go: id => { front(); send('goto', id); } });
function front() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
const chats = require('./claude')({ send, getWin: () => win, env: cleanEnv, isDir: isDirA, onUsage, wslTerms: () => new Set([...ptys.values()].map(p => p.distro).filter(Boolean)) });
const uriPath = p => encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F');
// file Claude nhắc tới có thể là đường dẫn đầy đủ, tương đối, hoặc chỉ mỗi tên
async function here(cwd, file) {
  const w = wsl.parse(cwd);
  if (/^~[\\/]/.test(file)) file = (w ? (await wsl.probe(w.distro))?.home || '/root' : os.homedir()) + file.slice(1);
  const f = w && /^([a-z]):[\\/]|^[\\/]{2}wsl/i.test(file) && wsl.inside(file, w.distro) || file, inner = w && path.posix.resolve(w.dir, f);
  return { w, inner, full: w ? wsl.toUnc(w.distro, inner) : path.resolve(cwd, f) };
}
async function locate(cwd, file) {
  const ok = f => fs.promises.stat(f).then(s => s.isFile(), () => false), first = await here(cwd, file);
  if (await ok(first.full)) return first;
  const base = file.split(/[\\/]/).pop();
  const hit = (await chats.findFile(cwd, file.replace(/\\/g, '/'), base)); if (!hit) return null;
  const second = await here(cwd, hit); return await ok(second.full) ? second : null;
}
// ---------- xem file ngay trong app ----------
const KIND = {
  image: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon' },
  video: { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/mp4', mkv: 'video/x-matroska', ogv: 'video/ogg' },
  audio: { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' },
  pdf: { pdf: 'application/pdf' }, page: { html: 'text/html', htm: 'text/html' }, doc: { md: 'text/plain', markdown: 'text/plain', mdx: 'text/plain' },
};
const MIME = { ...Object.assign({}, ...Object.values(KIND)), css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', txt: 'text/plain' };
const extOf = f => path.extname(f).slice(1).toLowerCase(), kindOf = f => Object.keys(KIND).find(k => KIND[k][extOf(f)]);
// chỉ giao cho app khác những loại chắc chắn là tài liệu hay media; file chạy được thì không bao giờ mở thẳng
const OUT = new Set([...Object.keys(KIND).filter(k => k !== 'page').flatMap(k => Object.keys(KIND[k])), 'html', 'htm', 'avi', 'wmv', 'flv', 'docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'ods', 'csv', 'tsv', 'pptx', 'ppt', 'odp', 'txt', 'zip', '7z', 'rar', 'psd', 'ai', 'fig']);
// giao diện chỉ đọc được file main.js vừa cấp mã; trang HTML đọc thêm được file cùng folder với nó
const passes = new Map();
function pass(full, dir) { const id = require('crypto').randomBytes(12).toString('hex'); passes.set(id, { full, dir: dir && path.dirname(full) }); if (passes.size > 400) passes.delete(passes.keys().next().value); return `nahfile://${id}/${encodeURIComponent(path.basename(full))}`; }
protocol.registerSchemesAsPrivileged([{ scheme: 'nahfile', privileges: { standard: true, secure: true, stream: true } }]);
async function serveFile(req) {
  const u = new URL(req.url), g = passes.get(u.hostname), no = c => new Response('', { status: c }); if (!g) return no(404);
  let full = g.full;
  if (g.dir) { full = path.resolve(g.dir, '.' + path.sep + decodeURIComponent(u.pathname).replace(/^\/+/, '')); const r = path.relative(g.dir, full); if (r.startsWith('..') || path.isAbsolute(r)) return no(403); }
  const st = await fs.promises.stat(full).catch(() => null); if (!st?.isFile()) return no(404);
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || ''); let a = 0, b = st.size - 1;
  if (m) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - m[2]); if (a > b) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${st.size}` } }); }
  const type = MIME[extOf(full)] || 'application/octet-stream', head = { 'Content-Type': type + (/^text|json/.test(type) ? '; charset=utf-8' : ''), 'Accept-Ranges': 'bytes', 'Content-Length': String(Math.max(0, b - a + 1)), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (m) head['Content-Range'] = `bytes ${a}-${b}/${st.size}`;
  return new Response(st.size ? Readable.toWeb(fs.createReadStream(full, { start: a, end: b })) : '', { status: m ? 206 : 200, headers: head });
}
const TEXT_MAX = 2e6;
ipcMain.handle('view', async (_, cwd, file) => {
  const f = await locate(cwd, file);
  if (!f) { const d = await here(cwd, file); return await isDirA(d.full) ? { dir: d.full } : { error: T`Không tìm thấy file ${file}` }; }
  const st = await fs.promises.stat(f.full), kind = kindOf(f.full), r = { file: f.inner || f.full, size: st.size, mtime: st.mtimeMs, kind: kind || 'text', open: OUT.has(extOf(f.full)) };
  if (['image', 'video', 'audio', 'pdf', 'page'].includes(kind)) r.url = pass(f.full, kind === 'page');
  if (!kind || kind === 'page' || kind === 'doc') {
    const h = await fs.promises.open(f.full); try { const n = Math.min(st.size, TEXT_MAX), b = Buffer.alloc(n); await h.read(b, 0, n, 0); if (!b.subarray(0, 8000).includes(0)) { r.text = b.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'); if (st.size > n) r.cut = n; } } finally { await h.close(); }
  }
  return r;
});
// Chép từ khung xem file. what: ảnh, chữ, cả file, hay đường dẫn. Ảnh PNG và JPEG chép thẳng; loại khác thì trả về cho giao diện đổi sang PNG.
const COPY_MAX = 50e6, putImage = i => clipboard.write([new ClipboardItem({ 'image/png': new Blob([i.toPNG()], { type: 'image/png' }) })]);
ipcMain.handle('copy-out', async (_, cwd, file, what) => {
  try {
    const f = await locate(cwd, file); if (!f) return { error: T`Không tìm thấy file ${file}` }; if (what === 'path') { await clipboard.writeText(f.inner || f.full); return {}; }
    if (what === 'file') { await require('./clip')(f.full); return {}; }
    if ((await fs.promises.stat(f.full)).size > COPY_MAX) return { error: T('File lớn quá, chép cả file thì được.') }; const b = await fs.promises.readFile(f.full);
    if (what === 'text') { if (b.subarray(0, 8000).includes(0)) return { error: T('File này không phải dạng chữ.') }; await clipboard.writeText(b.toString('utf8').replace(/^\uFEFF/, '')); return {}; }
    const i = nativeImage.createFromBuffer(b); if (i.isEmpty()) return { url: `data:${MIME[extOf(f.full)] || 'image/png'};base64,${b.toString('base64')}` }; await putImage(i); return {};
  } catch (e) { return { error: e.message }; }
});
ipcMain.handle('copy-png', async (_, url) => { const i = nativeImage.createFromDataURL(String(url)); if (i.isEmpty()) return false; await putImage(i); return true; });
// Lưu từng chỗ sửa trên trang .md: chỉ thay đúng đoạn đó, giữ nguyên kiểu xuống dòng và phần còn lại của file.
// pre, post là chữ đứng ngay trước và sau. Claude vừa sửa cùng file thì vẫn tìm lại được đúng đoạn; không chắc là đoạn nào thì không ghi gì cả.
const docWait = new Map();
ipcMain.handle('doc:edit', async (_, cwd, file, { mtime, edits }) => {
  const f = await locate(cwd, file); if (!f) return { error: T`Không tìm thấy file ${file}` }; if (kindOf(f.full) !== 'doc') return { error: T('File này không phải dạng chữ.') };
  const run = (docWait.get(f.full) || Promise.resolve()).then(async () => {
    const b = await fs.promises.readFile(f.full), st = await fs.promises.stat(f.full); let raw = b.toString('utf8'); if (!Buffer.from(raw).equals(b)) return { error: T('File này không phải UTF-8.') };
    const bom = raw[0] === '\uFEFF' ? '\uFEFF' : ''; raw = raw.slice(bom.length); const eol = /\r\n/.test(raw) ? '\r\n' : '\n'; let s = raw.replace(/\r\n/g, '\n');
    const spots = t => { const out = []; for (let i = s.indexOf(t); i >= 0 && out.length < 2; i = s.indexOf(t, i + 1)) out.push(i); return out; };
    // vị trí tính theo \n đổi sang vị trí thật trong file
    const real = i => { let k = 0, n = -1, at = 0; while ((n = raw.indexOf('\r\n', at)) >= 0 && n - k < i) { k++; at = n + 2; } return i + k; };
    for (const { a, old, text, pre, post } of edits) {
      let i = s.startsWith(pre + old + post, a - pre.length) ? a : -1;
      if (i < 0) for (const [x, y] of [[pre, post], [pre.slice(-24), post.slice(0, 24)], [pre, ''], ['', post]]) { if ((x + old + y).length < 12) continue; const all = spots(x + old + y); if (all.length === 1) { i = all[0] + x.length; break; } }
      if (i < 0) return { conflict: true }; const p = real(i), q = real(i + old.length); raw = raw.slice(0, p) + text.replace(/\n/g, eol) + raw.slice(q); s = s.slice(0, i) + text + s.slice(i + old.length);
    }
    await fs.promises.writeFile(f.full, bom + raw); const now = await fs.promises.stat(f.full); return { mtime: now.mtimeMs, size: now.size, ...(st.mtimeMs !== mtime ? { text: s } : {}) };
  }).catch(e => ({ error: e.message }));
  docWait.set(f.full, run); run.finally(() => { if (docWait.get(f.full) === run) docWait.delete(f.full); }); return run;
});
const misses = new Map();
ipcMain.handle('exist', async (_, cwd, list) => {
  const all = (await chats.filesOf(cwd).catch(() => [])), names = new Set(), paths = new Set(all); for (const f of all) names.add(f.slice(f.lastIndexOf('/') + 1));
  const out = await Promise.all(list.slice(0, 400).map(async f => { const s = f.replace(/\\/g, '/').replace(/^\.\//, ''); if (paths.has(s) || (!s.includes('/') && names.has(s))) return f; const h = await here(cwd, f); return fs.promises.stat(h.full).then(x => x.isFile() ? f : null, () => null); }));
  const lost = list.filter((f, i) => !out[i] && !/[\\/]/.test(f) && !(misses.get(cwd + f) > Date.now()));
  const more = lost.length ? await chats.findNames(cwd, lost).catch(() => new Set()) : new Set(); for (const f of lost) if (!more.has(f)) misses.set(cwd + f, Date.now() + 60000);
  return [...out.filter(Boolean), ...more];
});
ipcMain.on('open-out', async (_, cwd, file, folder) => { const f = await locate(cwd, file); if (!f) return; if (folder || !OUT.has(extOf(f.full))) shell.showItemInFolder(f.full); else shell.openPath(f.full); });
ipcMain.handle('open-file', async (_, cwd, file, line) => {
  const at = Number(line) > 0 ? Number(line) : 1, f = await locate(cwd, file); if (!f) return false;
  const { w, inner, full } = f;
  if (!which('code')) { shell.showItemInFolder(full); return true; }
  shell.openExternal(w ? `vscode://vscode-remote/wsl+${encodeURIComponent(w.distro)}${uriPath(inner)}:${at}`
    : `vscode://file/${uriPath(slash(full)).replace(/^\//, '')}:${at}`);
  return true;
});

// Đăng nhập là việc bạn tự làm bằng Claude Code gốc: app chỉ cho biết câu lệnh để điền sẵn vào terminal
ipcMain.handle('acct:cmd', async (_, place, shellId) => {
  if (place) { const b = (await wsl.probe(place))?.bin || 'claude'; return `${/[^\w./@+-]/.test(b) ? `'${b}'` : b} auth login`; }
  const ps = /^(pwsh|powershell)$/.test(shellId), f = !which('claude') && chats.bundledCli();
  return f ? `${ps ? '& ' : ''}"${slash(f)}" auth login` : ps ? 'claude auth login' : '"claude" auth login';
});
ipcMain.handle('pty:spawn', (_, { id, cwd, shellId, cols, rows }) => {
  const w = wsl.parse(cwd), inner = w && { file: wsl.EXE, args: ['-d', w.distro, '--cd', w.dir] };
  const sh = inner ? { name: w.distro, ...inner } : shells.find(s => s.id === shellId) || shells[0];
  if (!sh) return { error: T('Không tìm thấy shell nào trên máy.') };
  if (!w && !isDir(cwd)) return { error: T`Folder không còn ở đây: ${cwd}` };
  const env = { ...cleanEnv(), TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'NahCenter' };
  env.NAH_CLAUDE_SETTINGS = claudeSettings();
  let p;
  try { p = pty.spawn(sh.file, sh.args, { name: 'xterm-256color', cwd: w ? os.homedir() : cwd, env, cols, rows }); }
  catch (e) { return { error: T`Không mở được ${sh.name}: ${e.message}` }; }
  p.distro = w?.distro || ''; ptys.set(id, p);
  let buf = '', timer = null;
  const flush = () => { timer = null; const d = buf; buf = ''; if (d) send('pty:data', id, d); };
  p.onData(d => { buf += d; if (!timer) timer = setTimeout(flush, 8); });
  p.onExit(({ exitCode }) => { clearTimeout(timer); flush(); ptys.delete(id); send('pty:exit', id, exitCode); });
  return { name: sh.name };
});
ipcMain.on('pty:write', (_, id, d) => ptys.get(id)?.write(d));
ipcMain.on('pty:resize', (_, id, c, r) => { try { ptys.get(id)?.resize(c, r); } catch {} });
ipcMain.on('pty:kill', (_, id) => { try { ptys.get(id)?.kill(); } catch {} });

// ---------- khởi động: chỉ một cửa sổ duy nhất ----------
app.setAppUserModelId(toasts.APP_ID);
if (!app.requestSingleInstanceLock({ folders: pending })) app.quit();
else {
  app.on('second-instance', (_e, _argv, _cwd, data) => {
    const folders = (data && data.folders) || [];
    if (win && ready) send('add', describe(folders)); else pending.push(...folders);
    front();
  });
  app.whenReady().then(async () => {
    for (const x of [session.defaultSession, session.fromPartition('persist:web')]) x.setSpellCheckerEnabled(false);      // khỏi tải từ điển của Google
    // mở từ Start Menu hay taskbar thì không qua lệnh nah: có bản mới tải sẵn thì đi vòng qua launcher trước khi hiện cửa sổ
    if (seen === undefined && loadState().autoUpdate !== false && fs.existsSync(flagFile())) {
      const s = await up.check(ROOT, false).catch(() => ({})); fs.rmSync(flagFile(), { force: true });
      if (s.state === 'new' && !s.install && relaunch()) return app.quit();      // phải cài thư viện thì mất vài phút, để bạn tự bấm
    }
    try { fs.writeFileSync(up.pidFile, String(process.pid)); } catch {}
    const look = () => { if (loadState().autoUpdate !== false) checkUpdate(); }; setTimeout(look, 12000); setInterval(look, 30 * 60e3);
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    protocol.handle('nahfile', serveFile);
    shells = findShells();
    try { setupUsage(); } catch (e) { console.error('usage:', e.message); }
    createWindow();
    if (loadState().notify !== false) toasts.prepare();
    fixPins();
    // cửa sổ ẩn thì đồng hồ của trang bị Chromium làm chậm tới cả phút, nên nhịp dò câu hỏi trong terminal lấy từ đây
    setInterval(() => { if (ptys.size && win && !win.isFocused()) send('tick'); }, 2000);
  });
  app.on('window-all-closed', () => app.quit());
  let gone = false;
  app.on('before-quit', () => { toasts.clearAll(); });
  app.on('will-quit', e => { if (gone) return; e.preventDefault(); killAll(); Promise.race([leave(), new Promise(r => setTimeout(r, 2500))]).finally(() => setTimeout(() => { gone = true; app.quit(); }, 20)); });      // đợi một nhịp: gọi quit ngay trong lúc will-quit còn chạy thì Electron bỏ qua
}
