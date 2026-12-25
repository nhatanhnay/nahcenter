// Cập nhật từ GitHub bằng chính git đã dùng để tải Nah Center về. So theo commit, không theo số phiên bản.
// App chỉ hỏi và tải sẵn (fetch). Thay file thì để launcher làm lúc app đã tắt, vì Windows khóa file đang chạy.
const { T } = require('../src/i18n');
const { execFile, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const DATA = path.join(process.env.APPDATA || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'nahcenter');

// không bao giờ hỏi mật khẩu: thiếu quyền thì coi như chưa kiểm tra được
const git = (root, ...args) => new Promise(ok => execFile('git', ['-C', root, ...args], { windowsHide: true, timeout: 90000, maxBuffer: 32e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } },
  (e, out, err) => ok({ ok: !e, code: e ? e.code : 0, out: String(out || '').trim(), err: String(err || '').trim() })));

// thư viện có đổi không, bỏ qua số phiên bản của chính Nah Center
async function libs(root, ref) {
  try { const j = JSON.parse((await git(root, 'show', `${ref}:package-lock.json`)).out); delete j.version; delete j.packages[''].version; return JSON.stringify(j); } catch { return ''; }
}
// { state: 'none' | 'error' | 'latest' | 'split' | 'dirty' | 'new', news, install }
async function check(root, fetch) {
  if (!fs.existsSync(path.join(root, '.git'))) return { state: 'none' };
  if (!(await git(root, 'rev-parse', '@{u}')).ok) return { state: 'none' };
  if (fetch) { const r = await git(root, 'fetch', '--quiet'); if (!r.ok) return { state: 'error', why: r.code === 'ENOENT' ? T('không tìm thấy lệnh git') : (/^(?:fatal|error): (.*)$/m.exec(r.err)?.[1] || r.err).slice(0, 160) }; }
  const [ahead, behind] = (await git(root, 'rev-list', '--left-right', '--count', 'HEAD...@{u}')).out.split(/\s+/).map(Number);
  if (!behind) return { state: 'latest' }; if (ahead) return { state: 'split' };
  // npm hay tự ghi lại package-lock.json, không tính là bạn sửa
  if ((await git(root, 'status', '--porcelain', '--untracked-files=no')).out.split('\n').some(l => l.trim() && !/package-lock\.json$/.test(l))) return { state: 'dirty' };
  const news = (await git(root, 'log', '--format=%s', 'HEAD..@{u}')).out.split('\n').filter(Boolean);
  return { state: 'new', news, install: await libs(root, 'HEAD') !== await libs(root, '@{u}') };
}
// Áp dụng bản đã tải sẵn. Trả về commit cũ nếu vừa đổi, '' nếu không có gì, ném lỗi nếu hỏng (đã quay về bản cũ).
async function apply(root) {
  const s = await check(root, false); if (s.state !== 'new') return '';
  // cài lại thư viện thì tiến trình nền giữ phiên Claude không được đang chạy, vì Windows khóa file nó dùng. Nó còn bận thì để lần sau.
  if (s.install) { for (let i = 0; i < 60 && hostAlive(); i++) await new Promise(r => setTimeout(r, 200)); if (hostAlive()) return ''; }
  const old = (await git(root, 'rev-parse', 'HEAD')).out; await git(root, 'checkout', '--', 'package-lock.json');
  const r = await git(root, 'merge', '--ff-only', '--quiet', '@{u}'); if (!r.ok) throw new Error(r.err.split('\n').pop());
  if (s.install) {
    console.log(T('Đang cài thư viện mới cho Nah Center, có thể mất vài phút…'));
    if (spawnSync('npm install --no-fund --no-audit', { cwd: root, shell: true, stdio: 'inherit', windowsHide: true }).status !== 0) { await git(root, 'checkout', '--', 'package-lock.json'); await git(root, 'reset', '--keep', old); throw new Error(T('cài thư viện không xong')); }
  }
  return old;
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const hostAlive = () => ['host.json', 'host-cu.json'].some(f => { try { return alive(JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')).pid); } catch { return false; } });
const lang = () => { if (process.env.NAH_LANG) return process.env.NAH_LANG; try { const s = JSON.parse(fs.readFileSync(path.join(DATA, 'state.json'), 'utf8')); return s.lang || 'vi'; } catch { return /^vi\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'vi' : 'en'; } };
const pidFile = path.join(DATA, 'pid');
const running = () => { try { return alive(+fs.readFileSync(pidFile, 'utf8')); } catch { return false; } };
const wanted = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'state.json'), 'utf8')).autoUpdate !== false; } catch { return true; } };
module.exports = { lang, git, check, apply, alive, running, wanted, pidFile };
