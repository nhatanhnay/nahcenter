// Chép chính một file vào clipboard, để dán vào folder, Zalo, mail như khi bấm Ctrl+C trong File Explorer.
// Electron không ghi được kiểu dữ liệu này, nên trên Windows nhờ PowerShell. Đường dẫn đi qua biến môi trường nên có ký tự gì cũng được.
const { T } = require('./i18n');
const { execFile } = require('child_process'), { pathToFileURL } = require('url');
const PS = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; $c = New-Object System.Collections.Specialized.StringCollection; [void]$c.Add($env:NAH_F); [System.Windows.Forms.Clipboard]::SetFileDropList($c)";
function linux(file) {
  const { clipboard, ClipboardItem } = require('electron');
  return clipboard.write([new ClipboardItem({ 'electron application/osclipboard;format="text/uri-list"': new Blob([pathToFileURL(file).href + '\r\n']) })]);
}
module.exports = file => process.platform !== 'win32' ? linux(file) : new Promise((yes, no) => {
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Sta', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { env: { ...process.env, NAH_F: file }, windowsHide: true, timeout: 15000 }, e => e ? no(new Error(T('Windows không nhận file này'))) : yes());
});
