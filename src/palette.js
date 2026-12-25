'use strict';
// Bảng lệnh của ô nhập (nút / hoặc gõ /), quay lại, lưu câu trả lời, xuất hội thoại, MCP.
let account = null, styles = [], flags = { switchModelsOnFlag: true }, marks = {};

// ================= bảng lệnh =================
function sections(t) {
  const p = byId(t.pid), row = modelRow(t.model), levels = row?.supportedEffortLevels || (row?.supportsEffort === false ? [] : EFFORT.map(e => e[0]));
  const level = t.effort || t.effortNow, say = c => () => submit(t, c), conf = f => () => openDocs(p, f);
  return [
    ['Ngữ cảnh', [
      { label: 'Đính kèm file', find: 'attach upload anh', act: async () => attach(t, await nah.chatPickFiles(p.path)) },
      { label: 'Nhắc file trong project', sub: '@', find: 'mention file', act: () => { const s = t.ta.value; t.ta.value = s + (s && !/\s$/.test(s) ? ' ' : '') + '@'; t.ta.focus(); suggest(t); } },
    ]],
    ['Phiên', [
      { label: 'Quay lại', sub: 'Code và hội thoại', find: 'rewind undo', act: () => rewindList(t) },
      { label: 'Câu trả lời đã lưu', sub: (marks[t.sid] || []).length ? `${marks[t.sid].length} mục` : 'Lưu bằng nút khi rê chuột vào câu trả lời', find: 'bookmarks', act: () => markList(t) },
      { label: 'Xuất hội thoại', sub: 'Chép hoặc lưu thành file', find: 'export copy', act: () => exportMenu(t) },
      { label: 'Phiên cũ', sub: 'Ctrl+Shift+H', find: 'resume history', act: () => historyMenu(p, t.bSlash) },
      { label: 'Nén hội thoại', sub: 'Giải phóng ngữ cảnh', find: 'compact', act: say('/compact') },
      { label: 'Xóa ngữ cảnh', sub: 'Bắt đầu lại, hội thoại cũ vẫn trong lịch sử', find: 'clear session new', act: say('/clear') },
    ]],
    ['Model', [
      { label: 'Đổi model', value: modelName(t.model), find: 'model switch', act: () => modelMenu(t) },
      ...(levels.length ? [{ label: 'Effort', value: '', find: 'effort suy nghi', slide: { levels, at: Math.max(0, levels.indexOf(level)), known: levels.includes(level), set: v => setEffort(t, v) } }] : []),
      ...(t.ultraOk !== false ? [{ label: 'Ultracode', sub: 'Chia việc lớn cho nhiều agent, tốn usage hơn', find: 'workflow', on: () => !!t.ultra, flip: v => setUltra(t, v) }] : []),
      ...(row?.supportsThinkingOff ? [{ label: 'Suy nghĩ trước khi trả lời', find: 'thinking', on: () => t.think !== false, flip: async v => { t.think = v; const r = await nah.chatFlags(t.id, { alwaysThinkingEnabled: v }); if (r.error) toast(r.error); } }] : []),
      { label: 'Tự đổi model khi tin nhắn bị gắn cờ', sub: 'Tắt thì phiên sẽ tạm dừng', find: 'flagged switch models', on: () => flags.switchModelsOnFlag, flip: v => { flags = { ...flags, switchModelsOnFlag: v }; nah.save({ flags }); for (const x of terms.values()) if (x.kind === 'chat' && x.live) nah.chatFlags(x.id, flags); } },
    ]],
    ['Tùy chỉnh', [
      { label: 'File hướng dẫn', sub: 'CLAUDE.md, rules, skills', find: 'instructions claude.md memory', act: () => openDocs(p) },
      { label: 'Kết nối MCP', find: 'mcp server', act: () => mcpMenu(t) },
      { label: 'Kiểu trả lời', value: t.style && t.style !== 'default' ? t.style : '', find: 'output style', act: () => styleMenu(t) },
      { label: 'Quyền và hook của project', sub: '.claude/settings.local.json', find: 'permissions hooks settings', act: conf('.claude/settings.local.json') },
      { label: 'Khi nào Claude cần hỏi bạn', value: MODES.find(m => m[0] === t.mode)?.[1] || '', find: 'permission mode auto plan', act: () => modeMenu(t) },
      { label: 'Remote Control', value: { connected: 'Đang bật', connecting: 'Đang nối', failed: 'Chưa bật được' }[t.rc?.state] || 'Tắt', find: 'remote', act: () => remoteMenu(t) },
      { label: 'Khi bấm link', value: LINKS[linkMode], find: 'link browser trinh duyet web', act: () => linkMenu(t) },
      { label: 'Thông báo của Windows', sub: 'Khi bạn đang ở app khác', find: 'notification toast', on: () => notifyOn, flip: v => { notifyOn = v; nah.save({ notify: v }); } },
      { label: 'Agent và RAM', sub: 'Ctrl+Shift+A', find: 'agent ram tasks', act: () => t.map || toggleMap(t) },
    ]],
    ['Tài khoản', [
      { label: 'Usage chi tiết', find: 'usage cost', act: say('/usage') },
      { label: 'Đổi tài khoản', value: account?.email || (account?.apiKeySource && account.apiKeySource !== 'none' ? 'API key' : ''), find: 'login logout account', act: () => login(p) },
    ]],
    ['Lệnh', commands.map(c => ({ label: '/' + c.name, sub: c.description, find: '', cmd: c }))],
  ];
}
const plainVi = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

function openPal(t, typed) {
  if (!t.pal) { t.pal = el('div', 'pal'); t.pal.setAttribute('role', 'dialog'); t.pal.setAttribute('aria-label', 'Bảng lệnh'); t.ac.before(t.pal); t.pal.hidden = true; }
  const P = t.pal; P.typed = typed; P.hidden = false; t.ac.hidden = true;
  if (!P.input) { P.input = el('input', 'palq'); P.input.placeholder = 'Lọc lệnh…'; P.input.setAttribute('aria-label', 'Lọc lệnh'); P.list = el('div', 'pall'); P.append(P.input, P.list);
    P.input.oninput = () => fillPal(t, P.input.value); P.input.onkeydown = e => { if (!e.isComposing) palKey(t, e); };
    P.addEventListener('focusout', () => setTimeout(() => { if (!P.hidden && !P.contains(document.activeElement) && !(P.typed && document.activeElement === t.ta)) closePal(t); }, 120)); }
  P.input.hidden = typed; if (!typed) P.input.value = '';
  fillPal(t, typed ? t.ta.value.slice(1) : ''); if (!typed) P.input.focus();
}
function closePal(t, focus) { if (!t.pal || t.pal.hidden) return; t.pal.hidden = true; if (focus) t.ta.focus(); }
function fillPal(t, q) {
  const P = t.pal, k = plainVi(q.trim()), out = []; P.rows = [];
  let secs = sections(t).map(([title, rows]) => [title, k ? rows.filter(r => plainVi(`${r.label} ${r.find} ${r.cmd ? '' : r.sub || ''}`).includes(k)) : rows]);
  if (k) for (const s of secs) if (s[0] === 'Lệnh') s[1].sort((a, b) => b.cmd.name.startsWith(k) - a.cmd.name.startsWith(k));
  if (k && P.typed) secs = [...secs.filter(s => s[0] === 'Lệnh'), ...secs.filter(s => s[0] !== 'Lệnh')];       // đang gõ /ten-lenh thì lệnh đứng trước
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
  P.list.replaceChildren(...(out.length ? out : [el('p', 'dim', 'Không có lệnh nào khớp.')])); P.list.scrollTop = 0; pick_(P, 0);
}
function pick_(P, i, mouse) { if (!P.rows.length || i < 0) return; P.i = i; P.rows.forEach((x, k) => x.e.classList.toggle('on', k === i)); if (!mouse) { if (i === 0) P.list.scrollTop = 0; else P.rows[i].e.scrollIntoView({ block: 'nearest' }); } }
function slider(e, r) {
  const s = r.slide, name = v => EFFORT.find(x => x[0] === v)?.[1] || v, now = el('span', 'dim ps', s.known ? name(s.levels[s.at]) : 'Mặc định của model'), inp = el('input', 'range');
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
function putCmd(t, c) { closePal(t); const rest = t.pal.typed ? '' : t.ta.value; t.ta.value = `/${c.name} ${rest}`; t.ta.focus(); t.ta.setSelectionRange(c.name.length + 2, c.name.length + 2); grow(t); footer(t); }
function runPal(t, r, e) {
  if (r.slide) return;
  if (r.flip) { const v = !r.on(); e.setAttribute('aria-checked', v); return void r.flip(v); }        // bật tắt thì giữ bảng mở
  if (r.cmd && r.cmd.argumentHint && !/^\[|^<optional/.test(r.cmd.argumentHint)) return putCmd(t, r.cmd);      // lệnh cần tham số
  const typed = t.pal.typed; closePal(t, true); if (typed) { t.ta.value = ''; grow(t); footer(t); }
  if (r.cmd) submit(t, '/' + r.cmd.name); else r.act();
}
async function setUltra(t, v) {
  if (!await start_(t)) return; t.ultra = v; const r = await nah.chatFlags(t.id, { ultracode: v }), s = await nah.chatState(t.id);
  if (r.error || (v && s && s.ultracode === false)) { t.ultra = false; toast(r.error || 'Model hoặc gói hiện tại chưa dùng được Ultracode.'); if (!t.pal.hidden) fillPal(t, t.pal.typed ? t.ta.value.slice(1) : t.pal.input.value); }
  footer(t);
}

// ================= quay lại =================
const prompts = t => t.trail.filter(x => x.prompt != null);
function rewindList(t) {
  const l = prompts(t).slice(-40).reverse();
  openMenu(t.bSlash, l.length ? [{ title: 'Quay về trước tin nhắn nào?' }, ...l.map(x => [x.prompt.split('\n')[0].slice(0, 90) || '(ảnh)', () => rewindMenu(t, x.uuid, t.bSlash)])] : [{ title: 'Phiên này chưa có tin nhắn nào' }]);
}
async function rewindMenu(t, uuid, anchor) {
  if (t.working) return toast('Claude đang làm việc. Dừng lại hoặc đợi xong rồi quay lại.');
  const x = t.trail.find(q => q.uuid === uuid); if (!x || !await start_(t)) return;
  const d = await nah.chatRewind(t.id, uuid, true), n = d.canRewind && d.filesChanged?.length || 0, what = n ? `${n} file, +${d.insertions || 0} −${d.deletions || 0}` : '';
  openMenu(anchor?.isConnected ? anchor : t.bSlash, [
    { title: 'Quay về trước tin nhắn này', sub: x.prompt.split('\n')[0].slice(0, 80) },
    ...(n ? [['Khôi phục code', () => rewindCode(t, uuid, d), what]] : []),
    ['Quay lại hội thoại', () => forkAt(t, uuid, true), 'Giữ nguyên code'],
    ...(n ? [['Khôi phục cả hai', async () => { if (await rewindCode(t, uuid, d)) forkAt(t, uuid, true); }, 'Code và hội thoại']] : []),
    ['Tách thành phiên mới từ đây', () => forkAt(t, uuid, false), 'Phiên này giữ nguyên'],
    ...(n ? [] : [null, { title: '', sub: 'Không có thay đổi file nào để khôi phục từ điểm này.' }]),
  ]);
}
async function rewindCode(t, uuid, d) {
  const p = byId(t.pid), names = d.filesChanged.map(f => where(p, f).rel);
  if (!await nah.confirm(`Đưa ${names.length} file về trạng thái trước tin nhắn này?`, `${names.slice(0, 8).join('\n')}${names.length > 8 ? `\nvà ${names.length - 8} file khác` : ''}\n\nMọi thay đổi sau thời điểm đó trong các file này sẽ mất, kể cả phần bạn tự sửa. File chỉ bị đổi bằng lệnh terminal thì không khôi phục được.`, 'Khôi phục')) return false;
  const r = await nah.chatRewind(t.id, uuid, false);
  if (!r.canRewind) { toast(r.error || 'Không khôi phục được code.'); return false; }
  note(t, `Đã khôi phục ${names.length} file về trước tin nhắn "${t.trail.find(q => q.uuid === uuid)?.prompt.split('\n')[0].slice(0, 50)}"${r.skippedLinks ? `, bỏ qua ${r.skippedLinks} file là liên kết` : ''}`); return true;
}
// hội thoại gốc không bị sửa: Claude Code tạo một bản sao dừng ngay trước tin nhắn đó
function forkAt(t, uuid, replace) {
  const p = byId(t.pid), i = t.trail.findIndex(q => q.uuid === uuid), before = t.trail[i - 1]?.uuid, text = t.trail[i].prompt;
  const n = newChat(p, { model: t.model, effort: t.effort, mode: t.mode, title: before ? t.title : '', fork: before ? { sid: t.sid, at: before } : null }, true);
  p.terms.pop(); const at = p.terms.indexOf(t); p.terms.splice(at + 1, 0, n);
  if (replace) { dispose(t); p.terms.splice(at, 1); }
  p.cur = p.terms.indexOf(n); n.ta.value = text; save(); render(); grow(n); footer(n); focusActive();
  if (replace) toast('Hội thoại đầy đủ vẫn nằm trong Phiên cũ.');
}

// ================= câu trả lời đã lưu, xuất =================
function decorate(t, s, uuid) {
  if (!uuid || s.querySelector('.acts')) return; s.dataset.uuid = uuid; const text = () => s.querySelector('.md')?.innerText || '';
  const a = el('div', 'acts'), c = btn('icon', null, () => { navigator.clipboard.writeText(s.raw || text()); c.classList.add('ok'); setTimeout(() => c.classList.remove('ok'), 1200); }, 'Chép câu trả lời'), b = btn('icon mk', null, () => { const l = marks[t.sid] ||= [], i = l.findIndex(m => m.uuid === uuid); i >= 0 ? l.splice(i, 1) : l.push({ uuid, text: text().replace(/\s+/g, ' ').slice(0, 120) }); if (!l.length) delete marks[t.sid]; nah.save({ marks }); show_(); }, 'Lưu câu trả lời');
  const show_ = () => { const on = !!(marks[t.sid] || []).find(m => m.uuid === uuid); b.setAttribute('aria-pressed', on); s.classList.toggle('marked', on); }; c.append(svg(CI.copy)); b.append(svg('M4.5 2.5h7v11L8 11l-3.5 2.5z')); a.append(c, b); s.append(a); show_();
}
function markList(t) {
  const l = marks[t.sid] || [];
  openMenu(t.bSlash, l.length ? [{ title: 'Câu trả lời đã lưu trong phiên này' }, ...l.map(m => [m.text, () => { const s = t.col.querySelector(`[data-uuid="${m.uuid}"]`); if (!s) return toast('Câu trả lời này nằm ở phần cũ, chưa hiện trong khung chat.'); s.scrollIntoView({ block: 'center' }); s.classList.remove('flash'); void s.offsetWidth; s.classList.add('flash'); }])] : [{ title: 'Chưa lưu câu trả lời nào', sub: 'Rê chuột vào một câu trả lời rồi bấm biểu tượng đánh dấu.' }]);
}
async function exportText(t) {
  const p = byId(t.pid), h = await nah.chatHistory(t.sid, p.path, true), out = [`# ${label(t)}`, `${p.name}, ${new Date().toLocaleString('vi-VN')}`];
  for (const m of h.messages) {
    const c = m.message?.content, bs = typeof c === 'string' ? [{ type: 'text', text: c }] : c || [];
    for (const b of bs) {
      if (b.type === 'text') { const s = m.type === 'user' ? cleanUser(b.text) : b.text; if (s?.trim() && !/^\[Request interrupted/.test(s)) out.push(m.type === 'user' ? `## Bạn\n\n${s}` : s); }
      else if (b.type === 'tool_use') out.push(`> ${brief(p, { name: b.name, input: b.input || {} }).replace(/\n/g, ' ')}`);
    }
  }
  return out.join('\n\n') + '\n';
}
function exportMenu(t) {
  if (!t.sid) return toast('Phiên này chưa có nội dung.');
  openMenu(t.bSlash, [{ title: 'Xuất hội thoại' }, ['Chép vào clipboard', async () => { navigator.clipboard.writeText(await exportText(t)); toast('Đã chép hội thoại.'); }],
    ['Lưu thành file .md', async () => { const r = await nah.saveText(byId(t.pid).path, `${label(t).replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'hoi-thoai'}.md`, await exportText(t)); if (r) toast(`Đã lưu ${r}`); }]]);
}

// ================= MCP, kiểu trả lời =================
async function mcpMenu(t) {
  if (!await start_(t)) return; const p = byId(t.pid), l = await nah.chatMcp(t.id), S = { connected: 'Đã nối', failed: 'Lỗi', 'needs-auth': 'Cần đăng nhập', pending: 'Đang nối', disabled: 'Đã tắt' };
  const act = async (name, what) => { const r = await nah.chatMcpSet(t.id, name, what); toast(r.error || { on: `Đã bật ${name}`, off: `Đã tắt ${name}`, again: `Đang nối lại ${name}` }[what]); };
  const one = s => openMenu(t.bSlash, [{ title: s.name, sub: s.error || `${S[s.status] || s.status}${s.tools?.length ? `, ${s.tools.length} công cụ` : ''}` },
    s.status === 'disabled' ? ['Bật', () => act(s.name, 'on')] : ['Tắt', () => act(s.name, 'off')], ...(s.status !== 'disabled' ? [['Nối lại', () => act(s.name, 'again')]] : []),
    ...(s.status === 'needs-auth' ? [['Đăng nhập trong terminal', () => newTerm(p, { cmd: 'claude', name: 'Claude Code' }), 'Gõ /mcp khi Claude mở']] : [])]);
  openMenu(t.bSlash, [{ title: l.length ? 'MCP server của phiên này' : 'Chưa có MCP server nào' }, ...l.map(s => [s.name, () => one(s), S[s.status] || s.status]), null, ['Sửa .mcp.json của project', () => openDocs(p, '.mcp.json')]]);
}
async function styleMenu(t) {
  if (!await start_(t)) return;
  openMenu(t.bSlash, [{ title: 'Kiểu trả lời', sub: 'Lưu cho project này' }, ...styles.map(s => [s === 'default' ? 'Mặc định' : s, async () => { const r = await nah.chatStyle(t.id, s); if (r.error) return toast(r.error); t.style = s; note(t, `Kiểu trả lời: ${s === 'default' ? 'Mặc định' : s}`); }, '', s === (t.style || 'default')])]);
}
