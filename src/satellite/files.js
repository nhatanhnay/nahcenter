// File mà một phiên làm ra (output), để xem trên điện thoại. Điện thoại chỉ xin được bằng mã trong danh sách này, không bao giờ bằng đường dẫn.
// Gồm: file phiên đã ghi, sửa hoặc gửi cho bạn, và file nằm trong folder project mà phiên có nhắc tới (trừ file và folder ẩn, file khóa).
const fs = require('fs'), path = require('path'), os = require('os'), wsl = require('../wsl');
const KIND = { image: 'png jpg jpeg gif webp bmp svg avif ico', video: 'mp4 m4v webm mov ogv', audio: 'mp3 wav ogg oga opus m4a aac flac', pdf: 'pdf', page: 'html htm', doc: 'md markdown mdx' };
const OF = new Map(Object.entries(KIND).flatMap(([k, l]) => l.split(' ').map(e => [e, k]))), extOf = f => path.extname(f).slice(1).toLowerCase();
const RANK = { ref: 0, edit: 1, made: 2, sent: 3 }, HIDE = /(^|\/)\.[^/]|\.(pem|key|p12|pfx|kdbx)$|(^|\/)id_(rsa|ed25519|ecdsa)/i;
const PATHY = /^(?=.{3,300}$)[^\n*?"<>|]*[^\s*?"<>|\\/]\.[a-z\d]{1,8}(?::\d+(?:[-:]\d+)?)?$/i, INTEXT = /(?:(?:[a-z]:[\\/]|\/|\.{1,2}\/)[^\s"'`<>|*?()[\]]*|[\w.@-]+\/[^\s"'`<>|*?()[\]]*)\.[a-z\d]{1,8}(?::\d+)?(?![\w/\\])/gi;      // như view.js
const bare = s => s.trim().replace(/^file:\/\/(\/(?=[a-z]:))?/i, '').replace(/(:|#L?)\d+([-:]\d+)?$/, '');
function refs(text) {
  const out = [], gone = m => ' '.repeat(m.length); let t = text.replace(/```[\s\S]*?(?:```|$)/g, gone);
  t = t.replace(/\[[^\]\n]*\]\(<?([^)>\n]+)>?\)/g, (m, h) => { if (!h.startsWith('#') && (!/^[a-z]{2,}:/i.test(h) || h.startsWith('file:'))) { try { out.push(decodeURIComponent(bare(h))); } catch { out.push(bare(h)); } } return gone(m); });
  t = t.replace(/`([^`\n]+)`/g, (m, c) => { if (PATHY.test(c) && !/^https?:/i.test(c)) out.push(bare(c)); return gone(m); }).replace(/https?:\/\/\S+/gi, gone);
  for (const m of t.matchAll(INTEXT)) out.push(bare(m[0])); return out;
}
const sentOf = i => [i.files ?? i.attachments ?? []].flat().map(f => typeof f === 'string' ? f : f?.path || f?.file_path).filter(Boolean);
function place(cwd, file) {
  const w = wsl.parse(cwd); if (/^~[\\/]/.test(file)) { if (w) return null; file = os.homedir() + file.slice(1); }
  if (!w) return { full: path.resolve(cwd, file), root: path.resolve(cwd) }; const f = /^([a-z]):[\\/]|^[\\/]{2}wsl/i.test(file) ? wsl.inside(file, w.distro) : file; if (!f) return null;
  return { full: wsl.toUnc(w.distro, path.posix.resolve(w.dir, f)), root: wsl.toUnc(w.distro, w.dir) };
}
const under = (root, full) => { const r = path.relative(root, full); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.replace(/\\/g, '/') : ''; };

async function list(cwd, messages) {
  const by = new Map(), fail = new Set(), done = new Set(); let n = 0;
  for (const m of messages) if (m.type === 'user' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_result') (b.is_error ? fail : done).add(b.tool_use_id);
  const put = (file, kind) => { const p = typeof file === 'string' && file && place(cwd, file); if (!p) return; const rel = under(p.root, p.full); if (kind === 'ref' && (!rel || HIDE.test(rel))) return; const old = by.get(p.full); by.set(p.full, { ...p, rel, at: n++, kind: old && RANK[old.kind] > RANK[kind] ? old.kind : kind }); };
  for (const m of messages) if (m.type === 'assistant' && !m.parent_tool_use_id && Array.isArray(m.message?.content)) for (const b of m.message.content) {
    if (b.type === 'text') for (const f of refs(b.text || '')) put(f, 'ref'); if (b.type !== 'tool_use' || !done.has(b.id) || fail.has(b.id)) continue; const i = b.input || {}, f = i.file_path || i.notebook_path;
    if (b.name.startsWith('SendUser')) for (const x of sentOf(i)) put(x, 'sent'); else if (b.name === 'Write') put(f, 'made'); else if (/^(Multi|Notebook)?Edit$/.test(b.name)) put(f, 'edit'); else if (b.name === 'Patch') for (const c of i.changes || []) put(c.file_path, 'edit');
  }
  const all = await Promise.all([...by.values()].sort((a, b) => b.at - a.at).slice(0, 300).map(async x => {
    const st = await fs.promises.stat(x.full).catch(() => null); if (!st?.isFile()) return null;
    if (x.kind === 'ref') { const [a, b] = await Promise.all([x.root, x.full].map(f => fs.promises.realpath(f).catch(() => ''))), r = a && b && under(a, b); if (!r || HIDE.test(r)) return null; }      // đường tắt trỏ ra ngoài project thì bỏ
    return { ...x, name: path.basename(x.full), type: OF.get(extOf(x.full)) || 'text', size: st.size, mtime: st.mtimeMs };
  }));
  return all.filter(Boolean);
}
async function part(f, at, n) { const h = await fs.promises.open(f.full); try { const st = await h.stat(), b = Buffer.alloc(Math.max(0, Math.min(n, st.size - at))), { bytesRead } = await h.read(b, 0, b.length, at); return { size: st.size, mtime: st.mtimeMs, d: b.subarray(0, bytesRead).toString('base64') }; } finally { await h.close(); } }
module.exports = { list, part, refs };
