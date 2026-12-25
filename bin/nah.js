#!/usr/bin/env node
// `nah`            mở cửa sổ
// `nah .  ../api`  thêm các folder này vào cửa sổ đang mở
const { T } = require('../src/i18n');
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
T.set(require('./update').lang());

// gõ trong WSL: chuyển sang bản dành cho WSL, để mở cửa sổ phía Windows
if (process.platform === 'linux' && process.env.WSL_DISTRO_NAME) {
  process.exit(spawnSync('sh', [path.join(__dirname, 'nah-wsl.sh'), ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
}

// `nah --ram`: so RAM của VS Code và Nah Center đang chạy trên máy này
if (process.argv[2] === '--ram') { require('./ram')(root); return; }

// app tự gọi để cập nhật: --cap-nhat=<pid của app đang tắt>
const from = +(process.argv.find(a => a.startsWith('--cap-nhat=')) || '').slice(11);
const folders = [];
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--cap-nhat=')) continue;
  if (arg.startsWith('--folder=')) { folders.push(arg.slice(9)); continue; }
  const full = path.resolve(arg);
  if (fs.existsSync(full) && fs.statSync(full).isDirectory()) folders.push(full);
  else { console.error(T`Không tìm thấy folder: ${full}`); process.exit(1); }
}

(async () => {
  // bản mới app đã tải sẵn thì áp dụng ngay lúc này, khi app chưa chạy
  const up = require('./update'); let note = '';
  if (from) for (let i = 0; i < 300 && up.alive(from); i++) await new Promise(r => setTimeout(r, 200));
  if (!up.running() && (from || up.wanted())) try { if (from) console.log(T('Đang cập nhật Nah Center…')); note = await up.apply(root); } catch (e) { note = 'loi'; console.error(T('Chưa cập nhật được:'), e.message); }

  // thiếu thư viện thì cài. Bản cài sẵn thì tự tải từ npm, còn lại nhờ npm.
  const packed = up.packed(root); let exe = process.execPath;
  if (packed) { try { await require('./libs').ensure(root); } catch (e) { console.error(T('Chưa tải đủ thư viện:'), e.message); } }      // app tự tải lại khi mở
  else {
    const need = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies);
    if (need.some(d => !fs.existsSync(path.join(root, 'node_modules', d)))) {
      console.log(T('Đang cài thư viện cho Nah Center, lần này mất vài phút…'));
      const r = spawnSync('npm install --no-fund --no-audit', { cwd: root, shell: true, stdio: 'inherit' });
      if (r.status !== 0) { console.error(T('Cài chưa xong. Đóng Nah Center nếu đang mở, rồi gõ lại: nah')); process.exit(1); }
    }
    exe = require('electron'); if (process.platform === 'win32') exe = await require('./brand')(exe, root).catch(() => exe);
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [...(process.env.NAH_ELECTRON_ARGS || '').split(' ').filter(Boolean), root, `--da-xet=${note}`, ...folders.map(f => `--folder=${f}`)], { detached: true, stdio: 'ignore', env });
  child.on('error', e => { console.error(T('Không mở được Nah Center:'), e.message); process.exitCode = 1; });
  child.unref();
})();
