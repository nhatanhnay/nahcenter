// Task Manager và taskbar lấy tên, icon ghi sẵn trong electron.exe, nên mặc định app hiện là "Electron".
// Ghi lại tên và icon của Nah Center vào đó, một lần cho mỗi bản Electron, rồi chạy app bằng "Nah Center.exe".
// Phải đổi cả tên file, và chỉ để đúng một tên: Windows nhớ tên cũ theo đường dẫn, nên cái gì chạy dưới tên electron.exe
// thì vẫn hiện "Electron" mãi. Để hai tên cho cùng một file cũng không được, vì Windows báo tiến trình lúc tên này lúc tên kia.
// Không được thì thôi, app vẫn chạy bằng electron.exe.
const { T } = require('../src/i18n');
const fs = require('fs');
const path = require('path');
const NAME = 'Nah Center', REV = 1;

// trả về file để chạy app, cho bản cài từ mã nguồn
module.exports = async root => {
  const dist = path.join(root, 'node_modules', 'electron', 'dist'), own = path.join(dist, NAME + '.exe'), has = f => fs.existsSync(f), id = f => { const s = fs.statSync(f, { bigint: true }); return `${s.dev}:${s.ino}`; };
  let raw = path.join(dist, 'electron.exe'); if (!has(own) && !has(raw)) raw = require('electron');      // chưa tải thì gói electron tự tải
  try {
    if (!has(raw)) { sweep(dist); await dress(own, root); return own; }
    // bản trước để hai tên cho cùng một file: chép ra file mới rồi bỏ cả hai tên cũ.
    // Phiên chạy ngầm có thể đang giữ file cũ: Windows không cho xóa nhưng cho đổi tên, phần thừa để app dọn sau
    if (has(own) && id(own) === id(raw)) {
      const moi = own + '.moi', cu = own + '.cu'; fs.copyFileSync(own, moi); fs.rmSync(cu, { force: true });
      fs.renameSync(own, cu); try { fs.renameSync(moi, own); } catch (e) { fs.renameSync(cu, own); throw e; }
      try { fs.rmSync(raw); } catch { fs.renameSync(raw, raw + '.cu'); }
      sweep(dist); return own;
    }
    // vừa cài, hoặc npm vừa đổi bản Electron
    if (!await dress(raw, root)) return raw;
    fs.rmSync(own, { force: true }); fs.renameSync(raw, own); return own;
  } catch (e) { console.log(T('Chưa đổi được tên file chạy:'), e.message); return has(own) ? own : raw; }
};
// 'san': đã ghi từ trước, 'moi': vừa ghi xong, false: chưa ghi được
module.exports.dress = dress; module.exports.sweep = sweep;
function sweep(dist) { for (const f of ['Nah Center.exe.cu', 'Nah Center.exe.moi', 'electron.exe.cu']) try { fs.rmSync(path.join(dist, f), { force: true }); } catch {} }
async function dress(exe, root) {
  const mark = path.join(path.dirname(exe), 'nahcenter.json'), icon = path.join(root, 'src', 'icon.ico'), tmp = exe + '.moi', st = fs.statSync(exe);
  const want = JSON.stringify({ rev: REV, icon: fs.statSync(icon).size });
  try { const m = JSON.parse(fs.readFileSync(mark, 'utf8')); if (m.want === want && m.size === st.size) return 'san'; } catch {}
  // đang chạy thì file bị khóa: để lần mở sau
  try { fs.renameSync(exe, exe + '.cu'); fs.renameSync(exe + '.cu', exe); fs.closeSync(fs.openSync(exe, 'r+')); } catch { return false; }
  console.log(T('Đang đặt tên và icon cho app (chỉ lần đầu)…'));
  try {
    const { NtExecutable, NtExecutableResource, Resource, Data } = await import('resedit');
    const pe = NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true }), res = NtExecutableResource.from(pe);
    const v = Resource.VersionInfo.fromEntries(res.entries)[0], ico = Data.IconFile.from(fs.readFileSync(icon)), group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
    for (const lang of v.getAllLanguagesForStringValues()) v.setStringValues(lang, { FileDescription: NAME, ProductName: NAME });
    v.outputToResourceEntries(res.entries);
    Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, ico.icons.map(i => i.data));
    res.outputResource(pe); fs.writeFileSync(tmp, Buffer.from(pe.generate()));
    fs.rmSync(exe + '.cu', { force: true }); fs.renameSync(exe, exe + '.cu');
    try { fs.renameSync(tmp, exe); } catch (e) { fs.renameSync(exe + '.cu', exe); throw e; }
    fs.rmSync(exe + '.cu', { force: true });
    fs.writeFileSync(mark, JSON.stringify({ want, size: fs.statSync(exe).size })); return 'moi';
  } catch (e) { fs.rmSync(tmp, { force: true }); console.log(T('Chưa đổi được tên trong Task Manager:'), e.message); return false; }
}
