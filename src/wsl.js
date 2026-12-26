// Cầu nối WSL. Project trong WSL được lưu bằng đường dẫn mạng \\wsl.localhost\<distro>\home\...
// để Windows đọc file được, còn lệnh thì luôn chạy bên trong WSL bằng đường dẫn Linux.
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { spawn, execFile } = require('child_process');

const WIN = process.platform === 'win32';
const EXE = process.env.NAH_WSL || (WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wsl.exe') : '');
const available = !!EXE && fs.existsSync(EXE);
const SEP = WIN ? '\\' : '/';

// \\wsl.localhost\Ubuntu\home\nah\web  ->  { distro: 'Ubuntu', dir: '/home/nah/web' }
function parse(p) {
  const m = /^[\\/]{2}(?:wsl\.localhost|wsl\$)[\\/]([^\\/]+)(.*)$/i.exec(p || '');
  return m && { distro: m[1], dir: m[2].replace(/\\/g, '/').replace(/(.)\/+$/, '$1') || '/' };
}
const toUnc = (distro, dir) => `${SEP}${SEP}wsl.localhost${SEP}${distro}${dir.replace(/\//g, SEP)}`;
// đường dẫn của một file nhìn từ bên trong WSL
function inside(file, distro) {
  const w = parse(file);
  if (w) return w.distro.toLowerCase() === distro.toLowerCase() ? w.dir : null;
  const m = /^([a-z]):[\\/](.*)$/i.exec(file);
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}` : file.startsWith('/') ? file : null;
}

const run = (args, opt = {}) => new Promise(ok => {
  if (!available) return ok('');
  execFile(EXE, args, { windowsHide: true, timeout: 30000, maxBuffer: 32e6, encoding: 'buffer', ...opt, env: { ...process.env, WSL_UTF8: '1', ...(opt.env || {}) } },
    (e, out) => ok((out || Buffer.alloc(0)).toString('utf8').replace(/\0/g, '')));
});
let distrosP = null;
const distros = () => (distrosP ||= run(['-l', '-q']).then(s => s.split(/\r?\n/).map(x => x.trim()).filter(x => x && !/^docker-desktop/i.test(x))));

// ---------- chạy Claude Code bên trong WSL ----------
// Script và tham số đi qua biến môi trường dạng base64, nên không vướng cách Windows bọc dấu nháy.
const SCRIPT = fs.readFileSync(path.join(__dirname, 'wsl-claude.sh'));
const BOOT = ['--exec', 'bash', '-lc', 'exec bash <(echo $NAH_SH | base64 -d)'];
function wslEnv(args, extra = {}) {
  const env = { NAH_SH: SCRIPT.toString('base64'), NAH_ARGS: Buffer.from(args.map(a => a + '\0').join('')).toString('base64'), ...extra };
  return { ...env, WSLENV: [process.env.WSLENV, ...Object.keys(env).map(k => `${k}/u`)].filter(Boolean).join(':') };
}
const probes = new Map();
function probe(distro, again) {
  if (again) probes.delete(distro);
  if (!probes.has(distro)) {
    probes.set(distro, run(['-d', distro, ...BOOT], { env: wslEnv(['--nah-probe']) }).then(out => {
      const m = /__NAH__([^\t\n]*)\t([^\t\n]*)\t([^\t\n]*)/.exec(out);
      if (!m) { probes.delete(distro); return null; }
      return { home: m[1], bin: m[2], version: m[3] };
    }));
  }
  return probes.get(distro);
}
// env: các biến SDK đặt thêm; chỉ chuyển biến của Claude, không mang cấu hình phía Windows sang
function spawnClaude({ distro, dir }, bin, { args, env, signal }) {
  const extra = { NAH_BIN: bin };
  for (const [k, v] of Object.entries(env || {})) if (/^CLAUDE_(CODE_|AGENT_SDK)/.test(k) && v != null && process.env[k] !== v) extra[k] = v;
  return spawn(EXE, ['-d', distro, '--cd', dir, ...BOOT], { env: { ...process.env, ...wslEnv(args, extra) }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, signal });
}
// lệnh ngắn của Claude Code, lấy kết quả
const claude = ({ distro, dir }, args, more) => run(['-d', distro, '--cd', dir, ...BOOT], { env: wslEnv(args, more) });
// một script bash chạy lâu, nhận lệnh qua stdin
function shell(distro, script, more = {}) {
  const env = { NAH_SH: Buffer.from(script).toString('base64'), ...more };
  return spawn(EXE, ['-d', distro, ...BOOT], { env: { ...process.env, ...env, WSLENV: [process.env.WSLENV, ...Object.keys(env).map(k => `${k}/u`)].filter(Boolean).join(':') }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
}
// một chương trình chạy lâu trong folder của project, nói chuyện hai chiều; dòng đầu nó in ra là mã tiến trình bên trong WSL
function talk({ distro, dir }, bin, args) {
  const env = { NAH_SH: Buffer.from(`b=$NAH_BIN; mapfile -d '' -t a < <(printf %s "$NAH_ARGS" | base64 -d); unset NAH_BIN NAH_ARGS NAH_SH; printf '{"pid":%d}\\n' $$; exec "$b" "\${a[@]}"`).toString('base64'), NAH_BIN: bin, NAH_ARGS: Buffer.from(args.map(a => a + '\0').join('')).toString('base64') };
  return spawn(EXE, ['-d', distro, '--cd', dir, ...BOOT], { env: { ...process.env, ...env, WSLENV: [process.env.WSLENV, ...Object.keys(env).map(k => `${k}/u`)].filter(Boolean).join(':') }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
}
const git = ({ distro, dir }, args) => run(['-d', distro, '--cd', dir, '--exec', 'git', ...args], { timeout: 15000 });

// ---------- lịch sử phiên trong ~/.claude của WSL ----------
async function sessionDir(w) {
  const p = await probe(w.distro); if (!p) return null;
  const root = toUnc(w.distro, `${p.home}/.claude/projects`), key = w.dir.replace(/[^a-zA-Z0-9]/g, '-');
  if (key.length <= 200) return path.join(root, key);
  const hit = (await fsp.readdir(root).catch(() => [])).find(n => n.startsWith(key.slice(0, 200)));
  return hit ? path.join(root, hit) : null;
}
async function ends(file, size) {
  const h = await fsp.open(file, 'r');
  try {
    const n = 65536, a = Buffer.alloc(Math.min(n, size)); await h.read(a, 0, a.length, 0);
    if (size <= n) return [a.toString('utf8'), ''];
    const b = Buffer.alloc(Math.min(n, size - n)); await h.read(b, 0, b.length, size - b.length);
    return [a.toString('utf8'), b.toString('utf8')];
  } finally { await h.close(); }
}
const lastOf = (text, key) => { let v = ''; for (const m of text.matchAll(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`, 'g'))) { try { v = JSON.parse(m[1]) || v; } catch {} } return v; };
async function info(file, st) {
  const [head, tail] = await ends(file, st.size), all = head + '\n' + tail;
  return { title: lastOf(all, 'customTitle') || lastOf(all, 'aiTitle') || lastOf(all, 'lastPrompt'), side: /^\{[^\n]*"isSidechain":true/.test(head) };
}
const UUID = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/;
async function listSessions(w, every) {
  const dir = await sessionDir(w); if (!dir) return [];
  const names = (await fsp.readdir(dir).catch(() => [])).filter(n => UUID.test(n));
  const all = await Promise.all(names.map(async n => { const f = path.join(dir, n), st = await fsp.stat(f).catch(() => null); return st && { f, st, sid: n.slice(0, -6) }; }));
  const top = all.filter(Boolean).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs).slice(0, every ? Infinity : 40), out = [];
  // đọc từng đợt, vì mỗi file là một lượt đi qua WSL
  for (let i = 0; i < top.length; i += 40) out.push(...await Promise.all(top.slice(i, i + 40).map(async s => { const i = await info(s.f, s.st).catch(() => null); return i && i.title && !i.side && { sid: s.sid, title: i.title.split('\n')[0].slice(0, 200), time: s.st.mtimeMs }; })));
  return out.filter(Boolean);
}
async function titleOf(w, sid) {
  const dir = await sessionDir(w), f = dir && path.join(dir, sid + '.jsonl');
  const st = f && await fsp.stat(f).catch(() => null); if (!st) return '';
  const [a, b] = await ends(f, st.size); return lastOf(a + '\n' + b, 'customTitle') || lastOf(a + '\n' + b, 'aiTitle');
}
function noPics(m) {
  if (m.toolUseResult?.file?.base64) m.toolUseResult = { ...m.toolUseResult, file: { ...m.toolUseResult.file, base64: '' } };
  for (const b of Array.isArray(m.message?.content) ? m.message.content : []) if (b.type === 'tool_result' && Array.isArray(b.content)) b.content = b.content.map(x => x.type === 'image' ? { type: 'image' } : x);
}
async function store(w, pics) {
  const dir = await sessionDir(w);
  return { append: async () => {}, load: async ({ sessionId }) => {
    const all = dir && await fsp.readFile(path.join(dir, sessionId + '.jsonl')).catch(() => null), out = []; if (!all?.length) return null;
    // đọc từng dòng và bỏ ngay ảnh Claude tự đọc: phiên nhiều ảnh nặng cả trăm MB mà hội thoại chỉ ghi "[ảnh]"
    for (let i = 0, j; i < all.length; i = j + 1) {
      j = all.indexOf(10, i); if (j < 0) j = all.length; if (j === i) continue;
      try { const m = JSON.parse(all.toString('utf8', i, j)); if (!pics && j - i > 50000) noPics(m); out.push(m); } catch {}
    }
    return out;
  } };
}
async function rename(w, sid, title) {
  const dir = await sessionDir(w), f = dir && path.join(dir, sid + '.jsonl');
  if (f && fs.existsSync(f)) await fsp.appendFile(f, JSON.stringify({ type: 'custom-title', customTitle: title, sessionId: sid }) + '\n');
}

const find = ({ distro, dir }, ...names) => run(['-d', distro, '--cd', dir, '--exec', 'find', '.', '-maxdepth', '8', '-name', 'node_modules', '-prune', '-o', '-type', 'f', '(', ...names.flatMap((n, i) => [...(i ? ['-o'] : []), '-name', n.replace(/[[\]*?\\]/g, '\\$&')]), ')', '-print'], { timeout: 15000 });

module.exports = { shell, talk, find, available, EXE, parse, toUnc, inside, distros, probe, spawnClaude, claude, git, listSessions, titleOf, store, rename };
