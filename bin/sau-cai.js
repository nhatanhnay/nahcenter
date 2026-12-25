// File cài đặt gọi sau khi chép xong: tải Claude Code từ npm và thêm lệnh nah vào PATH của bạn. --go: gỡ lệnh nah khỏi PATH.
const { spawnSync } = require('child_process'), path = require('path');
const { T } = require('../src/i18n'), root = path.join(__dirname, '..'), bin = path.join(root, '..', '..', 'bin'), off = process.argv.includes('--go');
T.set(require('./update').lang());
function pathOf(on) {
  if (process.platform !== 'win32') return; const q = `'${bin.replace(/'/g, "''")}'`;
  // sửa thẳng trong registry để giữ nguyên những chỗ viết dạng %BIẾN%; dòng cuối để Windows báo cho các cửa sổ đang mở
  const ps = `$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true);$p=[string]$k.GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames);$l=@($p -split ';' | Where-Object { $_ -and $_.TrimEnd('\\') -ne ${q} });${on ? `$l+=${q};` : ''}$k.SetValue('Path',($l -join ';'),[Microsoft.Win32.RegistryValueKind]::ExpandString);$k.Close();[Environment]::SetEnvironmentVariable('NAH_CENTER_X',$null,'User')`;
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, timeout: 60000 });
}
(async () => {
  pathOf(!off); if (off) return;
  let last = 0; const mb = n => Math.round(n / 1048576);
  await require('./libs').ensure(root, { say: o => { if (Date.now() - last < 1000 && o.got !== o.all) return; last = Date.now(); if (o.all > 5e6) console.log(T`Đang tải ${o.name}: ${mb(o.got)}/${mb(o.all)} MB`); } });
  console.log(T('Đã tải xong Claude Code.'));
})().catch(e => { console.log(T`Chưa tải được Claude Code (${e.message}). Nah Center sẽ tải lại khi mở.`); process.exitCode = 1; });
