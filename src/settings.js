'use strict';
// Nút Cài đặt ở góc trái dưới, cập nhật và tài khoản.
const live = () => [...terms.values()].filter(t => t.kind === 'chat' && t.live);
// các công tắc chung cho cả app; bảng lệnh / và nút Cài đặt dùng cùng một chỗ này
const SWITCH = {
  remote: { label: T('Remote Control cho mọi phiên'), on: () => remoteOn, flip: v => { remoteOn = v; nah.save({ remote: v }); if (v) for (const t of live()) if (!kin(t) && !['connected', 'connecting'].includes(t.rc?.state)) setRemote(t, true); } },
  notify: { label: T('Thông báo của Windows'), sub: T('Khi bạn đang ở app khác'), find: 'notification toast', on: () => notifyOn, flip: v => { notifyOn = v; nah.save({ notify: v }); } },
  // engine chỉ nhận lựa chọn này lúc mở phiên, nên nối lại
  hints: { label: T('Gợi ý câu tiếp theo'), sub: T('Chữ mờ trong ô nhập, Tab để lấy'), find: 'prompt suggestion goi y tab', on: () => hintsOn, flip: v => { hintsOn = v; flags = { ...flags, promptSuggestionEnabled: v }; nah.save({ flags }); relinked = 1; for (const t of terms.values()) if (t.kind === 'chat') { if (!v) t.hint = ''; footer(t); } for (const t of live()) if (!kin(t)) { t.relink = true; relink(t); } } },
  keep: { label: T('Phiên đang dở chạy tiếp khi tắt app'), sub: T('Mở lại app là thấy kết quả'), find: 'background chay ngam dong app', on: () => keepOn, flip: v => { keepOn = v; nah.save({ keep: v }); } },
  go: { label: T('Tự chạy tiếp khi limit có lại'), sub: T('Cho phiên đang dở bị hết limit'), find: 'limit usage tiep tuc continue', on: () => autoGo, flip: v => { autoGo = v; nah.save({ autoGo: v }); for (const t of terms.values()) if (t.hold) { t.hold.on = v; drawHold(t); } } },
  meters: { label: T('Biểu đồ CPU, ổ đĩa, card'), sub: T('Đo 2 giây một lần khi cửa sổ đang hiện'), find: 'cpu disk gpu vram may theo doi monitor', on: () => metersOn, flip: v => { metersOn = v; nah.save({ meters: v }); watchPulse(); } },
  auto: { label: T('Tự cập nhật từ GitHub'), sub: T('Tải sẵn, áp dụng khi mở lại app'), find: 'update cap nhat phien ban', on: () => autoUpdate, flip: v => { autoUpdate = v; nah.save({ autoUpdate: v }); if (v) nah.updateCheck(); } },
  flagged: { label: T('Tự đổi model khi tin nhắn bị gắn cờ'), sub: T('Tắt thì phiên sẽ tạm dừng'), find: 'flagged switch models', on: () => flags.switchModelsOnFlag, flip: v => { flags = { ...flags, switchModelsOnFlag: v }; nah.save({ flags }); for (const t of live()) nah.chatFlags(t.id, flags); } },
};
async function setLang(v) {
  if (v === T.lang()) return settingsMenu(); const n = [...terms.values()].filter(t => t.kind !== 'chat' && busyTab(t)).length;
  if (n && !await nah.confirm(T('Đổi ngôn ngữ?'), T`Giao diện sẽ tải lại. ${n} terminal đang có việc sẽ bị đóng, các phiên vẫn chạy tiếp.`, T('Đổi'))) return; save(); nah.save({ lang: v, drafts });
}
let keepOn = true, version = '', autoUpdate = true, fresh_ = { state: '' };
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
  e.preventDefault(); e.stopPropagation(); if (!zoomPic(e.target, d && (d > 0 ? 1.25 : .8))) zoom(d);
}
function zoom(d) { for (const k of ['text', 'mono']) setSize(k, d ? sizes[k] + d : SIZE[k][0]); toast(T`Cỡ chữ ${sizes.text}, code ${sizes.mono}`); }
addEventListener('keydown', zoomKey, true);
// Ctrl + lăn chuột: trên ảnh đang xem thì phóng ảnh, chỗ khác thì đổi cỡ chữ, mỗi nấc một cỡ. Touchpad gửi nhiều mẩu nhỏ nên cộng dồn cho đủ một nấc.
let rolled = 0, rolledAt = 0;
addEventListener('wheel', e => {
  if (!e.ctrlKey || e.altKey) return; e.preventDefault(); e.stopPropagation();
  const px = e.deltaMode ? e.deltaY * 33 : e.deltaY; if (zoomPic(e.target, Math.exp(-Math.max(-150, Math.min(150, px)) / 450), e.clientX, e.clientY)) return;
  if (e.timeStamp - rolledAt > 400 || rolled * e.deltaY < 0) rolled = 0; rolledAt = e.timeStamp; rolled += e.deltaY;
  if (Math.abs(rolled) >= 80) { zoom(rolled < 0 ? 1 : -1); rolled = 0; }
}, { capture: true, passive: false });
function settingsMenu() {
  const p = activeProject(), again = fn => () => { fn(); setTimeout(settingsMenu); }, sw = s => ({ check: s.label, on: s.on, flip: s.flip });
  openMenu($('#gear'), [{ title: T('Cài đặt'), sub: version ? `Nah Center ${version}` : '' },
    { step: T('Cỡ chữ'), value: () => sizes.text, set: v => setSize('text', v), min: SIZE.text[1], max: SIZE.text[2] }, { step: T('Cỡ chữ code và terminal'), value: () => sizes.mono, set: v => setSize('mono', v), min: SIZE.mono[1], max: SIZE.mono[2] }, null,
    { title: '', sub: T('Phiên mới bắt đầu ở chế độ') }, { chips: MODES.map(([v, n]) => [n, again(() => { newMode = v; nah.save({ startMode: v }); }), v === newMode]) },
    { title: '', sub: T('Khi bấm link web') }, { chips: [['ask', T('Hỏi')], ['app', T('Trong app')], ['web', T('Trình duyệt')]].map(([v, n]) => [n, again(() => setLinks(v)), v === linkMode]) },
    { title: '', sub: T('Ngôn ngữ') }, { chips: [['vi', 'Tiếng Việt'], ['en', 'English']].map(([v, n]) => [n, () => setLang(v), v === T.lang()]) },
    null, ...Object.values(SWITCH).map(sw), ...(fresh_.state === 'none' ? [] : [[T('Kiểm tra bản mới'), checkNow, updateText()]]),
    ...(p ? [null, { title: acctOf(p).email || (acctOf(p).key ? T('Đang dùng API key') : T('Chưa rõ tài khoản')), sub: [kinMenuRows(p).length ? 'Claude' : '', planName(acctOf(p).plan), T`dùng cho mọi project ${inPlace(p)}`].filter(Boolean).join(', ') }, [T('Đổi tài khoản…'), () => login(p), T('Mở terminal')], ...kinMenuRows(p)] : [])]);
  if (p) for (const h of document.querySelectorAll('#menu .mh')) if ([acctOf(p).email, ...Object.values(AI).flatMap(a => [kinAcct(a, p).email, T`Tài khoản ${a.own}`]), T('Đang dùng API key'), T('Chưa rõ tài khoản')].some(x => x && h.firstChild?.data === x)) h.classList.add('acct'); if (p && !acctOf(p).email) checkAccount(p).then(a => { if (a?.email && !$('#menu').hidden && $('#menu .mh.acct')) settingsMenu(); });
  $('#menu').classList.add('wide'); $('#menu').place();
}
$('#gear').onclick = settingsMenu;

// ---------- cập nhật ----------
const updateText = () => ({ latest: T('Đang là bản mới nhất'), new: T('Có bản mới'), error: T('Chưa kiểm tra được'), split: T('Cần cập nhật tay'), dirty: T('Bạn có sửa code') }[fresh_.state] || '');
function drawUpdate() {
  const b = $('#update'), n = busyChats().length; b.hidden = fresh_.state !== 'new'; if (b.hidden) return;
  b.querySelector('span').textContent = !updWait ? T('Có bản mới, cập nhật') : n ? T`Đợi ${n} phiên xong rồi cập nhật` : T('Sắp cập nhật…');
  b.title = T`Bản mới có:\n${fresh_.news.slice(0, 8).map(x => '- ' + x).join('\n')}\n\nBấm để cập nhật và mở lại app. Hội thoại được giữ nguyên.${fresh_.install ? T(' Lần này phải cài thêm thư viện nên mất vài phút.') : ''}`;
}
async function checkNow() {
  toast(T('Đang hỏi GitHub…')); const s = await nah.updateCheck();
  toast({ latest: T('Đang là bản mới nhất.'), new: T('Có bản mới. Bấm nút ở góc trái dưới để cập nhật.'), none: T('Folder này không nối với GitHub nên không tự cập nhật được.'), split: T('Lịch sử trên GitHub khác với máy này. Chạy: git fetch, rồi git reset --hard origin/main'), dirty: T('Bạn có sửa code trong folder nahcenter nên app không tự ghi đè.'), error: T`Chưa kiểm tra được: ${s.why || T('không rõ lý do')}` }[s.state]);
}
nah.onUpdate(s => { fresh_ = s; drawUpdate(); });
// App tắt thì Claude Code cũng tắt theo, nên có phiên đang chạy thì mặc định đợi chúng xong rồi mới cập nhật.
let updWait = false, calmAt = 0;
const busyChats = () => [...terms.values()].filter(t => t.kind === 'chat' && (t.working || t.bgRun || t.asks.length));
function waitUpdate(on) { updWait = on; calmAt = 0; drawUpdate(); }
async function applyUpdate() {
  waitUpdate(false); const shell = [...terms.values()].some(t => t.kind === 'term' && t.used);      // terminal đang có việc thì main hỏi lại lúc đóng
  if (!await nah.updateApply(!shell)) toast(T('Không tìm thấy Node.js để cập nhật. Đóng app rồi gõ nah trong terminal.'));
}
$('#update').onclick = async () => {
  if (fresh_.install && !updWait && !await nah.confirm(T('Cập nhật Nah Center?'), T('Lần này phải cài thêm thư viện nên mất vài phút. App sẽ tắt rồi tự mở lại khi xong.'), T('Cập nhật'))) return;
  // không phải cài thư viện thì phiên đang chạy vẫn chạy ngầm trong lúc app mở lại, khỏi phải đợi
  const n = busyChats().length; if (!n || (keepOn && !fresh_.install && !updWait)) return applyUpdate();
  openMenu($('#update'), [{ title: T`${n} phiên đang chạy`, sub: T('Muốn cập nhật thì app phải tắt rồi mở lại.') },
    updWait ? [T('Thôi, không đợi nữa'), () => waitUpdate(false)] : [T('Đợi chạy xong rồi tự cập nhật'), () => waitUpdate(true)], [T('Cập nhật ngay'), applyUpdate, T('Việc đang chạy dừng một lúc, mở lại thì tự chạy tiếp')]]);
};
setInterval(() => {
  if (!updWait) return; if (fresh_.state !== 'new') return waitUpdate(false);
  if (busyChats().length || [...terms.values()].some(t => t.kind === 'chat' && hasDraft(t))) calmAt = 0;      // đang gõ dở thì cũng đợi
  else if (!calmAt) calmAt = Date.now(); else if (Date.now() - calmAt > 5000) return void applyUpdate();      // yên 5 giây, vì agent xong là Claude thường chạy tiếp
  drawUpdate();
}, 1000);
function tellUpdated(u) { if (u?.error) toast(T('Lần cập nhật vừa rồi chưa xong, đang chạy bản cũ.')); else if (u?.news?.length) toast(T`Đã cập nhật: ${u.news[0]}${u.news.length > 1 ? T` và ${u.news.length - 1} thay đổi khác` : ''}`); }

nah.onLibs(pct => toast(pct === null ? T('Đã tải xong Claude Code.') : T`Đang tải Claude Code từ npm: ${pct}%`));

// ---------- tài khoản ----------
// Mỗi nơi (Windows, từng bản WSL) một đăng nhập, chung với VS Code và lệnh claude ở đó. accts: { nơi: { email, plan, key } }
let accts = {};
const placeOf = p => p?.wsl || '', acctKey = p => placeOf(p) + '|', acctOf = p => accts[placeOf(p)] || {};
const planName = s => s ? T`gói ${s[0].toUpperCase() + s.slice(1)}` : '';
const inPlace = p => p.wsl ? T`trong ${where_(p)}` : T('trên Windows');
const where_ = p => p.wsl ? `WSL ${p.wsl}` : 'Windows';
function setAcct(p, { email = '', plan = '', key = false }) { plan = plan.replace(/^claude\s+/i, '').toLowerCase(); const a = acctOf(p); if (a.email === email && a.plan === plan && !!a.key === !!key) return; accts[placeOf(p)] = { email, plan, key }; nah.save({ acct: accts }); }
// phiên vừa mở cho biết nó đang dùng tài khoản nào
function sawAccount(p, r) { if (r?.email) setAcct(p, { email: r.email, plan: r.plan || acctOf(p).plan || '' }); else if (!acctOf(p).email) checkAccount(p); }
async function checkAccount(p) { const r = await nah.acctStatus(placeOf(p)); if (r) setAcct(p, r); return r; }
// Đăng nhập do Claude Code gốc làm: app chỉ mở terminal với câu lệnh điền sẵn, bạn nhấn Enter để chạy.
async function login(p) {
  const t = newTerm(p, { cmd: await nah.acctCmd(placeOf(p), shellId), noEnter: true, name: T('Đăng nhập') }), was = await nah.acctStatus(placeOf(p));
  toast(T('Nhấn Enter trong terminal để đăng nhập bằng Claude Code.'));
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
    if (t.kind !== 'chat' || kin(t) || placeOf(byId(t.pid)) !== placeOf(p) || !(t.live || t.authFail)) continue;
    if (t.authFail) note(t, T('Đã đăng nhập. Gửi lại tin nhắn nhé.'));
    t.relink = true; relink(t); n++;
  }
  if (!n) toast(acctOf(p).email ? T`Đang dùng tài khoản ${acctOf(p).email}` : T('Đã đăng nhập.'));
}
async function relink(t) {
  if (!t.relink || t.working || t.bgRun || t.asks.length) return;
  t.relink = false; t.authFail = false; nah.chatStop(t.id); t.live = false; t.starting = null;
  const ok = await start_(t); if (ok && t.hold) goOn(t);      // tài khoản mới còn limit
  if (ok && !kin(t) && !relinked++) { const e = acctOf(byId(t.pid)).email; toast(e ? T`Đang dùng tài khoản ${e}` : T('Đã nối lại phiên.')); }
}
