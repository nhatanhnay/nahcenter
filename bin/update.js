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
// ---------- bản cài bằng file cài đặt: không có git, hỏi và tải thẳng từ GitHub ----------
const REPO = process.env.NAH_REPO || 'nhatanhnay/nahcenter', API = process.env.NAH_API || 'https://api.github.com', CODE = process.env.NAH_CODE || 'https://codeload.github.com', SETUP = process.env.NAH_SETUP || `https://github.com/${REPO}/releases/latest/download`;
const packFile = root => path.join(root, 'ban-cai.json'), packed = root => !fs.existsSync(path.join(root, '.git')) && fs.existsSync(packFile(root));      // ban-cai.json: { commit, electron }
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const NEW = path.join(DATA, 'ban-moi-tai'), electronOf = root => json(path.join(root, 'package.json'))?.dependencies?.electron;
async function checkPacked(root, look, fetch = globalThis.fetch) {
  const me = json(packFile(root)), libs = require('./libs'); let got = json(path.join(NEW, 'tin.json'));
  if (look) {
    const get = async u => { const r = await fetch(u, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'nahcenter' } }); if (!r.ok) throw new Error(`GitHub ${r.status}`); return r.json(); };
    let c; try { c = await get(`${API}/repos/${REPO}/compare/${me.commit}...main`); } catch (e) { return { state: 'error', why: e.message }; }
    if (!c.commits?.length || c.status === 'identical' || c.status === 'behind') { fs.rmSync(NEW, { recursive: true, force: true }); return { state: 'latest' }; }
    const sha = c.commits.at(-1).sha, news = c.commits.map(x => x.commit.message.split('\n')[0]).reverse();
    if (got?.sha !== sha) {
      fs.rmSync(NEW, { recursive: true, force: true }); fs.mkdirSync(NEW, { recursive: true });
      try { await libs.download(`${CODE}/${REPO}/tar.gz/${sha}`, path.join(NEW, 'ma.tgz'), { fetch }); await require('./tar')(path.join(NEW, 'ma.tgz'), path.join(NEW, 'ma')); } catch (e) { fs.rmSync(NEW, { recursive: true, force: true }); return { state: 'error', why: e.message }; }
      fs.rmSync(path.join(NEW, 'ma.tgz'), { force: true }); if (!fs.existsSync(path.join(NEW, 'ma', 'src', 'main.js'))) return { state: 'error', why: T('gói tải về bị thiếu') };
      got = { sha, news }; fs.writeFileSync(path.join(NEW, 'tin.json'), JSON.stringify(got));
    }
    // đổi bản Electron thì chỉ file cài đặt mới thay được chính file của app
    if (electronOf(path.join(NEW, 'ma')) !== me.electron && !got.setup) {
      const s = await fetch(`${SETUP}/cai-dat.json`).then(r => r.ok ? r.json() : null).catch(() => null); if (s?.electron !== electronOf(path.join(NEW, 'ma'))) return { state: 'latest' };      // file cài đặt mới chưa có, đợi lần kiểm tra sau
      got.setup = s; fs.writeFileSync(path.join(NEW, 'tin.json'), JSON.stringify(got));
    }
  }
  if (!got?.sha || got.sha === me.commit || !fs.existsSync(path.join(NEW, 'ma', 'src', 'main.js'))) return { state: 'latest' };
  const lock = json(path.join(NEW, 'ma', 'package-lock.json')); return { state: 'new', news: got.news, install: !!got.setup || libs.missing(root, lock).length > 0, setup: got.setup };
}
async function applyPacked(root) {
  const s = await checkPacked(root, false), libs = require('./libs'); if (s.state !== 'new') return ''; const me = json(packFile(root)), got = json(path.join(NEW, 'tin.json')), from = path.join(NEW, 'ma');
  if (s.install) { for (let i = 0; i < 60 && hostAlive(); i++) await new Promise(r => setTimeout(r, 200)); if (hostAlive()) return ''; }
  if (s.setup) {
    const exe = path.join(NEW, 'cai-dat.exe'); await libs.download(`${SETUP}/${s.setup.file}`, exe, { sum: s.setup.sum });
    require('child_process').spawn(exe, ['/S', '/MO'], { detached: true, stdio: 'ignore' }).unref(); process.exit(0);      // file cài đặt tự mở lại app khi xong
  }
  // đổi từng mục, hỏng giữa chừng thì trả lại như cũ
  const names = fs.readdirSync(from).filter(n => n !== 'node_modules'), done = [];
  try {
    for (const n of names) { const to = path.join(root, n), old = to + '.cu'; fs.rmSync(old, { recursive: true, force: true }); if (fs.existsSync(to)) fs.renameSync(to, old); done.push([to, old]); fs.cpSync(path.join(from, n), to, { recursive: true }); }
    await libs.ensure(root, { say: o => { if (o.got === o.all) console.log(`${o.i}/${o.n} ${o.name}`); } });
  } catch (e) { for (const [to, old] of done.reverse()) { fs.rmSync(to, { recursive: true, force: true }); if (fs.existsSync(old)) fs.renameSync(old, to); } throw e; }
  for (const [, old] of done) try { fs.rmSync(old, { recursive: true, force: true }); } catch {}
  fs.writeFileSync(packFile(root), JSON.stringify({ ...me, commit: got.sha })); fs.writeFileSync(path.join(DATA, 'vua-doi.json'), JSON.stringify(got.news)); fs.rmSync(NEW, { recursive: true, force: true }); return me.commit;
}
// { state: 'none' | 'error' | 'latest' | 'split' | 'dirty' | 'new', news, install }
async function check(root, fetch, how) {
  if (packed(root)) return checkPacked(root, fetch, how);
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
  if (packed(root)) return applyPacked(root);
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
// vừa đổi xong có gì mới
async function newsSince(root, old) {
  if (packed(root)) { const f = path.join(DATA, 'vua-doi.json'), l = json(f); fs.rmSync(f, { force: true }); return l; }
  const r = await git(root, 'log', '--format=%s', `${old}..HEAD`); return r.ok ? r.out.split('\n').filter(Boolean) : null;
}
module.exports = { packed, newsSince, lang, git, check, apply, alive, running, wanted, pidFile };
