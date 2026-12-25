// Task Manager và taskbar lấy tên, icon ghi sẵn trong electron.exe, nên mặc định app hiện là "Electron".
// Ghi lại tên và icon của Nah Center vào đó, một lần cho mỗi bản Electron, rồi chạy app bằng "Nah Center.exe".
// Phải đổi cả tên file: Windows nhớ tên cũ theo đường dẫn, nên electron.exe đã từng chạy thì vẫn hiện "Electron" mãi.
// Không được thì thôi, app vẫn chạy bằng electron.exe.
const { T } = require('../src/i18n');
const fs = require('fs');
const path = require('path');
const NAME = 'Nah Center', REV = 1;

module.exports = async (exe, root) => {
  const own = path.join(path.dirname(exe), NAME + path.extname(exe)), did = await dress(exe, root);
  try {
    if (!did) return fs.existsSync(own) ? own : exe;      // chưa ghi được tên mà đã chạy file này thì Windows lại nhớ nhầm "Electron"
    if (did === 'moi') fs.rmSync(own, { force: true });      // vừa ghi lại electron.exe thì bản tên cũ đã lỗi thời
    if (!fs.existsSync(own)) try { fs.linkSync(exe, own); } catch { fs.copyFileSync(exe, own); }      // cùng một file trên đĩa, không tốn thêm chỗ
    return own;
  } catch (e) { console.log(T('Chưa đổi được tên file chạy:'), e.message); return fs.existsSync(own) ? own : exe; }
};
// 'san': đã ghi từ trước, 'moi': vừa ghi xong, false: chưa ghi được
module.exports.dress = dress;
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
