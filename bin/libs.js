// Lấy thư viện cho bản cài sẵn: tải thẳng từ npm đúng những gói ghi trong package-lock.json và so mã kiểm tra của từng gói, không cần npm hay Node.js.
// Claude Code là của Anthropic nên không đóng kèm trong file cài đặt mà tải từ nơi phát hành chính thức.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { T } = require('../src/i18n'), untar = require('./tar');
const SKIP = /^node_modules\/(electron|@electron\/|@electron-internal\/|resedit|pe-library|@types\/|undici)/;      // chỉ cần lúc cài bằng npm hoặc lúc dựng file cài đặt
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const musl = process.platform === 'linux' && !process.report?.getReport?.().header?.glibcVersionRuntime;
const fits = (list, me) => !list || (list.some(x => x[0] !== '!') ? list.includes(me) : !list.includes('!' + me));
// những gói thiếu hoặc khác bản
function missing(root, lock = read(path.join(root, 'package-lock.json')), os = process.platform, cpu = process.arch) {
  return Object.entries(lock?.packages || {}).filter(([k, v]) => k && !v.dev && !v.link && !SKIP.test(k) && fits(v.os, os) && fits(v.cpu, cpu) && !(os === 'linux' && v.libc && v.libc.includes('musl') !== musl))
    .filter(([k, v]) => read(path.join(root, ...k.split('/'), 'package.json'))?.version !== v.version).map(([k, v]) => ({ at: k, url: v.resolved, sum: v.integrity }));
}
async function download(url, file, { sum, say = () => {}, fetch = globalThis.fetch } = {}) {
  const r = await fetch(url, { headers: { 'user-agent': 'nahcenter' } }); if (!r.ok) throw new Error(`${new URL(url).host}: ${r.status}`);
  const all = Number(r.headers.get('content-length')) || 0, [kind, want] = sum ? [sum.split('-')[0], sum.slice(sum.indexOf('-') + 1)] : ['sha512', ''], h = crypto.createHash(kind), fd = fs.openSync(file, 'w'); let got = 0;
  try { for await (const d of r.body) { h.update(d); fs.writeSync(fd, d); got += d.length; say(got, all); } } finally { fs.closeSync(fd); }
  if (all && got !== all) throw new Error(T('tải chưa đủ')); if (want && h.digest('base64') !== want) { fs.rmSync(file, { force: true }); throw new Error(T`mã kiểm tra không khớp: ${url}`); }
}
// say({ name, got, all, i, n }): tiến độ
async function ensure(root, { say = () => {}, fetch } = {}) {
  const list = missing(root); const tmp = path.join(root, 'node_modules', '.tai-' + process.pid); if (!list.length) return 0;
  fs.mkdirSync(tmp, { recursive: true });
  try {
    let i = 0; const ready = [];
    for (const x of list) {
      const name = x.at.replace(/^.*node_modules\//, ''), tgz = path.join(tmp, i + '.tgz'), dir = path.join(tmp, String(i)); i++;
      for (let k = 0; ; k++) try { await download(x.url, tgz, { sum: x.sum, fetch, say: (got, all) => say({ name, got, all, i, n: list.length }) }); break; } catch (e) { if (k >= 2) throw e; await new Promise(r => setTimeout(r, 1500)); }
      await untar(tgz, dir); fs.rmSync(tgz, { force: true }); ready.push([dir, path.join(root, ...x.at.split('/'))]);
    }
    // tải đủ hết rồi mới đổi, để không dở dang. Gói nằm lồng trong gói khác thì giữ lại phần lồng.
    for (const [dir, to] of ready) {
      fs.mkdirSync(path.dirname(to), { recursive: true }); const inner = path.join(to, 'node_modules'); if (fs.existsSync(inner) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.renameSync(inner, path.join(dir, 'node_modules'));
      fs.rmSync(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); fs.renameSync(dir, to);
    }
    return list.length;
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); }
}
module.exports = { missing, ensure, download, SKIP };
