'use strict';
// Trang của một project (các phiên) và trang của một phiên: hội thoại, yêu cầu đang chờ, ô trả lời, output.
// Nội dung chỉ được hỏi khi đang mở đúng trang đó, và không lưu lại trên điện thoại.
const route = () => { const m = /^#\/([ps])\/([\w-]{16})(?:\/(out|f\/([\w-]{16})))?$/.exec(location.hash); return m && { kind: m[1], id: m[2], sub: m[3] ? m[3][0] : '', f: m[4] || '' }; };
const ask_ = async (url, o, ms) => { const { s, j } = await call(url, o, true, ms); if (s === 401) { lost(false); pair(); throw new Error('401'); } return { s, j }; };
const AI = { ChatGPT: 'gpt', Gemini: 'gem' };
let at = null, box = null, sess = null, poll = 0;      // at: đường đang mở. box: các phần của trang phiên. sess: lần trả lời gần nhất
const opened = new Set(), drafts = new Map(), tries = new Map();

// ---------- chữ ----------
// ký tự ẩn hay đảo chiều có thể làm câu lệnh trông khác đi, nên hiện chúng ra
const plain = s => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, c => `⟨U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`);
function inline(e, s) {
  let i = 0; for (const m of s.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(<?([^)\s>]+)>?\)|(https?:\/\/[^\s<>"')\]]+)/g)) {
    e.append(s.slice(i, m.index)); i = m.index + m[0].length; const url = m[4] || m[5];
    if (m[1]) e.append(el('code', '', m[1])); else if (m[2]) e.append(el('b', '', m[2])); else if (/^https?:\/\//i.test(url)) { const a = el('a', '', m[3] || url); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; e.append(a); } else e.append(el('code', '', m[3]));
  } e.append(s.slice(i)); return e;
}
function md(text) {
  const out = el('div', 'md'); let para = []; const flush = () => { if (para.length) out.append(inline(el('p'), para.join('\n'))); para = []; }, l = text.split('\n');
  for (let i = 0; i < l.length; i++) {
    const s = l[i], f = /^\s*(```+|~~~+)/.exec(s); let m;
    if (f) { flush(); const c = []; while (++i < l.length && !l[i].trim().startsWith(f[1])) c.push(l[i]); out.append(el('pre', 'code', c.join('\n'))); }
    else if (!s.trim()) flush(); else if ((m = /^\s{0,3}#{1,6}\s+(.*)/.exec(s))) { flush(); out.append(inline(el('p', 'h'), m[1])); } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(s)) { flush(); out.append(el('hr')); }
    else if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(s))) { flush(); const d = el('div', 'li' + (m[1].length > 1 ? ' in' : '')); d.append(el('span', '', /\d/.test(m[2]) ? m[2] : '•'), inline(el('div'), m[3])); out.append(d); }
    else if (/^\s*\|.*\|\s*$/.test(s)) { flush(); const r = []; for (; i < l.length && /^\s*\|.*\|\s*$/.test(l[i]); i++) if (!/^[\s|:-]+$/.test(l[i])) r.push(l[i].trim().slice(1, -1).split(/(?<!\\)\|/)); i--; const w = el('div', 'wide'), t = el('table'); r.forEach((c, k) => { const tr = el('tr'); for (const x of c) tr.append(inline(el(k ? 'td' : 'th'), x.trim())); t.append(tr); }); w.append(t); out.append(w); }
    else if ((m = /^\s*>\s?(.*)/.exec(s))) { flush(); out.append(inline(el('p', 'quote'), m[1])); } else para.push(s);
  } flush(); return out;
}
const diff = l => { const p = el('pre', 'code diff'); for (const s of l) p.append(el('span', { '+': 'add', '-': 'del' }[s[0]] || '', plain(s) + '\n')); return p; };
const parts = body => body.map(b => b.file ? el('p', 'file', plain(b.file)) : b.diff ? (b.all ? (d => { d.append(el('p', 'dim small', T('Thay mọi chỗ giống vậy trong file')), diff(b.diff)); return d; })(el('div')) : diff(b.diff)) : b.code != null ? el('pre', 'code', plain(b.code)) : el('p', '', plain(b.text)));
const size = n => n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1).replace('.', LOC.dot)} MB`;

// ---------- chuyển trang ----------
function head(title, ai, right) { $('#back').hidden = !at; $('h1').replaceChildren(el('span', '', title || 'Nah Satellite')); if (ai && ai !== 'Claude') $('h1').append(el('span', `tag ${AI[ai]}`, ai)); $('#bell').hidden = !!at || pairing || !last; $('#outs').hidden = !right; }
function go() {
  const r = route(), was = at; if (pairing) return; clearTimeout(poll); clearTimeout(timer); at = r; if (!r) { sess = box = null; drawn = ''; head(); $('#main').replaceChildren(); scrollTo(0, was?.top || 0); draw(); pull(); return; }
  if (r.kind !== was?.kind || r.id !== was?.id || r.sub !== was?.sub || r.f !== was?.f) { if (r.id !== was?.id) sess = null; box = null; $('#main').replaceChildren(el('p', 'wait', T('Đang tải…'))); scrollTo(0, 0); head(sess?.title || nameOf(r)); (r.kind === 'p' ? projectPage : r.sub === 'o' ? outsPage : r.sub === 'f' ? filePage : chatPage)(r, true); }
}
const nameOf = r => { for (const p of last?.projects || []) { if (p.id === r.id) return p.name; for (const s of p.sessions) if (s.id === r.id) return s.title; } return ''; };
const gone = text => $('#main').replaceChildren(empty(T('Không mở được'), text || T('Phiên này không còn ở đây.')));
addEventListener('hashchange', go); $('#back').onclick = () => { const r = at; location.hash = r?.sub === 'f' ? `/s/${r.id}/out` : r?.sub ? `/s/${r.id}` : ''; };
$('#outs').onclick = () => { location.hash = `/s/${at.id}/out`; };
const still = r => at === r && !document.hidden, later = (r, f, ms) => { clearTimeout(poll); if (still(r)) poll = setTimeout(f, ms, r); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && at && !pairing) { clearTimeout(poll); (at.kind === 'p' ? projectPage : at.sub ? () => {} : chatPage)(at); } });

// ---------- một project ----------
async function projectPage(r, first) {
  try {
    const [a, b] = await Promise.all([ask_('/api/look'), first || !box ? ask_('/api/project', { id: r.id }) : null]); if (at !== r) return; lost(false); if (b?.s === 404) return gone(b.j.error); if (a.s === 200) { last = a.j; gotAt = Date.now(); skew = last.at - gotAt; }
    if (b) box = { old: b.j.sessions || [] }; const p = last.projects.find(p => p.id === r.id), now = p?.sessions || [], have = new Set(now.map(s => s.id)); head(p?.name || '');
    const ul = el('ul', 'rows'); for (const s of now) ul.append(session(s)); for (const s of box.old) if (!have.has(s.id)) ul.append(session({ ...s, state: 'idle', old: true })); $('#main').replaceChildren(ul.childNodes.length ? ul : empty(T('Chưa có phiên nào'), T('Mở một phiên trong Nah Center, nó sẽ hiện ở đây.')));
  } catch (e) { if (at !== r || e.message === '401') return; lost(true); }
  later(r, projectPage, 4000);
}

// ---------- một phiên ----------
async function chatPage(r, first) {
  if (!box) box = { n: 40, h: '', ends: true };
  try {
    const { s, j } = await ask_('/api/chat', { id: r.id, n: box.n, h: box.h, fresh: !!first }); if (at !== r || !box) return; lost(false); if (s !== 200) return gone(j.error);
    skew = j.at - Date.now(); if (!j.same) { sess = j; box.h = j.h; paint(r); } else busyLine();
  } catch (e) { if (at !== r || e.message === '401') return; lost(true); }
  later(r, chatPage, sess?.state === 'run' ? 1800 : 2500);
}
const nearEnd = () => document.documentElement.scrollHeight - innerHeight - scrollY < 120;
function build(r) {
  const m = $('#main'); box.more = el('button', 'ghost more', T('Xem thêm phần trước')); box.list = el('div', 'items'); box.now = el('p', 'now'); box.ask = el('div'); box.foot = el('div', 'foot2'); box.more.onclick = () => { const y = document.documentElement.scrollHeight - scrollY; box.n = Math.min(400, box.n + 80); box.h = ''; box.hold = y; chatPage(r); };
  box.note = el('p', 'dim small cut'); m.replaceChildren(box.note, box.more, box.list, box.now, box.ask, box.foot); box.nodes = new Map();
}
function paint(r) {
  const s = sess; if (!box.list) build(r); head(s.title, s.ai, true); const end = box.ends || nearEnd(), was = box.nodes, now = new Map(); box.more.hidden = !s.more || box.n >= 400; box.note.hidden = !(s.cut || (s.more && box.n >= 400)); box.note.textContent = T('Phần cũ hơn xem trên máy tính.');
  // các bước liền nhau gom lại; bước nào không đổi thì giữ nguyên ô cũ để chỗ đang đọc không giật
  const groups = []; for (const x of s.items) if (x.k === 'step' && groups.at(-1)?.k === 'steps') groups.at(-1).list.push(x); else groups.push(x.k === 'step' ? { k: 'steps', list: [x] } : x);
  const out = groups.map(g => { const k = JSON.stringify(g), l = was.get(k), e = l?.shift() || item(r, g); now.set(k, [...(now.get(k) || []), e]); return e; }); box.nodes = now; box.list.replaceChildren(...(out.length ? out : [el('p', 'wait', s.error || T('Phiên này chưa có tin nào.'))]));
  busyLine(); askCard(r, s); if (s.ask && s.ctl) box.foot.replaceChildren(), box.form = null; else foot(r, s); if (box.hold) { scrollTo(0, document.documentElement.scrollHeight - box.hold); box.hold = 0; } else if (end) scrollTo(0, document.documentElement.scrollHeight); box.ends = false;
}
function busyLine() { const s = sess; if (!box?.now || !s) return; box.now.hidden = s.state !== 'run'; box.now.textContent = s.since ? T`Đang chạy, ${long(Date.now() + skew - s.since)}` : T('Đang chạy'); }
function item(r, g) {
  if (g.k === 'me') { const e = el('div', 'me'); if (g.text) e.append(el('div', '', g.text)); if (g.pics) e.append(el('div', 'dim small', T`${g.pics} ảnh`)); return e; }
  if (g.k === 'ai') { const e = md(g.text); if (g.live) e.classList.add('live'); return e; } if (g.k === 'note') return el('p', 'note', g.text);
  const rows = g.list.map(x => stepRow(r, x)); if (rows.length < 5) { const d = el('div', 'steps'); d.append(...rows); return d; }
  const d = el('details', 'steps'), key = g.list[0].t; d.open = opened.has(key); d.ontoggle = () => d.open ? opened.add(key) : opened.delete(key); d.append(el('summary', '', T`${rows.length - 2} bước trước đó`), ...rows.slice(0, -2)); const w = el('div', 'steps'); w.append(d, ...rows.slice(-2)); return w;
}
function stepRow(r, x) {
  const w = el('div', 'step ' + x.s), b = el('button', 'sb'), d = el('div', 'sd'); b.append(el('span', 'sv', x.verb), el('span', 'sw', plain(x.what).replace(/\s*\n\s*/g, ' ⏎ '))); d.hidden = true; w.append(b, d);
  const show = async () => { b.setAttribute('aria-expanded', true); d.hidden = false; d.replaceChildren(el('p', 'dim small', T('Đang tải…'))); try { const { s, j } = await ask_('/api/step', { id: r.id, t: x.t }); if (s !== 200) throw new Error(j.error); d.replaceChildren(...parts(j.body)); if (j.out) d.append(el('p', 'dim small', j.bad ? T('Báo lỗi') : T('Kết quả')), el('pre', 'code' + (j.bad ? ' badout' : ''), plain(j.out))); else if (j.done) d.append(el('p', 'dim small', T('Xong, không in ra gì.'))); else d.append(el('p', 'dim small', T('Đang chạy'))); } catch { d.replaceChildren(el('p', 'err', T('Chưa tải được, thử lại nhé.'))); } };
  b.setAttribute('aria-expanded', false); b.onclick = () => { if (d.hidden) { opened.add(x.t); show(); } else { opened.delete(x.t); d.hidden = true; b.setAttribute('aria-expanded', false); } }; if (opened.has(x.t)) show(); return w;
}

// ---------- trả lời và duyệt ----------
const OFF = () => T('Muốn trả lời và duyệt từ đây: trong Nah Center trên máy tính, mở "Xem trên điện thoại" rồi bật "Cho trả lời và duyệt" ở thiết bị này.');
function askCard(r, s) {
  const a = s.ask; if (box.q === (a && a.q + s.ctl)) { const n = box.ask.querySelector('.left'); if (n) n.textContent = s.asks > 1 ? T`còn ${s.asks - 1} yêu cầu nữa` : ''; return; } box.q = a && a.q + s.ctl; box.ask.replaceChildren(); if (!a) return;
  const c = el('section', 'card'), err = el('p', 'err'), t = el('h2', '', a.kind === 'ask' ? T`${s.ai} hỏi bạn` : a.title), born = Date.now(); err.setAttribute('role', 'alert'); c.append(t, el('p', 'dim small left', s.asks > 1 ? T`còn ${s.asks - 1} yêu cầu nữa` : '')); if (a.agent) c.append(el('p', 'dim small', T('từ agent phụ')));
  const send = async o => {
    if (Date.now() - born < 700) return; for (const b of c.querySelectorAll('button,textarea,input')) b.disabled = true; err.textContent = '';      // thẻ vừa hiện ra ngay dưới ngón tay thì chưa nhận
    try { const { s, j } = await ask_('/api/answer', { id: r.id, q: a.q, ...o }); if (s !== 200) throw new Error(j.error); box.q = ''; if (at === r) { box.h = ''; await chatPage(r); } } catch (e) { err.textContent = e.name === 'AbortError' || e instanceof TypeError ? T('Chưa nối được với máy tính, thử lại nhé.') : e.message; for (const b of c.querySelectorAll('button,textarea,input')) b.disabled = false; }
  };
  const press = (text, cls, f) => { const b = el('button', cls, text); b.onclick = f; return b; }, row = (...b) => { const d = el('div', 'acts'); d.append(...b); return d; };
  if (a.kind === 'ask') {
    const got = a.questions.map(() => new Set()), other = []; const ready = () => { go_.disabled = !a.questions.every((q, i) => got[i].size || other[i].value.trim()); }, go_ = press(T('Gửi câu trả lời'), 'primary', () => send({ yes: true, answers: Object.fromEntries(a.questions.map((q, i) => [q.question, [...got[i], other[i].value.trim()].filter(Boolean).join(', ')])) }));
    a.questions.forEach((q, i) => {
      const g = el('div', 'q'); g.append(el('p', 'qt', q.question)); for (const o of q.options) { const b = el('button', 'pick'); b.type = 'button'; b.setAttribute('aria-pressed', false); b.disabled = !s.ctl; b.append(el('span', '', o.label)); if (o.description) b.append(el('span', 'dim small', o.description)); b.onclick = () => { const on = !got[i].has(o.label); if (!q.multi) { got[i].clear(); other[i].value = ''; for (const x of g.querySelectorAll('.pick')) x.setAttribute('aria-pressed', false); } on ? got[i].add(o.label) : got[i].delete(o.label); b.setAttribute('aria-pressed', on); ready(); }; g.append(b); }
      const n = other[i] = el('input', 'say1'); n.placeholder = T('Câu trả lời khác'); n.setAttribute('aria-label', n.placeholder); n.oninput = () => { if (!q.multi && n.value) { got[i].clear(); for (const x of g.querySelectorAll('.pick')) x.setAttribute('aria-pressed', false); } ready(); }; if (s.ctl) g.append(n); c.append(g);
    }); if (s.ctl) { ready(); c.append(err, row(press(T('Bỏ qua'), 'ghost', () => send({ yes: false })), go_)); }
  } else {
    if (a.big) c.append(el('p', '', T('Yêu cầu này dài quá, xem và duyệt trên máy tính nhé.'))); else c.append(...(a.kind === 'plan' ? [md(a.text)] : parts(a.body))); if (a.why) c.append(el('p', 'dim small', plain(a.why)));
    if (s.ctl) {
      c.append(err, row(press(a.kind === 'plan' ? T('Chưa, dừng lại') : T('Không, dừng lại'), 'ghost', () => send({ yes: false })), ...(a.big ? [] : [press(a.kind === 'plan' ? T('Duyệt') : T('Cho phép lần này'), 'primary', () => send({ yes: true }))]))); if (a.kind === 'plan') c.append(el('p', 'dim small', T('Duyệt từ điện thoại thì vẫn hỏi bạn trước mỗi lần sửa file.')));
      const f = el('form', 'say'), n = el('textarea'); n.rows = 1; n.placeholder = T('Hoặc nói nên làm gì khác'); n.setAttribute('aria-label', n.placeholder); f.append(n, el('button', 'ghost', T('Gửi'))); f.onsubmit = e => { e.preventDefault(); if (n.value.trim()) send({ yes: false, say: n.value.trim() }); }; c.append(f);
    }
  }
  if (!s.ctl) c.append(el('p', 'dim small', OFF())); box.ask.append(c);
}
function foot(r, s) {
  const k = `${s.ctl} ${s.rc}`; if (box.form === k) return; box.form = k; const out = [];
  if (s.ctl) {
    const f = el('form', 'say main'), n = el('textarea'), b = el('button', 'primary', T('Gửi')), err = el('p', 'err'); err.setAttribute('role', 'alert'); n.rows = 1; n.placeholder = T`Nhắn cho ${s.ai}`; n.setAttribute('aria-label', n.placeholder); n.value = drafts.get(r.id) || ''; n.oninput = () => drafts.set(r.id, n.value); f.append(n, b); out.push(err, f);
    f.onsubmit = async e => {
      e.preventDefault(); const text = n.value.trim(); if (!text || b.disabled) return; b.disabled = n.disabled = true; err.textContent = ''; const u = tries.get(r.id)?.text === text ? tries.get(r.id).u : crypto.randomUUID(); tries.set(r.id, { text, u });      // gửi lại đúng tin đó thì giữ nguyên mã, máy tính không nhận hai lần
      try { const { s, j } = await ask_('/api/say', { id: r.id, text, u }, 40000); if (s !== 200) throw new Error(j.error); tries.delete(r.id); drafts.delete(r.id); n.value = ''; if (at === r && box) { box.h = ''; box.ends = true; chatPage(r); } } catch (e) { err.textContent = e.name === 'AbortError' || e instanceof TypeError || /^\d+$/.test(e.message) ? T('Chưa nối được với máy tính, thử lại nhé.') : e.message; } b.disabled = n.disabled = false;
    };
  } else out.push(el('p', 'dim small off', OFF())); if (s.rc) { const a = el('a', 'rc', T('Mở phiên này trong app Claude')); a.href = s.rc; a.target = '_blank'; a.rel = 'noopener noreferrer'; out.push(a); } box.foot.replaceChildren(...out);
}

// ---------- output ----------
const KINDS = { sent: T('gửi bạn'), made: T('tạo mới'), edit: T('đã sửa'), ref: '' }, TYPES = { image: T('Ảnh'), video: 'Video', audio: T('Âm thanh'), pdf: 'PDF', page: 'HTML', doc: 'Markdown', text: T('File') };
let outs = null;
async function getOuts(r) { const { s, j } = await ask_('/api/outs', { id: r.id }); if (at !== r) return null; lost(false); if (s !== 200) { gone(j.error); return null; } outs = { id: r.id, ...j }; return outs; }
async function outsPage(r) {
  try {
    const o = await getOuts(r); if (!o) return; head(T('Output')); const ul = el('ul', 'rows');
    for (const x of o.files) { const li = el('li'), a = el('a', 'row'), d = el('span', 'rt'); a.href = `#/s/${r.id}/f/${x.f}`; d.append(el('span', 'rn', x.name), el('span', 'dim small', [KINDS[x.kind], x.dir, size(x.size)].filter(Boolean).join(' · '))); a.append(el('span', 'ty', TYPES[x.type]), d); li.append(a); ul.append(li); }
    $('#main').replaceChildren(o.files.length ? ul : empty(T('Chưa có file nào'), T('File mà phiên tạo, sửa, gửi bạn hoặc nhắc tới sẽ hiện ở đây.')));
  } catch (e) { if (at === r && e.message !== '401') { lost(true); poll = setTimeout(outsPage, 4000, r); } }
}
async function load(r, x, tell) {      // tải từng khúc, vài khúc một lúc
  const first = await piece(0), step = unpacked(first.d).length, all = [unpacked(first.d)]; let done = step, next = 1; const n = step ? Math.ceil(first.size / step) : 1; tell(done / (first.size || 1));
  async function piece(i) { for (let k = 0; ; k++) { try { if (at !== r) throw new Error('thôi'); const { s, j } = await ask_('/api/file', { id: r.id, f: x.f, at: i * (step_ || 0) }, 40000); if (s !== 200) throw Object.assign(new Error(j.error), { stop: true }); if (i && j.mtime !== first.mtime) throw Object.assign(new Error(T('File vừa đổi, mở lại nhé.')), { stop: true }); step_ ||= unpacked(j.d).length; return j; } catch (e) { if (e.stop || e.message === 'thôi' || e.message === '401' || k > 5) throw e; await new Promise(y => setTimeout(y, 1000 * (k + 1))); } } }
  await Promise.all([0, 1, 2].map(async () => { while (next < n) { const i = next++, j = await piece(i); all[i] = unpacked(j.d); done += all[i].length; tell(done / first.size); } })); return new Blob(all);
}
let step_ = 0, urls = [];
const mimes = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', pdf: 'application/pdf' };
const link_ = (b, type) => { const u = URL.createObjectURL(new Blob([b], { type })); urls.push(u); return u; };
async function filePage(r) {
  for (const u of urls.splice(0)) URL.revokeObjectURL(u); step_ = 0;
  try {
    const o = outs?.id === r.id ? outs : await getOuts(r); if (!o) return; const x = o.files.find(x => x.f === r.f); if (!x) return gone(T('File này không còn trong phiên.')); head(x.name);
    const m = $('#main'), stage = el('div', 'stage'), bar = el('div', 'acts'), info = el('p', 'dim small', [x.dir, size(x.size), clock(x.mtime)].filter(Boolean).join(' · ')); m.replaceChildren(info, bar, stage);
    if (x.size > o.max * 1e6) return stage.append(empty(T('File lớn quá'), T`Trên điện thoại xem được file tới ${o.max} MB. File này xem trên máy tính nhé.`));
    const start = async () => {
      const w = el('p', 'wait', T('Đang tải…')); stage.replaceChildren(w); let b; try { b = await load(r, x, p => { w.textContent = p < 1 ? T`Đang tải… ${Math.floor(p * 100)}%` : T('Đang mở…'); }); } catch (e) { if (at !== r || e.message === '401') return; const a = el('button', 'ghost', T('Thử lại')); a.onclick = start; stage.replaceChildren(el('p', 'err', e.stop ? e.message : T('Chưa tải được, thử lại nhé.')), a); return; }
      if (at !== r) return; const save = el('a', 'btn ghost', T('Lưu về máy')); save.href = link_(b, 'application/octet-stream'); save.download = x.name; bar.replaceChildren(save); await showFile(stage, x, b, o);
    };
    if (x.size > 3e6) { const b = el('button', 'primary', T`Tải ${size(x.size)}`); b.onclick = start; stage.append(b); } else await start();
  } catch (e) { if (at === r && e.message !== '401') { lost(true); gone(T('Chưa nối được với máy tính, thử lại nhé.')); } }
}
async function showFile(stage, x, b, o) {
  const mime = mimes[x.name.split('.').pop().toLowerCase()], put = (...e) => stage.replaceChildren(...e), bad = () => put(el('p', 'dim', T('Điện thoại này không hiện được file, lưu về rồi mở nhé.')));
  if (/image|video|audio|page/.test(x.type) && o.old) return put(el('p', 'dim', T('Nah Link trên VPS là bản cũ nên chưa hiện được ảnh, video và HTML. Nó tự cập nhật trong khoảng một giờ, hoặc chạy lại lệnh cài. Lưu về máy thì vẫn được.')));
  if (x.type === 'image') { const i = el('img'); i.alt = x.name; i.onerror = bad; i.onclick = () => i.classList.toggle('full'); i.src = link_(b, mime); return put(i); }
  if (x.type === 'video' || x.type === 'audio') { const v = el(x.type); v.controls = true; v.playsInline = true; v.onerror = bad; v.src = link_(b, mime); return put(v); }
  if (x.type === 'pdf') { if (!navigator.pdfViewerEnabled || o.old) return put(el('p', 'dim', T('Lưu về máy rồi mở để xem PDF.'))); const f = el('iframe', 'tall'); f.title = x.name; f.src = link_(b, mime); return put(f); }
  const buf = new Uint8Array(await b.slice(0, 8000).arrayBuffer()); if (buf.includes(0)) return put(el('p', 'dim', T('File này không phải dạng chữ, lưu về rồi mở nhé.'))); const LONG = 400e3, text = (await b.slice(0, LONG).text()).replace(/^\ufeff/, ''), code = () => [el('pre', 'code', text), ...(b.size > LONG ? [el('p', 'dim small', T('Chỉ hiện phần đầu, lưu về để xem hết.'))] : [])];
  if (x.type === 'doc') return put(md(text)); if (x.type !== 'page') return put(...code());
  // HTML chạy trong khung tách riêng: không thấy khóa hay trang này, và không ra được mạng
  const f = el('iframe', 'tall'), all = await b.text(), t = el('button', 'ghost', T('Xem mã')); let raw = false; f.title = x.name; f.setAttribute('sandbox', 'allow-scripts'); f.referrerPolicy = 'no-referrer'; const ready = e => { if (e.source !== f.contentWindow || e.data !== 'san-sang') return; removeEventListener('message', ready); f.contentWindow.postMessage(all, '*'); }; addEventListener('message', ready); f.src = '/khung.html';
  const hold = el('div'); hold.append(f, el('p', 'dim small', T('Trang chạy tách riêng và không có mạng, nên phần lấy từ internet hay từ file khác sẽ thiếu.'))); const c = el('div'); c.hidden = true; t.onclick = () => { raw = !raw; if (raw && !c.firstChild) c.append(...code()); hold.hidden = raw; c.hidden = !raw; t.textContent = raw ? T('Xem trang') : T('Xem mã'); }; $('#main .acts').append(t); put(hold, c);
}

navigator.serviceWorker?.addEventListener('message', e => { if (/^[\w-]{16}$/.test(e.data?.go) && !pairing) location.hash = `/s/${e.data.go}`; });
if (route()) go(); else pull();
