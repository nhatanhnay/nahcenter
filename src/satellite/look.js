// Từ trạng thái các phiên, dựng ra danh sách để hiện. Chỉ đưa ra tên project, tên phiên và trạng thái:
// không có đường dẫn folder, nội dung hội thoại, câu lệnh hay mã phiên. Mã id đi kèm là dấu băm, chỉ dùng để hỏi tiếp về đúng phiên đó (talk.js).
const { T } = require('../i18n');
const RECENT = 30 * 60e3;      // xong trong khoảng này thì còn nằm ở nhóm "Vừa xong"
const RANK = { idle: 0, done: 1, run: 2, need: 3 };

const wslOf = p => /^[\\/]{2}(?:wsl\.localhost|wsl\$)[\\/]([^\\/]+)/i.exec(p || '')?.[1] || '';
const norm = p => { const s = String(p || '').replace(/[\\/]+$/, '').replace(/\\/g, '/'); return wslOf(p) ? s.replace(/^\/\/wsl\$/i, '//wsl.localhost') : /^[a-z]:/i.test(s) ? s.toLowerCase() : s; };
const baseOf = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || 'Project';
const aiOf = sid => ({ gpt: 'ChatGPT', gem: 'Gemini' }[/^(gpt|gem)-/.exec(sid || '')?.[1]] || 'Claude');
// loại câu hỏi, không kèm nội dung
const WHAT = [[/^AskUserQuestion$/, () => T('Có câu hỏi cho bạn')], [/^ExitPlanMode$/, () => T('Chờ bạn duyệt kế hoạch')], [/^(Bash|PowerShell)$/, () => T('Xin phép chạy lệnh')], [/^(Edit|MultiEdit|Write|NotebookEdit)$/, () => T('Xin phép sửa file')], [/^Web(Fetch|Search)$/, () => T('Xin phép mở trang web')]];
const whatOf = names => { const n = names.find(Boolean); return !n ? T('Đang chờ bạn trả lời') : WHAT.find(([r]) => r.test(n))?.[1]() || T('Đang xin phép bạn'); };

module.exports = function looker(learn = () => '') {
  const known = new Map();      // sid -> { state, since, end, bad, title, cwd }
  let before = false;

  look.watch = [];      // cũng các phiên đó, có thêm mã, cho phần thông báo (alerts.js); không đưa ra trang
  return look;
  function look(got, now = Date.now()) {
    const projects = (got.state.projects || []).map(p => ({ path: norm(p.path), raw: p.path, place: wslOf(p.path), name: p.loose ? T('Trò chuyện') : p.name || baseOf(p.path), chats: p.chats || [], cur: p.curSid }));
    const tabs = new Map(projects.flatMap(p => p.chats.map(c => [c.sid, c])));

    // phiên đang làm. since chỉ có khi biết chắc: phiên cho biết, hoặc chính Satellite thấy lúc nó bắt đầu.
    const on = new Set();
    for (const s of got.live) {
      if (!s.busy) continue;
      on.add(s.sid); const was = known.get(s.sid), state = s.asks.length ? 'need' : 'run', busy = was && was.state !== 'done';
      known.set(s.sid, { state, cwd: s.cwd, title: s.title, ask: state === 'need' ? whatOf(s.asks) : '', since: s.since || (busy ? was.since : before ? now : 0) });
    }
    // phiên vừa thôi làm
    for (const [sid, k] of known) {
      if (on.has(sid) || k.state === 'done') continue;
      if (tabs.has(sid)) known.set(sid, { ...k, state: 'done', ask: '', end: now, bad: !!(got.live.find(s => s.sid === sid)?.bad || got.ended?.get(sid)) });
      else known.delete(sid);      // tab đã đóng
    }
    for (const [sid, k] of known) if (k.state === 'done' && ((k.end && now - k.end > 24 * 3600e3) || (got.app && !tabs.has(sid)))) known.delete(sid);
    before = true;
    // app đang mở: phiên nào bạn đã xem trong Nah Center thì thôi báo, phiên xong từ trước mà chưa xem thì vẫn hiện
    const open = new Map((got.tabs || []).flatMap(p => p.tabs.filter(t => t.kind === 'chat' && t.sid).map(t => [t.sid, { ...t, cwd: p.path }])));
    for (const [sid, t] of open) { const k = known.get(sid); if (k?.state === 'done') { k.seen = t.state === 'idle'; if (t.state !== 'run') k.bad = !!t.bad; } else if (!k && t.state === 'done') known.set(sid, { state: 'done', cwd: t.cwd, title: t.title, ask: '', since: 0, end: 0, bad: !!t.bad }); }

    for (const [sid, k] of known) {
      const at = norm(k.cwd); let p = projects.find(p => p.chats.some(c => c.sid === sid)) || projects.find(p => p.path === at);
      if (!p) projects.push(p = { path: at, raw: k.cwd, place: wslOf(k.cwd), name: baseOf(k.cwd), chats: [] });
      const tab = tabs.get(sid), h = k.state === 'done' && tab?.hold, old = !h && (open.has(sid) ? k.seen : now - k.end > RECENT);
      const title = tab?.custom || k.title || tab?.title || T('Phiên mới');
      (p.sessions ||= []).push({ key: sid, id: learn('phien', sid, { sid, cwd: k.cwd || p.raw, title, ai: aiOf(sid) }), state: k.state === 'done' && old ? 'idle' : k.state, title, ai: aiOf(sid), ask: k.ask, since: k.since || 0, end: k.end || 0, bad: !!k.bad && !h, ...(h ? { limit: { at: h.at, auto: !!h.on && got.app } } : {}) });
    }
    // terminal: Nah Center đoán trạng thái từ chữ in ra, ở đây hiện đúng như vậy
    for (const { path: at, tabs: list } of got.tabs || []) {
      const p = projects.find(p => p.path === norm(at)); if (!p) continue;
      for (const t of list) if (t.kind === 'term') { if (t.state === 'idle') { if (t.used) p.terms = (p.terms || 0) + 1; } else (p.sessions ||= []).push({ key: 'terminal ' + t.id, term: true, state: t.state, title: t.title || 'Terminal', ai: 'Terminal', ask: T('Có câu hỏi hoặc chuông báo'), since: 0, end: 0, bad: false }); }
    }
    // trùng tên thì thêm folder cha cho dễ phân biệt
    const same = new Map(); for (const p of projects) same.set(p.name, (same.get(p.name) || 0) + 1);
    look.watch = [];
    const out = projects.map((p, i) => {
      const list = (p.sessions || []).sort((a, b) => RANK[b.state] - RANK[a.state] || (b.end || b.since) - (a.end || a.since));
      const cur = p.chats.find(c => c.sid === p.cur) || p.chats[0];
      const name = same.get(p.name) > 1 ? `${p.name} (${p.path.split('/').slice(-2, -1)[0] || ''})` : p.name;
      for (const s of list) look.watch.push({ ...s, project: name });
      return { n: i + 1, id: learn('project', p.path, { path: p.raw, name }), name, place: p.place, state: list[0]?.state || 'idle', terms: p.terms || 0, last: cur?.custom || cur?.title || '', sessions: list.map(({ key, term, ...s }) => (s.state === 'need' ? s : { ...s, ask: '' })) };
    });
    return { at: now, center: got.app ? 'open' : 'background', projects: out };
  }
};
Object.assign(module.exports, { norm, wslOf, aiOf, whatOf, RECENT });
