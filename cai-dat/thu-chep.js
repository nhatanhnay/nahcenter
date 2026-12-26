'use strict';
// Chạy trên Windows: chép chính file vào clipboard rồi hỏi lại Windows xem clipboard đang giữ file nào.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x ?? ''); };
const ps = c => spawnSync('powershell.exe', ['-NoProfile', '-Sta', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + c], { encoding: 'utf8' }).stdout.trim();
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nah-chep-')), chep = require('../src/clip');
  for (const n of ['bao cao.pdf', "Hợp đồng $(1) & 'khách'.docx"]) {
    const f = path.join(dir, n), t = Date.now(); fs.writeFileSync(f, 'x'); await chep(f); const ms = Date.now() - t, real = fs.realpathSync.native(f), got = ps('(Get-Clipboard -Format FileDropList).FullName');
    ok(`clipboard giữ đúng file "${n}" (${ms} ms)`, got && fs.realpathSync.native(got) === real, got);
  }
  fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? `${bad} chỗ chưa đạt` : 'đạt hết'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
