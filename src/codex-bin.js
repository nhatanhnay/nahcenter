// Codex là chương trình của OpenAI (Apache-2.0) để dùng ChatGPT bằng gói bạn đang có. App chỉ tải về khi bạn mở phiên ChatGPT lần đầu,
// lấy thẳng từ npm đúng một bản đã thử, so mã kiểm tra rồi mới dùng. Windows để trong %LOCALAPPDATA%\nahcenter, WSL để trong ~/.nahcenter.
const { T } = require('./i18n');
const fs = require('fs'), path = require('path');
const wsl = require('./wsl');
const VERSION = '0.180.0', SIZE = { win32: [165, 500], linux: [156, 385], darwin: [150, 360] };      // [tải về, chiếm trên ổ], MB
const SUM = {
  'win32-x64': 'd2lvL89PG2IqUOoF66EeGOUP9swhXcXDrjcEUqf0oEwa6jUWbGGpi6pnZWugr4UsqsHNcPgMlA5JnHINRH6g0Q==',
  'win32-arm64': 'Xgm/yL/aXoyP3AGMPKCGf7n0MK6svAjEr9KZCjodbGnhESTLEpxgw13Qotc4swycbqmRVLOTMvArq/jrVOFbcw==',
  'linux-x64': 'J4NDVus5omTCK+onN+a8KFUcXmP2ddc3FB/FPikrGQfIU5eJyMZ/5gu5bvp49+9pbbvx2YwO6VDMqmT+arcyQg==',
  'linux-arm64': '8biBqj5XLrjfB1PKB5/WlZjKUGhQ8koRBVi5CIRwg97ZXlcd039vizJ3gOfr/3z/0sUaI+9Rx8GVEtS+fsQ5sA==',
  'darwin-x64': 'ActayWiZ1sOVQCZkZEMFzRB5eEYi8Baiesav+QLZSkwjH8ZTPMRVVM/9mRkHRXv0LYdsjYrEr8okKSPNiqmHCA==',
  'darwin-arm64': '19IG8fNGmwNPqdkP9EusfDJKCP1iexr+WqpgUMSBD5fSstK25p4G+g4w43G1Mlu286PI+nFEDWyA1bjVSTxAJA==',
};
const TRIPLE = { 'win32-x64': 'x86_64-pc-windows-msvc', 'win32-arm64': 'aarch64-pc-windows-msvc', 'linux-x64': 'x86_64-unknown-linux-musl', 'linux-arm64': 'aarch64-unknown-linux-musl', 'darwin-x64': 'x86_64-apple-darwin', 'darwin-arm64': 'aarch64-apple-darwin' };
const NPM = process.env.NAH_NPM || 'https://registry.npmjs.org', url = k => `${NPM}/@openai/codex/-/codex-${VERSION}-${k}.tgz`, SKIP = /codex-resources\/voice\//;      // phần nói chuyện bằng giọng nói: không dùng tới
const here = `${process.platform}-${process.arch}`, root = data => process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'nahcenter', 'codex') : path.join(data, 'codex'), exe = process.platform === 'win32' ? 'codex.exe' : 'codex';
const nativeBin = data => path.join(root(data), VERSION, 'vendor', TRIPLE[here] || '', 'bin', exe);

// ---------- trong WSL ----------
const FIND = `d="$HOME/.nahcenter/codex/${VERSION}"; f=$(ls "$d"/vendor/*/bin/codex 2>/dev/null | head -1); [ -x "$f" ] && echo "@B $f"`;
const GET = `set -e
case $(uname -m) in x86_64) k=linux-x64; s=$NAH_X64;; aarch64) k=linux-arm64; s=$NAH_ARM;; *) echo "@X $(uname -m)"; exit 1;; esac
r="$HOME/.nahcenter/codex"; t="$r/.tai-$$"; mkdir -p "$t"; trap 'rm -rf "$t"' EXIT
u="$NAH_URL-$k.tgz"
if command -v curl >/dev/null; then curl -fsSL "$u" -o "$t/a.tgz" 2>"$t/loi" & elif command -v wget >/dev/null; then wget -q "$u" -O "$t/a.tgz" 2>"$t/loi" & else echo "@X curl"; exit 1; fi
p=$!; while kill -0 $p 2>/dev/null; do echo "@P $(stat -c %s "$t/a.tgz" 2>/dev/null || echo 0)"; sleep .5; done
wait $p || { echo "@X $(head -c 200 "$t/loi" | tr '\\n' ' ')"; exit 1; }
[ "$(sha512sum "$t/a.tgz" | cut -d' ' -f1)" = "$s" ] || { echo "@S"; exit 1; }
mkdir "$t/b"; tar xzf "$t/a.tgz" -C "$t/b" --strip-components=1 --exclude='*/codex-resources/voice/*'
for o in "$r"/*/; do [ -d "$o" ] && rm -rf "$o"; done 2>/dev/null || true
rm -rf "$r/${VERSION}"; mv "$t/b" "$r/${VERSION}"; ${FIND}`;
const sh = (distro, script, more, line) => new Promise(ok => {
  const p = wsl.shell(distro, script, more); let buf = '', all = ''; p.stdin.end(); p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { buf += d.replace(/\0/g, ''); for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); all += l + '\n'; line?.(l); } });
  p.on('error', () => ok(all)); p.on('close', () => ok(all + buf));
});
const seen = new Map(), none = new Map();      // nơi đã thấy, và nơi vừa hỏi mà chưa có (nhớ một phút, vì mỗi lần hỏi là một lượt gọi WSL)

module.exports = data => {
  // đường dẫn tới Codex ở một nơi (distro rỗng là chính máy này), chưa có thì trả về rỗng
  async function find(distro, again) {
    if (process.env.NAH_CODEX && !distro) return process.env.NAH_CODEX;
    if (!distro) { const f = nativeBin(data); return fs.existsSync(f) ? f : ''; }
    if (seen.get(distro)) return seen.get(distro); if (!again && none.get(distro) > Date.now()) return '';
    const f = /^@B (.+)$/m.exec(await sh(distro, FIND))?.[1] || ''; if (f) seen.set(distro, f); else none.set(distro, Date.now() + 60000); return f;
  }
  async function get(distro, { say = () => {}, fetch } = {}) {
    if (distro) {
      const hex = k => Buffer.from(SUM[k], 'base64').toString('hex'), all = SIZE.linux[0] * 1048576; let why = '';
      const out = await sh(distro, GET, { NAH_URL: `${NPM}/@openai/codex/-/codex-${VERSION}`, NAH_X64: hex('linux-x64'), NAH_ARM: hex('linux-arm64') }, l => { const m = /^@P (\d+)/.exec(l); if (m) say(Math.min(99, Math.round(100 * m[1] / all))); if (l.startsWith('@X')) why = l.slice(3); if (l === '@S') why = T('mã kiểm tra không khớp'); });
      if (!/^@B /m.test(out)) throw new Error(why || T`không gọi được WSL (${distro})`); seen.delete(distro); return find(distro, true);
    }
    if (!SUM[here]) throw new Error(T`Codex không có bản cho máy này (${here})`);
    const { download } = require('../bin/libs'), untar = require('../bin/tar'), dir = root(data), tmp = path.join(dir, '.tai-' + process.pid); fs.mkdirSync(tmp, { recursive: true });
    try {
      const tgz = path.join(tmp, 'a.tgz'), box = path.join(tmp, 'b'); let last = -1;
      for (let k = 0; ; k++) try { await download(url(here), tgz, { sum: 'sha512-' + SUM[here], fetch, say: (got, all) => { const p = Math.floor(99 * got / (all || SIZE[process.platform][0] * 1048576)); if (p !== last) say(last = p); } }); break; } catch (e) { if (k >= 2) throw e; await new Promise(r => setTimeout(r, 1500)); }
      await untar(tgz, box, 1, SKIP);
      // bản cũ thì dọn đi; đang có phiên dùng thì Windows không cho xóa, lần sau dọn tiếp
      for (const n of fs.readdirSync(dir)) if (/^\d/.test(n)) try { fs.rmSync(path.join(dir, n), { recursive: true, force: true }); } catch {}
      fs.renameSync(box, path.join(dir, VERSION)); return nativeBin(data);
    } finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch {} }
  }
  return { find, get };
};
Object.assign(module.exports, { VERSION, SIZE });
