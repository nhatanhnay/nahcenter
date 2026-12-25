const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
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
} catch (e) { console.error('dữ liệu cũ:', e.message); }
// V8 ưu tiên ít RAM: đo được bớt khoảng 50 MB sau vài câu trả lời dài, vẽ một câu rất dài chậm thêm khoảng 20 ms
app.commandLine.appendSwitch('js-flags', '--optimize-for-size');
const stateFile = () => path.join(app.getPath('userData'), 'state.json');
let win = null;
let ready = false;
let forceClose = false;
let touched = 0;            // số terminal người dùng đã gõ lệnh vào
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
const TOOLS = [['claude', 'Claude Code'], ['codex', 'Codex'], ['gemini', 'Gemini CLI'], ['opencode', 'OpenCode']];

// ---------- usage của Claude ----------
// File settings này chỉ áp dụng cho các phiên mở trong Nah Center (claude --settings),
// không sửa ~/.claude/settings.json của người dùng.
const usageFile = () => path.join(app.getPath('userData'), 'usage.json');
const claudeSettings = () => path.join(app.getPath('userData'), 'claude-settings.json');
const slash = p => p.replace(/\\/g, '/');
function readUsage() { try { return JSON.parse(fs.readFileSync(usageFile(), 'utf8')); } catch { return null; } }
function setupUsage() {
  let own = {};
  try {
    const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    own = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).statusLine || {};
  } catch {}
  const command = `node "${slash(path.join(__dirname, 'usage-statusline.js'))}" "${slash(usageFile())}"`;
  fs.writeFileSync(claudeSettings(), JSON.stringify({ remoteControlAtStartup: loadState().remote !== false, statusLine: { ...own, type: 'command', command } }, null, 2));
  fs.unwatchFile(usageFile());
  fs.watchFile(usageFile(), { interval: 2000 }, () => send('usage', readUsage()));
}
// Trong PowerShell, gõ "claude" như bình thường cũng được kèm file settings trên.
// Lệnh con như "claude update" hay "claude mcp" được chuyển thẳng, không thêm gì.
const PS_INIT = "function global:claude { $c = Get-Command claude -CommandType Application,ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1; "
  + "if (-not $c) { Write-Error 'Không tìm thấy lệnh claude'; return }; $a = @($args); "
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

// Warp và Claude Code để lại vài biến; giữ lại sẽ làm tiến trình con tưởng đang chạy bên trong chúng
function cleanEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(WARP_|ELECTRON_)|^(CLAUDECODE|CLAUDE_PID|TERM_PROGRAM_VERSION|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|CHILD_SESSION|SSE_PORT|EXECPATH))$/.test(k)) delete env[k];
  return env;
}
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
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, webviewTag: true },
  });
  if (maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  guardWeb(win.webContents);
  win.on('focus', () => { win.flashFrame(false); toasts.clearAll(); });
  win.on('close', e => {
    if (!forceClose && touched > 0) {
      const r = dialog.showMessageBoxSync(win, {
        type: 'question', buttons: ['Đóng', 'Ở lại'], defaultId: 1, cancelId: 1, noLink: true,
        message: 'Đóng Nah Center?',
        detail: `${touched} tab đang có việc sẽ bị dừng. Danh sách project và các phiên Claude vẫn được giữ.`,
      });
      if (r === 1) { e.preventDefault(); return; }
    }
    saveState({ bounds: win.getNormalBounds(), maximized: win.isMaximized() });
  });
  win.on('closed', () => { win = null; killAll(); });
}
function killAll() {
  chats.stopAll();
  for (const p of ptys.values()) { try { p.kill(); } catch {} }
  ptys.clear();
}

// ---------- IPC ----------
ipcMain.handle('init', async () => {
  ready = true;
  const s = loadState();
  return {
    // project WSL được kiểm tra sau, để cửa sổ không phải đợi WSL khởi động
    projects: await Promise.all((s.projects || []).map(async p => wsl.parse(p.path) ? { ...p, ...about(p.path), branch: '' }
      : { ...p, ...about(p.path), missing: !await isDirA(p.path), branch: await branchOf(p.path) })),
    remote: s.remote !== false, newMode: s.newMode, notify: s.notify !== false, links: s.links, flags: s.flags, marks: s.marks, mapWidth: s.mapWidth, models: s.models, commands: s.commands, distros: await wsl.distros(),
    layout: s.layout, shellId: s.shellId, collapsed: s.collapsed,
    shells: shells.map(({ id, name }) => ({ id, name,
      // các shell không có hàm claude ở trên thì menu + ghi rõ --settings; WSL không đọc được đường dẫn này
      claudeArgs: ['cmd', 'gitbash', 'default'].includes(id) ? `--settings "${slash(claudeSettings())}"` : '' })),
    usage: readUsage(),
    tools: TOOLS.filter(([c]) => which(c)).map(([cmd, name]) => ({ cmd, name })),
    hasCode: !!which('code'),
    add: await describe(pending.splice(0)),
    platform: process.platform,
    build: WIN ? Number(os.release().split('.')[2]) : 0,
  };
});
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
ipcMain.handle('branches', (_, list) => Promise.all(list.map(branchOf)));
ipcMain.handle('pick', async (_, distro) => {
  const at = distro ? { defaultPath: wsl.toUnc(distro, (await wsl.probe(distro))?.home || '/home') } : {};
  const r = await dialog.showOpenDialog(win, {
    ...at, title: 'Chọn một hoặc nhiều folder project', buttonLabel: 'Thêm',
    properties: ['openDirectory', 'multiSelections'],
  });
  return r.canceled ? [] : describe(r.filePaths);
});
ipcMain.handle('confirm', async (_, message, detail, ok) => {
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: [ok, 'Hủy'], defaultId: 1, cancelId: 1, noLink: true, message, detail,
  });
  return r.response === 0;
});
ipcMain.on('save', (_, patch) => {
  saveState(patch); if ('remote' in patch) try { setupUsage(); } catch {}
  if (patch.notify) toasts.show({ id: 'thu', title: 'Thông báo đã bật', body: 'Khi bạn ở app khác, Nah Center báo ở đây lúc một phiên cần bạn hoặc vừa xong.', test: true });
  else if (patch.notify === false) toasts.clearAll();
});
ipcMain.on('touched', (_, n) => { touched = n; });
ipcMain.on('notify', (_, o) => toasts.show(o));
ipcMain.on('unnotify', (_, id) => toasts.clear(id));
ipcMain.on('attention', () => { if (win && !win.isFocused()) win.flashFrame(true); });
ipcMain.on('open-url', (_, url) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); });
ipcMain.on('reveal', (_, dir) => { if (isDir(dir)) shell.openPath(dir); });
ipcMain.on('code', (_, dir) => {
  const w = wsl.parse(dir);
  if (w) return void shell.openExternal(`vscode://vscode-remote/wsl+${encodeURIComponent(w.distro)}${uriPath(w.dir)}`);
  if (!isDir(dir)) return;
  // chạy "code ." với cwd là folder, nên đường dẫn không bao giờ đi qua shell
  spawn('code .', { cwd: dir, shell: true, detached: !WIN, stdio: 'ignore', windowsHide: true }).on('error', () => {});
});

// số liệu lấy thẳng từ phiên chat, mới hơn số của status line nên ghi đè luôn
function onUsage(r) {
  const one = u => u && typeof u.utilization === 'number' ? { pct: u.utilization, reset: u.resets_at ? Date.parse(u.resets_at) / 1000 : 0, at: Date.now() } : undefined;
  const old = readUsage() || {}, next = { five: one(r.five_hour) || old.five, week: one(r.seven_day) || old.week };
  try { fs.writeFileSync(usageFile(), JSON.stringify(next)); } catch {}
  send('usage', next);
}
const toasts = require('./toasts')({ getWin: () => win, enabled: () => loadState().notify !== false, go: id => { front(); send('goto', id); } });
function front() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
const chats = require('./claude')({ send, getWin: () => win, env: cleanEnv, isDir: isDirA, onUsage });
const uriPath = p => encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F');
// file Claude nhắc tới có thể là đường dẫn đầy đủ, tương đối, hoặc chỉ mỗi tên
async function locate(cwd, file) {
  const w = wsl.parse(cwd), ok = f => fs.promises.stat(f).then(s => s.isFile(), () => false);
  const at = f => { const inner = w && path.posix.resolve(w.dir, f); return { w, inner, full: w ? wsl.toUnc(w.distro, inner) : path.resolve(cwd, f) }; };
  const win = w && /^([a-z]):[\\/]|^[\\/]{2}wsl/i.test(file) && wsl.inside(file, w.distro), first = at(win || file);
  if (await ok(first.full)) return first;
  const base = file.split(/[\\/]/).pop();
  const hit = (await chats.findFile(cwd, file.replace(/\\/g, '/'), base)); if (!hit) return null;
  const second = at(hit); return await ok(second.full) ? second : null;
}
const IMAGE = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', bmp: 'bmp', svg: 'svg+xml', avif: 'avif', ico: 'x-icon' };
ipcMain.handle('image', async (_, cwd, file) => {
  const type = IMAGE[file.split('.').pop().toLowerCase()], f = type && await locate(cwd, file);
  if (!f) return { error: `Không tìm thấy ảnh ${file}` };
  if ((await fs.promises.stat(f.full)).size > 60e6) return { error: 'Ảnh lớn hơn 60 MB, hãy mở bằng VS Code.' };
  return { file: f.inner || f.full, url: `data:image/${type};base64,${(await fs.promises.readFile(f.full)).toString('base64')}` };
});
ipcMain.handle('open-file', async (_, cwd, file, line) => {
  const at = Number(line) > 0 ? Number(line) : 1, f = await locate(cwd, file); if (!f) return false;
  const { w, inner, full } = f;
  if (!which('code')) { shell.showItemInFolder(full); return true; }
  shell.openExternal(w ? `vscode://vscode-remote/wsl+${encodeURIComponent(w.distro)}${uriPath(inner)}:${at}`
    : `vscode://file/${uriPath(slash(full)).replace(/^\//, '')}:${at}`);
  return true;
});

ipcMain.handle('pty:spawn', (_, { id, cwd, shellId, cols, rows, login }) => {
  const w = wsl.parse(cwd), inner = w && (login ? wsl.loginArgs(w) : { file: wsl.EXE, args: ['-d', w.distro, '--cd', w.dir] });
  const cli = login && chats.bundledCli();
  const sh = inner ? { name: w.distro, ...inner } : cli ? { name: 'Đăng nhập', file: cli, args: ['auth', 'login'] } : shells.find(s => s.id === shellId) || shells[0];
  if (!sh) return { error: 'Không tìm thấy shell nào trên máy.' };
  if (!w && !isDir(cwd)) return { error: `Folder không còn ở đây: ${cwd}` };
  const env = { ...cleanEnv(), ...(inner?.env || {}), TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'NahCenter' };
  env.NAH_CLAUDE_SETTINGS = claudeSettings();
  let p;
  try { p = pty.spawn(sh.file, sh.args, { name: 'xterm-256color', cwd: w ? os.homedir() : cwd, env, cols, rows }); }
  catch (e) { return { error: `Không mở được ${sh.name}: ${e.message}` }; }
  ptys.set(id, p);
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
  app.whenReady().then(() => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    shells = findShells();
    try { setupUsage(); } catch (e) { console.error('usage:', e.message); }
    createWindow();
    if (loadState().notify !== false) toasts.prepare();
    // cửa sổ ẩn thì đồng hồ của trang bị Chromium làm chậm tới cả phút, nên nhịp dò câu hỏi trong terminal lấy từ đây
    setInterval(() => { if (ptys.size && win && !win.isFocused()) send('tick'); }, 2000);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { toasts.clearAll(); killAll(); });
}
