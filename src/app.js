'use strict';
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// phần chữ viết sẵn trong index.html
if (T.lang() !== 'vi') { for (const e of document.body.querySelectorAll('[title],[aria-label]')) for (const a of ['title', 'aria-label']) if (e.hasAttribute(a)) e.setAttribute(a, T(e.getAttribute(a))); for (const e of document.body.querySelectorAll('button>span')) if (e.childElementCount === 0) e.textContent = T(e.textContent); }

let projects = [];               // {id,path,name,branch,missing,terms,cur}
let slots = [null];              // id project ở từng ô
let active = 0;                  // ô đang dùng
let distros = [];
let shells = [], tools = [], shellId = null, hasCode = false, win = false, build = 0;
let nextId = 1;
const terms = new Map();
const byId = id => projects.find(p => p.id === id);
const curTerm = p => p && p.terms[p.cur];
const activeProject = () => byId(slots[active]);

// ================= trạng thái terminal =================
// run : đang in ra liên tục      need: có câu hỏi hoặc chuông, chờ bạn
// done: vừa ngừng in, bạn chưa xem    idle: không có gì mới
const RANK = { idle: 0, done: 1, run: 2, need: 3 };
const LABEL = { need: T('Cần bạn'), run: T('Đang chạy'), done: T('Có kết quả mới'), idle: '' };
const ASK = /\(y\/n\)|\[y\/n\]|\(yes\/no|do you want|would you like|proceed\?|❯\s*1\.|›\s*1\.|press (enter|any key)|password.*:\s*$/im;
const statusOf = p => p.terms.reduce((s, t) => RANK[t.status] > RANK[s] ? t.status : s, 'idle');
const visible = t => { const p = byId(t.pid); return slots.includes(t.pid) && curTerm(p) === t && document.hasFocus(); };

function tail(t, n) {
  const b = t.x.buffer.active, out = [];
  for (let i = b.baseY + b.cursorY + 6; i >= 0 && out.length < n; i--) {
    const s = b.getLine(i)?.translateToString(true).trim();
    if (s && /[\p{L}\p{N}]/u.test(s)) out.unshift(s);
  }
  return out;
}
// dòng đáng đọc nhất để hiện ở cột trái: câu hỏi nếu đang chờ, còn lại là dòng nội dung cuối
function gist(t) {
  if (t.kind === 'chat') return t.line || t.activity;
  const lines = tail(t, 14);
  const clean = l => l.replace(/^[^\p{L}\p{N}(]+/u, '').replace(/[\s│|]+$/, '');
  const pickd = t.status === 'need' ? lines.findLast(l => /\?\s*[│|]?$|\(y\/n|\[y\/n/i.test(l) && !/shortcuts/i.test(l))
    : lines.findLast(l => !/[$#>%❯]$|\? for shortcuts|shift\+tab|^[>❯$]/i.test(l));
  return clean(pickd || '');
}
// Tiêu đề do chương trình đặt (Claude Code, Codex...). Bỏ ký hiệu xoay ở đầu,
// và bỏ tiêu đề mặc định của shell như đường dẫn hay user@máy.
function cleanTitle(raw) {
  const s = raw.replace(/^[^\p{L}\p{N}([/~\\]+/u, '').trim();
  if (/^([a-z]:[\\/]|[/~\\])|\.(exe|cmd|bat)\b|^\S+@\S+:|^MINGW|^(administrator: *)?(windows powershell|powershell|pwsh|command prompt|bash|zsh|cmd|wsl|node)\b.{0,12}$/i.test(s)) return '';
  return s;
}
// thứ tự ưu tiên: tên bạn tự đặt, tiêu đề phiên, tên shell
function label(t) {
  if (t.custom || t.title) return t.custom || t.title;
  const same = byId(t.pid).terms.filter(q => q.name === t.name && !q.custom && !q.title);
  return same.length > 1 ? `${t.name} ${same.indexOf(t) + 1}` : t.name;
}
function rename(t, tab) {
  const span = tab.querySelector('span'), inp = el('input');
  inp.value = label(t); inp.setAttribute('aria-label', T('Tên terminal'));
  let done = false;
  const end = ok => {
    if (done) return; done = true;
    const v = inp.value.trim();
    if (ok && v !== label(t)) {                  // để trống: quay về tên tự động
      t.custom = v;
      if (t.kind === 'chat') { if (t.sid && v) nah.chatRename(t.sid, v, byId(t.pid).path); save(); }
    }
    inp.replaceWith(span); paint(); focusActive();
  };
  inp.onkeydown = e => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter'); } };
  inp.onblur = () => end(true);
  inp.onclick = inp.ondblclick = e => e.stopPropagation();
  span.replaceWith(inp); inp.focus(); inp.select();
}
function setStatus(t, s, bell = false) {
  t.bell = bell;
  if (t.status === s) return;
  t.status = s;
  t.line = gist(t); tellBoss(t);
  if (s === 'need') nah.attention();
  ping(t); paint();
}
// Báo qua Windows; main.js bỏ qua nếu bạn đang ở trong Nah Center. Terminal chỉ báo khi có câu hỏi hoặc chuông,
// vì "vừa ngừng in" thì dev server cũng thế sau mỗi lần ghi log.
function ping(t) {
  const need = t.status === 'need', p = byId(t.pid), chat = t.kind === 'chat';
  if (t.status === 'idle') t.pinged = '';
  if (!p || !(need || (chat && t.status === 'done'))) return nah.unnotify(t.id);
  const a = chat && need && t.asks[0], cmd = a && /^(Bash|PowerShell)$/.test(a.name) && a.input.command, bad = !need && t.final?.bad;
  const text = need ? [t.line || T('Có việc cần bạn xem'), cmd].filter(Boolean).join('\n') : t.final?.text || '';
  if (!chat) { if (t.pinged === text) return; t.pinged = text; }
  nah.notify({ id: t.id, need, title: `${p.name} ${need ? T('đang chờ bạn') : bad ? T('dừng vì lỗi') : T('đã xong')}`, body: [label(t), gloss(text)].filter(Boolean).join('\n') });
}
// vài chữ đầu của câu trả lời, bỏ ký hiệu markdown
function gloss(s) {
  const one = s.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*\|.*$/gm, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#+|[-*>]|\d+\.)\s+/gm, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
  return one.length > 160 ? one.slice(0, 159).replace(/\s+\S*$/, '') + '…' : one;
}
nah.onGoto(id => { const t = terms.get(id), p = t && byId(t.pid); if (!p) return; p.cur = p.terms.indexOf(t); show(p.id); });
function onOutput(t) {
  const now = Date.now();
  // output do gõ phím hoặc đổi kích thước không phải là "đang chạy"
  if (now - t.sized < 900 || now - t.typed < 350) { t.check = true; t.last = now; t.since = now; return; }
  if (now - t.last > 1500) t.since = now;
  t.last = now; t.check = true;
  if (now - t.since > 1200 && t.status !== 'run') setStatus(t, 'run');
}
function scan() {
  const now = Date.now();
  let lines = false;
  for (const t of terms.values()) {
    if (t.kind !== 'term') continue;
    if (t.status === 'run') { const l = gist(t); if (l !== t.line) { t.line = l; lines = true; } }
    if (!t.check || now - t.last < 2500) continue;
    t.check = false;
    if (ASK.test(tail(t, 8).join('\n'))) setStatus(t, 'need');
    else if (t.status === 'run') setStatus(t, visible(t) ? 'idle' : 'done');
  }
  if (lines) paint();
}
setInterval(scan, 600); nah.onTick(scan);
function seen() {
  for (const t of terms.values()) if (visible(t) && (t.status === 'done' || (t.status === 'need' && t.bell))) setStatus(t, 'idle');
}

// ================= terminal =================
const THEME = {       // màu terminal của VS Code
  background: '#1f1f1f', foreground: '#cccccc', cursor: '#cccccc', cursorAccent: '#1f1f1f', selectionBackground: '#264f78',
  black: '#000000', red: '#cd3131', green: '#0dbc79', yellow: '#e5e510', blue: '#2472c8', magenta: '#bc3fbc', cyan: '#11a8cd', white: '#e5e5e5',
  brightBlack: '#666666', brightRed: '#f14c4c', brightGreen: '#23d18b', brightYellow: '#f5f543', brightBlue: '#3b8eea', brightMagenta: '#d670d6', brightCyan: '#29b8db', brightWhite: '#e5e5e5',
};
function newTerm(p, { cmd, name, sid, noEnter, quiet } = {}) {
  const x = new Terminal({
    theme: THEME, fontFamily: "Consolas, 'Courier New', monospace", fontSize: sizes.mono, lineHeight: 1.1,
    scrollback: 3000, cursorBlink: true, allowProposedApi: true, minimumContrastRatio: 4.5,
    ...(win ? { windowsPty: { backend: 'conpty', buildNumber: build } } : {}),
  });
  const fit = new FitAddon.FitAddon();
  x.loadAddon(fit);
  x.loadAddon(new WebLinksAddon.WebLinksAddon((e, url) => openLink(byId(t.pid), url, e)));
  const host = el('div', 'host');
  const t = { id: 't' + nextId++, kind: 'term', noEnter, focus: () => x.focus(), pid: p.id, x, fit, host, status: 'idle', last: 0, since: 0, typed: 0, sized: 0, used: false, line: '', check: false,
    name: name || p.wsl || shells.find(s => s.id === (sid || shellId))?.name || 'Terminal' };
  terms.set(t.id, t);
  p.terms.push(t);
  // mở lại sau khi cập nhật: tab có sẵn, shell chỉ chạy khi bạn xem tới nó
  if (quiet) t.begin = () => { t.begin = null; x.open(host); fit.fit(); start(t, p, sid, cmd); }; else { p.cur = p.terms.length - 1; render(); x.open(host); fit.fit(); }      // gắn host vào trang trước khi mở xterm
  x.attachCustomKeyEventHandler(e => keys(e, t));
  x.onData(d => {
    if (t.dead) { if (d === '\r') restart(t); return; }
    // xterm tự trả lời các câu hỏi của chương trình (vị trí con trỏ, focus); đó không phải người gõ
    const auto = /^\x1b(\[[IO]|\[[?>]?[\d;]*[cRn]|\]|P)/.test(d);
    if (!auto) {
      t.typed = Date.now();
      if (!t.used) { t.used = true; reportUsed(); }
      if (t.status !== 'idle' && t.status !== 'run') setStatus(t, 'idle');
    }
    nah.write(t.id, d);
  });
  x.onResize(({ cols, rows }) => { t.sized = Date.now(); nah.resize(t.id, cols, rows); });
  x.onTitleChange(raw => { const s = cleanTitle(raw); if (s !== (t.title || '')) { t.title = s; paint(); } });
  x.onBell(() => { if (Date.now() - t.typed > 1000 && !visible(t)) setStatus(t, 'need', true); });
  x.parser.registerOscHandler(9, d => { if (!/^\d+;/.test(d) && !visible(t)) setStatus(t, 'need', true); return true; });
  x.parser.registerOscHandler(777, () => { if (!visible(t)) setStatus(t, 'need', true); return true; });
  host.addEventListener('contextmenu', async e => {   // chuột phải: chép nếu đang bôi đen, không thì dán
    e.preventDefault();
    if (x.hasSelection()) { navigator.clipboard.writeText(x.getSelection()); x.clearSelection(); }
    else x.paste(await navigator.clipboard.readText());
  });
  if (quiet) { t.sid = sid || shellId; t.cmd = cmd; return t; }
  start(t, p, sid, cmd);
  focusActive();
  return t;
}
async function start(t, p, sid, cmd) {
  t.sid = sid || shellId; t.cmd = cmd; t.dead = false; t.sized = Date.now();
  if (cmd) { t.pendingCmd = cmd; t.used = true; reportUsed(); }
  const r = await nah.spawn({ id: t.id, cwd: p.path, shellId: t.sid, cols: t.x.cols, rows: t.x.rows });
  if (r.error) { t.dead = true; t.x.write(`\x1b[31m${r.error}\x1b[0m\r\n`); }
  else if (terms.has(t.id)) nah.resize(t.id, t.x.cols, t.x.rows);
  else nah.kill(t.id);
}
function restart(t) { const p = byId(t.pid); t.title = ''; t.x.reset(); t.used = false; if (p) start(t, p, t.sid, t.cmd); }
nah.onData((id, d) => {
  const t = terms.get(id); if (!t) return;
  t.x.write(d, () => onOutput(t));
  if (t.pendingCmd) { const extra = !byId(t.pid)?.wsl && shells.find(s => s.id === t.sid)?.claudeArgs, c = extra ? t.pendingCmd.replace(/^claude\b/, `claude ${extra}`) : t.pendingCmd; t.pendingCmd = null; setTimeout(() => nah.write(id, c + (t.noEnter ? '' : '\r')), byId(t.pid)?.wsl ? 1500 : 400); }
});
nah.onExit((id, code) => {
  const t = terms.get(id); if (!t) return;
  t.dead = true; t.used = false; t.check = false; reportUsed();
  t.x.write(T`\r\n\x1b[90mShell đã thoát (mã ${code}). Nhấn Enter để mở lại.\x1b[0m\r\n`);
  setStatus(t, visible(t) ? 'idle' : 'done');
});
const busyTab = t => t.used || t.working || t.bgRun;
const atWork = t => t.kind === 'chat' && (t.working || t.bgRun || t.asks.length || [...t.cmds.values()].some(c => c.on && c.bg));
const reportUsed = () => { const all = [...terms.values()], n = [all.filter(t => t.kind !== 'chat' && busyTab(t)).length, all.filter(atWork).length]; if (n.join() !== reportUsed.last) { reportUsed.last = n.join(); nah.touched(...n); } };
function dispose(t) { terms.delete(t.id); nah.unnotify(t.id); if (t.kind === 'chat') { nah.chatStop(t.id); if (drafts[t.dkey]) { delete drafts[t.dkey]; nah.save({ drafts }); } } else if (t.kind === 'term') { nah.kill(t.id); t.x.dispose(); } else t.gone?.(); t.host.remove(); reportUsed(); }
async function closeTerm(t) {
  const p = byId(t.pid);
  if (t.kind === 'chat') { if ((t.working || t.bgRun) && !await nah.confirm(T`Đóng "${label(t)}"?`, T`${who(t)} đang làm dở và sẽ bị dừng. Hội thoại vẫn nằm trong lịch sử.`, T('Đóng phiên'))) return; }
  else if (t.kind === 'doc') { if (t.used && !await nah.confirm(T('Đóng mà chưa lưu?'), T('Phần sửa chưa lưu sẽ mất.'), T('Đóng, bỏ phần sửa'))) return; }
  else if (t.used && !await nah.confirm(T`Đóng terminal "${label(t)}"?`, T('Lệnh đang chạy trong đó sẽ bị dừng.'), T('Đóng terminal'))) return;
  const i = p.terms.indexOf(t); if (i < 0) return;
  dispose(t);
  p.terms.splice(i, 1);
  p.cur = Math.max(0, Math.min(p.cur > i ? p.cur - 1 : p.cur, p.terms.length - 1));
  save(); render(); focusActive();
}

// ================= project =================
const norm = s => /^[\\/]{2}wsl/i.test(s) || !win ? s.replace(/[\\/]+$/, '') : s.toLowerCase().replace(/[\\/]+$/, '');
function addProjects(list) {
  let last = null;
  for (const d of list) {
    let p = projects.find(q => norm(q.path) === norm(d.path));
    if (!p) { p = { id: 'p' + nextId++ + Date.now(), ...d, terms: [], cur: 0 }; projects.push(p); }
    last = p;
    const free = slots.indexOf(null);
    if (!slots.includes(p.id) && free >= 0) { slots[free] = p.id; active = free; }
  }
  if (last) show(last.id);
}
function show(id, slot) {
  if (slot == null) { const at = slots.indexOf(id); slot = at >= 0 ? at : active; }
  const at = slots.indexOf(id);
  if (at >= 0 && at !== slot) slots[at] = slots[slot];     // đổi chỗ hai ô
  slots[slot] = id; active = slot; if (byId(id)) byId(id).rest = null;
  save(); render(); wake(); seen(); focusActive();
}
// mở terminal đầu tiên khi project được xem, không mở hàng loạt lúc khởi động
// Mở app mà có phiên vẫn chạy ngầm thì nối vào hết, để thấy trạng thái ngay. Phiên chạy xong lúc app tắt thì đánh dấu có kết quả mới.
let aliveSids = new Set();
function wakeLive(live, done) {
  const tabOf = ({ sid, cwd, mode, title }) => {
    const p = projects.find(p => (p.started ? p.terms : p.chats || []).some(x => x.sid === sid)) || projects.find(p => norm(p.path) === norm(cwd)); if (!sid || !p || p.missing) return null;
    startProject(p); return p.terms.find(t => t.sid === sid) || newChat(p, { sid, mode, title }, true);
  };
  for (const l of live) { const t = tabOf(l); if (t) openChat(t); }
  let n = 0; for (const d of done) { const t = tabOf(d); if (!t) continue; n++; if (!visible(t) && t.status === 'idle') { t.final = { bad: d.bad, text: d.text }; setStatus(t, 'done'); } }
  if (live.length || n) { save(); render(); }
  if (n) toast(n === 1 ? T('Một phiên đã chạy xong lúc app tắt.') : T`${n} phiên đã chạy xong lúc app tắt.`);
}
function wake() {
  for (const id of slots) {
    const p = byId(id); if (!p || p.missing || p.started) continue;
    startProject(p); if (!p.terms.length) newChat(p); else render();
  }
}
function startProject(p) {
  if (p.started) return; p.started = true;
  for (const c of p.chats || []) newChat(p, c, true);
  if (drafts['moi ' + p.path] && p.terms.length) newChat(p, {}, true);      // tin đang gõ dở ở một phiên chưa gửi lần nào
  p.cur = Math.max(0, p.terms.findIndex(t => t.sid && t.sid === p.curSid));
}
async function removeProject(p) {
  const n = p.terms.filter(busyTab).length;
  if (n && !await nah.confirm(T`Bỏ "${p.name}" khỏi Nah Center?`, T`${n} tab đang có việc sẽ bị dừng. Folder và lịch sử hội thoại không bị xóa.`, T('Bỏ project'))) return;
  p.terms.forEach(dispose);
  projects = projects.filter(q => q !== p);
  slots = slots.map(id => id === p.id ? null : id);
  fill(); save(); render(); wake(); focusActive();
}
function fill() {
  slots = slots.map(id => id || (projects.find(p => !p.missing && !slots.includes(p.id) && (slots[slots.indexOf(null)] = p.id))?.id ?? null));
}
function nextNeed() {
  for (const s of ['need', 'done']) {
    const from = projects.findIndex(p => p.id === slots[active]);
    for (let i = 1; i <= projects.length; i++) {
      const p = projects[(from + i + projects.length) % projects.length];
      const k = p.terms.findIndex(t => t.status === s);
      if (k >= 0) { p.cur = k; show(p.id); return; }
    }
  }
}
const save = () => nah.save({
  projects: projects.map(p => ({ id: p.id, path: p.path, name: p.name, loose: p.loose,
    chats: p.started ? p.terms.filter(t => t.kind === 'chat' && t.sid).map(({ sid, title, custom, model, mode, effort, hold }) => ({ sid, title, custom, model, mode, effort, hold: hold || undefined })) : p.chats,
    curSid: p.started ? curTerm(p)?.sid : p.curSid })), layout: { slots, active }, shellId,
  collapsed: document.body.classList.contains('collapsed'),
});
function focusActive() { const t = curTerm(activeProject()); if (t) t.focus(); }

// ================= phím tắt =================
// Chỉ dùng tổ hợp mà shell, vim và Claude Code không cần tới.
function keys(e, t) {
  // Shift+Enter xuống dòng trong Claude Code và Codex thay vì gửi luôn
  if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey) {
    if (e.type === 'keydown') { e.preventDefault(); t.x.input('\x1b\r'); }
    return false;
  }
  if (e.type !== 'keydown') return true;
  if (shortcut(e)) return false;
  if (e.ctrlKey && !e.altKey && t) {
    if (e.code === 'KeyC' && t.x.hasSelection()) { navigator.clipboard.writeText(t.x.getSelection()); t.x.clearSelection(); e.preventDefault(); return false; }
    if (e.code === 'KeyC' && e.shiftKey) { e.preventDefault(); return false; }
    if (e.code === 'KeyV') return false;                   // để trình duyệt tự dán
  }
  return true;
}
function shortcut(e) {
  if (!e.ctrlKey || e.altKey || e.defaultPrevented) return false;
  const p = activeProject();
  let hit = true;
  const digit = /^Digit([1-9])$/.exec(e.code);
  if (digit && !e.shiftKey) { const q = projects[digit[1] - 1]; if (q) show(q.id); }
  else if (e.code === 'Tab') { if (p && p.terms.length) { p.cur = (p.cur + (e.shiftKey ? p.terms.length - 1 : 1)) % p.terms.length; render(); seen(); focusActive(); } }
  else if (!e.shiftKey) hit = false;
  else if (e.code === 'KeyT') { if (p && !p.missing) curTerm(p)?.kind === 'term' ? newTerm(p) : newChat(p, { ai: curTerm(p)?.ai }); }
  else if (e.code === 'KeyW') { const t = curTerm(p); if (t) closeTerm(t); }
  else if (e.code === 'KeyJ') nextNeed();
  else if (e.code === 'KeyO') addMenu();
  else if (e.code === 'KeyA') { const t = curTerm(p); if (t?.kind === 'chat') toggleMap(t); }
  else if (e.code === 'KeyE') { if (p && !p.missing) openDocs(p); }
  else if (e.code === 'KeyH') { if (p && !p.missing) historyMenu(p, document.querySelector('.hist') || $('#panes')); }
  else if (e.code === 'KeyB') toggleSide();
  else hit = false;
  if (hit) e.preventDefault();
  return hit;
}
window.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#menu').hidden) { closeMenu(); focusActive(); return; } if (!e.target.closest?.('.xterm')) shortcut(e); });

// ================= menu =================
// bí danh của Claude Code: luôn trỏ tới bản mới nhất, và --model chỉ có tác dụng trong phiên đó
const MODELS = [['Opus', 'opus'], ['Sonnet', 'sonnet'], ['Haiku', 'haiku'], ['Fable', 'fable']];
// mỗi mục: null (gạch ngang), {title, sub}, {chips: [[chữ, hàm, đang chọn]]}, hoặc [chữ, hàm, dòng phụ, đang chọn]
function openMenu(anchor, items) {
  const m = $('#menu'); m.classList.remove('wide', 'seek'); const back = m.contains(document.activeElement) || m.hidden; m.replaceChildren();
  const item = (cls, text, fn, on) => { const b = el('button', cls, text); b.setAttribute('role', 'menuitem'); if (on !== undefined) b.setAttribute('aria-checked', !!on); b.onclick = () => { closeMenu(); fn(); }; return b; };
  for (const it of items) {
    if (!it) m.append(el('hr'));
    else if (it instanceof Node) m.append(it);
    else if (it.check) { const b = item('mi', '', () => {}, it.on()); b.append(el('span', '', it.check)); b.setAttribute('role', 'menuitemcheckbox'); b.onclick = () => { const v = !it.on(); it.flip(v); b.setAttribute('aria-checked', v); }; m.append(b); }      // bật tắt, giữ bảng mở
    else if (it.step) {
      const row = el('div', 'stepr'), v = el('b', '', it.value()), b = (d, path, name) => { const x = el('button'); x.append(svg(path)); x.title = name; x.setAttribute('aria-label', `${it.step}: ${name}`); x.onclick = () => { it.set(it.value() + d); draw(); m.place(); }; return x; }, less = b(-1, 'minus', T('nhỏ hơn')), more = b(1, 'plus', T('to hơn'));
      const draw = () => { v.textContent = it.value(); less.disabled = it.value() <= it.min; more.disabled = it.value() >= it.max; }; draw(); row.append(el('span', '', it.step), less, v, more); m.append(row);
    }
    else if (it.chips) { const row = el('div', 'chips'); for (const [text, fn, on] of it.chips) row.append(item('', text, fn, on)); m.append(row); }
    else if (!Array.isArray(it)) { const h = el('div', 'mh', it.title); if (it.sub) h.append(el('span', 'dim', it.sub)); m.append(h); }
    else { const b = item('mi', '', it[1], it[3]); b.append(el('span', '', it[0])); if (it[2]) b.append(el('span', 'dim', it[2])); m.append(b); }
  }
  m.onkeydown = e => {
    if (!/^Arrow/.test(e.key)) return; e.preventDefault();
    const bs = [...m.querySelectorAll('button')], i = bs.indexOf(document.activeElement); bs[(i + (/Down|Right/.test(e.key) ? 1 : bs.length - 1)) % bs.length].focus();
  };
  m.hidden = false; m.scrollTop = 0; m.place = () => {
  const r = anchor.getBoundingClientRect(), h = m.offsetHeight, up = r.bottom + 4 + h > innerHeight - 8 && r.top > innerHeight / 2;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = (up ? Math.max(8, r.top - h - 6) : Math.min(r.bottom + 4, innerHeight - h - 8)) + 'px'; }; m.place();
  (m.querySelector('[aria-checked=true]') || m.querySelector('button'))?.focus();
}
const closeMenu = () => { $('#menu').hidden = true; };
addEventListener('mousedown', e => { if (!e.target.closest('#menu')) closeMenu(); }, true);

// ================= vẽ =================
function render() {
  $('#panes').dataset.n = slots.length;
  renderList();
  // giữ nguyên khung ô, chỉ thay ruột, để terminal không bị gỡ ra gắn lại vô ích
  const box = $('#panes');
  while (box.children.length > slots.length) box.lastChild.remove();
  while (box.children.length < slots.length) box.append(makePane(box.children.length));
  slots.forEach((id, i) => fillPane(box.children[i], byId(id), i));
  placeWebs(); paint(); paintUsage(); paintRam();
}
const sizer = new ResizeObserver(list => { for (const { target } of list) fitIn(target); });
function fitIn(body) {
  const t = [...terms.values()].find(t => t.host.parentNode === body);
  if (t?.x && t.x.element && body.clientWidth > 40 && body.clientHeight > 30) { try { t.fit.fit(); } catch {} }
}
function makePane(i) {
  const s = el('section', 'pane');
  // khung chính (thanh tab và nội dung); bảng Hoạt động nếu mở là một khung riêng bên phải
  const main = el('div', 'pmain'), body = el('div', 'body'); main.append(el('div', 'phead'), body); s.append(main);
  s.addEventListener('mousedown', () => { if (active !== i) { active = i; save(); paint(); } }, true);
  s.addEventListener('dragover', e => { if (dragId) { e.preventDefault(); s.classList.add('over'); } });
  s.addEventListener('dragleave', () => s.classList.remove('over'));
  s.addEventListener('drop', e => { s.classList.remove('over'); if (dragId) { e.preventDefault(); show(dragId, i); } });
  sizer.observe(body);
  return s;
}
function iconBtn(d, label, fn) { const b = el('button', 'icon'); b.title = label; b.setAttribute('aria-label', label); b.append(svg(d)); b.onclick = () => fn(b); return b; }
function fillPane(s, p, i) {
  if (p?.rest && p.rest !== curTerm(p)) p.rest = null; const napping = !!p?.rest && asleep(p.rest);
  const [head, body] = s.firstChild.children, side = p && !napping && curTerm(p)?.map?.el; for (const m of s.querySelectorAll(':scope > .map')) if (m !== side) m.remove(); if (side && side.parentNode !== s) s.append(side);
  head.hidden = !p; head.classList.remove('tight'); head.replaceChildren();
  if (!p) {
    const e = el('div', 'empty');
    if (!projects.length) {
      e.append(el('h1', '', T('Chưa có project nào')));
      const t = el('p'); t.append(T('Chọn nhiều folder cùng lúc, kéo thả từ Explorer, hoặc gõ '), el('code', '', 'nah .'), T(' trong terminal.'));
      const b = el('button', 'primary', T('Thêm project')); b.onclick = () => addMenu(b);
      const c = el('button', 'ghost', T('Chat thường')), row = el('div', 'srow'); c.onclick = looseChat; row.append(b, c); e.append(t, row); e.classList.add('start');
      if (body.firstChild?.dataset?.page === 'none') return; e.dataset.page = 'none';
      nah.recent().then(list => {
        if (!list.length) return; const box = el('div', 'starts'), h = el('div', 'shead'); h.append(el('span', '', T('Mở gần đây trong VS Code'))); box.append(h); e.append(box);
        for (const r of list.slice(0, 6)) { const x = el('button', 'recent'); x.title = r.path; x.append(el('span', '', r.name), el('span', 'dim', r.sub)); x.onclick = async () => addProjects(await nah.describe([r.path])); box.append(x); }
      });
    } else e.append(el('p', '', T('Bấm hoặc kéo một project từ cột trái vào ô này.')));
    body.replaceChildren(e); return;
  }
  const title = el('span', 'title', p.name); title.title = p.path;
  head.append(title);
  if (p.wsl) { const w = el('span', 'tag wsl', 'WSL'); w.title = `${p.wsl}: ${p.root}`; head.append(w); }
  if (p.branch) head.append(el('span', 'branch', p.branch));
  const tabs = el('div', 'tabs');
  p.terms.forEach((t, k) => {
    const b = el('div', 'tab' + (k === p.cur ? ' on' : '')); b.dataset.t = b.dataset.k = t.id; b.draggable = true;
    if (t.kind === 'chat' || t.kind === 'term') b.append(el('i')); if (kin(t)) b.append(aiTag(t.ai)); b.append(el('span'));
    // tab đang chọn thì không dựng lại, để nhấp đúp đổi tên còn bắt được
    b.onclick = () => { active = i; if (p.cur !== k || p.rest) { p.cur = k; p.rest = null; render(); } seen(); focusActive(); };
    b.ondblclick = e => { if (!e.target.closest('.tx')) rename(t, document.querySelector(`.tab[data-t="${t.id}"]`)); };
    b.onauxclick = e => { if (e.button === 1) closeTerm(t); };
    const x = el('button', 'tx'); x.title = T('Đóng (Ctrl+Shift+W)'); x.setAttribute('aria-label', T('Đóng')); x.append(svg('x'));
    x.onclick = e => { e.stopPropagation(); closeTerm(t); };
    b.append(x); tabs.append(b);
  });
  head.append(tabs);
  const at = p.bar ||= { left: 0, free: false, on: 0 }, now = curTerm(p)?.id; if (at.on !== now) { at.on = now; at.free = false; }      // chuyển tab thì cuộn tới tab đó
  tabBar(tabs, { group: 'p' + p.id, zone: head, at, move: (key, i) => { const t = terms.get(+key) || terms.get(key); p.terms = p.terms.filter(x => x !== t); p.terms.splice(i, 0, t); p.cur = i; save(); render(); seen(); focusActive(); } }).see();
  if (!p.missing) head.append(iconBtn('plus', T('Mở phiên hoặc terminal mới'), b => openMenu(b, [
    // bấm model là mở phiên luôn; model mặc định của bạn tô xanh và nhận Enter
    { title: 'Claude' }, { chips: MODELS.map(([n, m]) => { const own = pretty(modelRow()?.resolvedModel).startsWith(n + ' '); return [n, () => newChat(p, own ? {} : { model: m }), own]; }) },
    ...Object.values(AI).flatMap(a => [{ title: a.name }, { chips: ownModels(a).length ? ownModels(a).map(m => { const own = m.value === a.models[0].resolvedModel; return [shortModel(m), () => newChat(p, { ai: a.key, ...(own ? {} : { model: m.value }) }), own]; }) : [[T`Mở phiên ${a.name}`, () => newChat(p, { ai: a.key })]] }]), null, { title: 'Terminal' },
    ...(p.wsl ? [[p.wsl, () => newTerm(p)]] : shells.map(s => [s.name, () => { shellId = s.id; save(); newTerm(p, { sid: s.id }); }])),
    ...(p.wsl ? [{ cmd: 'claude', name: 'Claude Code' }] : tools).map(t => [T`${t.name} trong terminal`, () => newTerm(p, { cmd: t.cmd, name: t.name })]),
  ])));
  head.append(el('span', 'grow'));
  if (!p.missing) head.append(iconBtn('book', T('Sửa CLAUDE.md và file hướng dẫn (Ctrl+Shift+E)'), () => openDocs(p)));
  if (!p.missing) { const h = iconBtn('history', T('Phiên cũ (Ctrl+Shift+H)'), b => historyMenu(p, b)); h.classList.add('hist'); head.append(h); }
  const dots = iconBtn('dots', T('Thêm lựa chọn'), b => openMenu(b, [
    hasCode && [T('Mở trong VS Code'), () => nah.code(p.path)],
    [T('Mở folder'), () => nah.reveal(p.path)],
    [T('Chép đường dẫn'), () => navigator.clipboard.writeText(p.wsl ? p.root : p.path)],
    p.terms.some(awake) && [T('Giải phóng RAM'), () => restProject(p), T('Dừng tiến trình, giữ các tab')],
    null, [T('Bỏ khỏi Nah Center'), () => removeProject(p)],
  ].filter(v => v !== false)));
  head.append(dots);
  const t = curTerm(p);
  if (napping) restPage(p, body);
  else if (t) {
    if (!p.rest) wakeTab(t);
    if (body.firstChild !== t.host || body.children.length > 1) {
      const top = t.log?.scrollTop; body.replaceChildren(t.host);
      if (t.kind === 'chat') { if (t.stick) scroll(t); else t.log.scrollTop = top; wakeLog(t); } else if (t.begin) t.begin(); else if (t.x?.element) requestAnimationFrame(() => fitIn(body));
    }
    if (t.kind === 'chat') { openChat(t); drawMapButton(t); if (t.map) drawMap(t); } else t.sync?.();
  }
  else {
    const e = el('div', 'empty');
    if (p.missing) {
      e.append(el('p', '', T`Không tìm thấy folder ${p.path}. Có thể nó đã bị đổi tên hoặc chuyển chỗ.`));
      const b = el('button', 'primary', T('Bỏ khỏi Nah Center')); b.onclick = () => removeProject(p); e.append(b);
    } else {
      // vẽ lại khung thì giữ nguyên trang này, khỏi đọc lại danh sách phiên
      const key = `${p.id} ${p.branch}`; if (body.firstChild?.dataset?.page === key) return; e.dataset.page = key; e.classList.add('start');
      const b = el('button', 'primary', T('Phiên Claude mới')), g = Object.values(AI).map(a => btn('ghost', T`Phiên ${a.name} mới`, () => newChat(p, { ai: a.key }))), c = el('button', 'ghost', 'Terminal'), row = el('div', 'srow'); b.onclick = () => newChat(p); c.onclick = () => newTerm(p); row.append(b, ...g, c); e.append(startHead(p), row, recents(p));
    }
    body.replaceChildren(e);
  }
}

let dragId = null;
function renderList() {
  $('#list').replaceChildren(...projects.map((p, i) => {
    const r = el('div', 'proj'); r.dataset.id = p.id; r.tabIndex = 0; r.draggable = true; r.setAttribute('role', 'button');
    r.title = p.path + (i < 9 ? `  (Ctrl+${i + 1})` : '');
    if (p.missing) r.classList.add('missing');
    const txt = el('div', 'txt'); txt.append(el('div', 'name', p.name), el('div', 'sub'));
    const x = iconBtn('x', T`Bỏ ${p.name} khỏi Nah Center`, () => removeProject(p)); x.classList.add('x');
    x.addEventListener('click', e => e.stopPropagation());
    const z = iconBtn('moon', T`Giải phóng RAM của ${p.name}, giữ nguyên các tab`, () => restProject(p)); z.classList.add('zz'); z.addEventListener('click', e => e.stopPropagation());
    r.append(el('span', 'ring', i + 1), txt, el('span', 'pram'), z, x);
    r.onclick = e => { if (!e.target.closest('.x,.zz')) show(p.id); };
    r.onkeydown = e => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(p.id); } };
    r.ondragstart = e => { dragId = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.name); };
    r.ondragend = () => { dragId = null; };
    r.ondragover = e => { if (dragId && dragId !== p.id) { e.preventDefault(); r.classList.add('drop'); } };
    r.ondragleave = () => r.classList.remove('drop');
    r.ondrop = e => {
      if (!dragId) return; e.preventDefault();
      const m = byId(dragId); if (m === p) return;
      projects = projects.filter(q => q !== m); projects.splice(projects.indexOf(p), 0, m);
      save(); render();
    };
    return r;
  }));
}
// cập nhật màu và chữ tại chỗ, không dựng lại DOM
function paint() {
  const count = { need: 0, run: 0, done: 0, idle: 0 };
  document.querySelectorAll('.proj').forEach(r => {
    const p = byId(r.dataset.id); if (!p) return;
    const s = statusOf(p); count[s]++;
    r.dataset.s = s; r.classList.toggle('shown', slots.includes(p.id));
    const st = p.terms.find(t => t.status === s), ct = curTerm(p);
    const own = t => t && (t.custom || t.title);
    const line = st && (s === 'need' ? st.line : own(st) || st.line);
    const sub = p.missing ? T('Không tìm thấy folder') : s === 'idle' ? (own(ct) || p.branch || (p.loose ? T('Không gắn với project nào') : p.path)) : LABEL[s] + (line ? ': ' + line : '');
    const n = r.querySelector('.sub'); if (n.textContent !== sub) n.textContent = sub;
    r.setAttribute('aria-label', `${p.name}${LABEL[s] ? ', ' + LABEL[s] : ''}`); projRam(r, p);
  });
  document.querySelectorAll('.tab').forEach(b => { const t = terms.get(b.dataset.t); if (!t) return;
    b.dataset.s = t.status; b.classList.toggle('nap', asleep(t)); const sp = b.querySelector('span'), l = label(t);
    if (sp && sp.textContent !== l) sp.textContent = l;
    b.title = l + (t.cmd ? T`\nMở bằng: ${t.cmd}` : '') + (asleep(t) ? T('\nĐã giải phóng RAM, bấm để mở lại') : '') + T('\nNhấp đúp để đổi tên');
  });
  [...$('#panes').children].forEach((s, i) => s.classList.toggle('active', i === active));
  const sum = $('#summary'); sum.replaceChildren();
  for (const [k, w] of [['need', T('cần bạn')], ['run', T('đang chạy')], ['done', T('có kết quả mới')]]) {
    if (!count[k]) continue; const sp = el('span', k); sp.append(el('b', '', count[k]), ' ' + w); sum.append(sp);
  }
  if (!sum.children.length) sum.textContent = projects.length ? T`${projects.length} project, không có gì chờ bạn` : 'Nah Center';
  tellTabs();
}
// cho Nah Satellite; không có gì đổi thì thôi
function tellTabs() {
  const l = projects.map(p => ({ path: p.path, tabs: p.terms.filter(t => t.kind === 'chat' || t.kind === 'term').map(t => ({ id: t.id, kind: t.kind, title: label(t), state: t.status, ...(t.kind === 'chat' ? { sid: t.sid || '', bad: !!t.final?.bad } : { used: !!t.used }) })) })), s = JSON.stringify(l);
  if (s !== tellTabs.last) { tellTabs.last = s; nah.tabs(l); }
  noteOpen();
}

// ================= usage =================
let usages = {};
function paintUsage() {
  // Windows và WSL đăng nhập riêng nên usage cũng riêng; đang đứng ở tab ChatGPT hay Gemini thì hiện limit của bên đó
  const p = activeProject(), t = curTerm(p), ai = who(t), key_ = p && usageKey(t, p), usage = usages[key_];
  const box = $('#usage'), now = Date.now(), rows = [];
  for (let [key, name, short] of [['five', T('5 giờ'), '5h'], ['week', T('Tuần'), '7d']]) {
    const u = usage?.[key]; if (!u) continue; if (u.mins && u.mins !== { five: 300, week: 10080 }[key]) { const d = u.mins / 1440; name = d >= 1 ? T`${Math.round(d)} ngày` : T`${Math.round(u.mins / 60)} giờ`; short = d >= 1 ? `${Math.round(d)}d` : `${Math.round(u.mins / 60)}h`; }
    const over = u.reset && u.reset * 1000 <= now;      // cửa sổ đã qua: tính lại từ 0
    const pct = over ? 0 : Math.round(u.pct), d = new Date(u.reset * 1000);
    const hm = d.toLocaleTimeString(LOC.time, { hour: '2-digit', minute: '2-digit' });
    const when = !u.reset ? '' : over ? T('đã làm mới') : d.toDateString() === new Date().toDateString() ? T`làm mới ${hm}`
      : T`làm mới ${[T('CN'), T('T2'), T('T3'), T('T4'), T('T5'), T('T6'), T('T7')][d.getDay()]} ${hm}`;
    const r = el('div', 'urow' + (pct >= 95 ? ' full' : pct >= 80 ? ' high' : '')), bar = el('div', 'ubar'), fill = el('i');
    fill.style.width = Math.min(100, pct) + '%'; bar.append(fill);
    r.title = T`Usage ${ai}, ${name}: đã dùng ${pct}%${when ? ', ' + when : ''}\nCập nhật lúc ${new Date(u.at).toLocaleString(LOC.time)}`;
    r.append(el('span', 'uname', name), el('span', 'ushort', short), el('span', 'uwhen', when), el('b', '', pct + '%'), bar);
    rows.push(r);
  }
  if (!rows.length) rows.push(el('p', '', T`Usage ${ai} sẽ hiện sau câu trả lời đầu tiên.`)); else if (Object.keys(usages).some(k => /^g/.test(k))) rows.unshift(el('span', 'uai', /^gem3/.test(key_) ? T('Claude và GPT trong gói Google') : ai));
  box.replaceChildren(...rows);
}
nah.onUsage((key, u) => { usages[key] = u; paintUsage(); });
// vừa quay lại cửa sổ mà số đã để hơn hai phút: hỏi lại một lần qua một phiên đang mở, vì có khi vừa dùng Claude ở web hay máy khác
function askUsage() { const p = activeProject(), u = p && usages[acctKey(p)]; if (p && Date.now() - Math.max(u?.five?.at || 0, u?.week?.at || 0) > 120000 && live().some(t => !kin(t) && placeOf(byId(t.pid)) === placeOf(p))) nah.chatUsage(placeOf(p)); }
setInterval(paintUsage, 30000);

// ================= khởi động =================
async function pick(distro) { addProjects(await nah.pick(distro)); }
// ở cùng nơi với project đang mở, vì Windows và WSL đăng nhập riêng
async function looseChat() {
  const now = activeProject(), d = await nah.loose(now ? placeOf(now) : accts['']?.email || !distros.length ? '' : distros[0]); if (d.error) return toast(d.error);
  addProjects([d]); const p = activeProject(), t = curTerm(p); if (t && (t.kind !== 'chat' || t.sid || t.working)) newChat(p);
}
async function addMenu(anchor = $('#add')) {
  const have = new Set(projects.map(p => norm(p.path))), recent = (await nah.recent()).filter(r => !have.has(norm(r.path))).slice(0, 12);
  openMenu(anchor, [
    ...distros.map(d => [T`Chọn folder trong WSL (${d})`, () => pick(d)]), [T('Chọn folder trên Windows'), () => pick()], null, [T('Chat thường, không cần project'), looseChat],
    ...(recent.length ? [null, { title: T('Mở gần đây trong VS Code') }, ...recent.map(r => [r.name, async () => addProjects(await nah.describe([r.path])), r.sub])] : []),
  ]);
}
function toggleSide() { document.body.classList.toggle('collapsed'); save(); }
$('#add').onclick = () => addMenu();
$('#collapse').onclick = toggleSide;
$('#summary').onclick = nextNeed;
addEventListener('dragover', e => { if (!dragId && !tabDrag) e.preventDefault(); });
addEventListener('drop', async e => {
  if (dragId || tabDrag) return; e.preventDefault();
  const paths = [...e.dataTransfer.files].map(f => nah.pathOf(f)).filter(Boolean), dirs = await nah.describe(paths), t = curTerm(activeProject());
  addProjects(dirs);
  // file thả vào khung chat thì đính kèm
  const files = paths.filter(p => !dirs.some(d => norm(d.path) === norm(p)));
  if (files.length && t?.kind === 'chat') attach(t, await nah.chatAttach(files, byId(t.pid).path));
});
async function branches() {
  const list = projects.slice(), b = await nah.branches(list.map(p => p.path));
  let changed = false; list.forEach((p, i) => { if (p.branch !== b[i]) { p.branch = b[i]; changed = true; } });
  if (changed) render();
}
addEventListener('focus', () => { seen(); branches(); askUsage(); curTerm(activeProject())?.sync?.(); });
nah.onAdd(addProjects);

(async () => {
  // chat.js, map.js, docs.js nằm sau file này; đợi chúng nạp xong
  const loaded = document.readyState === 'loading' ? new Promise(r => addEventListener('DOMContentLoaded', r, { once: true })) : null;
  const s = await nah.init(); await loaded;
  win = s.platform === 'win32'; build = s.build;
  usages = s.usages || {}; accts = s.acct || {};
  distros = s.distros; remoteOn = s.remote; newMode = s.startMode; notifyOn = s.notify; linkMode = s.links || 'ask'; version = s.version; autoUpdate = s.autoUpdate; autoGo = s.autoGo; metersOn = s.meters; watchPulse(); tellUpdated(s.updated); Object.assign(sizes, s.sizes); applySizes(); hintsOn = s.flags?.promptSuggestionEnabled !== false; flags = { ...flags, ...s.flags }; marks = s.marks || {}; loadAis(s.ais); mapShare = s.mapShare || mapShare; mapTop = s.mapTop || 0; models = s.models || []; commands = s.commands || [];
  shells = s.shells; tools = s.tools; hasCode = s.hasCode;
  shellId = shells.some(x => x.id === s.shellId) ? s.shellId : shells[0]?.id;
  document.body.classList.toggle('collapsed', !!s.collapsed);
  projects = s.projects.map(p => ({ ...p, ...(p.loose ? { name: T('Trò chuyện') } : {}), terms: [], cur: 0 })); drafts = s.drafts || {}; keepOn = s.keep; drawPhone(s.sat); aliveSids = new Set((s.live || []).map(x => x.sid));
  // luôn chỉ một ô; bản cũ có thể đã lưu 2 hoặc 4 ô nên lấy ô đang dùng
  const last = s.layout?.slots?.[s.layout.active || 0];
  slots = [byId(last) ? last : projects[0]?.id ?? null];
  if (s.open) reopenTabs(s.open, s.cut, s.live || [], s.done || []); openReady = true; if (s.open === null) reopenRecent();
  if (s.add.length) addProjects(s.add); else { render(); wake(); focusActive(); }
  wakeHolds(); wakeLive(s.live || [], s.done || []);
  if (projects.some(p => p.wsl)) branches();
})();
