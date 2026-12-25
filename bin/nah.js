#!/usr/bin/env node
// `nah`            mở cửa sổ
// `nah .  ../api`  thêm các folder này vào cửa sổ đang mở
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');

// gõ trong WSL: chuyển sang bản dành cho WSL, để mở cửa sổ phía Windows
if (process.platform === 'linux' && process.env.WSL_DISTRO_NAME) {
  process.exit(spawnSync('sh', [path.join(__dirname, 'nah-wsl.sh'), ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);
}

// `nah --ram`: so RAM của VS Code và Nah Center đang chạy trên máy này
if (process.argv[2] === '--ram') { require('./ram')(root); return; }

const folders = [];
for (const arg of process.argv.slice(2)) {
  const full = path.resolve(arg);
  if (fs.existsSync(full) && fs.statSync(full).isDirectory()) folders.push(full);
  else { console.error(`Không tìm thấy folder: ${full}`); process.exit(1); }
}

// bản mới có thể cần thêm thư viện
const need = Object.keys(require('../package.json').dependencies);
if (need.some(d => !fs.existsSync(path.join(root, 'node_modules', d)))) {
  console.log('Đang cài thư viện cho Nah Center, lần này mất vài phút…');
  const r = spawnSync('npm install --no-fund --no-audit', { cwd: root, shell: true, stdio: 'inherit' });
  if (r.status !== 0) { console.error('Cài chưa xong. Đóng Nah Center nếu đang mở, rồi gõ lại: nah'); process.exit(1); }
}

(async () => {
  const exe = require('electron');
  if (process.platform === 'win32') await require('./brand')(exe, root).catch(() => {});
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, [root, ...folders.map(f => `--folder=${f}`)], { detached: true, stdio: 'ignore', env });
  child.on('error', e => { console.error('Không mở được Nah Center:', e.message); process.exitCode = 1; });
  child.unref();
})();
