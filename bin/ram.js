// So RAM của VS Code và Nah Center: cả phần chạy trên Windows lẫn phần chạy trong WSL.
const { T } = require('../src/i18n');
const { spawnSync } = require('child_process');
const path = require('path');
module.exports = root => {
  if (process.platform !== 'win32') return console.log(T('Lệnh này chạy trong PowerShell trên Windows.'));
  // private working set: đúng con số ở cột Memory của Task Manager
  const ps = "$w=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $w[[int]$_.IDProcess]=$_.WorkingSetPrivate }; Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{ ExecutablePath=$_.ExecutablePath; Mem=$(if ($w.ContainsKey([int]$_.ProcessId)) { $w[[int]$_.ProcessId] } else { $_.WorkingSetSize }) } } | ConvertTo-Json -Compress";
  const out = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 64e6, windowsHide: true }).stdout;
  let all = []; try { all = JSON.parse(out); } catch { return console.log(T('Không đọc được danh sách tiến trình.')); }
  // một tiến trình thuộc về phía nào, và có phải chính Claude Code không
  const home = root.toLowerCase(), sort = p => { const f = (p.ExecutablePath || '').toLowerCase(), c = /claude(\.exe)?$/.test(f); return f.startsWith(home) ? ['nah', c] : /microsoft vs code|\\.vscode\\/.test(f) ? ['code', c] : null; };
  const sum = { code: [0, 0, 0], nah: [0, 0, 0] };
  for (const p of all) { const s = sort(p); if (!s) continue; sum[s[0]][s[1] ? 1 : 0] += p.Mem / 1048576; sum[s[0]][2]++; }
  const sh = "ps -eo rss=,args= | awk '/vscode-server/ && !/awk/ {if (/native-binary.claude/) c+=$1; else v+=$1} END {print int(v/1024), int(c/1024)}'";
  const w = /^(\d+) (\d+)/m.exec((spawnSync('wsl.exe', ['--exec', 'sh', '-c', sh], { encoding: 'utf8', windowsHide: true, timeout: 20000 }).stdout || '').replace(/\0/g, ''));
  const mb = n => `${Math.round(n).toLocaleString('vi-VN')} MB`.padStart(12), line = (n, a, b) => console.log(n.padEnd(34) + a + b);
  console.log(''); line('', '     VS Code', '        Nah Center');
  line(T('Phần app trên Windows'), mb(sum.code[0]), mb(sum.nah[0]));
  line(T('VS Code Server trong WSL'), mb(w ? +w[1] : 0), mb(0));
  line(T('Cộng, chưa tính Claude Code'), mb(sum.code[0] + (w ? +w[1] : 0)), mb(sum.nah[0]));
  console.log(T`\nKhông tính Claude Code vì hai bên dùng như nhau. ${sum.nah[2] ? '' : T('Nah Center chưa mở: gõ "nah" rồi chạy lại lệnh này.')}${w ? '' : T(' Không đọc được WSL.')}`);
};
