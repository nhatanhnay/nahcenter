'use strict';
// Tab "Hướng dẫn": sửa CLAUDE.md và các file hướng dẫn khác của project.
const GROUPS = [['start', T('Claude đọc đầu mỗi phiên')], ['need', T('Claude đọc khi cần')], ['user', T('Dùng chung mọi project')], ['conf', T('Cài đặt: quyền, hook, MCP')], ['other', T('File .md khác, Claude không tự đọc')]];

function openDocs(p, file) {
  let t = p.terms.find(x => x.kind === 'doc');
  if (!t) { t = newDocs(p); p.terms.push(t); terms.set(t.id, t); }
  p.cur = p.terms.indexOf(t); render(); focusActive();
  t.refresh().then(() => { if (file || !t.file) t.open(file || t.items[0]?.file); });
}
function newDocs(p) {
  const host = el('div', 'host docs');
  const t = { id: 'd' + nextId++, kind: 'doc', pid: p.id, host, status: 'idle', name: T('Hướng dẫn'), line: '', used: false, items: [], drafts: new Map(), file: null };
  const side = el('div', 'dside'), find = el('input', 'say'), list = el('div', 'dlist'), main = el('div', 'dmain');
  const head = el('div', 'dhead'), name = el('span', 'vname'), hint = el('span', 'dim'), ta = el('textarea', 'dtext'), view = el('div', 'md dview'), foot = el('div', 'dfoot');
  find.placeholder = T('Tìm hoặc tạo file'); find.setAttribute('aria-label', find.placeholder); ta.spellcheck = false; ta.setAttribute('aria-label', T('Nội dung file')); view.hidden = true;
  const bView = btn('ghost', T('Xem trước'), () => { view.hidden = !view.hidden; ta.hidden = !view.hidden; bView.textContent = view.hidden ? T('Xem trước') : T('Sửa tiếp'); if (!view.hidden) md(view, ta.value); else ta.focus(); });
  const bSave = btn('primary', T('Lưu'), () => save_(), T('Lưu (Ctrl+S)')), bCode = btn('ghost', T('Mở trong VS Code'), () => nah.openFile(p.path, t.file));
  // project chưa có CLAUDE.md: để Claude viết, hoặc tự viết
  const none = el('div', 'dnone'); none.hidden = true;
  head.append(name, hint, el('span', 'grow'), bView, bCode, bSave); main.append(head, none, ta, view, foot); side.append(find, list); host.append(side, main);

  const draft = () => t.drafts.get(t.file), dirty = d => d && d.now !== d.text;
  const item = f => t.items.find(i => i.file === f);
  function drawState() {
    const d = draft(); bSave.disabled = !dirty(d) && !(d?.missing && d.now); t.used = [...t.drafts.values()].some(dirty); reportUsed();
    list.querySelectorAll('.ditem').forEach(b => { b.classList.toggle('on', b.dataset.f === t.file); b.classList.toggle('dirty', !!dirty(t.drafts.get(b.dataset.f))); });
  }
  let seq = 0;
  async function drawList() {
    const q = find.value.trim(), low = q.toLowerCase(), n = ++seq, hit = t.items.filter(i => i.label.toLowerCase().includes(low));
    const row = (f, label, note) => { const b = btn('ditem', null, () => t.open(f)); b.dataset.f = f; b.title = label; const i = label.lastIndexOf('/'); b.append(el('span', 'dn', label.slice(i + 1)), el('span', 'dim', [i > 0 ? label.slice(0, i) : '', note].filter(Boolean).join(' · '))); return b; };
    const out = [];
    for (const [g, title] of GROUPS) { const rows = hit.filter(i => i.group === g); if (rows.length) out.push(el('div', 'dg', title), ...rows.map(i => row(i.file, i.label, i.note))); }
    if (q) {                       // còn lại: mọi file chữ trong project, hoặc tạo file .md mới
      const more = (await nah.chatFiles(p.path, q)).filter(f => !hit.some(i => i.label === f)); if (n !== seq) return;
      if (more.length) out.push(el('div', 'dg', T('File khác trong project')), ...more.map(f => row(f, f, '')));
      if (/^[^\\:*?"<>|]+\.md$/i.test(q) && !q.includes('..') && !hit.some(i => i.label.toLowerCase() === low) && !more.some(f => f.toLowerCase() === low)) out.push(row(q, q, T('tạo file mới')));
    }
    list.replaceChildren(...(out.length ? out : [el('p', 'dim', T('Không có file nào khớp.'))])); drawState();
  }
  let maker = null, watchId = 0;                     // phiên đang viết CLAUDE.md
  const making = () => maker && terms.get(maker.id) === maker && (maker.working || maker.bgRun || maker.asks.length);
  function drawNone(on) {
    none.hidden = !on; main.classList.toggle('blank', on); if (!on) return; ta.hidden = true; foot.textContent = ''; const busy = making();
    const go = busy ? btn('primary', T('Xem phiên đang viết'), () => { p.cur = p.terms.indexOf(maker); render(); focusActive(); }) : btn('primary', T('Để Claude viết'), make);
    none.replaceChildren(el('h3', '', busy ? T('Claude đang viết CLAUDE.md') : T('Project này chưa có CLAUDE.md')),
      el('p', 'dim', busy ? T('Viết xong thì nội dung hiện ở đây.') : T('Đây là file Claude đọc đầu mỗi phiên: project làm gì, chạy và kiểm tra thế nào, cần tuân theo gì. Claude có thể tự xem qua project rồi viết giúp, bạn sửa lại sau. Việc này tốn usage.')),
      go, btn('ghost', T('Tự viết'), () => { drawNone(false); ta.hidden = false; foot.textContent = T('File chưa có trên máy, sẽ được tạo khi bạn lưu.'); ta.focus(); }));
  }
  // lệnh /init của Claude Code, chạy trong một phiên riêng để bạn theo dõi được
  function make() {
    maker = newChat(p, { title: T('Viết CLAUDE.md') }); submit(maker, '/init'); drawNone(true); clearInterval(watchId); let quiet = 0;
    watchId = setInterval(async () => {
      if (terms.get(t.id) !== t) return clearInterval(watchId); quiet = making() ? 0 : quiet + 1; await t.sync();
      if (!draft()?.missing || quiet > 2) { clearInterval(watchId); if (!none.hidden) drawNone(true); }      // viết xong, hoặc phiên dừng mà chưa có file
    }, 2000);
  }
  t.refresh = async () => { t.items = await nah.guideList(p.path); await drawList(); };
  t.open = async f => {
    if (!f) return; f = t.items.find(i => i.label === f)?.file || f; if (t.file && draft()) draft().pos = [ta.selectionStart, ta.scrollTop];
    let d = t.drafts.get(f);
    if (!dirty(d)) { const r = await nah.guideRead(p.path, f); if (r.error) return toast(r.error); d = { ...r, now: r.missing && /\.json$/i.test(f) ? '{\n  \n}\n' : r.text, pos: d?.pos }; t.drafts.set(f, d); }
    t.file = f; const i = item(f); name.textContent = i?.label || f; name.title = f; hint.textContent = i?.note && !i.missing ? i.note : ''; foot.textContent = d.missing ? T('File chưa có trên máy, sẽ được tạo khi bạn lưu.') : '';
    ta.value = d.now; ta.hidden = false; view.hidden = true; bView.textContent = T('Xem trước'); bView.hidden = !/\.md$/i.test(f); main.classList.add('has');
    ta.setSelectionRange(d.pos?.[0] || 0, d.pos?.[0] || 0); ta.scrollTop = d.pos?.[1] || 0; drawState(); drawNone(!!(d.missing && !d.now && i?.missing && i.group === 'start')); if (visible(t)) t.focus();
  };
  async function save_(force) {
    const f = t.file, d = draft(); if (!d) return; const sent = d.now;
    if (/\.json$/i.test(f)) try { JSON.parse(sent); } catch (e) { return void (foot.textContent = T`Chưa lưu: JSON sai cú pháp (${e.message}).`); }
    const r = await nah.guideWrite(p.path, f, { text: sent, crlf: d.crlf, bom: d.bom, mtime: d.mtime, force });
    if (r.conflict) {
      if (await nah.confirm(T('File đã bị thay đổi ở nơi khác'), T`${name.textContent} vừa được sửa bởi Claude hoặc chương trình khác. Lưu đè sẽ mất thay đổi đó.`, T('Lưu đè'))) save_(true);
      return;
    }
    if (r.error) return void (foot.textContent = r.error);
    const born = d.missing; Object.assign(d, { text: sent, mtime: r.mtime, missing: false });
    const g = item(f)?.group || 'other';
    foot.textContent = T('Đã lưu. ') + { start: T('Phiên mới sẽ đọc bản này. Phiên đang mở vẫn theo bản cũ cho tới khi bạn gõ /compact hoặc /clear.'), user: T('Phiên mới ở mọi project sẽ đọc bản này.'), need: T('Claude sẽ đọc bản này khi cần tới.'), conf: T('Phiên mới sẽ dùng cài đặt này.'), other: '' }[g];
    drawState(); if (born) t.refresh();
  }
  // quay lại tab: nạp bản mới nếu Claude vừa sửa file mà bạn chưa sửa gì
  t.sync = async () => { const f = t.file, d = draft(); if (!d || dirty(d)) return; const m = await nah.guideStat(p.path, f); if (m && m !== d.mtime && t.file === f && !dirty(d)) { const born = d.missing; if (born) await t.refresh(); await t.open(f); foot.textContent = born ? '' : T('Đã nạp bản mới nhất từ máy.'); } };
  t.focus = () => t.file && !ta.hidden ? ta.focus() : (none.hidden ? find : none.querySelector('.primary')).focus();
  ta.oninput = () => { draft().now = ta.value; foot.textContent = ''; drawState(); };
  ta.onkeydown = e => { if (e.key === 'Tab' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '  '); } };
  host.addEventListener('keydown', e => { if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyS') { e.preventDefault(); if (!bSave.disabled) save_(); } });
  find.oninput = drawList; find.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) list.querySelector('.ditem')?.click(); };
  view.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const h = a.getAttribute('href') || ''; if (/^https?:/i.test(h)) openLink(p, h, e); });
  bSave.disabled = true;
  return t;
}
