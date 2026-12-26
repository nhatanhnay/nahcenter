// Đổi những gì "agy acp" báo về (Agent Client Protocol) thành dạng tin mà khung chat đã biết vẽ, như codex-msg.js làm cho ChatGPT.
// Cùng một bộ đọc cho lúc đang chạy lẫn lúc đọc lại lịch sử: mã tin là "t<tin thứ mấy của bạn>/<mục thứ mấy>".
const { T } = require('./i18n');
const { use, result } = require('./codex-msg');
const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
const pick = (i, ...ks) => { for (const k of ks) if (typeof i[k] === 'string' && i[k].trim()) return i[k]; return ''; };
const list = x => Array.isArray(x) ? x : [];
// tên ô chứa đường dẫn mỗi bản agy một khác, nên không khớp tên nào quen thì lấy ô nào trông như đường dẫn
const pathIn = i => { const k = Object.keys(i).find(k => /(path|file|director(y|ies)|folder)$/i.test(k) && typeof i[k] === 'string' && i[k].trim()); return k ? i[k] : ''; };

// ---------- một bước ----------
// Tên công cụ gốc: có khi nằm ở name, có khi chỉ có trong tiêu đề ("Running view_file", "Run edit_file?")
const native = s => { const t = String(s.title || '').trim(), m = /^(?:Run|Running) ([\w.-]*_[\w.-]*)\??$/.exec(t) || /^([a-z]+(?:_[a-z]+)+)$/.exec(t); return s.name || m?.[1] || ''; };
const words = c => list(c).filter(x => x.type === 'content').map(x => x.content || {});
// agy trên Windows có lúc ghi ổ đĩa thành /C:/thư mục/file
const local = p => /^\/[a-z]:\//i.test(p) ? p.slice(1).replace(/\//g, '\\') : p;
function output(s) {
  const c = words(s.content).map(b => b.type === 'text' ? { type: 'text', text: b.text || '' } : b.type === 'image' && b.data ? { type: 'image', source: { type: 'base64', media_type: b.mimeType || 'image/png', data: b.data } } : b.type === 'resource' && b.resource?.text ? { type: 'text', text: b.resource.text } : b.type === 'resource_link' ? { type: 'text', text: b.uri || b.name || '' } : null).filter(Boolean), o = s.rawOutput;
  if (c.length) return c; const t = typeof o === 'string' ? o : pick(obj(o), 'combinedOutput', 'combined_output', 'formatted_output', 'output', 'text', 'result', 'error', 'message');
  return t ? [{ type: 'text', text: t }] : [];
}
const textOf = c => c.map(b => b.text || '').join('\n');
// mỗi chỗ sửa một cặp trước/sau
function edits(i) {
  const chunks = list(i.Edits || i.ReplacementChunks || i.edits), one = x => ({ old_string: x.Target ?? x.TargetContent ?? x.old_string ?? x.old_text ?? x.oldText ?? '', new_string: x.Replacement ?? x.ReplacementContent ?? x.new_string ?? x.new_text ?? x.newText ?? '' });
  const all = (chunks.length ? chunks : [i]).map(obj).map(one).filter(e => e.old_string || e.new_string); return all;
}
function shape(s, win, past) {
  const i = obj(s.rawInput), tool = native(s), diffs = list(s.content).filter(x => x.type === 'diff').map(d => ({ ...d, path: local(d.path || '') })), kind = s.kind || 'other', cmd = pick(i, 'CommandLine', 'command_line', 'commandLine', 'command');
  const at = local(pick(i, 'Path', 'TargetFile', 'AbsolutePath', 'absolute_path', 'file_path', 'path', 'DirectoryPath', 'directory_path', 'SearchPath', 'SearchDirectory') || diffs[0]?.path || list(s.locations)[0]?.path || pathIn(i)), say = pick(i, 'toolSummary', 'toolAction', 'Description', 'description');
  const mcp = /^mcp_/.test(tool) || obj(s._meta).is_mcp_tool_call || /^MCP Tool /.test(s.title || '');
  if (mcp) { const via = pick(i, 'ServerName'), a = via ? obj(i.Arguments) : (({ toolSummary, toolAction, ...x }) => x)(i), full = tool.replace(/^mcp_/, '') || String(s.title || '').replace(/^MCP Tool /, ''); return { name: via ? `mcp__${via}__${pick(i, 'ToolName') || full}` : `mcp__${full.includes('_') ? full.replace('_', '__') : 'mcp__' + full}`, input: a }; }
  if (/^(start|invoke)_subagent$|^swarm$/.test(tool)) { const a = list(i.Subagents)[0] || i; return { name: 'Agent', input: { description: list(i.Subagents).map(x => x.Role).filter(Boolean).join(', ') || pick(a, 'Role', 'name', 'role') || say || 'Agent', prompt: pick(a, 'Prompt', 'brief') } }; }
  if (tool === 'update_steps' || (tool === 'ask_question' && !past)) return null;      // danh sách việc và câu hỏi tới bằng đường riêng; đọc lại thì chỉ còn ở đây
  if (tool === 'ask_question') { const q = list(i.questions || i.Questions).map(x => pick(obj(x), 'question', 'Question', 'title', 'Title', 'text')).filter(Boolean), a = textOf(output(s)).trim(); return { name: 'AskUserQuestion', input: { questions: [{ question: (q.length ? q : [say || T('Gemini hỏi bạn')]).join('\n') + (a ? `\n\n${a}` : ''), options: [] }] } }; }
  if (kind === 'execute' || cmd) return { name: win ? 'PowerShell' : 'Bash', input: { command: cmd || String(s.title || ''), ...(say ? { description: say } : {}) } };
  if (kind === 'delete') return { name: 'Delete', input: { file_path: at, content: diffs[0]?.oldText || '' } };
  if (kind === 'move') return { name: 'Edit', input: { file_path: at, moved_to: local(pick(i, 'DestinationPath', 'Destination', 'new_path', 'to') || list(s.locations)[1]?.path || '') } };
  if (kind === 'edit' || diffs.length) {
    const files = [...new Set(diffs.map(d => d.path))], of = f => { const d = diffs.filter(x => x.path === f); return d.every(x => !x.oldText) ? { file_path: f, content: d.map(x => x.newText).join('') } : { file_path: f, edits: d.map(x => ({ old_string: x.oldText || '', new_string: x.newText })) }; };
    if (files.length > 1) return { name: 'Patch', input: { changes: files.map(of) } };
    if (files.length) { const x = of(files[0]); return { name: x.edits ? 'Edit' : 'Write', input: x, data: x.edits ? {} : { type: 'create' } }; }
    const body = i.CodeContent ?? i.Content ?? i.content; return typeof body === 'string' || /^(write|create)/.test(tool) ? { name: 'Write', input: { file_path: at, content: typeof body === 'string' ? body : '' } } : { name: 'Edit', input: { file_path: at, edits: edits(i) } };
  }
  const q = pick(i, 'Query', 'query', 'Pattern', 'pattern', 'SearchTerm'), url = pick(i, 'Url', 'url', 'URL');
  if (url) return { name: 'WebFetch', input: { url } };
  if (/web/.test(tool) || kind === 'fetch') return { name: 'WebSearch', input: { query: q || say || String(s.title || '') } };
  if (kind === 'search' && q) return { name: 'Grep', input: { pattern: q, ...(at ? { path: at } : {}) } };
  if ((kind === 'read' || kind === 'search') && at) return { name: 'Read', input: { file_path: at, ...(Number(i.StartLine) > 1 ? { offset: Number(i.StartLine) } : {}) } };
  const { toolSummary, toolAction, ...rest } = i; return { name: tool ? tool.replace(/_/g, ' ') : String(s.title || kind).replace(/\?$/, ''), input: say ? { summary: say, ...rest } : rest };
}
const COUNT = t => t ? t.replace(/\n$/, '').split('\n').length : 0;
// một lời gọi công cụ thành một bước: { id, name, input, done: { content, error, data } | null }; null: không vẽ
function step(s, win, past) {
  const x = shape(s, win, past); if (!x) return null; const over = s.status === 'completed' || s.status === 'failed'; if (!over) return { id: s.toolCallId, name: x.name, input: x.input, done: null };
  let out = output(s), text = textOf(out), code = obj(s.rawOutput).exitCode ?? obj(s.rawOutput).exit_code; const swap = t => { text = t; out = [...(t.trim() ? [{ type: 'text', text: t }] : []), ...out.filter(b => b.type !== 'text')]; };
  // agy kèm lời của nó vào đầu kết quả: mã thoát của câu lệnh, số dòng của file. Khung chat có chỗ riêng cho hai thứ này.
  if (/^(Bash|PowerShell)$/.test(x.name)) { const m = /^Command exited with code (-?\d+)\.\s*(?:Command output:\r?\n)?/.exec(text); if (m) { code ??= Number(m[1]); swap(text.slice(m[0].length).replace(/\r\n/g, '\n')); } }
  else if (x.name === 'Read') { const m = /^Showing lines \d+-\d+ of \d+\r?\n/.exec(text); if (m) swap(text.slice(m[0].length)); }
  const error = s.status === 'failed' || (/^(Bash|PowerShell)$/.test(x.name) && !!code);
  const data = x.data || (/^(Bash|PowerShell)$/.test(x.name) ? { stdout: text, stderr: '' } : x.name === 'Read' ? { numLines: COUNT(text) } : undefined);
  return { id: s.toolCallId, name: x.name, input: x.input, done: { content: out.length || !error ? /^(Write|Edit|Patch|Delete)$/.test(x.name) && !error ? '' : out.length ? out : '' : T('Bước này không thành công.'), error, data } };
}
const todos = p => ({ todos: list(p).map(e => ({ content: e.content || e.title || '', status: /progress/.test(e.status) ? 'in_progress' : /complete|done/.test(e.status) ? 'completed' : 'pending' })) });

// ---------- đọc dòng tin ----------
// out(m): một tin đã thành hình. flow(e): chữ đang viết dở, chỉ có lúc đang chạy.
function reader({ out, flow, win, model = () => '' }) {
  let n = 0, k = 0, idx = 0, cur = null, asked = null; const tools = new Map(), id = () => `t${n}/${++k}`;
  const r = {
    tools, turn: () => n, at: v => { n = v; k = 0; },
    // tin của bạn: lúc đang chạy thì app đã biết từ trước, lúc đọc lại thì nằm trong dòng tin
    mine: () => { r.seal(); n++; k = 0; }, begin: () => { idx = 0; flow?.({ type: 'message_start' }); },
    seal() {
      const b = cur; cur = null; if (asked) { const a = asked; asked = null; out({ type: 'user', uuid: `t${n}`, message: { role: 'user', content: a } }); }
      if (!b || !b.text.trim()) return ''; out({ type: 'assistant', uuid: b.id, ...(b.mid ? { mid: b.mid } : {}), ...(flow ? { index: b.index } : {}), message: { role: 'assistant', model: model(), content: [b.kind === 'text' ? { type: 'text', text: b.text } : { type: 'thinking', thinking: b.text }] } }); return b.kind === 'text' ? b.text.trim() : '';
    },
    chunk(kind, u) {
      const c = u.content || {}, t = c.type === 'text' ? c.text || '' : c.type === 'resource_link' ? c.uri || '' : '', mid = u.messageId || ''; if (!t) return;
      if (!cur || asked || cur.kind !== kind || (mid && cur.mid && mid !== cur.mid)) { r.seal(); cur = { kind, mid, id: id(), index: idx++, text: '' }; flow?.({ type: 'content_block_start', index: cur.index, content_block: { type: kind } }); }
      cur.text += t; flow?.({ type: 'content_block_delta', index: cur.index, delta: kind === 'text' ? { type: 'text_delta', text: t } : { type: 'thinking_delta', thinking: t } });
    },
    // ghép phần mới của một lời gọi công cụ vào phần đã có, trả về bước nếu có gì đáng vẽ lại
    tool(u) {
      let s = tools.get(u.toolCallId); const fresh = !s; if (fresh) tools.set(u.toolCallId, s = { toolCallId: u.toolCallId, uid: '', sig: '' });
      for (const f of ['title', 'name', 'kind', 'status', 'content', 'locations', 'rawInput', 'rawOutput', '_meta']) if (u[f] !== undefined && u[f] !== null) s[f] = f === '_meta' ? { ...s._meta, ...u._meta } : u[f];
      const plan = native(s) === 'update_steps' && list(obj(s.rawInput).steps); if (plan?.length) { const sig = JSON.stringify(plan); if (s.sig !== sig) { s.sig = sig; r.plan(plan); } return null; }
      const x = step(s, win, !flow); if (!x) return null; const sig = JSON.stringify([x.name, x.input]); if (!s.uid) { r.seal(); s.uid = id(); }
      if (s.sig !== sig) { s.sig = sig; out(use(s.uid, x, model())); }
      if (x.done && !s.over) { s.over = true; out(result(s.uid, x)); } return x;
    },
    plan(entries) { r.seal(); const uid = id(), s = { id: 'viec:' + uid, name: 'TodoWrite', input: todos(entries), done: { content: '' } }; out(use(uid, s)); out(result(uid, s)); },
    step(name, input) { r.seal(); const uid = id(), s = { id: 'hoi:' + uid, name, input }; out(use(uid, s)); return { ...s, end: () => out(result(uid, { ...s, done: { content: '' } })) }; },
    // lịch sử: tin của bạn cũng tới từng mảnh
    heard(u) { const c = u.content || {}; if (!asked) { r.seal(); n++; k = 0; asked = []; } if (c.type === 'text') { const last = asked.at(-1); if (last?.type === 'text' && !u.fresh) last.text += c.text || ''; else asked.push({ type: 'text', text: c.text || '' }); } else if (c.type === 'image' && c.data) asked.push({ type: 'image', source: { type: 'base64', media_type: c.mimeType || 'image/png', data: c.data } }); else if (c.type === 'resource_link' || c.type === 'resource') asked.push({ type: 'text', text: '@' + String(c.uri || c.resource?.uri || c.name || '').replace(/^file:\/\/\/?(?=[a-z]:)|^file:\/\//i, '') }); },
    note: subtype => { r.seal(); out({ type: 'system', subtype, uuid: id() }); },
  };
  return r;
}
// cả một phiên cũ, đọc từ những gì agy phát lại
function replay(updates, win) {
  const out = [], r = reader({ out: m => out.push(m), win });
  for (const u of updates) switch (u.sessionUpdate) {
    case 'user_message_chunk': r.heard(u); break;
    case 'agent_message_chunk': r.chunk('text', u); break;
    case 'agent_thought_chunk': r.chunk('thinking', u); break;
    case 'tool_call': case 'tool_call_update': r.tool(u); break;
    case 'plan': r.plan(u.entries); break;
    case 'compaction_update': if (u.status === 'completed') r.note('compact_boundary'); break;
  }
  r.seal(); return { messages: out, turn: r.turn() };
}

// ---------- tùy chọn của phiên ----------
const MODE = { default: 'default', acceptEdits: 'accept-edits', plan: 'plan', auto: 'auto' }, BACK = Object.fromEntries(Object.entries(MODE).map(([a, b]) => [b, a]));
const flat = o => list(o?.options).flatMap(x => list(x.options).length ? x.options : 'value' in x ? [x] : []);
const LEVEL = { none: 'none', minimal: 'none', low: 'low', medium: 'medium', high: 'high', extra: 'xhigh', xhigh: 'xhigh', 'extra high': 'xhigh', max: 'max' }, level = o => LEVEL[String(o.name || '').toLowerCase()] || LEVEL[String(o.value).toLowerCase()] || String(o.value);
function options(opts) {
  const by = (id, cat) => list(opts).find(o => o.id === id) || list(opts).find(o => o.category === cat), m = by('model', 'model'), l = by('thought_level', 'thought_level'), d = by('mode', 'mode');
  return { model: m && { id: m.id, now: m.currentValue, list: flat(m) }, level: l && { id: l.id, now: l.currentValue, list: flat(l).map(o => ({ value: o.value, as: level(o) })) }, mode: d && { id: d.id, now: d.currentValue, list: flat(d).map(o => o.value) } };
}

// ---------- hỏi bạn ----------
// biểu mẫu câu hỏi: mỗi câu là một ô qN, ô qN_other để bạn tự viết câu trả lời khác
function form(p) {
  const props = obj(p.requestedSchema?.properties), keys = Object.keys(props).filter(k => !(k.endsWith('_other') && props[k.slice(0, -6)])).sort((a, b) => (/^q\d+$/.test(a) && /^q\d+$/.test(b) ? a.slice(1) - b.slice(1) : 0));
  const qs = keys.map((k, i) => {
    const x = props[k], many = x.type === 'array', src = many ? obj(x.items) : x, opts = x.type === 'boolean' ? [{ label: T('Có'), value: true }, { label: T('Không'), value: false }] : list(src.oneOf || src.anyOf).map(o => ({ label: o.title || String(o.const), value: o.const, description: o.description })).concat(list(src.enum).map((v, j) => ({ label: src.enumNames?.[j] || String(v), value: v })));
    const text = [x.title, x.description].filter(Boolean).join('\n') || k; return { k, x, many, opts, question: !i && !/^q\d+$/.test(k) && p.message ? `${p.message}\n${text}` : text };
  });
  const answer = got => {
    const content = {};
    for (const q of qs) {
      const s = String(got?.[q.question] ?? '').trim(); if (!s) continue; const hit = v => q.opts.find(o => o.label === v);
      if (q.many) { let rest = s; const on = []; for (const o of q.opts.slice().sort((a, b) => b.label.length - a.label.length)) if (rest.split(', ').join('\n').includes(o.label) || rest.includes(o.label)) { on.push(o.value); rest = rest.replace(o.label, ''); } content[q.k] = on; rest = rest.replace(/^[,\s]+|[,\s]+$/g, '').replace(/(, )+/g, ', '); if (rest && props[q.k + '_other']) content[q.k + '_other'] = rest; }
      else if (hit(s)) content[q.k] = hit(s).value; else if (props[q.k + '_other']) content[q.k + '_other'] = s; else content[q.k] = /number|integer/.test(q.x.type) ? Number(s) : s;
    }
    return content;
  };
  return { questions: qs.map(q => ({ question: q.question, header: '', multiSelect: q.many, options: q.opts.map(({ label, description }) => ({ label, ...(description ? { description } : {}) })) })), answer };
}

// ---------- hết limit ----------
const UNIT = { h: 3600, m: 60, s: 1, ms: 0.001 };
function limited(text) {
  if (!/QUOTA_EXHAUSTED|RESOURCE_EXHAUSTED|exhausted your (?:capacity|quota)|\b(quota|usage limit|rate limit)\b[^.\n]{0,80}\b(exceeded|exhausted|reached|used up)|\b(exceeded|exhausted|reached|hit)\b[^.\n]{0,60}\b(quota|usage limit|rate limit)\b/i.test(text || '')) return null;
  const at = /quotaResetTimeStamp"?\s*:\s*"?([^\s\]",}]+)/.exec(text)?.[1], d = /(?:quotaResetDelay|retryDelay)"?\s*:\s*"?((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)/.exec(text)?.[1] || /\bresets? (?:in|after) ((?:\d+(?:\.\d+)?(?:ms|h|m|s)\s*)+)/i.exec(text)?.[1];
  const sec = at && Date.parse(at) ? Date.parse(at) / 1000 : d ? Date.now() / 1000 + [...d.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)].reduce((s, m) => s + m[1] * UNIT[m[2]], 0) : 0; return { reset: Math.ceil(sec) };
}
// lời báo lỗi có khi là cả cục JSON của máy chủ
function tell(e) { let s = String(e?.message || ''); const d = e?.data; if (typeof d === 'string' && d && !s.includes(d)) s += '\n' + d; else if (typeof d?.details === 'string' && !s.includes(d.details)) s += '\n' + d.details; try { const j = JSON.parse(s); s = j.error?.message || j.message || s; } catch {} return s.trim(); }

module.exports = { reader, replay, step, options, form, limited, tell, MODE, BACK, level };
