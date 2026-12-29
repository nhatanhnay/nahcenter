// Đọc một phiên từ điện thoại, và trả lời hay duyệt khi thiết bị đó được bật "Cho trả lời và duyệt" ở máy tính.
// Nội dung chỉ được đọc khi có người mở đúng phiên đó, và chỉ gửi trong tin đã mã hóa cho thiết bị đã ghép.
// Mỗi yêu cầu xin phép có một mã riêng. Bấm duyệt phải kèm đúng mã đó, nên bấm muộn, bấm hai lần hay gửi lại tin cũ đều không có tác dụng.
const { T } = require('../i18n');
const crypto = require('crypto'), fs = require('fs'), path = require('path'), F = require('./files');
const idOf = (kind, s) => crypto.createHash('sha256').update(kind + '|' + s).digest('base64url').slice(0, 16);
const BIG = 60000, SAY = 8000, KEEP = 100, MB = 1e6, bytes = s => Buffer.byteLength(s);      // BIG: yêu cầu dài hơn thì không xem hết được trên điện thoại, nên phải duyệt trên máy
const clip = (s, n) => s.length > n ? s.slice(0, n) + '…' : s, textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => b.text || '').join('\n') : '';

const clean = s => {      // tin của bạn, bỏ những gì Claude Code tự chèn vào
  s = s.replace(/<(system-reminder|ide_[a-z_]+|local-command-caveat)>[\s\S]*?<\/\1>/g, '').trim(); const c = /<command-name>\/?([^<]*)<\/command-name>[\s\S]*?(?:<command-args>([\s\S]*?)<\/command-args>)?\s*$/.exec(s);
  return c ? `/${c[1]} ${c[2] || ''}`.trim() : /^(<local-command|<task-notification|Caveat:|This session is being continued)/.test(s) ? '' : s;
};
const near = (cwd, f) => { const a = String(cwd || '').replace(/\\/g, '/').replace(/\/+$/, '') + '/', b = String(f || '').replace(/\\/g, '/'); return b.toLowerCase().startsWith(a.toLowerCase()) ? b.slice(a.length) : b; };
function stepOf(cwd, name, i = {}) {      // [việc, chi tiết]
  const f = i.file_path || i.notebook_path;
  if (name === 'Read') return [T('Đọc'), near(cwd, f)]; if (name === 'Write') return [T('Ghi'), near(cwd, f)]; if (/^(Edit|MultiEdit|NotebookEdit)$/.test(name)) return [T('Sửa'), near(cwd, f)]; if (name === 'Delete') return [T('Xóa'), near(cwd, f)];
  if (name === 'Patch') return [T('Sửa'), (i.changes || []).map(c => near(cwd, c.file_path)).join(', ')]; if (/^(Bash|PowerShell)$/.test(name)) return [T('Chạy'), i.command || '']; if (/^(Grep|Glob)$/.test(name)) return [T('Tìm'), i.pattern || ''];
  if (name === 'WebSearch') return [T('Tìm trên web'), i.query || '']; if (name === 'WebFetch') return [T('Đọc trang'), i.url || '']; if (name === 'AskUserQuestion') return [T('Hỏi bạn'), i.questions?.[0]?.question || '']; if (name === 'ExitPlanMode') return [T('Đưa kế hoạch'), ''];
  return [name.replace(/^mcp__(.+?)__/, '$1: '), i.description || ''];
}
// hội thoại thành các dòng để hiện: me, ai, step, note
function lines(cwd, messages) {
  const out = [], steps = new Map();
  for (const m of messages) {
    if (m.parent_tool_use_id) continue; if (m.type === 'system') { if (m.subtype === 'compact_boundary') out.push({ k: 'note', text: T('Đã nén hội thoại') }); continue; }
    const c = m.message?.content, blocks = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
    if (m.type === 'assistant') for (const b of blocks) {
      if (b.type === 'text' && b.text?.trim()) out.push({ k: 'ai', text: clip(b.text, 12000) });
      else if (b.type === 'tool_use') { const [verb, what] = stepOf(cwd, b.name, b.input), x = { k: 'step', t: idOf('buoc', b.id), verb, what: clip(String(what), 300), s: 'run' }; steps.set(b.id, x); out.push(x); }
    }
    if (m.type !== 'user') continue; const say = []; let pics = 0;
    for (const b of blocks) if (b.type === 'tool_result') { const x = steps.get(b.tool_use_id); if (x) x.s = b.is_error ? 'bad' : 'ok'; } else if (b.type === 'text') say.push(clean(b.text)); else if (b.type === 'image') pics++;
    if (m.is_meta || m.isSynthetic || m.local_command_run || (m.origin?.kind && m.origin.kind !== 'human')) continue;
    const s = say.filter(Boolean).join('\n'); if (/^\[Request interrupted/.test(s)) out.push({ k: 'note', text: T('Đã dừng') }); else if (s || pics) out.push({ k: 'me', text: clip(s, 12000), ...(pics ? { pics } : {}) });
  }
  return out;
}
const typing = c => { const by = new Map(); for (const { event: e } of c.stream) if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') by.set(e.index, (by.get(e.index) || '') + e.delta.text); return [...by.values()].filter(s => s.trim()); };

// một yêu cầu, đủ mọi thứ cần đọc trước khi bấm. Ô nào không quen thì hiện nguyên dạng, không giấu gì
const OPEN = new WeakMap(), mark = show => { if (!OPEN.has(show)) OPEN.set(show, crypto.randomBytes(12).toString('base64url')); return OPEN.get(show); };
const rows = (s, sign) => String(s ?? '').replace(/\n$/, '').split('\n').map(l => sign + l);
function change(a, b) {      // hai đoạn cũ mới: phần đầu và cuối giống nhau chỉ giữ hai dòng làm mốc
  const x = String(a ?? '').split('\n'), y = String(b ?? '').split('\n'); if (!a) return rows(b, '+'); let i = 0, j = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++; while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return [...x.slice(Math.max(0, i - 2), i).map(l => ' ' + l), ...x.slice(i, x.length - j).map(l => '-' + l), ...(b === '' ? [] : y.slice(i, y.length - j).map(l => '+' + l)), ...x.slice(x.length - j, x.length - j + 2).map(l => ' ' + l)];
}
function askOf(cwd, show) {
  const { name, input = {}, reason, blockedPath } = show, q = mark(show);
  if (name === 'AskUserQuestion') return { q, kind: 'ask', questions: (input.questions || []).map(x => ({ question: String(x.question), multi: !!x.multiSelect, options: (x.options || []).map(o => ({ label: String(o.label), description: o.description || '' })) })) };
  if (name === 'ExitPlanMode') { const plan = String(input.plan || ''), big = !plan.trim() || bytes(plan) > BIG; return { q, kind: 'plan', title: T('Duyệt kế hoạch này?'), text: big ? '' : plan, big }; }
  const { title, body } = bodyOf(cwd, name, input), why = typeof reason === 'string' && reason || (blockedPath ? T`Đụng tới ${near(cwd, blockedPath)}` : ''), big = bytes(JSON.stringify(body)) > BIG;
  return { q, kind: 'do', title, why, agent: !!show.agent, big, body: big ? [] : body };
}
function bodyOf(cwd, name, input) {
  const rest = { ...input }, take = (...k) => { for (const x of k) delete rest[x]; }, body = [], file = f => body.push({ file: near(cwd, f) }), edit = o => { for (const e of o.edits || [o]) { body.push({ diff: change(e.old_string, e.new_string), ...(e.replace_all ? { all: true } : {}) }); } }; let title = T`Cho phép dùng ${name.replace(/^mcp__(.+?)__/, '$1: ')}?`;
  const base = near(cwd, input.file_path || input.notebook_path).split('/').pop();
  if (/^(Bash|PowerShell)$/.test(name)) { title = T('Cho phép chạy lệnh này?'); if (input.description) body.push({ text: input.description }); body.push({ code: String(input.command ?? '') }); take('command', 'description'); }
  else if (/^(Edit|MultiEdit)$/.test(name)) { title = T`Cho phép sửa ${base}?`; file(input.file_path); edit(input); if (input.edits) rest.edits = input.edits.map(({ old_string, new_string, replace_all, ...x }) => x).filter(x => Object.keys(x).length); if (!rest.edits?.length) take('edits'); take('file_path', 'old_string', 'new_string', 'replace_all'); }
  else if (name === 'Write') { title = T`Cho phép ghi ${base}?`; file(input.file_path); body.push({ diff: rows(input.content, '+') }); take('file_path', 'content'); }
  else if (name === 'Patch') { title = T`Cho phép sửa ${input.changes?.length || 0} file?`; for (const c of input.changes || []) { file(c.file_path); if (c.edits || c.old_string != null) edit(c); else if (c.content != null) body.push({ diff: rows(c.content, '+') }); const { file_path, edits, old_string, new_string, replace_all, content, ...x } = c; if (Object.keys(x).length) body.push({ code: JSON.stringify(x, null, 2) }); } take('changes'); }
  else if (name === 'WebFetch') { title = T('Cho phép mở trang này?'); body.push({ code: String(input.url ?? '') }); take('url'); }
  else if (name === 'WebSearch') { title = T('Cho phép tìm trên web?'); body.push({ code: String(input.query ?? '') }); take('query'); }
  else if (name === 'Permissions') { title = T('Cho phép thêm quyền này?'); body.push({ text: input.want || '' }); take('want'); }
  else if (name === 'Confirm') { title = T`${input.server || ''} cần bạn đồng ý`; body.push({ text: input.message || '' }); take('server', 'message'); }
  if (Object.keys(rest).length) body.push({ code: JSON.stringify(rest, null, 2) }); return { title, body };
}

module.exports = function talk({ dir, data, chats, calls, send = () => {}, here = () => true }) {
  const known = new Map(), docs = new Map(), sent = [], gates = new Map(), LOG = path.join(dir, 'nhat-ky.json'); let log = []; try { log = JSON.parse(fs.readFileSync(LOG, 'utf8')); } catch {}
  const learn = (kind, s, o) => { const id = idOf(kind, s); known.delete(id); known.set(id, o); if (known.size > 3000) known.delete(known.keys().next().value); return id; };
  const liveOf = sid => [...chats.values()].find(c => !c.closed && (c.sid || c.id) === sid);
  const note = (me, s, kind, what) => { log = [...log, { at: Date.now(), device: me.name, kind, title: s.title, what: clip(what.replace(/\s+/g, ' '), 160) }].slice(-KEEP); try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(LOG, JSON.stringify(log), { mode: 0o600 }); } catch {} };
  const no = (error, status = 409) => [status, { error }];

  // hội thoại: phần đã xong đọc từ đĩa, phần đang làm lấy ở tiến trình này. Chỉ đọc lại đĩa khi sang lượt khác
  async function messages(s, c, fresh) {
    let d = docs.get(s.sid); if (!d) docs.set(s.sid, d = { at: 0, mark: null, hist: [], late: [], tail: [] }); d.used = Date.now(); for (const [k, x] of docs) if (Date.now() - x.used > 120e3) docs.delete(k);
    const now = c ? `${c.id} ${c.tail[0]?.uuid || ''}` : '', age = Date.now() - d.at;
    if (d.mark !== now || (d.again && age > 2000) || (fresh && age > 3000)) {
      d.reading ||= (async () => { const moved = d.mark !== now; if (moved) d.late = d.tail; const h = await calls['chat:history'](s.sid, s.cwd); if (h.error && !h.messages?.length) d.error = h.error; else { d.error = ''; d.hist = h.messages; d.cut = h.cut; } if (!moved) d.late = []; d.again = moved && d.at > 0; d.mark = now; d.at = Date.now(); })().finally(() => { d.reading = null; }); await d.reading;
    }
    d.tail = c ? c.tail.slice() : []; const seen = new Set(d.hist.map(m => m.uuid)), more = []; for (const m of [...d.late, ...d.tail]) if (!m.uuid || !seen.has(m.uuid)) { if (m.uuid) seen.add(m.uuid); more.push(m); }
    return { all: [...d.hist, ...more], cut: !!d.cut, error: d.error };
  }
  async function chat(me, o) {
    const s = known.get(String(o.id)); if (!s?.sid) return no(T('Phiên này không còn ở đây.'), 404); const c = liveOf(s.sid), { all, cut, error } = await messages(s, c, !!o.fresh), items = lines(s.cwd, all); if (c) for (const text of typing(c)) items.push({ k: 'ai', text, live: true });
    let n = Math.min(400, Math.max(20, o.n | 0 || 40)), size = 0; const from = items.length; let i = from; while (i > 0 && from - i < n && size < 90000) size += bytes(items[--i].text || items[i].what || '') + 60;
    const ask = c?.asks.size ? askOf(s.cwd, [...c.asks.values()][0].show) : null; for (const x of items) if (x.s === 'run' && !c?.turn) x.s = 'ok';
    const r = { title: c?.title || s.title, ai: s.ai, state: ask ? 'need' : c?.turn ? 'run' : 'idle', since: c?.turn ? c.since : 0, items: items.slice(i), more: i > 0, cut: cut && !i, error: error || '', ask, asks: c?.asks.size || 0, ctl: !!me.ctl, rc: /^https:\/\/claude\.ai\/code\/[\w/-]+$/.test(c?.rc?.state === 'connected' && c.rc.url || '') ? c.rc.url : '' };
    const h = crypto.createHash('sha256').update(JSON.stringify(r)).digest('base64url').slice(0, 16); return [200, o.h === h ? { same: true, at: Date.now() } : { ...r, h, at: Date.now() }];
  }
  // một bước: đã làm gì và kết quả in ra
  async function step(o) {
    const s = known.get(String(o.id)); if (!s?.sid) return no(T('Phiên này không còn ở đây.'), 404); const { all } = await messages(s, liveOf(s.sid)); let use, got;
    for (const m of all) for (const b of Array.isArray(m.message?.content) ? m.message.content : []) if (b.type === 'tool_use' && idOf('buoc', b.id) === o.t) use = b; else if (use && b.type === 'tool_result' && b.tool_use_id === use.id) got = b; if (!use) return no(T('Phiên này không còn ở đây.'), 404);
    let { body } = /^(AskUserQuestion|ExitPlanMode)$/.test(use.name) ? { body: [] } : bodyOf(s.cwd, use.name, use.input || {}); if (bytes(JSON.stringify(body)) > BIG) body = [{ text: T('Nội dung dài quá, xem trên máy tính nhé.') }];
    const out = got ? textOf(got.content).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').trimEnd() : '', far = out.length > 16000; return [200, { body, done: !!got, bad: !!got?.is_error, out: far ? `${out.slice(0, 6000)}\n\n[…]\n\n${out.slice(-10000)}` : out }];
  }
  // file phiên làm ra. pick: đúng file có mã f; mã chỉ có nghĩa khi file đang nằm trong danh sách của phiên đó
  async function files(s) { const { all } = await messages(s, liveOf(s.sid)), d = docs.get(s.sid), k = `${all.length} ${all.at(-1)?.uuid || ''}`; if (d.outsOf !== k || Date.now() - d.outsAt > 10e3) { d.outs = (await F.list(s.cwd, all)).map(x => ({ ...x, f: idOf('file', s.sid + '|' + x.full) })); d.outsOf = k; d.outsAt = Date.now(); } return d.outs; }
  async function outs(o, lane) { const s = known.get(String(o.id)); if (!s?.sid) return no(T('Phiên này không còn ở đây.'), 404); return [200, { max: lane.max, old: !!lane.old, files: (await files(s)).slice(0, 100).map(({ f, name, rel, kind, type, size, mtime }) => ({ f, name, dir: rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '', kind, type, size, mtime })) }]; }
  async function file(o, lane) {
    const s = known.get(String(o.id)), x = s?.sid && (await files(s)).find(x => x.f === o.f); if (!x) return no(T('File này không còn trong phiên.'), 404); const at = Number(o.at) || 0; if (x.size > lane.max * MB) return no(T`File lớn hơn ${lane.max} MB, xem trên máy tính nhé.`); if (!Number.isInteger(at) || at < 0) return [400, {}];
    try { return [200, await F.part(x, at, lane.part)]; } catch { return no(T('File này không còn trong phiên.'), 404); }
  }
  // các phiên cũ của một project
  async function project(o) {
    const p = known.get(String(o.id)); if (!p?.path) return no(T('Project này không còn ở đây.'), 404);
    return [200, { name: p.name || '', sessions: (await calls['chat:sessions'](p.path)).slice(0, 30).map(x => ({ id: learn('phien', x.sid, { sid: x.sid, cwd: p.path, title: x.title || T('Phiên mới'), ai: ({ gpt: 'ChatGPT', gem: 'Gemini' })[x.ai] || aiOf(x.sid) }), title: clip(x.title || T('Phiên mới'), 160), ai: ({ gpt: 'ChatGPT', gem: 'Gemini' })[x.ai] || aiOf(x.sid), time: x.time })) }];
  }
  const aiOf = sid => ({ gpt: 'ChatGPT', gem: 'Gemini' }[/^(gpt|gem)-/.exec(sid || '')?.[1]] || 'Claude'), kinOf = ai => ({ ChatGPT: 'gpt', Gemini: 'gem' }[ai]);

  function answer(me, o) {
    if (!me.ctl) return no(T('Thiết bị này chưa được bật trả lời và duyệt. Bật trong Nah Center trên máy tính.'), 403);
    const s = known.get(String(o.id)), c = s?.sid && liveOf(s.sid), x = c && typeof o.q === 'string' && [...c.asks.values()].find(a => OPEN.get(a.show) === o.q); if (!x) return no(T('Yêu cầu này đã được trả lời hoặc không còn nữa.'));
    const { show } = x, v = askOf(s.cwd, show), say = String(o.say || '').trim().slice(0, SAY); let r;
    if (!o.yes) r = { allow: false, ...(say ? { message: say } : {}) };
    else if (v.big) return no(T('Yêu cầu này dài quá, xem và duyệt trên máy tính nhé.'));
    else if (v.kind === 'ask') { const answers = {}; for (const { question } of v.questions) { const a = o.answers?.[question]; if (typeof a !== 'string' || !a.trim()) return no(T('Còn câu chưa trả lời.'), 400); answers[question] = a.slice(0, SAY); } r = { allow: true, answers }; }
    else r = v.kind === 'plan' ? { allow: true, mode: 'default' } : { allow: true };      // không bao giờ "không hỏi lại", cũng không tự chuyển sang chế độ tự sửa file
    OPEN.delete(show); const [verb, what] = stepOf(s.cwd, show.name, show.input); note(me, s, r.allow ? 'yes' : 'no', r.message || `${verb} ${r.answers ? Object.values(r.answers).join(', ') : what}`);
    send('sat:did', c.id, { kind: 'answer', rid: show.rid, r, device: me.name }); calls['chat:answer'](c.id, show.rid, r); send('chat:askgone', c.id, show.rid); return [200, { ok: true }];
  }
  async function say(me, o) {
    if (!me.ctl) return no(T('Thiết bị này chưa được bật trả lời và duyệt. Bật trong Nah Center trên máy tính.'), 403);
    const s = known.get(String(o.id)), text = String(o.text || '').trim(), u = String(o.u || ''); if (!s?.sid) return no(T('Phiên này không còn ở đây.'), 404);
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(u) || !text) return [400, {}]; if (Buffer.byteLength(text) > SAY) return no(T('Tin dài quá, gửi từ máy tính nhé.'), 400);
    if (/^\/[\w:-]+(\s|$)/.test(text)) return no(T('Lệnh bắt đầu bằng / chỉ dùng được trên máy tính.'), 400);
    if (sent.includes(u)) return [200, { ok: true }]; sent.push(u); if (sent.length > 500) sent.shift();      // mất mạng giữa chừng, điện thoại gửi lại cùng một tin
    const before = gates.get(s.sid), now = (async () => { await before?.catch(() => {}); return put(me, s, text, u); })(); gates.set(s.sid, now); let error; try { error = await now; } catch (e) { error = e.message; } finally { if (gates.get(s.sid) === now) gates.delete(s.sid); }
    if (error) { sent.splice(sent.indexOf(u), 1); return no(error); } note(me, s, 'say', text); return [200, { ok: true }];
  }
  async function put(me, s, text, uuid) {
    let c = liveOf(s.sid); for (let i = 0; c && !c.init && i < 300; i++) { await new Promise(r => setTimeout(r, 100)); c = liveOf(s.sid); }
    if (c) { if (!calls['chat:send'](c.id, { uuid, text })) return T('Chưa gửi được. Thử gửi lại.'); send('sat:did', c.id, { kind: 'say', uuid, text, device: me.name }); return ''; }
    // phiên đang nghỉ: mở lại ngầm với model và chế độ quyền của tab. App đang mở thì tab nhận phiên này về, không chuyển sang đó
    let tab = {}; try { tab = JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8')).projects.flatMap(p => p.chats || []).find(x => x.sid === s.sid) || {}; } catch {}
    const id = 'giao-xa-' + crypto.randomBytes(6).toString('hex'), r = await calls['chat:start']({ id, ai: kinOf(s.ai), cwd: s.cwd, resume: s.sid, model: tab.model, mode: tab.mode, effort: tab.effort }); if (r.error) return r.need || r.install ? T('Phiên này cần đăng nhập hoặc cài đặt lại trên máy tính.') : r.error;
    c = [...chats.values()].find(c => c.id === id); if (!c) return T('Chưa gửi được. Thử gửi lại.'); c.seen = false; c.away = true; c.title ||= s.title; if (!calls['chat:send'](id, { uuid, text })) return T('Chưa gửi được. Thử gửi lại.');
    if (here()) send('chat:handed', { cwd: s.cwd, sid: s.sid, title: s.title, mode: r.mode, id, ai: kinOf(s.ai) }); return '';
  }
  return { learn, chat, step, outs, file, project, answer, say, log: () => log.slice(-5).reverse(), idOf };
};
Object.assign(module.exports, { idOf, askOf, lines });
