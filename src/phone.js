'use strict';
// Bảng "Xem trên điện thoại": bật Nah Satellite, chọn đường nối, quét QR để ghép, xem và gỡ thiết bị. Phần chạy nền nằm ở satellite/.
// Hai đường: Tailscale, hoặc Nah Link trên VPS của người dùng.
const NAH_LINK = 'https://github.com/nhatanhnay/nahlink';
let phoneOn = false, phoneBox = null, phoneTimer = null, phoneKey = '', phoneSeen = null, phoneAsked = false, phoneGot = false, phoneCode = null, phoneTyped = '';
function drawPhone(on) { phoneOn = !!on; $('#phone').classList.toggle('on', phoneOn); $('#phone').title = phoneOn ? T('Xem trên điện thoại (đang bật)') : T('Xem trên điện thoại'); }
const phoneShown = () => phoneBox?.isConnected && !$('#menu').hidden;
function qrPic(rows, label) {
  const c = el('canvas'), n = rows.length + 8, x = c.getContext('2d'); c.width = c.height = n; c.setAttribute('role', 'img'); c.setAttribute('aria-label', label);
  x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); x.fillStyle = '#000'; rows.forEach((r, y) => [...r].forEach((b, i) => { if (b === '1') x.fillRect(i + 4, y + 4, 1, 1); })); return c;
}
function phoneMenu() {
  phoneBox = el('div', 'phone'); phoneKey = ''; phoneSeen = null; phoneAsked = phoneGot = false; phoneCode = null; phoneTyped = ''; phoneBox.append(el('p', '', T('Đang xem kết nối…')));
  openMenu($('#phone'), [phoneBox]); lookPhone();
}
$('#phone').onclick = phoneMenu;
async function lookPhone(fresh) {
  clearTimeout(phoneTimer); if (!phoneShown()) return; const box = phoneBox, r = await nah.satInfo(fresh).catch(e => ({ error: e.message })) || {}; if (box !== phoneBox || !phoneShown()) return;
  const n = r.devices?.length || 0, way = r.route?.state;
  // chưa có thiết bị nào thì lấy mã luôn, khỏi phải bấm; đã có rồi thì đợi bấm Thêm thiết bị
  if (way === 'on' && !r.code && !n && !phoneGot) { phoneGot = true; return lookPhone(true); }
  // Tailscale sẵn sàng thì tự nối một lần, hỏng thì chờ bấm Thử lại
  if (way === 'off' && !r.route.linking && !r.route.failed && !phoneAsked) { phoneAsked = true; await nah.satLink(); return lookPhone(); }
  if (r.code) phoneCode = r.code.until; else if (phoneSeen !== null && n > phoneSeen) { phoneCode = null; toast(T`Đã ghép ${r.devices.at(-1).name}.`); } if (r.devices) phoneSeen = n;
  const key = JSON.stringify([r, Date.now() > phoneCode]); if (key !== phoneKey) { phoneKey = key; paintPhone(r); }
  const left = r.code && Math.max(0, Math.ceil((r.code.until - Date.now()) / 1000)), u = box.querySelector('.left'); if (u && left) u.textContent = T`Mã dùng một lần, còn ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  phoneTimer = setTimeout(lookPhone, 1000);
}
function paintPhone(r) {
  const box = phoneBox, way = r.route?.state, out = [], was = box.contains(document.activeElement) && document.activeElement.textContent, say = (t, cls) => { const p = el('p', cls || '', t); out.push(p); return p; };
  const press = (t, fn, cls = 'primary') => { const b = el('button', cls, t); b.onclick = async () => { b.disabled = true; await fn(); b.disabled = false; lookPhone(); }; return b; }, row = (...b) => { const d = el('div', 'prow'); d.append(...b); out.push(d); };
  const off = () => press(T('Tắt xem từ xa'), async () => { drawPhone(false); await nah.satSet(false); }, 'ghost'), link = press(T('Thử lại'), () => nah.satLink());
  out.push(el('b', 'ptitle', T('Xem trên điện thoại')));
  if (r.error && !r.on) { say(r.error, 'bad'); }
  else if (!r.on) {
    say(T('Quét một mã QR là điện thoại hoặc laptop khác thấy mọi project ở đây: cái nào đang chạy, cần bạn hay vừa xong, đọc được hội thoại và output. Trả lời và duyệt thì bật riêng cho từng thiết bị.'));
    say(T('Nối bằng Tailscale, hoặc bằng VPS của bạn thì điện thoại không phải cài gì.'), 'dim');
    row(press(T('Bật xem từ xa'), async () => { const x = await nah.satSet(true); if (x?.error) toast(x.error); else drawPhone(true); }));
  } else {
    const go = (w, at) => async () => { phoneAsked = phoneGot = false; const x = await nah.satWay(w, at); if (x?.error) toast(x.error); return x; }, tabs = el('div', 'pways'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', T('Nối bằng'));
    for (const [w, n] of [['tail', 'Tailscale'], ['link', T('VPS của tôi')]]) { const b = press(n, r.way === w ? async () => {} : go(w), ''); b.setAttribute('aria-pressed', r.way === w); tabs.append(b); } out.push(tabs);
    if (r.error) say(r.error, 'bad');
    // vừa cập nhật mà tiến trình nền còn là bản trước, nên trang trên điện thoại cũng là bản trước
    if (r.older) { say(r.older.n === 1 ? T('Điện thoại còn dùng bản cũ, vì một phiên đang chạy từ trước lần cập nhật. Chạy xong là tự đổi sang bản mới.') : r.older.n ? T`Điện thoại còn dùng bản cũ, vì ${r.older.n} phiên đang chạy từ trước lần cập nhật. Chạy xong là tự đổi sang bản mới.` : T('Điện thoại còn dùng bản cũ, đang tự đổi sang bản mới.'), 'pold'); if (r.older.n) row(press(T('Đổi ngay'), swapNow, 'ghost pbox')); }
    if (way === 'none') {
      say(T('Nah Link là chương trình nhỏ chạy trên VPS của bạn, chuyển dữ liệu đã mã hóa giữa máy này và điện thoại.')); const l = el('ol'), a = el('li', '', T('Cài lên VPS bằng một lệnh: ')), b = el('li', '', T('Dán mã nối mà nó in ra:')), f = el('form', 'pkey'), inp = el('input'), ok = el('button', 'primary', T('Nối'));
      inp.placeholder = 'https://…#…'; inp.spellcheck = false; inp.autocomplete = 'off'; inp.value = phoneTyped; inp.setAttribute('aria-label', T('Mã nối')); inp.oninput = () => { phoneTyped = inp.value; };
      f.onsubmit = async e => { e.preventDefault(); ok.disabled = true; const x = await go('link', inp.value.trim())(); ok.disabled = false; if (!x?.error) { phoneTyped = ''; lookPhone(); } }; f.append(inp, ok);
      a.append(press(T('Mở hướng dẫn'), () => nah.openUrl(NAH_LINK), 'ghost pbox')); b.append(f); l.append(a, b); out.push(l);
    } else if (way === 'connecting') { say(T`Đang nối với ${r.route.url.replace(/^https?:\/\//, '')}…`); if (r.route.failed) say(r.route.failed, 'bad'); row(press(T('Đổi mã nối'), go('link', ''), 'ghost pbox')); }
    else if (way === 'missing') {
      say(T('Cài Tailscale một lần trên cả hai máy, đăng nhập cùng một tài khoản.')); const l = el('ol'), a = el('li', '', T('Trên máy này: ')), b = el('li', '', T('Trên điện thoại, quét mã này để tải:')); a.append(press(T('Mở trang tải'), () => nah.openUrl('https://tailscale.com/download'))); b.append(qrPic(r.get, T('Mã QR tới trang tải Tailscale'))); l.append(a, b); out.push(l);
      say(T('Cài xong, bảng này tự sang bước tiếp theo.'), 'dim');
    } else if (way === 'stopped') say(T('Mở Tailscale trên máy này và đăng nhập. Bảng này tự sang bước tiếp theo.'));
    else if (way === 'off' && r.route.consent) { say(T('Tailscale cần bạn đồng ý bật HTTPS cho mạng của mình, chỉ một lần.')); row(press(T('Mở trang đồng ý'), () => nah.openUrl(r.route.consent))); say(T('Đồng ý xong, mã QR tự hiện ở đây.'), 'dim'); }
    else if (way === 'off' && r.route.failed) { say(T`Chưa nối được: ${r.route.failed}`, 'bad'); row(link); }
    else if (way === 'off') say(T('Đang nối với Tailscale…'));
    else if (way === 'public') { say(T('Địa chỉ này đang mở ra cả internet vì lệnh tailscale funnel.'), 'bad'); row(press(T('Chỉ cho thiết bị của tôi vào'), () => nah.satLink())); }
    else if (r.qr) {
      say(r.way === 'link' ? T('Quét mã này bằng điện thoại:') : T('Trên điện thoại, bật Tailscale rồi quét mã này:')); out.push(qrPic(r.qr, T('Mã QR để ghép thiết bị')));
      const p = say(T('Hoặc mở '), 'dim'), a = el('span', 'purl', r.route.url); p.append(a, T(' rồi nhập '), el('b', 'pcode', r.code.text.match(r.way === 'link' ? /.{4}/g : /.{3}/g).join(' '))); say('', 'dim left');
    } else row(press(r.devices.length ? T('Thêm thiết bị') : T('Lấy mã mới'), () => lookPhone(true)), ...(r.way === 'link' ? [press(T('Đổi mã nối'), go('link', ''), 'ghost')] : []));
    if (r.devices?.length) {
      const l = el('ul', 'pdev'); for (const d of r.devices) { const li = el('li'), s = el('span', '', d.name); s.append(el('span', 'dim', (d.link ? 'VPS, ' : 'Tailscale, ') + T`ghép ngày ${new Date(d.at).toLocaleDateString(LOC.time, { day: 'numeric', month: 'numeric' })}${d.push ? T(', có nhận thông báo') : ''}`)); const b = press(T('Gỡ'), () => nah.satDrop(d.id), 'ghost'); b.setAttribute('aria-label', T`Gỡ ${d.name}`); li.append(s, b); l.append(li);
        if (!('ctl' in d)) continue;      // bản cũ chưa có phần trả lời và duyệt
        const c = el('li', 'pctl'), g = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = d.ctl; i.setAttribute('role', 'switch'); i.setAttribute('aria-label', T`Cho ${d.name} trả lời và duyệt`); i.onchange = async () => { i.disabled = true; await nah.satCtl(d.id, i.checked); lookPhone(); }; g.append(i, el('span', '', T('Cho trả lời và duyệt'))); c.append(g); l.append(c); }
      out.push(l); if ('ctl' in r.devices[0]) say(r.devices.some(d => d.link) ? T('Bật mục này thì ai cầm thiết bị đó, hoặc chiếm được VPS, có thể cho phiên chạy lệnh trên máy này.') : T('Bật mục này thì ai cầm thiết bị đó có thể cho phiên chạy lệnh trên máy này.'), 'dim');
      if (r.log?.length) { const h = el('div', 'plog'); h.append(el('b', '', T('Vừa làm từ điện thoại'))); for (const x of r.log) { const w = { yes: T('Đồng ý'), no: T('Từ chối'), say: T('Nhắn') }[x.kind], q = el('p', 'dim', `${new Date(x.at).toLocaleString(LOC.time, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${w} · ${x.what}`); q.title = `${x.device} · ${x.title}\n${x.what}`; h.append(q); } out.push(h); }
    }
    const f = el('div', 'pfoot'); f.append(el('span', 'dim', T('Tắt app thì điện thoại vẫn xem được, tới khi các phiên chạy ngầm xong.')), off()); out.push(f);
  }
  box.replaceChildren(...out); if (was) ([...box.querySelectorAll('button')].find(b => b.textContent === was) || box.querySelector('button'))?.focus(); $('#menu').place();
}
