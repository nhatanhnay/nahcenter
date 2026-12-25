'use strict';
// Góc trái dưới: RAM đang chiếm và nút Cài đặt.
const live = () => [...terms.values()].filter(t => t.kind === 'chat' && t.live);
// các công tắc chung cho cả app; bảng lệnh / và nút Cài đặt dùng cùng một chỗ này
const SWITCH = {
  remote: { label: 'Remote Control cho mọi phiên', on: () => remoteOn, flip: v => { remoteOn = v; nah.save({ remote: v }); if (v) for (const t of live()) if (!['connected', 'connecting'].includes(t.rc?.state)) setRemote(t, true); } },
  notify: { label: 'Thông báo của Windows', sub: 'Khi bạn đang ở app khác', find: 'notification toast', on: () => notifyOn, flip: v => { notifyOn = v; nah.save({ notify: v }); } },
  // engine chỉ nhận lựa chọn này lúc mở phiên, nên nối lại
  hints: { label: 'Gợi ý câu tiếp theo', sub: 'Chữ mờ trong ô nhập, Tab để lấy', find: 'prompt suggestion goi y tab', on: () => hintsOn, flip: v => { hintsOn = v; flags = { ...flags, promptSuggestionEnabled: v }; nah.save({ flags }); relinked = 1; for (const t of terms.values()) if (t.kind === 'chat') { if (!v) t.hint = ''; footer(t); } for (const t of live()) { t.relink = true; relink(t); } } },
  go: { label: 'Tự chạy tiếp khi limit có lại', sub: 'Cho phiên đang dở bị hết limit', find: 'limit usage tiep tuc continue', on: () => autoGo, flip: v => { autoGo = v; nah.save({ autoGo: v }); for (const t of terms.values()) if (t.hold) { t.hold.on = v; drawHold(t); } } },
  auto: { label: 'Tự cập nhật từ GitHub', sub: 'Tải sẵn, áp dụng khi mở lại app', find: 'update cap nhat phien ban', on: () => autoUpdate, flip: v => { autoUpdate = v; nah.save({ autoUpdate: v }); if (v) nah.updateCheck(); } },
  flagged: { label: 'Tự đổi model khi tin nhắn bị gắn cờ', sub: 'Tắt thì phiên sẽ tạm dừng', find: 'flagged switch models', on: () => flags.switchModelsOnFlag, flip: v => { flags = { ...flags, switchModelsOnFlag: v }; nah.save({ flags }); for (const t of live()) nah.chatFlags(t.id, flags); } },
};
let version = '', autoUpdate = true, fresh_ = { state: '' };
// ---------- cỡ chữ ----------
const SIZE = { text: [13, 10, 20], mono: [14, 10, 24] }, sizes = { text: 13, mono: 14 };      // [mặc định, nhỏ nhất, to nhất]
function applySizes() {
  const css = document.documentElement.style; css.setProperty('--z', sizes.text / SIZE.text[0]); css.setProperty('--m', sizes.mono / SIZE.mono[0]);
  for (const t of terms.values()) if (t.x) t.x.options.fontSize = sizes.mono;
  const t = curTerm(activeProject()); if (t?.x?.element) requestAnimationFrame(() => fitIn(t.host.parentElement)); else if (t?.kind === 'chat') { if (t.stick) scroll(t, true); wakeLog(t); }
}
function setSize(k, v) { const [, a, b] = SIZE[k]; sizes[k] = Math.max(a, Math.min(b, v)); applySizes(); nah.save({ sizes: { ...sizes } }); }
// Ctrl + = / - / 0: chỉnh cả hai cùng lúc
function zoomKey(e) {
  const d = { Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1, Digit0: 0, Numpad0: 0 }[e.code]; if (d === undefined || !e.ctrlKey || e.altKey) return;
  e.preventDefault(); e.stopPropagation(); zoom(d);
}
function zoom(d) { for (const k of ['text', 'mono']) setSize(k, d ? sizes[k] + d : SIZE[k][0]); toast(`Cỡ chữ ${sizes.text}, code ${sizes.mono}`); }
addEventListener('keydown', zoomKey, true);
// Ctrl + lăn chuột: mỗi nấc một cỡ. Touchpad gửi nhiều mẩu nhỏ nên cộng dồn cho đủ một nấc.
let rolled = 0, rolledAt = 0;
addEventListener('wheel', e => {
  if (!e.ctrlKey || e.altKey) return; e.preventDefault(); e.stopPropagation();
  if (e.timeStamp - rolledAt > 400 || rolled * e.deltaY < 0) rolled = 0; rolledAt = e.timeStamp; rolled += e.deltaY;
  if (Math.abs(rolled) >= 80) { zoom(rolled < 0 ? 1 : -1); rolled = 0; }
}, { capture: true, passive: false });
function settingsMenu() {
  const p = activeProject(), again = fn => () => { fn(); setTimeout(settingsMenu); }, sw = s => ({ check: s.label, on: s.on, flip: s.flip });
  openMenu($('#gear'), [{ title: 'Cài đặt', sub: version ? `Nah Center ${version}` : '' },
    { step: 'Cỡ chữ', value: () => sizes.text, set: v => setSize('text', v), min: SIZE.text[1], max: SIZE.text[2] }, { step: 'Cỡ chữ code và terminal', value: () => sizes.mono, set: v => setSize('mono', v), min: SIZE.mono[1], max: SIZE.mono[2] }, null,
    { title: '', sub: 'Phiên mới bắt đầu ở chế độ' }, { chips: MODES.map(([v, n]) => [n, again(() => { newMode = v; nah.save({ startMode: v }); }), v === newMode]) },
    { title: '', sub: 'Khi bấm link web' }, { chips: [['ask', 'Hỏi'], ['app', 'Trong app'], ['web', 'Trình duyệt']].map(([v, n]) => [n, again(() => setLinks(v)), v === linkMode]) },
    null, ...Object.values(SWITCH).map(sw), ...(fresh_.state === 'none' ? [] : [['Kiểm tra bản mới', checkNow, updateText()]]),
    ...(p ? [null, { title: acctOf(p).email || (acctOf(p).key ? 'Đang dùng API key' : 'Chưa rõ tài khoản'), sub: [planName(acctOf(p).plan), `dùng cho mọi project ${p.wsl ? 'trong ' : ''}${where_(p)}`].filter(Boolean).join(', ') }, ['Đổi tài khoản…', () => login(p), 'Mở terminal']] : [])]);
  $('#menu .mh:last-of-type')?.classList.add('acct'); if (p && !acctOf(p).email) checkAccount(p).then(a => { if (a?.email && !$('#menu').hidden && $('#menu .mh.acct')) settingsMenu(); });
  $('#menu').classList.add('wide'); $('#menu').place();
}
$('#gear').onclick = settingsMenu;

// ---------- cập nhật ----------
const updateText = () => ({ latest: 'Đang là bản mới nhất', new: 'Có bản mới', error: 'Chưa kiểm tra được', split: 'Cần cập nhật tay', dirty: 'Bạn có sửa code' }[fresh_.state] || '');
function drawUpdate() {
  const b = $('#update'), n = busyChats().length; b.hidden = fresh_.state !== 'new'; if (b.hidden) return;
  b.querySelector('span').textContent = !updWait ? 'Có bản mới, cập nhật' : n ? `Đợi ${n} phiên xong rồi cập nhật` : 'Sắp cập nhật…';
  b.title = `Bản mới có:\n${fresh_.news.slice(0, 8).map(x => '- ' + x).join('\n')}\n\nBấm để cập nhật và mở lại app. Hội thoại được giữ nguyên.${fresh_.install ? ' Lần này phải cài thêm thư viện nên mất vài phút.' : ''}`;
}
async function checkNow() {
  toast('Đang hỏi GitHub…'); const s = await nah.updateCheck();
  toast({ latest: 'Đang là bản mới nhất.', new: 'Có bản mới. Bấm nút ở góc trái dưới để cập nhật.', none: 'Folder này không nối với GitHub nên không tự cập nhật được.', split: 'Lịch sử trên GitHub khác với máy này. Chạy: git fetch, rồi git reset --hard origin/main', dirty: 'Bạn có sửa code trong folder nahcenter nên app không tự ghi đè.', error: `Chưa kiểm tra được: ${s.why || 'không rõ lý do'}` }[s.state]);
}
nah.onUpdate(s => { fresh_ = s; drawUpdate(); });
// App tắt thì Claude Code cũng tắt theo, nên có phiên đang chạy thì mặc định đợi chúng xong rồi mới cập nhật.
let updWait = false, calmAt = 0;
const busyChats = () => [...terms.values()].filter(t => t.kind === 'chat' && (t.working || t.bgRun || t.asks.length));
function waitUpdate(on) { updWait = on; calmAt = 0; drawUpdate(); }
async function applyUpdate() {
  waitUpdate(false); const shell = [...terms.values()].some(t => t.kind === 'term' && t.used);      // terminal đang có việc thì main hỏi lại lúc đóng
  if (!await nah.updateApply(!shell)) toast('Không tìm thấy Node.js để cập nhật. Đóng app rồi gõ nah trong terminal.');
}
$('#update').onclick = async () => {
  if (fresh_.install && !updWait && !await nah.confirm('Cập nhật Nah Center?', 'Lần này phải cài thêm thư viện nên mất vài phút. App sẽ tắt rồi tự mở lại khi xong.', 'Cập nhật')) return;
  const n = busyChats().length; if (!n) return applyUpdate();
  openMenu($('#update'), [{ title: `${n} phiên Claude đang chạy`, sub: 'Muốn cập nhật thì app phải tắt rồi mở lại.' },
    updWait ? ['Thôi, không đợi nữa', () => waitUpdate(false)] : ['Đợi chạy xong rồi tự cập nhật', () => waitUpdate(true)], ['Cập nhật ngay', applyUpdate, 'Cắt ngang việc đang chạy']]);
};
setInterval(() => {
  if (!updWait) return; if (fresh_.state !== 'new') return waitUpdate(false);
  if (busyChats().length || [...terms.values()].some(t => t.kind === 'chat' && hasDraft(t))) calmAt = 0;      // đang gõ dở thì cũng đợi
  else if (!calmAt) calmAt = Date.now(); else if (Date.now() - calmAt > 5000) return void applyUpdate();      // yên 5 giây, vì agent xong là Claude thường chạy tiếp
  drawUpdate();
}, 1000);
function tellUpdated(u) { if (u?.error) toast('Lần cập nhật vừa rồi chưa xong, đang chạy bản cũ.'); else if (u?.news?.length) toast(`Đã cập nhật: ${u.news[0]}${u.news.length > 1 ? ` và ${u.news.length - 1} thay đổi khác` : ''}`); }

// ---------- RAM ----------
const heavy = mb => mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(1).replace('.', ',')} GB`;
let ram = null, ramBusy = false, ramAt = 0;
async function sampleAll() {
  if (ramBusy || document.hidden) return; ramBusy = true; ramAt = Date.now();
  try {
    const r = await nah.ramAll(); ram = r; for (const [id, m] of Object.entries(r.chats)) { const t = terms.get(id); if (t?.live) { t.ram = m ? split(t, m) : { none: true }; drawMapButton(t); if (t.map) drawMap(t); } }
  } finally { ramBusy = false; }
  paintRam();
}
const chatMb = m => m ? m.procs.reduce((s, x) => s + x.kb, 0) / 1024 : 0;
// RAM của một project: mọi phiên Claude của nó cộng lại, kể cả lệnh Claude đang chạy như dev server
const projMb = p => ram ? p.terms.reduce((s, t) => s + (t.live ? chatMb(ram.chats[t.id]) : 0), 0) : 0;
function projRam(r, p) {
  const mb = projMb(p), n = r.querySelector('.pram'), text = mb ? heavy(mb) : ''; if (n.textContent !== text) n.textContent = text;
  n.title = mb ? `RAM của project ${p.name}: ${text}\n${p.terms.filter(t => t.live).length} phiên Claude, chạy trong ${p.wsl ? 'WSL' : 'Windows'}` : '';
}
function paintRam() {
  document.querySelectorAll('.proj').forEach(r => { const p = byId(r.dataset.id); if (p) projRam(r, p); });
  const b = $('#ram'); if (!ram) { b.hidden = true; return; } b.hidden = false;
  const claude = Object.entries(ram.chats).filter(([id]) => terms.has(id)).reduce((s, [, m]) => s + chatMb(m), 0), all = ram.app + claude, pct = Math.min(100, 100 * all / ram.machine);
  b.className = 'urow' + (pct >= 60 ? ' full' : pct >= 40 ? ' high' : '');
  b.querySelector('.uwhen').textContent = `trong ${Math.round(ram.machine / 1024)} GB`; b.querySelector('b').textContent = heavy(all); b.querySelector('.ubar i').style.width = pct + '%';
  b.title = `RAM đang chiếm: ${heavy(all)}\nNah Center ${heavy(ram.app)}, Claude Code ${heavy(claude)}\nBấm để xem từng phiên`;
}
function ramMenu() {
  if (!ram) return;
  const rows = Object.entries(ram.chats).map(([id, m]) => [terms.get(id), chatMb(m)]).filter(x => x[0] && x[1]).sort((a, b) => b[1] - a[1]), claude = rows.reduce((s, x) => s + x[1], 0);
  const inside = rows.reduce((s, x) => s + (byId(x[0].pid).wsl ? x[1] : 0), 0), out = claude - inside;      // Claude Code của project WSL nằm trong máy ảo WSL
  openMenu($('#ram'), [{ title: `RAM đang chiếm: ${heavy(ram.app + claude)}`, sub: [`Nah Center ${heavy(ram.app)} (Windows)`, inside && `Claude Code ${heavy(inside)} (WSL)`, out && `Claude Code ${heavy(out)} (Windows)`].filter(Boolean).join(', ') }, ...(rows.length ? [null] : []),
    ...projects.map(p => [p, rows.filter(x => x[0].pid === p.id)]).filter(x => x[1].length).sort((a, b) => projMb(b[0]) - projMb(a[0])).flatMap(([p, own]) => {
      const h = el('div', 'mh pgroup'); h.append(el('span', '', p.name), el('b', '', heavy(own.reduce((s, x) => s + x[1], 0))));
      return [h, ...own.map(([t, mb]) => [label(t), () => { p.cur = p.terms.indexOf(t); show(p.id); }, heavy(mb)])];
    })]);
  $('#menu').classList.add('wide'); $('#menu').place();
}
$('#ram').onclick = ramMenu;
setInterval(() => { if (document.hasFocus() || Date.now() - ramAt > 28000) sampleAll(); }, 10000);      // không nhìn tới thì đo thưa hơn

// ---------- tài khoản ----------
// Mỗi nơi (Windows, từng bản WSL) một đăng nhập, chung với VS Code và lệnh claude ở đó. accts: { nơi: { email, plan, key } }
let accts = {};
const placeOf = p => p?.wsl || '', acctKey = p => placeOf(p) + '|', acctOf = p => accts[placeOf(p)] || {};
const planName = s => s ? 'gói ' + s[0].toUpperCase() + s.slice(1) : '';
const where_ = p => p.wsl ? `WSL ${p.wsl}` : 'Windows';
function setAcct(p, { email = '', plan = '', key = false }) { plan = plan.replace(/^claude\s+/i, '').toLowerCase(); const a = acctOf(p); if (a.email === email && a.plan === plan && !!a.key === !!key) return; accts[placeOf(p)] = { email, plan, key }; nah.save({ acct: accts }); }
// phiên vừa mở cho biết nó đang dùng tài khoản nào
function sawAccount(p, r) { if (r?.email) setAcct(p, { email: r.email, plan: r.plan || acctOf(p).plan || '' }); else if (!acctOf(p).email) checkAccount(p); }
async function checkAccount(p) { const r = await nah.acctStatus(placeOf(p)); if (r) setAcct(p, r); return r; }
// Đăng nhập do Claude Code gốc làm: app chỉ mở terminal với câu lệnh điền sẵn, bạn nhấn Enter để chạy.
async function login(p) {
  const t = newTerm(p, { cmd: await nah.acctCmd(placeOf(p), shellId), noEnter: true, name: 'Đăng nhập' }), was = await nah.acctStatus(placeOf(p));
  toast('Nhấn Enter trong terminal để đăng nhập bằng Claude Code.');
  // đợi tới khi tài khoản đổi, hoặc bạn đóng tab
  for (let i = 0; i < 150; i++) {
    await new Promise(r => setTimeout(r, 4000)); const open = terms.has(t.id), now = await nah.acctStatus(placeOf(p));
    if (now?.on && (!was?.on || now.email !== was.email)) return loginDone(p); if (!open) return;
  }
}
// Đăng nhập xong thì nối lại mọi phiên ở nơi đó để dùng tài khoản mới. Phiên đang chạy dở thì đợi xong lượt. Hội thoại giữ nguyên.
let relinked = 0;
async function loginDone(p) {
  await checkAccount(p); delete usages[acctKey(p)]; paintUsage(); relinked = 0; let n = 0;
  for (const t of terms.values()) {
    if (t.kind !== 'chat' || placeOf(byId(t.pid)) !== placeOf(p) || !(t.live || t.authFail)) continue;
    if (t.authFail) note(t, 'Đã đăng nhập. Gửi lại tin nhắn nhé.');
    t.relink = true; relink(t); n++;
  }
  if (!n) toast(acctOf(p).email ? `Đang dùng tài khoản ${acctOf(p).email}` : 'Đã đăng nhập.');
}
async function relink(t) {
  if (!t.relink || t.working || t.bgRun || t.asks.length) return;
  t.relink = false; t.authFail = false; nah.chatStop(t.id); t.live = false; t.starting = null;
  const ok = await start_(t); if (ok && t.hold) goOn(t);      // tài khoản mới còn limit
  if (ok && !relinked++) { const e = acctOf(byId(t.pid)).email; toast(e ? `Đang dùng tài khoản ${e}` : 'Đã nối lại phiên.'); }
}
