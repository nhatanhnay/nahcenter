'use strict';
// Giao diện một phiên, Claude, ChatGPT hay Gemini đều vẽ ở đây (phần riêng của ChatGPT và Gemini ở ai.js): tin nhắn, thẻ công cụ, diff, xin quyền, ô nhập.
let models = [], commands = [], remoteOn = true, newMode = 'auto', notifyOn = true, hintsOn = true;
const MODES = [
  ['default', T('Hỏi trước'), T('Hỏi bạn trước khi sửa file hoặc chạy lệnh')],
  ['acceptEdits', T('Tự sửa file'), T('Sửa file không cần hỏi, vẫn hỏi với hầu hết lệnh')],
  ['plan', T('Kế hoạch'), T('Chỉ đọc và lên kế hoạch, chưa sửa gì')],
  ['auto', 'Auto', T('Model khác xét duyệt hầu hết các bước thay bạn')],
];
const EFFORT = [['low', T('Thấp')], ['medium', T('Vừa')], ['high', T('Cao')], ['xhigh', T('Rất cao')], ['max', T('Tối đa')]];
// chép xong thì icon đổi thành dấu tích xanh một lúc
function ticked(b) {
  const ok = svg('check'); b.replaceChildren(ok); lively(ok); b.classList.add('ok'); clearTimeout(b.back);
  b.back = setTimeout(() => { b.classList.remove('ok'); b.replaceChildren(svg('copy')); }, 1500);
}
function copyFrom(b, text) { navigator.clipboard.writeText(text).then(() => ticked(b), () => toast(T('Chưa chép được, thử lại nhé.'))); }
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const btn = (cls, text, fn, title) => { const b = el('button', cls, text); if (title) { b.title = title; b.setAttribute('aria-label', title); } b.onclick = fn; return b; };

// ---------- tên model ----------
const pretty = id => { const m = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id || ''); return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? '.' + m[3] : ''}` : (id || ''); };
const modelRow = (v, t) => rowsOf(t).find(m => m.value === (v || 'default'));
const modelName = (v, t) => { if (kin(t)) return modelRow(v === 'default' && t.modelNow || v, t)?.displayName || (v !== 'default' && v) || t.modelNow || T('Model mặc định'); const m = modelRow(v); return pretty(m?.resolvedModel) || (v && v !== 'default' ? v[0].toUpperCase() + v.slice(1) : T('Model mặc định')); };

// ---------- markdown ----------
// HTML thô trong câu trả lời luôn được hiện thành chữ, không bao giờ được dựng thành phần tử.
marked.use({ gfm: true, breaks: true, renderer: { html: tok => esc(tok.text ?? tok.raw ?? ''), image: tok => esc(tok.text || tok.href || '') } });
function highlight(code, lang) {
  try { if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value; } catch {}
  return esc(code);
}
const clean = html => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'iframe', 'img', 'button', 'textarea', 'select', 'video', 'audio', 'svg', 'math'], FORBID_ATTR: ['style', 'id', 'name'] });
function md(node, text) { dress(node, marked.parse(text)); }
function dress(node, html) {
  node.innerHTML = clean(html);
  for (const c of node.querySelectorAll('pre > code')) {
    const lang = /language-([\w+#-]+)/.exec(c.className)?.[1], raw = c.textContent;
    c.innerHTML = highlight(raw, lang);
    const b = btn('icon copy', null, () => copyFrom(b, c.textContent), T('Chép đoạn này'));
    b.append(svg('copy')); c.parentNode.append(b);
  }
  swatches(node); findPaths(node);
}
function dressLine(node, html) { node.innerHTML = clean(html); swatches(node); findPaths(node); }      // một đoạn chữ, không có khối mã
const LANG = { ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', py: 'python', rs: 'rust', go: 'go', java: 'java', kt: 'kotlin', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php', swift: 'swift', sh: 'bash', bash: 'bash', ps1: 'bash', sql: 'sql', html: 'xml', xml: 'xml', vue: 'xml', svelte: 'xml', css: 'css', scss: 'scss', less: 'less', json: 'json', yml: 'yaml', yaml: 'yaml', md: 'markdown', toml: 'ini', ini: 'ini', lua: 'lua', r: 'r' };
const langOf = f => LANG[/\.(\w+)$/.exec(f || '')?.[1]?.toLowerCase()] || '';

// ---------- đường dẫn ----------
function where(p, file) {
  const f = String(file || '').replace(/\\/g, '/'), root = (p.root || p.path).replace(/\\/g, '/').replace(/\/$/, '') + '/';
  const rel = (p.wsl ? f.startsWith(root) : f.toLowerCase().startsWith(root.toLowerCase())) ? f.slice(root.length) : f;
  const i = rel.lastIndexOf('/');
  return { base: rel.slice(i + 1), dir: i > 0 ? rel.slice(0, i) : '', rel };
}
let toastTimer = 0;
function toast(text) { const n = $('#toast'); n.textContent = text; n.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { n.hidden = true; }, 4000); }

const hrefFile = h => { const m = /^(?:file:\/\/(?:\/(?=[a-z]:))?)?(.+?)(?:(?::|#L?)(\d+)(?:[-:].*)?)?$/i.exec(h || ''); if (!m) return null; try { return { file: decodeURIComponent(m[1]), line: m[2] }; } catch { return { file: m[1], line: m[2] }; } };

// ---------- hộp mã ----------
function codeBox(rows, { clip = 6, file, p, line, wrap } = {}) {
  const box = el('div', 'code' + (wrap ? ' wrap' : '')), pre = el('div', 'rows'), foot = el('div', 'cfoot'), MAX = 800;
  const numbered = rows.some(r => r.n != null);
  const draw = n => {
    pre.replaceChildren(...rows.slice(0, n).map(r => {
      const d = el('div', 'r' + (r.s === '+' ? ' add' : r.s === '-' ? ' del' : ''));
      if (numbered) d.append(el('span', 'n', r.n ?? ''));
      if (r.s !== undefined) d.append(el('span', 's', r.s.trim()));
      const c = el('span', 'c'); c.innerHTML = r.h || ' '; d.append(c); return d;
    }));
  };
  // đừng giấu chỉ một hai dòng
  let open = rows.length <= clip + 2;
  draw(open ? Math.min(rows.length, MAX) : clip);
  if (!open) {
    const b = btn('more', '', () => { open = !open; const s = b.closest('.step'); if (s) s.keep = open; draw(open ? Math.min(rows.length, MAX) : clip); text(); });
    const text = () => { b.textContent = open ? T('Thu gọn') : T`Còn ${rows.length - clip} dòng`; };
    text(); foot.append(b);
  }
  if (file) foot.append(el('span', 'grow'), btn('more', T('Mở trong VS Code'), () => nah.openFile(p.path, file, line)));
  box.append(pre); if (foot.childNodes.length) box.append(foot);
  return box;
}
const plain = (text, lang) => highlight(text, lang).split('\n');
function patchRows(patch, lang) {
  const rows = [];
  patch.forEach((h, k) => {
    if (k) rows.push({ n: '', s: ' ', h: '<em>…</em>' });
    let a = h.oldStart, b = h.newStart;
    for (const l of h.lines) {
      const s = l[0], x = highlight(l.slice(1), lang);
      if (s === '\\') continue;
      if (s === '-') rows.push({ n: a++, s, h: x }); else if (s === '+') rows.push({ n: b++, s, h: x }); else { rows.push({ n: b++, s: ' ', h: x }); a++; }
    }
  });
  return rows;
}
// chưa có diff thật (đang xin quyền, hoặc lịch sử cũ): so hai đoạn cũ và mới, bỏ phần đầu và cuối giống nhau
function pairRows(oldS, newS, lang) {
  const a = (oldS || '').split('\n'), b = (newS || '').split('\n'); let i = 0, j = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const ctx = l => ({ s: ' ', h: highlight(l, lang) });
  return [...a.slice(Math.max(0, i - 2), i).map(ctx), ...a.slice(i, a.length - j).filter((l, k, r) => l || r.length > 1).map(l => ({ s: '-', h: highlight(l, lang) })),
    ...b.slice(i, b.length - j).filter((l, k, r) => l || r.length > 1).map(l => ({ s: '+', h: highlight(l, lang) })), ...a.slice(a.length - j, a.length - j + 2).map(ctx)];
}
const count = (rows, s) => rows.filter(r => r.s === s).length;
const lineRows = (text, lang, from) => plain(text.replace(/\n$/, ''), lang).map((h, i) => ({ n: from == null ? undefined : from + i, h }));

// ---------- mô tả công cụ ----------
const HAND = /^mcp__(chatgpt|gemini)__(send|check|list)$/, isSend = n => /^mcp__(chatgpt|gemini)__send$/.test(n), handTo = n => ({ chatgpt: 'ChatGPT', gemini: 'Gemini' })[HAND.exec(n)?.[1]];      // Claude giao việc cho bên khác (ai.js)
function toolView(p, tool, asking) {
  const i = tool.input || {}, r = tool.result, res = r?.data || {}, file = i.file_path || i.notebook_path, w = file && where(p, file), lang = langOf(file);
  const v = { verb: tool.name, main: '', sub: '' };
  const out = r ? (typeof res === 'object' && (res.stdout || res.stderr) ? [res.stdout, res.stderr].filter(Boolean).join('\n') : r.text) : '';
  switch (tool.name) {
    case 'Read': Object.assign(v, { verb: T('Đọc'), w, sub: i.offset ? T`từ dòng ${i.offset}` : res.numLines ? T`${res.numLines} dòng` : '' }); v.line = i.offset; break;
    case 'Write': {
      const rows = res.type === 'update' && res.structuredPatch?.length ? patchRows(res.structuredPatch, lang) : lineRows(i.content || '', lang, 1);
      Object.assign(v, { verb: T('Ghi'), w, add: res.type === 'update' ? count(rows, '+') : i.content ? rows.length : 0, del: count(rows, '-'), rows }); break;
    }
    case 'Edit': case 'MultiEdit': {
      const pairs = i.edits || [i];
      const rows = res.structuredPatch?.length ? patchRows(res.structuredPatch, lang) : i.new_string != null || i.edits ? pairs.flatMap(e => pairRows(e.old_string, e.new_string, lang)) : [];
      if (i.moved_to) v.sub = T`chuyển thành ${where(p, i.moved_to).rel}`;
      Object.assign(v, { verb: i.moved_to && !rows.length ? T('Chuyển') : T('Sửa'), w, add: count(rows, '+'), del: count(rows, '-'), rows, line: res.structuredPatch?.[0]?.newStart }); break;
    }
    case 'Delete': { const rows = (i.content || '').replace(/\n$/, '').split('\n').map(l => ({ s: '-', h: highlight(l, lang) })); Object.assign(v, { verb: T('Xóa'), w, del: i.content ? rows.length : 0, rows: i.content ? rows : null }); break; }
    // nhiều file trong một lần xin phép: xếp nối nhau, mỗi file một dòng tên
    case 'Patch': v.rows = (i.changes || []).flatMap(c => [{ s: ' ', h: `<b>${esc(where(p, c.file_path).rel)}</b>` }, ...(c.edits ? c.edits.flatMap(e => pairRows(e.old_string, e.new_string, langOf(c.file_path))) : (c.content || '').replace(/\n$/, '').split('\n').map(l => ({ s: '+', h: highlight(l, langOf(c.file_path)) })))]); Object.assign(v, { verb: T('Sửa'), add: count(v.rows, '+'), del: count(v.rows, '-') }); break;
    case 'Permissions': Object.assign(v, { verb: T('Xin thêm quyền'), main: i.want || '' }); break;
    case 'Confirm': Object.assign(v, { verb: i.server || 'MCP', main: i.message || '' }); break;
    case 'NotebookEdit': Object.assign(v, { verb: T('Sửa ô notebook'), w, rows: i.new_source ? lineRows(i.new_source, 'python') : null }); break;
    case 'Bash': case 'PowerShell': Object.assign(v, { verb: T('Chạy'), main: i.description || '', cmd: i.command || '', out }); break;
    case 'Grep': case 'Glob': Object.assign(v, { verb: T('Tìm'), main: i.pattern || '', mono: true, sub: [i.path && where(p, i.path).rel, res.numFiles != null && T`${res.numFiles} file`].filter(Boolean).join(', ') }); break;
    case 'WebSearch': Object.assign(v, { verb: T('Tìm trên web'), main: i.query || '' }); break;
    case 'WebFetch': Object.assign(v, { verb: T('Đọc trang'), main: i.url || '' }); break;
    case 'Task': case 'Agent': {
      const n = tool.sub?.length || 0, last = n && tool.sub[n - 1];
      Object.assign(v, { verb: 'Agent', main: i.description || i.subagent_type || '', sub: n ? T`${n} bước${r ? '' : ', ' + brief(p, last)}` : '', md: r ? r.text : '' }); break;
    }
    case 'TaskCreate': Object.assign(v, { verb: T('Thêm việc'), main: i.subject || '' }); break;
    case 'TaskUpdate': Object.assign(v, { verb: { in_progress: T('Bắt đầu việc'), completed: T('Xong việc'), deleted: T('Bỏ việc') }[i.status] || T('Cập nhật việc'), main: i.subject || i.activeForm || `#${i.taskId || ''}` }); break;
    case 'TodoWrite': Object.assign(v, { verb: T('Danh sách việc'), todos: i.todos || [] }); break;
    case 'Skill': Object.assign(v, { verb: 'Skill', main: i.skill || i.command || '' }); break;
    case 'ExitPlanMode': Object.assign(v, { verb: T('Kế hoạch'), md: i.plan || '' }); break;
    case 'EnterPlanMode': v.verb = T('Chuyển sang lên kế hoạch'); break;
    case 'AskUserQuestion': Object.assign(v, { verb: T('Hỏi bạn'), md: (i.questions || []).map(q => `**${q.question}**${tool.answers?.[q.question] ? '\n' + tool.answers[q.question] : ''}`).join('\n\n') }); break;
    // những công cụ mang nội dung cho bạn đọc: luôn hiện, không gấp vào "công cụ khác"
    case 'ReportFindings': Object.assign(v, { verb: T('Kết quả review'), main: i.findings ? (i.findings.length ? T`${i.findings.length} điểm` : T('Không thấy lỗi nào')) : '', md: (i.findings || []).map(findingMd).join('\n') }); break;
    case 'Artifact': {
      if (i.action && i.action !== 'publish') { Object.assign(v, { verb: 'Artifact', main: ARTIFACT[i.action] || i.action, res: out }); break; }
      const url = /^https:\/\//.test(res.url) ? res.url : /https:\/\/claude\.ai\/\S+?(?=[)\s.,]*(?:\s|$))/.exec(r?.text || '')?.[0];
      Object.assign(v, { verb: res.updated ? T('Cập nhật trang') : T('Đăng trang'), main: res.title || i.title || (file && w.base) || '', md: url ? `[${url}](${url})` : '' }); break;
    }
    case 'PushNotification': Object.assign(v, { verb: T('Báo cho bạn'), main: i.message || '' }); break;
    case 'ProposeSkills': case 'propose_skills': Object.assign(v, { verb: T('Đề xuất skill'), md: (i.proposals || []).map(s => `**${s.name}** (${s.kind === 'improvement' ? T('sửa skill đang có') : T('skill mới')}): ${s.description || ''}`).join('\n\n') }); break;
    case 'ProposeGoal': Object.assign(v, { verb: T('Đề xuất mục tiêu'), md: i.condition || '' }); break;
    case 'ScheduleWakeup': Object.assign(v, i.stop ? { verb: T('Dừng vòng lặp'), main: i.reason || '' } : { verb: T('Hẹn chạy lại'), main: i.reason || '', sub: hhmm(res.scheduledFor) }); break;
    case 'CronCreate': Object.assign(v, { verb: T('Đặt lịch'), main: (i.prompt || '').split('\n')[0].slice(0, 160), sub: [res.humanSchedule || i.cron, res.nextFireAt && T`lần tới ${hhmm(res.nextFireAt)}`].filter(Boolean).join(', ') }); break;
    case 'CronDelete': Object.assign(v, { verb: T('Bỏ lịch'), main: i.id || '' }); break;
    case 'CronList': Object.assign(v, { verb: T('Xem các lịch đã đặt'), res: out }); break;
    case 'RemoteTrigger': Object.assign(v, { verb: T('Tác vụ hẹn giờ trên claude.ai'), main: { list: T('xem danh sách'), get: T('xem'), create: T('tạo mới'), update: T('sửa'), run: T('chạy ngay'), list_runs: T('xem các lần chạy'), get_run_log: T('xem nhật ký') }[i.action] || i.action || '', res: out }); break;
    case 'Monitor': Object.assign(v, { verb: T('Theo dõi'), main: i.description || '', cmd: i.command || i.ws?.url || '', out }); break;
    case 'Workflow': Object.assign(v, { verb: 'Workflow', main: res.workflowName || i.name || /name:\s*['"`]([^'"`]+)/.exec(i.script || '')?.[1] || '', sub: res.summary || '', rows: i.script ? lineRows(i.script, 'javascript') : null, quiet: true }); break;
    case 'TaskStop': case 'KillShell': case 'KillBash': Object.assign(v, { verb: T('Dừng việc chạy nền'), main: res.command || i.task_id || i.shell_id || '' }); break;
    case 'TaskOutput': case 'BashOutput': case 'AgentOutputTool': Object.assign(v, { verb: T('Xem kết quả chạy nền'), res: out }); break;
    case 'TaskList': Object.assign(v, { verb: T('Xem danh sách việc'), todos: Array.isArray(res.tasks) ? res.tasks.map(d => ({ status: d.status, content: d.subject })) : null, res: Array.isArray(res.tasks) ? '' : out, quiet: true }); break;
    case 'TaskGet': Object.assign(v, { verb: T('Xem việc'), main: res.task?.subject || `#${i.taskId || ''}` }); break;
    case 'SendMessage': Object.assign(v, { verb: T('Nhắn agent'), main: [i.to || i.recipient, i.summary].filter(Boolean).join(': '), md: typeof i.message === 'string' ? i.message : i.content || '', quiet: true }); break;
    case 'ListAgents': case 'ListPeers': Object.assign(v, { verb: T('Xem các agent'), res: out }); break;
    case 'EnterWorktree': Object.assign(v, { verb: T('Vào worktree'), main: i.name || i.path || res.worktreePath || '', sub: res.worktreeBranch || '' }); break;
    case 'ExitWorktree': Object.assign(v, { verb: T('Rời worktree'), sub: i.action === 'remove' ? T('xóa bản làm việc này') : T('giữ lại trên máy') }); break;
    case 'ToolSearch': Object.assign(v, { verb: T('Tìm công cụ'), main: (i.query || '').replace(/^select:/, '').replace(/,/g, ', ') }); break;
    case 'ListMcpResourcesTool': case 'ReadMcpResourceTool': case 'ReadMcpResourceDirTool': Object.assign(v, { verb: T('Xem tài liệu MCP'), main: i.uri || i.server || '', res: out }); break;
    case 'RefreshMcpTools': case 'WaitForMcpServers': Object.assign(v, { verb: T('Nạp lại công cụ MCP'), main: i.server || '' }); break;
    case 'ReadNotifications': Object.assign(v, { verb: T('Đọc thông báo'), res: out }); break;
    case 'Projects': Object.assign(v, { verb: T('Project trên claude.ai'), main: i.path || i.query || '', res: out }); break;
    case 'LSP': Object.assign(v, { verb: T('Tra mã nguồn'), main: [i.operation, i.query || i.symbol].filter(Boolean).join(' '), sub: i.filePath ? where(p, i.filePath).rel : '', res: out }); break;
    case 'SendUserFile': Object.assign(v, { verb: T('Gửi bạn'), main: i.caption || '', sent: sentFiles(i) }); break;
    case 'SendUserMessage': Object.assign(v, { verb: T('Nhắn bạn'), md: i.message || '', sent: sentFiles(i) }); break;
    case 'mcp__chatgpt__send': case 'mcp__gemini__send': {
      const g = r && handSaid(r.text, p), q = handTab(tool.t, tool.to || i.session || g?.sid), n = handTo(tool.name);
      Object.assign(v, { verb: i.session ? T`Nhắn ${n}` : T`Giao ${n}`, main: i.title || (asking ? '' : (i.message || '').split('\n')[0].slice(0, 160)), md: asking ? i.message : g?.sid ? g.md : '', quiet: true, sub: g ? handWord(g) : q?.status === 'need' ? T('đang chờ bạn ở tab đó') : q?.working ? q.line : '' }); break;
    }
    case 'mcp__chatgpt__check': case 'mcp__gemini__check': Object.assign(v, { verb: T`Xem ${handTo(tool.name)} làm tới đâu`, main: handTab(tool.t, i.session)?.title || '', md: r ? handSaid(r.text, p).md : '', quiet: true }); break;
    case 'mcp__chatgpt__list': case 'mcp__gemini__list': Object.assign(v, { verb: T`Xem các phiên ${handTo(tool.name)}`, res: out }); break;
    default: {
      const m = /^mcp__(.+?)__(.+)$/.exec(tool.name);
      if (m) v.verb = `${m[1].replace(/_/g, ' ')}: ${m[2].replace(/_/g, ' ')}`;
      const first = Object.values(i).find(x => typeof x === 'string'); v.main = first ? first.split('\n')[0].slice(0, 160) : '';
      v.res = out;                                    // công cụ MCP và công cụ chưa biết: bấm mở ra là đọc được kết quả
      if (asking || r?.error) v.rows = lineRows(JSON.stringify(i, null, 2), 'json');
    }
  }
  if (r?.error && !tool.denied && v.out === undefined) v.out = r.text;
  if (r?.error || !v.res) v.res = undefined; else { v.quiet = true; v.shots = /\[ảnh\]/.test(v.res); }
  return v;
}
function brief(p, tool) {
  if (!tool) return '';
  const v = toolView(p, tool); return `${v.verb} ${v.w ? v.w.base : v.main || (v.cmd || '').split('\n')[0]}`.trim();
}
const strip = s => (s || '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/<\/?tool_use_error>/g, '').replace(/\r(?!\n)/g, '\n').trimEnd();
const ARTIFACT = { list: T('xem danh sách'), read: T('đọc'), list_types: T('xem các loại'), watch: T('theo dõi'), unwatch: T('thôi theo dõi'), status: T('xem tình trạng'), upload_asset: T('tải file lên'), list_assets: T('xem file'), read_asset: T('đọc file'), delete_asset: T('xóa file'), pin: T('ghim'), unpin: T('bỏ ghim') };
const hhmm = ms => ms ? new Date(ms).toLocaleTimeString(LOC.time, { hour: '2-digit', minute: '2-digit' }) : '';
function findingMd(f) {
  const tag = [{ important: T('quan trọng'), pre_existing: T('có từ trước'), nit: T('nhỏ') }[f.severity], { fixed: T('đã sửa lỗi'), skipped: T('bỏ qua'), no_change_needed: T('không cần sửa') }[f.outcome], f.verdict === 'PLAUSIBLE' && T('chưa chắc')].filter(Boolean).join(', ');
  return `1. ${f.summary || f.short_summary || ''}${tag ? ` *(${tag})*` : ''}  \n   \`${f.file}${f.line ? ':' + f.line : ''}\`${f.failure_scenario ? `  \n   ${f.failure_scenario.replace(/\n+/g, ' ')}` : ''}`;
}
function toolBody(p, v, clip, tool) {
  const parts = [];
  if (v.cmd === '' && !v.out) return parts;            // Claude còn đang viết lệnh, chưa có gì để hiện
  if (v.cmd != null) {
    const box = codeBox(lineRows(v.cmd, 'bash'), { clip: 8, wrap: true }); box.classList.add('cmd');
    const o = strip(v.out); if (o) { const ob = codeBox(o.split('\n').map(l => ({ h: esc(l) })), { clip: 5, wrap: true }); ob.classList.add('out'); box.append(ob); }
    parts.push(box);
  } else if (v.rows?.length) parts.push(codeBox(v.rows, { clip, file: v.w && v.file !== false ? v.path : null, p, line: v.line }));
  if (v.cmd == null && v.out) { const o = strip(v.out); if (o) { const ob = codeBox(o.split('\n').map(l => ({ h: esc(l) })), { clip: 5, wrap: true }); ob.classList.add('out'); parts.push(ob); } }
  if (v.res) { const o = strip(v.res).replace(/^\[ảnh\]\n?/gm, '').trim(); if (o) { const ob = codeBox(o.split('\n').map(l => ({ h: esc(l) })), { clip: 12, wrap: true }); ob.classList.add('out'); parts.push(ob); } if (v.shots && tool?.t) parts.push(shotBox(tool)); }
  if (v.todos) { const u = el('ul', 'todos'); for (const d of v.todos) u.append(el('li', d.status, d.content)); parts.push(u); }
  if (v.md) { const d = el('div', 'md small'); md(d, v.md); parts.push(d); }
  if (v.sent?.length && v.out === undefined) parts.push(sentBox(p, v.sent));      // có v.out là gửi lỗi
  return parts;
}
// ảnh công cụ MCP trả về (chụp trang web chẳng hạn): không giữ trong RAM, mở ra mới đọc lại từ file phiên
function shotBox(tool) {
  const box = el('div', 'sent'), t = tool.t, say = s => box.replaceChildren(el('span', 'dim', s)); if (!tool.open) return box; say(T('Đang lấy ảnh…'));
  nah.chatPics(t.sid, byId(t.pid).path, tool.id).then(l => {
    if (!l.length) return say(T('Không đọc lại được ảnh này.'));
    box.replaceChildren(...l.map(x => { const h = el('span', 'shold'), m = el('img'); m.alt = T('Ảnh công cụ trả về'); m.src = `data:${x.type};base64,${x.data}`; m.onclick = () => h.classList.toggle('big'); h.append(m); return h; }));
  });
  return box;
}
// file Claude gửi cho bạn: ảnh và video hiện luôn, loại khác là nút bấm để xem
const sentFiles = i => [i.files ?? i.attachments ?? []].flat().map(f => typeof f === 'string' ? f : f?.path || f?.file_path).filter(Boolean);
function sentBox(p, files) {
  const box = el('div', 'sent' + (files.length === 1 ? ' one' : ''));
  for (const f of files) {
    const name = f.split(/[\\/]/).pop(), chip = note => { const b = btn('file', name, e => openAt(p, f, 0, e), f); b.dataset.f = f; const s = el('span', 'sfile'); s.append(b, ...(note ? [el('span', 'dim', note)] : [])); return s; };
    if (!MEDIA.test(f)) { box.append(chip()); continue; }
    const hold = el('span', 'shold'); hold.title = name; box.append(hold);
    nah.view(p.path, f).then(r => {
      if (!r.url) return hold.replaceWith(chip(T('không còn file này')));
      const m = el(r.kind === 'video' ? 'video' : 'img'); m.onerror = () => hold.replaceWith(chip());
      if (r.kind === 'video') { m.controls = true; m.preload = 'metadata'; } else { m.alt = name; m.onclick = e => openAt(p, f, 0, e); }
      m.src = r.url; hold.replaceChildren(m);
    });
  }
  return box;
}
function drawTool(t, tool) {
  const p = byId(t.pid), v = toolView(p, tool); v.path = tool.input?.file_path || tool.input?.notebook_path;
  const s = tool.step, r = tool.result;
  s.className = 'step tool ' + (tool.denied ? 'skip' : r ? (r.error ? 'bad' : 'ok') : t.working || !tool.old ? 'on' : 'skip');
  if (s.cold) return;                                 // xa màn hình: lazy.js sẽ gọi lại khi cuộn tới
  const head = el('div', 'thead'); head.append(el('span', 'verb', v.verb));
  if (v.w) {
    const fb = btn('file', v.w.base, e => { e.stopPropagation(); openAt(p, v.path, v.line, e); }, T`Xem ${v.w.rel} (Ctrl+bấm: mở trong VS Code)`); fb.dataset.f = v.path;
    head.append(fb); if (v.w.dir) head.append(el('span', 'dim', v.w.dir)); }
  else if (v.main) head.append(el('span', v.mono ? 'main mono' : 'main', v.main));
  if (v.sub) head.append(el('span', 'dim', v.sub));
  if (tool.denied) head.append(el('span', 'dim', T('đã từ chối')));
  if (isSend(tool.name) && !tool.denied) { const sid = r ? handSaid(r.text, p).sid : tool.to || tool.input?.session; if (sid) head.append(handOpen(t, sid)); }
  head.append(el('span', 'grow'));
  if (v.add) head.append(el('span', 'plus', `+${v.add}`)); if (v.del) head.append(el('span', 'minus', `−${v.del}`));
  const body = tool.asking || (tool.denied && v.cmd == null) ? [] : toolBody(p, v, 6, tool);
  const long = ['Agent', T('Kế hoạch'), 'Skill'].includes(v.verb);
  if (body.length) {
    if (tool.open == null) tool.open = !(long && v.verb === 'Agent') && !v.quiet;
    const c = btn('icon chev' + (tool.open ? ' open' : ''), null, () => { tool.open = !tool.open; drawTool(t, tool); }, tool.open ? T('Thu gọn') : T('Mở ra')); c.append(svg('down')); head.append(c);
  }
  const b = s.lastChild; b.replaceChildren(head, ...(tool.open ? body : []));
}

// ================= tab chat =================
const BOOT = Date.now().toString(36);      // tiến trình nền có thể còn giữ phiên của lần mở trước, nên mã tab không được trùng
function newChat(p, o = {}, quiet) {
  const host = el('div', 'host chat');
  const t = { id: `c${nextId++}-${BOOT}`, kind: 'chat', pid: p.id, host, status: 'idle', line: '', name: T('Phiên mới'), used: false,
    ai: o.ai || aiOf(o.sid || o.fork?.sid), sid: o.sid || null, title: o.title || '', custom: o.custom || '', model: o.model || 'default', mode: o.mode || newMode, effort: o.effort || '', hold: o.hold || null,
    fork: o.fork || null, trail: [], tools: new Map(), agents: new Map(), cmds: new Map(), blocks: new Map(), asks: [], images: [], files: [], sent: new Set(), working: false, activity: '', alive: aliveSids.delete(o.sid) };
  if (kin(t)) t.ultraOk = false;
  buildChat(t, p);
  terms.set(t.id, t); p.terms.push(t);
  if (!quiet) { p.cur = p.terms.length - 1; render(); focusActive(); save(); }
  return t;
}
function buildChat(t, p) {
  t.log = el('div', 'log'); t.col = el('div', 'col'); t.log.append(t.col);
  t.busy = el('div', 'step busy'); t.busy.append(el('i', 'dot'), el('div', 'sbody')); t.busy.hidden = true;
  t.col.append(t.busy);
  t.log.addEventListener('scroll', () => { t.stick = t.log.scrollHeight - t.log.scrollTop - t.log.clientHeight < 60; if (t.older && !t.older.failed && !t.stick && t.log.scrollTop < 400) loadOlder(t); }); t.stick = true;
  new ResizeObserver(() => scroll(t)).observe(t.log);

  const dock = el('div', 'dock');
  t.ask = el('div', 'ask'); t.ask.hidden = true; t.ask.tabIndex = -1;
  t.ac = el('div', 'ac'); t.ac.hidden = true;
  t.box = el('div', 'box'); t.thumbs = el('div', 'thumbs'); t.thumbs.hidden = true;
  const ta = t.ta = el('textarea'); ta.rows = 1; ta.setAttribute('aria-label', T`Tin nhắn cho ${who(t)}`);
  const bar = el('div', 'bar');
  t.bModel = btn('pill', '', () => modelMenu(t)); t.bMode = btn('pill mode', '', () => modeMenu(t));
  t.bSend = btn('send', null, () => t.working && !hasDraft(t) ? stopChat(t) : submit(t));
  t.bRemote = btn('rc', null, () => remoteMenu(t)); t.bRemote.append(svg('remote'), el('span', '', 'Remote Control')); t.bRemote.hidden = kin(t);
  t.ctx = btn('icon ctx', null, () => ctxMenu(t)); t.ctx.innerHTML = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.6"/><circle class="v" cx="8" cy="8" r="5.6" pathLength="100"/></svg>';
  t.bMap = btn('mapb', null, () => toggleMap(t), T('Hoạt động của phiên này: RAM, CPU, agent và file (Ctrl+Shift+A)')); t.bMap.append(el('i'), el('span'));
  t.chips = el('div', 'chips2'); t.cache = el('span', 'cache'); t.cache.append(svg('clock'), el('span'));
  const plus = btn('icon', null, async () => attach(t, await nah.chatPickFiles(p.path)), T('Đính kèm file hoặc ảnh')); plus.append(svg('plus'));
  const slash = t.bSlash = btn('icon', null, () => t.pal && !t.pal.hidden ? closePal(t, true) : openPal(t, false), T('Bảng lệnh')); slash.append(svg('slash')); slash.onmousedown = e => e.preventDefault();
  bar.append(plus, slash, t.ctx, t.bRemote, t.bMap, t.bModel, effortBar(t), t.bUltra, t.chips, el('span', 'grow'), t.cache, t.bMode, t.bSend);
  // câu Claude đoán bạn sắp nhắn: chữ mờ trong ô trống, Tab để lấy
  t.ghost = el('div', 'ghosttext'); t.ghost.hidden = true; const tab = btn('gtab', 'Tab', () => takeHint(t), T('Dùng gợi ý này')); tab.tabIndex = -1; tab.onmousedown = e => e.preventDefault(); t.ghost.append(el('span'), tab);
  const field = el('div', 'field'); field.append(ta, t.ghost);
  t.box.append(t.thumbs, field, bar); const fit = new ResizeObserver(() => fitBar(bar)); for (const x of [t.box, ...bar.children]) fit.observe(x);
  t.box.addEventListener('mousedown', e => { if (e.target === t.box || e.target === bar) { e.preventDefault(); ta.focus(); } });
  const din = el('div', 'din'); din.append(t.ac, t.ask, t.box); dock.append(din); const main = el('div', 'cmain'); main.append(t.log, dock); t.host.append(main);

  ta.addEventListener('input', () => { suggest(t); footer(t); });
  ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) t.ac.hidden = true; }, 150));
  ta.addEventListener('paste', e => {
    const files = [...e.clipboardData.items].filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile());
    if (files.length) { e.preventDefault(); files.forEach(f => addImage(t, f)); }
  });
  ta.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (t.pal && !t.pal.hidden && t.pal.typed && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab', 'Escape'].includes(e.key) && !e.shiftKey && !e.ctrlKey) { palKey(t, e); if (e.defaultPrevented) return e.stopPropagation(); }
    if (!t.ac.hidden && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key) && !e.shiftKey) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') t.ac.hidden = true;
      else if (e.key.startsWith('Arrow')) moveAc(t, e.key === 'ArrowDown' ? 1 : -1);
      else t.acPick(t.acIdx);
      return;
    }
    if (!t.ghost.hidden && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && ['Tab', 'ArrowRight', 'Escape'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { t.hint = ''; footer(t); } else takeHint(t); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); submit(t); }
    else if (e.key === 'Tab' && e.shiftKey && !e.ctrlKey) { e.preventDefault(); const k = MODES.findIndex(m => m[0] === t.mode); setMode(t, MODES[(k + 1) % MODES.length][0]); }
    else if (e.key === 'ArrowUp' && !ta.value && t.last) { e.preventDefault(); ta.value = t.last; footer(t); }
  });
  t.host.addEventListener('click', e => {
    const file = e.target.closest('code[data-f],span[data-f]'); if (file && !getSelection().toString()) return openAt(byId(t.pid), file.dataset.f, file.dataset.line, e);
    const own = e.target.closest('.me img'); if (own) return own.classList.toggle('big');
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    const h = a.getAttribute('href') || '';
    if (/^https?:/i.test(h)) return openLink(byId(t.pid), h, e);
    const f = hrefFile(h); if (f) openAt(byId(t.pid), f.file, f.line, e);
  });
  t.host.addEventListener('contextmenu', e => { const h = e.target.closest('a')?.getAttribute('href'); if (/^https?:/i.test(h || '')) { e.preventDefault(); openLink(byId(t.pid), h, e, true); } });
  t.focus = () => { if (!t.ask.hidden) t.ask.focus(); else ta.focus(); };
  const d = drafts[draftKey(t)]; if (d && ![...terms.values()].some(x => x.dkey === draftKey(t))) { ta.value = d.text || ''; t.files = d.files || []; if (t.files.length) drawThumbs(t); }
  footer(t);
}
function fitBar(bar) {
  if (!bar.clientWidth) return; bar.className = 'bar';
  for (let n = 1; n <= 9 && bar.scrollWidth > bar.clientWidth; n++) bar.classList.add('n' + n);
}
// tin đang gõ dở được giữ lại qua các lần tắt app; phiên chưa gửi tin nào thì tính theo project
let drafts = {}, draftTimer = 0;
const draftKey = t => t.sid || 'moi ' + byId(t.pid)?.path;
function keepDraft(t) {
  const key = draftKey(t), now = t.ta.value.trim() || t.files.length ? { text: t.ta.value, ...(t.files.length ? { files: t.files } : {}) } : null;
  if (t.dkey === undefined) { t.dkey = key; t.dsaved = JSON.stringify(now); return; }
  if (t.dkey === key && t.dsaved === JSON.stringify(now)) return;
  if (t.dkey !== key) delete drafts[t.dkey]; t.dkey = key; t.dsaved = JSON.stringify(now); if (now) drafts[key] = now; else delete drafts[key];
  clearTimeout(draftTimer); draftTimer = setTimeout(() => nah.save({ drafts }), 400);
}
addEventListener('beforeunload', () => nah.save({ drafts }));
const hasDraft = t => !!(t.ta.value.trim() || t.images.length || t.files.length);
function scroll(t, force) { if (force) t.stick = true; if (t.stick && !t.quiet) t.log.scrollTop = t.log.scrollHeight; }
function put(t, node) {
  leaveEmpty(t);
  if (!/ (tool|think)\b/.test(' ' + node.className)) fold(t);
  t.col.insertBefore(node, t.busy); scroll(t); return node;
}
// Các bước đọc, tìm, chạy lệnh liền nhau được gộp thành một dòng khi đã xong. Sửa file thì luôn để riêng.
const LOUD = new Set(['Edit', 'MultiEdit', 'Write', 'Delete', 'NotebookEdit', 'ExitPlanMode', 'AskUserQuestion', 'Task', 'Agent', 'TodoWrite', 'SendUserFile', 'SendUserMessage', 'ReportFindings', 'Artifact', 'PushNotification', 'ProposeSkills', 'propose_skills', 'ProposeGoal', 'mcp__chatgpt__send', 'mcp__gemini__send']);
function fold(t) {
  const run = t.run || []; t.run = [];
  const tools = run.filter(x => t.col.contains(x.step)); if (tools.length < 2) return;
  const n = {}, bad = tools.filter(x => x.result?.error && !x.denied).length, no = tools.filter(x => x.denied).length;
  for (const x of tools) { const k = { Read: 'read', Bash: 'run', PowerShell: 'run', Grep: 'find', Glob: 'find', WebSearch: 'web', WebFetch: 'web', TaskCreate: 'plan', TaskUpdate: 'plan', TaskList: 'plan', TaskGet: 'plan' }[x.name] || 'other'; n[k] = (n[k] || 0) + 1; }
  const text = [n.read && T`đọc ${n.read} file`, n.find && T`tìm ${n.find} lần`, n.run && T`chạy ${n.run} lệnh`, n.web && T`tra web ${n.web} lần`, n.plan && T('cập nhật danh sách việc'), n.other && T`dùng ${n.other} công cụ khác`].filter(Boolean).join(', ');
  const f = el('div', 'step fold ' + (bad ? 'bad' : 'ok')), body = el('div', 'fbody'), first = tools[0].step, last = tools.at(-1).step;
  const b = btn('foldb', null, () => { f.classList.toggle('open'); b.setAttribute('aria-expanded', f.classList.contains('open')); }); b.setAttribute('aria-expanded', false);
  b.append(el('span', '', text[0].toUpperCase() + text.slice(1)), ...(bad ? [el('span', 'minus', T`${bad} lỗi`)] : []), ...(no ? [el('span', 'dim', T`${no} bị từ chối`)] : []), svg('down'));
  f.append(el('i', 'dot'), el('div', 'sbody')); f.lastChild.append(b, body); first.before(f);
  for (let x = f.nextSibling; x;) { const nx = x.nextSibling, end = x === last; body.append(x); if (end) break; x = nx; }
}
function step(t, cls) { const s = el('div', 'step ' + cls); s.append(el('i', 'dot'), el('div', 'sbody')); return put(t, s); }
function note(t, text, cls = '') { return put(t, el('div', 'note ' + cls, text)); }
function card(t, text, ...btns) { const c = el('div', 'card'); c.append(el('p', '', text)); if (btns.length) { const r = el('div', 'crow'); r.append(...btns); c.append(r); } return put(t, c); }

function footer(t) {
  keepDraft(t);
  t.bModel.replaceChildren(document.createTextNode(modelName(t.model, t)));
  t.bModel.title = T('Đổi model'); drawEffort(t);
  const m = MODES.find(x => x[0] === t.mode) || [t.mode, t.mode, ''];
  t.bMode.replaceChildren(svg(MODE_ICON[t.mode] || MODE_ICON.default), el('span', '', m[1])); t.bMode.title = modeSay(t, m[0], m[2]) + T('\nShift+Tab để đổi'); t.bMode.dataset.m = t.mode;
  const stop = t.working && !hasDraft(t);
  t.bSend.replaceChildren(svg(stop ? 'stop' : 'up')); t.bSend.disabled = !stop && !hasDraft(t);
  t.bSend.title = stop ? T('Dừng') : t.working ? T('Xếp hàng') : T('Gửi (Enter)'); t.bSend.setAttribute('aria-label', t.bSend.title);
  t.bSend.classList.toggle('stop', stop); t.box.classList.toggle('working', t.working);
  const hint = hintsOn && !t.working && !t.asks.length && !t.ta.value && t.hint || ''; t.ghost.hidden = !hint; t.ghost.firstChild.textContent = t.ghost.title = hint;
  t.ta.placeholder = hint ? '' : t.working ? T('Xếp thêm tin nhắn…') : T`Nhắn cho ${who(t)}    @ nhắc file, / mở lệnh`;
  const pct = t.window && t.used0 ? Math.round(100 * t.used0 / t.window) : 0;
  t.ctx.style.setProperty('--p', Math.min(pct, 100)); t.ctx.classList.toggle('high', pct >= 80); t.ctx.title = t.window && t.used0 ? T`Ngữ cảnh đã dùng ${Math.min(pct, 100)}%` : T('Ngữ cảnh còn trống'); t.ctx.setAttribute('aria-label', t.ctx.title);
  cacheText(t); drawMapButton(t);
  const rc = t.rc?.state || 'off'; t.bRemote.dataset.s = rc;
  t.bRemote.title = { connected: T('Remote Control đang bật'), connecting: T('Đang bật Remote Control'), failed: T('Chưa bật được Remote Control'), off: T('Remote Control đang tắt') }[rc]; t.bRemote.setAttribute('aria-label', t.bRemote.title);
}

const MODE_ICON = { default: 'shield', acceptEdits: 'pen', plan: 'list', auto: 'sparkles' };
function ctxMenu(t) {
  const pct = t.window && t.used0 ? Math.round(100 * t.used0 / t.window) : 0;
  openMenu(t.ctx, [{ title: pct || t.used0 ? T`Ngữ cảnh đã dùng ${pct}%` : T('Ngữ cảnh còn trống'), sub: t.used0 && t.window ? T`${fmtTok(t.used0)} trong ${fmtTok(t.window)}. Khi gần đầy, ${who(t)} tự nén.` : '' }, [T('Nén hội thoại ngay'), () => submit(t, '/compact')], [T('Xóa ngữ cảnh'), () => submit(t, '/clear')]]);
}
// prompt cache: còn hạn thì lượt kế tiếp nhanh và đỡ tốn hơn
function cacheText(t) {
  const left = t.cacheAt ? t.cacheAt + t.cacheTtl * 1000 - Date.now() : 0; t.cache.hidden = !t.cacheAt; if (!t.cacheAt) return;
  t.cache.lastChild.textContent = left > 0 ? (left > 60000 ? T`${Math.round(left / 60000)} phút` : T('dưới 1 phút')) : T('hết cache'); t.cache.classList.toggle('gone', left <= 0);
  t.cache.title = left > 0 ? T('Prompt cache còn hạn. Nhắn tiếp trong thời gian này thì nhanh và đỡ tốn usage hơn.') : T('Prompt cache đã hết hạn. Lượt trả lời kế tiếp có thể chậm và tốn usage hơn.');
}
function sawCache(t, u) {
  const c = u.cache_creation || {}; if (!(u.cache_read_input_tokens || u.cache_creation_input_tokens)) return;
  t.cacheTtl = c.ephemeral_1h_input_tokens ? 3600 : c.ephemeral_5m_input_tokens ? 300 : t.cacheTtl || 300; t.cacheAt = Date.now(); cacheText(t);
}
setInterval(() => { for (const t of terms.values()) if (t.kind === 'chat' && t.cacheAt) cacheText(t); }, 15000);

// ---------- mở phiên ----------
async function openChat(t) {
  if (t.opened) return; t.opened = true;
  const id = t.id; if (t.sid || t.fork) await loadHistory(t); else if (!t.take) emptyView(t); if (t.id !== id) return; t.shown = true;      // mã đổi: vừa bị giải phóng RAM (rest.js)
  if (t.hold) drawHold(t);
  start_(t);
}
// Phiên mới: ô nhập nằm giữa khung, trên là tên project, dưới là các phiên gần đây. Có tin nhắn đầu tiên thì về bố cục thường.
function emptyView(t) {
  const p = byId(t.pid), main = t.host.firstChild; t.empty = startHead(p); t.col.prepend(t.empty);
  t.below = el('div', 'below'); t.below.append(recents(p, t)); main.append(t.below); main.classList.add('fresh');
}
function leaveEmpty(t) {
  if (!t.empty) return; const main = t.host.firstChild, dock = t.box.closest('.dock'), y = dock.getBoundingClientRect().top;
  t.empty.remove(); t.below.remove(); t.empty = t.below = null; main.classList.remove('fresh');
  const d = y - dock.getBoundingClientRect().top; if (d && !matchMedia('(prefers-reduced-motion:reduce)').matches) dock.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function startHead(p) {
  const e = el('div', 'hello'), sub = el('p'); if (p.wsl) sub.append(el('span', 'tag wsl', 'WSL'));
  if (p.loose) sub.append(T('Không gắn với project nào')); else { if (p.branch) sub.append(el('span', '', p.branch)); const w = el('span', 'where', p.wsl ? p.root : p.path); w.title = w.textContent; sub.append(w); }
  e.append(el('h2', '', p.name), sub); return e;
}
// danh sách phiên gần đây; blank: tab trống đang đứng, để phiên cũ mở thế vào đó
function recents(p, blank) {
  const e = el('div', 'starts'); e.hidden = true;
  nah.chatSessions(p.path).then(all => {
    const list = all.filter(s => !p.terms.some(q => q.sid === s.sid)).slice(0, 5); if (!list.length) return;
    const h = el('div', 'shead'); h.append(el('span', '', T('Phiên gần đây'))); if (all.length > list.length) h.append(btn('', T('Xem tất cả'), () => historyMenu(p, h)));
    e.append(h); for (const s of list) { const b = btn('recent', '', () => resume(p, s, blank)); b.title = s.title; b.append(...(s.ai ? [aiTag(s.ai)] : []), el('span', '', s.title), el('span', 'dim', ago(s.time))); e.append(b); } e.hidden = false;
  }); return e;
}
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? T('vừa xong') : m < 60 ? T`${m} phút trước` : m < 1440 ? T`${Math.round(m / 60)} giờ trước` : m < 43200 ? T`${Math.round(m / 1440)} ngày trước` : new Date(ms).toLocaleDateString(LOC.time);
}
// mở phiên cũ: dùng lại tab trống đang đứng, nếu có
function resume(p, s, blank) {
  const open = p.terms.find(q => q.sid === s.sid);
  if (open) { p.cur = p.terms.indexOf(open); render(); return focusActive(); }
  const at = blank && !blank.sid && !blank.last ? p.terms.indexOf(blank) : -1;
  if (at >= 0) { dispose(blank); p.terms.splice(at, 1); }
  const t = newChat(p, { sid: s.sid, title: s.title }, true);
  if (at >= 0) { p.terms.pop(); p.terms.splice(at, 0, t); }
  p.cur = p.terms.indexOf(t); save(); render(); focusActive();
}
// Phiên cũ. Mở ra là các phiên gần đây; gõ thì tìm theo tên trong mọi phiên của project, không cần dấu.
const finds = new Map();
nah.onChatFound((key, r) => finds.get(key)?.(r));
// tới đúng tin tìm thấy: phiên dài thì tải dần phần cũ hơn cho tới khi gặp, rồi tô chữ đang tìm một lúc
async function jumpTo(sid, uuid, words) {
  const t = [...terms.values()].find(t => t.sid === sid); if (!t) return; for (let i = 0; i < 400 && !t.shown; i++) await new Promise(r => setTimeout(r, 50));
  const find = () => t.col.querySelector(`.step[data-uuid="${uuid}"],.me[data-u="${uuid}"]`); while (!find() && await loadOlder(t)); const s = find(); if (!s) return toast(T('Tin này không còn trong hội thoại, có thể bạn đã quay lại trước nó.'));
  t.stick = false; bring(s); requestAnimationFrame(() => glow(s, words));
}
function glow(s, words) {
  if (!window.Highlight) return; const list = words.trim().split(/\s+/).filter(Boolean).map(w => /[^\x00-\x7f]/.test(w) ? [w.toLowerCase(), x => x.toLowerCase()] : [plainVi(w), plainVi]), out = [], walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) { const v = n.data.normalize('NFC'); if (v.length !== n.data.length) continue; for (const [w, f] of list) { const h = f(v); if (h.length !== v.length) continue; for (let i = -1; (i = h.indexOf(w, i + 1)) >= 0;) if (!i || !/[\p{L}\p{N}]/u.test(v[i - 1])) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + w.length); out.push(r); } } }
  CSS.highlights.set('tim', new Highlight(...out)); clearTimeout(glow.off); glow.off = setTimeout(() => CSS.highlights.delete('tim'), 6000);
}
async function historyMenu(p, anchor) {
  anchor = document.querySelector('.hist') || anchor;      // mở từ đâu cũng hiện dưới nút đồng hồ
  const recent = await nah.chatSessions(p.path), cur = curTerm(p), m = $('#menu');
  if (!recent.length) return openMenu(anchor, [{ title: T('Project này chưa có phiên nào') }]);
  const q = el('input', 'hq'), box = el('div', 'hl'); let all = null, loading = false, found = new Map(), digging = false, key = '', timer = 0;
  q.placeholder = T('Tìm trong các phiên cũ…'); q.setAttribute('aria-label', T('Tìm phiên cũ theo tên hoặc nội dung')); q.spellcheck = false;
  const go = (s, then) => { closeMenu(); resume(p, s, cur?.kind === 'chat' ? cur : null); then?.(); };
  const row = (cls, title, fn) => { const b = el('button', cls); b.setAttribute('role', 'menuitem'); b.title = title; b.onclick = fn; return b; };
  const draw = keep => {
    const words = plainVi(q.value).split(/\s+/).filter(Boolean), good = [], rest = [], list = all || recent, at = document.activeElement;
    if (words.length) for (const s of list) { const n = ' ' + plainVi(s.title).replace(/[^\p{L}\p{N}]+/gu, ' '), raw = plainVi(s.title); if (words.every(w => n.includes(' ' + w))) good.push(s); else if (words.every(w => raw.includes(w))) rest.push(s); }
    const hit = words.length ? [...good, ...rest] : recent.slice(0, 40);      // khớp từ đầu chữ thì đứng trước: gõ "anh" ra "ảnh" trước "thanh"
    const rows = hit.slice(0, 100).map(s => { const b = row('mi', s.title, () => go(s)); b.append(...(s.ai ? [aiTag(s.ai)] : []), el('span', '', s.title), el('span', 'dim', ago(s.time))); return b; });
    // trong nội dung: mỗi phiên một dòng tên, dưới là những chỗ khớp; bấm vào là tới đúng tin đó
    const deep = [...found.values()].map(f => ({ ...f, s: list.find(s => s.sid === f.sid) })).filter(f => f.s).sort((a, b) => b.s.time - a.s.time), inside = [];
    for (const { s, hits, n } of deep.slice(0, 60)) {
      const h = el('div', 'hs'); h.append(...(s.ai ? [aiTag(s.ai)] : []), el('span', '', s.title), el('span', 'dim', ago(s.time))); inside.push(h);
      for (const x of hits) { const b = row('mi hit', x.text, () => go(s, () => jumpTo(s.sid, x.uuid, q.value))), t = el('span'); t.append(x.text.slice(0, x.at), el('mark', '', x.text.slice(x.at, x.at + x.len)), x.text.slice(x.at + x.len)); b.append(el('span', 'dim who', x.me ? T('Bạn') : s.ai ? AI[s.ai].tag : 'Claude'), t); inside.push(b); }
      if (n > hits.length) inside.push(el('div', 'hs more dim', T`và ${n - hits.length} chỗ nữa trong phiên này`));
    }
    const say = words.length && (loading || digging) ? T('Đang tìm…') : !hit.length && !deep.length ? T('Không tìm thấy.') : hit.length > 100 ? T`Còn ${hit.length - 100} phiên nữa, gõ thêm để lọc bớt.` : '', y = box.scrollTop, k = keep && at?.dataset?.k;
    const parts = [...(words.length && rows.length && (deep.length || digging) ? [el('div', 'mh', T('Theo tên'))] : []), ...rows, ...(inside.length ? [el('div', 'mh', T('Trong nội dung')), ...inside] : []), ...(say ? [el('div', 'mh', say)] : [])];
    box.replaceChildren(...parts); box.querySelectorAll('button').forEach((b, i) => { b.dataset.k = b.title + i; }); box.scrollTop = keep ? y : 0; if (k) [...box.querySelectorAll('button')].find(b => b.dataset.k === k)?.focus();
  };
  const dig = async () => {
    const text = q.value.trim(); found = new Map(); key = ''; if (plainVi(text).replace(/\s/g, '').length < 2) { digging = false; nah.chatSearch(p.path, ''); return draw(); }
    const mine = key = crypto.randomUUID(); digging = true; draw(); finds.set(mine, r => { if (key === mine && q.isConnected) { found.set(r.sid, r); if (!timer) timer = setTimeout(() => { timer = 0; draw(true); }, 120); } });
    await nah.chatSearch(p.path, text, mine); finds.delete(mine); if (key === mine) { digging = false; if (q.isConnected) draw(true); }
  };
  let wait = 0;
  q.oninput = async () => {
    clearTimeout(wait); wait = setTimeout(dig, 250); found = new Map(); key = '';
    const first = !all && !loading && q.value.trim(); if (first) loading = true; draw(); if (!first) return;
    const got = await nah.chatSessions(p.path, true); all = got.length ? got : recent; loading = false; if (q.isConnected) draw(true);
  };
  draw(); openMenu(anchor, [q, box]); m.classList.add('seek'); m.place(); q.focus();
  m.onkeydown = e => {
    if (e.isComposing) return; const at = document.activeElement, stops = [q, ...box.querySelectorAll('button')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); stops[(stops.indexOf(at) + (e.key === 'ArrowDown' ? 1 : stops.length - 1)) % stops.length].focus(); }
    else if (e.key === 'Enter' && at === q) { e.preventDefault(); if (q.value.trim()) stops[1]?.click(); }
    else if (at !== q && (e.key.length === 1 && e.key !== ' ' || e.key === 'Backspace') && !e.ctrlKey && !e.altKey && !e.metaKey) q.focus();      // đang ở danh sách mà gõ chữ thì gõ tiếp vào ô tìm
  };
}
async function loadHistory(t) {
  const p = byId(t.pid), id = t.id, wait = note(t, T('Đang tải hội thoại…'));
  const h = await nah.chatHistory(t.sid || t.fork.sid, p.path); if (t.id !== id) return;
  if (!t.sid) { const i = h.messages.findIndex(m => m.uuid === t.fork.at); if (i >= 0) h.messages.length = kin(t) ? h.messages.findLastIndex(m => m.uuid.split('/')[0] === t.fork.at.split('/')[0] || m.uuid === t.fork.at) + 1 : i + 1; }      // hai bên kia tách ở cuối lượt
  wait.remove(); t.quiet = true;
  if (h.cut) olderRow(t, t.sid || t.fork.sid, h.messages[0].uuid, h.cut);
  if (h.error || !h.messages.length) note(t, T('Không đọc được nội dung cũ của phiên này.'));
  for (const m of h.messages) onMessage(t, m, true);
  t.read = new Set(h.messages.map(m => m.uuid));      // phiên còn đang chạy thì start_ nối tiếp từ đây, khỏi vẽ trùng
  if (!t.alive) endOld(t);
  fold(t); t.quiet = false; scroll(t, true); wakeLog(t); requestAnimationFrame(() => scroll(t, true));
}
// những gì trong lịch sử chưa có kết quả thì coi như đã dừng
function endOld(t) {
  for (const a of t.agents.values()) if (a.state === 'run') a.state = 'stop';
  t.cmds.clear();
  for (const tool of t.tools.values()) if (!tool.result) { tool.old = true; drawTool(t, tool); }
}
// Nối vào phiên vẫn đang chạy từ trước: lịch sử đã vẽ phần đã ghi ra đĩa, ở đây vẽ tiếp phần còn lại
function joinLive(t, L) {
  const read = t.read || new Set(), began = new Map(L.began); t.title = L.title || t.title; t.ultra = L.ultra;
  if (L.turn || L.tasks.length) for (const x of t.tools.values()) if (!x.result) {
    x.old = false;
    if (isAgent(x.name)) { const a = agentSeen(t, x.id, x.input); a.state = 'run'; a.start = began.get(x.id) || a.start; }
    else if (x.name === 'Bash' || x.name === 'PowerShell') cmdSeen(t, x.id, x.input, null);
  }
  if (L.turn) { t.since0 = L.since; t.working = true; }
  for (const x of L.tasks) { trackTask(t, x.start); const a = t.agents.get(x.start.tool_use_id), c = t.cmds.get(x.start.tool_use_id); if (a) a.start = x.at; if (c && !c.text) c.text = t.tools.get(c.id)?.input.command || ''; if (x.last) trackTask(t, x.last); }
  if (L.bgm) trackTask(t, L.bgm);
  for (const m of L.tail) if (!read.has(m.uuid)) onMessage(t, m);
  for (const m of L.stream) onMessage(t, m);
  for (const u of L.queued) { const b = [...t.col.querySelectorAll('.me')].find(b => b.dataset.u === u); if (b) { b.classList.add('queued'); (t.queued ||= new Map()).set(u, b); } }
  if (L.limit) onMessage(t, L.limit); if (L.ctx) { t.window = L.ctx.max; t.used0 = L.ctx.used; }
  t.waits = L.waits || 0; t.hands = new Map(L.hands || []); if (L.rc) t.rc = L.rc; if (L.rcm) onMessage(t, L.rcm);
  if (L.turn) { setWorking(t, true, t.activity || T('Đang nghĩ')); t.since0 = L.since; busyText(t); } else { t.working = false; settle(t); }
  for (const a of L.asks) sawAsk(t, a); mapChanged(t); scroll(t, true); requestAnimationFrame(() => scroll(t, true));
}
// ---------- phần cũ hơn của hội thoại dài: cuộn lên gần đầu là tự tải, hoặc bấm nút ----------
function olderRow(t, sid, before, left) {
  const row = el('div', 'older'), b = btn('ghost', T('Tải thêm hội thoại cũ'), () => loadOlder(t));
  row.append(b, el('span', 'dim', T`còn ${left.toLocaleString(LOC.num)} mục`)); t.col.prepend(row); t.older = { row, b, sid, before };
}
async function loadOlder(t) {
  const o = t.older; if (!o || o.busy) return false; o.busy = true; o.b.disabled = true; o.b.textContent = T('Đang tải…');
  const h = await nah.chatHistory(o.sid, byId(t.pid).path, false, o.before); if (t.older !== o || !terms.has(t.id)) return false;      // vừa xóa ngữ cảnh hay đóng tab
  if (h.error || !h.messages.length) { o.busy = false; o.failed = true; o.b.disabled = false; o.b.textContent = T('Chưa tải được, thử lại'); return false; }
  // vẽ vào một cột tạm bằng đúng các hàm vẽ thường ngày, rồi đặt cả cụm lên đầu. Đoạn này chạy một mạch nên tin mới không chen vào được
  const now = {}, col = el('div', 'col'), mark = el('i'); col.append(mark);
  for (const k of ['col', 'busy', 'run', 'trail', 'blocks', 'tools', 'agents', 'cmds', 'quiet', 'stick', 'used0', 'last', 'empty']) now[k] = t[k];
  Object.assign(t, { col, busy: mark, run: [], trail: [], blocks: new Map(), tools: new Map(), agents: new Map(), cmds: new Map(), quiet: true, stick: false, last: t.last || ' ', empty: null });
  let got;
  try { for (const m of h.messages) onMessage(t, m, true); for (const a of t.agents.values()) if (a.state === 'run') a.state = 'stop'; for (const x of t.tools.values()) if (!x.result) { x.old = true; drawTool(t, x); } fold(t); }
  finally { got = { tools: t.tools, agents: t.agents, trail: t.trail }; Object.assign(t, now); }
  mark.remove(); t.tools = new Map([...got.tools, ...t.tools]); t.agents = new Map([...got.agents, ...t.agents]); t.trail = [...got.trail, ...t.trail];
  const near = o.row.nextElementSibling, y = near.getBoundingClientRect().top, stay = () => { t.log.scrollTop += near.getBoundingClientRect().top - y; };
  o.row.replaceWith(...col.childNodes); t.older = null; if (h.cut) olderRow(t, o.sid, h.messages[0].uuid, h.cut);
  stay(); wakeLog(t); stay(); mapChanged(t); return true;      // chỗ đang đọc đứng yên
}
function start_(t) {
  if (t.live) return Promise.resolve(true);
  return (t.starting ||= (async () => {
    const p = byId(t.pid); t.wait = [];
    const r = await nah.chatStart({ id: t.id, ai: t.ai || undefined, cwd: p.path, model: t.model, mode: t.mode, effort: t.effort, resume: t.sid || t.fork?.sid, forkAt: t.sid ? undefined : t.fork?.at, take: t.take, flags: { ...flags, ...(t.ultra ? { ultracode: true } : {}) } });
    t.starting = null; const late = t.wait; t.wait = null; t.take = ''; if (r.sid && !t.sid) { t.sid = r.sid; save(); }
    if (!terms.has(t.id)) { nah.chatStop(t.id); return false; }
    if (t.alive && !r.live) { t.alive = false; endOld(t); }      // tưởng còn chạy mà vừa xong mất rồi
    if (r.live) { t.live = true; t.quiet = false; t.alive = false; joinLive(t, r.live); }
    t.read = null; late.forEach(f => f());
    if (r.error) {
      setWorking(t, false);
      t.err?.remove(); if (r.need) { kinNeed(t, r); return false; }
      t.err = (kin(t) ? needCard : card)(t, r.error, ...(r.install ? [btn('primary', T('Mở terminal để cài'), () => newTerm(p, { cmd: 'curl -fsSL https://claude.ai/install.sh | bash', noEnter: true, name: T('Cài Claude Code') }))] : []),
        btn('ghost', T('Thử lại'), () => { t.err.remove(); t.err = null; start_(t); }));
      return false;
    }
    t.live = true; t.effortNow = r.effortNow; t.ultraOk = r.ultraOk; t.style = r.style; t.err?.remove(); t.err = null; t.need = ''; setTimeout(sampleAll, 800);
    if (kin(t)) { sawKin(t, r); for (const q of terms.values()) if (q.ai === t.ai) footer(q); paintUsage(); }
    else { t.account = r.account; sawAccount(p, r.account); styles = r.styles || styles; }
    if (r.models && !kin(t)) { models = r.models; commands = r.commands; nah.save({ models, commands }); for (const q of terms.values()) if (q.kind === 'chat') footer(q); }
    if (r.handed) nah.chatMode(t.id, t.mode);      // Claude mở phiên này để giao việc; chế độ của tab thì vẫn là chế độ bạn chọn
    else if (r.mode && r.mode !== t.mode) { t.mode = r.mode; if (r.modeError) toast(T`Chưa bật được chế độ ${MODES.find(m => m[0] === r.modeAsked)?.[1]}, phiên này sẽ hỏi trước.`); }
    footer(t);
    if (r.live && ['connected', 'connecting'].includes(t.rc?.state)) return true;
    if (remoteOn && !t.rcOff && !kin(t)) setRemote(t, true);
    return true;
  })());
}
async function setRemote(t, on) {
  t.rc = { state: on ? 'connecting' : 'off' }; t.rcOff = !on; footer(t);
  const id = t.id, r = await nah.chatRemote(id, on, t.custom || t.title); if (t.id !== id) return;
  t.rc = { ...r, url: r.url || t.rc.url }; footer(t);
}
function remoteMenu(t) {
  const s = t.rc?.state || 'off', on = s === 'connected' || s === 'connecting';
  openMenu(t.bRemote, [
    { title: { connected: T('Phiên này đang mở trên claude.ai và app Claude'), connecting: T('Đang kết nối Remote Control…'), failed: T('Chưa bật được Remote Control'), off: T('Remote Control đang tắt cho phiên này') }[s], sub: s === 'failed' ? t.rc.detail : '' },
    ...(s === 'connected' ? [[T('Mở trên claude.ai'), () => nah.openUrl(t.rc.url || 'https://claude.ai/code')]] : []),
    [on ? T('Tắt cho phiên này') : s === 'failed' ? T('Thử lại') : T('Bật cho phiên này'), () => setRemote(t, !on)], null,
    [T('Luôn bật cho mọi phiên'), () => { remoteOn = !remoteOn; nah.save({ remote: remoteOn }); if (remoteOn && !on) setRemote(t, true); }, '', remoteOn],
  ]);
}

// ---------- gửi ----------
async function submit(t, given) {
  let text = given ?? t.ta.value.trim(); const p = byId(t.pid); if (!text && !t.images.length && !t.files.length) return;
  t.ac.hidden = true; closePal(t);
  const local = /^\/(model|resume|login|rc|remote-control|effort|rewind|undo|bookmarks|export|mcp|tasks)\s*$/.exec(text)?.[1];
  const eff = /^\/effort\s+(low|medium|high|xhigh|max|ultracode)(\s+off)?\s*$/.exec(text);
  if (eff && (eff[1] === 'ultracode' || levelsOf(t).includes(eff[1]))) { if (given == null) t.ta.value = ''; footer(t); return void (eff[1] === 'ultracode' ? setUltra(t, !eff[2]) : setEffort(t, eff[1])); }
  if (local) {
    if (given == null) t.ta.value = ''; footer(t); if (kin(t) && /^(rc|remote-control|mcp)$/.test(local)) return toast(T('Phần này chỉ có ở phiên Claude.'));
    const more = { rewind: rewindList, undo: rewindList, bookmarks: markList, export: exportMenu, mcp: mcpMenu, tasks: x => x.map || toggleMap(x) }[local]; if (more) return more(t);
    if (local === 'effort') return t.eff.hidden ? toast(T('Model này không có mức effort.')) : t.effIn.focus();
    if (local === 'model') modelMenu(t); else if (local === 'resume') historyMenu(p, t.bModel); else if (local === 'login') kin(t) ? kinLogin(kin(t), p) : login(p); else remoteMenu(t);
    return;
  }
  // file đính kèm được gửi thành dòng @đường-dẫn ở đầu tin, Claude Code tự đọc
  if (given == null && t.files.length) { const m = t.files.map(mention).join(' '); text = /^\//.test(text) ? `${text} ${m}` : text ? `${m}\n${text}` : m; }
  const images = given == null ? t.images : []; if (given == null) { t.images = []; t.last = t.ta.value.trim(); t.ta.value = ''; t.files = []; drawThumbs(t); }
  const uuid = crypto.randomUUID(); youSaid(t, text, images, uuid);
  if (t.authFail) { t.authFail = false; nah.chatStop(t.id); t.live = false; t.starting = null; }      // vừa đăng nhập lại đúng tài khoản cũ: mở lại phiên để nhận đăng nhập mới
  t.moved = false; const push = async () => await start_(t) && await nah.chatSend(t.id, { uuid, text, images: images.map(({ type, data }) => ({ type, data })) });
  if (!await push() && !(t.moved && await push())) {      // moved: đúng lúc tiến trình nền đang được thay thì gửi lại lần nữa
    setWorking(t, false); if (!t.err) { t.live = false; note(t, T('Chưa gửi được. Thử gửi lại.'), 'bad'); } t.ta.value ||= text; footer(t);
  }
}
function youSaid(t, text, images, uuid) {
  t.goes = 0; t.nap = false; byId(t.pid).rest = null; dropHold(t); const queued = t.working; t.sent.add(uuid);
  const b = bubble(t, text, images, uuid); if (queued) { b.classList.add('queued'); (t.queued ||= new Map()).set(uuid, b); }
  if (!t.sid && !t.title && text) t.title = text.split('\n')[0].slice(0, 60);
  setWorking(t, true, t.working ? t.activity : T('Đang nghĩ')); scroll(t, true);
}
function bubble(t, text, images = [], uuid) {
  const b = el('div', 'me'); if (uuid) b.dataset.u = uuid;
  if (uuid && !/^\//.test(text || '')) { t.trail.push({ uuid, prompt: text || '' }); const r = btn('icon back', null, () => rewindMenu(t, uuid, r), T('Quay về trước tin nhắn này')); r.append(svg('rewind')); b.append(r); } else if (uuid) t.trail.push({ uuid });
  if (images.length) { const r = el('div', 'pics'); for (const i of images) { const im = el('img'); im.src = `data:${i.type};base64,${i.data}`; im.alt = i.name || T('Ảnh đính kèm'); r.append(im); } b.append(r); }
  const [files, rest] = splitFiles(text || '');
  if (files.length) { const r = el('div', 'mfiles'), p = byId(t.pid); for (const f of files) { const c = btn('fchip', null, () => openAt(p, f), f); c.append(fileIcon(f), el('span', '', f.split('/').pop())); c.dataset.f = f; r.append(c); } b.append(r); }
  if (rest) b.append(el('div', 'mtext', rest));
  return put(t, b);
}
function stopChat(t) { t.stopping = true; nah.chatInterrupt(t.id); t.activity = T('Đang dừng'); busyText(t); }
function takeHint(t) { const s = t.hint; if (!s) return; t.hint = ''; t.ta.value = s; t.ta.focus(); t.ta.setSelectionRange(s.length, s.length); footer(t); }
function setWorking(t, on, act) {
  if (on) t.hint = '';
  if (on && !t.working) t.since0 = Date.now();
  t.working = on; if (on) t.bgRun = 0; if (act !== undefined) t.activity = act; t.busy.hidden = !on || !!t.asks.length;
  if (on) { busyText(t); if (t.status !== 'run' && !t.asks.length) setStatus(t, 'run'); }
  footer(t); reportUsed(); scroll(t); if (!on) outsChanged(t);
}
function act(t, text) { if (t.activity !== text) { t.activity = text; t.line = text; busyText(t); paint(); if (kin(t)) { tellBoss(t); mapChanged(t); } } }      // phiên bên kia đang làm việc Claude giao thì sơ đồ bên Claude hiện theo
function busyText(t) { const s = Math.floor((Date.now() - (t.since0 || Date.now())) / 1000); t.busy.lastChild.textContent = `${t.activity || T('Đang nghĩ')}…${s > 2 ? ` ${s < 60 ? s + T(' giây') : Math.floor(s / 60) + T(' phút ') + (s % 60) + T(' giây')}` : ''}`; }
setInterval(() => { for (const t of terms.values()) if (t.kind === 'chat' && t.working && t.host.isConnected) busyText(t); }, 1000);

// ---------- nhận ----------
const cleanUser = s => {
  s = s.replace(/<(system-reminder|ide_[a-z_]+|local-command-caveat)>[\s\S]*?<\/\1>/g, '').trim();
  const c = /<command-name>\/?([^<]*)<\/command-name>[\s\S]*?(?:<command-args>([\s\S]*?)<\/command-args>)?\s*$/.exec(s);
  if (c) return c[1] === 'model' ? '' : `/${c[1]} ${c[2] || ''}`.trim();
  return /^(<local-command|<task-notification|Caveat:|This session is being continued)/.test(s) ? '' : s;
};
// tin tới trong lúc đang mở phiên thì đợi mở xong, để không chen lên trước phần nối lại
const inTurn = fn => (id, ...a) => { const t = terms.get(id); if (t?.wait) t.wait.push(() => fn(id, ...a)); else fn(id, ...a); };
nah.onChatMsg(inTurn((id, m) => { const t = terms.get(id); if (t) onMessage(t, m); }));
nah.onChatCtx(inTurn((id, c) => { const t = terms.get(id); if (t) { t.window = c.max; t.used0 = c.used; footer(t); if (t.map) drawMap(t); } }));
nah.onChatTitle((id, title) => { const t = terms.get(id); if (t) { t.title = title; save(); paint(); } });
nah.onChatEnd(inTurn((id, error) => {
  const t = terms.get(id); if (!t) return;
  t.live = false; t.ram = null; t.asks = []; drawAsk(t); t.rc = null; agentsHalt(t, true); finishTools(t);
  if (t.working) { t.final = { bad: true, text: error || '' }; setWorking(t, false); note(t, error || T('Phiên đã dừng giữa chừng. Gửi tin nhắn để tiếp tục.'), 'bad'); setStatus(t, visible(t) ? 'idle' : 'done'); }
  else if (error) note(t, error, 'bad');
  footer(t);
}));
function finishTools(t) { for (const x of t.tools.values()) if (!x.result && !x.old && !(t.agents.get(x.id)?.bg && t.agents.get(x.id).state === 'run')) { x.old = true; const w = t.working; t.working = false; drawTool(t, x); t.working = w; } }

function onMessage(t, m, old) {
  if (m.parent_tool_use_id) return onSub(t, m);
  if (m.uuid && (m.type === 'assistant' || (m.type === 'user' && Array.isArray(m.message?.content) && m.message.content.some(b => b.type === 'tool_result')))) t.trail.push({ uuid: m.uuid });
  switch (m.type) {
    case 'system': return onSystem(t, m);
    case 'stream_event': return onStream(t, m.event);
    case 'command_lifecycle': if (m.state === 'started') { const b = t.queued?.get(m.command_uuid); if (b) { b.classList.remove('queued'); t.queued.delete(m.command_uuid); } } return;
    case 'rate_limit_event': t.limit = m.rate_limit_info?.status === 'rejected' ? m.rate_limit_info : null; return;
    case 'prompt_suggestion': if (!t.working) { t.hint = String(m.suggestion || '').trim(); footer(t); } return;
    case 'conversation_reset': t.hint = ''; [...t.col.children].forEach(c => { if (c !== t.busy) c.remove(); }); t.trail = []; t.older = null; t.hold = t.holdCard = null; t.tools.clear(); t.agents.clear(); t.cmds.clear(); mapChanged(t); t.title = ''; t.sid = m.new_conversation_id || null; note(t, T('Đã xóa ngữ cảnh. Hội thoại cũ vẫn nằm trong lịch sử.')); return save();
    case 'assistant': return onAssistant(t, m, old);
    case 'user': return onUser(t, m, old);
    case 'result': return onResult(t, m);
  }
}
function onSystem(t, m) {
  if (/^(task_|background_tasks)/.test(m.subtype)) { trackTask(t, m); return void (t.working || settle(t)); }
  if (m.subtype === 'commands') { if (kin(t) && m.commands.length) kin(t).commands = m.commands; return; }
  if (m.subtype === 'hand_over') { const h = t.hands?.get(m.tool); if (h) { h.state = m.state; h.ms = m.ms; } return mapChanged(t); }
  if (m.subtype === 'hand_waits') { t.waits = m.n; return void (t.working || settle(t)); }
  if (m.subtype === 'init') { if (t.sid !== m.session_id) { t.sid = m.session_id; t.fork = null; save(); } if (!t.working) setWorking(t, true, T('Đang nghĩ')); }
  else if (m.subtype === 'status') {
    if (m.permissionMode) { t.mode = m.permissionMode; footer(t); }
    if (m.status === 'compacting') act(t, T('Đang nén hội thoại')); else if (m.status === 'requesting') { if (!t.working) setWorking(t, true, T('Đang nghĩ')); else act(t, T('Đang nghĩ')); }
    if (m.compact_result === 'failed') note(t, m.compact_error || T('Nén hội thoại không thành công.'), 'bad');
  } else if (m.subtype === 'compact_boundary') note(t, T('Đã nén hội thoại'));
  else if (m.subtype === 'local_command_output') { const s = step(t, 'text quiet'); s.lastChild.classList.add('md'); md(s.lastChild, m.content || ''); }
  else if (m.subtype === 'informational' && ['notice', 'warning', 'suggestion'].includes(m.level)) note(t, m.content);
  else if (m.subtype === 'api_retry') act(t, T('Mạng hoặc máy chủ đang bận, đang thử lại'));
  else if (m.subtype === 'bridge_state' && !t.rcOff) {
    const s = { ready: 'connected', connected: 'connected', reconnecting: 'connecting', connecting: 'connecting', failed: 'failed', disconnected: 'failed' }[m.state];
    if (s) { t.rc = { ...t.rc, state: s, detail: m.detail || '', url: (JSON.stringify(m).match(/https:\/\/claude\.ai\/code\/session[^"\\]*/) || [])[0] || t.rc?.url }; footer(t); }
  }
}
function textStep(t, kind) {
  const s = step(t, kind);
  if (kind === 'think') {
    const b = { kind, step: s, body: el('div', 'md small'), text: '' };
    s.lastChild.append(btn('thinkb', T('Suy nghĩ'), () => { if (s.dataset.has) { s.classList.toggle('open'); drawText(b); } }), b.body); return b;
  }
  s.lastChild.classList.add('md'); const b = { kind, step: s, body: s.lastChild, text: '' };
  watch(t, s, { holder: b.body, draw: () => drawText(b), guess: () => tall(b.text), busy: () => !b.sealed, words: () => b.text }); return b;
}
function drawText(b) {
  if (b.kind === 'think') { b.step.dataset.has = b.text.trim() ? '1' : ''; if (!b.step.classList.contains('open')) return b.body.replaceChildren(); }      // đang gập thì khỏi dựng
  if (b.step.cold) { b.step.style.height = b.step.guess() + 'px'; return; }
  md(b.body, b.text);
}
function later(t, b) { if (b.timer) return; b.timer = setTimeout(() => { b.timer = 0; drawText(b); scroll(t); }, 70); }
function seal(t, b, text) { clearTimeout(b.timer); b.timer = 0; b.sealed = true; b.text = text; if (!text.trim() && b.kind !== 'think') return b.step.remove(); if (!text.trim()) return b.step.remove(); drawText(b); scroll(t); outsChanged(t); }
function toolStep(t, id, name, input) {
  let x = t.tools.get(id);
  if (!x) {
    if (LOUD.has(name)) fold(t);
    x = { id, name, t, input, step: step(t, 'tool') }; x.step.tool = x; t.tools.set(id, x);
    watch(t, x.step, { holder: x.step.lastChild, draw: () => drawTool(t, x), guess: () => LOUD.has(name) ? 190 : 120, busy: () => !x.result && !x.old, words: () => [x.input.file_path, ...(name.startsWith('SendUser') ? sentFiles(x.input) : [])].filter(Boolean).map(f => `\`${f}\``).join(' ') });
    if (!LOUD.has(name)) (t.run ||= []).push(x);
  } else { x.input = input; x.name = name; }      // Gemini có khi báo rõ dần: lúc đầu chỉ biết là sửa file, sau mới rõ là file mới
  if (isAgent(name)) agentSeen(t, id, input, { old: t.quiet }); else if ((name === 'Bash' || name === 'PowerShell') && !t.quiet) cmdSeen(t, id, input, null);
  mapChanged(t); drawTool(t, x); return x;
}
function onStream(t, e) {
  if (e.type === 'message_start') t.blocks = new Map();
  else if (e.type === 'content_block_start') {
    const c = e.content_block;
    if (c.type === 'text' || c.type === 'thinking') { t.blocks.set(e.index, textStep(t, c.type === 'text' ? 'text' : 'think')); act(t, c.type === 'text' ? T('Đang viết') : T('Đang nghĩ')); }
    else if (c.type === 'tool_use') { t.blocks.set(e.index, { kind: 'tool', id: c.id, name: c.name, json: '' }); toolStep(t, c.id, c.name, {}); act(t, brief(byId(t.pid), { name: c.name, input: {} })); }
  } else if (e.type === 'content_block_delta') {
    const b = t.blocks.get(e.index), d = e.delta; if (!b || b.sealed) return;
    if (d.type === 'text_delta') { b.text += d.text; later(t, b); } else if (d.type === 'thinking_delta') { b.text += d.thinking; later(t, b); }
    else if (d.type === 'input_json_delta' && !b.found) {        // hiện tên file ngay khi biết, không đợi viết xong cả file
      b.json += d.partial_json; const f = /"file_path"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(b.json);
      if (f) { b.found = true; try { toolStep(t, b.id, b.name, { file_path: JSON.parse(f[1]) }); } catch {} }
    }
  }
}
function onAssistant(t, m, old) {
  const msg = m.message || {}, u = msg.usage;
  if (m.error === 'authentication_failed' || m.error === 'oauth_org_not_allowed') {
    t.authFail = true; for (const b of t.blocks.values()) if (!b.sealed && b.step) b.step.remove();
    const a = kin(t); if (a) return void card(t, T`Phiên đăng nhập ${a.own} trên máy này đã hết hạn.`, btn('primary', T`Đăng nhập ${a.own}`, () => kinLogin(a, byId(t.pid))));
    return void card(t, T('Claude Code trên máy này chưa đăng nhập, hoặc phiên đăng nhập đã hết hạn.'), btn('primary', T('Mở terminal để đăng nhập'), () => login(byId(t.pid))));
  }
  if (u && msg.model !== '<synthetic>') { const n = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); if (n) t.used0 = n; if (!old) { sawCache(t, u); footer(t); } }
  for (const c of msg.content || []) {
    if (c.type === 'text' || c.type === 'thinking') {
      const kind = c.type === 'text' ? 'text' : 'think', text = c.text ?? c.thinking ?? '';
      if (kind === 'text' && msg.model === '<synthetic>' && /^No response requested/.test(text)) continue;
      if (kind === 'text' && msg.model === '<synthetic>' && isLimit(text)) { if (old) { note(t, T('Dừng ở đây vì hết limit.')); continue; } if (t.limit?.resetsAt) { t.limited = t.failed = true; continue; } }
      const b = !old && (m.index === undefined ? [...t.blocks.values()].find(b => b.kind === kind && !b.sealed) : t.blocks.get(m.index));
      const s = b || (text.trim() ? textStep(t, kind) : null); if (s) { seal(t, s, text); if (m.index !== undefined) t.blocks.delete(m.index); if (kind === 'text' && t.col.contains(s.step) && msg.model !== '<synthetic>') { s.step.raw = text; decorate(t, s.step, m.uuid); } }
      if (m.error) t.failed = true;
    } else if (c.type === 'tool_use') { const x = toolStep(t, c.id, c.name, c.input || {}); if (!old) act(t, brief(byId(t.pid), x)); }
  }
}
// Tin không phải bạn gõ (agent con báo cáo, phiên khác nhắn, việc hẹn giờ…) mà Claude Code đưa vào hội thoại dưới vai người dùng.
// Trả về null nếu đây là tin của bạn, ngược lại là những gì cần hiện: [{ title, body }]
function relayOf(t, s, o) {
  const kind = o?.kind; s = s.trim();
  if (kind === 'claude') return [{ title: T('Claude giao việc'), body: s }];
  if (kind !== 'human' && HAND_DONE.test(s)) { const g = handSaid(s.replace(HAND_DONE, ''), byId(t.pid)); return [{ title: `${HAND_DONE.exec(s)[1]} ${handWord(g)}`, body: g.md, sid: g.sid, state: g.state }]; }
  if (kind === 'human' || (!o && !/^((Another Claude|A peer) session sent a message|<(agent|teammate|cross-session)-message\b)/.test(s))) return null;
  if (kind === 'auto-continuation' || kind === 'observer-activity') return [];
  const out = [];
  for (const [, tag, attrs, raw] of s.matchAll(/<(agent|teammate|cross-session)-message\b([^>]*)>\n?([\s\S]*?)\n?<\/\1-message>/g)) {
    const g = k => new RegExp(`\\b${k}="([^"]*)"`).exec(attrs)?.[1] || '', done = /^\[Subagent hand-back\]/.test(raw);
    const body = done ? raw.replace(/^[\s\S]*?The report follows:[ \t]*\n/, '').replace(/^ {2}/gm, '') : raw, who = tag === 'agent' ? byTask(t, g('from'))?.name : g('from-name') || g('teammate_id');
    out.push({ title: `${tag === 'cross-session' ? T('Phiên khác') : 'Agent'}${who ? ` "${who}"` : ''} ${done ? T('báo cáo') : T('nhắn')}`, body });
  }
  if (out.length || !kind || kind === 'unclassified' || /^<task-notification/.test(s)) return out.length ? out : null;
  return [{ title: kind === 'channel' ? T`Tin từ ${o.server}` : kind === 'task-notification' ? (o.subkind === 'scheduled-trigger' ? T('Việc hẹn giờ') : T('Thông báo tự động')) : T('Phiên khác nhắn'), body: s }];
}
function report(t, { title, body, sid }) {
  const s = step(t, 'fold ok report'), box = el('div', 'fbody md'), first = body.split('\n').find(l => l.trim()) || '';
  const b = btn('foldb', null, () => { const on = s.classList.toggle('open'); b.setAttribute('aria-expanded', on); if (on && !box.firstChild) md(box, body); }); b.setAttribute('aria-expanded', false);
  b.append(el('span', '', title), svg('down'), el('span', 'dim rline', first.replace(/[*`#]/g, ''))); if (sid) { const r = el('div', 'rrow'); r.append(b, handOpen(t, sid)); s.lastChild.append(r, box); } else s.lastChild.append(b, box);
}
const textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => x.type === 'text' ? x.text : x.type === 'image' ? T('[ảnh]') : '').join('\n') : '';
function onUser(t, m, old) {
  const c = m.message?.content, blocks = typeof c === 'string' ? [{ type: 'text', text: c }] : c || [];
  const texts = [], pics = [];
  for (const b of blocks) {
    if (b.type === 'tool_result') { const x = t.tools.get(b.tool_use_id); 
      const wait = trackResult(t, b.tool_use_id, m.tool_use_result, textOf(b.content), b.is_error, old); mapChanged(t);
      if (x && !wait) x.result = { error: !!b.is_error, text: textOf(b.content), data: m.tool_use_result };
      if (x) { drawTool(t, x); scroll(t); } }
    else if (b.type === 'text') texts.push(b.text);
    else if (b.type === 'image' && b.source?.type === 'base64') pics.push({ type: b.source.media_type, data: b.source.data });
  }
  if (!texts.length && !pics.length) return;
  // lịch sử: agent chạy nền báo kết quả bằng một tin riêng
  if (old) for (const s of texts) if (/^<task-notification>/.test(s)) {
    const g = k => new RegExp(`<${k}>([\\s\\S]*?)</${k}>`).exec(s)?.[1] || '', a = t.agents.get(g('tool-use-id')); if (!a) continue;
    agentEnd(t, a, { completed: 'ok', failed: 'bad' }[g('status')] || 'stop', { total_tokens: +g('subagent_tokens') || +g('total_tokens'), tool_uses: +g('tool_uses'), duration_ms: +g('duration_ms') || 1 }); agentReport(t, a.id, g('status'), g('result'));
  }
  if (t.sent.has(m.uuid)) return;
  if (texts[0]?.startsWith(GO_ON.slice(0, 60))) return void note(t, T`Nah Center vừa đổi sang bản mới, ${who(t)} chạy tiếp việc đang dở.`);
  if (texts[0]?.startsWith(GO.slice(0, 60))) return void note(t, T`Limit đã có lại, ${who(t)} chạy tiếp.`);
  const relay = relayOf(t, texts.join('\n'), m.origin); if (relay) return relay.forEach(r => { if (r.state) handEnd(t, r); report(t, r); });
  if (old ? m.is_meta : m.isSynthetic || m.local_command_run) return;
  const s = texts.map(cleanUser).filter(Boolean).join('\n');
  if (/^\[Request interrupted/.test(s)) { finishTools(t); return void note(t, T('Đã dừng')); }
  if (s || pics.length) { bubble(t, s, pics, m.uuid); if (!t.last) t.last = s; }        // tin gửi từ điện thoại cũng vào đây
}
function onSub(t, m) {
  trackSub(t, m);
  const x = t.tools.get(m.parent_tool_use_id); if (!x || m.type !== 'assistant') return;
  for (const c of m.message?.content || []) if (c.type === 'tool_use') { (x.sub ||= []).push({ name: c.name, input: c.input || {} }); drawTool(t, x); }
}
function onResult(t, m) {
  finishTools(t);
  const errs = (m.errors || []).filter(e => !/^\[ede_/.test(e)).join('\n');
  if (m.is_error && !t.stopping && !t.failed && !t.authFail) note(t, errs || m.result || T('Lượt này dừng vì lỗi.'), 'bad');
  t.final = { bad: m.is_error && !t.stopping, handed: !!m.handed, text: t.limited && !m.handed ? T('Hết limit, đang đợi để chạy tiếp') : (m.is_error ? errs : '') || m.result || '' };
  if (t.stopping) t.queued?.clear();
  t.stopping = t.failed = false;
  fold(t); agentsHalt(t);
  if (!m.queued_turn_count) { setWorking(t, false, ''); if (t.limited) holdLimit(t, m.handed); settle(t); }
}
// lượt chính đã xong nhưng agent chạy nền còn làm thì phiên vẫn tính là đang chạy
function settle(t) {
  if (t.asks.length) return;
  const a = running(t).length, n = a + (t.waits || 0), was = t.bgRun; t.bgRun = n;
  if (n) { t.busy.hidden = false; t.busy.lastChild.textContent = t.activity = a ? T`${a} agent đang chạy nền` : T('Đang đợi kết quả việc đã giao'); t.line = t.activity; setStatus(t, 'run'); }
  else { t.busy.hidden = true; if (was || t.status === 'run') setStatus(t, visible(t) || t.final?.handed ? 'idle' : 'done'); }      // việc Claude giao thì kết quả đã về bên Claude, không báo thêm ở đây
  reportUsed(); scroll(t); relink(t);
}

// ---------- xin quyền, câu hỏi, kế hoạch ----------
nah.onChatAsk(inTurn((id, a) => { const t = terms.get(id); if (!t) return id.startsWith('giao-') || nah.chatAnswer(id, a.rid, { allow: false });      // giao-: tab của phiên này sắp mở, câu hỏi còn nguyên ở đó
  sawAsk(t, a); }));
// những bước đang chờ câu trả lời này; Codex có thể xin một lần cho nhiều file
const askedSteps = (t, a) => [a?.toolUseID, ...(a?.more || [])].map(id => t.tools.get(id)).filter(Boolean);
function sawAsk(t, a) {
  if (t.asks.some(x => x.rid === a.rid)) return; t.asks.push(a);
  for (const x of askedSteps(t, a)) { x.asking = true; drawTool(t, x); }      // nội dung đã có trong khung hỏi
  drawAsk(t); t.line = askTitle(t, a); setStatus(t, 'need');
}
nah.onChatAskGone(inTurn((id, rid) => { const t = terms.get(id); if (!t) return; const a = t.asks.find(a => a.rid === rid); for (const x of askedSteps(t, a)) { x.asking = false; drawTool(t, x); }
  t.asks = t.asks.filter(a => a.rid !== rid); drawAsk(t); after(t); }));
function after(t) { if (t.asks.length) { t.line = askTitle(t, t.asks[0]); paint(); } else if (t.working) setStatus(t, 'run'); else settle(t); }
// bạn vừa nhắn hay trả lời từ điện thoại: hiện y như làm ở đây, kèm tên thiết bị
nah.onSatDid(inTurn((id, m) => {
  const t = terms.get(id); if (!t) return; if (m.kind === 'say') { youSaid(t, m.text, [], m.uuid); return void note(t, T`Nhắn từ ${m.device}`); }
  const a = t.asks.find(a => a.rid === m.rid); if (a) { answer(t, a, m.r, true); note(t, m.r.allow ? T`Đồng ý từ ${m.device}` : T`Từ chối từ ${m.device}`); }
}));
function answer(t, a, r, far) {
  if (!t.asks.includes(a)) return;
  t.asks = t.asks.filter(x => x !== a);
  for (const x of askedSteps(t, a)) { x.asking = false; if (!r.allow) x.denied = true; if (r.answers) x.answers = r.answers; drawTool(t, x); }
  if (!r.allow && !r.message) t.stopping = true;
  if (!far) nah.chatAnswer(t.id, a.rid, r); drawAsk(t); after(t); if (!far) focusActive();
}
function askTitle(t, a) {
  const f = a.input.file_path || a.input.notebook_path, base = f && where(byId(t.pid), f).base;
  return { Bash: T('Cho phép chạy lệnh này?'), PowerShell: T('Cho phép chạy lệnh này?'), Edit: T`Cho phép sửa ${base}?`, MultiEdit: T`Cho phép sửa ${base}?`, NotebookEdit: T`Cho phép sửa ${base}?`, Write: T`Cho phép ghi ${base}?`,
    Read: T`Cho phép đọc ${base}?`, WebFetch: T('Cho phép mở trang này?'), WebSearch: T('Cho phép tìm trên web?'), ExitPlanMode: T('Duyệt kế hoạch này?'), EnterPlanMode: T('Chuyển sang lên kế hoạch trước?'), AskUserQuestion: a.input.questions?.[0]?.question || T`${who(t)} hỏi bạn`, Patch: T`Cho phép sửa ${a.input.changes?.length || 0} file?`, Permissions: T('Cho phép thêm quyền này?'), Confirm: T`${a.input.server || ''} cần bạn đồng ý`, }[a.name]
    || (isSend(a.name) && (a.input.session ? T`Cho phép nhắn phiên ${handTo(a.name)} này?` : T`Cho phép giao việc này cho ${handTo(a.name)}?`))
    || T`Cho phép dùng ${toolView(byId(t.pid), { name: a.name, input: {} }).verb}?`;
}
// nói đúng những gì sẽ được cho phép, lấy từ chính quy tắc Claude Code đề nghị
function alwaysText(a) {
  const rules = a.always.filter(s => s.type === 'addRules'), dirs = a.always.filter(s => s.type === 'addDirectories').flatMap(s => s.directories), mode = a.always.find(s => s.type === 'setMode');
  const scope = d => ({ session: T('trong phiên này'), localSettings: T('trong project này'), projectSettings: T('trong project này'), userSettings: T('ở mọi project') }[d] || '');
  if (rules[0]?.theirs !== undefined) return rules[0].theirs ? [T('Có, và không hỏi lại: '), rules[0].theirs, ''] : [T('Có, và không hỏi lại')];      // agy tự quyết phạm vi, nên để nguyên lời của nó
  if (rules[0]?.say) return [T`Có, và không hỏi lại với ${rules[0].say} trong phiên này`];
  if (rules.length && rules.every(s => s.rules.length && s.rules.every(r => isSend(r.toolName)))) return [T`Có, và không hỏi lại khi giao việc cho ${handTo(rules[0].rules[0].toolName)} ${scope(rules[0].destination)}`];
  if (rules.length) return [T('Có, và không hỏi lại với '), rules.flatMap(s => s.rules.map(r => r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)).join(', '), ` ${scope(rules[0].destination)}`];
  if (mode) return [T`Có, và chuyển sang "${(MODES.find(m => m[0] === mode.mode) || [0, mode.mode])[1]}" ${scope(mode.destination)}`];
  if (dirs.length) return [T('Có, và cho truy cập '), dirs.join(', '), ` ${scope(a.always.find(s => s.type === 'addDirectories').destination)}`];
  return [T('Có, và không hỏi lại')];
}
function drawAsk(t) {
  const a = t.asks[0], box = t.ask, p = byId(t.pid);
  t.box.hidden = !!a; box.hidden = !a; t.busy.hidden = !!a || !(t.working || t.bgRun);
  if (!a) { box.dataset.rid = ''; return box.replaceChildren(); }
  if (box.dataset.rid === a.rid && box.childNodes.length) return; box.dataset.rid = a.rid; t.ac.hidden = true;
  const head = el('div', 'ahead'); head.append(el('h3', '', a.name === 'AskUserQuestion' ? T`${who(t)} hỏi bạn` : askTitle(t, a)));
  if (t.asks.length > 1) head.append(el('span', 'dim', T`còn ${t.asks.length - 1} yêu cầu nữa`));
  if (a.agent) head.append(el('span', 'dim', T('từ agent phụ')));
  box.replaceChildren(head); box.onkeydown = null;
  if (a.name === 'AskUserQuestion') questions(t, a, box); else {
    const v = toolView(p, { name: a.name, input: a.input }, true); v.path = a.input.file_path;
    const body = el('div', 'abody');
    if (v.main && v.cmd != null) body.append(el('p', 'dim', v.main)); else if (v.main && !v.rows) body.append(el('p', '', v.main));
    if (v.w?.dir) body.append(el('p', 'dim', v.w.rel));
    body.append(...toolBody(p, v, 14));
    const why = a.blockedPath && !v.w ? T`Đụng tới ${a.blockedPath}` : a.reason; if (why && typeof why === 'string') body.append(el('p', 'dim', why));
    if (body.childNodes.length) box.append(body);
    const opts = a.name === 'ExitPlanMode' ? [[[T`Duyệt, để ${who(t)} tự sửa file`], { allow: true, mode: 'acceptEdits' }], [[T('Duyệt, hỏi tôi trước mỗi lần sửa')], { allow: true, mode: 'default' }], [[T('Chưa, dừng lại')], { allow: false }]]
      : [[[T('Có')], { allow: true }], ...(a.always.length ? [[alwaysText(a), { allow: true, always: true }]] : []), [[T('Không, dừng lại')], { allow: false }]];
    const list = el('div', 'opts'), shown = Date.now();
    opts.forEach(([text, r], k) => { const b = btn('opt', null, () => answer(t, a, r)); b.append(el('kbd', '', k + 1), el('span')); text.forEach((s, j) => b.lastChild.append(j === 1 ? el('code', '', s) : s)); list.append(b); });
    const say = el('input', 'say'); say.placeholder = a.name === 'ExitPlanMode' ? T('Hoặc nói cần sửa gì trong kế hoạch, rồi Enter') : T`Hoặc nói ${who(t)} nên làm gì khác, rồi Enter`;
    say.setAttribute('aria-label', say.placeholder);
    say.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing && say.value.trim()) { e.preventDefault(); answer(t, a, { allow: false, message: say.value.trim() }); } if (e.key === 'Escape') { e.preventDefault(); box.focus(); } };
    say.addEventListener('keydown', shortcut);
    list.append(say); box.append(list);
    box.onkeydown = e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (Date.now() - shown < 600) return;                 // tránh phím đang gõ dở lọt vào nút đồng ý
      const k = +e.key - 1;
      if (opts[k] && !(a.defaultToNo && opts[k][1].allow)) { e.preventDefault(); answer(t, a, opts[k][1]); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const bs = [...list.querySelectorAll('button')], i = bs.indexOf(document.activeElement); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - (i < 0 ? 0 : 1))) % bs.length].focus(); }
    };
  }
  scroll(t);
  if (visible(t) && (document.activeElement === document.body || (t.host.contains(document.activeElement) && !document.activeElement.isContentEditable))) box.focus();      // đang gõ trong file .md thì đừng giành con trỏ
}
function questions(t, a, box) {
  const qs = a.input.questions || [], got = qs.map(() => new Set()), other = [], body = el('div', 'abody');
  const send = btn('primary', T('Gửi câu trả lời'), () => done()); 
  const check = () => { send.disabled = !qs.every((q, i) => got[i].size || other[i]?.value.trim()); };
  const done = () => { check(); if (send.disabled) return; const answers = {}; qs.forEach((q, i) => { answers[q.question] = [...got[i], other[i].value.trim()].filter(Boolean).join(', '); }); answer(t, a, { allow: true, answers }); };
  qs.forEach((q, i) => {
    const g = el('div', 'q'); g.append(el('p', 'qt', q.question));
    q.options.forEach(o => {
      const b = btn('opt', null, () => {
        if (!q.multiSelect) { got[i].clear(); other[i].value = ''; g.querySelectorAll('.opt').forEach(x => x.setAttribute('aria-pressed', false)); }
        const on = q.multiSelect ? !got[i].has(o.label) : true; on ? got[i].add(o.label) : got[i].delete(o.label); b.setAttribute('aria-pressed', on);
        if (qs.length === 1 && !q.multiSelect) done(); else check();
      });
      b.setAttribute('aria-pressed', false); const s = el('span'); s.append(o.label); if (o.description) s.append(el('span', 'dim', o.description)); b.append(s); g.append(b);
    });
    const inp = other[i] = el('input', 'say'); inp.placeholder = T('Câu trả lời khác'); inp.setAttribute('aria-label', T('Câu trả lời khác'));
    inp.oninput = () => { if (!q.multiSelect && inp.value) { got[i].clear(); g.querySelectorAll('.opt').forEach(x => x.setAttribute('aria-pressed', false)); } check(); };
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); } };
    g.append(inp); body.append(g);
  });
  check(); const row = el('div', 'crow'); row.append(send, btn('ghost', T('Bỏ qua'), () => answer(t, a, { allow: false }))); box.append(body, row);
}

// ---------- model, effort, chế độ quyền ----------
function modelMenu(t) {
  const list = rowsOf(t).length ? rowsOf(t) : kin(t) ? [] : MODELS.map(([n, v]) => ({ value: v, displayName: n }));
  openMenu(t.bModel, [
    { title: 'Model', sub: !t.working ? '' : kin(t) ? T('Áp dụng từ lượt sau') : T('Áp dụng từ bước kế tiếp của lượt đang chạy') },
    ...list.map(m => [m.value === 'default' ? T`Mặc định (${kin(t) ? m.displayName : modelName('default')})` : modelName(m.value, t), () => setModel(t, m.value), '', m.value === t.model]),
  ]);
}
async function setModel(t, v) {
  const before = t.model; if (v === before) return;
  t.model = v; if (kin(t)) t.modelNow = modelRow(v, t)?.resolvedModel || t.modelNow; const lv = modelRow(v, t)?.supportedEffortLevels;
  if (t.effort && lv && !lv.includes(t.effort)) t.effort = '';
  footer(t); save();
  if (!t.live) return;
  const r = await nah.chatModel(t.id, v);
  if (r.error) { t.model = before; footer(t); save(); note(t, T`Không đổi được model: ${r.error}`, 'bad'); } else { if (r.models && kin(t)) { kin(t).models = r.models; t.modelNow = r.modelNow; saveAis(); footer(t); paintUsage(); } if (t.sid) note(t, T`Đã đổi sang ${modelName(v, t)}`); syncEffort(t); if (/opus|sonnet/.test(t.hold?.kind)) goOn(t); }      // limit riêng của model cũ
}
// ---------- effort: thanh kéo và nút Ultracode cạnh tên model ----------
const levelsOf = t => { const r = kin(t) ? modelRow(t.model === 'default' && t.modelNow || t.model, t) : modelRow(t.model); if (kin(t)) return r?.supportedEffortLevels || []; return r?.supportedEffortLevels || (r?.supportsEffort === false ? [] : EFFORT.map(e => e[0])); };
const effortName = v => v === 'none' ? T('Không nghĩ') : EFFORT.find(x => x[0] === v)?.[1] || v || T('Mặc định');
function effortBar(t) {
  const box = t.eff = el('label', 'eff'), r = t.effIn = el('input', 'range'); t.effName = el('span');
  r.type = 'range'; r.min = 0; r.step = 1; r.setAttribute('aria-label', T`Effort: ${who(t)} nghĩ kỹ tới đâu`);
  const at = () => levelsOf(t)[r.value], show_ = () => { r.style.setProperty('--at', r.value); t.effName.textContent = effortName(at()); r.setAttribute('aria-valuetext', effortName(at())); };
  r.onpointerdown = () => { r.held = true; }; r.oninput = show_;                       // đang kéo thì chỉ đổi chữ, thả tay mới đổi thật
  r.onpointerup = r.onpointercancel = () => { r.held = false; setTimeout(() => { drawEffort(t); t.ta.focus(); }); };
  r.onchange = () => setEffort(t, at());
  box.append(r, t.effName);
  t.bUltra = btn('pill ultra', 'Ultracode', () => setUltra(t, !t.ultra));
  t.bUltra.title = T('Chia việc lớn cho nhiều agent cùng làm. Tốn usage hơn. Chỉ áp dụng cho phiên này.');
  return box;
}
function drawEffort(t) {
  const lv = levelsOf(t), now = t.effort || t.effortNow || (kin(t) && modelRow(t.model, t)?.effort) || '', r = t.effIn; t.eff.hidden = lv.length < 2;
  t.bUltra.hidden = t.ultraOk === false || !lv.includes('xhigh'); t.bUltra.setAttribute('aria-pressed', !!t.ultra); t.eff.classList.toggle('ultra', !!t.ultra && !t.bUltra.hidden);
  if (r.held) return; const i = Math.max(0, lv.indexOf(now)); r.max = lv.length - 1; r.value = i; r.style.setProperty('--n', Math.max(1, lv.length - 1)); r.style.setProperty('--at', i);
  t.effName.textContent = effortName(now); r.setAttribute('aria-valuetext', effortName(now)); t.eff.classList.toggle('own', !!t.effort);
  t.eff.title = T`Effort: ${who(t)} nghĩ kỹ tới đâu.${t.effort ? '' : T(' Đang theo mặc định của model.')}`;
}
// mỗi model có mức mặc định riêng, nên đổi model xong thì hỏi lại engine
async function syncEffort(t) { const s = await nah.chatState(t.id); if (!s || s.error || !terms.has(t.id)) return; t.effortNow = s.effort || ''; t.ultraOk = s.ultracodeAvailable; footer(t); }
async function setEffort(t, v) {
  const before = t.effort; t.effort = t.effortNow = v; footer(t); save(); if (!t.live) return;
  const r = await nah.chatEffort(t.id, v); if (r.error) { t.effort = before; footer(t); note(t, T`Không đổi được effort: ${r.error}`, 'bad'); }
}
function modeMenu(t) { openMenu(t.bMode, [{ title: T`Khi nào ${who(t)} cần hỏi bạn`, sub: kin(t)?.late && t.working ? T('Áp dụng từ lượt sau') : '' }, ...MODES.map(([v, n, d]) => [n, () => setMode(t, v), modeSay(t, v, d), v === t.mode]), null,
  [T`Phiên mới cũng bắt đầu ở "${(MODES.find(m => m[0] === t.mode) || [0, t.mode])[1]}"`, () => { newMode = t.mode; nah.save({ startMode: newMode }); toast(T`Phiên mới sẽ bắt đầu ở "${MODES.find(m => m[0] === newMode)[1]}"`); }, '', newMode === t.mode]]); }
async function setMode(t, v) {
  const before = t.mode; t.mode = v; footer(t); if (!t.live) return save();
  const r = await nah.chatMode(t.id, v); t.mode = r.mode || before; footer(t); save();
  if (r.error) note(t, T`Không chuyển được chế độ: ${r.error}`, 'bad');
}
// ---------- gợi ý @file và /lệnh ----------
let acSeq = 0;
async function suggest(t) {
  const ta = t.ta, at = ta.selectionStart, before = ta.value.slice(0, at), seq = ++acSeq;
  const cmd = /^\/([\w:-]*)$/.test(ta.value) && at === ta.value.length; if (cmd) return openPal(t, true); if (t.pal?.typed) closePal(t);
  const f = /(?:^|\s)@([^\s@]*)$/.exec(before);
  let items = [];
  if (f) {
    const files = await nah.chatFiles(byId(t.pid).path, f[1]); if (seq !== acSeq) return;
    items = files.map(x => ({ text: x.slice(x.lastIndexOf('/') + 1), sub: x.includes('/') ? x.slice(0, x.lastIndexOf('/')) : '', put: () => {
      const start = at - f[1].length - 1, ins = mention(x) + ' '; ta.value = ta.value.slice(0, start) + ins + ta.value.slice(at); ta.setSelectionRange(start + ins.length, start + ins.length); } }));
  }
  t.ac.hidden = !items.length; if (!items.length) return;
  t.acIdx = 0; t.acPick = i => { items[i].put(); t.ac.hidden = true; ta.focus(); footer(t); };
  t.ac.replaceChildren(...items.map((it, i) => { const b = btn('acr', null, () => t.acPick(i)); b.tabIndex = -1; b.onmousedown = e => e.preventDefault(); b.append(fileIcon(it.text), el('span', '', it.text), el('span', 'dim', it.sub)); return b; }));
  moveAc(t, 0);
}
function moveAc(t, d) { const n = t.ac.children.length; t.acIdx = (t.acIdx + d + n) % n; [...t.ac.children].forEach((c, i) => c.classList.toggle('on', i === t.acIdx)); t.ac.children[t.acIdx].scrollIntoView({ block: 'nearest' }); }
const mention = f => /\s/.test(f) ? `@"${f}"` : '@' + f;
// tách dòng đầu chỉ gồm @file ra khỏi nội dung
function splitFiles(s) { const m = /^((?:@"[^"\n]+"|@[^\s@]+)(?: (?:@"[^"\n]+"|@[^\s@]+))*)(?:\n([\s\S]*))?$/.exec(s); return m ? [[...m[1].matchAll(/@"([^"]+)"|@(\S+)/g)].map(x => x[1] || x[2]), m[2] || ''] : [[], s]; }

// ---------- đính kèm ----------
function attach(t, list) {
  const p = byId(t.pid);
  for (const f of list) {
    if (f.data) addImage(t, new Blob([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], { type: f.type }), f.name);
    else if (f.path) { const r = where(p, f.path).rel; if (!t.files.includes(r)) t.files.push(r); }
    else note(t, T`${f.name} nằm ở WSL khác, phiên này không đọc được.`, 'bad');
  }
  drawThumbs(t); footer(t); t.ta.focus();
}
async function addImage(t, blob, name = T('Ảnh đã dán')) {
  try {
    const im = await createImageBitmap(blob), k = Math.min(1, 1800 / Math.max(im.width, im.height));
    let url;
    if (k === 1 && blob.size < 3.5e6 && /^image\/(png|jpeg|gif|webp)$/.test(blob.type)) url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    else { const c = el('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); url = c.toDataURL('image/png'); if (url.length > 4.5e6) url = c.toDataURL('image/jpeg', 0.88); }
    const m = /^data:([^;]+);base64,(.*)$/s.exec(url); t.images.push({ type: m[1], data: m[2], name }); drawThumbs(t); footer(t);
  } catch { note(t, T`Không đọc được ảnh ${name}.`, 'bad'); }
}
function drawThumbs(t) {
  t.chips.replaceChildren(...t.files.map(f => { const c = el('span', 'fchip'); c.title = f; const x = btn('tx', null, () => { t.files = t.files.filter(q => q !== f); drawThumbs(t); footer(t); }, T`Bỏ ${f}`); x.append(svg('x')); c.append(fileIcon(f), el('span', '', f.split('/').pop()), x); return c; }));
  t.thumbs.hidden = !t.images.length;
  t.thumbs.replaceChildren(...t.images.map(i => { const d = el('div', 'thumb'), im = el('img'); im.src = `data:${i.type};base64,${i.data}`; im.alt = i.name; const x = btn('tx', null, () => { t.images = t.images.filter(q => q !== i); drawThumbs(t); footer(t); }, T('Bỏ ảnh này')); x.append(svg('x')); d.append(im, x); return d; }));
}
