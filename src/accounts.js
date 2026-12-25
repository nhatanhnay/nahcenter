// Nhiều tài khoản Claude, chọn theo từng project.
// Tài khoản mặc định nằm ở ~/.claude, chung với VS Code và lệnh claude. Mỗi tài khoản thêm vào có folder riêng
// ~/.nahcenter/accounts/<mã>, chỉ giữ phần đăng nhập; lịch sử phiên, cài đặt, skills... là lối tắt trỏ về ~/.claude nên vẫn chung.
// Nơi (place): '' là Windows, còn lại là tên bản WSL. Mỗi nơi có đăng nhập riêng.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFile } = require('child_process');
const wsl = require('./wsl');
const DIRS = ['projects', 'todos', 'tasks', 'plans', 'file-history', 'commands', 'agents', 'skills', 'plugins', 'rules', 'hooks', 'output-styles'], FILES = ['settings.json', 'CLAUDE.md', 'keybindings.json'];
const okId = id => /^[a-z0-9]{4,16}$/.test(id || '');

const LINK = `d="$HOME/.nahcenter/accounts/$NAH_ACC"; s="$HOME/.claude"; mkdir -p "$d" "$s/projects" && chmod 700 "$HOME/.nahcenter" "$d" || exit 1
for x in ${[...DIRS, ...FILES].join(' ')}; do [ -e "$s/$x" ] && [ ! -e "$d/$x" ] && [ ! -L "$d/$x" ] && ln -s "$s/$x" "$d/$x"; done
printf '__DIR__%s\\n' "$d"`;

module.exports = ({ bundledCli, env }) => {
  // tạo folder nếu chưa có, bổ sung lối tắt còn thiếu; trả về đường dẫn nhìn từ nơi Claude chạy ('' = mặc định)
  async function dirOf(cwd, id) {
    if (!okId(id)) return '';
    const w = wsl.parse(cwd);
    if (w) {
      const m = /__DIR__(.+)/.exec(await wsl.bash(w.distro, LINK, { NAH_ACC: id })); if (!m) throw new Error('Không tạo được chỗ lưu tài khoản trong WSL.');
      const dir = m[1].trim(), home = dir.slice(0, dir.indexOf('/.nahcenter/')); seed(wsl.toUnc(w.distro, home + '/.claude.json'), wsl.toUnc(w.distro, dir + '/.claude.json')); return dir;
    }
    const home = os.homedir(), src = path.join(home, '.claude'), dir = path.join(home, '.nahcenter', 'accounts', id);
    fs.mkdirSync(path.join(src, 'projects'), { recursive: true }); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const x of [...DIRS, ...FILES]) {
      const a = path.join(src, x), b = path.join(dir, x); if (!fs.existsSync(a) || fs.existsSync(b)) continue;
      try { fs.symlinkSync(a, b, DIRS.includes(x) ? 'junction' : 'file'); } catch { try { fs.linkSync(a, b); } catch {} }      // Windows không cho tạo symlink file thì dùng hard link
    }
    seed(path.join(home, '.claude.json'), path.join(dir, '.claude.json')); return dir;
  }
  // máy chủ MCP và các folder đã tin cậy: chép một lần lúc tạo, không chép gì về tài khoản
  function seed(from, to) {
    if (fs.existsSync(to)) return;
    let o = {}; try { o = JSON.parse(fs.readFileSync(from, 'utf8')); } catch {}
    const keep = { hasCompletedOnboarding: true }; for (const k of ['mcpServers', 'projects', 'theme']) if (o[k]) keep[k] = o[k];
    try { fs.writeFileSync(to, JSON.stringify(keep, null, 2), { mode: 0o600 }); } catch {}
  }
  const vars = dir => dir ? { CLAUDE_CONFIG_DIR: dir } : {};
  async function cli(cwd, id, args) {
    const w = wsl.parse(cwd), v = vars(await dirOf(cwd, id));
    if (w) { const p = await wsl.probe(w.distro); return p?.bin ? wsl.claude(w, args, { NAH_BIN: p.bin, ...v }) : ''; }
    const file = bundledCli(); if (!file) return '';
    return new Promise(ok => execFile(file, args, { env: { ...env(), ...v }, windowsHide: true, timeout: 30000 }, (_e, out) => ok(String(out || ''))));
  }
  async function status(cwd, id) {
    const out = await cli(cwd, id, ['auth', 'status']).catch(() => '');
    try { const r = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); return { on: !!r.loggedIn, email: r.email || '', plan: r.subscriptionType || '', key: !r.email && r.loggedIn && r.authMethod !== 'claude.ai' }; } catch { return null; }
  }
  return { dirOf, vars, status, logout: (cwd, id) => okId(id) ? cli(cwd, id, ['auth', 'logout']).catch(() => '') : '' };
};
