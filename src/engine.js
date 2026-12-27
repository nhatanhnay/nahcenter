// Phần chạy Claude: mỗi phiên là một tiến trình Claude Code do Agent SDK mở, dùng chung đăng nhập, cài đặt và lịch sử với Claude Code trên máy (~/.claude).
// File này không dùng gì của Electron, vì nó thường chạy trong tiến trình nền riêng (host.js) để phiên sống tiếp khi app đã tắt.
const { T } = require('./i18n');
const path = require('path');
const fs = require('fs');
const wsl = require('./wsl');
const { light, page, blank, keeper } = require('./live');
const isDir = p => fs.promises.stat(p).then(s => s.isDirectory(), () => false);

let sdkP = null;
const sdk = () => (sdkP ||= import('@anthropic-ai/claude-agent-sdk').catch(e => { sdkP = null; throw e; }));
const chats = new Map();
function bundledCli() {
  const dir = path.join(__dirname, '..', 'node_modules', '@anthropic-ai', `claude-agent-sdk-${process.platform}-${process.arch}`);
  const f = path.join(dir, process.platform === 'win32' ? 'claude.exe' : 'claude');
  return fs.existsSync(f) ? f : null;
}

// chỉ gửi sang giao diện những gì nó vẽ; bỏ nội dung file gốc và các gói tin nội bộ
const SYS = new Set(['bridge_state', 'init', 'status', 'compact_boundary', 'local_command_output', 'informational', 'api_retry', 'task_started', 'task_progress', 'task_updated', 'task_notification', 'background_tasks_changed']);
function slim(m) {
  if (m.type === 'system') { if (!SYS.has(m.subtype)) return null; const { prompt, ...rest } = m; return rest; }
  if (!['system', 'assistant', 'user', 'stream_event', 'result', 'conversation_reset', 'command_lifecycle', 'prompt_suggestion', 'rate_limit_event'].includes(m.type)) return null;
  if (m.type === 'stream_event' && m.parent_tool_use_id) return null;
  if (m.type === 'user' && m.tool_use_result && typeof m.tool_use_result === 'object') {
    const { status, totalTokens, totalDurationMs, totalToolUseCount, resolvedModel, backgroundTaskId, structuredPatch, type, numLines, totalLines, stdout, stderr, interrupted, file, filenames, numFiles } = m.tool_use_result;
    return { ...m, tool_use_result: { status, totalTokens, totalDurationMs, totalToolUseCount, resolvedModel, backgroundTaskId, structuredPatch, type, numLines: numLines ?? file?.numLines, totalLines, stdout, stderr, interrupted, numFiles: numFiles ?? filenames?.length } };
  }
  return m;
}

module.exports = function engine({ send, env, version, onUsage, onIdle = () => {}, onStop = () => {}, helpers }) {
  const calls = {}, handle = (name, fn) => { calls[name] = fn; };

  const { busy, begun, track, settle, loose, live, old, adopt } = keeper({ chats, stop, onIdle });
  const placeOf = c => c.wsl?.distro || '';
  async function refreshUsage(c, gap = 20000) {
    clearTimeout(c.usageLate); const left = gap - (Date.now() - (c.usageAt || 0)); if (left > 0) { c.usageLate = setTimeout(refreshUsage, left, c, 0); return; }      // vừa hỏi xong: để lát nữa, không bỏ luôn
    if (c.closed || !chats.has(c.id)) return; c.usageAt = Date.now();
    try {
      const r = await c.q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
      if (r.rate_limits) onUsage(r.rate_limits, `${placeOf(c)}|`);
    } catch {}                                 // API thử nghiệm: thiếu thì giữ số cũ
  }
  // Câu trả lời nào của Anthropic cũng kèm mức đã dùng, kể cả của agent phụ. Claude Code chuyển lại ngay khi số đổi, nên thanh usage chạy theo lúc đang làm mà không phải hỏi thêm.
  // Bản Claude Code cũ không kèm số thì hỏi riêng, thưa hơn.
  function usageNow(c, w) {
    const one = x => typeof x?.utilization === 'number' ? { utilization: Math.round(x.utilization * 1000) / 10, resets_at: x.resetsAt ? new Date(x.resetsAt * 1000).toISOString() : null } : undefined, five = one(w?.five_hour), week = one(w?.seven_day);
    if (five || week) onUsage({ five_hour: five, seven_day: week }, `${placeOf(c)}|`, true); else refreshUsage(c, 60000);
  }
  // cửa sổ vừa được mở lại: có khi vừa dùng Claude ở web hay máy khác, hỏi một phiên đang mở ở nơi đó
  handle('chat:usage', async place => { const all = [...chats.values()].filter(c => c.init && !c.closed && placeOf(c) === place); if (all.length && all.every(c => Date.now() - (c.usageAt || 0) > 60000)) await refreshUsage(all[0], 0); });
  // 'summary' tính từ lượt trả lời gần nhất, không gọi thêm API
  async function refreshContext(c) {
    try { const r = await c.q.getContextUsage({ detail: 'summary' }); if (r?.maxTokens) send('chat:ctx', c.id, c.ctx = { used: r.totalTokens, max: r.maxTokens }); } catch {}
  }
  async function refreshTitle(c) {
    if (!c.sid) return;
    try {
      const { getSessionInfo } = await sdk();
      const title = c.wsl ? await wsl.titleOf(c.wsl, c.sid) : (await getSessionInfo(c.sid, { dir: c.cwd }))?.customTitle;
      if (title && title !== c.title) { c.title = title; send('chat:title', c.id, c.title); }
    } catch {}
  }

  // Remote Control: phiên hiện trong claude.ai/code và app Claude trên điện thoại.
  // SDK có hàm này nhưng chưa ghi trong tài liệu, nên lỗi ở đây không được làm hỏng phiên.
  async function remote(c, on, name) {
    if (!c?.q.enableRemoteControl) return { state: 'failed', detail: T('Bản Claude Code này chưa hỗ trợ.') };
    try {
      const r = await c.q.enableRemoteControl(on, name || undefined);
      const url = (JSON.stringify(r || {}).match(/https:\/\/claude\.ai\/code\/[^"\\]*/g) || []).find(u => /session/.test(u));
      return { state: on ? 'connected' : 'off', url };
    } catch (e) { return { state: on ? 'failed' : 'off', detail: e.message }; }
  }
  handle('chat:remote', async (id, on, name) => { const c = chats.get(id), r = await remote(c, on, name); if (c) c.rc = r; return r; });

  const starting = new Map();
  handle('chat:start', (o) => {
    if (!starting.has(o.id)) starting.set(o.id, begin(o).finally(() => starting.delete(o.id)));
    return starting.get(o.id);
  });
  async function begin({ id, cwd, model, mode, effort, resume, forkAt, flags }) {
    if (chats.has(id)) return { ok: true };
    const was = !forkAt && old(resume); if (was) return adopt(was, id);
    let query;
    try { ({ query } = await sdk()); }
    catch { return { error: T('Thiếu thư viện Claude Agent SDK. Mở terminal ở folder nahcenter, chạy "npm install" rồi mở lại Nah Center.') }; }

    const w = wsl.parse(cwd);
    let inWsl = {};
    if (w) {
      let p = await wsl.probe(w.distro);
      if (p && !p.bin) p = await wsl.probe(w.distro, true);      // có thể vừa mới cài xong
      if (!p) return { error: T`Không gọi được WSL (${w.distro}). Thử mở ${w.distro} trong terminal một lần rồi quay lại.` };
      if (!p.bin) return { error: T`Chưa có Claude Code trong WSL (${w.distro}).`, install: true };
      if (!await isDir(cwd)) return { error: T`Folder không còn ở đây: ${w.dir} (${w.distro})` };
      inWsl = { pathToClaudeCodeExecutable: 'claude', spawnClaudeCodeProcess: o => wsl.spawnClaude(w, p.bin, o) };
    } else if (!await isDir(cwd)) return { error: T`Folder không còn ở đây: ${cwd}` };
    const c = { ...blank(), id, cwd, wsl: w, queue: [], wake: null, sid: forkAt ? null : resume, ultra: flags?.ultracode };
    async function* input() {
      while (!c.closed) {
        while (c.queue.length) yield c.queue.shift();
        await new Promise(r => { c.wake = r; });
      }
    }
    const canUseTool = (name, inp, o) => new Promise(resolve => {
      const rid = o.requestId || o.toolUseID;
      const all = o.suppressAlwaysAllowRule ? [] : (o.suggestions || []);
      // có quy tắc cụ thể thì "không hỏi lại" chỉ áp dụng quy tắc đó, không kèm đổi chế độ quyền
      const always = all.some(s => s.type === 'addRules') ? all.filter(s => s.type !== 'setMode') : all;
      const show = { rid, name, input: inp, always, toolUseID: o.toolUseID, reason: o.decisionReason, blockedPath: o.blockedPath, title: o.title, defaultToNo: !!o.defaultToNo, agent: !!o.agentID };
      c.asks.set(rid, { resolve, input: inp, always, show });
      o.signal.addEventListener('abort', () => { if (c.asks.delete(rid)) { settle(c); send('chat:askgone', c.id, rid); resolve({ behavior: 'deny', message: 'Cancelled' }); } });
      send('chat:ask', c.id, show);
    });
    // giao.js: công cụ để Claude giao việc cho ChatGPT. Hỏi WSL có khi lâu, nên quá một chút thì mở phiên trước, công cụ thêm vào sau
    const kit = Promise.resolve(helpers?.(c)).catch(() => null), mcpServers = await Promise.race([kit, new Promise(r => setTimeout(r, 150))]); c.helped = Object.keys(mcpServers || {}).join();
    c.q = query({ prompt: input(), options: { ...(mcpServers ? { mcpServers } : {}), allowedTools: ['chatgpt', 'gemini'].flatMap(k => [`mcp__${k}__list`, `mcp__${k}__check`]),
      cwd, resume, ...(forkAt ? { forkSession: true, resumeSessionAt: forkAt } : {}), canUseTool, includePartialMessages: true, enableFileCheckpointing: true, promptSuggestions: flags?.promptSuggestionEnabled !== false, env: { ...env(), CLAUDE_AGENT_SDK_CLIENT_APP: `nahcenter/${version}` },
      ...(model && model !== 'default' ? { model } : {}), ...(effort ? { effort } : {}),
      ...inWsl, systemPrompt: { type: 'preset', preset: 'claude_code' }, tools: { type: 'preset', preset: 'claude_code' },
      stderr: d => { c.err = (c.err + String(d).replace(/\0/g, '')).slice(-1500); },
    } });
    chats.set(id, c);
    (async () => {
      let error = '';
      try {
        for await (const m of c.q) {
          if (m.session_id && m.type !== 'conversation_reset') c.sid = m.session_id;
          const s = slim(m);
          if (s) { track(c, s); send('chat:msg', c.id, s); settle(c); }
          if (m.type === 'rate_limit_event') usageNow(c, m.rate_limit_info?.unifiedWindows);
          if (m.type === 'assistant' && !c.title && !m.parent_tool_use_id) setTimeout(refreshTitle, 1500, c);
          if (m.type === 'result') { refreshTitle(c); refreshUsage(c); refreshContext(c); }
        }
      } catch (e) { error = c.closed ? '' : (c.err.trim() || e.message); }
      for (const a of c.asks.values()) a.resolve({ behavior: 'deny', message: 'Session closed' });
      if (chats.get(c.id) === c) { clearTimeout(c.off); chats.delete(c.id); if (c.away) onIdle({ sid: c.sid, cwd: c.cwd, at: Date.now(), bad: true, text: error }); send('chat:end', c.id, error); }
    })();
    try {
      const init = await Promise.race([c.q.initializationResult(), new Promise((_, no) => setTimeout(no, 60000, new Error(T('Claude Code không phản hồi sau 60 giây.'))))]);
      c.pid = Number(init.pid) || 0;
      // luôn đặt rõ, vì Claude Code tự có chế độ mặc định riêng; không được (gói hay model chưa hỗ trợ) thì về hỏi trước
      const ask = await setMode(c, mode || 'default'), real = ask.mode || (await setMode(c, 'default')).mode || 'default';
      refreshUsage(c, 0);
      if (flags) await c.q.applyFlagSettings(flags).catch(() => {});
      if (resume) refreshContext(c);
      const st = await c.q.getSettings?.().catch(() => null), ac = init.account || {};
      c.mode = real; settle(c); kit.then(s => help(c, s));
      return c.init = { ok: true, mode: real, modeAsked: mode, modeError: ask.error, effortNow: st?.applied?.effort || '', ultraOk: st?.applied?.ultracodeAvailable, style: init.output_style, styles: init.available_output_styles || [], account: { email: ac.email, plan: ac.subscriptionType, apiKeySource: ac.apiKeySource }, models: init.models, commands: init.commands.map(({ name, description, argumentHint }) => ({ name, description, argumentHint })) };
    } catch (e) {
      stop(c.id);
      return { error: c.err.trim() || e.message };
    }
  }
  async function help(c, s) { const k = Object.keys(s || {}).join(), was = c.helped; if (!k || k === was || c.closed) return; c.helped = k; await c.q.setMcpServers(s).catch(() => { c.helped = was; }); }
  async function setMode(c, mode) {
    try { const r = await c.q.setPermissionMode(mode); c.mode = r?.mode || mode; return { mode: c.mode }; }
    catch (e) { return { mode: null, error: e.message }; }
  }
  function stop(id) {
    const c = chats.get(id); if (!c) return;
    c.closed = true; clearTimeout(c.off); chats.delete(id); c.wake?.();
    for (const a of c.asks.values()) a.resolve({ behavior: 'deny', message: 'Session closed' });
    try { c.q.close(); } catch {} onStop();
  }

  handle('chat:send', (id, { uuid, text, images, auto }) => {
    const c = chats.get(id); if (!c) return false;
    const content = [...(images || []).map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), ...(text ? [{ type: 'text', text }] : [])];
    c.queue.push({ type: 'user', uuid, parent_tool_use_id: null, message: { role: 'user', content }, ...(auto ? { origin: { kind: 'auto-continuation' } } : {}) });
    if (c.turn) c.queued.add(uuid); else c.tail = []; begun(c);
    c.tail.push({ type: 'user', uuid, parent_tool_use_id: null, message: { role: 'user', content }, ...(auto ? { origin: { kind: 'auto-continuation' } } : {}) });      // đĩa chưa kịp ghi thì lấy ở đây
    c.wake?.();
    return true;
  });
  // app đưa một tin vào phiên, không phải bạn gõ: hiện thành một dòng báo cáo, Claude đọc rồi làm tiếp
  function inform(c, text, origin) {
    const m = { type: 'user', uuid: require('crypto').randomUUID(), parent_tool_use_id: null, origin, message: { role: 'user', content: [{ type: 'text', text }] } }; if (chats.get(c.id) !== c) return false;
    if (!c.turn) c.tail = []; begun(c); c.queue.push(m); c.tail.push(m); send('chat:msg', c.id, m); c.wake?.(); return true;
  }
  handle('chat:answer', (id, rid, a) => {
    const c = chats.get(id), ask = c?.asks.get(rid); if (!ask) return;
    c.asks.delete(rid); setTimeout(settle, 0, c);
    if (!a.allow) {
      return ask.resolve({ behavior: 'deny', interrupt: !a.message,
        message: a.message ? `The user declined this and said: ${a.message}` : 'The user does not want to proceed with this. Stop and wait for the user.' });
    }
    ask.resolve({
      behavior: 'allow', updatedInput: { ...ask.input, ...(a.answers ? { answers: a.answers } : {}) },
      updatedPermissions: a.always ? ask.always : a.mode ? [{ type: 'setMode', mode: a.mode, destination: 'session' }] : undefined,
    });
  });
  handle('chat:interrupt', async (id) => { try { await chats.get(id)?.q.interrupt(); } catch {} });
  handle('chat:model', async (id, model) => {
    try { await chats.get(id)?.q.setModel(model === 'default' ? undefined : model); return {}; } catch (e) { return { error: e.message }; }
  });
  handle('chat:mode', (id, mode) => { const c = chats.get(id); return c ? setMode(c, mode) : { mode }; });
  handle('chat:effort', async (id, effortLevel) => {
    try { await chats.get(id)?.q.applyFlagSettings({ effortLevel }); return {}; } catch (e) { return { error: e.message }; }
  });
  handle('chat:stop', (id) => stop(id));
  const tell = f => async (id, ...a) => { const c = chats.get(id); if (!c) return { error: T('Phiên chưa chạy.') }; try { return await f(c, ...a) ?? {}; } catch (e) { return { error: e.message }; } };
  handle('chat:flags', tell((c, s) => { if ('ultracode' in s) c.ultra = s.ultracode; return c.q.applyFlagSettings(s); }));
  handle('chat:state', tell(async c => (await c.q.getSettings()).applied));
  handle('chat:rewind', tell((c, uuid, dryRun) => c.q.rewindFiles(uuid, { dryRun })));
  handle('chat:style', tell((c, outputStyle) => c.q.updateSettings('localSettings', { outputStyle })));
  handle('chat:mcp', async id => { try { return (await chats.get(id).q.mcpServerStatus()).map(({ name, status, error, tools }) => ({ name, status, error, tools: (tools || []).map(x => x.name) })); } catch { return []; } });
  handle('chat:mcpset', tell((c, name, what) => what === 'again' ? c.q.reconnectMcpServer(name) : c.q.toggleMcpServer(name, what === 'on')));
  handle('chat:stoptask', async (id, task) => { try { await chats.get(id)?.q.stopTask(task); return {}; } catch (e) { return { error: e.message }; } });
  // ---------- lịch sử ----------
  handle('chat:sessions', async (cwd, all) => {
    try {
      const w = wsl.parse(cwd);
      if (w) return await wsl.listSessions(w, all);
      const { listSessions } = await sdk();
      const l = await listSessions({ dir: cwd, limit: all ? undefined : 60, includeWorktrees: false });
      return l.filter(s => !s.archived).map(s => ({ sid: s.sessionId, title: s.customTitle || s.summary, time: s.lastModified }));
    } catch { return []; }
  });
  handle('chat:history', async (sid, cwd, full, before) => {
    try {
      const { getSessionMessages } = await sdk();
      const w = wsl.parse(cwd);
      const all = (await getSessionMessages(sid, w ? { sessionStore: await wsl.store(w) } : { dir: cwd })).filter(m => !m.parent_tool_use_id);
      const p = page(all, full, before); if (!p) return { error: T('Không tìm thấy chỗ nối.'), messages: [] };
      return { cut: p.cut, messages: p.messages.map(({ type, uuid, message, origin, is_meta }) => ({ type, uuid, message: light(message), origin, is_meta })) };
    } catch (e) { return { error: e.message, messages: [] }; }
  });
  // tìm trong nội dung: gửi dần từng phiên khớp; gõ tiếp thì lượt cũ dừng
  let asking = 0;
  handle('chat:search', async (cwd, q, key) => { const me = ++asking; if (!q) return true; try { await require('./search').run(cwd, q, r => { if (me === asking) send('chat:found', key, r); }, () => me !== asking); } catch {} return me === asking; });
  handle('chat:pics', async (sid, cwd, id) => {
    try {
      const { getSessionMessages } = await sdk(), w = wsl.parse(cwd), out = [];
      for (const m of await getSessionMessages(sid, w ? { sessionStore: await wsl.store(w, true) } : { dir: cwd })) for (const b of Array.isArray(m.message?.content) ? m.message.content : [])
        if (b.type === 'tool_result' && b.tool_use_id === id) for (const x of Array.isArray(b.content) ? b.content : []) if (x.type === 'image' && x.source?.type === 'base64') out.push({ type: x.source.media_type, data: x.source.data });
      return out;
    } catch { return []; }
  });
  handle('chat:rename', async (sid, title, cwd) => {
    const w = wsl.parse(cwd);
    if (w) return wsl.rename(w, sid, title).catch(() => {});
    try { const { renameSession } = await sdk(); await renameSession(sid, title, { dir: cwd }); } catch {}
  });

  return { calls, chats, stop, busy, loose, live, inform, help, settle, sdk, warm: () => sdk().catch(() => {}), stopAll: () => { for (const id of [...chats.keys()]) stop(id); } };
};
module.exports.bundledCli = bundledCli;
