// Trạng thái sống của các phiên, để giao diện vừa mở lại nối tiếp được một phiên đang chạy. Dùng chung cho Claude (engine.js) và ChatGPT (codex.js).
// Nội dung đã xong thì có trong lịch sử trên đĩa. Ở đây chỉ giữ phần đĩa chưa có: câu đang viết dở, việc nền, câu hỏi đang chờ và vài chục tin cuối.
// Ảnh AI tự đọc nằm nguyên trong file phiên (mỗi ảnh có khi vài MB) mà hội thoại chỉ ghi "[ảnh]", nên không chuyển sang giao diện
const light = m => Array.isArray(m?.content) ? { ...m, content: m.content.map(b => b.type === 'tool_result' && Array.isArray(b.content) ? { ...b, content: b.content.map(x => x.type === 'image' ? { type: 'image' } : x) } : b) } : m;
// lịch sử đi từng trang 400 mục tính từ cuối; before: uuid của mục cũ nhất đang hiện
const asked = m => m.type === 'user' && !(Array.isArray(m.message?.content) && m.message.content.some(b => b.type === 'tool_result'));
function page(all, full, before) {
  const end = before ? all.findIndex(m => m.uuid === before) : all.length; if (end < 0) return null;
  let from = full ? 0 : Math.max(0, end - 400);
  for (let i = from; i > Math.max(0, from - 200); i--) if (asked(all[i])) { from = i; break; }      // cắt ở một tin bạn nhắn, để không lệnh nào lìa khỏi kết quả của nó
  return { cut: from, messages: all.slice(from, end) };
}
// phần trống của một phiên mới
const blank = () => ({ asks: new Map(), closed: false, err: '', seen: true, turn: false, since: 0, bg: 0, tail: [], stream: [], sealed: 0, tasks: new Map(), queued: new Set(), began: new Map() });

function keeper({ chats, stop, onIdle }) {
  const busy = c => c.turn || c.asks.size > 0 || c.bg > 0 || c.waits > 0;      // waits: việc đã giao cho ChatGPT, đang đợi kết quả về
  function begun(c) { if (!c.turn) { c.turn = true; c.since = Date.now(); } }
  function track(c, m) {
    if (m.type === 'stream_event') {
      if (m.event.type === 'message_start') { c.stream = []; c.sealed = 0; } c.stream.push(m); return;
    }
    if (m.type === 'system') {
      if (m.subtype === 'init' || (m.subtype === 'status' && m.status === 'requesting')) begun(c);
      if (m.permissionMode) c.mode = m.permissionMode;
      if (m.subtype === 'bridge_state') { c.rcm = m; return; }
      if (m.subtype === 'background_tasks_changed') { c.bg = (m.tasks || []).filter(x => !x.ambient).length; c.bgm = m; const on = new Set((m.tasks || []).map(x => x.task_id)); for (const k of c.tasks.keys()) if (!on.has(k) && c.tasks.get(k).bg) c.tasks.delete(k); }
      else if (m.subtype === 'task_started') c.tasks.set(m.task_id, { start: m, at: Date.now(), bg: m.is_backgrounded });
      else if (m.subtype === 'task_progress') { const x = c.tasks.get(m.task_id); if (x) x.last = m; }
      else if (m.subtype === 'task_updated') { const x = c.tasks.get(m.task_id); if (x) { if (m.patch?.is_backgrounded) x.bg = true; if (['completed', 'failed', 'killed'].includes(m.patch?.status)) c.tasks.delete(m.task_id); } }
      else if (m.subtype === 'task_notification') { c.tasks.delete(m.task_id); c.tail.push(m); }
      else if (m.subtype === 'local_command_output') c.tail.push(m);
      return;
    }
    if (m.type === 'rate_limit_event') { c.limit = m; return; }
    if (m.type === 'command_lifecycle') { if (m.state === 'started') c.queued.delete(m.command_uuid); return; }
    if (m.type === 'conversation_reset') { c.tail = []; c.stream = []; return; }
    if (m.type === 'result') { if (!m.queued_turn_count) { c.turn = false; c.tail = []; c.stream = []; if (!c.bg) c.began.clear(); c.said = { bad: !!m.is_error, text: String(m.result || (m.errors || []).join('\n') || '').slice(0, 600) }; } return; }
    if (m.type !== 'assistant' && m.type !== 'user') return;
    if (m.type === 'assistant') for (const b of m.message?.content || []) if (b.type === 'tool_use') c.began.set(b.id, Date.now());
    if (m.type === 'assistant' && !m.parent_tool_use_id) seal(c, m);
    c.tail.push({ ...m, message: light(m.message) }); if (c.tail.length > 120) c.tail.splice(0, 40);
  }
  // câu vừa viết xong thì bỏ khỏi phần đang viết dở. Codex cho biết đúng ô nào (m.index), Claude thì xong lần lượt.
  function seal(c, m) {
    if (m.index !== undefined) { c.stream = c.stream.filter(e => e.event.index !== m.index); return; }
    c.sealed += (m.message?.content || []).length; c.stream = c.stream.filter(e => e.event.type === 'message_start' || (e.event.index ?? -1) >= c.sealed);
  }
  // phiên đang làm dở mà không còn giao diện nào xem: việc xong thì dừng, để không giữ RAM. Đợi ít giây vì agent nền xong là thường chạy tiếp.
  function settle(c) {
    clearTimeout(c.off); if (c.seen || !chats.has(c.id)) return;
    if (!busy(c)) c.off = setTimeout(() => { if (!c.seen && !busy(c) && chats.get(c.id) === c) { if (c.away) onIdle({ sid: c.sid, cwd: c.cwd, at: Date.now(), ...(c.said || {}) }); stop(c.id); } }, c.away ? 6000 : c.grace || 0);
  }
  // giao diện vừa mất (tắt app, app lỗi, tải lại): phiên rảnh thì dừng, phiên đang làm dở thì để chạy tiếp
  function loose(grace) { for (const c of chats.values()) { c.seen = false; c.grace = grace; c.away = busy(c); settle(c); } }
  const live = () => [...chats.values()].filter(c => busy(c)).map(c => ({ id: c.id, sid: c.sid, cwd: c.cwd, asks: c.asks.size, seen: c.seen, mode: c.mode, title: c.title || c.wish || '' }));
  // đang chạy dở từ trước: nối vào, không mở thêm phiên thứ hai
  const old = sid => sid && [...chats.values()].find(c => c.sid === sid && !c.seen && c.init);
  function adopt(c, id) {
    const handed = /^giao-/.test(c.id); chats.delete(c.id); c.id = id; chats.set(id, c); c.seen = true; c.away = false; clearTimeout(c.off);
    return { ...c.init, ok: true, sid: c.sid, mode: c.mode || c.init.mode, handed, live: { turn: c.turn, since: c.since, asks: [...c.asks.values()].map(a => a.show), tail: c.tail, stream: c.stream, tasks: [...c.tasks.values()].map(x => ({ start: x.start, last: x.last, at: x.at })), bgm: c.bgm, rcm: c.rcm, rc: c.rc, ctx: c.ctx, limit: c.limit, title: c.title || c.wish, waits: c.waits || 0, hands: [...(c.hands || [])], queued: [...c.queued], began: [...c.began], ultra: !!c.ultra } };
  }
  return { busy, begun, track, settle, loose, live, old, adopt };
}
module.exports = { light, page, blank, keeper };
