// Gộp các bên chạy phiên, Claude (engine.js), ChatGPT (codex.js) và Gemini (agy.js), thành một. Lệnh nào thuộc phiên nào thì chuyển về đúng bên đó:
// phiên cũ nhận ra bằng chữ đầu của mã (gpt-, gem-), phiên đang mở thì hỏi xem bên nào giữ nó.
module.exports = function engines(o) {
  const opt = { ...o, onIdle: x => { sat.over(x); o.onIdle?.(x); } };
  let link = null; const kin = { gpt: require('./codex')(opt), gem: require('./agy')(opt) }, claude = require('./engine')({ ...opt, helpers: c => link.server(c) }), all = [claude, ...Object.values(kin)], calls = { ...claude.calls }; link = require('./giao')({ claude, kin, send: opt.send });
  const chats = { get size() { return all.reduce((n, e) => n + e.chats.size, 0); }, values: () => all.flatMap(e => [...e.chats.values()]) };
  const sat = require('./satellite')({ data: opt.data, live: () => all.flatMap(e => e.live()), chats, engine: calls, send: opt.send, here: opt.here || (() => true), onRest: opt.onStop });
  const bySid = sid => kin[/^(gpt|gem)-/.exec(String(sid || ''))?.[1]] || claude, byId = id => all.find(e => e.chats.has(id)) || claude;
  for (const [k, e] of Object.entries(kin)) for (const c of Object.keys(e.calls)) if (c.startsWith(k + ':')) calls[c] = e.calls[c];
  for (const k of ['remote', 'send', 'answer', 'interrupt', 'model', 'mode', 'effort', 'flags', 'state', 'rewind', 'style', 'mcp', 'mcpset', 'stoptask'].map(x => 'chat:' + x)) calls[k] = (id, ...a) => byId(id).calls[k](id, ...a);
  for (const k of ['chat:history', 'chat:pics', 'chat:rename']) calls[k] = (sid, ...a) => bySid(sid).calls[k](sid, ...a);
  calls['chat:start'] = async o => { const e = kin[o.ai] || bySid(o.resume), r = await e.calls['chat:start'](o); if (e !== claude && r.ok) link.offer().catch(() => {}); return r; };
  calls['chat:stop'] = id => { for (const e of all) e.stop(id); };
  calls['chat:sessions'] = async (cwd, every) => (await Promise.all(all.map(e => e.calls['chat:sessions'](cwd, every)))).flat().sort((a, b) => b.time - a.time);
  calls['chat:search'] = async (...a) => (await Promise.all(all.map(e => e.calls['chat:search'](...a)))).every(Boolean);
  Object.assign(calls, sat.calls);
  return {
    calls, chats,
    loose: grace => all.forEach(e => e.loose(grace)), live: () => all.flatMap(e => e.live()), warm: () => claude.warm(), stopAll: () => { sat.stop(); all.forEach(e => e.stopAll()); }, hold: sat.hold, telling: sat.telling,
  };
};
