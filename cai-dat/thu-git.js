// Thử tên trong Task Manager của bản cài từ mã nguồn, trên Windows thật: dựng lại tình trạng cũ (electron.exe và Nah Center.exe là hai tên
// của một file, đang có tiến trình chạy ngầm, có icon ghim trỏ vào electron.exe) rồi mở bằng lệnh nah.
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const root = path.join(__dirname, '..'), dist = path.join(root, 'node_modules', 'electron', 'dist'), raw = path.join(dist, 'electron.exe'), own = path.join(dist, 'Nah Center.exe'), W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x ?? ''); };
const ps = c => spawnSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).stdout.trim();
// hai cách Windows trả lời "tiến trình này là file nào", kèm tên ghi trong file
const list = () => ps(`Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${dist}*' } | ForEach-Object { $p=(Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue).Path; "$($_.ProcessId)|$($_.Name)|$([IO.Path]::GetFileName($_.ExecutablePath))|$([IO.Path]::GetFileName($p))" }`).split(/\r?\n/).filter(Boolean).map(l => l.split('|'));
const names = l => JSON.stringify(l.map(x => x.slice(1).join(' / '))), kill = l => { for (const x of l) spawnSync('taskkill', ['/F', '/PID', x[0]]); }, env = { ...process.env, NAH_LANG: 'vi' }; delete env.ELECTRON_RUN_AS_NODE;
const run = (f, a, e = env) => { const c = spawn(f, a, { env: e, detached: true, stdio: 'ignore', cwd: process.env.TEMP }); c.unref(); return c; };
const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await W(500); } return false; };
(async () => {
  const data = path.join(process.env.APPDATA, 'nahcenter'); fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ projects: [], autoUpdate: false }));
  require('electron');      // gói electron chỉ tải file chạy về lúc được gọi lần đầu
  ok('ghi được tên vào electron.exe', await require('../bin/brand').dress(raw, root));
  run(raw, [root]); await until(() => list().length > 2, 30000); await W(3000); kill(list()); await W(2000);
  if (fs.existsSync(own)) fs.rmSync(own); fs.linkSync(raw, own);
  const nen = run(own, ['-e', 'setInterval(()=>{},1000)'], { ...env, ELECTRON_RUN_AS_NODE: '1' }); await W(1500); run(own, [root]); await until(() => list().length > 3, 30000); await W(3000);
  console.log('trước khi sửa, Windows báo:', names(list())); kill(list().filter(x => +x[0] !== nen.pid)); await W(2000);
  const pins = path.join(process.env.APPDATA, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'), pin = path.join(pins, 'Nah thu.lnk'), khac = path.join(pins, 'Khac thu.lnk'); fs.mkdirSync(pins, { recursive: true });
  ps(`$s=New-Object -ComObject WScript.Shell;$l=$s.CreateShortcut('${pin}');$l.TargetPath='${raw}';$l.Arguments='"${root}"';$l.Save();$l=$s.CreateShortcut('${khac}');$l.TargetPath='C:\\Windows\\notepad.exe';$l.Save()`);
  const r = spawnSync(process.execPath, [path.join(root, 'bin', 'nah.js')], { env, encoding: 'utf8' }); console.log((r.stdout + r.stderr).trim());
  const app = () => list().filter(x => +x[0] !== nen.pid); ok('mở được bằng lệnh nah', await until(() => app().length > 2, 40000), names(list())); await W(4000);
  const l = app(); console.log('sau khi sửa, Windows báo:', names(l)); ok('mọi tiến trình đều là Nah Center.exe', l.length > 2 && l.every(x => x.slice(1).every((n, i) => n === 'Nah Center.exe' || (i === 2 && !n))), names(l));
  ok('electron.exe không còn', !fs.existsSync(raw)); ok('tên ghi trong file', ps(`(Get-Item '${own}').VersionInfo.FileDescription`) === 'Nah Center');
  const den = f => ps(`$l=(New-Object -ComObject WScript.Shell).CreateShortcut('${f}');$l.TargetPath+'|'+$l.Arguments`); ok('icon ghim chuyển sang Nah Center.exe', den(pin).toLowerCase() === `${own}|"${root}"`.toLowerCase(), den(pin)); ok('icon ghim của app khác giữ nguyên', /notepad\.exe\|$/i.test(den(khac)), den(khac));
  console.log('còn lại trong lúc phiên cũ chạy:', fs.readdirSync(dist).filter(f => /\.(cu|moi)$/.test(f)).join(', ') || 'không có gì');
  // phiên cũ xong, mở lại app: phần thừa được dọn, app vẫn chạy đúng tên
  kill(list()); await W(2000); spawnSync(process.execPath, [path.join(root, 'bin', 'nah.js')], { env }); ok('mở lại được', await until(() => list().length > 2, 40000)); ok('phần thừa được dọn', !fs.readdirSync(dist).some(f => /\.(cu|moi)$/.test(f)), fs.readdirSync(dist).filter(f => /exe/.test(f)));
  kill(list()); fs.rmSync(pin, { force: true }); fs.rmSync(khac, { force: true }); console.log(bad ? `${bad} chỗ chưa đạt` : 'đạt hết'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
