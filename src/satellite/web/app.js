'use strict';
for (const e of document.querySelectorAll('[data-t]')) e.textContent = T(e.textContent);
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const post = async (url, o = {}) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }); return { ok: r.ok, ...await r.json() }; };

const GROUPS = [['need', T('Cần bạn')], ['run', T('Đang chạy')], ['done', T('Vừa xong')], ['idle', T('Không có gì mới')]];
const EVERY = 2500;
let last = null, gotAt = 0, skew = 0, timer = null, drawn = '', pairing = false;

const clock = t => { const d = new Date(t), hm = d.toLocaleTimeString(LOC.time, { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? hm : T`${hm} ngày ${d.toLocaleDateString(LOC.time, { day: 'numeric', month: 'numeric' })}`; };
const long = ms => { const m = Math.max(0, Math.floor(ms / 60e3)); return m < 1 ? T('chưa tới 1 phút') : m < 60 ? T`${m} phút` : T`${Math.floor(m / 60)} giờ${m % 60 ? T` ${m % 60} phút` : ''}`; };
function word(s) {
  const run = s.since ? long(Date.now() + skew - s.since) : '';
  if (s.state === 'need') return s.ask;
  if (s.state === 'run') return run ? T`Đang chạy, ${run}` : T('Đang chạy');
  if (s.limit) return s.limit.auto ? T`Hết limit, tự chạy tiếp lúc ${clock(s.limit.at)}` : s.limit.at > Date.now() + skew ? T`Hết limit, có lại lúc ${clock(s.limit.at)}` : T('Limit đã có lại, mở Nah Center để chạy tiếp');
  if (s.ai === 'Terminal') return T('Vừa ngừng in ra');
  const what = s.bad ? T('Dừng vì lỗi') : T('Xong'); return s.end ? T`${what} lúc ${clock(s.end)}` : T`${what}, bạn chưa xem`;
}
function session(s) {
  const b = el('li', 'sess'), t = el('div', 't'); t.append(el('span', '', s.title));
  if (s.ai !== 'Claude') t.append(el('span', `tag ${{ ChatGPT: 'gpt', Gemini: 'gem' }[s.ai] || 'term'}`, s.ai));
  b.append(t, el('div', `st ${s.bad ? 'bad' : s.state}`, word(s))); return b;
}
function project(p) {
  const b = el('li', 'proj'), txt = el('div', 'txt'), n = el('div', 'name'), ring = el('span', 'ring', p.n); ring.setAttribute('aria-hidden', 'true');
  n.append(el('span', '', p.name)); if (p.place) { const w = el('span', 'tag wsl', 'WSL'); w.title = p.place; n.append(w); }
  txt.append(n);
  if (p.state === 'idle') { const s = p.sessions[0]; const line = [s ? `${s.title}, ${word(s).replace(/^./, c => c.toLowerCase())}` : p.last, p.terms ? T`${p.terms} terminal đang mở` : ''].filter(Boolean).join(' · '); if (line) txt.append(el('div', 'last', line)); }
  else { const l = el('ul'); l.append(...p.sessions.filter(s => s.state !== 'idle').map(session)); txt.append(l); }
  b.append(ring, txt); return b;
}
const empty = (title, text) => { const e = el('div', 'empty'); e.append(el('b', '', title), text); return e; };

function draw() {
  if (!last || pairing) return;
  const need = last.projects.filter(p => p.state === 'need').length;
  document.title = need ? `(${need}) Nah Satellite` : 'Nah Satellite';
  if (navigator.setAppBadge) (need ? navigator.setAppBadge(need) : navigator.clearAppBadge()).catch(() => {});
  $('#bell').hidden = false;
  const out = [];
  if (!last.projects.length) out.push(empty(T('Chưa có project nào'), T('Thêm project trong Nah Center, nó sẽ hiện ở đây.')));
  else for (const [k, title] of GROUPS) {
    const l = last.projects.filter(p => p.state === k); if (!l.length) continue;
    const g = el('section', `group ${k}`), ul = el('ul'); ul.append(...l.map(project)); g.append(el('h2', '', title), ul); out.push(g);
  }
  out.push(el('p', 'foot', last.center === 'open' ? T('Nah Center đang mở.') : T('Nah Center đã tắt, các phiên trên vẫn chạy ngầm.')));
  // chỉ thay khi có gì đổi, để vòng xoay không giật và chữ đang bôi đen không mất
  const box = el('div'); box.append(...out); if (box.innerHTML === drawn) return;
  drawn = box.innerHTML; $('#main').replaceChildren(...out); $('#main').removeAttribute('aria-busy');
}
function lost(on) {
  document.body.classList.toggle('stale', on && !!last); $('#lost').hidden = !on;
  $('#lost').textContent = gotAt ? T`Mất nối với máy tính. Đây là lúc ${clock(gotAt)}.` : T('Chưa nối được với máy tính. Kiểm tra máy có đang bật, Nah Center và Tailscale có đang chạy không.');
}
async function pull() {
  clearTimeout(timer); if (pairing) return;
  try {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000), r = await fetch('/api/look', { signal: stop.signal, cache: 'no-store' }).finally(() => clearTimeout(t));
    if (r.status === 401) { lost(false); return pair(); }
    if (!r.ok) throw new Error(r.status);
    last = await r.json(); if (last.lang !== T.lang()) return location.reload(); gotAt = Date.now(); skew = last.at - gotAt; lost(false); draw();
  } catch { lost(true); draw(); }
  if (!document.hidden) timer = setTimeout(pull, EVERY);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else pull(); });

// ---------- thiết bị mới: nhập mã ----------
function pair() {
  pairing = true; last = null; drawn = ''; $('#bell').hidden = true;
  const f = el('form', 'pair'), inp = el('input'), err = el('p', 'err'), b = el('button', 'primary', T('Ghép thiết bị này'));
  inp.inputMode = 'numeric'; inp.autocomplete = 'one-time-code'; inp.maxLength = 7; inp.required = true; inp.setAttribute('aria-label', T('Mã 6 số')); err.setAttribute('role', 'alert');
  f.append(el('h2', '', T('Ghép thiết bị này')), el('p', 'dim', T('Trong Nah Center trên máy tính, bấm "Xem trên điện thoại" rồi quét mã QR, hoặc nhập mã 6 số hiện ở đó.')), inp, err, b);
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = ''; b.disabled = true;
    try { const r = await post('/api/pair', { code: inp.value }); if (r.ok) { pairing = false; await pull(); return hello(); } err.textContent = r.error; inp.select(); } catch { err.textContent = T('Chưa nối được với máy tính, thử lại nhé.'); }
    b.disabled = false;
  };
  $('#main').replaceChildren(f); $('#main').removeAttribute('aria-busy'); inp.focus();
  // vào bằng mã QR: mã có sẵn trong địa chỉ, nên ghép luôn rồi xóa mã khỏi thanh địa chỉ
  const m = /^#ma=(\d{6})$/.exec(location.hash); if (m) { history.replaceState(null, '', '/'); inp.value = m[1]; f.requestSubmit(); }
}
function hello() { if (canPush() && Notification.permission === 'default') openNotices(); }

// ---------- thông báo ----------
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const packed = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpacked = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const bells = on => { $('#wneed').disabled = $('#wdone').disabled = !on; };
function shown(want) { $('#wneed').checked = !!want?.need; $('#wdone').checked = !!want?.done; $('#ntest').hidden = !want; }
async function openNotices() {
  $('#nerr').textContent = ''; bells(false); shown(null); $('#notices').showModal();
  if (!canPush()) { $('#nerr').textContent = /iPhone|iPad/.test(navigator.userAgent) ? T('Trên iPhone, thêm trang này vào màn hình chính rồi mở từ đó mới bật được.') : T('Trình duyệt này không nhận thông báo được.'); return; }
  try {
    const s = await (await fetch('/api/push')).json(), reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    // máy tính còn nhớ nhưng trình duyệt đã mất đăng ký, hoặc quyền đã bị rút: coi như đang tắt
    shown(sub && Notification.permission === 'granted' ? s.want : null); bells(true);
  } catch { $('#nerr').textContent = T('Chưa nối được với máy tính, thử lại nhé.'); }
}
async function setNotices() {
  const want = { need: $('#wneed').checked, done: $('#wdone').checked }; $('#nerr').textContent = ''; bells(false);
  try {
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    if (!want.need && !want.done) { await sub?.unsubscribe(); shown((await post('/api/push/off')).want); return; }
    if (await Notification.requestPermission() !== 'granted') { shown(null); $('#nerr').textContent = T('Thông báo đang bị chặn. Cho phép trong cài đặt trang của trình duyệt rồi bật lại.'); return; }
    const { key } = await (await fetch('/api/push')).json();
    if (sub && packed(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unpacked(key) });
    const r = await post('/api/push', { want, sub: { endpoint: sub.endpoint, p256dh: packed(sub.getKey('p256dh')), auth: packed(sub.getKey('auth')) } }); if (!r.ok) throw new Error(r.error); shown(r.want);
  } catch (e) { shown(null); $('#nerr').textContent = T`Chưa bật được: ${e.message}`; } finally { bells(true); }
}
$('#bell').onclick = openNotices; $('#wneed').onchange = $('#wdone').onchange = setNotices; $('#nclose').onclick = () => $('#notices').close();
$('#ntest').onclick = async () => {
  $('#ntest').disabled = true; $('#nerr').textContent = '';
  try { const { sent } = await post('/api/push/test'); if (sent !== 'ok') { $('#nerr').textContent = sent === 'gone' ? T('Đăng ký cũ đã hết hạn, tắt rồi bật lại nhé.') : T('Máy tính chưa gửi được, kiểm tra mạng của máy tính.'); if (sent === 'gone') { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); shown(null); } } } catch { $('#nerr').textContent = T('Chưa nối được với máy tính.'); }
  $('#ntest').disabled = false;
};
// đang mở app thì thông báo cũ không còn cần nữa
const tidy = async () => { if (!document.hidden && canPush()) for (const n of await (await navigator.serviceWorker.ready).getNotifications()) n.close(); };
document.addEventListener('visibilitychange', () => tidy().catch(() => {}));

if ('serviceWorker' in navigator) { navigator.serviceWorker.register('/sw.js').catch(() => {}); tidy().catch(() => {}); }
setInterval(draw, 20000);      // số phút tự chạy kể cả lúc mất nối
pull();
