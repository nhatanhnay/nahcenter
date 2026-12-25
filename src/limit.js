'use strict';
// Hết limit giữa chừng: đợi tới lúc limit có lại rồi cho phiên chạy tiếp đúng chỗ dừng.
// Claude Code trong terminal tự làm việc này, còn khi chạy qua app thì không, nên Nah Center làm thay với cùng cách làm:
// chỉ chạy tiếp tối đa 3 lần liền; bạn nhắn tin thì đếm lại từ đầu.
let autoGo = true;
const LIMITS = { five_hour: '5 giờ', seven_day: 'tuần', seven_day_opus: 'tuần của Opus', seven_day_sonnet: 'tuần của Sonnet' }, MAX_GO = 3;
const GO = "Your claude.ai usage limit has reset. Continue the task you were working on when the limit was reached; do not repeat work that is already complete.";
const hm = ms => { const d = new Date(ms), at = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? at : `${at} ${['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'][d.getDay()]}`; };
const isLimit = s => /^You've (hit|reached) your .*limit/i.test(s || '');

// lượt vừa rồi dừng vì hết limit
function holdLimit(t) {
  const l = t.limit; t.limited = false; if (!l?.resetsAt) return;
  // engine chỉ báo giờ khi giờ đó thay đổi. Thử lại mà vẫn bị chặn với giờ cũ đã qua thì máy chủ chưa nhả, đợi thêm ít phút
  const at = l.resetsAt * 1000 > Date.now() - 2000 ? l.resetsAt * 1000 : Date.now() + 3 * 60e3;
  const others = [...terms.values()].filter(x => x !== t && x.hold).length;      // nhiều phiên cùng đợi thì chạy lệch nhau vài giây
  t.hold = { at, wait: 20000 + others * 5000, kind: l.rateLimitType || '', n: t.goes || 0, on: autoGo && (t.goes || 0) < MAX_GO };
  drawHold(t); save();
}
function drawHold(t) {
  const h = t.hold; t.holdCard?.remove(); t.holdCard = null; if (!h) return;
  const name = `limit${LIMITS[h.kind] ? ' ' + LIMITS[h.kind] : ''}`, back = Date.now() >= h.at;
  const say = back && !h.on ? `Trước đó phiên dừng vì hết ${name}. Giờ limit đã có lại.` : h.on ? `Hết ${name}. Claude tự chạy tiếp lúc ${hm(h.at)}, bạn chỉ cần để app mở.`
    : `Hết ${name}, có lại lúc ${hm(h.at)}.${h.n >= MAX_GO ? ` Đã tự chạy tiếp ${MAX_GO} lần liền nên tạm nghỉ, đợi bạn.` : ''}`;
  const flip = on => () => { h.on = on; if (on) h.n = 0; drawHold(t); save(); };
  t.holdCard = card(t, say, ...(h.on ? [btn('ghost', 'Thử ngay', () => goOn(t)), btn('ghost', 'Không tự chạy', flip(false))] : back ? [btn('primary', 'Chạy tiếp', () => goOn(t))] : [btn('primary', 'Tự chạy tiếp khi có lại', flip(true)), btn('ghost', 'Thử ngay', () => goOn(t))]));
  t.holdCard.classList.add('hold');
}
function dropHold(t) { if (!t.hold) return; t.hold = null; t.holdCard?.remove(); t.holdCard = null; save(); }
async function goOn(t) {
  const h = t.hold; if (!h || t.working) return; dropHold(t); t.goes = h.n + 1;
  await openChat(t); if (!await start_(t)) return;
  note(t, 'Limit đã có lại, Claude chạy tiếp.'); const uuid = crypto.randomUUID(); t.sent.add(uuid); setWorking(t, true, 'Đang nghĩ');
  if (!await nah.chatSend(t.id, { uuid, text: GO, auto: true })) { setWorking(t, false); note(t, 'Chưa chạy tiếp được. Nhắn cho Claude để tiếp tục.', 'bad'); }
}
// máy ngủ dậy thì nhịp kế tiếp sẽ thấy đã qua giờ
setInterval(() => { for (const t of terms.values()) if (t.hold?.on && !t.working && Date.now() >= t.hold.at + t.hold.wait) goOn(t); }, 5000);
// mở lại app: phiên đang đợi thì đợi tiếp, kể cả khi project của nó chưa được mở ra. Limit có lại từ lúc app đang tắt đã lâu thì để bạn bấm.
function wakeHolds() {
  for (const p of projects) if (!p.missing && (p.chats || []).some(c => c.hold)) startProject(p);
  for (const t of terms.values()) if (t.hold?.on && Date.now() - t.hold.at > 30 * 60e3) t.hold.on = false;
}
