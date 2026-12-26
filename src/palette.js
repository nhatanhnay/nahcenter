'use strict';
// Bảng lệnh của ô nhập (nút / hoặc gõ /), quay lại, lưu câu trả lời, xuất hội thoại, MCP.
let styles = [], flags = { switchModelsOnFlag: true }, marks = {};

// ================= bảng lệnh =================
function sections(t) {
  const p = byId(t.pid), g = isGpt(t), row = g ? null : modelRow(t.model), levels = levelsOf(t);
  const level = t.effort || t.effortNow, say = c => () => submit(t, c), conf = f => () => openDocs(p, f);
  return [
    [T('Ngữ cảnh'), [
      { label: T('Đính kèm file'), find: 'attach upload anh', act: async () => attach(t, await nah.chatPickFiles(p.path)) },
      { label: T('Nhắc file trong project'), sub: '@', find: 'mention file', act: () => { const s = t.ta.value; t.ta.value = s + (s && !/\s$/.test(s) ? ' ' : '') + '@'; t.ta.focus(); suggest(t); } },
    ]],
    [T('Phiên'), [
      { label: T('Quay lại'), sub: g ? T('Hội thoại') : T('Code và hội thoại'), find: 'rewind undo', act: () => rewindList(t) },
      { label: T('Câu trả lời đã lưu'), sub: (marks[t.sid] || []).length ? T`${marks[t.sid].length} mục` : T('Lưu bằng nút khi rê chuột vào câu trả lời'), find: 'bookmarks', act: () => markList(t) },
      { label: T('Xuất hội thoại'), sub: T('Chép hoặc lưu thành file'), find: 'export copy', act: () => exportMenu(t) },
      { label: T('Phiên cũ'), sub: 'Ctrl+Shift+H', find: 'resume history', act: () => historyMenu(p, t.bSlash) },
      { label: T('Nén hội thoại'), sub: T('Giải phóng ngữ cảnh'), find: 'compact', act: say('/compact') },
      { label: T('Xóa ngữ cảnh'), sub: T('Bắt đầu lại, hội thoại cũ vẫn trong lịch sử'), find: 'clear session new', act: say('/clear') },
    ]],
    ['Model', [
      { label: T('Đổi model'), value: modelName(t.model, t), find: 'model switch', act: () => modelMenu(t) },
      ...(levels.length ? [{ label: 'Effort', value: '', find: 'effort suy nghi', slide: { levels, at: Math.max(0, levels.indexOf(level)), known: levels.includes(level), set: v => setEffort(t, v) } }] : []),
      ...(t.ultraOk !== false ? [{ label: 'Ultracode', sub: T('Chia việc lớn cho nhiều agent, tốn usage hơn'), find: 'workflow', on: () => !!t.ultra, flip: v => setUltra(t, v) }] : []),
      ...(row?.supportsThinkingOff ? [{ label: T('Suy nghĩ trước khi trả lời'), find: 'thinking', on: () => t.think !== false, flip: async v => { t.think = v; const r = await nah.chatFlags(t.id, { alwaysThinkingEnabled: v }); if (r.error) toast(r.error); } }] : []),
      ...(g ? [] : [SWITCH.hints, SWITCH.flagged]),
      SWITCH.go,
    ]],
    [T('Tùy chỉnh'), [
      { label: T('File hướng dẫn'), sub: g ? 'AGENTS.md, CLAUDE.md' : 'CLAUDE.md, rules, skills', find: 'instructions claude.md memory', act: () => openDocs(p) },
      ...(g ? [] : [{ label: T('Kết nối MCP'), find: 'mcp server', act: () => mcpMenu(t) },
      { label: T('Kiểu trả lời'), value: t.style && t.style !== 'default' ? t.style : '', find: 'output style', act: () => styleMenu(t) },
      { label: T('Quyền và hook của project'), sub: '.claude/settings.local.json', find: 'permissions hooks settings', act: conf('.claude/settings.local.json') }]),
      { label: T`Khi nào ${who(t)} cần hỏi bạn`, value: MODES.find(m => m[0] === t.mode)?.[1] || '', find: 'permission mode auto plan', act: () => modeMenu(t) },
      ...(g ? [] : [{ label: 'Remote Control', value: { connected: T('Đang bật'), connecting: T('Đang nối'), failed: T('Chưa bật được') }[t.rc?.state] || T('Tắt'), find: 'remote', act: () => remoteMenu(t) }]),
      { label: T('Khi bấm link'), value: LINKS[linkMode], find: 'link browser trinh duyet web', act: () => linkMenu(t) },
      SWITCH.notify,
      { label: T('Hoạt động'), sub: 'Ctrl+Shift+A', find: 'agent ram cpu card gpu tasks output file hoat dong', act: () => t.map || toggleMap(t) },
    ]],
    [T('Tài khoản'), g ? [{ label: T('Đổi tài khoản ChatGPT'), sub: T`Cho mọi project ${inPlace(p)}`, value: gptAcctOf(p).email || (gptAcctOf(p).key ? 'API key' : ''), find: 'login logout account dang nhap email', act: () => gptLogin(p) }] : [
      { label: T('Usage chi tiết'), find: 'usage cost', act: say('/usage') },
      { label: T('Đổi tài khoản'), sub: T`Cho mọi project ${inPlace(p)}`, value: acctOf(p).email || (acctOf(p).key ? 'API key' : ''), find: 'login logout account dang nhap email', act: () => login(p) },
    ]],
    [T('Lệnh'), (g ? gptCommands : commands).map(c => ({ label: (c.skill ? '$' : '/') + c.name, sub: c.description, find: '', cmd: c }))],
  ];
}
const plainVi = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

function openPal(t, typed) {
  if (!t.pal) { t.pal = el('div', 'pal'); t.pal.setAttribute('role', 'dialog'); t.pal.setAttribute('aria-label', T('Bảng lệnh')); t.ac.before(t.pal); t.pal.hidden = true; }
  const P = t.pal; P.typed = typed; P.hidden = false; t.ac.hidden = true;
  if (!P.input) { P.input = el('input', 'palq'); P.input.placeholder = T('Lọc lệnh…'); P.input.setAttribute('aria-label', T('Lọc lệnh')); P.list = el('div', 'pall'); P.append(P.input, P.list);
    P.input.oninput = () => fillPal(t, P.input.value); P.input.onkeydown = e => { if (!e.isComposing) palKey(t, e); };
    P.addEventListener('focusout', () => setTimeout(() => { if (!P.hidden && !P.contains(document.activeElement) && !(P.typed && document.activeElement === t.ta)) closePal(t); }, 120)); }
  P.input.hidden = typed; if (!typed) P.input.value = '';
  fillPal(t, typed ? t.ta.value.slice(1) : ''); if (!typed) P.input.focus();
}
function closePal(t, focus) { if (!t.pal || t.pal.hidden) return; t.pal.hidden = true; if (focus) t.ta.focus(); }
function fillPal(t, q) {
  const P = t.pal, k = plainVi(q.trim()), out = []; P.rows = [];
  let secs = sections(t).map(([title, rows]) => [title, k ? rows.filter(r => plainVi(`${r.label} ${r.find} ${r.cmd ? '' : r.sub || ''}`).includes(k)) : rows]);
  if (k) for (const s of secs) if (s[0] === T('Lệnh')) s[1].sort((a, b) => b.cmd.name.startsWith(k) - a.cmd.name.startsWith(k));
  if (k && P.typed) secs = [...secs.filter(s => s[0] === T('Lệnh')), ...secs.filter(s => s[0] !== T('Lệnh'))];       // đang gõ /ten-lenh thì lệnh đứng trước
  for (const [title, rows] of secs) {
    if (!rows.length) continue; out.push(el('div', 'palh', title));
    for (const r of rows) {
      const e = el('div', 'palr' + (r.cmd ? ' cmd' : '')); e.setAttribute('role', r.flip ? 'switch' : 'option'); e.append(el('span', 'pl', r.label));
      if (r.slide) slider(e, r); else { e.append(el('span', 'dim ps', r.sub || '')); if (r.value) e.append(el('span', 'pv', r.value)); }
      if (r.flip) { const s = el('i', 'sw'); e.append(s); e.setAttribute('aria-checked', !!r.on()); }
      e.onmousedown = m => { if (!r.slide) m.preventDefault(); }; e.onclick = m => { if (!r.slide) runPal(t, r, e); }; e.onmousemove = () => pick_(P, P.rows.findIndex(x => x.r === r), true);
      P.rows.push({ e, r }); out.push(e);
    }
  }
  P.list.replaceChildren(...(out.length ? out : [el('p', 'dim', T('Không có lệnh nào khớp.'))])); P.list.scrollTop = 0; pick_(P, 0);
}
function pick_(P, i, mouse) { if (!P.rows.length || i < 0) return; P.i = i; P.rows.forEach((x, k) => x.e.classList.toggle('on', k === i)); if (!mouse) { if (i === 0) P.list.scrollTop = 0; else P.rows[i].e.scrollIntoView({ block: 'nearest' }); } }
function slider(e, r) {
  const s = r.slide, name = effortName, now = el('span', 'dim ps', s.known ? name(s.levels[s.at]) : T('Mặc định của model')), inp = el('input', 'range');
  inp.type = 'range'; inp.min = 0; inp.max = s.levels.length - 1; inp.step = 1; inp.value = s.at; inp.tabIndex = -1; inp.setAttribute('aria-label', 'Effort'); inp.style.setProperty('--n', s.levels.length - 1);
  const paint_ = () => { inp.style.setProperty('--at', inp.value); inp.setAttribute('aria-valuetext', name(s.levels[inp.value])); }; paint_();
  inp.oninput = () => { paint_(); now.textContent = name(s.levels[inp.value]); }; inp.onchange = () => s.set(s.levels[inp.value]);
  e.append(now, inp); r.nudge = d => { const v = Math.max(0, Math.min(s.levels.length - 1, +inp.value + d)); if (v !== +inp.value || !s.known) { s.known = true; inp.value = v; inp.oninput(); inp.onchange(); } };
}
function palKey(t, e) {
  const P = t.pal, x = P.rows[P.i];
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return closePal(t, true); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return pick_(P, (P.i + (e.key === 'ArrowDown' ? 1 : P.rows.length - 1)) % P.rows.length); }
  if (!x) return;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && x.r.slide) { e.preventDefault(); return x.r.nudge(e.key === 'ArrowRight' ? 1 : -1); }
  if (e.key === 'Tab' && x.r.cmd && !e.shiftKey) { e.preventDefault(); return putCmd(t, x.r.cmd); }
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); runPal(t, x.r, x.e); }
}
function putCmd(t, c) { closePal(t); const rest = t.pal.typed ? '' : t.ta.value; t.ta.value = `${c.skill ? '$' : '/'}${c.name} ${rest}`; t.ta.focus(); t.ta.setSelectionRange(c.name.length + 2, c.name.length + 2); footer(t); }
function runPal(t, r, e) {
  if (r.slide) return;
  if (/^(effort|model)$/.test(r.cmd?.name)) { const typed = t.pal.typed; closePal(t, true); if (typed) t.ta.value = ''; return void submit(t, '/' + r.cmd.name); }      // hai lệnh này có nút riêng trên thanh
  if (r.flip) { const v = !r.on(); e.setAttribute('aria-checked', v); return void r.flip(v); }        // bật tắt thì giữ bảng mở
  if (r.cmd?.skill) return putCmd(t, r.cmd);
  if (r.cmd && r.cmd.argumentHint && !/^\[|^<optional/.test(r.cmd.argumentHint)) return putCmd(t, r.cmd);      // lệnh cần tham số
  const typed = t.pal.typed; closePal(t, true); if (typed) { t.ta.value = ''; footer(t); }
  if (r.cmd) submit(t, '/' + r.cmd.name); else r.act();
}
async function setUltra(t, v) {
  if (!await start_(t)) return; t.ultra = v; const r = await nah.chatFlags(t.id, { ultracode: v }), s = await nah.chatState(t.id);
  if (r.error || (v && s && s.ultracode === false)) { t.ultra = false; toast(r.error || T('Model hoặc gói hiện tại chưa dùng được Ultracode.')); if (!t.pal.hidden) fillPal(t, t.pal.typed ? t.ta.value.slice(1) : t.pal.input.value); }
  footer(t);
}

// ================= quay lại =================
const prompts = t => t.trail.filter(x => x.prompt != null);
function rewindList(t) {
  const l = prompts(t).slice(-40).reverse();
  openMenu(t.bSlash, l.length ? [{ title: T('Quay về trước tin nhắn nào?') }, ...l.map(x => [x.prompt.split('\n')[0].slice(0, 90) || T('(ảnh)'), () => rewindMenu(t, x.uuid, t.bSlash)])] : [{ title: T('Phiên này chưa có tin nhắn nào') }]);
}
async function rewindMenu(t, uuid, anchor) {
  if (t.working) return toast(T`${who(t)} đang làm việc. Dừng lại hoặc đợi xong rồi quay lại.`);
  const x = t.trail.find(q => q.uuid === uuid); if (!x || !await start_(t)) return;
  const d = await nah.chatRewind(t.id, uuid, true), n = d.canRewind && d.filesChanged?.length || 0, what = n ? `${n} file, +${d.insertions || 0} −${d.deletions || 0}` : '';
  openMenu(anchor?.isConnected ? anchor : t.bSlash, [
    { title: T('Quay về trước tin nhắn này'), sub: x.prompt.split('\n')[0].slice(0, 80) },
    ...(n ? [[T('Khôi phục code'), () => rewindCode(t, uuid, d), what]] : []),
    [T('Quay lại hội thoại'), () => forkAt(t, uuid, true), T('Giữ nguyên code')],
    ...(n ? [[T('Khôi phục cả hai'), async () => { if (await rewindCode(t, uuid, d)) forkAt(t, uuid, true); }, T('Code và hội thoại')]] : []),
    [T('Tách thành phiên mới từ đây'), () => forkAt(t, uuid, false), T('Phiên này giữ nguyên')],
    ...(n ? [] : [null, { title: '', sub: isGpt(t) ? T('Codex không giữ bản cũ của file nên chỉ quay lại được hội thoại.') : T('Không có thay đổi file nào để khôi phục từ điểm này.') }]),
  ]);
}
async function rewindCode(t, uuid, d) {
  const p = byId(t.pid), names = d.filesChanged.map(f => where(p, f).rel);
  if (!await nah.confirm(T`Đưa ${names.length} file về trạng thái trước tin nhắn này?`, T`${names.slice(0, 8).join('\n')}${names.length > 8 ? T`\nvà ${names.length - 8} file khác` : ''}\n\nMọi thay đổi sau thời điểm đó trong các file này sẽ mất, kể cả phần bạn tự sửa. File chỉ bị đổi bằng lệnh terminal thì không khôi phục được.`, T('Khôi phục'))) return false;
  const r = await nah.chatRewind(t.id, uuid, false);
  if (!r.canRewind) { toast(r.error || T('Không khôi phục được code.')); return false; }
  note(t, T`Đã khôi phục ${names.length} file về trước tin nhắn "${t.trail.find(q => q.uuid === uuid)?.prompt.split('\n')[0].slice(0, 50)}"${r.skippedLinks ? T`, bỏ qua ${r.skippedLinks} file là liên kết` : ''}`); return true;
}
// hội thoại gốc không bị sửa: Claude Code tạo một bản sao dừng ngay trước tin nhắn đó
function forkAt(t, uuid, replace) {
  const p = byId(t.pid), i = t.trail.findIndex(q => q.uuid === uuid), before = t.trail[i - 1]?.uuid, text = t.trail[i].prompt;
  const n = newChat(p, { ai: t.ai, model: t.model, effort: t.effort, mode: t.mode, title: before ? t.title : '', fork: before ? { sid: t.sid, at: before } : null }, true);
  p.terms.pop(); const at = p.terms.indexOf(t); p.terms.splice(at + 1, 0, n);
  if (replace) { dispose(t); p.terms.splice(at, 1); }
  p.cur = p.terms.indexOf(n); n.ta.value = text; save(); render(); footer(n); focusActive();
  if (replace) toast(T('Hội thoại đầy đủ vẫn nằm trong Phiên cũ.'));
}

// ================= câu trả lời đã lưu, xuất =================
function decorate(t, s, uuid) {
  if (!uuid || s.querySelector('.acts')) return; s.dataset.uuid = uuid; const text = () => s.querySelector('.md')?.innerText || '';
  const a = el('div', 'acts'), c = btn('icon', null, () => copyFrom(c, s.raw || text()), T('Chép câu trả lời')), b = btn('icon mk', null, () => { const l = marks[t.sid] ||= [], i = l.findIndex(m => m.uuid === uuid); i >= 0 ? l.splice(i, 1) : l.push({ uuid, text: text().replace(/\s+/g, ' ').slice(0, 120) }); if (!l.length) delete marks[t.sid]; nah.save({ marks }); show_(); }, T('Lưu câu trả lời'));
  const show_ = () => { const on = !!(marks[t.sid] || []).find(m => m.uuid === uuid); b.setAttribute('aria-pressed', on); s.classList.toggle('marked', on); }; c.append(svg('copy')); b.append(svg('bookmark')); a.append(c, b); s.append(a); show_();
  s.classList.toggle('codetop', /^\s*(```|~~~)/.test(s.raw || ''));      // mở đầu bằng khối mã: hai nút này đứng phía trên khối, để không đè lên nút chép của nó
}
function markList(t) {
  const l = marks[t.sid] || [];
  openMenu(t.bSlash, l.length ? [{ title: T('Câu trả lời đã lưu trong phiên này') }, ...l.map(m => [m.text, async () => { const find = () => t.col.querySelector(`[data-uuid="${m.uuid}"]`); while (!find() && await loadOlder(t)); const s = find(); if (s) bring(s); else toast(T('Không tìm thấy câu trả lời này trong phiên.')); }])] : [{ title: T('Chưa lưu câu trả lời nào'), sub: T('Rê chuột vào một câu trả lời rồi bấm biểu tượng đánh dấu.') }]);
}
async function exportText(t) {
  const p = byId(t.pid), h = await nah.chatHistory(t.sid, p.path, true), out = [`# ${label(t)}`, `${p.name}, ${new Date().toLocaleString(LOC.time)}`];
  for (const m of h.messages) {
    const c = m.message?.content, bs = typeof c === 'string' ? [{ type: 'text', text: c }] : c || [];
    if (m.type === 'user') { const r = relayOf(t, textOf(c), m.origin); if (r) { out.push(...r.map(x => `### ${x.title}\n\n${x.body}`)); continue; } if (m.is_meta) continue; }
    for (const b of bs) {
      if (b.type === 'text') { const s = m.type === 'user' ? cleanUser(b.text) : b.text; if (s?.trim() && !/^\[Request interrupted/.test(s)) out.push(m.type === 'user' ? T`## Bạn\n\n${s}` : s); }
      else if (b.type === 'tool_use') out.push(`> ${brief(p, { name: b.name, input: b.input || {} }).replace(/\n/g, ' ')}`);
    }
  }
  return out.join('\n\n') + '\n';
}
function exportMenu(t) {
  if (!t.sid) return toast(T('Phiên này chưa có nội dung.'));
  openMenu(t.bSlash, [{ title: T('Xuất hội thoại') }, [T('Chép vào clipboard'), async () => { navigator.clipboard.writeText(await exportText(t)); toast(T('Đã chép hội thoại.')); }],
    [T('Lưu thành file .md'), async () => { const r = await nah.saveText(byId(t.pid).path, `${label(t).replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'hoi-thoai'}.md`, await exportText(t)); if (r) toast(T`Đã lưu ${r}`); }]]);
}

// ================= MCP, kiểu trả lời =================
async function mcpMenu(t) {
  if (!await start_(t)) return; const p = byId(t.pid), l = await nah.chatMcp(t.id), S = { connected: T('Đã nối'), failed: T('Lỗi'), 'needs-auth': T('Cần đăng nhập'), pending: T('Đang nối'), disabled: T('Đã tắt') };
  const act = async (name, what) => { const r = await nah.chatMcpSet(t.id, name, what); toast(r.error || { on: T`Đã bật ${name}`, off: T`Đã tắt ${name}`, again: T`Đang nối lại ${name}` }[what]); };
  const one = s => openMenu(t.bSlash, [{ title: s.name, sub: s.error || `${S[s.status] || s.status}${s.tools?.length ? T`, ${s.tools.length} công cụ` : ''}` },
    s.status === 'disabled' ? [T('Bật'), () => act(s.name, 'on')] : [T('Tắt'), () => act(s.name, 'off')], ...(s.status !== 'disabled' ? [[T('Nối lại'), () => act(s.name, 'again')]] : []),
    ...(s.status === 'needs-auth' ? [[T('Đăng nhập trong terminal'), () => newTerm(p, { cmd: 'claude', name: 'Claude Code' }), T('Gõ /mcp khi Claude mở')]] : [])]);
  openMenu(t.bSlash, [{ title: l.length ? T('MCP server của phiên này') : T('Chưa có MCP server nào') }, ...l.map(s => [s.name, () => one(s), S[s.status] || s.status]), null, [T('Sửa .mcp.json của project'), () => openDocs(p, '.mcp.json')]]);
}
async function styleMenu(t) {
  if (!await start_(t)) return;
  openMenu(t.bSlash, [{ title: T('Kiểu trả lời'), sub: T('Lưu cho project này') }, ...styles.map(s => [s === 'default' ? T('Mặc định') : s, async () => { const r = await nah.chatStyle(t.id, s); if (r.error) return toast(r.error); t.style = s; note(t, T`Kiểu trả lời: ${s === 'default' ? T('Mặc định') : s}`); }, '', s === (t.style || 'default')])]);
}
