'use strict';
// Góc trái dưới: RAM đang chiếm và nút Cài đặt.
const live = () => [...terms.values()].filter(t => t.kind === 'chat' && t.live);
// các công tắc chung cho cả app; bảng lệnh / và nút Cài đặt dùng cùng một chỗ này
const SWITCH = {
  remote: { label: 'Remote Control cho mọi phiên', on: () => remoteOn, flip: v => { remoteOn = v; nah.save({ remote: v }); if (v) for (const t of live()) if (!['connected', 'connecting'].includes(t.rc?.state)) setRemote(t, true); } },
  notify: { label: 'Thông báo của Windows', sub: 'Khi bạn đang ở app khác', find: 'notification toast', on: () => notifyOn, flip: v => { notifyOn = v; nah.save({ notify: v }); } },
  // engine chỉ nhận lựa chọn này lúc mở phiên, nên nối lại
  hints: { label: 'Gợi ý câu tiếp theo', sub: 'Chữ mờ trong ô nhập, Tab để lấy', find: 'prompt suggestion goi y tab', on: () => hintsOn, flip: v => { hintsOn = v; flags = { ...flags, promptSuggestionEnabled: v }; nah.save({ flags }); relinked = 1; for (const t of terms.values()) if (t.kind === 'chat') { if (!v) t.hint = ''; footer(t); } for (const t of live()) { t.relink = true; relink(t); } } },
  flagged: { label: 'Tự đổi model khi tin nhắn bị gắn cờ', sub: 'Tắt thì phiên sẽ tạm dừng', find: 'flagged switch models', on: () => flags.switchModelsOnFlag, flip: v => { flags = { ...flags, switchModelsOnFlag: v }; nah.save({ flags }); for (const t of live()) nah.chatFlags(t.id, flags); } },
};
let version = '';
// ---------- cỡ chữ ----------
const SIZE = { text: [13, 10, 20], mono: [14, 10, 24] }, sizes = { text: 13, mono: 14 };      // [mặc định, nhỏ nhất, to nhất]
function applySizes() {
  const css = document.documentElement.style; css.setProperty('--z', sizes.text / SIZE.text[0]); css.setProperty('--m', sizes.mono / SIZE.mono[0]);
  for (const t of terms.values()) { if (t.x) t.x.options.fontSize = sizes.mono; if (t.ta) grow(t); }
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
  const p = activeProject(), t = p && p.terms.find(x => x.kind === 'chat' && x.account), again = fn => () => { fn(); setTimeout(settingsMenu); }, sw = s => ({ check: s.label, on: s.on, flip: s.flip });
  openMenu($('#gear'), [{ title: 'Cài đặt', sub: version ? `Nah Center ${version}` : '' },
    { step: 'Cỡ chữ', value: () => sizes.text, set: v => setSize('text', v), min: SIZE.text[1], max: SIZE.text[2] }, { step: 'Cỡ chữ code và terminal', value: () => sizes.mono, set: v => setSize('mono', v), min: SIZE.mono[1], max: SIZE.mono[2] }, null,
    { title: '', sub: 'Phiên mới bắt đầu ở chế độ' }, { chips: MODES.map(([v, n]) => [n, again(() => { newMode = v; nah.save({ newMode }); }), v === newMode]) },
    { title: '', sub: 'Khi bấm link web' }, { chips: [['ask', 'Hỏi'], ['app', 'Trong app'], ['web', 'Trình duyệt']].map(([v, n]) => [n, again(() => setLinks(v)), v === linkMode]) },
    null, ...Object.values(SWITCH).map(sw),
    ...(p ? [null, ['Đổi tài khoản Claude', () => login(p), [t?.account?.email, p.wsl ? `WSL ${p.wsl}` : 'Windows'].filter(Boolean).join(', ')]] : [])]);
  $('#menu').classList.add('wide'); $('#menu').place();
}
$('#gear').onclick = settingsMenu;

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
function paintRam() {
  const b = $('#ram'); if (!ram) { b.hidden = true; return; } b.hidden = false;
  const claude = Object.entries(ram.chats).filter(([id]) => terms.has(id)).reduce((s, [, m]) => s + chatMb(m), 0), all = ram.app + claude, pct = Math.min(100, 100 * all / ram.machine);
  b.className = 'urow' + (pct >= 60 ? ' full' : pct >= 40 ? ' high' : '');
  b.querySelector('.uwhen').textContent = `trong ${Math.round(ram.machine / 1024)} GB`; b.querySelector('b').textContent = heavy(all); b.querySelector('.ubar i').style.width = pct + '%';
  b.title = `RAM đang chiếm: ${heavy(all)}\nNah Center ${heavy(ram.app)}, Claude Code ${heavy(claude)}\nBấm để xem từng phiên`;
}
function ramMenu() {
  if (!ram) return;
  const rows = Object.entries(ram.chats).map(([id, m]) => [terms.get(id), chatMb(m)]).filter(x => x[0] && x[1]).sort((a, b) => b[1] - a[1]), claude = rows.reduce((s, x) => s + x[1], 0);
  openMenu($('#ram'), [{ title: `RAM đang chiếm: ${heavy(ram.app + claude)}`, sub: `Nah Center ${heavy(ram.app)}, Claude Code ${heavy(claude)}` }, ...(rows.length ? [null] : []),
    ...rows.map(([t, mb]) => { const p = byId(t.pid); return [`${p.name}: ${label(t)}`, () => { p.cur = p.terms.indexOf(t); show(p.id); }, heavy(mb)]; })]);
  $('#menu').classList.add('wide'); $('#menu').place();
}
$('#ram').onclick = ramMenu;
setInterval(() => { if (document.hasFocus() || Date.now() - ramAt > 28000) sampleAll(); }, 10000);      // không nhìn tới thì đo thưa hơn
