// Phiên Claude dạng chat. Mỗi tab chat là một tiến trình Claude Code do Agent SDK mở,
// dùng chung đăng nhập, cài đặt và lịch sử với Claude Code trên máy (~/.claude).
const { app, ipcMain, dialog } = require('electron'), os = require('os');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const wsl = require('./wsl');
const ram = require('./ram'), machine = require('./machine');

let sdkP = null;
const sdk = () => (sdkP ||= import('@anthropic-ai/claude-agent-sdk').catch(e => { sdkP = null; throw e; }));
const chats = new Map();
const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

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

module.exports = function setupChats({ send, getWin, env, isDir, onUsage, wslTerms }) {
  const accounts = require('./accounts')({ bundledCli, env });
  async function refreshUsage(c, force) {
    if (!force && Date.now() - (c.usageAt || 0) < 20000) return;
    c.usageAt = Date.now();
    try {
      const r = await c.q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
      if (r.rate_limits) onUsage(r.rate_limits, `${c.wsl?.distro || ''}|`);
    } catch {}                                 // API thử nghiệm: thiếu thì giữ số cũ
  }
  // 'summary' tính từ lượt trả lời gần nhất, không gọi thêm API
  async function refreshContext(c) {
    try { const r = await c.q.getContextUsage({ detail: 'summary' }); if (r?.maxTokens) send('chat:ctx', c.id, { used: r.totalTokens, max: r.maxTokens }); } catch {}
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
    if (!c?.q.enableRemoteControl) return { state: 'failed', detail: 'Bản Claude Code này chưa hỗ trợ.' };
    try {
      const r = await c.q.enableRemoteControl(on, name || undefined);
      const url = (JSON.stringify(r || {}).match(/https:\/\/claude\.ai\/code\/[^"\\]*/g) || []).find(u => /session/.test(u));
      return { state: on ? 'connected' : 'off', url };
    } catch (e) { return { state: on ? 'failed' : 'off', detail: e.message }; }
  }
  ipcMain.handle('chat:remote', (_, id, on, name) => remote(chats.get(id), on, name));

  const starting = new Map();
  ipcMain.handle('chat:start', (_, o) => {
    if (!starting.has(o.id)) starting.set(o.id, begin(o).finally(() => starting.delete(o.id)));
    return starting.get(o.id);
  });
  async function begin({ id, cwd, model, mode, effort, resume, forkAt, flags }) {
    if (chats.has(id)) return { ok: true };
    let query;
    try { ({ query } = await sdk()); }
    catch { return { error: 'Thiếu thư viện Claude Agent SDK. Mở terminal ở folder nahcenter, chạy "npm install" rồi mở lại Nah Center.' }; }

    const w = wsl.parse(cwd);
    let inWsl = {};
    if (w) {
      let p = await wsl.probe(w.distro);
      if (p && !p.bin) p = await wsl.probe(w.distro, true);      // có thể vừa mới cài xong
      if (!p) return { error: `Không gọi được WSL (${w.distro}). Thử mở ${w.distro} trong terminal một lần rồi quay lại.` };
      if (!p.bin) return { error: `Chưa có Claude Code trong WSL (${w.distro}).`, install: true };
      if (!await isDir(cwd)) return { error: `Folder không còn ở đây: ${w.dir} (${w.distro})` };
      inWsl = { pathToClaudeCodeExecutable: 'claude', spawnClaudeCodeProcess: o => wsl.spawnClaude(w, p.bin, o) };
    } else if (!await isDir(cwd)) return { error: `Folder không còn ở đây: ${cwd}` };
    const c = { id, cwd, wsl: w, queue: [], wake: null, asks: new Map(), closed: false, sid: forkAt ? null : resume, err: '' };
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
      c.asks.set(rid, { resolve, input: inp, always });
      o.signal.addEventListener('abort', () => { if (c.asks.delete(rid)) { send('chat:askgone', id, rid); resolve({ behavior: 'deny', message: 'Cancelled' }); } });
      send('chat:ask', id, { rid, name, input: inp, always, toolUseID: o.toolUseID, reason: o.decisionReason, blockedPath: o.blockedPath,
        title: o.title, defaultToNo: !!o.defaultToNo, agent: !!o.agentID });
    });
    c.q = query({ prompt: input(), options: {
      cwd, resume, ...(forkAt ? { forkSession: true, resumeSessionAt: forkAt } : {}), canUseTool, includePartialMessages: true, enableFileCheckpointing: true, promptSuggestions: flags?.promptSuggestionEnabled !== false, env: { ...env(), CLAUDE_AGENT_SDK_CLIENT_APP: `nahcenter/${app.getVersion()}` },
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
          if (s) send('chat:msg', id, s);
          if (m.type === 'assistant' && !c.title && !m.parent_tool_use_id) setTimeout(refreshTitle, 1500, c);
          if (m.type === 'result') { refreshTitle(c); refreshUsage(c); refreshContext(c); }
        }
      } catch (e) { error = c.closed ? '' : (c.err.trim() || e.message); }
      for (const a of c.asks.values()) a.resolve({ behavior: 'deny', message: 'Session closed' });
      if (chats.get(id) === c) { chats.delete(id); send('chat:end', id, error); }
    })();
    try {
      const init = await Promise.race([c.q.initializationResult(), new Promise((_, no) => setTimeout(no, 60000, new Error('Claude Code không phản hồi sau 60 giây.')))]);
      c.pid = Number(init.pid) || 0;
      // luôn đặt rõ, vì Claude Code tự có chế độ mặc định riêng; không được (gói hay model chưa hỗ trợ) thì về hỏi trước
      const ask = await setMode(c, mode || 'default'), real = ask.mode || (await setMode(c, 'default')).mode || 'default';
      refreshUsage(c, true);
      if (flags) await c.q.applyFlagSettings(flags).catch(() => {});
      if (resume) refreshContext(c);
      const st = await c.q.getSettings?.().catch(() => null), ac = init.account || {};
      return { ok: true, mode: real, modeAsked: mode, modeError: ask.error, effortNow: st?.applied?.effort || '', ultraOk: st?.applied?.ultracodeAvailable, style: init.output_style, styles: init.available_output_styles || [], account: { email: ac.email, plan: ac.subscriptionType, apiKeySource: ac.apiKeySource }, models: init.models, commands: init.commands.map(({ name, description, argumentHint }) => ({ name, description, argumentHint })) };
    } catch (e) {
      stop(id);
      return { error: c.err.trim() || e.message };
    }
  }
  async function setMode(c, mode) {
    try { const r = await c.q.setPermissionMode(mode); return { mode: r?.mode || mode }; }
    catch (e) { return { mode: null, error: e.message }; }
  }
  function stop(id) {
    const c = chats.get(id); if (!c) return;
    c.closed = true; chats.delete(id); c.wake?.();
    for (const a of c.asks.values()) a.resolve({ behavior: 'deny', message: 'Session closed' });
    try { c.q.close(); } catch {}
  }

  ipcMain.handle('chat:send', (_, id, { uuid, text, images, auto }) => {
    const c = chats.get(id); if (!c) return false;
    const content = [...(images || []).map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), ...(text ? [{ type: 'text', text }] : [])];
    c.queue.push({ type: 'user', uuid, parent_tool_use_id: null, message: { role: 'user', content }, ...(auto ? { origin: { kind: 'auto-continuation' } } : {}) });
    c.wake?.();
    return true;
  });
  ipcMain.handle('chat:answer', (_, id, rid, a) => {
    const c = chats.get(id), ask = c?.asks.get(rid); if (!ask) return;
    c.asks.delete(rid);
    if (!a.allow) {
      return ask.resolve({ behavior: 'deny', interrupt: !a.message,
        message: a.message ? `The user declined this and said: ${a.message}` : 'The user does not want to proceed with this. Stop and wait for the user.' });
    }
    ask.resolve({
      behavior: 'allow', updatedInput: { ...ask.input, ...(a.answers ? { answers: a.answers } : {}) },
      updatedPermissions: a.always ? ask.always : a.mode ? [{ type: 'setMode', mode: a.mode, destination: 'session' }] : undefined,
    });
  });
  ipcMain.handle('chat:interrupt', async (_, id) => { try { await chats.get(id)?.q.interrupt(); } catch {} });
  ipcMain.handle('chat:model', async (_, id, model) => {
    try { await chats.get(id)?.q.setModel(model === 'default' ? undefined : model); return {}; } catch (e) { return { error: e.message }; }
  });
  ipcMain.handle('chat:mode', (_, id, mode) => { const c = chats.get(id); return c ? setMode(c, mode) : { mode }; });
  ipcMain.handle('chat:effort', async (_, id, effortLevel) => {
    try { await chats.get(id)?.q.applyFlagSettings({ effortLevel }); return {}; } catch (e) { return { error: e.message }; }
  });
  ipcMain.on('chat:stop', (_, id) => stop(id));
  const tell = f => async (_, id, ...a) => { const c = chats.get(id); if (!c) return { error: 'Phiên chưa chạy.' }; try { return await f(c, ...a) ?? {}; } catch (e) { return { error: e.message }; } };
  ipcMain.handle('chat:flags', tell((c, s) => c.q.applyFlagSettings(s)));
  ipcMain.handle('chat:state', tell(async c => (await c.q.getSettings()).applied));
  ipcMain.handle('chat:rewind', tell((c, uuid, dryRun) => c.q.rewindFiles(uuid, { dryRun })));
  ipcMain.handle('chat:style', tell((c, outputStyle) => c.q.updateSettings('localSettings', { outputStyle })));
  ipcMain.handle('chat:mcp', async (_, id) => { try { return (await chats.get(id).q.mcpServerStatus()).map(({ name, status, error, tools }) => ({ name, status, error, tools: (tools || []).map(x => x.name) })); } catch { return []; } });
  ipcMain.handle('chat:mcpset', tell((c, name, what) => what === 'again' ? c.q.reconnectMcpServer(name) : c.q.toggleMcpServer(name, what === 'on')));
  ipcMain.handle('save-text', async (_, cwd, name, text) => {
    const r = await dialog.showSaveDialog(getWin(), { title: 'Lưu hội thoại', defaultPath: path.join(cwd, name), filters: [{ name: 'Markdown', extensions: ['md', 'txt'] }] });
    if (r.canceled || !r.filePath) return ''; await fs.promises.writeFile(r.filePath, text); return path.basename(r.filePath);
  });
  ipcMain.handle('chat:stoptask', async (_, id, task) => { try { await chats.get(id)?.q.stopTask(task); return {}; } catch (e) { return { error: e.message }; } });
  // RAM của cả app và mọi phiên, đo một lượt cho mỗi nơi (Windows, từng WSL). at: distro của project đang mở.
  // Số của cả WSL chỉ đo khi có phiên hay terminal đang mở trong đó, vì hỏi thêm thì WSL không tự ngủ được.
  ipcMain.handle('ram:all', async (_, at) => {
    const out = {}, by = new Map(); for (const [id, c] of chats) { const d = c.wsl?.distro || ''; if (!by.has(d)) by.set(d, []); by.get(d).push([id, c.pid]); }
    for (const d of wslTerms()) if (!by.has(d)) by.set(d, []);
    const inWsl = [...by.keys()].filter(Boolean); if (!inWsl.includes(at)) at = inWsl[0] || '';      // đang xem project Windows thì vẫn đo WSL, miễn là có gì đó chạy trong đó
    let sys = null, tmp = null;
    await Promise.all([...by].map(async ([d, list]) => {
      const [got, t] = await Promise.all([ram.measureAll(d, list.map(x => x[1])).catch(() => new Map()), d && d === at ? ram.tmpOf(d).catch(() => null) : null]);
      for (const [id, pid] of list) out[id] = got.get(pid) || null; if (d && d === at) { sys = got.sys || null; tmp = t && { ...t, dir: wsl.toUnc(d, '/tmp') }; }
    }));
    const win = process.platform === 'win32', more = [...ram.helpers(), ...machine.helpers()], ws = win ? await ram.privateWs([process.execPath, ...more.map(x => x.exe)].map(f => path.basename(f))) : null;
    const pss = async pid => +(/^Pss:\s+(\d+)/m.exec(await fs.promises.readFile(`/proc/${pid}/smaps_rollup`, 'utf8').catch(() => '')) || [0, 0])[1];
    const mine = await Promise.all([...app.getAppMetrics().map(m => win ? ws.get(m.pid) ?? Math.min(m.memory.privateBytes, m.memory.workingSetSize) : pss(m.pid)), ...more.map(x => win ? ws.get(x.pid) || 0 : pss(x.pid))]);
    return { app: mine.reduce((a, b) => a + b, 0) / 1024, machine: os.totalmem() / 1048576, left: os.freemem() / 1048576, chats: out, at, sys, tmp };
  });
  ipcMain.handle('chat:ram', async (_, id) => { const c = chats.get(id); return c ? ram.measure(c.wsl?.distro, c.pid) : null; });

  // ---------- lịch sử ----------
  ipcMain.handle('chat:sessions', async (_, cwd, all) => {
    try {
      const w = wsl.parse(cwd);
      if (w) return await wsl.listSessions(w, all);
      const { listSessions } = await sdk();
      const l = await listSessions({ dir: cwd, limit: all ? undefined : 60, includeWorktrees: false });
      return l.filter(s => !s.archived).map(s => ({ sid: s.sessionId, title: s.customTitle || s.summary, time: s.lastModified }));
    } catch { return []; }
  });
  // từng trang 400 mục tính từ cuối; before: uuid của mục cũ nhất đang hiện
  const asked = m => m.type === 'user' && !(Array.isArray(m.message?.content) && m.message.content.some(b => b.type === 'tool_result'));
  // Ảnh Claude tự đọc nằm nguyên trong file phiên (mỗi ảnh có khi vài MB) mà hội thoại chỉ ghi "[ảnh]", nên không chuyển sang giao diện
  const light = m => Array.isArray(m?.content) ? { ...m, content: m.content.map(b => b.type === 'tool_result' && Array.isArray(b.content) ? { ...b, content: b.content.map(x => x.type === 'image' ? { type: 'image' } : x) } : b) } : m;
  ipcMain.handle('chat:history', async (_, sid, cwd, full, before) => {
    try {
      const { getSessionMessages } = await sdk();
      const w = wsl.parse(cwd);
      const all = (await getSessionMessages(sid, w ? { sessionStore: await wsl.store(w) } : { dir: cwd })).filter(m => !m.parent_tool_use_id);
      const end = before ? all.findIndex(m => m.uuid === before) : all.length; if (end < 0) return { error: 'Không tìm thấy chỗ nối.', messages: [] };
      let from = full ? 0 : Math.max(0, end - 400);
      for (let i = from; i > Math.max(0, from - 200); i--) if (asked(all[i])) { from = i; break; }      // cắt ở một tin bạn nhắn, để không lệnh nào lìa khỏi kết quả của nó
      return { cut: from, messages: all.slice(from, end).map(({ type, uuid, message, origin, is_meta }) => ({ type, uuid, message: light(message), origin, is_meta })) };
    } catch (e) { return { error: e.message, messages: [] }; }
  });
  ipcMain.handle('chat:pics', async (_, sid, cwd, id) => {
    try {
      const { getSessionMessages } = await sdk(), w = wsl.parse(cwd), out = [];
      for (const m of await getSessionMessages(sid, w ? { sessionStore: await wsl.store(w, true) } : { dir: cwd })) for (const b of Array.isArray(m.message?.content) ? m.message.content : [])
        if (b.type === 'tool_result' && b.tool_use_id === id) for (const x of Array.isArray(b.content) ? b.content : []) if (x.type === 'image' && x.source?.type === 'base64') out.push({ type: x.source.media_type, data: x.source.data });
      return out;
    } catch { return []; }
  });
  ipcMain.handle('chat:rename', async (_, sid, title, cwd) => {
    const w = wsl.parse(cwd);
    if (w) return wsl.rename(w, sid, title).catch(() => {});
    try { const { renameSession } = await sdk(); await renameSession(sid, title, { dir: cwd }); } catch {}
  });

  // ---------- file: nhắc bằng @ và đính kèm ----------
  const lists = new Map();
  function walk(root) {
    const out = [], skip = new Set(['node_modules', '.git', 'dist', 'build', '.venv', 'venv', '__pycache__', '.next', 'target']);
    const go = (dir, d) => {
      let es; try { es = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
      for (const e of es) {
        if (out.length > 20000) return;
        const p = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) { if (d < 7 && !skip.has(e.name)) go(p, d + 1); } else out.push(p);
      }
    };
    go('', 0); return out;
  }
  function filesOf(cwd) {
    const old = lists.get(cwd);
    if (old && Date.now() - old.at < 15000) return old.p;
    const w = wsl.parse(cwd);
    const p = w ? wsl.git(w, ['ls-files', '-co', '--exclude-standard']).then(o => o ? o.split('\n').filter(Boolean) : walk(cwd)) : new Promise(ok => execFile('git', ['ls-files', '-co', '--exclude-standard'], { cwd, maxBuffer: 32e6, windowsHide: true, timeout: 5000 },
      (e, out) => ok(e || !out ? walk(cwd) : out.split('\n').filter(Boolean))));
    lists.set(cwd, { at: Date.now(), p });
    return p;
  }
  ipcMain.handle('chat:files', async (_, cwd, q) => {
    if (!await isDir(cwd)) return [];
    q = q.toLowerCase();
    const score = f => { const l = f.toLowerCase(), b = l.slice(l.lastIndexOf('/') + 1); return b.startsWith(q) ? 0 : b.includes(q) ? 1 : l.includes(q) ? 2 : 9; };
    return (await filesOf(cwd)).map(f => [score(f), f]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 10).map(x => x[1]);
  });
  function attach(files, cwd) {
    const w = wsl.parse(cwd);
    return files.map(real => {
      const f = real, seen = w ? wsl.inside(real, w.distro) : real;
      const type = IMG[path.extname(f).toLowerCase()];
      try { if (type && fs.statSync(f).size < 20e6) return { path: seen, name: path.basename(f), type, data: fs.readFileSync(f).toString('base64') }; } catch {}
      return { path: seen, name: path.basename(f) };
    });
  }
  ipcMain.handle('chat:attach', (_, files, cwd) => attach(files, cwd));
  ipcMain.handle('chat:pickfiles', async (_, cwd) => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Đính kèm file', buttonLabel: 'Đính kèm', defaultPath: cwd, properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : attach(r.filePaths, cwd);
  });
  // tìm theo tên khi đường dẫn không khớp; file ảnh sinh ra thường bị .gitignore nên phải quét cả thư mục
  async function findFile(cwd, file, base) {
    const pick = l => l.find(f => f.endsWith('/' + file) || f === file) || l.find(f => f === base || f.endsWith('/' + base));
    const hit = pick(await filesOf(cwd)); if (hit) return hit;
    const w = wsl.parse(cwd); if (!w) return pick(walk(cwd));
    return pick((await wsl.find(w, base)).split('\n').map(f => f.replace(/^\.\//, '')).filter(Boolean));
  }
  // tên trần mà git bỏ qua (ảnh, video sinh ra): quét folder một lượt cho cả nhóm
  async function findNames(cwd, names) {
    const w = wsl.parse(cwd), all = w ? (await wsl.find(w, ...names.slice(0, 20))).split('\n') : walk(cwd);
    return new Set(all.map(f => f.slice(f.lastIndexOf('/') + 1).trim()).filter(f => names.includes(f)));
  }
  require('./guides')({ ipcMain, filesOf });
  ipcMain.handle('acct:status', (_, place) => accounts.status(place));
  return { accounts, findFile, filesOf, findNames, stopAll: () => { ram.stop(); machine.watch(false); for (const id of [...chats.keys()]) stop(id); }, bundledCli };
};
