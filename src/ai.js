'use strict';
// Phần giao diện riêng của phiên không phải Claude, ChatGPT và Gemini: tên gọi, model, tải chương trình lần đầu, đăng nhập và tài khoản.
// Mọi thứ khác (tin nhắn, bước làm, diff, xin quyền, lịch sử, RAM) dùng chung với phiên Claude.
// accts: { nơi: { email, plan, key, on } }, nơi rỗng là Windows. late: đổi model hay chế độ thì lượt sau mới có hiệu lực
const AI = {
  gpt: { key: 'gpt', name: 'ChatGPT', tag: 'GPT', cli: 'Codex', tool: 'chatgpt', docs: 'AGENTS.md, CLAUDE.md', own: 'ChatGPT', models: [], commands: [], accts: {}, late: true, hello: () => [T('Đăng nhập tài khoản ChatGPT để dùng gói bạn đang có, không cần API key.')] },
  gem: { key: 'gem', name: 'Gemini', tag: 'GEM', cli: 'Antigravity CLI', tool: 'gemini', docs: 'GEMINI.md, AGENTS.md', own: 'Google', models: [], commands: [], accts: {}, hello: () => [T('Đăng nhập tài khoản Google để dùng gói Google AI bạn đang có, không cần API key.'), T('Với tài khoản cá nhân, Google mặc định được dùng những gì bạn gửi để cải thiện model. Muốn tắt thì mở lệnh agy trong terminal, gõ /config rồi tắt Enable Telemetry.')] },
};
const kin = t => AI[t?.ai], aiOf = sid => /^(gpt|gem)-/.exec(String(sid || ''))?.[1] || '', who = t => kin(t)?.name || 'Claude';
const rowsOf = t => kin(t)?.models || models;
const kinAcct = (a, p) => a.accts[placeOf(p)] || {}, kinPlan = s => s ? T`gói ${{ prolite: 'Pro Lite', promax: 'Pro Max' }[s] || s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ')}` : '';
const aiTag = k => { const b = el('b', 'ai ' + k, AI[k].tag); b.title = AI[k].name; return b; };
const kinTabs = (k, place) => [...terms.values()].filter(t => t.kind === 'chat' && t.ai === k && placeOf(byId(t.pid)) === place);
const saveAis = () => nah.save({ ais: Object.fromEntries(Object.values(AI).map(a => [a.key, { models: a.models, commands: a.commands, accts: a.accts }])) });
function loadAis(s) { for (const [k, v] of Object.entries(s || {})) if (AI[k]) for (const f of ['models', 'commands', 'accts']) if (v[f]) AI[k][f] = v[f]; }
function setKinAcct(a, place, x) { a.accts[place] = { email: x.email || a.accts[place]?.email || '', plan: x.plan || '', key: !!x.key, on: true }; saveAis(); }
function sawKin(t, r) {
  const a = kin(t); if (r.models?.length) a.models = r.models; if (r.commands?.length) a.commands = r.commands; setKinAcct(a, placeOf(byId(t.pid)), r.account || {}); t.modelNow = r.modelNow || t.modelNow;
  if (r.warn && !t.warned) { t.warned = true; note(t, r.warn); }
}
// Gói Google tính riêng model Gemini và nhóm Claude, GPT; đang dùng model nào thì hiện limit của nhóm đó
const usageKey = (t, p) => { const a = kin(t); return !a ? acctKey(p) : (a.key === 'gem' && !/gemini/i.test(t.modelNow || t.model || 'gemini') && t.modelNow ? 'gem3' : a.key) + ':' + placeOf(p) + '|'; };
// lời giải thích từng chế độ: Codex canh bằng vùng an toàn chứ không hỏi từng lệnh
const KIN_MODES = {
  gpt: { default: T('Đọc thoải mái, hỏi trước khi sửa'), acceptEdits: T('Làm trong project, hỏi khi ra ngoài'), auto: T('Model khác xét duyệt khi cần ra ngoài') },
  gem: { auto: T('Tự sửa, chạy lệnh trong vùng an toàn, hỏi khi ra ngoài') },
};
const modeSay = (t, v, d) => KIN_MODES[t.ai]?.[v] || d;
// trong danh sách của một bên có khi lẫn model của bên khác; ở nút + chỉ mời model của chính họ
const ownModels = a => a.models.filter(m => m.value !== 'default' && (a.key !== 'gem' || /gemini/i.test(m.displayName + m.value))).slice(0, 4);
const shortModel = m => m.displayName.replace(/^(GPT-|Gemini )/, '');

// ---------- chưa có chương trình, hoặc chưa đăng nhập ----------
// thẻ nằm ngay trên trang phiên mới nếu đang ở đó, để không mất ô nhập giữa khung
function needCard(t, text, ...btns) { const c = el('div', 'card'); for (const s of [text].flat()) c.append(el('p', '', s)); if (btns.length) { const r = el('div', 'crow'); r.append(...btns); c.append(r); } if (!t.empty) return put(t, c); t.empty.append(c); return c; }
function swapCard(t, ...a) { t.err?.remove(); t.err = needCard(t, ...a); return t.err; }
const again = (k, place) => { for (const t of kinTabs(k, place)) if (t.need) { t.need = ''; t.err?.remove(); t.err = null; start_(t); } };
function kinNeed(t, r) {
  const a = kin(t), p = byId(t.pid), place = placeOf(p); t.need = r.need; t.needs = r;
  if (r.need === 'login') return askSign(t); if (getting.has(a.key + place)) return showGet(t);
  if (r.need === 'old') return void swapCard(t, T`Antigravity CLI trên máy đang là bản ${r.version}, phiên trong app cần bản mới hơn.`, btn('primary', T('Cập nhật'), () => getCli(a, place, 'update')));
  if (a.key === 'gpt') return void swapCard(t, T`Để dùng gói ChatGPT của bạn, Nah Center cần Codex, chương trình chính thức của OpenAI. Tải một lần cho ${where_(p)}, chiếm khoảng ${r.size.disk} MB trên ổ đĩa.`, btn('primary', T`Tải về (${r.size.get} MB)`, () => getCli(a, place)));
  const b = btn('primary', T('Tải về'), () => getCli(a, place)); swapCard(t, T`Để dùng gói Google AI của bạn, Nah Center cần Antigravity CLI (lệnh agy), chương trình chính thức của Google. Tải một lần cho ${where_(p)}, terminal cũng dùng được.`, b);
  nah.aiSize(place).then(x => { if (x?.bytes) b.textContent = T`Tải về (${Math.round(x.bytes / 1048576)} MB)`; });
}
const getting = new Map();      // nơi đang tải: phần trăm, -1 là chưa biết
async function getCli(a, place, how) {
  const k = a.key + place; if (getting.has(k)) return; getting.set(k, how ? -1 : 0); const wait = () => kinTabs(a.key, place).filter(t => t.need && t.need !== 'login'); for (const t of wait()) showGet(t);
  const r = await nah.aiGet(a.key, place, how); getting.delete(k);
  if (!r.error) return again(a.key, place);
  for (const t of wait()) swapCard(t, r.error, btn('primary', T('Thử lại'), () => getCli(a, place, how)));
}
function showGet(t) { const c = swapCard(t, ''), bar = el('div', 'getbar'); bar.append(el('i')); c.append(bar); c.classList.add('getting'); paintGet(t, getting.get(t.ai + placeOf(byId(t.pid)))); }
function paintGet(t, pct) { const c = t.err; if (!c?.classList.contains('getting')) return; c.classList.toggle('vague', pct < 0); c.firstChild.textContent = pct < 0 ? T('Antigravity CLI đang tự cập nhật…') : pct >= 99 ? T('Đang bung file…') : T`Đang tải ${kin(t).cli} từ ${t.ai === 'gpt' ? 'npm' : 'Google'}: ${pct}%`; c.querySelector('.getbar i').style.width = Math.max(0, pct) + '%'; }
nah.onAiGot((k, place, pct) => { if (!getting.has(k + place)) return; getting.set(k + place, pct); for (const t of kinTabs(k, place)) paintGet(t, pct); });

// ---------- đăng nhập: trang của họ mở trong trình duyệt, xong thì chương trình của họ tự nhận ----------
let signing = null;      // { ai, place, url, code, paste }
const signingFor = t => signing?.ai === t.ai && signing.place === placeOf(byId(t.pid));
function askSign(t) {
  if (signingFor(t)) return waitSign(t); const a = kin(t);
  swapCard(t, a.hello(), btn('primary', T`Đăng nhập ${a.own}`, () => kinLogin(a, byId(t.pid))));
}
function waitSign(t) {
  const a = kin(t), p = byId(t.pid), { url, code, paste } = signing;
  const c = swapCard(t, code ? T('Nhập mã này ở trang vừa mở trong trình duyệt:') : paste ? T('Đăng nhập ở trang vừa mở trong trình duyệt, rồi chép mã ở trang cuối dán vào đây:') : T('Đang đợi bạn đăng nhập ở trang vừa mở trong trình duyệt…'),
    ...(url ? [btn('ghost', T('Mở lại trang'), () => nah.openUrl(url))] : []), ...(code || paste ? [] : [btn('ghost', T('Dùng mã thay thế'), () => kinLogin(a, p, true))]), btn('ghost', T('Hủy'), () => { nah.ai.cancel(a.key, placeOf(p)); signing = null; for (const x of kinTabs(a.key, placeOf(p))) if (x.need === 'login') askSign(x); }));
  if (code) { const b = btn('icon', null, () => copyFrom(b, code), T('Chép mã')), k = el('div', 'signcode'); b.append(svg('copy')); k.append(el('code', '', code), b); c.firstChild.after(k); }
  if (paste) {
    const k = el('div', 'signcode'), i = el('input', 'say'), go = async () => { const s = i.value.trim(); if (!s) return; i.disabled = b.disabled = true; if (!await nah.ai.code(a.key, placeOf(p), s)) { signing = null; askSign(t); } }, b = btn('primary', T('Xong'), go);
    i.placeholder = T('Mã đăng nhập'); i.setAttribute('aria-label', i.placeholder); i.autocomplete = 'off'; i.spellcheck = false; i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) go(); }; k.append(i, b); c.firstChild.after(k); if (visible(t)) i.focus();
  }
}
async function kinLogin(a, p, code) {
  const place = placeOf(p), tabs = () => kinTabs(a.key, place).filter(t => t.need === 'login'); for (const t of tabs()) for (const b of t.err?.querySelectorAll('button') || []) b.disabled = true;
  const r = await nah.ai.login(a.key, place, !!code); if (r.done) return;
  if (r.error) {
    signing = null; const say = T`Chưa mở được trang đăng nhập: ${r.error}`; if (!r.stuck) { tabs().forEach(askSign); return toast(say); }
    const term = () => newTerm(p, { cmd: r.cmd || 'agy login', name: T`Đăng nhập ${a.own}` }); if (!tabs().length) { toast(say); return term(); }
    for (const t of tabs()) swapCard(t, say, btn('primary', T('Đăng nhập trong terminal'), term), btn('ghost', T('Thử lại'), () => { t.need = ''; t.err?.remove(); t.err = null; start_(t); })); return;
  }
  signing = { ai: a.key, place, ...r }; if (r.url) nah.openUrl(r.url); const wait = tabs(); wait.forEach(waitSign); if (wait.length) return;
  if (r.paste) { const t = newChat(p, { ai: a.key }); t.need = 'login'; return; }      // đổi tài khoản từ Cài đặt: cần một chỗ để dán mã
  toast(r.code ? T`Nhập mã ${r.code} ở trang vừa mở.` : T('Đăng nhập ở trang vừa mở trong trình duyệt.'));
}
nah.onAiSigned(async (k, place, r) => {
  const a = AI[k]; if (signing?.ai === k && signing.place === place) signing = null;
  if (!r.ok) { for (const t of kinTabs(k, place)) if (t.need === 'login') askSign(t); return toast(r.late ? T('Đợi đăng nhập lâu quá nên đã dừng.') : T`Chưa đăng nhập được${r.error ? ': ' + r.error : '.'}`); }
  const s = await nah.ai.status(k, place); if (s.on) { delete a.accts[place]; setKinAcct(a, place, s); toast(T`Đang dùng tài khoản ${a.own} ${s.email}`.trim()); } if (s.models?.length) { a.models = s.models; saveAis(); }
  for (const x of [k, k + '3']) delete usages[`${x}:${place}|`]; paintUsage(); again(k, place); for (const t of kinTabs(k, place)) if (t.live || t.authFail) { if (t.authFail) note(t, T('Đã đăng nhập. Gửi lại tin nhắn nhé.')); t.relink = true; relink(t); }
});
// mục tài khoản trong Cài đặt
function kinMenuRows(p) {
  return Object.values(AI).flatMap(a => { const x = kinAcct(a, p); if (!x.on) return []; return [{ title: x.email || (x.key ? T('Đang dùng API key') : T`Tài khoản ${a.own}`), sub: [a.name, kinPlan(x.plan), T`dùng cho mọi project ${inPlace(p)}`].filter(Boolean).join(', ') }, [T`Đổi tài khoản ${a.own}…`, () => kinLogin(a, p), T('Mở trình duyệt')]]; });
}

// ---------- Claude giao việc sang (giao.js ở tiến trình nền) ----------
const HAND_DONE = /^Sent by Nah Center, not typed by the user: (ChatGPT|Gemini) has finished the work you handed over\.\n/;
// Kết quả giao.js đưa cho Claude: dòng đầu là phiên và tình trạng, vài dòng app viết thêm cho Claude (tiếng Anh), rồi một dòng trống và lời bên kia.
// Tình trạng đã có ở đầu bước nên chỉ hiện lại lỗi, các file (đường dẫn gọn) và lời của họ.
function handSaid(s, p) {
  const m = /^\[(?:ChatGPT|Gemini) (\S+) \| (\w+)\]\n?([\s\S]*)$/.exec((s || '').trim()); if (!m) return { sid: '', state: '', md: s || '', files: 0 };
  const [top, ...rest] = m[3].startsWith('\n') ? ['', m[3]] : m[3].split('\n\n'), files = /^Files changed: (.+)$/m.exec(top)?.[1].split(', ') || [], why = /^It failed: (.+)$/m.exec(top)?.[1];
  return { sid: m[1], state: m[2], files: files.length, md: [why, rest.join('\n\n').trim(), files.length && `${T('File đã sửa:')} ${files.map(f => `\`${where(p, f).rel}\``).join(', ')}`].filter(Boolean).join('\n\n') };
}
const handWord = g => [{ done: T('đã làm xong'), failed: T('bị lỗi'), stopped: T('đã bị dừng'), closed: T('đã đóng giữa chừng'), working: T('kết quả gửi về sau'), needs_user: T('kết quả gửi về sau') }[g.state] || T('không gửi được'), g.files && T`sửa ${g.files} file`].filter(Boolean).join(', ');
const handTab = (t, sid) => t && sid ? byId(t.pid)?.terms.find(q => q.sid === sid) : null;
const handOpen = (t, sid) => btn('go', T('Mở phiên'), e => { e.stopPropagation(); resume(byId(t.pid), { sid, title: '' }); }, T`Mở tab của phiên ${AI[aiOf(sid)]?.name || ''} này`);
// tab bên kia đổi trạng thái thì bước giao việc bên Claude đổi theo
function tellBoss(t) { if (kin(t) && t.boss) { const b = terms.get(t.boss.id), x = b?.tools.get(t.boss.tool); if (x && !x.result) drawTool(b, x); } }
// Việc đã giao, mỗi phiên bên kia một mục (lần giao gần nhất), để sơ đồ agent và nút Agent tính như một agent của Claude.
// Biết việc xong nhờ: kết quả của chính bước giao, tin báo kết quả gửi về sau, bước hỏi thăm, hoặc tiến trình nền báo (t.hands).
const HAND_END = { done: 'ok', failed: 'bad', stopped: 'stop', closed: 'stop' };
function handEnd(t, r) { const x = [...t.tools.values()].findLast(x => isSend(x.name) && (x.to || x.input?.session || handSaid(x.result?.text).sid) === r.sid); if (x) x.end = r.state; mapChanged(t); }
function helpers(t) {
  if (kin(t)) return []; const by = new Map(), p = byId(t.pid);
  for (const x of t.tools.values()) {
    if (!HAND.test(x.name) || x.denied) continue; const h = t.hands?.get(x.id), g = x.result ? handSaid(x.result.text, p) : null, sid = h?.sid || x.input?.session || g?.sid; if (!sid) continue;
    if (!isSend(x.name)) { const o = by.get(sid); if (o && HAND_END[g?.state]) o.state = HAND_END[g.state]; continue; }
    if (!h && !g) continue; const state = HAND_END[x.end || h?.state || g?.state] || ((h && !x.old) || t.waits > 0 ? 'run' : 'stop'); by.delete(sid);
    const q = handTab(t, sid), k = aiOf(sid); by.set(sid, { id: 'giao:' + sid, sid, ai: k, q, state, start: h?.at || 0, ms: h?.ms || 0, name: q ? label(q) : x.input?.title || AI[k]?.name, model: q ? modelName(q.model, q) : '', act: q?.status === 'need' ? T('đang chờ bạn ở tab đó') : q?.working ? q.activity || q.line || '' : '' });
  }
  return [...by.values()];
}
// Claude vừa mở hoặc nhắn một phiên: hiện tab của nó cạnh tab Claude, không chuyển sang đó
nah.onChatHanded(h => {
  const from = terms.get(h.from), p = from ? byId(from.pid) : projects.find(p => norm(p.path) === norm(h.cwd)); if (!p) return;
  let t = p.terms.find(q => q.sid === h.sid);
  if (!t) {
    const cur = curTerm(p); t = newChat(p, { ai: h.ai, sid: h.fresh ? null : h.sid, title: h.title, mode: h.mode, custom: h.ai === 'gem' && h.fresh ? h.title : '' }, true);      // agy tự đặt tên phiên, không nhận tên từ ngoài, nên tên Claude đặt do tab giữ
    if (from) { p.terms.pop(); let i = p.terms.indexOf(from) + 1; while (p.terms[i]?.boss?.id === from.id) i++; p.terms.splice(i, 0, t); } if (cur) p.cur = p.terms.indexOf(cur);
  }
  if (from) { t.boss = { id: from.id, tool: h.tool }; const x = from.tools.get(h.tool); if (x) { x.to = h.sid; drawTool(from, x); } (from.hands ||= new Map()).set(h.tool, { sid: h.sid, at: Date.now() }); mapChanged(from); }
  if (!t.live && !t.starting) { t.take = h.id; t.nap = false; if (t.opened) start_(t); else openChat(t); } save(); render();
});
