'use strict';
for (const e of document.querySelectorAll('[data-t]')) e.textContent = T(e.textContent);
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const packed = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpacked = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// ---------- đường về máy tính ----------
// Mở qua Tailscale thì gọi thẳng, khóa nằm trong cookie. Mở qua Nah Link thì mọi tin mã hóa ở đây trước khi gửi; khóa nằm trong IndexedDB, trình duyệt không cho đọc ra.
const LINK = document.documentElement.dataset.way === 'link', bytes = s => new TextEncoder().encode(s);
const store = (mode, f) => new Promise((yes, no) => { const q = indexedDB.open('nah', 1); q.onupgradeneeded = () => q.result.createObjectStore('khoa'); q.onerror = () => no(q.error); q.onsuccess = () => { const t = q.result.transaction('khoa', mode), r = f(t.objectStore('khoa')); t.oncomplete = () => { q.result.close(); yes(r.result); }; t.onabort = t.onerror = () => no(t.error); }; });
const seal = async (key, o, tag) => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(tag) }, key, bytes(JSON.stringify(o)))), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unseal = async (key, s, tag) => { const b = unpacked(s); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: bytes(tag) }, key, b.subarray(12)))); };
const timed = async (url, o, ms = 12000) => { const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms); try { return await fetch(url, { ...o, cache: 'no-store', signal: stop.signal }); } finally { clearTimeout(t); } };
const JSONS = o => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
async function hop(room, m, ms) { const r = await timed('/may', JSONS({ r: room || '', m: JSON.stringify(m) }), ms); if (!r.ok) throw new Error(r.status); return JSON.parse((await r.json()).m); }
let mine, drift = 0;      // mine: { id, room, key } khi đi qua Nah Link. drift: giờ máy tính trừ giờ điện thoại
async function call(url, o, more = true, ms) {      // { s, j }; không nối được thì ném lỗi
  if (!LINK) { const r = await timed(url, o ? JSONS(o) : {}, ms); if (r.status >= 500) throw new Error(r.status); return { s: r.status, j: await r.json() }; }
  mine ||= await store('readonly', s => s.get('may')); if (!mine) return { s: 401, j: {} };
  const i = packed(crypto.getRandomValues(new Uint8Array(12))), back = await hop(mine.room, { d: mine.id, c: await seal(mine.key, { i, t: Date.now() + drift, url, post: !!o, o }, `di|${mine.id}`) }, ms);
  if (back.no) return { s: 401, j: {} }; const got = await unseal(mine.key, back.c, `ve|${mine.id}|${i}`);
  if (got.s === 425 && more) { drift = got.j.at - Date.now(); return call(url, o, false, ms); } return got;
}
async function join(text) {      // ghép; trả về câu báo lỗi, '' là xong
  if (!LINK) { const { s, j } = await call('/api/pair', { code: text }); return s === 200 ? '' : j.error; }
  const [a, room] = text.split('.'), code = a.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''); if (code.length !== 12) return T('Mã có 12 chữ và số.');
  const pass = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes('nah-link'), iterations: 600000, hash: 'SHA-256' }, await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const raw = crypto.getRandomValues(new Uint8Array(32)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']), back = await hop(room, { p: await seal(pass, { k: packed(raw), ua: navigator.userAgent }, 'ghep') });
  if (!back.c) return T('Mã chưa đúng hoặc đã hết hạn. Lấy mã mới trong Nah Center.'); const { id } = await unseal(key, back.c, 'ghep-xong'), me = { id, room: room || '', key }; await store('readwrite', s => s.put(me, 'may')); mine = me; return '';
}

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
  const li = el('li', 'sess'), b = el(s.id ? 'a' : 'div', 'go'), t = el('div', 't'); if (s.id) b.href = `#/s/${s.id}`; li.append(b); t.append(el('span', '', s.title));
  if (s.ai !== 'Claude') t.append(el('span', `tag ${{ ChatGPT: 'gpt', Gemini: 'gem' }[s.ai] || 'term'}`, s.ai));
  b.append(t, el('div', `st ${s.bad ? 'bad' : s.old ? '' : s.state}`, s.old ? clock(s.time) : word(s))); return li;
}
function project(p) {
  const b = el('li', 'proj'), txt = el('div', 'txt'), n = el('a', 'name go'), ring = el('span', 'ring', p.n); ring.setAttribute('aria-hidden', 'true');
  n.href = `#/p/${p.id}`; n.append(el('span', '', p.name)); if (p.place) { const w = el('span', 'tag wsl', 'WSL'); w.title = p.place; n.append(w); }
  txt.append(n);
  if (p.state === 'idle') { const s = p.sessions[0]; const line = [s ? `${s.title}, ${word(s).replace(/^./, c => c.toLowerCase())}` : p.last, p.terms ? T`${p.terms} terminal đang mở` : ''].filter(Boolean).join(' · '); if (line) n.append(el('div', 'last', line)); }
  else { const l = el('ul'); l.append(...p.sessions.filter(s => s.state !== 'idle').map(session)); txt.append(l); }
  b.append(ring, txt); return b;
}
const empty = (title, text) => { const e = el('div', 'empty'); e.append(el('b', '', title), text); return e; };

function draw() {
  if (!last || pairing || at) return;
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
  $('#lost').textContent = gotAt ? T`Mất nối với máy tính. Đây là lúc ${clock(gotAt)}.` : LINK ? T('Máy tính đang không nối với Nah Link. Kiểm tra máy có đang bật và Nah Center có đang chạy không.') : T('Chưa nối được với máy tính. Kiểm tra máy có đang bật, Nah Center và Tailscale có đang chạy không.');
}
async function pull() {
  clearTimeout(timer); if (pairing || at) return;
  try {
    const { s, j } = await call('/api/look'); if (s === 401) { lost(false); return pair(); } if (s !== 200) throw new Error(s);
    // Nah Center vừa đổi ngôn ngữ thì tải lại trang; thử một lần thôi, vì trang mới có khi tới sau một chút
    if (j.lang !== T.lang() && sessionStorage.lang !== j.lang) { sessionStorage.lang = j.lang; setTimeout(() => location.reload(), 1500); return; }
    // Nah Center vừa lên bản mới: tải lại để lấy trang mới. Chưa tới thì thử lại sau một phút, ba lần là thôi
    if (j.v && j.v !== document.documentElement.dataset.v) {
      const [v, n, t] = (sessionStorage.v || '').split(' '), k = v === j.v ? +n : 0;
      if (k < 3 && !(k && Date.now() - t < 60e3)) { sessionStorage.v = `${j.v} ${k + 1} ${Date.now()}`; setTimeout(() => location.reload(), 1500); return; }
    }
    if (at) return; last = j; gotAt = Date.now(); skew = last.at - gotAt; lost(false); draw();
  } catch { if (at) return; lost(true); draw(); }
  if (!document.hidden) timer = setTimeout(pull, EVERY);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else pull(); });

// ---------- thiết bị mới: nhập mã ----------
function pair() {
  at = null; clearTimeout(poll); $('#back').hidden = $('#outs').hidden = true; $('h1').textContent = 'Nah Satellite'; pairing = true; last = null; drawn = ''; $('#bell').hidden = true;
  const f = el('form', 'pair'), inp = el('input'), err = el('p', 'err'), b = el('button', 'primary', T('Ghép thiết bị này'));
  inp.autocomplete = 'one-time-code'; inp.required = true; inp.setAttribute('aria-label', T('Mã ghép')); if (LINK) { inp.autocapitalize = 'characters'; inp.spellcheck = false; inp.className = 'long'; inp.maxLength = 40; } else { inp.inputMode = 'numeric'; inp.maxLength = 7; } err.setAttribute('role', 'alert');
  f.append(el('h2', '', T('Ghép thiết bị này')), el('p', 'dim', T('Trong Nah Center trên máy tính, bấm "Xem trên điện thoại" rồi quét mã QR, hoặc nhập mã hiện ở đó.')), inp, err, b);
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = ''; b.disabled = true;
    try { const no = await join(inp.value); if (!no) { pairing = false; if (route()) go(); else await pull(); return hello(); } err.textContent = no; inp.select(); } catch { err.textContent = T('Chưa nối được với máy tính, thử lại nhé.'); }
    b.disabled = false;
  };
  $('#main').replaceChildren(f); $('#main').removeAttribute('aria-busy'); inp.focus();
  // vào bằng mã QR: mã có sẵn trong địa chỉ, nên ghép luôn rồi xóa mã khỏi thanh địa chỉ
  const m = /^#ma=([0-9A-Z]{6,12}(?:\.[0-9a-z]+)?)$/.exec(location.hash); if (m) { history.replaceState(null, '', '/'); inp.value = m[1]; f.requestSubmit(); }
}
function hello() { if (canPush() && Notification.permission === 'default') openNotices(); }

// ---------- thông báo ----------
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bells = on => { $('#wneed').disabled = $('#wdone').disabled = !on; };
function shown(want) { $('#wneed').checked = !!want?.need; $('#wdone').checked = !!want?.done; $('#ntest').hidden = !want; }
async function openNotices() {
  $('#nerr').textContent = ''; bells(false); shown(null); $('#notices').showModal();
  if (!canPush()) { $('#nerr').textContent = /iPhone|iPad/.test(navigator.userAgent) ? T('Trên iPhone, thêm trang này vào màn hình chính rồi mở từ đó mới bật được.') : T('Trình duyệt này không nhận thông báo được.'); return; }
  try {
    const { j: s } = await call('/api/push'), reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    // máy tính còn nhớ nhưng trình duyệt đã mất đăng ký, hoặc quyền đã bị rút: coi như đang tắt
    shown(sub && Notification.permission === 'granted' ? s.want : null); bells(true);
  } catch { $('#nerr').textContent = T('Chưa nối được với máy tính, thử lại nhé.'); }
}
async function setNotices() {
  const want = { need: $('#wneed').checked, done: $('#wdone').checked }; $('#nerr').textContent = ''; bells(false);
  try {
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    if (!want.need && !want.done) { await sub?.unsubscribe(); shown((await call('/api/push/off', {})).j.want); return; }
    if (await Notification.requestPermission() !== 'granted') { shown(null); $('#nerr').textContent = T('Thông báo đang bị chặn. Cho phép trong cài đặt trang của trình duyệt rồi bật lại.'); return; }
    const { key } = (await call('/api/push')).j;
    if (sub && packed(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unpacked(key) });
    const { s, j } = await call('/api/push', { want, sub: { endpoint: sub.endpoint, p256dh: packed(sub.getKey('p256dh')), auth: packed(sub.getKey('auth')) } }); if (s !== 200) throw new Error(j.error); shown(j.want);
  } catch (e) { shown(null); $('#nerr').textContent = T`Chưa bật được: ${e.message}`; } finally { bells(true); }
}
$('#bell').onclick = openNotices; $('#wneed').onchange = $('#wdone').onchange = setNotices; $('#nclose').onclick = () => $('#notices').close();
$('#ntest').onclick = async () => {
  $('#ntest').disabled = true; $('#nerr').textContent = '';
  try { const { sent } = (await call('/api/push/test', {})).j; if (sent !== 'ok') { $('#nerr').textContent = sent === 'gone' ? T('Đăng ký cũ đã hết hạn, tắt rồi bật lại nhé.') : T('Máy tính chưa gửi được, kiểm tra mạng của máy tính.'); if (sent === 'gone') { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); shown(null); } } } catch { $('#nerr').textContent = T('Chưa nối được với máy tính.'); }
  $('#ntest').disabled = false;
};
// đang mở app thì thông báo cũ không còn cần nữa
const tidy = async () => { if (!document.hidden && canPush()) for (const n of await (await navigator.serviceWorker.ready).getNotifications()) n.close(); };
document.addEventListener('visibilitychange', () => tidy().catch(() => {}));

if ('serviceWorker' in navigator) { navigator.serviceWorker.register('/sw.js').catch(() => {}); tidy().catch(() => {}); }
setInterval(draw, 20000);      // số phút tự chạy kể cả lúc mất nối
