// Nhận việc Claude giao sang (giao.js), dùng chung cho phiên ChatGPT và Gemini.
// Việc giao luôn là một lượt riêng, không chen vào lượt đang chạy. Quyền theo bên chặt hơn: Claude đang chỉ được đọc thì bên nhận cũng vậy.
const fs = require('fs'), path = require('path');
const RANK = ['plan', 'default', 'acceptEdits', 'auto'], tighter = (a, b) => RANK[Math.min(...[a, b].map(x => Math.max(0, RANK.indexOf(x))))];
module.exports = ({ chats, calls, data, place, sidOf, begin, pump, begun, finish }) => {
  // tab đang nghỉ hay chưa mở: model, effort và chế độ quyền bạn đã chọn cho nó nằm trong file trạng thái của app
  const tabOf = sid => { try { return JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8')).projects.flatMap(p => p.chats || []).find(x => x.sid === sid) || {}; } catch { return {}; } };
  // đợi một phiên đang mở dở
  const opened = async c => { for (let i = 0; i < 600 && !c.init && !c.closed && chats.get(c.id) === c; i++) await new Promise(r => setTimeout(r, 100)); return !!c.init && chats.get(c.id) === c; };
  // phiên vừa đóng: ai đang đợi nó thì được báo
  function drop(c, error = '') { const out = { status: 'closed', reply: c.last || '', files: [...(c.files || [])], error }; for (const x of (c.box || []).splice(0)) x.job?.done(out); c.job?.done(out); c.job = null; for (const f of (c.watch || []).splice(0)) f(out); }
  const same = (a, b) => { const x = place(a), y = place(b), low = s => x.w ? s : process.platform === 'win32' ? path.normalize(s).toLowerCase() : path.normalize(s); return x.distro === y.distro && low(x.dir) === low(y.dir); };
  let gate = Promise.resolve();      // hai bên cùng giao vào một phiên đang đóng thì mở lần lượt, để không thành hai tiến trình
  function hand(o) { const r = gate.then(() => handIn(o)); gate = r.catch(() => {}); return r; }
  async function handIn({ cwd, to, text, mode, model, effort, title }) {
    if (!RANK.includes(mode)) mode = 'default'; let c = to && [...chats.values()].find(c => c.sid === to || sidOf(c.tid) === to), fresh = false;
    if (c && !same(c.cwd, cwd)) return { error: 'elsewhere' }; if (c && !await opened(c)) c = null;
    if (!c) {
      if (to && !(await calls['chat:sessions'](cwd, true)).some(s => s.sid === to)) return { error: 'unknown' };
      const id = 'giao-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), tab = to ? tabOf(to) : {}, r = await begin({ id, cwd, mode: tighter(tab.mode || mode, mode), model: model || tab.model, effort: effort || tab.effort, resume: to }); if (r.error) return { error: r.need || r.error };
      c = chats.get(id); fresh = !to; if (fresh && title) c.wish = String(title).split('\n')[0].slice(0, 80);
    } else { if (model) await calls['chat:model'](c.id, model); if (effort) await calls['chat:effort'](c.id, effort); }
    let done; const job = { done: null, over: new Promise(ok => { done = ok; }) }, x = { uuid: 'giao-' + require('crypto').randomUUID(), input: [{ type: 'text', text, text_elements: [] }], job, mode: tighter(c.mode, mode) }; job.done = o => { job.end = o; done(o); };
    if (!c.turn) c.tail = []; begun(c); c.box.push(x); pump(c);
    // Claude bị dừng thì việc này cũng dừng, còn việc khác trong phiên thì để yên
    job.cancel = () => { const i = c.box.indexOf(x); if (i >= 0) { c.box.splice(i, 1); job.done({ status: 'stopped' }); if (!c.turnId && !c.box.length) finish(c, {}); } else if (c.job === job) calls['chat:interrupt'](c.id); };
    return { job, id: c.id, sid: sidOf(c.tid), fresh, title: c.wish || c.title, mode: c.mode, state: () => stateOf(c) };
  }
  const stateOf = c => c.asks.size ? 'needs_user' : c.turn ? 'working' : 'idle';
  // những phiên đang mở của project, và chuyện gì đang diễn ra ở một phiên
  const open = cwd => [...chats.values()].filter(c => c.tid && same(c.cwd, cwd)).map(c => ({ sid: sidOf(c.tid), title: c.title || c.wish || '', state: stateOf(c), end: c.end, busy: c.turn, last: c.last, next: () => new Promise(ok => c.watch.push(ok)) }));
  return { hand, open, opened, drop };
};
