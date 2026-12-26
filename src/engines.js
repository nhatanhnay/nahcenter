// Gộp hai bên chạy phiên, Claude (engine.js) và ChatGPT (codex.js), thành một. Lệnh nào thuộc phiên nào thì chuyển về đúng bên đó;
// phiên ChatGPT nhận ra bằng mã bắt đầu bằng gpt-, phiên đang mở thì hỏi xem bên nào giữ nó.
const { TAG } = require('./codex');
module.exports = function engines(opt) {
  const claude = require('./engine')(opt), gpt = require('./codex')(opt), all = [claude, gpt], calls = { ...claude.calls };
  const isGpt = sid => String(sid || '').startsWith(TAG), byId = id => gpt.chats.has(id) ? gpt : claude;
  for (const k of Object.keys(gpt.calls)) if (k.startsWith('gpt:')) calls[k] = gpt.calls[k];
  for (const k of ['remote', 'send', 'answer', 'interrupt', 'model', 'mode', 'effort', 'flags', 'state', 'rewind', 'style', 'mcp', 'mcpset', 'stoptask'].map(x => 'chat:' + x)) calls[k] = (id, ...a) => byId(id).calls[k](id, ...a);
  for (const k of ['chat:history', 'chat:pics', 'chat:rename']) calls[k] = (sid, ...a) => (isGpt(sid) ? gpt : claude).calls[k](sid, ...a);
  calls['chat:start'] = o => (o.ai === 'gpt' || isGpt(o.resume) ? gpt : claude).calls['chat:start'](o);
  calls['chat:stop'] = id => { for (const e of all) e.stop(id); };
  calls['chat:sessions'] = async (cwd, every) => (await Promise.all(all.map(e => e.calls['chat:sessions'](cwd, every)))).flat().sort((a, b) => b.time - a.time);
  calls['chat:search'] = async (...a) => (await Promise.all(all.map(e => e.calls['chat:search'](...a)))).every(Boolean);
  return {
    calls, chats: { get size() { return claude.chats.size + gpt.chats.size; }, values: () => [...claude.chats.values(), ...gpt.chats.values()] },
    loose: grace => all.forEach(e => e.loose(grace)), live: () => all.flatMap(e => e.live()), warm: () => claude.warm(), stopAll: () => all.forEach(e => e.stopAll()),
  };
};
