'use strict';
// Phần giao diện riêng của phiên ChatGPT: tên gọi, model, tải Codex lần đầu, đăng nhập và tài khoản.
// Mọi thứ khác (tin nhắn, bước làm, diff, xin quyền, lịch sử, RAM) dùng chung với phiên Claude.
let gptModels = [], gptCommands = [], gptAccts = {};      // gptAccts: { nơi: { email, plan, key } }, nơi rỗng là Windows
const isGpt = t => t?.ai === 'gpt', aiOf = sid => String(sid || '').startsWith('gpt-') ? 'gpt' : '', who = t => isGpt(t) ? 'ChatGPT' : 'Claude';
const rowsOf = t => isGpt(t) ? gptModels : models;
const gptAcctOf = p => gptAccts[placeOf(p)] || {}, gptPlan = s => s ? T`gói ${{ prolite: 'Pro Lite', promax: 'Pro Max' }[s] || s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ')}` : '';
const gptTag = () => { const b = el('b', 'ai', 'GPT'); b.title = 'ChatGPT'; return b; };
const gptTabs = place => [...terms.values()].filter(t => t.kind === 'chat' && isGpt(t) && placeOf(byId(t.pid)) === place);
function setGptAcct(place, a) { gptAccts[place] = { email: a.email || '', plan: a.plan || '', key: !!a.key }; nah.save({ gptAccts }); }
function sawGpt(t, r) {
  if (r.models?.length) gptModels = r.models; if (r.commands) gptCommands = r.commands; nah.save({ gptModels, gptCommands }); setGptAcct(placeOf(byId(t.pid)), r.account || {}); t.modelNow = r.modelNow || t.modelNow;
  if (r.warn && !t.warned) { t.warned = true; note(t, r.warn); }
}
// lời giải thích từng chế độ cho phiên ChatGPT: Codex canh bằng vùng an toàn chứ không hỏi từng lệnh
const GPT_MODES = { default: T('Đọc thoải mái, hỏi bạn trước khi sửa file hoặc chạy lệnh có thay đổi'), acceptEdits: T('Sửa file và chạy lệnh trong project, hỏi khi cần ra ngoài hoặc dùng mạng'), auto: T('Như Tự sửa file, model khác xét duyệt các bước cần ra ngoài thay bạn') };
const modeSay = (t, v, d) => isGpt(t) && GPT_MODES[v] || d;

// ---------- chưa có Codex, hoặc chưa đăng nhập ----------
// thẻ nằm ngay trên trang phiên mới nếu đang ở đó, để không mất ô nhập giữa khung
function needCard(t, text, ...btns) { const c = el('div', 'card'); c.append(el('p', '', text)); if (btns.length) { const r = el('div', 'crow'); r.append(...btns); c.append(r); } if (!t.empty) return put(t, c); t.empty.append(c); return c; }
function swapCard(t, ...a) { t.err?.remove(); t.err = needCard(t, ...a); return t.err; }
const again = place => { for (const t of gptTabs(place)) if (t.need) { t.need = ''; t.err?.remove(); t.err = null; start_(t); } };
function gptNeed(t, r) {
  t.need = r.need; const p = byId(t.pid), place = placeOf(p);
  if (r.need === 'login') return askSign(t);
  if (getting.has(place)) return showGet(t);
  swapCard(t, T`Để dùng gói ChatGPT của bạn, Nah Center cần Codex, chương trình chính thức của OpenAI. Tải một lần cho ${where_(p)}, chiếm khoảng ${r.size.disk} MB trên ổ đĩa.`, btn('primary', T`Tải về (${r.size.get} MB)`, () => getCodex(place)));
}
const getting = new Map();      // nơi đang tải: phần trăm
async function getCodex(place) {
  if (getting.has(place)) return; getting.set(place, 0); for (const t of gptTabs(place)) if (t.need === 'codex') showGet(t);
  const r = await nah.gptGet(place); getting.delete(place);
  if (!r.error) return again(place);
  for (const t of gptTabs(place)) if (t.need === 'codex') swapCard(t, r.error, btn('primary', T('Thử lại'), () => getCodex(place)));
}
function showGet(t) { const c = swapCard(t, ''), bar = el('div', 'getbar'); bar.append(el('i')); c.append(bar); c.classList.add('getting'); paintGet(t, getting.get(placeOf(byId(t.pid)))); }
function paintGet(t, pct) { const c = t.err; if (!c?.classList.contains('getting')) return; c.firstChild.textContent = pct >= 99 ? T('Đang bung file…') : T`Đang tải Codex từ npm: ${pct}%`; c.querySelector('.getbar i').style.width = pct + '%'; }
nah.onGptGot((place, pct) => { if (!getting.has(place)) return; getting.set(place, pct); for (const t of gptTabs(place)) paintGet(t, pct); });

// ---------- đăng nhập: trang của OpenAI mở trong trình duyệt, xong thì tự nhận ----------
let signing = null;      // { place, url, code }
function askSign(t) {
  if (signing?.place === placeOf(byId(t.pid))) return waitSign(t);
  swapCard(t, T('Đăng nhập tài khoản ChatGPT để dùng gói bạn đang có, không cần API key.'), btn('primary', T('Đăng nhập ChatGPT'), () => gptLogin(byId(t.pid))));
}
function waitSign(t) {
  const p = byId(t.pid), { url, code } = signing, c = swapCard(t, code ? T('Nhập mã này ở trang vừa mở trong trình duyệt:') : T('Đang đợi bạn đăng nhập ở trang vừa mở trong trình duyệt…'),
    btn('ghost', T('Mở lại trang'), () => nah.openUrl(url)), ...(code ? [] : [btn('ghost', T('Dùng mã thay thế'), () => gptLogin(p, true))]), btn('ghost', T('Hủy'), () => { nah.gptCancel(placeOf(p)); signing = null; for (const x of gptTabs(placeOf(p))) if (x.need === 'login') askSign(x); }));
  if (code) { const b = btn('icon', null, () => copyFrom(b, code), T('Chép mã')), k = el('div', 'signcode'); b.append(svg('copy')); k.append(el('code', '', code), b); c.firstChild.after(k); }
}
async function gptLogin(p, code) {
  const place = placeOf(p), r = await nah.gptLogin(place, !!code); if (r.error) return toast(T`Chưa mở được trang đăng nhập: ${r.error}`);
  signing = { place, ...r }; nah.openUrl(r.url); const wait = gptTabs(place).filter(t => t.need === 'login'); wait.forEach(waitSign); if (!wait.length) toast(r.code ? T`Nhập mã ${r.code} ở trang vừa mở.` : T('Đăng nhập ở trang vừa mở trong trình duyệt.'));
}
nah.onGptSigned(async (place, r) => {
  if (signing?.place === place) signing = null;
  if (!r.ok) { for (const t of gptTabs(place)) if (t.need === 'login') askSign(t); return toast(r.late ? T('Đợi đăng nhập lâu quá nên đã dừng.') : T`Chưa đăng nhập được${r.error ? ': ' + r.error : '.'}`); }
  const s = await nah.gptStatus(place); if (s.on) { setGptAcct(place, s); toast(T`Đang dùng tài khoản ChatGPT ${s.email}`.trim()); } if (s.models?.length) { gptModels = s.models; nah.save({ gptModels }); }
  delete usages[`gpt:${place}|`]; paintUsage(); again(place); for (const t of gptTabs(place)) if (t.live || t.authFail) { if (t.authFail) note(t, T('Đã đăng nhập. Gửi lại tin nhắn nhé.')); t.relink = true; relink(t); }
});
// mục tài khoản trong Cài đặt và bảng lệnh
function gptMenuRows(p) {
  const a = gptAcctOf(p), known = placeOf(p) in gptAccts && (a.email || a.key); if (!known) return [];
  return [{ title: a.email || T('Đang dùng API key'), sub: ['ChatGPT', gptPlan(a.plan), T`dùng cho mọi project ${inPlace(p)}`].filter(Boolean).join(', ') }, [T('Đổi tài khoản ChatGPT…'), () => gptLogin(p), T('Mở trình duyệt')]];
}
