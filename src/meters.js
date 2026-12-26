'use strict';
// Góc trái dưới, ba nhóm ba kiểu cho dễ phân biệt: biểu đồ xung là cả máy, cột đứng là RAM và /tmp, thanh ngang là quota.
// Màu cho biết số đó thuộc về đâu: xanh dương là Windows, tím là WSL, xanh ngọc là cả máy.
const heavy = mb => mb < 1000 ? `${Math.round(mb)} MB` : mb < 1024000 ? `${(mb / 1024).toFixed(mb < 102400 ? 1 : 0).replace('.', LOC.dot)} GB` : `${(mb / 1048576).toFixed(1).replace('.', LOC.dot)} TB`;
const roomy = mb => mb < 1000 ? `${Math.round(mb)} MB` : mb < 1024000 ? `${Math.round(mb / 1024)} GB` : `${(mb / 1048576).toFixed(1).replace('.', LOC.dot)} TB`;
const pctOf = x => x > 0 && x < 9.95 ? (x < 0.05 ? '0%' : x.toFixed(1).replace('.', LOC.dot).replace(LOC.dot + '0', '') + '%') : `${Math.round(x)}%`;

// ---------- CPU, ổ đĩa, card ----------
const PULSE = 60;                                   // số điểm trên biểu đồ: 60 lần đo, 2 giây một lần là 2 phút
let metersOn = true, beats = [], cards_ = [];
const watchPulse = () => { const on = metersOn && !document.hidden; nah.pulse(on); if (!on) { beats = []; cards_ = []; drawPulse(); } };
document.addEventListener('visibilitychange', watchPulse);
nah.onPulse(b => {
  if (!metersOn || document.hidden) return; if (beats.length && Date.now() - beats.at(-1).at > 7000) beats = [];      // máy vừa ngủ dậy: không nối số cũ với số mới
  beats.push({ ...b, at: Date.now() }); if (beats.length > PULSE) beats.shift(); cards_ = b.cards; drawPulse();
});
const cardOf = b => b.cards.length ? b.cards.reduce((a, c) => c.use > a.use ? c : a) : null;      // nhiều card thì lấy card bận nhất
const vram = c => c.total ? `VRAM ${(c.mem / 1024).toFixed(1).replace('.', LOC.dot)} / ${Math.round(c.total / 1024)} GB` : '';
const PULSES = [
  ['CPU', b => b.cpu, b => T`CPU cả máy, ${b.cores} luồng`],
  [T('Ổ đĩa'), b => b.disk?.busy ?? null, b => T`Ổ đĩa${b.disk.name ? ' ' + b.disk.name : ''} bận ${pctOf(b.disk.busy)} thời gian\nĐọc ${heavy(b.disk.read / 1048576)}/s, ghi ${heavy(b.disk.write / 1048576)}/s`],
  [T('Card'), b => cardOf(b)?.use ?? null, b => b.cards.map(c => [c.name, T`đang dùng ${pctOf(c.use)}`, vram(c), c.temp ? `${c.temp}°C` : ''].filter(Boolean).join('\n')).join('\n\n')],
];
const cells = new Map();
function drawPulse() {
  const box = $('#pulse'), last = beats.at(-1); box.hidden = !last; if (!last) return;
  for (const [name, val, tell] of PULSES) {
    let c = cells.get(name); const now = val(last);
    if (now === null) { if (c) { c.el.remove(); cells.delete(name); } continue; }      // máy không có, hoặc không đo được, thì không hiện
    if (!c) {
      const e = el('div', 'pcell'), top = el('div', 'ptop'), v = el('b'), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); top.append(el('span', 'long', name), el('span', 'ushort', name.replace(T('Ổ đĩa'), T('Đĩa'))), v);
      s.setAttribute('viewBox', `0 0 ${PULSE - 1} 100`); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<path class="pfill"/><path class="pline"/>';
      e.append(top, s); c = { el: e, v, area: s.firstChild, line: s.lastChild }; cells.set(name, c);
      const order = PULSES.map(x => x[0]), next = [...box.children].find(x => order.indexOf(x.dataset.k) > order.indexOf(name)); e.dataset.k = name; box.insertBefore(e, next || null);
    }
    const all = beats.map(val), x0 = PULSE - all.length; c.v.textContent = `${Math.round(now)}%`; c.el.title = T`${tell(last)}\nBiểu đồ là 2 phút gần nhất`;
    // chỗ nào thiếu số thì để đứt, không nối bừa
    let d = '', fill = '', run = []; const end = () => { if (run.length) { const p = run.map(([x, y]) => `${x} ${y.toFixed(1)}`); d += 'M' + p.join('L') + (run.length === 1 ? 'h.01' : ''); fill += `M${run[0][0]} 100L${p.join('L')}L${run.at(-1)[0]} 100Z`; } run = []; };
    all.forEach((v, i) => v === null ? end() : run.push([x0 + i, 100 - v])); end(); c.line.setAttribute('d', d); c.area.setAttribute('d', fill);
  }
}

// ---------- RAM và /tmp ----------
let ram = null, ramBusy = false, ramAt = 0;
async function sampleAll() {
  if (ramBusy || document.hidden) return; ramBusy = true; ramAt = Date.now();
  try {
    const r = await nah.ramAll(placeOf(activeProject())); ram = r; for (const [id, m] of Object.entries(r.chats)) { const t = terms.get(id); if (t?.live) { t.ram = m ? split(t, m) : { none: true }; drawMapButton(t); if (t.map) drawMap(t); } }
  } finally { ramBusy = false; }
  paintRam();
}
const chatMb = m => m ? m.procs.reduce((s, x) => s + x.kb, 0) / 1024 : 0;
const chatCpu = m => m?.procs.some(x => x.cpu != null) ? m.procs.reduce((s, x) => s + (x.cpu || 0), 0) : null;
// RAM của một project: mọi phiên Claude của nó cộng lại, kể cả lệnh Claude đang chạy như dev server
const projMb = p => ram ? p.terms.reduce((s, t) => s + (t.live ? chatMb(ram.chats[t.id]) : 0), 0) : 0;
function projRam(r, p) {
  const mb = projMb(p), n = r.querySelector('.pram'), text = mb ? heavy(mb) : '', nap = !mb && slept(p); if (n.textContent !== text) n.textContent = text;
  if (nap !== !!n.querySelector('svg')) n.replaceChildren(...(nap ? [svg('moon')] : [text])); r.querySelector('.zz').hidden = !p.terms.some(awake);
  n.title = nap ? T('Đã giải phóng RAM. Bấm vào project để mở lại.') : mb ? T`RAM của project ${p.name}: ${text}\n${p.terms.filter(t => t.live).length} phiên Claude, chạy trong ${p.wsl ? 'WSL' : 'Windows'}` : '';
}
// một cột đứng: đầy tới đâu là dùng tới đó. warn: từ bao nhiêu % thì vàng, rồi đỏ
const bars = new Map();
function column(key, cls, name, mb, of, warn, title, act, text) {
  let b = bars.get(key); if (!b) { b = el('button', 'rcell'); const t = el('span', 'rbar'), w = el('span', 'rtext'), v = el('span', 'rval'); t.append(el('i')); v.append(el('b'), el('span', 'rof')); w.append(el('span', 'rname long', name), el('span', 'ushort', name.replace('Nah Center', 'App')), v); b.append(t, w); bars.set(key, b); }
  const pct = of ? Math.min(100, 100 * mb / of) : 0; b.className = `rcell ${cls}${pct >= warn[1] ? ' full' : pct >= warn[0] ? ' high' : ''}`; b.onclick = act; b.title = title;
  b.querySelector('i').style.height = (mb > 0 ? Math.max(4, pct) : 0) + '%'; b.querySelector('b').textContent = text || heavy(mb); b.querySelector('.rof').textContent = of ? `/ ${roomy(of)}` : ''; return b;
}
function paintRam() {
  document.querySelectorAll('.proj').forEach(r => { const p = byId(r.dataset.id); if (p) projRam(r, p); });
  const box = $('#ram'); if (!ram) { box.hidden = true; return; } box.hidden = false;
  const claude = Object.entries(ram.chats).filter(([id]) => terms.has(id)).reduce((s, [, m]) => s + chatMb(m), 0), all = ram.app + claude, { sys, tmp } = ram, mb = kb => kb / 1024;
  const list = [column('app', 'win', 'Nah Center', all, ram.machine, [40, 60], T`Nah Center đang chiếm ${heavy(all)} RAM\nApp ${heavy(ram.app)}, Claude Code ${heavy(claude)}\nCả máy đang dùng ${heavy(ram.machine - ram.left)} trong ${heavy(ram.machine)}\nBấm để xem từng phiên`, ramMenu)];
  if (sys) {
    const used = mb(sys.total - sys.left), cache = mb(Math.max(0, sys.left - sys.idle)), sw = mb(sys.swap - sys.swapLeft);
    list.push(column('wsl', 'wsl', 'WSL', used, mb(sys.total), [80, 92], T`Cả WSL đang dùng ${heavy(used)} RAM trong ${heavy(mb(sys.total))}, gồm mọi thứ chạy trong đó chứ không riêng Claude\nChưa tính ${heavy(cache)} cache file mà Linux tự nhả khi cần. Task Manager tính cả cache nên thường cao hơn.\nBấm để xem từng phiên`, ramMenu));
    list.push(column('swap', 'wsl', 'Swap', sw, mb(sys.swap), [50, 80], sys.swap ? T`Swap của WSL đang dùng ${heavy(sw)} trong ${heavy(mb(sys.swap))}\nĐây là phần RAM tràn ra ổ đĩa, càng nhiều thì máy càng chậm` : T('WSL đang tắt swap'), ramMenu, sys.swap ? '' : T('tắt')));
    if (tmp) list.push(column('tmp', 'wsl', '/tmp', mb(tmp.used), mb(tmp.used + tmp.left), [80, 92], T`/tmp trong WSL (${ram.at}) đang chiếm ${heavy(mb(tmp.used))}\n${tmp.inRam ? T('Nằm trong RAM của WSL') : T('Nằm trên ổ đĩa của WSL')}, còn trống ${heavy(mb(tmp.left))}\nĐo mỗi phút một lần. Bấm để xem cái gì to nhất`, tmpMenu));
  }
  if (list.length !== box.children.length || list.some((x, i) => box.children[i] !== x)) box.replaceChildren(...list);
}
const keyDot = (cls, text, v) => { const k = el('div'); k.append(el('i', cls), el('span', '', text), el('b', '', v)); return k; };
function ramMenu() {
  if (!ram) return;
  const rows = Object.entries(ram.chats).map(([id, m]) => [terms.get(id), chatMb(m), chatCpu(m)]).filter(x => x[0] && x[1]).sort((a, b) => b[1] - a[1]), claude = rows.reduce((s, x) => s + x[1], 0);
  const inside = rows.reduce((s, x) => s + (byId(x[0].pid).wsl ? x[1] : 0), 0), key = el('div', 'mkey mpad');      // Claude Code của project WSL nằm trong máy ảo WSL
  key.append(keyDot('win', 'Windows', heavy(ram.app + claude - inside))); if (inside) key.append(keyDot('wsl', 'WSL', heavy(inside)));
  openMenu($('#ram'), [{ title: T`Nah Center đang chiếm ${heavy(ram.app + claude)} RAM` }, key, ...(rows.length ? [null] : []),
    ...projects.map(p => [p, rows.filter(x => x[0].pid === p.id)]).filter(x => x[1].length).sort((a, b) => projMb(b[0]) - projMb(a[0])).flatMap(([p, own]) => {
      const h = el('div', 'mh pgroup'); h.append(el('span', '', p.name), el('b', '', heavy(own.reduce((s, x) => s + x[1], 0))));
      return [h, ...own.map(([t, mb, cpu]) => [label(t), () => { p.cur = p.terms.indexOf(t); show(p.id); }, [cpu === null ? '' : `CPU ${pctOf(cpu)}`, heavy(mb)].filter(Boolean).join(' · ')])];
    })]);
  $('#menu').classList.add('wide'); $('#menu').place();
}
function tmpMenu() {
  const x = ram?.tmp; if (!x) return; const at = n => x.dir + (x.dir.includes('\\') ? '\\' : '/') + n.replace(/\//g, x.dir.includes('\\') ? '\\' : '/');
  openMenu($('#ram'), [{ title: T`/tmp trong ${ram.at}: ${heavy(x.used / 1024)}`, sub: T`${x.inRam ? T('Nằm trong RAM của WSL') : T('Nằm trên ổ đĩa của WSL')}, còn trống ${heavy(x.left / 1024)}${x.skip && !x.inRam ? T`. Chưa tính ${x.skip} thư mục bạn không có quyền đọc` : ''}` }, null,
    ...x.top.filter(y => y[1] >= 1024).map(([n, kb]) => [n, () => nah.reveal(at(n)), heavy(kb / 1024)]), [T('Mở /tmp'), () => nah.reveal(x.dir)]]);
  $('#menu').classList.add('wide'); $('#menu').place();
}
setInterval(() => { if (document.hasFocus() || Date.now() - ramAt > 28000) sampleAll(); }, 10000);      // không nhìn tới thì đo thưa hơn

