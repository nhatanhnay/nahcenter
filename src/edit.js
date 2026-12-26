'use strict';
// Sửa thẳng trên trang .md đang xem: bấm vào chữ nào thì gõ được ngay ở đó, kể cả ô trong bảng.
// Trong file chỉ đúng đoạn vừa sửa được thay, phần còn lại giữ nguyên từng ký tự. Vì vậy mỗi đoạn trên trang đều nhớ nó nằm từ đâu tới đâu trong file.
const tagAs = kind => function (tok) { const out = marked.Renderer.prototype[kind].call(this, tok); return tok.at ? out.replace(/^<(\w+)/, `<$1 data-e="${tok.at}"`) : out; };
const DOC = new marked.Marked({ gfm: true, breaks: true, renderer: {
  html: tok => esc(tok.text ?? tok.raw ?? ''), image: tok => `<span class="im" data-m="${esc(tok.raw)}">${esc(tok.text || tok.href || '')}</span>`,
  paragraph: tagAs('paragraph'), heading: tagAs('heading'), tablecell: tagAs('tablecell'), code: tagAs('code'),
// giữ lại phần sau [chữ] đúng như trong file: (link), [tên] hay không có gì; ảnh thì giữ cả cụm
  link(tok) { const out = marked.Renderer.prototype.link.call(this, tok), head = `[${tok.text}]`, tail = tok.raw.startsWith(head) ? tok.raw.slice(head.length) || '[' : tok.raw[0] === '<' ? '<' : ''; return out.replace(/^<a /, `<a data-h="${esc(tail)}" `); },
  text(tok) { return tok.at ? `<span data-e="${tok.at}">${this.parser.parseInline(tok.tokens)}</span>` : false; },
} });

// ---------- đoạn nào nằm ở đâu trong file ----------
const barsAt = line => { const out = []; for (let i = 0; i < line.length; i++) if (line[i] === '\\') i++; else if (line[i] === '|') out.push(i); return out; };
// chữ của một đoạn khi nằm trong file: trong bảng thì | phải có \ phía trước, trong danh sách và trích dẫn thì dòng sau phải thụt vào
const docText = (L, text) => L.kind === 'cell' ? text.replace(/\n/g, ' ').replace(/\|/g, '\\|') : L.cont ? text.replace(/\n/g, '\n' + L.cont) : text;
function mapDoc(src) {
  const toks = DOC.lexer(src), leaves = [], rows = [], items = [];
  const leaf = (tok, a, b, text, more) => { const L = { a, b, end: b, text, cont: '', ...more }; const now = src.slice(a, b);
    if (docText(L, text) !== now) { const X = now.split('\n'), Y = text.split('\n'), c = X.length > 1 && X.length === Y.length && X[1].endsWith(Y[1]) ? X[1].slice(0, X[1].length - Y[1].length) : null; if (c == null || L.kind === 'cell') return; L.cont = c; if (docText(L, text) !== now) return; }      // dòng sau thụt vào kiểu khác
    tok.at = leaves.push(L); };
  // chữ bên trong một mục danh sách hay trích dẫn đã bỏ phần thụt đầu dòng: từng dòng phải là đuôi của dòng gốc thì mới biết nó ở đâu
  const inner = (text, raw, at, S, cont) => {
    const T = text.split('\n'), R = raw.split('\n'), starts = []; let t = 0, o = at; if (T.length > R.length) return null;
    for (let i = 0; i < T.length; i++) { if (!R[i].endsWith(T[i])) return null; starts.push([t, o + R[i].length - T[i].length]); t += T[i].length + 1; o += R[i].length + 1; }
    return { text, cont, abs: i => { let k = starts.length - 1; while (k && starts[k][0] > i) k--; return S.abs(starts[k][1] + i - starts[k][0]); } };
  };
  const walk = (list, S) => { let pos = 0; for (const tok of list) { if (tok.type === 'checkbox') continue; if (!S.text.startsWith(tok.raw, pos)) return; part(tok, pos, S); pos += tok.raw.length; } };
  const part = (tok, pos, S) => {
    const { raw, type } = tok, end = S.abs(pos + raw.trimEnd().length), at = (i, more) => { if (raw.startsWith(tok.text, i)) leaf(tok, S.abs(pos + i), S.abs(pos + i + tok.text.length), tok.text, { cont: S.cont, end, start: S.abs(pos), item: S.item, ...more }); };
    if (type === 'paragraph' || (type === 'text' && tok.tokens)) at(/^\s*/.exec(raw)[0].length, { kind: S.item ? 'li' : 'p' });
    else if (type === 'heading') at((/^ {0,3}#{1,6}[ \t]+/.exec(raw) || /^ */.exec(raw))[0].length, { kind: 'h' });
    else if (type === 'code') { const m = /^ {0,3}(?:`{3,}|~{3,})[^\n]*\n/.exec(raw); if (m) { const t = tok.text.endsWith('\n') && raw[m[0].length + tok.text.length] !== '\n' ? tok.text.slice(0, -1) : tok.text, x = pos + m[0].length; if (raw.startsWith(t, m[0].length)) leaf(tok, S.abs(x), S.abs(x + t.length), t, { cont: S.cont, end, start: S.abs(pos), item: S.item, kind: 'code', lang: tok.lang }); } }
    else if (type === 'blockquote') { const I = inner(tok.text, raw, pos, S, S.cont + '> '); if (I) walk(tok.tokens, I); }
    else if (type === 'list') {
      let p = pos;
      for (const it of tok.items) {
        if (!S.text.startsWith(it.raw, p)) return; const m = /^( *)([*+-]|\d{1,9}[.)])( *)(\[[ xX]\] )?/.exec(it.raw), I = m && inner(it.text, it.raw, p, S, S.cont + ' '.repeat(m[1].length + m[2].length + m[3].length));
        if (I) { I.item = { up: S.item, a: S.abs(p), b: S.abs(p + it.raw.trimEnd().length), out: S.cont, m, loose: it.loose, kids: it.tokens.some(x => x.type === 'list'), check: m[4] ? S.abs(p + m[0].length - 3) : -1 }; items.push(I.item); walk(it.tokens, I); } p += it.raw.length;
      }
    } else if (type === 'table' && !S.cont) {
      let o = S.abs(pos); raw.split('\n').forEach((line, i) => {
        const cells = i === 0 ? tok.header : tok.rows[i - 2], a = o; o += line.length + 1; if (i === 1 || !cells) return;
        const cut = [-1, ...barsAt(line), line.length], segs = cut.slice(1).map((x, k) => [cut[k] + 1, x]); if (!line.slice(...segs[0]).trim()) segs.shift(); if (segs.length > 1 && !line.slice(...segs.at(-1)).trim() && /\|\s*$/.test(line)) segs.pop();
        const row = { a, b: a + line.length, n: tok.header.length, body: i > 1 }; rows.push(row);
        cells.forEach((c, k) => { if (!segs[k]) return; const s = line.slice(...segs[k]), t = s.trim(), x = a + segs[k][0] + (t ? s.indexOf(t) : Math.min(1, s.length)); if (t.replace(/\\\|/g, '|') === c.text) leaf(c, x, x + t.length, c.text, { kind: 'cell', row }); });
      });
    }
  };
  walk(toks, { text: src, cont: '', abs: i => i }); return { toks, leaves, rows, items };
}

// ---------- từ trang về lại chữ markdown ----------
// st: kiểu viết của riêng đoạn này (** hay __, * hay _, xuống dòng kiểu nào)
function mdOf(node, st) {
  let out = ''; const wrap = (mark, s) => { const m = /^(\s*)([^]*?)(\s*)$/.exec(s); return m[2] ? m[1] + mark + m[2] + mark + m[3] : s; };
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += n.data; continue; } if (n.nodeType !== 1 || n.matches('i.cl,.copy,input')) continue;
    const s = mdOf(n, st), tag = n.tagName;
    if (tag === 'BR') out += st.br; else if (tag === 'STRONG' || tag === 'B') out += wrap(st.b, s); else if (tag === 'EM' || tag === 'I') out += wrap(st.i, s); else if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') out += wrap('~~', s);
    else if (tag === 'CODE') { const t = n.textContent, q = '`'.repeat(1 + Math.max(0, ...[...t.matchAll(/`+/g)].map(m => m[0].length))); out += t ? (q.length > 1 ? `${q} ${t} ${q}` : q + t + q) : ''; }
    else if (tag === 'A') { const h = n.dataset.h ?? `(${n.getAttribute('href')})`; out += !h ? s : h === '<' ? `<${s}>` : `[${s}]${h === '[' ? '' : h}`; }
    else if (n.dataset.m) out += n.dataset.m;
    else if (tag === 'DIV' || tag === 'P') out += (out ? '\n' : '') + s; else out += s;
  }
  return out;
}
const mdTidy = (L, s) => { if (!L.text0.includes('\u00a0')) s = s.replace(/\u00a0/g, ' '); return s.replace(/(?:(?: {2}|\\)\n){2,}/g, '\n\n').replace(/^\s+|\s+$/g, ''); };
function docTyped(L) {      // chữ hiện có trong đoạn đang gõ
  if (L.st) return mdTidy(L, mdOf(L.el, L.st)); let s = ''; const go = n => { for (const c of n.childNodes) if (c.nodeType === 3) s += c.data; else if (c.tagName === 'BR') s += '\n'; else go(c); }; go(L.el);
  if (L.kind !== 'code') return mdTidy(L, s); return s.endsWith('\n') && !L.text0.endsWith('\n') ? s.slice(0, -1) : s;
}
// tìm kiểu viết mà đổi trang ra chữ thì được đúng y chữ trong file. Không có kiểu nào thì đoạn đó sửa bằng chữ gốc.
function mdStyle(L) { for (const b of ['**', '__']) for (const i of ['*', '_']) for (const br of ['\n', '  \n', '\\\n']) { const st = { b, i, br }; if (mdOf(L.el, st) === L.text) return st; } return null; }

// ---------- vẽ trang ----------
const pasts = new Map();                 // các lần sửa của từng file, để Ctrl+Z
function drawDoc(v, n, past) {
  const { r, p, file } = v.s, m = mapDoc(r.text), key = p.path + '\n' + r.file, d = v.doc = { v, p, file, key, root: n, src: r.text, leaves: new Set(m.leaves), rows: m.rows, items: m.items, cur: null, q: [], busy: null };
  dress(n, DOC.parser(m.toks)); d.past = past || pasts.get(key); if (!past && d.past?.mtime !== r.mtime) pasts.set(key, d.past = { mtime: r.mtime, done: [], undone: [], group: 0 });
  for (const e of n.querySelectorAll('[data-e]')) ownLeaf(e, m.leaves[e.dataset.e - 1]); for (const i of n.querySelectorAll('li input[type=checkbox]')) i.disabled = false;
  n.classList.add('can'); n.spellcheck = false; docKeys(d); return d;
}
function ownLeaf(e, L) { e.leaf = L; L.el = L.kind === 'code' ? e.querySelector('code') : e; }
// vẽ lại cả trang khi cấu trúc đổi (thêm dòng, bỏ đoạn); at: chỗ cần đặt con trỏ, tính trong file
function redrawDoc(d, at, side) {
  const { v } = d, top = v.stage.scrollTop, q = d.q, busy = d.busy; const n = el('div', 'md vdoc'); v.s.r.text = d.src; const x = drawDoc(v, n, d.past); x.q = q; x.busy = busy; x.fresh = d.fresh; d.moved = x; d.q = []; n.onclick = d.root.onclick; d.root.replaceWith(n); v.stage.scrollTop = top;
  if (at != null) { const far = L => at < L.a ? L.a - at : at > L.b ? at - L.b : 0; let best = null; for (const L of x.leaves) if (L.el && (!best || far(L) < far(best))) best = L; if (best) { editLeaf(x, best); caretEnd(best.el, side); best.el.scrollIntoView({ block: 'nearest' }); } }
  return x;
}
const docNow = d => { while (d.moved) d = d.moved; return d; };

// ---------- thay chữ trong file ----------
function docPut(d, a, b, text, note = true) {
  const old = d.src.slice(a, b); if (old === text) return; const k = text.length - old.length, cur = d.cur;
  d.q.push({ a, old, text, pre: d.src.slice(Math.max(0, a - 80), a), post: d.src.slice(b, b + 80) }); d.src = d.src.slice(0, a) + text + d.src.slice(b); d.v.s.r.text = d.src;
  // thứ đứng sau thì dời cả, thứ bao quanh chỗ vừa sửa thì dài ra; chèn thêm ngay sau đuôi một đoạn thì đoạn đó không dài ra
  const inside = b > a || (cur && cur.pre == null), move = o => { const all = o.a >= b; for (const x of ['a', 'b', 'end', 'start', 'check']) if (o[x] != null && (all || o[x] > b || (o[x] === b && inside && (x === 'b' || x === 'end')))) o[x] += k; };
  for (const L of d.leaves) if (L !== cur) move(L); else if (inside && L.end >= b) L.end += k; d.rows.forEach(move); d.items.forEach(move);
  if (note) { const rec = { a, old, text, g: d.past.group }; d.past.done.push(rec); d.past.undone = []; if (d.past.done.length > 500) d.past.done.shift(); return rec; }
}
// đưa chữ đang gõ vào file
function docSync(d) {
  const L = d.cur; if (!L) return; const text = docTyped(L); if (text === L.text) return;
  if (L.pre != null) { if (!text) return; const s = L.pre + docText(L, text); L.rec = docPut(d, L.a, L.a, s); L.lead = L.pre; L.a += L.pre.length; L.start = L.a; L.pre = null; L.b = L.end = L.a + s.length - L.lead.length; const it = L.item; if (it) { it.a = L.a - L.own; it.b = L.b; if (it.check !== -1) it.check = L.a - 3; d.items.push(it); for (let o = it.up; o; o = o.up) o.b = Math.max(o.b, L.b); } }
  else { const s = docText(L, text), rec = docPut(d, L.a, L.b, s, !L.rec); L.b = L.a + s.length; if (L.rec) L.rec.text = (L.lead || '') + s; else L.rec = rec; }
  L.text = text;
}
let saving = Promise.resolve(); const docSaved = () => saving;      // chờ các lần lưu dở xong rồi mới đọc lại file
function docFlush(d) {
  if (d.busy || !d.q.length) return saving; const q = d.q; d.q = []; d.past.mtime = 0;
  const run = nah.docEdit(d.p.path, d.file, { mtime: d.fresh == null ? d.v.s.r.mtime : 0, edits: q }).catch(e => ({ error: e.message })).then(r => {
    const x = docNow(d); d.busy = x.busy = null; const { s } = x.v;
    if (r.conflict) { navigator.clipboard.writeText(q.map(e => e.text).join('\n')).catch(() => {}); toast(T('Đoạn này vừa được sửa ở chỗ khác nên chưa lưu. Phần bạn gõ đã nằm trong clipboard.')); x.q = []; x.cur = null; pasts.delete(x.key); if (x.v.doc === x) x.v.again?.(true); return; }
    if (r.error) { x.q = [...q, ...x.q]; x.past.mtime = s.r.mtime; docNote(x, T('Chưa lưu'), true); return toast(T`Chưa lưu được: ${r.error}`); }
    if (s.p === x.p && s.file === x.file) { s.r.mtime = r.mtime; s.r.size = r.size; } x.past.mtime = r.mtime; docNote(x, T('Đã lưu'));
    if (r.text != null && r.text !== x.src) { x.past.done = []; x.past.undone = []; x.fresh = r.text; } docCatch(x); if (x.q.length) return docFlush(x);
  });
  d.busy = run; return saving = run;
}
// có người khác cũng vừa sửa file này: vẽ lại bản mới, nhưng đợi gõ xong đã
function docCatch(d) { if (d.fresh == null || d.cur || d.q.length || d.busy || d.v.doc !== d) return; d.src = d.fresh; d.fresh = null; redrawDoc(d); }
function docNote(d, text, bad) { const e = d.v.saved; if (d.v.doc !== d) return; e.textContent = text; e.classList.toggle('bad', !!bad); clearTimeout(e.back); if (!bad) e.back = setTimeout(() => { e.textContent = ''; }, 2000); }

// ---------- vào và ra một đoạn ----------
function caretEnd(e, side) { const r = document.createRange(); r.selectNodeContents(e); r.collapse(side !== 'end'); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
function caretTo(e, n) {      // đặt con trỏ sau n chữ
  const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const x = w.currentNode; if (n <= x.length) { getSelection().collapse(x, n); return; } n -= x.length; } caretEnd(e, 'end');
}
const caretHead = e => { const s = getSelection(), r = document.createRange(); if (!s.rangeCount || !e.contains(s.anchorNode)) return null; r.setStart(e, 0); r.setEnd(s.anchorNode, s.anchorOffset); return r; };
function editLeaf(d, L) {
  if (d.cur === L) return; const s = getSelection(), at = caretHead(L.el)?.toString().length, spot = [s.anchorNode, s.anchorOffset]; if (d.cur) leaveLeaf(d); d = docNow(d); if (!d.leaves.has(L)) return; const e = L.el;
  d.cur = L; L.rec = null; L.lead = ''; L.text0 = L.text; d.past.group++; L.st = L.kind === 'code' ? null : mdStyle(L);
  if (!L.st) { e.textContent = L.text; e.classList.toggle('src', L.kind !== 'code'); } e.contentEditable = L.st ? 'true' : 'plaintext-only'; e.classList.add('on'); e.focus({ preventScroll: true });
  if (at == null) caretEnd(e, 'end'); else if (L.st && e.contains(spot[0])) s.collapse(...spot); else caretTo(e, at);
}
function leaveLeaf(d) {
  const L = d.cur; if (!L) return d; clearTimeout(d.timer); docSync(d); d.cur = null; const e = L.el; if (L.rec && L.rec.old === L.rec.text) d.past.done = d.past.done.filter(x => x !== L.rec); e.removeAttribute('contenteditable'); e.classList.remove('on', 'src');
  if (L.pre != null) { (L.kind === 'li' ? e.closest('li') : e).remove(); d.leaves.delete(L); }
  else if (!L.text && L.rec && L.kind !== 'cell' && L.kind !== 'code' && dropLeaf(d, L)) d = redrawDoc(d);
  else if (L.rec || !L.st) {
    const k = ['p', 'li'].includes(L.kind) ? DOC.lexer(L.text) : null;
    if ((k && (k.length > 1 || (k[0] && k[0].type !== 'paragraph'))) || (L.kind === 'code' && /^ {0,3}(`{3,}|~{3,})/m.test(L.text))) d = redrawDoc(d);      // gõ "# " hay "- " ở đầu thì đoạn đó thành tiêu đề, thành danh sách
    else if (L.kind === 'code') e.innerHTML = highlight(L.text, /^[\w+#-]*/.exec(L.lang || '')[0]); else dressLine(e, DOC.parseInline(L.text));
  }
  docFlush(d); docCatch(d); return docNow(d);
}
function leaveDoc(v) { if (v.doc) { leaveLeaf(v.doc); v.doc = null; v.saved.textContent = ''; } }
// bỏ hẳn một đoạn đã xoá hết chữ, cùng dòng trống theo sau nó
function dropLeaf(d, L) {
  const line = i => d.src.lastIndexOf('\n', i - 1) + 1; let a, b;
  if (L.kind === 'li') { const it = L.item; a = line(it.a); if (it.kids || !/^\s*(?:[*+-]|\d+[.)])\s*(?:\[[ xX]\]\s*)?$/.test(d.src.slice(it.a, L.a)) || d.src.slice(L.end, it.b).trim() || /[^\s>]/.test(d.src.slice(a, it.a))) return false; b = Math.max(it.b, L.end); const nl = d.src.indexOf('\n', b); b = nl < 0 ? d.src.length : nl + 1; if (nl < 0 && a) a--; }
  else { if (L.cont) return false; a = line(L.start); b = Math.max(L.end, L.b); while (d.src[b] === '\n') b++; if (b >= d.src.length) while (a > 1 && d.src[a - 1] === '\n' && d.src[a - 2] === '\n') a--; }
  docPut(d, a, b, ''); return true;
}

// ---------- phím ----------
const inOrder = d => [...d.root.querySelectorAll('[data-e]')].map(e => e.leaf).filter(L => L && d.leaves.has(L));
function hopLeaf(d, L, side) { d = leaveLeaf(d); if (!L || !d.leaves.has(L)) { d.v.stage.focus(); return; } editLeaf(d, L); caretEnd(L.el, side); L.el.scrollIntoView({ block: 'nearest' }); }
const cellAt = (L, k) => { const tr = L.el.parentElement, all = [...tr.closest('table').rows]; return all[all.indexOf(tr) + k]?.cells[L.el.cellIndex]?.leaf; };
function newLeaf(d, after, more) {      // một đoạn mới, chưa có trong file cho tới khi gõ chữ đầu tiên
  const L = { text: '', text0: '', kind: 'p', cont: '', ...more }; L.b = L.end = L.start = L.a; const e = el(L.kind === 'li' ? 'span' : 'p'); e.dataset.e = 'new'; ownLeaf(e, L); d.leaves.add(L);
  let box = e; if (L.kind === 'li') { box = el('li'); box.append(e); } if (after) after.after(box); else d.root.append(box); return L;
}
// Enter: tách đoạn tại con trỏ
function splitLeaf(d) {
  const L = d.cur, r = caretHead(L.el), cut = docTyped(L); if (!r) return; if (!cut) { d = leaveLeaf(d); d.v.stage.focus(); return; }
  let left = cut, right = ''; if (L.st) { const f = document.createRange(); f.setStart(r.endContainer, r.endOffset); f.setEnd(L.el, L.el.childNodes.length); left = mdTidy(L, mdOf(r.cloneContents(), L.st)); right = mdTidy(L, mdOf(f.cloneContents(), L.st)); }
  if (right && !left) return;      // đang ở đầu đoạn: không có gì để tách
  if (right) { L.el.textContent = left; L.st = null; } docSync(d); const it = L.item, g = d.past.group; let pre, a, box, more;
  if (L.kind === 'li') {
    const [, sp, mark, gap, task] = it.m, num = /^\d+/.exec(mark), next = num ? Number(num[0]) + 1 + mark.slice(num[0].length) : mark; a = right ? L.b : Math.max(it.b, L.end);
    pre = '\n' + (it.loose ? it.out.trimEnd() + '\n' : '') + it.out + sp + next + (gap || ' ') + (task ? '[ ] ' : ''); box = L.el.closest('li');
    more = { own: (sp + next + (gap || ' ') + (task ? '[ ] ' : '')).length, item: { ...it, kids: false, check: task ? 0 : -1, m: [null, sp, next, gap || ' ', task] } };
  } else { a = Math.max(L.end, L.b); pre = '\n' + L.cont.trimEnd() + '\n' + L.cont; box = L.el; }
  if (right) { d = leaveLeaf(d); d.past.group = g; const s = pre + docText(L, right); docPut(d, a, a, s); docFlush(d); redrawDoc(d, a + pre.length, 'start'); return; }
  d = leaveLeaf(d); if (!box.isConnected) return; const N = newLeaf(d, box, { a, pre, cont: L.cont, kind: L.kind === 'li' ? 'li' : 'p', ...more }); editLeaf(d, N); N.el.scrollIntoView({ block: 'nearest' });
}
// thêm, xóa hàng thì sửa thẳng trên trang, khỏi vẽ lại cả file
function addRow(d, L) {
  d = leaveLeaf(d); const { row } = L, s = '\n|' + '  |'.repeat(row.n), nl = row.body ? -1 : d.src.indexOf('\n', row.b + 1), a = row.body ? row.b : nl < 0 ? d.src.length : nl; d.past.group++; docPut(d, a, a, s); docFlush(d);
  const tr = L.el.parentElement, body = tr.closest('table').tBodies[0]; if (!row.body && !body) return redrawDoc(d, a + 3, 'start'); const add = el('tr'), one = { a: a + 1, b: a + s.length, n: row.n, body: true }; d.rows.push(one); let first = null;
  for (let k = 0; k < row.n; k++) { const td = el('td'), al = tr.cells[k]?.getAttribute('align'), at = a + 3 + k * 3, N = { a: at, b: at, end: at, text: '', cont: '', kind: 'cell', row: one }; if (al) td.setAttribute('align', al); td.dataset.e = 'new'; ownLeaf(td, N); d.leaves.add(N); add.append(td); first ||= N; }
  if (row.body) tr.after(add); else body.prepend(add); editLeaf(d, first); add.scrollIntoView({ block: 'nearest' });
}
function cutRow(d, L) { d = leaveLeaf(d); const { row } = L; d.past.group++; docPut(d, row.a - 1, row.b, ''); for (const x of [...d.leaves]) if (x.row === row) d.leaves.delete(x); d.rows = d.rows.filter(x => x !== row); L.el.parentElement.remove(); docFlush(d); }
function undoDoc(d, again) {
  d = leaveLeaf(d); const from = again ? d.past.undone : d.past.done, to = again ? d.past.done : d.past.undone; if (!from.length) return; const { g } = from.at(-1); let at = 0;
  while (from.length && from.at(-1).g === g) { const x = from.pop(); to.push(x); const [was, now] = again ? [x.old, x.text] : [x.text, x.old]; docPut(d, x.a, x.a + was.length, now, false); at = x.a; }
  docFlush(d); redrawDoc(d, at, 'end');
}
function docKeys(d) {
  const n = d.root, now = () => docNow(d);
  n.addEventListener('input', () => { const x = now(); clearTimeout(x.timer); x.timer = setTimeout(() => { docSync(x); docFlush(x); }, 700); });
  n.addEventListener('focusout', e => { const x = now(); if (!x.cur || e.target !== x.cur.el) return; if (document.hasFocus()) leaveLeaf(x); else { docSync(x); docFlush(x); } });
  n.addEventListener('beforeinput', e => { if (/^(insertParagraph|insert\w*List|formatUnderline|formatIndent|formatOutdent|formatJustify\w*|insertHorizontalRule)$/.test(e.inputType) && now().cur?.st) e.preventDefault(); });
  n.addEventListener('drop', e => e.preventDefault());
  n.addEventListener('paste', e => { const L = now().cur; if (!L) return; e.preventDefault(); let s = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'); if (L.kind === 'code' || !L.st) return document.execCommand('insertText', false, L.kind === 'cell' || L.kind === 'h' ? s.replace(/\s*\n\s*/g, ' ') : s);
    s = s.trim(); if (['cell', 'h', 'li'].includes(L.kind)) s = s.replace(/\s*\n\s*/g, ' '); document.execCommand(s.includes('\n') ? 'insertHTML' : 'insertText', false, s.includes('\n') ? s.split('\n').map(esc).join('<br>') : s); });
  n.addEventListener('keydown', e => {
    const x = now(), L = x.cur; if (!L || e.isComposing) return; const K = e.key, ctrl = e.ctrlKey || e.metaKey, eat = () => { e.preventDefault(); e.stopPropagation(); }, sel = getSelection(), r = caretHead(L.el), atStart = sel.isCollapsed && r && !r.toString();
    if (K === 'Escape') { eat(); leaveLeaf(x); docNow(x).v.stage.focus(); }
    else if (K === 'Enter' && !ctrl) {
      if (L.kind === 'code') { e.stopPropagation(); return; } eat();
      if (L.kind === 'cell') hopLeaf(x, cellAt(L, e.shiftKey ? -1 : 1), 'end'); else if (e.shiftKey || !L.st) { if (L.kind !== 'h') document.execCommand(L.st ? 'insertLineBreak' : 'insertText', false, '\n'); } else splitLeaf(x);
    } else if (K === 'Tab' && !ctrl) {
      eat(); if (L.kind === 'code') return document.execCommand('insertText', false, '  '); if (L.kind !== 'cell') return;
      const cells = [...L.el.closest('table').querySelectorAll('[data-e]')].map(c => c.leaf), to = cells[cells.indexOf(L) + (e.shiftKey ? -1 : 1)]; if (to) hopLeaf(x, to, 'end'); else if (!e.shiftKey) addRow(x, L);
    } else if (K === 'Backspace' && !ctrl && atStart && L.kind !== 'cell' && L.kind !== 'code' && !docTyped(L)) { eat(); const all = inOrder(x), i = all.indexOf(L), prev = all[i - 1], at = prev?.b; const y = leaveLeaf(x); if (prev) { if (y.leaves.has(prev)) hopLeaf(y, prev, 'end'); else redrawDoc(y, at, 'end'); } }
    else if ((K === 'ArrowUp' || K === 'ArrowDown') && !ctrl && !e.shiftKey && !e.altKey) {
      e.stopPropagation(); const down = K === 'ArrowDown', w = document.createRange(); w.selectNodeContents(L.el); const box = w.getBoundingClientRect(), c = sel.rangeCount && sel.getRangeAt(0).getClientRects()[0], h = parseFloat(getComputedStyle(L.el).lineHeight) || 20;
      if (c && box.height > h * 1.5 && (down ? box.bottom - c.bottom : c.top - box.top) > h * .6) return; const all = inOrder(x), i = all.indexOf(L), to = (L.kind === 'cell' && cellAt(L, down ? 1 : -1)) || all[i + (down ? 1 : -1)]; if (!to) return;
      eat(); const left = c ? c.left : box.left; hopLeaf(x, to, down ? 'start' : 'end'); const y = docNow(x).cur?.el; if (!y) return; w.selectNodeContents(y); const t = w.getBoundingClientRect(), pos = document.caretPositionFromPoint(Math.max(t.left, Math.min(t.right - 1, left)), down ? t.top + 4 : t.bottom - 4); if (pos && y.contains(pos.offsetNode)) sel.collapse(pos.offsetNode, pos.offset);
    } else if (ctrl && !e.altKey && e.code === 'KeyS') { eat(); docSync(x); if (x.q.length) docFlush(x); else docNote(x, T('Đã lưu')); }
    else if (ctrl && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) { const redo = e.code === 'KeyY' || e.shiftKey; if (docTyped(L) !== L.text0 || (L.rec && redo)) { e.stopPropagation(); return; } eat(); undoDoc(x, redo); }
    else if (ctrl && e.code === 'KeyU') eat(); else if (!ctrl || ['KeyB', 'KeyI', 'KeyA', 'KeyC', 'KeyX', 'KeyV'].includes(e.code)) e.stopPropagation();
  });
}
// bấm vào trang: true là đã vào sửa, false là để chỗ khác lo (mở link, mở file)
function docClick(v, e) {
  const d = v.doc; if (!d) return false; const { cur } = d; if (cur && cur.el.contains(e.target)) { if (e.ctrlKey) return false; e.preventDefault(); e.stopPropagation(); return true; }
  if (e.target.type === 'checkbox') { const it = e.target.closest('li').querySelector('[data-e]')?.leaf?.item; if (!it || it.check < 0) { e.preventDefault(); return true; } const x = leaveLeaf(d); x.past.group++; docPut(x, it.check, it.check + 1, e.target.checked ? 'x' : ' '); docFlush(x); return true; }
  if (e.target.closest('a,button,[data-f]') || e.ctrlKey || !getSelection().isCollapsed) return false;
  let box = e.target.closest('[data-e]'); if (!box) { const li = e.target.closest('li'); box = li?.querySelector(':scope > [data-e]'); }
  if (box?.leaf && d.leaves.has(box.leaf)) { editLeaf(d, box.leaf); return true; }
  if (e.target.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,pre')) { toast(T('Đoạn này chưa sửa thẳng ở đây được, mở bằng VS Code nhé.')); return false; }
  // bấm vào khoảng trống dưới cùng thì viết thêm đoạn mới ở cuối
  const last = d.root.lastElementChild; if (e.target === d.root && (!last || e.clientY > last.getBoundingClientRect().bottom)) { const x = leaveLeaf(d), a = x.src.trimEnd().length; editLeaf(x, newLeaf(x, null, { a, pre: a ? '\n\n' : '' })); return true; }
  return false;
}
// thêm vào menu bấm phải khi đang ở trong một hàng của bảng
function rowMenu(v, e) {
  const d = v?.doc && leaveLeaf(v.doc), L = e.target.closest('tr')?.querySelector('[data-e]')?.leaf; if (!d || !L?.row || !d.leaves.has(L)) return [];
  return [[T('Thêm hàng bên dưới'), () => addRow(docNow(d), L)], ...(L.row.body ? [[T('Xóa hàng này'), () => cutRow(docNow(d), L)]] : []), null];
}
addEventListener('beforeunload', () => { for (const v of [Big, ...[...document.querySelectorAll('.side')].map(b => b.v)]) if (v?.doc) leaveLeaf(v.doc); });
