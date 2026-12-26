// Đổi những gì Codex báo về thành đúng dạng tin mà khung chat đã biết vẽ (dạng của Claude Agent SDK), nên cả hai bên dùng chung một giao diện.
// Mỗi "item" của Codex ứng với một bước: { use } là lúc bắt đầu, { result } là lúc xong. Mã tin là "<mã lượt>/<mã item>", live và lịch sử giống hệt nhau.
const { T } = require('./i18n');

// Codex báo cả vỏ shell: /bin/bash -lc 'ls -la', "C:\...\pwsh.exe" -NoProfile -Command "..."; chỉ giữ lại câu lệnh
function unwrap(cmd = '') {
  const m = /^(?:"[^"]*?(?:bash|zsh|sh)"|\S*\b(?:bash|zsh|sh))\s+-l?c\s+([\s\S]+)$/.exec(cmd); if (m) return unquote(m[1]);
  const w = /^(?:"[^"]*?(?:pwsh|powershell)(?:\.exe)?"|'[^']*?(?:pwsh|powershell)(?:\.exe)?'|\S*(?:pwsh|powershell)(?:\.exe)?)\s+(?:-\w+\s+)*?-(?:Command|c)\s+([\s\S]+)$/i.exec(cmd); return w ? unquote(w[1]) : cmd;
}
function unquote(s) {
  s = s.trim(); if (!/^['"]/.test(s)) return s; let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "'") { const j = s.indexOf("'", i + 1); if (j < 0) return s; out += s.slice(i + 1, j); i = j + 1; }
    else if (c === '"') { for (i++; i < s.length && s[i] !== '"'; i++) out += s[i] === '\\' && /["\\$`]/.test(s[i + 1] || '') ? s[++i] : s[i]; i++; }
    else if (c === '\\' && i + 1 < s.length) { out += s[i + 1]; i += 2; }
    else if (/\s/.test(c)) return s;      // còn tham số khác phía sau: để nguyên
    else { out += c; i++; }
  }
  return out;
}

function hunks(diff = '') {
  const out = []; let h = null;
  for (const l of diff.replace(/\n$/, '').split('\n')) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (m) out.push(h = { oldStart: +m[1], oldLines: +(m[2] ?? 1), newStart: +m[3], newLines: +(m[4] ?? 1), lines: [] });
    else if (h && /^[ +\-\\]/.test(l)) h.lines.push(l); else if (h && l === '') h.lines.push(' ');
  }
  return out;
}
const side = (h, skip) => h.lines.filter(l => l[0] !== skip && l[0] !== '\\').map(l => l.slice(1)).join('\n');
function change(c) {
  const kind = c.kind?.type || c.kind;
  if (kind === 'add') return { name: 'Write', input: { file_path: c.path, content: c.diff || '' }, data: { type: 'create' } };
  if (kind === 'delete') return { name: 'Delete', input: { file_path: c.path, content: c.diff || '' }, data: {} };
  const p = hunks(c.diff), to = c.kind?.move_path;
  return { name: 'Edit', input: { file_path: c.path, edits: p.map(h => ({ old_string: side(h, '+'), new_string: side(h, '-') })), ...(to ? { moved_to: to } : {}) }, data: { structuredPatch: p } };
}
const win = cwd => /^[a-z]:[\\/]/i.test(cwd || '');
function command(it) {
  const a = it.commandActions || [], one = a.length === 1 ? a[0] : null, cmd = unwrap(one?.command || it.command);
  if (one?.type === 'read' && one.path) return { name: 'Read', input: { file_path: one.path } };
  if (one?.type === 'search' && one.query) return { name: 'Grep', input: { pattern: one.query, ...(one.path ? { path: one.path } : {}) } };
  return { name: win(it.cwd) ? 'PowerShell' : 'Bash', input: { command: cmd } };
}
const blocks = list => (list || []).map(c => c.type === 'text' ? { type: 'text', text: c.text } : c.type === 'image' && c.data ? { type: 'image', source: { type: 'base64', media_type: c.mimeType || 'image/png', data: c.data } } : c.type === 'resource' && c.resource?.text ? { type: 'text', text: c.resource.text } : { type: 'text', text: JSON.stringify(c) });
const spoken = q => ({ questions: (q || []).map(x => ({ question: x.title || x.question, header: x.header || '', multiSelect: false, options: (x.options || []).map(o => typeof o === 'string' ? { label: o } : { label: o.label, description: o.description }) })) });
const FAIL = { declined: () => T('Bước này đã bị từ chối.'), failed: () => T('Bước này không thành công.') };

// Một item thành danh sách bước: [{ id, name, input, done: { content, error, data } | null }]. ok: đã xong. why: lý do khi bị từ chối
function steps(it, ok, why) {
  const no = ok && FAIL[it.status], bad = no ? { content: why || it.error?.message || no(), error: true } : null;
  switch (it.type) {
    case 'commandExecution': {
      const out = it.aggregatedOutput || '', c = command(it);
      return [{ id: it.id, ...c, done: !ok ? null : it.status === 'declined' ? bad : { content: out, error: it.status === 'failed' || !!it.exitCode, data: c.name === 'Read' ? { numLines: out ? out.replace(/\n$/, '').split('\n').length : 0 } : { stdout: out, stderr: '' } } }];
    }
    case 'fileChange': return (it.changes || []).map((c, i) => { const x = change(c); return { id: `${it.id}:${i}`, name: x.name, input: x.input, done: !ok ? null : bad || { content: '', data: x.data } }; });
    case 'mcpToolCall': return [{ id: it.id, name: `mcp__${it.server}__${it.tool}`, input: it.arguments && typeof it.arguments === 'object' ? it.arguments : {}, done: !ok ? null : it.error || no ? { content: it.error?.message || why || FAIL.failed(), error: true } : { content: blocks(it.result?.content) } }];
    case 'dynamicToolCall': return [{ id: it.id, name: it.tool, input: it.arguments && typeof it.arguments === 'object' ? it.arguments : {}, done: ok ? { content: (it.contentItems || []).map(c => ({ type: 'text', text: c.text || '' })), error: it.success === false } : null }];
    case 'imageView': return [{ id: it.id, name: 'Read', input: { file_path: it.path }, done: ok ? { content: '' } : null }];
    case 'webSearch': {
      if (!ok) return [];      // lúc bắt đầu chưa biết tìm gì
      const a = it.action || {}, q = it.query || a.query || (a.queries || []).join(', ');
      return [a.type === 'open_page' || a.type === 'find_in_page' ? { id: it.id, name: 'WebFetch', input: { url: a.url || q }, done: { content: '' } } : { id: it.id, name: 'WebSearch', input: { query: q }, done: { content: '' } }];
    }
    case 'imageGeneration': return !ok ? [] : [it.savedPath ? { id: it.id, name: 'SendUserFile', input: { files: [it.savedPath] }, done: { content: '' } } : { id: it.id, name: T('Vẽ ảnh'), input: { prompt: it.revisedPrompt || '' }, done: { content: it.failure?.message || FAIL.failed(), error: true } }];
    case 'plan': return ok && it.text?.trim() ? [{ id: it.id, name: 'ExitPlanMode', input: { plan: it.text }, done: null }] : [];
    case 'agentMessage': return it.questions?.length ? [{ id: it.id, name: 'AskUserQuestion', input: spoken(it.questions), done: null }] : [];
    default: return [];
  }
}
const plan = p => ({ todos: (p || []).map(s => ({ content: s.step, status: { inProgress: 'in_progress', in_progress: 'in_progress', completed: 'completed' }[s.status] || 'pending' })) });

const use = (id, s, model, more) => ({ type: 'assistant', uuid: id, message: { role: 'assistant', model, content: [{ type: 'tool_use', id: s.id, name: s.name, input: s.input }] }, ...more });
const result = (id, s, more) => ({ type: 'user', uuid: id + '#r', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: s.id, content: s.done.content, ...(s.done.error ? { is_error: true } : {}) }] }, tool_use_result: s.done.data, ...more });
// tin của bạn. Tin do Nah Center tự gửi (duyệt kế hoạch, chạy tiếp sau khi hết limit) có mã bắt đầu bằng nah- thì không hiện
function mine(it) {
  const content = (it.content || []).map(c => {
    if (c.type === 'text') return { type: 'text', text: c.text };
    const m = c.type === 'image' && /^data:([^;]+);base64,(.*)$/s.exec(c.url || ''); return m ? { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } } : { type: 'text', text: c.path ? '@' + c.path : c.name ? '$' + c.name : '' };
  }).filter(c => c.type !== 'text' || c.text);
  return { role: 'user', content };
}
const hidden = it => /^nah-/.test(it.clientId || ''), handed = it => /^giao-/.test(it.clientId || '');      // giao-: Claude giao việc sang
const from = it => hidden(it) ? { origin: { kind: 'auto-continuation' } } : handed(it) ? { origin: { kind: 'claude' } } : {};

// cả lượt đã xong, đọc lại từ lịch sử
function history(turn, model) {
  const out = [], agents = new Map(); const add = (id, s) => { out.push(use(id, s, model)); if (s.done) out.push(result(id, s)); };
  // Codex ghi theo lúc xong; ở đây xếp theo lúc bắt đầu cho giống lúc đang chạy
  const items = (turn.items || []).map((it, i) => ({ it, i, at: it.startedAtMs || 0 })), start = items.every(x => x.at) ? items.sort((a, b) => a.at - b.at || a.i - b.i) : items;
  for (const { it } of start) {
    const id = `${turn.id}/${it.id}`;
    if (it.type === 'userMessage') { if (!(it.clientId === null && turn.items.some(x => x.type === 'enteredReviewMode'))) out.push({ type: 'user', uuid: it.clientId || id, turn: turn.id, message: mine(it), ...from(it) }); }
    else if (it.type === 'agentMessage' && !it.questions?.length) { if (it.text?.trim()) out.push({ type: 'assistant', uuid: id, message: { role: 'assistant', model, content: [{ type: 'text', text: it.text }] } }); }
    else if (it.type === 'reasoning') { const t = thought(it); if (t) out.push({ type: 'assistant', uuid: id, message: { role: 'assistant', model, content: [{ type: 'thinking', thinking: t }] } }); }
    else if (it.type === 'contextCompaction') out.push({ type: 'system', subtype: 'compact_boundary', uuid: id });
    else if (it.type === 'enteredReviewMode') out.push({ type: 'user', uuid: id, turn: turn.id, message: { role: 'user', content: '/review' } });
    else if (it.type === 'subAgentActivity' || it.type === 'collabAgentToolCall') for (const a of agentsOf(it)) {
      const k = 'agent:' + a.id; if (a.state === 'start' && !agents.has(k)) { agents.set(k, true); add(id, { id: k, name: 'Agent', input: agentInput(a), done: { content: '', data: { resolvedModel: a.model } } }); }
    } else for (const s of steps(it, true)) add(steps(it, true).length > 1 ? `${id}:${s.id}` : id, s);
  }
  if (turn.status === 'interrupted') out.push({ type: 'user', uuid: turn.id + '/ngat', message: { role: 'user', content: '[Request interrupted by user]' } });
  if (turn.status === 'failed' && turn.error) out.push({ type: 'assistant', uuid: turn.id + '/loi', message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: limited(turn.error) ? "You've hit your usage limit" : tell(turn.error) }] } });
  return out;
}
const thought = it => ((it.summary?.length ? it.summary : it.content) || []).join('\n\n').trim();
const limited = e => /^(usageLimitExceeded|rateLimitExceeded)$/.test(e?.codexErrorInfo);
// lời báo lỗi có khi là cả cục JSON của máy chủ
function tell(e) { let s = String(e?.message || ''); try { const j = JSON.parse(s); s = j.error?.message || j.message || j.detail || s; } catch {} return [s, e?.additionalDetails && !s.includes(e.additionalDetails) ? e.additionalDetails : ''].filter(Boolean).join('\n'); }

// agent phụ: bản mới báo bằng subAgentActivity, bản cũ bằng collabAgentToolCall
function agentsOf(it) {
  if (it.type === 'subAgentActivity') return [{ id: it.agentThreadId, name: (it.agentPath || '').split('/').pop().replace(/_/g, ' '), model: it.model, state: { started: 'start', interacted: 'talk', interrupted: 'stop', completed: 'end' }[it.kind] }];
  return it.tool === 'spawnAgent' ? (it.receiverThreadIds || []).map(id => ({ id, name: (it.prompt || '').split('\n')[0].slice(0, 80), prompt: it.prompt, model: it.model, state: 'start' })) : [];
}
const agentInput = a => ({ description: a.name || 'Agent', ...(a.prompt ? { prompt: a.prompt } : {}) });

module.exports = { from, handed, unwrap, unquote, hunks, steps, plan, use, result, mine, hidden, history, thought, limited, tell, agentsOf, agentInput, spoken, change };
