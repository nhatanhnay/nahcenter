// Antigravity CLI (lệnh agy) là chương trình của Google, cách duy nhất Google cho dùng gói Google AI ở ngoài app của họ.
// Máy đã có agy thì dùng luôn cái đó. Chưa có thì tải bản mới nhất từ kho của Google, so mã kiểm tra, rồi đặt đúng chỗ bộ cài của Google vẫn đặt,
// nên lệnh agy gõ trong terminal và phiên trong app là một: chung bản, chung đăng nhập, agy tự cập nhật lấy. App không sửa gì trong đó.
const { T } = require('./i18n');
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const wsl = require('./wsl');
const MIN = [1, 5, 28];      // từ bản này mới có "agy login" và quay lại từng tin
const LIST = process.env.NAH_AGY_LIST || 'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests', STORE = process.env.NAH_AGY_STORE || 'https://storage.googleapis.com/antigravity-public/antigravity-cli/';
const isWin = process.platform === 'win32', exe = isWin ? 'agy.exe' : 'agy', home = isWin && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'agy', 'bin', exe) : path.join(os.homedir(), '.local', 'bin', exe);
const FIND = `f=$(command -v agy 2>/dev/null); case "$f" in /mnt/*|"") f="$HOME/.local/bin/agy";; esac; [ -x "$f" ] && echo "@B $f"; uname -m | sed 's/^/@M /'; if ldd --version 2>&1 | grep -qi musl; then echo "@L"; fi`;      // agy của Windows lọt vào PATH của WSL thì không tính
const GET = `set -e
t="$HOME/.local/bin/.agy-tai-$$"; mkdir -p "$t"; trap 'rm -rf "$t"' EXIT
if command -v curl >/dev/null; then curl -fsSL "$NAH_URL" -o "$t/a.tgz" 2>"$t/loi" & elif command -v wget >/dev/null; then wget -q "$NAH_URL" -O "$t/a.tgz" 2>"$t/loi" & else echo "@X curl"; exit 1; fi
p=$!; while kill -0 $p 2>/dev/null; do echo "@P $(stat -c %s "$t/a.tgz" 2>/dev/null || echo 0)"; sleep .5; done
wait $p || { echo "@X $(head -c 200 "$t/loi" | tr '\\n' ' ')"; exit 1; }
[ "$(sha512sum "$t/a.tgz" | cut -d' ' -f1)" = "$NAH_SUM" ] || { echo "@S"; exit 1; }
mkdir "$t/b"; tar xzf "$t/a.tgz" -C "$t/b"; f=$(find "$t/b" -type f \\( -name antigravity -o -name agy \\) | head -1); [ -n "$f" ] || { echo "@X tar"; exit 1; }
chmod 755 "$f"; mv -f "$f" "$HOME/.local/bin/agy"; echo "@B $HOME/.local/bin/agy"`;
// chạy một lệnh ngắn, lấy những gì nó in ra. type: chữ gõ vào cho nó; line: từng dòng ngay khi có
function run({ distro, file, args = [], script, more, env, ms = 30000, line, hold }) {
  const w = distro ? { distro, dir: '/' } : null, p = script ? wsl.shell(distro, script, more) : w ? wsl.talk(w, file, args) : spawn(file, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let out = '', buf = '', late = false; const eat = d => { d = String(d).replace(/\0/g, '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g, '').replace(/\r/g, '\n'); out = (out + d).slice(-200000); if (!line) return; buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) line(l); } if (hold && buf.trim()) line(buf.trim()); };
  p.stdout.on('data', eat); p.stderr?.on('data', eat); p.stdin.on('error', () => {}); if (!hold) p.stdin.end();
  const over = new Promise(ok => { const t = ms && setTimeout(() => { late = true; try { p.kill(); } catch {} }, ms); p.on('error', e => { clearTimeout(t); ok({ code: -1, out: e.message, late }); }); p.on('close', code => { clearTimeout(t); ok({ code, out: w && !script ? out.replace(/^\{"pid":\d+\}\n/, '') : out, late }); }); });
  return { over, type: s => p.stdin.write(s + '\n'), kill: () => { try { p.kill(); } catch {} } };
}
const old = v => { const n = (/(\d+)\.(\d+)\.(\d+)/.exec(v) || []).slice(1).map(Number); for (let i = 0; i < 3; i++) if (n.length && n[i] !== MIN[i]) return n[i] < MIN[i]; return false; };

module.exports = () => {
  const seen = new Map(), none = new Map();
  // { file, old } của agy ở một nơi (distro rỗng là chính máy này), chưa có thì null
  async function find(distro, again) {
    const had = seen.get(distro); if (had && !(again && had.old) && (distro || fs.existsSync(had.file))) return had; if (!again && none.get(distro) > Date.now()) return null;
    let file = ''; if (process.env.NAH_AGY !== undefined && !distro) file = process.env.NAH_AGY; else if (distro) file = /^@B (.+)$/m.exec((await run({ distro, script: FIND }).over).out)?.[1] || '';
    else file = [...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(d => path.join(d, exe)), home].find(f => fs.existsSync(f)) || '';
    if (!file) { seen.delete(distro); none.set(distro, Date.now() + 60000); return null; }
    const v = (await run({ distro, file, args: ['--version'], env: process.env, ms: 20000 }).over).out, r = { file, version: /\d+\.\d+\.\d+/.exec(v)?.[0] || '', old: old(v) }; seen.set(distro, r); return r;
  }
  // bản mới nhất Google đang phát hành cho nơi đó: { version, url, sha512, bytes }
  async function latest(distro, fetch = globalThis.fetch) {
    let key = `${isWin ? 'windows' : process.platform}_${process.arch === 'arm64' ? 'arm64' : 'amd64'}`;
    if (distro) { const o = (await run({ distro, script: FIND }).over).out; if (!/^@M /m.test(o)) throw new Error(T`không gọi được WSL (${distro})`); key = `linux_${/@M (aarch64|arm64)/.test(o) ? 'arm64' : 'amd64'}${/^@L/m.test(o) ? '_musl' : ''}`; }
    const r = await fetch(`${LIST}/${key}.json`); if (!r.ok) throw new Error(`HTTP ${r.status}`); const m = await r.json();
    if (typeof m.url !== 'string' || !m.url.startsWith(STORE) || !/^[a-f0-9]{128}$/i.test(m.sha512 || '')) throw new Error(T('danh sách phát hành của Google có dạng lạ'));      // chỉ tải từ đúng kho của Google
    const bytes = Number((await fetch(m.url, { method: 'HEAD' }).catch(() => null))?.headers.get('content-length')) || 0; return { version: m.version || '', url: m.url, sha512: m.sha512.toLowerCase(), bytes };
  }
  async function get(distro, { say = () => {}, fetch } = {}) {
    const m = await latest(distro, fetch); let why = '';
    if (distro) {
      const out = (await run({ distro, script: GET, more: { NAH_URL: m.url, NAH_SUM: m.sha512 }, ms: 0, line: l => { const p = /^@P (\d+)/.exec(l); if (p && m.bytes) say(Math.min(99, Math.round(100 * p[1] / m.bytes))); if (l.startsWith('@X')) why = l.slice(3); if (l.startsWith('@S')) why = T('file tải về sai mã kiểm tra'); } }).over).out;
      if (!/^@B /m.test(out)) throw new Error(why || T`không gọi được WSL (${distro})`);
    } else {
      const { download } = require('../bin/libs'), dir = path.dirname(home), tmp = path.join(dir, '.tai-' + process.pid); fs.mkdirSync(tmp, { recursive: true });
      try {
        const f = path.join(tmp, 'a'); let last = -1; await download(m.url, f, { sum: 'sha512-' + Buffer.from(m.sha512, 'hex').toString('base64'), fetch, say: (got, all) => { const p = Math.floor(99 * got / (all || m.bytes || 1)); if (p !== last && p <= 99) say(last = p); } }); let bin = f;
        if (!/\.exe$/i.test(m.url)) { await require('../bin/tar')(f, path.join(tmp, 'b'), 0); bin = ['antigravity', 'agy'].map(n => path.join(tmp, 'b', n)).find(x => fs.existsSync(x)); if (!bin) throw new Error('tar'); fs.chmodSync(bin, 0o755); }
        fs.rmSync(home, { force: true }); fs.renameSync(bin, home);
      } finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch {} }
    }
    seen.delete(distro); none.delete(distro); return find(distro, true);
  }
  // bản cũ quá: để agy tự cập nhật bằng lệnh của nó
  async function update(distro) { const b = await find(distro, true); if (!b) return get(distro); const r = await run({ distro, file: b.file, args: ['update'], env: process.env, ms: 10 * 60000 }).over; seen.delete(distro); const now = await find(distro, true); if (!now || now.old) throw new Error(r.out.trim().split('\n').at(-1) || T('agy chưa cập nhật được')); return now; }
  return { find, latest, get, update, run };
};
