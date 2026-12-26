'use strict';
// Bấm link: hỏi mở ở đâu. Và tab trang web ngay trong project (tiện xem localhost).
// Trang chạy trong tiến trình riêng, không chạm được vào app; main.js giữ phần chặn.
const WI = { back: 'M10 3L5 8l5 5', fwd: 'M6 3l5 5-5 5', reload: 'M12.8 8.6A4.9 4.9 0 118 3.1c1.7 0 3.1.8 4 2M12.6 2.4v3h-3', out: 'M9.5 3H13v3.5M13 3L7.5 8.5M11 9.5V13H3V5h3.5' };
const LINKS = { ask: T('Hỏi mỗi lần'), app: T('Mở trong Nah Center'), web: T('Mở bằng trình duyệt') };
let linkMode = 'ask';
function setLinks(v) { linkMode = v; nah.save({ links: v }); }

const nice = u => { try { const x = new URL(u); return x.host + (x.pathname + x.search + x.hash).replace(/^\/$/, ''); } catch { return u; } };
// ask = true: luôn hiện bảng (chuột phải), kể cả khi đã chọn "không hỏi"
function openLink(p, url, e, ask) {
  const go = v => v === 'app' ? openWeb(p, url) : nah.openUrl(url);
  if (!ask && linkMode !== 'ask') return go(linkMode);
  let keep = linkMode !== 'ask';
  const pick = v => () => { if (keep ? linkMode !== v : linkMode !== 'ask') { setLinks(keep ? v : 'ask'); if (keep) toast(T('Đã nhớ. Đổi lại ở nút /, mục "Khi bấm link".')); } go(v); };
  const at = { getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY - 4, bottom: e.clientY + 6 }) };
  openMenu(at, [{ title: nice(url) }, [LINKS.app, pick('app')], [LINKS.web, pick('web')], [T('Chép link'), () => navigator.clipboard.writeText(url)],
    null, { check: T('Lần sau làm luôn, không hỏi'), on: () => keep, flip: v => { keep = v; } }]);
}
function linkMenu(t) {
  openMenu(t.bSlash, [{ title: T('Khi bấm link'), sub: T('Chuột phải vào link thì luôn được chọn') }, ...Object.entries(LINKS).map(([v, n]) => [n, () => setLinks(v), '', v === linkMode])]);
}

function openWeb(p, url) {
  if (!p) return nah.openUrl(url);
  let t = p.terms.find(x => x.kind === 'web' && x.url === url);
  if (!t) { t = newWeb(p, url); p.terms.push(t); terms.set(t.id, t); }
  p.cur = p.terms.indexOf(t); if (activeProject() === p) { render(); focusActive(); } else show(p.id);
  return t;
}
function newWeb(p, url) {
  const host = el('div', 'host web'), bar = el('div', 'wbar'), addr = el('input', 'say'), spot = el('div', 'wspot'); let wv;
  const t = { id: 'w' + nextId++, kind: 'web', pid: p.id, host, spot, wv: null, url, status: 'idle', name: nice(url).split('/')[0], title: '', line: '', used: false };
  const ib = (d, title, fn) => { const b = btn('icon', null, fn, title); b.append(svg(d)); return b; };
  const back = ib(WI.back, T('Trang trước (Alt+←)'), () => wv.goBack()), fwd = ib(WI.fwd, T('Trang sau (Alt+→)'), () => wv.goForward());
  const load = ib(WI.reload, T('Tải lại (Ctrl+R)'), () => t.busy ? wv.stop() : again());
  addr.value = url; addr.spellcheck = false; addr.setAttribute('aria-label', T('Địa chỉ'));
  bar.append(back, fwd, load, addr, ib(WI.out, LINKS.web, () => nah.openUrl(t.url))); host.append(bar, spot);
  // webview gỡ khỏi trang là tải lại từ đầu, nên nó nằm ở lớp riêng và chỉ xếp chồng đúng lên chỗ trống của tab
  webSizer.observe(spot);

  const state = () => { let b = false, f = false; try { b = wv.canGoBack(); f = wv.canGoForward(); } catch {} back.disabled = !b; fwd.disabled = !f; load.replaceChildren(svg(t.busy ? ICON.x : WI.reload)); load.title = t.busy ? T('Dừng tải') : T('Tải lại (Ctrl+R)'); };
  const at = u => { t.url = u; if (document.activeElement !== addr) addr.value = u; state(); };
  const again = () => { if (t.fail) { t.fail = ''; spot.replaceChildren(); placeWebs(); wv.loadURL(t.url).catch(() => {}); } else wv.reload(); };
  const fail = (text, code) => {
    t.fail = text; const b = el('div', 'empty'), go = btn('primary', T('Thử lại'), again), out = btn('ghost', LINKS.web, () => nah.openUrl(t.url));
    const row = el('div', 'wrow'); row.append(go, out); b.append(el('h1', '', text), el('p', '', nice(t.url) + (code ? ` (${code})` : '')), row); spot.replaceChildren(b); placeWebs();
  };
  const make = () => {
    wv = t.wv = document.createElement('webview'); wv.setAttribute('partition', 'persist:web'); wv.setAttribute('allowpopups', ''); wv.className = 'off'; wv.src = t.url;
    const me = wv, on = (name, f) => me.addEventListener(name, e => { if (t.wv === me) f(e); });      // trang vừa bỏ đi thì thôi nghe
    on('did-start-loading', () => { t.busy = true; state(); });
    on('did-stop-loading', () => { t.busy = false; state(); });
    on('did-navigate', e => { t.name = nice(e.url).split('/')[0]; t.title = ''; at(e.url); paint(); });
    on('did-navigate-in-page', e => { if (e.isMainFrame) at(e.url); });
    on('page-title-updated', e => { t.title = e.title; paint(); });
    on('did-fail-load', e => {
      if (!e.isMainFrame || e.errorCode === -3) return;                 // -3: tự hủy vì chuyển sang trang khác
      if (e.validatedURL) at(e.validatedURL);
      fail(e.errorCode === -102 ? T('Chưa có gì chạy ở địa chỉ này') : e.errorCode === -105 ? T('Không tìm thấy địa chỉ này') : e.errorCode === -106 ? T('Đang mất mạng') : T('Không mở được trang'), e.errorDescription);
    });
    on('render-process-gone', () => fail(T('Trang này vừa bị dừng')));
    on('focus', () => closeMenu());
  };
  // nghỉ: bỏ hẳn trang cũ, dựng sẵn trang mới cùng địa chỉ nhưng chưa gắn vào nên chưa tốn RAM
  t.sleep = () => { wv.remove(); t.fail = ''; t.busy = false; spot.replaceChildren(); make(); state(); }; t.sync = () => { if (!wv.isConnected) $('#webs').append(wv); };
  addr.onfocus = () => addr.select();
  addr.onkeydown = e => {
    if (e.key === 'Escape') { addr.value = t.url; wv.focus(); }
    if (e.key !== 'Enter' || e.isComposing) return;
    const u = webUrl(addr.value); if (!u) return toast(T('Địa chỉ này chưa đúng.'));
    t.url = u; if (t.fail) again(); else wv.loadURL(u).catch(() => {}); wv.focus();
  };
  t.addr = addr; t.again = again; t.focus = () => t.fail ? addr.focus() : wv.focus(); t.gone = () => { webSizer.unobserve(spot); wv.remove(); };
  make(); t.sync(); state(); return t;
}
function webUrl(s) {
  s = s.trim(); if (!s || /\s/.test(s)) return '';
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(s)) s = (/^(localhost|\d+(\.\d+){3}|\[[\da-f:]+\]|[\w-]+:\d+)([:/]|$)/i.test(s) ? 'http://' : 'https://') + s;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) && (u.hostname.includes('.') || u.hostname.includes(':') || u.hostname === 'localhost' || u.port) ? u.href : ''; } catch { return ''; }
}
const webSizer = new ResizeObserver(() => placeWebs());
function placeWebs() {
  for (const t of terms.values()) {
    if (t.kind !== 'web') continue;
    const r = t.host.isConnected && t.spot.getBoundingClientRect(), on = !!r && r.width > 0 && r.height > 0 && !t.fail;
    t.wv.classList.toggle('off', !on); if (on) Object.assign(t.wv.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
}
// trang tự mở cửa sổ mới thì thành tab mới trong cùng project
nah.onWebOpen((from, url) => { const t = [...terms.values()].find(x => x.kind === 'web' && x.wv.isConnected && x.wv.getWebContentsId() === from); openWeb(t ? byId(t.pid) : activeProject(), url); });
// phím tắt của app khi con trỏ đang ở trong trang web
nah.onWebKey(k => {
  const t = curTerm(activeProject());
  if (k.code === 'KeyL' && t?.kind === 'web') return t.addr.focus();
  shortcut({ ctrlKey: true, altKey: false, shiftKey: k.shift, code: k.code, preventDefault() {} });
});
