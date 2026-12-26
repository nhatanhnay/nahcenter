'use strict';
// Giải phóng RAM của một project: dừng mọi tiến trình của nó nhưng giữ nguyên các tab. Bấm vào tab nào thì tab đó mở lại,
// hội thoại đọc lại từ lịch sử. Phiên đang làm dở thì để làm xong rồi mới giải phóng.
// t.nap: tab này nên nghỉ mỗi khi rảnh, tới lúc bạn mở nó ra. p.rest: tab đang đứng lúc bấm giải phóng ở chính project đang xem.
const MOON = 'M13 9.6A5.6 5.6 0 016.4 3 5.4 5.4 0 108 13.4a5.4 5.4 0 005-3.8z';
const doing = t => t.kind === 'chat' && (t.working || t.bgRun || t.asks.length > 0);
const bgCmds = t => t.kind === 'chat' ? [...t.cmds.values()].filter(c => c.on && c.bg) : [];
const awake = t => t.kind === 'chat' ? !!(t.live || t.starting || t.opened) : t.kind === 'term' ? !t.dead : t.kind === 'web' && t.wv.isConnected;
const asleep = t => !!t?.nap && t.kind !== 'doc' && !awake(t);
const slept = p => p.terms.some(asleep) && !p.terms.some(awake);

async function restProject(p) {
  const list = p.terms.filter(awake); if (!list.length) return;
  // những thứ mà dừng là mất việc thì hỏi trước
  const used = list.filter(t => t.kind === 'term' && t.used), bg = list.filter(t => !doing(t) && bgCmds(t).length); let keep = [];
  if (used.length || bg.length) {
    const cmds = bg.flatMap(bgCmds).map(c => (c.text || '').split('\n')[0].slice(0, 60)).filter(Boolean).slice(0, 4);
    const r = await nah.confirm(T`Giải phóng RAM của "${p.name}"?`, [used.length && T`${used.length} terminal đang dùng sẽ bị dừng, kể cả lệnh đang chạy trong đó.`,
      bg.length && T`${bg.length} phiên Claude còn lệnh chạy nền, lệnh đó cũng bị dừng.` + cmds.map(c => '\n• ' + c).join(''), T('Các tab vẫn còn, bấm vào là mở lại.')].filter(Boolean).join('\n\n'), T('Dừng hết'), T('Chừa các tab đó'));
    if (!r) return; if (r === 2) keep = [...used, ...bg];
  }
  const rest = p.terms.filter(t => !keep.includes(t)); for (const t of rest) t.nap = true;
  p.rest = slots.includes(p.id) && curTerm(p)?.nap ? curTerm(p) : null;
  const later = rest.filter(t => awake(t) && doing(t)).length;
  await Promise.all(rest.filter(t => awake(t) && !doing(t)).map(napTab));
  reportUsed(); save(); render(); sampleAll();
  toast(later ? T`Đã giải phóng phần đang rảnh. ${later} phiên đang làm dở, xong việc sẽ tự giải phóng.` : T`Đã giải phóng RAM của ${p.name}. Bấm vào tab nào thì tab đó mở lại.`);
}
async function napTab(t) {
  if (t.kind === 'web') return t.sleep(); if (t.kind === 'doc') return;
  if (t.starting) { await t.starting; if (!terms.has(t.id) || !t.nap || doing(t)) return; }
  // đổi mã để những gì tiến trình cũ còn gửi nốt không lọt vào tab này
  const old = t.id; terms.delete(old); t.id = (t.kind === 'chat' ? 'c' : 't') + nextId++ + '-' + BOOT; terms.set(t.id, t); nah.unnotify(old);
  if (t.kind === 'term') { nah.kill(old); t.dead = true; t.used = t.check = false; t.pendingCmd = null; if (t.status === 'run') t.status = 'idle'; return; }
  nah.chatStop(old); closePal(t); t.eye?.disconnect(); t.eye = null; if (t.empty) leaveEmpty(t);
  for (const c of [...t.col.children]) if (c !== t.busy) c.remove();
  Object.assign(t, { live: false, starting: null, opened: false, shown: false, alive: false, quiet: false, stick: true, working: false, bgRun: 0, activity: '', read: null, older: null, queued: null, err: null, holdCard: null, rc: null, ram: null, wait: null,
    run: [], trail: [], asks: [], tools: new Map(), agents: new Map(), cmds: new Map(), blocks: new Map(), sent: new Set() });
  t.busy.hidden = true; if (t.status === 'run') t.status = 'idle'; mapChanged(t); footer(t);
}
// phiên vừa làm xong, hoặc vừa tự chạy tiếp sau khi hết limit; đang nhìn vào nó thì khoan
setInterval(async () => {
  const list = [...terms.values()].filter(t => t.kind === 'chat' && t.nap && t.live && !doing(t) && !bgCmds(t).length && !visible(t)); if (!list.length) return;
  for (const t of list) await napTab(t); reportUsed(); render(); sampleAll();
}, 3000);

// mở tab ra xem: hết nghỉ. Phiên Claude thì openChat đọc lại lịch sử, trang web thì tải lại, terminal thì mở shell mới, chữ cũ cuộn lên là thấy
function wakeTab(t) {
  if (!t.nap) return; const was = asleep(t); t.nap = false;
  if (t.kind !== 'term' || !was) return; const p = byId(t.pid);
  t.x.write(`\r\n\x1b[90m${T('Phần trên là của shell cũ, đã dừng lúc giải phóng RAM.')}\x1b[0m` + '\r\n'.repeat(t.x.rows) + '\x1b[H'); start(t, p, t.sid, t.cmd);
}
function restPage(p, body) {
  const key = 'nghi ' + p.rest.id; if (body.firstChild?.dataset?.page === key) return;
  const e = el('div', 'empty'), b = btn('primary', T('Mở lại'), () => show(p.id)), m = svg(MOON); e.dataset.page = key; m.setAttribute('class', 'moon');
  e.append(m, el('h1', '', T('Đã giải phóng RAM')), el('p', '', T('Các tab vẫn còn nguyên. Bấm vào tab nào thì tab đó mở lại, hội thoại được đọc lại từ lịch sử.')), b); body.replaceChildren(e); b.focus();
}
