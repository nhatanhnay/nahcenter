'use strict';
// Mở lại những gì đang mở. Hai lúc cần: app vừa cập nhật nên tắt rồi mở lại, và tiến trình nền bản cũ vừa được thay bằng bản mới lúc app vẫn mở.
// Phiên mở lần lượt từng cái, máy sắp hết RAM thì dừng ở đó, phần còn lại bấm vào tab mới mở. t.due: đang xếp hàng. t.goon: bị cắt ngang, mở lại rồi thì chạy tiếp.
const GO_ON = 'Nah Center restarted this session to finish an update, which stopped you partway. Check the current state first, then continue the task you were working on; do not repeat work that is already complete.';
const pause = ms => new Promise(r => setTimeout(r, ms)), isOpen = t => t.kind === 'chat' ? !!t.due || (awake(t) && !t.nap) : t.kind === 'term' && !t.dead && !t.nap;

// ---------- ghi lại ----------
// Danh sách tab đang mở, theo đúng thứ tự; đổi thì lưu. Terminal chỉ nhớ loại shell và tên, không nhớ chữ trong đó.
let openReady = false, openLast = '';
function noteOpen() {
  if (!openReady) return;
  const l = projects.filter(p => p.started).map(p => ({ path: p.path, cur: p.cur, tabs: p.terms.map(t => t.kind === 'chat' ? { sid: t.sid || '', on: isOpen(t), run: doing(t) || !!t.goon } : t.kind === 'term' ? { term: t.sid || '', name: t.name, cmd: t.kept || (t.noEnter ? '' : t.cmd) || '', on: isOpen(t), used: !!t.used } : null) })).filter(p => p.tabs.some(t => t?.on));
  const s = JSON.stringify(l); if (s !== openLast) { openLast = s; nah.save({ open: l }); }
}

// ---------- mở lại sau khi cập nhật ----------
// Gọi trước khi vẽ lần đầu. cut: cập nhật làm app tắt, nên phiên đang làm mà không còn chạy ngầm là bị cắt ngang
function reopenTabs(list, cut, live, done) {
  const alive = new Set([...live, ...done].map(x => x.sid)), later = []; let shells = 0;
  for (const o of list) {
    const p = projects.find(q => norm(q.path) === norm(o.path)); if (!p || p.missing) continue; startProject(p);
    const all = [...p.terms], order = []; let cur = null;
    o.tabs.forEach((x, i) => {
      if (!x) return; let t = null;
      if ('term' in x) { if (x.on) { t = newTerm(p, { sid: x.term || undefined, name: x.name, cmd: x.cmd || undefined, noEnter: true, quiet: true }); t.kept = x.cmd; if (x.used) shells++; } }
      else { t = all.find(q => q.kind === 'chat' && (x.sid ? q.sid === x.sid : !q.sid) && !order.includes(q)); if (t && x.on && t.sid) { t.goon = cut && x.run && !t.hold && !alive.has(t.sid); later.push(t); } }
      if (t) { order.push(t); if (i === o.cur) cur = t; }
    });
    p.terms = [...order, ...p.terms.filter(t => !order.includes(t))]; p.cur = Math.max(0, p.terms.indexOf(cur || p.terms[p.cur]));
  }
  // cái đang làm dở trước, rồi tới tab đang đứng của từng project, rồi tới phần còn lại
  const rank = t => t.goon ? 0 : curTerm(byId(t.pid)) === t ? 1 : 2; later.sort((a, b) => rank(a) - rank(b)); lineUp(later);
  if (shells) toast(shells === 1 ? T('Terminal bạn đang dùng được mở lại từ đầu ở đúng folder, lệnh chạy dở trong đó đã dừng.') : T`${shells} terminal bạn đang dùng được mở lại từ đầu ở đúng folder, lệnh chạy dở trong đó đã dừng.`);
}

// bản trước chưa ghi danh sách trên: mở lại các tab có nhắn trong một ngày qua
async function reopenRecent() {
  for (const p of projects) {
    if (p.missing || !(p.chats || []).length) continue; const all = await nah.chatSessions(p.path).catch(() => []), near = new Set(all.filter(s => Date.now() - s.time < 86400e3).map(s => s.sid)); if (!p.chats.some(c => near.has(c.sid))) continue;
    startProject(p); render(); lineUp(p.terms.filter(t => near.has(t.sid)).sort((a, b) => (curTerm(p) === b) - (curTerm(p) === a)));
  }
}

const line = []; let lining = false;
// back: vừa chạy xong lúc nãy, RAM của chúng mới được trả lại, nên khỏi hỏi còn đủ RAM không
async function lineUp(list, back = false) {
  for (const t of list) { t.due = true; t.back = back; if (!line.includes(t)) line.push(t); } if (lining) return; lining = true; await pause(0);
  try {
    while (line.length) {
      const t = line.shift(); if (!terms.has(t.id) || t.nap) { t.due = false; continue; }
      if (!t.live && !t.goon && !t.back && !visible(t) && await tight(byId(t.pid))) {
        const left = [t, ...line].filter(x => !x.live && !x.goon && !x.back); for (const x of left) x.due = false; line.splice(0, line.length, ...line.filter(x => x.due));
        toast(T`Máy sắp hết RAM nên ${left.length} phiên chưa mở lại. Bấm vào tab nào thì tab đó mở.`); continue;
      }
      await Promise.race([(async () => { await openChat(t); await (t.starting || (!t.live && !t.err && start_(t))); })(), pause(90e3)]); t.due = false;
      if (t.goon && t.live) await carryOn(t); paint(); await pause(700);
    }
  } finally { lining = false; }
}
// còn dưới 1 GB thì coi là sắp hết: cả máy, hoặc máy ảo WSL nếu project nằm trong đó
async function tight(p) { try { const r = await nah.ramAll(placeOf(p)); return r.left < 1024 || (!!p.wsl && !!r.sys && r.sys.left < 1024 * 1024); } catch { return false; } }

// phiên bị cắt ngang: báo cho nó biết rồi để nó làm tiếp
async function carryOn(t) {
  t.goon = false; if (t.working || t.hold) return; note(t, T`Nah Center vừa đổi sang bản mới, ${who(t)} chạy tiếp việc đang dở.`);
  const uuid = crypto.randomUUID(); t.sent.add(uuid); setWorking(t, true, T('Đang nghĩ'));
  if (!await nah.chatSend(t.id, { uuid, text: GO_ON, auto: true })) { setWorking(t, false); note(t, T('Chưa chạy tiếp được. Nhắn một tin để tiếp tục.'), 'bad'); }
}

// ---------- tiến trình nền vừa được thay ----------
// Các phiên đang nối vào nó phải nối lại. Hội thoại trên màn hình và chữ đang gõ giữ nguyên.
nah.onHostMoved(ids => {
  const list = ids.map(id => terms.get(id)).filter(t => t && (t.live || t.starting));
  for (const t of list) {
    const was = doing(t); t.live = false; t.moved = true; t.ram = null; t.rc = null; t.asks = []; drawAsk(t); agentsHalt(t, true); finishTools(t);
    if (was) { t.goon = !t.hold; setWorking(t, false); t.bgRun = 0; } footer(t);
  }
  reportUsed(); lineUp(list.sort((a, b) => !!b.goon - !!a.goon || visible(b) - visible(a)), true);
});
async function swapNow() {
  const n = busyChats().length; if (n && !await nah.confirm(T('Đổi sang bản mới ngay?'), n === 1 ? T('Phiên đang chạy sẽ dừng một chút rồi tự chạy tiếp. Lệnh nó đang chạy dở bị cắt ngang.') : T`${n} phiên đang chạy sẽ dừng một chút rồi tự chạy tiếp. Lệnh chúng đang chạy dở bị cắt ngang.`, T('Đổi ngay'))) return;
  if (!await nah.hostSwap()) toast(T('Chưa đổi được. Tắt app rồi mở lại là xong.'));
}
