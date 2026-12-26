// Bung file .tgz bằng Node, để bản cài sẵn không cần npm hay tar. Đọc tới đâu ghi tới đó nên file vài trăm MB cũng không tốn RAM.
const { T } = require('../src/i18n'), fs = require('fs'), path = require('path'), zlib = require('zlib');
// strip: bỏ bao nhiêu cấp folder đầu (gói npm và GitHub đều bọc trong một folder); skip: những file không cần bung
module.exports = async function untar(file, dest, strip = 1, skip = null) {
  const src = fs.createReadStream(file).pipe(zlib.createGunzip()); let buf = Buffer.alloc(0), left = 0, pad = 0, fd = null, big = null, long = '', count = 0;
  const text = (b, a, n) => { const s = b.subarray(a, a + n), i = s.indexOf(0); return s.subarray(0, i < 0 ? n : i).toString('utf8'); };
  const pax = s => { const o = {}; let b = Buffer.from(s); while (b.length) { const i = b.indexOf(32), n = parseInt(b.subarray(0, i).toString(), 10); if (!n) break; const [k, ...v] = b.subarray(i + 1, n - 1).toString('utf8').split('='); o[k] = v.join('='); b = b.subarray(n); } return o; };
  try {
    for await (const d of src) {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      for (;;) {
        if (left) { const n = Math.min(left, buf.length); if (!n) break; const part = buf.subarray(0, n); if (fd !== null) fs.writeSync(fd, part); else if (big) big.body.push(Buffer.from(part)); buf = buf.subarray(n); left -= n; if (left) break; if (fd !== null) { fs.closeSync(fd); fd = null; } if (big) { const s = Buffer.concat(big.body); long = big.type === 'L' ? text(s, 0, s.length) : pax(s).path || ''; big = null; } }
        if (pad) { const n = Math.min(pad, buf.length); buf = buf.subarray(n); pad -= n; if (pad) break; }
        if (buf.length < 512) break;
        const h = buf.subarray(0, 512); buf = buf.subarray(512); if (h.every(x => !x)) continue;
        const size = parseInt(text(h, 124, 12).trim() || '0', 8) || 0, type = String.fromCharCode(h[156] || 48), prefix = text(h, 257, 5) === 'ustar' ? text(h, 345, 155) : '', name = long || (prefix ? prefix + '/' : '') + text(h, 0, 100), mode = parseInt(text(h, 100, 8).trim() || '0', 8);
        left = size; pad = (512 - size % 512) % 512;
        if (type === 'L' || type === 'x') { big = { type, body: [] }; continue; } if (type === 'g') continue; long = '';
        const parts = name.split('/').filter(x => x && x !== '.').slice(strip); if (!parts.length || skip?.test(parts.join('/'))) continue;
        if (parts.some(x => x === '..' || /[\\:]/.test(x))) throw new Error(T`đường dẫn lạ trong gói: ${name}`);
        const to = path.join(dest, ...parts);
        if (type === '5') fs.mkdirSync(to, { recursive: true });
        else if (type === '0' || type === '7') { fs.mkdirSync(path.dirname(to), { recursive: true }); const f = fs.openSync(to, 'w', mode & 0o111 ? 0o755 : 0o644); count++; if (size) fd = f; else fs.closeSync(f); }      // liên kết thì bỏ qua: không gói nào của app cần tới
      }
    }
    if (left || pad > 511) throw new Error(T('gói tải về bị thiếu')); return count;
  } finally { if (fd !== null) fs.closeSync(fd); }
};
