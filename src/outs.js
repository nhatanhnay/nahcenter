'use strict';
// Nửa dưới của bảng bên phải: danh sách file trong phiên này (output) và những file đang mở, mỗi file một tab.
const KINDS = { sent: T('gửi bạn'), made: T('tạo mới'), edit: T('đã sửa'), ref: '' }, RANKS = { ref: 0, edit: 1, made: 2, sent: 3 };
const outsOf = t => t.outs ||= { list: [], tabs: [], cur: null };      // cur null: đang ở danh sách
const gone = new Map();                                                // đường dẫn không có thật, khỏi hỏi lại trong 30 giây

// ---------- gom file ----------
// đường dẫn trong chữ của Claude; bỏ khối mã và link web
function refsIn(text) {
  const out = [], put = (f, at) => { if (f && f.file) out.push([at, f.file]); }, blank = m => ' '.repeat(m.length);      // thay bằng khoảng trắng cùng độ dài để giữ đúng thứ tự
  const rest = text.replace(/```[\s\S]*?(?:```|$)/g, blank)
    .replace(/\[[^\]\n]*\]\(<?([^)>\n]+)>?\)/g, (m, h, at) => { if (!h.startsWith('#') && (!/^[a-z]{2,}:/i.test(h) || h.startsWith('file:'))) put(hrefFile(h), at); return blank(m); })
    .replace(/`([^`\n]+)`/g, (m, c, at) => { if (PATHY.test(c) && !/^https?:/i.test(c)) put(pathOf(c), at); return blank(m); }).replace(/https?:\/\/\S+/gi, blank);
  for (const m of rest.matchAll(INTEXT)) put(pathOf(m[0]), m.index); return out.sort((a, b) => a[0] - b[0]).map(x => x[1]);
}
function filesOfStep(s) {
  const x = s.tool;
  if (x) {
    if (!x.result || x.result.error || x.denied) return [];
    if (x.name.startsWith('SendUser')) return sentFiles(x.input).map(f => [f, 'sent']);
    const f = x.input.file_path || x.input.notebook_path; return f && x.name === 'Write' ? [[f, 'made']] : f && /^(Multi|Notebook)?Edit$/.test(x.name) ? [[f, 'edit']] : [];
  }
  const w = s.words?.() || ''; if (s.refsOf !== w) { s.refsOf = w; s.refs = refsIn(w).map(f => [f, 'ref']); } return s.refs;
}
async function collectOuts(t) {
  const p = byId(t.pid), by = new Map(); let n = 0;
  for (const s of t.col.querySelectorAll('.step')) for (const [file, kind] of filesOfStep(s)) {
    const w = where(p, file), key = w.rel.replace(/^\.\//, ''), old = by.get(key);
    by.set(key, { key, file, base: w.base, dir: w.dir, at: n++, kind: old && RANKS[old.kind] > RANKS[kind] ? old.kind : kind });
  }
  // Claude hay nhắc lại một file chỉ bằng tên: gộp vào đường dẫn đầy đủ
  for (const [k, a] of by) if (!k.includes('/')) { const full = [...by.values()].filter(b => b !== a && b.key.endsWith('/' + k)); if (full.length === 1) { full[0].at = Math.max(full[0].at, a.at); by.delete(k); } }
  const all = [...by.values()], id = f => p.path + '\n' + f, ask = all.filter(a => !real.get(id(a.file)) && !(gone.get(id(a.file)) > Date.now())).map(a => a.file);
  for (let i = 0; i < ask.length; i += 400) { const part = ask.slice(i, i + 400), ok = new Set(await nah.exist(p.path, part)); for (const f of part) if (ok.has(f)) real.set(id(f), true); else gone.set(id(f), Date.now() + 30000); }
  return all.filter(a => real.get(id(a.file))).sort((a, b) => b.at - a.at);
}
// gọi mỗi khi hội thoại có thêm chữ hoặc file; chỉ làm khi bảng đang mở
function outsChanged(t) {
  if (!t.map || t.outTimer) return;
  t.outTimer = setTimeout(async () => { t.outTimer = 0; if (!t.map || !terms.has(t.id)) return; outsOf(t).list = await collectOuts(t); if (!t.map) return; drawOuts(t); freshSide(t); }, 400);
}

// ---------- vẽ ----------
function buildOuts(t) {
  const e = el('div', 'mout'), bar = el('div', 'otabs'), list = el('div', 'olist'), box = el('div', 'side'); bar.setAttribute('role', 'tablist'); e.append(bar, list, box);
  const o = outsOf(t), at = o.bar ||= { left: 0, free: false };
  const row = tabBar(bar, { group: 'o' + t.id, at, move: (key, i) => { const x = o.tabs.find(x => x.key === key); o.tabs = o.tabs.filter(y => y !== x); o.tabs.splice(i, 0, x); pickSide(t, x); } });
  t.map.out = { el: e, bar, row, list, view: makeViewer(box) }; t.map.out.view.again = () => freshSide(t); return e;
}
function drawOuts(t) {
  const O = t.map.out, o = outsOf(t), p = byId(t.pid); O.el.hidden = !o.list.length && !o.tabs.length; if (O.el.hidden) return;
  const tab = (name, x, title) => {
    const b = el('div', 'otab' + (o.cur === x ? ' on' : '')); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', o.cur === x); b.tabIndex = 0; b.title = title; if (x) b.append(fileIcon(name)); b.append(el('span', '', name));
    b.onclick = () => pickSide(t, x); b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSide(t, x); } };
    if (x) { b.dataset.k = x.key; b.draggable = true; const c = el('button', 'tx'); c.title = T('Đóng'); c.setAttribute('aria-label', T`Đóng ${name}`); c.append(svg('x')); c.onclick = e => { e.stopPropagation(); closeSide(t, x); }; b.append(c); b.onauxclick = e => { if (e.button === 1) closeSide(t, x); }; b.oncontextmenu = e => copyMenu(e, p, x.file); }
    else if (o.list.length) b.append(el('span', 'dim', o.list.length)); return b;
  };
  const left = O.bar.scrollLeft; O.bar.replaceChildren(tab('Output', null, T('File Claude tạo, sửa, gửi hoặc nhắc tới trong phiên này')), ...o.tabs.map(x => tab(x.key.split(/[\\/]/).pop(), x, x.key))); O.bar.scrollLeft = left; O.row.see();
  O.el.style.setProperty('--need', o.cur ? '54%' : `min(54%, calc(${o.list.length * 29 + 54}px * var(--z)))`);      // xem file thì cần hơn nửa bảng; danh sách ngắn thì nhường chỗ cho sơ đồ agent
  O.list.hidden = !!o.cur; O.view.box.hidden = !o.cur; if (o.cur) return;
  const sig = JSON.stringify(o.list.map(a => [a.key, a.kind])); if (O.list.dataset.sig === sig) return; O.list.dataset.sig = sig;
  O.list.replaceChildren(...(o.list.length ? o.list.map(a => {
    const b = btn('oitem', null, e => openAt(p, a.file, 0, e), a.key); b.oncontextmenu = e => copyMenu(e, p, a.file); b.append(fileIcon(a.file), el('span', 'on_', a.base), el('span', 'dim od', a.dir), el('span', 'dim ok_', KINDS[a.kind])); return b;
  }) : [el('p', 'dim', T('Chưa có file nào.'))]));
}
// mở file thành tab; đã mở rồi thì chuyển sang tab đó
async function openSide(t, file, line) {
  const p = byId(t.pid); await docSaved(); const r = await nah.view(p.path, file); if (!terms.has(t.id)) return;
  if (r.dir) return nah.reveal(r.dir); if (r.error) return toast(r.error);
  const o = outsOf(t); let x = o.tabs.find(x => x.key === r.file); if (!x) o.tabs.push(x = { key: r.file, file }); x.line = line; x.pos = 0;
  if (!t.map) toggleMap(t); await pickSide(t, x, r);
}
async function pickSide(t, x, r) {
  const o = outsOf(t), v = t.map.out.view; leaveDoc(v); if (o.cur && !v.box.hidden) o.cur.pos = v.stage.scrollTop; o.cur = x; o.bar.free = false; drawOuts(t);
  if (!x) { putIn(v, el('i')); return; }
  const p = byId(t.pid); if (!r) { await docSaved(); r = await nah.view(p.path, x.file); } if (o.cur !== x || !t.map) return;
  showIn(v, { p, file: x.file, line: x.line, r }); if (x.pos) v.stage.scrollTop = x.pos;
}
function closeSide(t, x) { const o = outsOf(t), i = o.tabs.indexOf(x); o.tabs.splice(i, 1); if (o.cur === x) pickSide(t, o.tabs[Math.min(i, o.tabs.length - 1)] || null); else drawOuts(t); }
// Claude vừa sửa file đang mở thì nạp lại, giữ nguyên chỗ đang đọc
async function freshSide(t) {
  const x = outsOf(t).cur, v = t.map?.out.view, s = v?.s; if (!x || !s || !v.box.isConnected || v.doc?.cur || v.doc?.q.length || v.doc?.busy) return;      // đang gõ dở thì thôi, lúc lưu main.js tự ghép
  const r = await nah.view(s.p.path, x.file); if (v.s !== s || outsOf(t).cur !== x || r.error || r.dir || r.mtime === s.r.mtime || v.doc?.cur) return;
  const at = v.stage.scrollTop, raw = s.raw; showIn(v, { ...s, line: 0, r }); if (raw) { v.s.raw = true; fillView(v); } v.stage.scrollTop = at;
}
