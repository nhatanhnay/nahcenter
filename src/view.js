'use strict';
// Bấm vào đường dẫn Claude nhắc tới là xem ngay: ảnh, video, âm thanh, PDF, trang HTML, markdown, code.
// Và ô màu nhỏ cạnh mã màu trong câu trả lời.
const MEDIA = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico|mp4|webm|mov|m4v|mkv|ogv)$/i;

// Bấm trong hội thoại thì file thành một tab trong bảng bên phải (outs.js). Khung lớn chỉ dùng khi bấm phóng to, hoặc khi không ở trong hội thoại.
async function openAt(p, file, line, e) {
  if (e?.ctrlKey) { if (!await nah.openFile(p.path, file, line)) toast(T`Không tìm thấy ${where(p, file).rel}`); return; }
  const t = curTerm(p); return t?.kind === 'chat' ? openSide(t, file, Number(line) || 0) : openBig(p, file, line);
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

// ---------- chép ----------
// Ảnh thì chép ảnh, file chữ thì chép chữ, còn lại (PDF, video…) thì chép chính file đó. Bấm phải thì chọn được cách khác.
const COPY = { image: T('Chép ảnh'), text: T('Chép nội dung'), file: T('Chép file'), path: T('Chép đường dẫn') }, COPIED = { image: T('Đã chép ảnh.'), text: T('Đã chép nội dung.'), file: T('Đã chép file, dán vào folder hay khung chat đều được.'), path: T('Đã chép đường dẫn.') };
const PICTURE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i, BINARY = /\.(mp4|webm|mov|m4v|mkv|ogv|mp3|wav|ogg|oga|opus|m4a|aac|flac|pdf|zip|7z|rar|docx?|xlsx?|pptx?|od[tsp]|psd|ai|fig|exe|dll|bin|ttf|otf|woff2?|sqlite|db|pt|onnx)$/i;
const waysOf = (file, r) => [PICTURE.test(file) ? 'image' : '', (r ? r.text != null : !BINARY.test(file) && !PICTURE.test(file)) || /\.svg$/i.test(file) ? 'text' : '', 'file', 'path'].filter(Boolean);
async function copyOut(p, file, what, b) {
  if (b?.busy) return; if (b) b.busy = true; await docSaved(); let r = await nah.copyOut(p.path, file, what).catch(e => ({ error: e.message }));
  if (r.url) r = await toPng(r.url).then(u => nah.copyPng(u)).then(ok => ok ? {} : { error: T('Ảnh này bị hỏng hoặc sai định dạng.') }, () => ({ error: T('Ảnh này bị hỏng hoặc sai định dạng.') }));
  if (b) b.busy = false; if (r.error) return toast(T`Chưa chép được: ${r.error}`); if (b) ticked(b); else toast(COPIED[what]);
}
function toPng(url) {
  return new Promise((yes, no) => { const i = new Image(); i.onerror = no; i.onload = () => { const c = el('canvas'), k = i.naturalWidth || 1024; c.width = k; c.height = i.naturalHeight || 1024; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); yes(c.toDataURL('image/png')); }; i.src = url; });
}
// bấm phải vào file, ở khung xem, ở tab hay ở danh sách Output
function copyMenu(e, p, file, r, v) {
  if (e.target.closest('input,iframe') || !getSelection().isCollapsed) return; e.preventDefault(); e.stopPropagation(); const at = { getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0) };
  openMenu(at, [...rowMenu(v, e), ...waysOf(file, r).map(w => [COPY[w], () => copyOut(p, file, w)])]);
}

// ---------- khung xem ----------
const size = n => n < 1024 ? T`${n} byte` : n < 1048576 ? `${Math.round(n / 1024)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1).replace('.', LOC.dot)} MB` : `${(n / 1073741824).toFixed(1).replace('.', LOC.dot)} GB`;
// một khung xem file: thanh trên và nội dung. v.s = { p, file, line, r, raw } là thứ đang xem
function makeViewer(box, big) {
  const top = el('div', 'vtop'), path = () => v.s.p.path, v = { box, big, s: null, stage: el('div', 'vstage'), name: el('span', 'vname'), info: el('span', 'dim vsize'), saved: el('span', 'dim vsaved'), pos: el('span', 'dim vpos') };
  v.raw = btn('ghost', T('Xem mã'), () => { v.s.raw = !v.s.raw; fillView(v); });
  v.code = btn('ghost', big ? T('Mở trong VS Code') : 'VS Code', () => nah.openFile(path(), v.s.file, v.s.line), T('Mở trong VS Code'));
  v.out = btn('ghost', T('Mở bằng app khác'), () => nah.openOut(path(), v.s.file));
  v.copy = iconBtn('copy', COPY.file, b => copyOut(v.s.p, v.s.file, v.way, b)); v.copy.classList.add('copyb');
  v.dir = iconBtn('folder', T('Mở folder chứa file'), () => nah.openOut(path(), v.s.file, true));
  top.append(v.name, v.info, v.saved, v.pos, el('span', 'grow'), v.raw, v.code, v.out, v.copy, v.dir);
  top.append(big ? iconBtn('x', T('Đóng (Esc)'), closeBig) : iconBtn('expand', T('Phóng to cả cửa sổ'), () => openBig(v.s.p, v.s.file, v.s.line)));
  // chữ thì bôi đen rồi Ctrl+C như thường; không bôi gì thì Ctrl+C chép cả ảnh, cả file chữ
  v.stage.tabIndex = -1; box.addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY') && v.doc) { e.preventDefault(); e.stopPropagation(); undoDoc(v.doc, e.code === 'KeyY' || e.shiftKey); } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyC' && v.s && !v.s.r.error && getSelection().isCollapsed && e.target.tagName !== 'INPUT') { e.preventDefault(); e.stopPropagation(); copyOut(v.s.p, v.s.file, v.way, v.copy); } });
  v.stage.oncontextmenu = v.copy.oncontextmenu = e => { if (v.s && !v.s.r.error) copyMenu(e, v.s.p, v.s.file, v.s.r, v); };
  box.v = v; box.classList.add('viewer'); box.append(top, v.stage); return v;
}
function showIn(v, s) {
  leaveDoc(v);
  const { r, p } = v.s = s; 
  v.name.textContent = where(p, r.file || s.file).rel; v.name.title = r.file || s.file; v.info.textContent = r.size ? size(r.size) : '';
  v.raw.hidden = !r.text || !['page', 'doc'].includes(r.kind); v.code.hidden = !!r.error || !(r.text != null || r.kind === 'image'); v.out.hidden = !r.open; v.dir.hidden = v.copy.hidden = !!r.error;
  v.way = waysOf(r.file || s.file, r)[0]; v.copy.title = `${COPY[v.way]} (Ctrl+C)`; v.copy.setAttribute('aria-label', COPY[v.way]);
  fillView(v);
}
function fillView(v) {
  leaveDoc(v);
  const { r, raw, line, p } = v.s, msg = (text, note) => { const d = el('div', 'empty'); d.append(el('p', '', text)); if (note) d.append(el('p', 'dim', note)); return d; };
  v.raw.textContent = raw ? T('Xem trang') : T('Xem mã'); let n;
  v.box.dataset.kind = r.error ? 'none' : raw ? 'text' : r.kind;
  if (r.error) n = msg(r.error);
  else if (r.kind === 'image') {
    n = el('img'); n.alt = r.file; n.onload = () => zoomTo(v, 0); n.onerror = () => putIn(v, msg(T('Ảnh này bị hỏng hoặc sai định dạng.'))); n.src = r.url;
    n.draggable = false; n.onpointerdown = e => dragPic(v, n, e);
    n.onclick = () => { if (v.dragged) return; if (v.z) zoomTo(v, 0); else if (v.big) zoomTo(v, 1); else openBig(p, v.s.file); };      // đang phóng thì về vừa khung; khung lớn: vừa khung <-> kích thước thật
  } else if (r.kind === 'video' || r.kind === 'audio') {
    n = document.createElement(r.kind); n.controls = true; n.autoplay = true; n.onloadedmetadata = () => { if (n.videoWidth) v.info.textContent = T`${n.videoWidth} × ${n.videoHeight}, ${size(r.size)}`; };
    n.onerror = () => putIn(v, msg(T('Định dạng này không phát được trong app.'), r.open ? T('Bấm "Mở bằng app khác" để xem.') : '')); n.src = r.url;
  } else if (!raw && (r.kind === 'pdf' || r.kind === 'page')) { n = document.createElement('iframe'); if (r.kind === 'page') n.setAttribute('sandbox', 'allow-scripts allow-forms'); n.src = r.url; n.title = r.file; }
  else if (!raw && r.kind === 'doc') {
    n = el('div', 'md vdoc'); if (r.cut) md(n, r.text); else drawDoc(v, n); const base = where(p, r.file).dir;
    n.onclick = e => { if (docClick(v, e)) return; const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const h = a.getAttribute('href') || ''; if (/^https?:/i.test(h)) return openLink(p, h, e); if (h.startsWith('#')) return; const f = hrefFile(h); if (f) (v.big && !e.ctrlKey ? openBig : openAt)(p, /^([a-z]:|[\\/~])/i.test(f.file) || !base ? f.file : `${base}/${f.file}`, f.line, e); };
  } else if (r.text != null) n = textView(v, r, line);
  else n = msg(T('Không xem trước được loại file này.'), r.open ? T('Bấm "Mở bằng app khác" để mở.') : T('Bấm nút folder để tới chỗ chứa file.'));
  putIn(v, n);
  if (n.goto) n.goto();
}
// ---------- phóng ảnh ----------
// v.z là tỉ lệ so với kích thước thật, 0 là vừa khung. x, y: điểm giữ yên trên màn hình, thường là chỗ con trỏ.
const picOf = v => { const n = v.stage.firstChild; return n?.tagName === 'IMG' && n.naturalWidth ? n : null; };
function fitOf(v, n) { const s = v.stage, c = getComputedStyle(s), pad = (...k) => k.reduce((a, x) => a + parseFloat(c[x]), 0); return Math.min(1, (s.offsetWidth - pad('paddingLeft', 'paddingRight')) / n.naturalWidth, (s.offsetHeight - pad('paddingTop', 'paddingBottom')) / n.naturalHeight); }
function zoomTo(v, z, x, y) {
  const n = picOf(v); if (!n) return; const s = v.stage, b = s.getBoundingClientRect(), a = n.getBoundingClientRect(); x ??= b.left + b.width / 2; y ??= b.top + b.height / 2;
  const fx = (x - a.left) / a.width, fy = (y - a.top) / a.height; v.z = z; v.box.classList.toggle('zoomed', !!z);
  n.style.width = z ? n.naturalWidth * z + 'px' : ''; n.style.height = z ? n.naturalHeight * z + 'px' : '';
  if (z) { const c = n.getBoundingClientRect(); s.scrollLeft += c.left + fx * c.width - x; s.scrollTop += c.top + fy * c.height - y; }
  v.box.classList.toggle('drag', !!z && (s.scrollWidth > s.clientWidth || s.scrollHeight > s.clientHeight));
  v.info.textContent = T`${n.naturalWidth} × ${n.naturalHeight}` + (z ? ` · ${Math.round(z * 100)}%` : '');
}
// k: gấp mấy lần so với bây giờ. Đi ngang cỡ vừa khung thì dừng lại ở đó một nấc.
function zoomBy(v, k, x, y) {
  const n = picOf(v); if (!n) return; const fit = fitOf(v, n), old = v.z || fit, z = Math.max(Math.min(fit, 1) / 4, Math.min(Math.max(8, fit * 4), old * k));
  zoomTo(v, (old < fit * .999 && z >= fit) || (old > fit * 1.001 && z <= fit) ? 0 : z, x, y);
}
// ảnh to hơn khung thì giữ chuột kéo để xem chỗ khác
function dragPic(v, n, e) {
  v.dragged = false; if (e.button || !v.box.classList.contains('drag')) return; const s = v.stage, x = e.clientX, y = e.clientY, l = s.scrollLeft, t = s.scrollTop; n.setPointerCapture(e.pointerId);
  n.onpointermove = m => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) > 4) v.dragged = true; if (v.dragged) { s.scrollLeft = l + x - m.clientX; s.scrollTop = t + y - m.clientY; } }; n.onpointerup = n.onpointercancel = () => { n.onpointermove = null; };
}
// settings.js hỏi trước khi đổi cỡ chữ: con trỏ (hoặc bàn phím) đang ở khung ảnh thì phóng ảnh. Trả về true là đã lo.
function zoomPic(at, k, x, y) {
  const box = !Big.box.hidden ? Big.box : at?.closest?.('.viewer'), v = box && (box === Big.box ? Big : box.v); if (!v || v.box.dataset.kind !== 'image') return false;
  if (k) zoomBy(v, k, x, y); else zoomTo(v, 0); return true;
}
function putIn(v, n) { v.z = 0; v.box.classList.remove('zoomed', 'drag'); const old = v.stage.firstChild; if (old?.pause) { old.pause(); old.removeAttribute('src'); old.load(); } v.stage.replaceChildren(n); v.stage.scrollTop = 0; }
// cả file là hai khối chữ (số dòng và mã), nên file dài vẫn nhẹ
function textView(v, r, line) {
  const box = el('div', 'vcode'), num = el('pre', 'vnum'), code = el('pre', 'vtext'), rows = r.text.split('\n').length;
  num.textContent = Array.from({ length: rows }, (_, i) => i + 1).join('\n');
  if (r.text.length < 300000) code.innerHTML = highlight(r.text, langOf(r.file)); else code.textContent = r.text;
  box.append(num, code); if (r.cut) box.append(el('p', 'dim vcut', T`File dài, chỉ hiện ${size(r.cut)} đầu.`));
  if (line > 0 && line <= rows) { const m = el('i', 'vline'); m.style.setProperty('--l', line - 1); box.append(m); box.goto = () => { v.stage.scrollTop = Math.max(0, m.offsetTop - v.stage.clientHeight / 3); }; }
  return box;
}

// ---------- khung lớn ----------
let bigList = null;                         // { p, list, i, line }
async function openBig(p, file, line) {
  const list = MEDIA.test(file) ? await gallery(p, curTerm(p)) : []; if (!list.includes(file)) list.push(file);
  bigList = { p, list, i: list.indexOf(file), line: Number(line) || 0 }; await drawBig();
}
async function drawBig() {
  const b = bigList, file = b.list[b.i]; await docSaved(); const r = await nah.view(b.p.path, file); if (bigList !== b || b.list[b.i] !== file) return;
  if (r.dir) { nah.reveal(r.dir); bigList = null; return; }
  if (r.error && Big.box.hidden) { bigList = null; return toast(r.error); }
  Big.pos.textContent = b.list.length > 1 ? `${b.i + 1} / ${b.list.length}` : ''; Big.nav.forEach(x => { x.hidden = b.list.length < 2; });
  Big.box.hidden = false; showIn(Big, { p: b.p, file, line: b.line, r }); Big.box.focus();
}
function closeBig() { if (Big.box.hidden) return; leaveDoc(Big); Big.box.hidden = true; putIn(Big, el('i')); bigList = null; focusActive(); const t = curTerm(activeProject() || {}); if (t?.map) docSaved().then(() => freshSide(t)); }
const Big = makeViewer($('#viewer'), true); Big.again = () => drawBig();
{
  const go = d => { bigList.i = (bigList.i + d + bigList.list.length) % bigList.list.length; bigList.line = 0; drawBig(); };
  const nav = (d, path, name) => { const b = btn('icon vnav ' + (d < 0 ? 'l' : 'r'), null, () => go(d), name); b.append(svg(path)); return b; };
  Big.nav = [nav(-1, 'left', T('Trước')), nav(1, 'right', T('Sau'))]; Big.box.append(...Big.nav);
  Big.stage.onclick = e => { if (e.target === Big.stage && Big.box.dataset.kind === 'image') closeBig(); };
  Big.box.onkeydown = e => {
    const many = bigList?.list.length > 1 && !/^(VIDEO|AUDIO|INPUT)$/.test(e.target.tagName);
    if (e.key === 'Escape') closeBig(); else if (e.key === 'ArrowLeft' && many) go(-1); else if (e.key === 'ArrowRight' && many) go(1); else return; e.preventDefault(); e.stopPropagation();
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
