'use strict';
// Bấm vào đường dẫn Claude nhắc tới là xem ngay: ảnh, video, âm thanh, PDF, trang HTML, markdown, code.
// Và ô màu nhỏ cạnh mã màu trong câu trả lời.
const MEDIA = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico|mp4|webm|mov|m4v|mkv|ogv)$/i;

async function openAt(p, file, line, e) {
  if (e?.ctrlKey) { if (!await nah.openFile(p.path, file, line)) toast(`Không tìm thấy ${where(p, file).rel}`); return; }
  const list = MEDIA.test(file) ? await gallery(p, curTerm(p)) : []; if (!list.includes(file)) list.push(file);
  shown = { p, list, i: list.indexOf(file), line: Number(line) || 0 }; await drawView();
}

// mọi ảnh và video được nhắc trong hội thoại, để bấm trái phải; đọc từ chữ gốc vì phần xa màn hình không nằm trên trang
async function gallery(p, t) {
  if (t?.kind !== 'chat') return [];
  const out = new Set(), add = f => { f = f.trim(); if (f && !/^https?:/i.test(f)) out.add(f.replace(/^file:\/\/(\/(?=[a-z]:))?/i, '')); };
  for (const s of t.col.querySelectorAll('.step')) { const w = s.words?.() || ''; for (const m of w.matchAll(ANYMEDIA)) add(m[1] || m[2] || m[3]); }
  const names = [...out].map(f => { try { return decodeURIComponent(f); } catch { return f; } }), ok = new Set(await nah.exist(p.path, names));
  return names.filter(f => ok.has(f));
}
const MX = '\\.(?:png|jpe?g|gif|webp|bmp|svg|avif|ico|mp4|webm|mov|m4v|mkv|ogv)', ANYMEDIA = new RegExp(`\\]\\(<?([^)\\n>]+?${MX})>?\\)|\`([^\`\\n]+?${MX})\`|((?:[a-z]:[\\\\/]|[~.\\w/@-])[^\\s"'\`<>|*?()[\\]]*${MX})(?![\\w/])`, 'gi');

// ---------- khung xem ----------
let shown = null, V = null;                 // { p, list, i, line }
const size = n => n < 1024 ? `${n} byte` : n < 1048576 ? `${Math.round(n / 1024)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${(n / 1073741824).toFixed(1).replace('.', ',')} GB`;
async function drawView() {
  const s = shown, file = s.list[s.i], r = await nah.view(s.p.path, file);
  if (shown !== s || s.list[s.i] !== file) return;
  if (r.dir) { nah.reveal(r.dir); shown = null; return; }
  if (r.error && V.box.hidden) { shown = null; return toast(r.error); }
  s.r = r; s.raw = false; V.box.classList.remove('full');
  V.name.textContent = where(s.p, r.file || file).rel; V.name.title = r.file || file; V.pos.textContent = s.list.length > 1 ? `${s.i + 1} / ${s.list.length}` : ''; V.info.textContent = r.size ? size(r.size) : '';
  V.nav.forEach(b => { b.hidden = s.list.length < 2; });
  V.raw.hidden = !r.text || !['page', 'doc'].includes(r.kind); V.code.hidden = !!r.error || !(r.text != null || r.kind === 'image'); V.out.hidden = !r.open; V.dir.hidden = !!r.error;
  V.box.hidden = false; fillView(); V.box.focus();
}
function fillView() {
  const { r, raw, line, p } = shown, msg = (text, note) => { const d = el('div', 'empty'); d.append(el('p', '', text)); if (note) d.append(el('p', 'dim', note)); return d; };
  V.raw.textContent = raw ? 'Xem trang' : 'Xem mã'; let n;
  V.box.dataset.kind = r.error ? 'none' : raw ? 'text' : r.kind;
  if (r.error) n = msg(r.error);
  else if (r.kind === 'image') { n = el('img'); n.alt = r.file; n.onload = () => { V.info.textContent = `${n.naturalWidth} × ${n.naturalHeight}`; }; n.onerror = () => put_(msg('Ảnh này bị hỏng hoặc sai định dạng.')); n.src = r.url; n.onclick = () => V.box.classList.toggle('full'); }      // vừa khung <-> kích thước thật
  else if (r.kind === 'video' || r.kind === 'audio') {
    n = document.createElement(r.kind); n.controls = true; n.autoplay = true; n.onloadedmetadata = () => { if (n.videoWidth) V.info.textContent = `${n.videoWidth} × ${n.videoHeight}, ${size(r.size)}`; };
    n.onerror = () => put_(msg('Định dạng này không phát được trong app.', r.open ? 'Bấm "Mở bằng app khác" để xem.' : '')); n.src = r.url;
  } else if (!raw && (r.kind === 'pdf' || r.kind === 'page')) { n = document.createElement('iframe'); if (r.kind === 'page') n.setAttribute('sandbox', 'allow-scripts allow-forms'); n.src = r.url; n.title = r.file; }
  else if (!raw && r.kind === 'doc') {
    n = el('div', 'md vdoc'); md(n, r.text); const base = where(p, r.file).dir;
    n.onclick = e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const h = a.getAttribute('href') || ''; if (/^https?:/i.test(h)) return openLink(p, h, e); if (h.startsWith('#')) return; const f = hrefFile(h); if (f) openAt(p, /^([a-z]:|[\\/~])/i.test(f.file) || !base ? f.file : `${base}/${f.file}`, f.line, e); };
  } else if (r.text != null) n = textView(r, line);
  else n = msg('Không xem trước được loại file này.', r.open ? 'Bấm "Mở bằng app khác" để mở.' : 'Bấm nút folder để tới chỗ chứa file.');
  put_(n);
  if (n.goto) n.goto();
}
function put_(n) { const old = V.stage.firstChild; if (old?.pause) { old.pause(); old.removeAttribute('src'); old.load(); } V.stage.replaceChildren(n); V.stage.scrollTop = 0; }
// cả file là hai khối chữ (số dòng và mã), nên file dài vẫn nhẹ
function textView(r, line) {
  const box = el('div', 'vcode'), num = el('pre', 'vnum'), code = el('pre', 'vtext'), rows = r.text.split('\n').length;
  num.textContent = Array.from({ length: rows }, (_, i) => i + 1).join('\n');
  if (r.text.length < 300000) code.innerHTML = highlight(r.text, langOf(r.file)); else code.textContent = r.text;
  box.append(num, code); if (r.cut) box.append(el('p', 'dim vcut', `File dài, chỉ hiện ${size(r.cut)} đầu.`));
  if (line > 0 && line <= rows) { const m = el('i', 'vline'); m.style.setProperty('--l', line - 1); box.append(m); box.goto = () => { V.stage.scrollTop = Math.max(0, (line - 1) * 20 - V.stage.clientHeight / 3); }; }
  return box;
}
function closeView() { if (!V || V.box.hidden) return; V.box.hidden = true; put_(el('i')); shown = null; focusActive(); }
{
  const box = $('#viewer'), top = el('div', 'vtop'), stage = el('div', 'vstage'), cur = () => shown.list[shown.i];
  const go = d => { shown.i = (shown.i + d + shown.list.length) % shown.list.length; shown.line = 0; drawView(); };
  const nav = (d, path, name) => { const b = btn('icon vnav ' + (d < 0 ? 'l' : 'r'), null, () => go(d), name); b.append(svg(path)); return b; };
  V = { box, stage, name: el('span', 'vname'), info: el('span', 'dim vsize'), pos: el('span', 'dim vpos'), nav: [nav(-1, 'M10 3.5L5.5 8l4.5 4.5', 'Trước'), nav(1, 'M6 3.5L10.5 8 6 12.5', 'Sau')],
    raw: btn('ghost', 'Xem mã', () => { shown.raw = !shown.raw; fillView(); }), code: btn('ghost', 'Mở trong VS Code', () => nah.openFile(shown.p.path, cur(), shown.line)),
    out: btn('ghost', 'Mở bằng app khác', () => nah.openOut(shown.p.path, cur())), dir: iconBtn('M2.5 4.5v8h11v-6.5H8L6.5 4.5z', 'Mở folder chứa file', () => nah.openOut(shown.p.path, cur(), true)) };
  top.append(V.name, V.info, V.pos, el('span', 'grow'), V.raw, V.code, V.out, V.dir, iconBtn(ICON.x, 'Đóng (Esc)', closeView)); box.append(top, stage, ...V.nav);
  stage.onclick = e => { if (e.target === stage && box.dataset.kind === 'image') closeView(); };
  box.onkeydown = e => {
    const many = shown?.list.length > 1 && !/^(VIDEO|AUDIO|INPUT)$/.test(e.target.tagName);
    if (e.key === 'Escape') closeView(); else if (e.key === 'ArrowLeft' && many) go(-1); else if (e.key === 'ArrowRight' && many) go(1); else return; e.preventDefault(); e.stopPropagation();
  };
}

// ---------- đường dẫn trong câu trả lời ----------
// Chỉ những chỗ đúng là file có thật mới bấm được, nên hỏi main.js theo từng đợt.
const PATHY = /^(?=.{3,300}$)[^\n*?"<>|]*[^\s*?"<>|\\/]\.[a-z\d]{1,8}(?::\d+(?:[-:]\d+)?)?$/i;
const INTEXT = /(?:(?:[a-z]:[\\/]|~\/|\/|\.{1,2}\/)[^\s"'`<>|*?()[\]]*|[\w.@-]+\/[^\s"'`<>|*?()[\]]*)\.[a-z\d]{1,8}(?::\d+)?(?![\w/\\])/gi;
const real = new Map(); let asking = [], askTimer = 0;
const pathOf = s => { const m = /^(.*?)(?::(\d+)(?:[-:]\d+)?)?$/s.exec(s.trim()); return { file: m[1], line: m[2] || '' }; };
function mark(node, f) { node.dataset.f = f.file; if (f.line) node.dataset.line = f.line; }
function findPaths(node) {
  for (const a of node.querySelectorAll('a[href]')) { const h = a.getAttribute('href'), f = !/^[a-z]{2,}:/i.test(h) || h.startsWith('file:') ? hrefFile(h) : null; if (f && !h.startsWith('#')) mark(a, f); }
  const want = [];
  for (const c of node.querySelectorAll(':not(pre) > code')) if (PATHY.test(c.textContent) && !/^https?:/i.test(c.textContent) && !c.closest('a')) want.push(c);
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: x => { const u = x.parentElement; if (u.closest('a,.copy') || x.data.length < 5) return NodeFilter.FILTER_REJECT; const c = u.closest('code'); return !c || (c.parentElement.tagName === 'PRE' && !/language-/.test(c.className) && c.textContent.length < 2000) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
  const texts = []; while (walk.nextNode()) texts.push(walk.currentNode);
  for (const x of texts) cut(x, INTEXT, m => { const s = el('span', 'maybe', m); want.push(s); return [s]; });
  if (!want.length) return;
  const own = node.closest('.host'), t = own && [...terms.values()].find(q => q.host === own), p = t && byId(t.pid);
  for (const n of want) { const f = pathOf(n.textContent); if (p && real.get(p.path + '\n' + f.file)) mark(n, f); else asking.push([n, f]); }
  clearTimeout(askTimer); askTimer = setTimeout(askReal, 250);
}
async function askReal() {
  const by = new Map(); const all = asking; asking = [];
  for (const [n, f] of all) { const t = [...terms.values()].find(q => q.host.contains(n)); if (!t) continue; const p = byId(t.pid); if (!by.has(p)) by.set(p, []); by.get(p).push([n, f]); }        // câu đã vẽ lại thì bỏ
  for (const [p, list] of by) {
    const names = [...new Set(list.map(x => x[1].file))].slice(0, 400), ok = new Set(await nah.exist(p.path, names));
    for (const [n, f] of list) if (ok.has(f.file)) { real.set(p.path + '\n' + f.file, true); mark(n, f); }
  }
}
// thay các đoạn khớp trong một nút chữ; make trả về các nút đặt vào chỗ đó
function cut(x, re, make) {
  re.lastIndex = 0; let m, at = 0; const out = [], s = x.data;
  while ((m = re.exec(s))) { const put = make(m[0], m.index, s); if (!put) continue; out.push(s.slice(at, m.index), ...put); at = m.index + m[0].length; }
  if (out.length) x.replaceWith(...out, s.slice(at));
}

// ---------- ô màu ----------
const square = c => { const i = el('i', 'cl'); i.style.setProperty('--c', c); return i; };
const COLOR = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^()\n]{3,60}\)/gi;
function swatches(node) {
  // trong khối mã, hsl(48 95% 54%) bị tô màu thành nhiều mẩu, nên tìm trên cả khối rồi mới chèn
  for (const c of node.querySelectorAll('pre > code')) if (c.firstElementChild) for (const m of [...c.textContent.matchAll(COLOR)].filter(m => m[0][0] !== '#' && CSS.supports('color', m[0])).reverse()) {
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let at = m.index;
    while (w.nextNode()) { const x = w.currentNode; if (at < x.length) { if (!x.data.slice(at).startsWith(m[0])) (at ? x.splitText(at) : x).before(square(m[0])); break; } at -= x.length; }
  }
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), texts = [];
  while (walk.nextNode()) if (/#[\da-f]{3}|\b(rgb|hsl|hwb|lab|lch|okl)/i.test(walk.currentNode.data)) texts.push(walk.currentNode);
  for (const x of texts) {
    const code = x.parentElement.closest('code'), block = code?.parentElement.tagName === 'PRE', style = block && /language-(css|scss|less|html|xml|svg|vue)/.test(code.className);
    cut(x, COLOR, (m, i, s) => {
      if (m[0] === '#') {
        if (/[\w&/#-]/.test(s[i - 1] || '')) return null;                                  // đuôi của link, mã HTML
        if (m.length < 6 && (code ? block && !style : true)) return null;                       // #123 ngoài mã thường là số issue
        if (!code && /^#\d+$/.test(m)) return null;
      }
      if (!CSS.supports('color', m)) return null;
      return [square(m), m];
    });
  }
}
