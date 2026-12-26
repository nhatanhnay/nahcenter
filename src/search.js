// Tìm trong nội dung hội thoại: chỉ chữ bạn nhắn và chữ Claude trả lời, không tính kết quả lệnh hay nội dung file.
// Chữ gõ không dấu thì khớp cả chữ có dấu; gõ có dấu thì phải đúng dấu đó. File nào mới hơn thì đọc trước.
const fs = require('fs'), path = require('path'), os = require('os');
const wsl = require('./wsl');
const FORMS = {}; for (let c = 0xc0; c < 0x1ef9 + 1; c++) { if (c > 0x1b0 && c < 0x1ea0) continue; const ch = String.fromCharCode(c), b = /^[đĐ]$/.test(ch) ? 'd' : ch.normalize('NFD')[0].toLowerCase(); if (/^[a-z]$/.test(b)) (FORMS[b] ||= []).push(ch); }
const safe = s => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const wordsOf = q => q.normalize('NFC').trim().split(/\s+/).filter(Boolean).slice(0, 8);
// một chữ cái khớp với những dạng nào; viết hẳn ra từng dạng nên chạy được cả bằng grep không cần biết tiếng Việt
const letter = (c, js) => { const l = c.toLowerCase(), u = c.toUpperCase(), all = /^[a-z]$/.test(l) ? [l, u, ...(FORMS[l] || [])] : l === u ? [c] : [l, u]; return all.length === 1 ? safe(c) : js ? `[${all.join('')}]` : `(${all.join('|')})`; };
const reOf = (w, js) => [...w].map(c => letter(c, js)).join('');
const LETTER = '\\p{L}\\p{N}';
// { test, first }: mọi chữ đều phải có trong tin, và khớp từ đầu một chữ (gõ "anh" thì ra "ảnh", không ra "thanh")
function matcher(q) {
  const ws = wordsOf(q), each = ws.map(w => new RegExp(`(?<![${LETTER}])${reOf(w, true)}`, 'u')), phrase = ws.length > 1 && new RegExp(`(?<![${LETTER}])${ws.map(w => reOf(w, true)).join('\\s+')}`, 'u'), rough = ws.map(w => new RegExp(reOf(w, true)));
  return { words: ws, rough: line => rough.every(r => r.test(line)), find: text => { if (!each.every(r => r.test(text))) return null; const m = (phrase && phrase.exec(text)) || each[0].exec(text); return { at: m.index, len: m[0].length, whole: !phrase || !!phrase.test(text) }; } };
}
const own = s => { s = s.replace(/<(system-reminder|ide_[a-z_]+|local-command-caveat)>[\s\S]*?<\/\1>/g, '').trim(); return /^(<|Caveat:|This session is being continued|\[Request interrupted)/.test(s) ? '' : s; };
function read(line, m) {
  let j; try { j = JSON.parse(line); } catch { return null; }
  if ((j.type !== 'user' && j.type !== 'assistant') || j.isSidechain || j.isMeta || j.isCompactSummary || !j.uuid) return null;
  const c = j.message?.content, text = (typeof c === 'string' ? [c] : (Array.isArray(c) ? c : []).filter(b => b.type === 'text').map(b => b.text)).map(s => j.type === 'user' ? own(s) : s).filter(Boolean).join('\n'); return hit(text, m, { uuid: j.uuid, me: j.type === 'user', time: Date.parse(j.timestamp) || 0 });
}
// một tin khớp thì cắt ra đoạn quanh chỗ khớp để hiện trong danh sách
function hit(text, m, o) {
  text = text.replace(/\*\*|`/g, '').normalize('NFC'); const f = text && m.find(text); if (!f) return null;
  const from = Math.max(0, f.at - 36), cut = from ? text.indexOf(' ', from) + 1 || from : 0, a = cut <= f.at ? cut : from, flat = s => s.replace(/\s+/g, ' ');
  const before = flat(text.slice(a, f.at)), at = flat(text.slice(f.at, f.at + f.len));
  return { ...o, whole: f.whole, text: (a ? '…' : '') + before + at + flat(text.slice(f.at + f.len, f.at + f.len + 120)), at: before.length + (a ? 1 : 0), len: at.length };
}
const best = l => l.sort((a, b) => b.whole - a.whole || b.time - a.time).slice(0, 3);      // mỗi phiên tối đa ba chỗ, đúng cả cụm trước

async function dirOf(cwd) {
  const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), key = cwd.replace(/[^a-zA-Z0-9]/g, '-');
  if (key.length <= 200) return path.join(root, key);
  const hit = (await fs.promises.readdir(root).catch(() => [])).find(n => n.startsWith(key.slice(0, 200))); return hit ? path.join(root, hit) : null;
}
const NAME = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/;
async function local(cwd, m, on, stop) {
  const dir = await dirOf(cwd), files = dir ? await Promise.all((await fs.promises.readdir(dir).catch(() => [])).filter(n => NAME.test(n)).map(async n => ({ n, t: (await fs.promises.stat(path.join(dir, n)).catch(() => null))?.mtimeMs || 0 }))) : [];
  for (const { n } of files.sort((a, b) => b.t - a.t)) {
    if (stop()) return; const got = []; let rest = [];
    for await (const d of fs.createReadStream(path.join(dir, n), { highWaterMark: 1 << 20 })) {
      if (stop()) return; let i = 0;
      for (let j; (j = d.indexOf(10, i)) >= 0; i = j + 1) { const line = (rest.length ? Buffer.concat([...rest, d.subarray(i, j)]) : d.subarray(i, j)).toString('utf8'); rest = []; if (m.rough(line)) { const h = read(line, m); if (h) got.push(h); } }
      rest.push(d.subarray(i));
    }
    if (got.length) on({ sid: n.slice(0, -6), n: got.length, hits: best(got) });
  }
}
// WSL: lọc bằng grep ngay trong đó, chỉ những dòng có thể khớp mới đi qua Windows. Ảnh dạng base64 thì bỏ trước khi gửi.
const SH = `cd "$HOME/.claude/projects/"$NAH_KEY 2>/dev/null || exit 0
RE=$(printf %s "$NAH_RE" | base64 -d)
export LC_ALL=C
ls -t | grep -E '^[0-9a-f-]{36}[.]jsonl$' | while IFS= read -r f; do
echo "@F \${f%.jsonl}"
grep -E "$RE" "$f" | grep -vE '"type":"tool_result"' | sed -E 's/"data":"[A-Za-z0-9+\\/=]{200,}"/"data":""/g' | grep -E "$RE" | head -c 20000000
done
echo "@E"`;
function inWsl(w, m, on, stop) {
  const word = [...m.words].sort((a, b) => b.length - a.length)[0], key = w.dir.replace(/[^a-zA-Z0-9]/g, '-').slice(0, 200) + (w.dir.length > 200 ? '*' : '');
  return new Promise(ok => {
    const p = wsl.shell(w.distro, SH, { NAH_KEY: key, NAH_RE: Buffer.from(reOf(word)).toString('base64') }); p.stdin.end(); let buf = [], sid = '', got = [];
    const flush = () => { if (sid && got.length) on({ sid, n: got.length, hits: best(got) }); got = []; };
    const line = s => { if (s.startsWith('@F ')) { flush(); sid = s.slice(3).trim(); } else if (s === '@E') flush(); else if (m.rough(s)) { const h = read(s, m); if (h) got.push(h); } };
    p.stdout.on('data', d => { if (stop()) return p.kill(); let i = 0; for (let j; (j = d.indexOf(10, i)) >= 0; i = j + 1) { const b = d.subarray(i, j); line((buf.length ? Buffer.concat([...buf, b]) : b).toString('utf8')); buf = []; } buf.push(d.subarray(i)); });
    p.on('error', () => ok()); p.on('exit', () => setTimeout(() => { flush(); ok(); }, 30));
  });
}
module.exports = { matcher, read, hit, best, run: (cwd, q, on, stop) => { const m = matcher(q), w = wsl.parse(cwd); return m.words.length ? w ? inWsl(w, m, on, stop) : local(cwd, m, on, stop) : null; } };
