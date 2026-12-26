// Dựng file cài đặt cho Windows, chạy được trên cả Linux lẫn Windows: node cai-dat/dung.js [folder ra]
// Cần: git, npm, makensis. Claude Code và Agent SDK là của Anthropic nên không đóng kèm; máy người dùng tự tải từ npm (bin/libs.js).
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(root, 'dist')), work = path.join(out, 'nguon'), WIN = process.platform === 'win32';
const run = (cmd, args, o = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...o }), git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' }).trim();
const pkg = JSON.parse(git('show', 'HEAD:package.json')), commit = git('rev-parse', 'HEAD'), electron = pkg.dependencies.electron, { SKIP } = require('../bin/libs');
(async () => {
  fs.rmSync(work, { recursive: true, force: true }); const app = path.join(work, 'resources', 'app'); fs.mkdirSync(app, { recursive: true });
  // mã của app đúng như trong commit
  const tgz = path.join(out, 'ma.tgz'); run('git', ['-C', root, 'archive', '--format=tar.gz', '--prefix=x/', '-o', tgz, 'HEAD']); await require('../bin/tar')(tgz, app); fs.rmSync(tgz);
  // thư viện cho Windows x64
  run(WIN ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--os=win32', '--cpu=x64'], { cwd: app, shell: WIN });
  const tool = path.join(app, 'node_modules', 'electron');
  run(process.execPath, [path.join(tool, 'install.js')], { env: { ...process.env, ELECTRON_INSTALL_PLATFORM: 'win32', ELECTRON_INSTALL_ARCH: 'x64' } });
  const dist = path.join(tool, 'dist'), exe = path.join(dist, 'electron.exe'); if (!await require(path.join(app, 'bin', 'brand')).dress(exe, app)) throw new Error('chưa ghi được tên và icon vào file chạy'); fs.rmSync(path.join(dist, 'nahcenter.json'), { force: true });
  for (const n of fs.readdirSync(dist)) { if (n === 'resources') continue; fs.renameSync(path.join(dist, n), path.join(work, n === 'electron.exe' ? 'Nah Center.exe' : n)); }
  for (const n of fs.readdirSync(path.join(work, 'locales'))) if (!/^(en-US|vi)\.pak$/.test(n)) fs.rmSync(path.join(work, 'locales', n));
  // bỏ những thứ app không dùng khi chạy
  const lock = JSON.parse(fs.readFileSync(path.join(app, 'package-lock.json'), 'utf8')); for (const k of Object.keys(lock.packages)) if (SKIP.test(k) || k.startsWith('node_modules/@anthropic-ai/')) fs.rmSync(path.join(app, k), { recursive: true, force: true });
  const pty = path.join(app, 'node_modules', 'node-pty'); for (const n of fs.readdirSync(path.join(pty, 'prebuilds'))) if (n !== 'win32-x64') fs.rmSync(path.join(pty, 'prebuilds', n), { recursive: true }); for (const n of ['deps', 'src', 'scripts', 'third_party', 'typings', 'binding.gyp']) fs.rmSync(path.join(pty, n), { recursive: true, force: true });
  const sweep = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) sweep(f); else if (/\.(map|pdb|d\.ts|d\.mts|d\.cts)$/.test(e.name)) fs.rmSync(f); } }; sweep(path.join(app, 'node_modules'));
  for (const n of ['node_modules/.bin', 'node_modules/.package-lock.json', 'docs', 'cai-dat', '.github']) fs.rmSync(path.join(app, n), { recursive: true, force: true });
  fs.mkdirSync(path.join(work, 'bin')); fs.copyFileSync(path.join(app, 'bin', 'nah.cmd'), path.join(work, 'bin', 'nah.cmd'));
  fs.writeFileSync(path.join(app, 'ban-cai.json'), JSON.stringify({ commit, electron }));
  // trình gỡ chỉ xóa đúng những thứ này, không xóa cả folder: lỡ trong đó có đồ của người dùng thì còn nguyên
  const xoa = path.join(out, 'xoa.nsh'); fs.writeFileSync(xoa, fs.readdirSync(work, { withFileTypes: true }).map(e => `${e.isDirectory() ? 'RMDir /r' : 'Delete'} "$INSTDIR\\${e.name}"`).join('\n') + '\n');
  const file = 'Nah-Center-Setup.exe', ra = path.join(out, file); fs.rmSync(ra, { force: true });
  run('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', `-DNGUON=${work}`, `-DRA=${ra}`, `-DXOA=${xoa}`, `-DBAN=${pkg.version}`, path.join(__dirname, 'nah-center.nsi')]);
  const h = crypto.createHash('sha512'); for await (const d of fs.createReadStream(ra)) h.update(d);
  fs.writeFileSync(path.join(out, 'cai-dat.json'), JSON.stringify({ commit, electron, file, sum: 'sha512-' + h.digest('base64') }, null, 1)); console.log(ra, Math.round(fs.statSync(ra).size / 1048576) + ' MB', commit.slice(0, 7));
})().catch(e => { console.error(e); process.exit(1); });
