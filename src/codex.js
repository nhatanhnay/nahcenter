// Phần chạy ChatGPT: mỗi phiên là một tiến trình "codex app-server" của OpenAI, dùng gói ChatGPT bạn đang có, chung đăng nhập và lịch sử với lệnh codex (~/.codex).
// Mở ra đúng những lệnh như engine.js của Claude, nên giao diện, tiến trình nền và đo RAM dùng chung được. App không đọc và không giữ mã đăng nhập.
const { T } = require('./i18n');
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const wsl = require('./wsl'), M = require('./codex-msg'), { light, page, blank, keeper } = require('./live');
const isDir = p => fs.promises.stat(p).then(s => s.isDirectory(), () => false);
const TAG = 'gpt-', sidOf = id => id && TAG + id, idOf = sid => String(sid || '').slice(TAG.length);      // mã phiên ChatGPT trong app luôn bắt đầu bằng gpt-
// bốn chế độ của app ứng với vùng an toàn và người duyệt của Codex
const MODE = { default: { write: false }, acceptEdits: { write: true }, plan: { write: false, plan: true }, auto: { write: true, auto: true } };
const READ = { type: 'readOnly', networkAccess: false }, WRITE = { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
const QUIET = ['thread/started', 'thread/settings/updated', 'thread/readState/changed', 'turn/diff/updated', 'item/commandExecution/outputDelta', 'item/fileChange/outputDelta', 'item/reasoning/textDelta', 'rawResponseItem/completed', 'mcpServer/startupStatus/updated', 'skills/changed', 'remoteControl/status/changed', 'app/list/updated', 'deprecationNotice', 'guardianWarning'];      // guardianWarning: nhắc lại mỗi lần tự duyệt; bị chặn thì lý do đã nằm ngay ở bước đó
const GO_PLAN = 'The user approved the plan. Implement it now.';

module.exports = function codex({ send, env, version, data, onUsage, onIdle = () => {}, onStop = () => {} }) {
  const bin = require('./codex-bin')(data), chats = new Map(), calls = {}, handle = (name, fn) => { calls[name] = fn; };
  const { busy, begun, track, settle, loose, live, old, adopt } = keeper({ chats, stop, onIdle });
  const emit = (c, m) => { track(c, m); send('chat:msg', c.id, m); settle(c); };

  // ---------- nói chuyện với app-server: mỗi dòng một JSON ----------
  // Codex trên Windows cần chọn một kiểu vùng an toàn. Bạn chưa chọn gì thì dùng kiểu không đòi quyền quản trị, chỉ cho phiên trong app.
  // Project chỉ có CLAUDE.md mà không có AGENTS.md thì cho Codex đọc CLAUDE.md, để hai bên theo cùng một hướng dẫn.
  // Những gì bạn đã tự đặt trong ~/.codex/config.toml thì giữ nguyên.
  async function extra(w) {
    const home = w ? (await wsl.probe(w.distro))?.home : os.homedir(), file = w ? home && wsl.toUnc(w.distro, home + '/.codex/config.toml') : path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'config.toml'), own = file ? await fs.promises.readFile(file, 'utf8').catch(() => '') : '';
    return [...(!w && process.platform === 'win32' && !/^\s*\[windows\][^[]*^\s*sandbox\s*=/m.test(own) ? ['-c', 'windows.sandbox="unelevated"'] : []), ...(/^\s*project_doc_fallback_filenames\s*=/m.test(own) ? [] : ['-c', 'project_doc_fallback_filenames=["CLAUDE.md"]'])];
  }
  function open(exe, w, on, end, more = []) {
    const args = [...more, 'app-server'];
    const p = w ? wsl.talk(w, exe, args) : spawn(exe, args, { env: env(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }), wait = new Map(); let n = 0, buf = '', err = '', dead = false;
    const put = o => { if (!dead) p.stdin.write(JSON.stringify(o) + '\n'); };
    const r = { pid: w ? 0 : p.pid, err: () => err.trim(), put,
      call: (method, params, ms = 60000) => new Promise((yes, no) => { if (dead) return no(new Error(T('Codex đã tắt.'))); const id = ++n, t = setTimeout(() => { wait.delete(id); no(new Error(T('Codex không phản hồi.'))); }, ms); wait.set(id, { yes, no, t }); put({ id, method, ...(params === undefined ? {} : { params }) }); }),
      // đóng đầu vào thì Codex tự dừng các lệnh của nó rồi thoát; cứng đầu thì tắt hẳn
      close: () => { try { p.stdin.end(); } catch {} const t = setTimeout(() => { try { p.kill(); } catch {} }, 2500); p.once('exit', () => clearTimeout(t)); } };
    p.stdin.on('error', () => {}); p.stdout.setEncoding('utf8'); p.stderr.on('data', d => { err = (err + String(d).replace(/\0/g, '').replace(/\x1b\[[\d;]*m/g, '')).slice(-1500); });
    p.stdout.on('data', d => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch { continue; }
      if (m.pid && !m.method && m.id === undefined) { r.pid = m.pid; continue; }
      if (m.method) { try { on(m.method, m.params || {}, m.id); } catch (e) { console.error('codex:', m.method, e.stack); } continue; }
      const x = wait.get(m.id); if (!x) continue; wait.delete(m.id); clearTimeout(x.t); m.error ? x.no(Object.assign(new Error(m.error.message), { code: m.error.code })) : x.yes(m.result); } });
    const gone = why => { if (dead) return; dead = true; for (const x of wait.values()) { clearTimeout(x.t); x.no(new Error(err.trim() || why)); } wait.clear(); end?.(err.trim() || why); };
    p.on('error', e => gone(e.message)); p.on('exit', () => setTimeout(gone, 30, T('Codex đã tắt.')));
    r.ready = r.call('initialize', { clientInfo: { name: 'nah_center', title: 'Nah Center', version: version || '0' }, capabilities: { experimentalApi: true, optOutNotificationMethods: QUIET } }).then(x => { put({ method: 'initialized' }); return x; });
    r.ready.catch(() => {}); return r;
  }
  // tiến trình phụ mỗi nơi một cái cho việc lặt vặt: đọc lịch sử, đăng nhập, danh sách model. Một phút không ai hỏi thì tắt.
  const aides = new Map();
  async function aide(distro = '', again) {
    let a = aides.get(distro);
    if (!a) {
      const exe = await bin.find(distro, again); if (!exe) return null; if (aides.has(distro)) return aide(distro);
      a = { rpc: open(exe, distro ? { distro, dir: '/' } : null, (method, p, id) => { if (id !== undefined) return a.rpc.put({ id, error: { code: -32601, message: 'unsupported' } }); a.on?.(method, p); }, () => { clearTimeout(a.off); if (aides.get(distro) === a) aides.delete(distro); a.on?.('gone', {}); }) }; aides.set(distro, a);
    }
    clearTimeout(a.off); a.off = setTimeout(() => { if (a.on) return aide(distro); aides.delete(distro); a.rpc.close(); }, 60000); await a.rpc.ready; return a;
  }
  const place = cwd => { const w = wsl.parse(cwd); return { w, distro: w?.distro || '', dir: w ? w.dir : path.resolve(cwd) }; };

  // ---------- tài khoản, model, limit ----------
  async function account(rpc) {
    const r = await rpc.call('account/read', { refreshToken: false }), a = r.account;
    return { on: !!a || !r.requiresOpenaiAuth, email: a?.email || '', plan: a?.planType && a.planType !== 'unknown' ? a.planType : '', key: !!a && a.type !== 'chatgpt' };
  }
  // đúng dạng danh sách model của Claude, để menu và thanh effort dùng chung
  async function models(rpc) {
    const r = await rpc.call('model/list', { limit: 100 }), row = m => ({ value: m.id, displayName: m.displayName || m.id, description: m.description, resolvedModel: m.id, supportedEffortLevels: (m.supportedReasoningEfforts || []).map(e => e.reasoningEffort), effort: m.defaultReasoningEffort });
    const list = (r.data || []).filter(m => !m.hidden), own = list.find(m => m.isDefault) || list[0]; return own ? [{ ...row(own), value: 'default' }, ...list.map(row)] : [];
  }
  const one = w => w && typeof w.usedPercent === 'number' ? { pct: w.usedPercent, reset: w.resetsAt || 0, mins: w.windowDurationMins || 0, at: Date.now() } : undefined;
  function usage(s, distro) { const five = one(s?.primary), week = one(s?.secondary); if (five || week) onUsage({ five, week }, `gpt:${distro}|`); return s; }
  const limits = async (rpc, distro) => usage((await rpc.call('account/rateLimits/read', {})).rateLimits, distro);
  handle('gpt:status', async distro => {
    const a = await aide(distro, true).catch(e => ({ error: e.message })); if (!a) return { have: false, size: sizeOf(distro) }; if (a.error) return { have: true, error: a.error };
    try { const who = await account(a.rpc); if (who.on) limits(a.rpc, distro).catch(() => {}); return { have: true, ...who, models: await models(a.rpc).catch(() => []) }; } catch (e) { return { have: true, error: e.message }; }
  });
  const sizeOf = distro => { const [get, disk] = require('./codex-bin').SIZE[distro ? 'linux' : process.platform] || [0, 0]; return { get, disk }; };
  // Đăng nhập do Codex làm: nó đưa ra trang của OpenAI để bạn đăng nhập bằng trình duyệt, xong thì tự nhận. code: dùng mã, khi trình duyệt không quay lại được máy này.
  handle('gpt:login', async (distro, code) => {
    const a = await aide(distro); if (!a) return { error: T('Chưa có Codex.') };
    try {
      if (a.login) await a.rpc.call('account/login/cancel', { loginId: a.login }).catch(() => {});
      const r = await a.rpc.call('account/login/start', { type: code ? 'chatgptDeviceCode' : 'chatgpt' }), id = a.login = r.loginId, over = o => { if (a.login !== id) return; a.login = ''; a.on = null; clearTimeout(t); send('gpt:signed', distro, o); }, t = setTimeout(over, 15 * 60000, { ok: false, late: true });
      a.on = (method, p) => { if (method === 'gone') over({ ok: false, error: T('Codex đã tắt.') }); else if (method === 'account/login/completed' && (!p.loginId || p.loginId === id)) over({ ok: p.success, error: p.error || '' }); };
      return { url: r.authUrl || r.verificationUrl, code: r.userCode || '' };
    } catch (e) { return { error: e.message }; }
  });
  handle('gpt:cancel', async distro => { const a = aides.get(distro); if (a?.login) { const id = a.login; a.login = ''; a.on = null; await a.rpc.call('account/login/cancel', { loginId: id }).catch(() => {}); } return true; });
  handle('gpt:logout', async distro => { const a = await aide(distro); try { await a.rpc.call('account/logout'); return {}; } catch (e) { return { error: e.message }; } });

  // ---------- mở phiên ----------
  const starting = new Map();
  handle('chat:start', o => { if (!starting.has(o.id)) starting.set(o.id, begin(o).finally(() => starting.delete(o.id))); return starting.get(o.id); });
  async function begin({ id, cwd, model, mode, effort, resume, forkAt, take }) {
    if (chats.has(id)) return { ok: true };
    const was = take && chats.get(take)?.init ? chats.get(take) : !forkAt && old(resume); if (was) return adopt(was, id);      // take: phiên Claude vừa mở để giao việc
    const twin = resume && !forkAt && [...chats.values()].find(c => c.sid === resume && !c.init); if (twin && await opened(twin)) return begin({ id, cwd, model, mode, effort, resume, forkAt });      // bên kia cũng đang mở đúng phiên này
    const { w, distro, dir } = place(cwd);
    if (w && !await wsl.probe(distro)) return { error: T`Không gọi được WSL (${distro}). Thử mở ${distro} trong terminal một lần rồi quay lại.` };
    if (!await isDir(cwd)) return { error: w ? T`Folder không còn ở đây: ${dir} (${distro})` : T`Folder không còn ở đây: ${cwd}` };
    const exe = await bin.find(distro, true); if (!exe) return { error: 'codex', need: 'codex', size: sizeOf(distro) };
    const conf = await extra(w), c = { ...blank(), id, cwd, wsl: w, ai: 'gpt', sid: forkAt ? null : resume || null, tid: '', turnId: '', model: model && model !== 'default' ? model : '', effort: effort || '', mode: MODE[mode] ? mode : 'default', box: [], open: new Map(), texts: new Map(), agents: new Map(), back: new Map(), why: new Map(), idx: 0, plans: 0, last: '', files: new Set(), job: null, watch: [] };
    if (/^giao-/.test(id)) Object.assign(c, { seen: false, away: true });      // chưa có tab nào; tab mở ra thì nhận phiên này về
    chats.set(id, c);
    c.rpc = open(exe, w, (method, p, rid) => rid !== undefined ? request(c, method, p, rid) : notice(c, method, p), error => { c.over?.(); drop(c, error); if (chats.get(c.id) !== c) return; clearTimeout(c.off); chats.delete(c.id); if (!c.init) return; if (c.away) onIdle({ sid: c.sid, cwd: c.cwd, at: Date.now(), bad: true, text: error }); send('chat:end', c.id, error); }, conf);
    try {
      await c.rpc.ready; const who = await account(c.rpc); if (!who.on) { stop(id); return { error: 'login', need: 'login' }; }
      const list = await models(c.rpc).catch(() => []); const sandboxed = !w && process.platform === 'win32' ? await fence(c) : '';
      const base = m => ({ cwd: dir, sandbox: MODE[m].write ? 'workspace-write' : 'read-only', approvalPolicy: 'on-request', approvalsReviewer: MODE[m].auto ? 'auto_review' : 'user', ...(c.model ? { model: c.model } : {}) });
      const go = async m => { const o = base(m); if (forkAt) return c.rpc.call('thread/fork', { threadId: idOf(resume), lastTurnId: await turnOf(c.rpc, idOf(resume), forkAt), excludeTurns: true, ...o }); return resume ? c.rpc.call('thread/resume', { threadId: idOf(resume), excludeTurns: true, ...o }) : c.rpc.call('thread/start', o); };
      let r, modeError = ''; try { r = await go(c.mode); } catch (e) { if (c.mode !== 'auto') throw e; modeError = e.message; c.mode = 'acceptEdits'; r = await go(c.mode); }      // gói hay nơi làm việc không cho duyệt tự động thì về hỏi bạn
      c.tid = r.thread.id; c.pid = c.rpc.pid; if (!forkAt && resume) c.sid = resume; if (r.sandbox?.type === 'workspaceWrite') c.write = r.sandbox;
      c.now = r.model; c.title = r.thread.name || ''; c.models = list; limits(c.rpc, distro).catch(() => {});
      const skills = await c.rpc.call('skills/list', { cwds: [dir] }, 8000).then(x => (x.data || []).flatMap(d => d.skills || []).filter(s => s.enabled), () => []); if (chats.get(c.id) !== c) return { error: T('Codex đã tắt.') };
      settle(c); return c.init = { ok: true, ai: 'gpt', mode: c.mode, modeAsked: mode, modeError, modelNow: c.now, effortNow: c.effort || r.reasoningEffort || rowOf(c)?.effort || '', ultraOk: false, account: { email: who.email, plan: who.plan }, models: list, warn: sandboxed,
        commands: [{ name: 'compact', description: T('Nén hội thoại để giải phóng ngữ cảnh') }, { name: 'review', description: T('Xem lại thay đổi chưa commit'), argumentHint: '' }, { name: 'clear', description: T('Bắt đầu lại, hội thoại cũ vẫn trong lịch sử') }, ...skills.map(s => ({ name: s.name, skill: true, description: s.interface?.shortDescription || s.shortDescription || s.description }))] };
    } catch (e) { const err = e.message; stop(id); return { error: err }; }
  }
  const opened = async c => { for (let i = 0; i < 600 && !c.init && !c.closed && chats.get(c.id) === c; i++) await new Promise(r => setTimeout(r, 100)); return !!c.init && chats.get(c.id) === c; };
  const nice = (c, id) => c.models?.find(m => m.resolvedModel === id)?.displayName || id;
  const rowOf = c => c.models?.find(m => m.value === (c.model || c.now)) || c.models?.[0];
  // Windows: vùng an toàn chưa dựng thì dựng, không được thì nói cho bạn biết
  async function fence(c) {
    try {
      if ((await c.rpc.call('windowsSandbox/readiness', {}, 15000)).status === 'ready') return '';
      const done = new Promise(ok => { c.fenced = ok; setTimeout(ok, 45000, { success: false, error: T('quá lâu') }); }); await c.rpc.call('windowsSandbox/setupStart', { mode: 'unelevated' }, 15000);
      const r = await done; return r.success ? '' : T`Codex chưa dựng được vùng an toàn trên Windows (${r.error || T('không rõ lý do')}), nên lệnh có thể bị chặn hoặc hỏi nhiều hơn.`;
    } catch (e) { return T`Codex chưa dựng được vùng an toàn trên Windows (${e.message}), nên lệnh có thể bị chặn hoặc hỏi nhiều hơn.`; }
  }
  function stop(id) { const c = chats.get(id); if (!c) return; c.closed = true; clearTimeout(c.off); chats.delete(id); c.over?.(); drop(c); c.rpc?.close(); onStop(); }

  // ---------- gửi tin ----------
  // Đang chạy thì chen vào lượt đang chạy, y như gõ thêm trong Codex; rảnh thì mở lượt mới. Đi lần lượt từng tin để không lẫn thứ tự.
  function params(c, mode = c.mode) {
    const m = MODE[mode], id = c.model || c.now; if (m.plan) c.planned = true;
    return { threadId: c.tid, summary: 'auto', approvalPolicy: 'on-request', approvalsReviewer: m.auto ? 'auto_review' : 'user', sandboxPolicy: m.write ? c.write || WRITE : READ, ...(c.model ? { model: c.model } : {}), ...(c.effort ? { effort: c.effort } : {}),
      ...(c.planned ? { collaborationMode: { mode: m.plan ? 'plan' : 'default', settings: { model: id, reasoning_effort: c.effort || null, developer_instructions: null } } } : {}) };
  }
  const idle = c => c.turnId ? new Promise(ok => { c.over = ok; }) : null;
  async function pump(c) {
    if (c.pumping) return; c.pumping = true;
    while (c.box.length && !c.closed) {
      const x = c.box[0], user = { clientUserMessageId: x.uuid, input: x.input };
      if (c.turnId) {
        if (!x.cmd && !x.job) try { const t = c.turnId; await c.rpc.call('turn/steer', { threadId: c.tid, expectedTurnId: t, ...user }); c.box.shift(); continue; } catch {}
        await idle(c); continue;
      }
      c.box.shift(); c.job = x.job || null; c.at = x.mode || c.mode; let r;
      try {
        if (x.cmd === 'compact') { let on = false; const up = new Promise(ok => { c.up = () => { on = true; ok(); }; setTimeout(ok, 5000); }); await c.rpc.call('thread/compact/start', { threadId: c.tid }); await up; c.up = null; if (!on) finish(c, {}); }      // chưa có gì để nén
        else if (x.cmd === 'review') r = await c.rpc.call('review/start', { threadId: c.tid, delivery: 'inline', target: x.args ? { type: 'custom', instructions: x.args } : { type: 'uncommittedChanges' } });
        else if (x.cmd === 'clear') { const m = MODE[c.mode], n = await c.rpc.call('thread/start', { cwd: place(c.cwd).dir, sandbox: m.write ? 'workspace-write' : 'read-only', approvalPolicy: 'on-request', approvalsReviewer: m.auto ? 'auto_review' : 'user', ...(c.model ? { model: c.model } : {}) }); c.tid = n.thread.id; c.sid = null; c.title = ''; c.ctx = null; c.agents.clear(); emit(c, { type: 'conversation_reset' }); finish(c, {}); }
        else r = await c.rpc.call('turn/start', { ...params(c, c.at), ...user });
        if (r?.turn?.id && c.ended !== r.turn.id) c.turnId = r.turn.id;
      } catch (e) { if (!c.closed) finish(c, { error: { message: e.message } }); }
    }
    c.pumping = false;
  }
  handle('chat:send', (id, { uuid, text = '', images, auto }) => {
    const c = chats.get(id); if (!c) return false;
    const cmd = !images?.length && /^\/(compact|review|clear)(?:\s+([\s\S]+))?$/.exec(text.trim()), key = auto ? 'nah-tiep-' + uuid : uuid;
    const input = [...(images || []).map(i => ({ type: 'image', url: `data:${i.type};base64,${i.data}` })), ...(text ? [{ type: 'text', text, text_elements: [] }] : [])];
    if (c.turn) c.queued.add(key); else { c.tail = []; c.last = ''; } begun(c);
    c.tail.push({ type: 'user', uuid: key, message: M.mine({ content: input }), ...(auto ? { origin: { kind: 'auto-continuation' } } : {}) });
    c.box.push(cmd ? { uuid: key, cmd: cmd[1], args: cmd[2] || '' } : { uuid: key, input }); pump(c); return true;
  });
  // app gửi thay bạn. ban: lời của bạn, hiện như tin thường; dap: câu trả lời đã nằm ở bước hỏi rồi; nah: app tự nói, không bao giờ hiện
  function say(c, text, who = 'ban') { begun(c); c.box.push({ uuid: who + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), input: [{ type: 'text', text, text_elements: [] }] }); pump(c); }
  handle('chat:interrupt', async id => {
    const c = chats.get(id); if (!c) return; for (const x of c.box.splice(0)) x.job?.done({ status: 'stopped' }); for (let i = 0; i < 40 && c.turn && !c.turnId; i++) await new Promise(r => setTimeout(r, 50));      // vừa gửi xong đã bấm dừng
    if (c.turnId) await c.rpc.call('turn/interrupt', { threadId: c.tid, turnId: c.turnId }).catch(() => {}); else if (c.turn && !c.asks.size) finish(c, {});
  });

  // ---------- những gì Codex báo về ----------
  const key = (turn, it, s, n) => `${turn}/${it.id}${n > 1 ? ':' + s.id : ''}`;
  const block = (c, it, kind) => { const b = { index: c.idx++, kind, text: '' }; c.texts.set(it.id, b); emit(c, { type: 'stream_event', event: { type: 'content_block_start', index: b.index, content_block: { type: kind } } }); return b; };
  function delta(c, id, kind, text) { const b = c.texts.get(id) || block(c, { id }, kind); b.text += text; emit(c, { type: 'stream_event', event: { type: 'content_block_delta', index: b.index, delta: kind === 'text' ? { type: 'text_delta', text } : { type: 'thinking_delta', thinking: text } } }); }
  function seal(c, turn, id, kind, text) { const b = c.texts.get(id); c.texts.delete(id); if (!b && !text.trim()) return; if (kind === 'text' && text.trim()) c.last = text.trim(); emit(c, { type: 'assistant', uuid: `${turn}/${id}`, ...(b ? { index: b.index } : {}), message: { role: 'assistant', model: c.model || c.now, content: [kind === 'text' ? { type: 'text', text } : { type: 'thinking', thinking: text }] } }); }
  // việc còn chạy sau khi lượt đã xong: agent phụ và lệnh chạy nền
  function jobs(c) { emit(c, { type: 'system', subtype: 'background_tasks_changed', tasks: [...[...c.agents.values()].filter(a => a.on).map(a => ({ task_id: a.tid, task_type: 'local_agent', description: a.name })), ...[...c.back.values()].map(b => ({ task_id: b.id, task_type: 'local_bash', description: b.text }))] }); }

  function item(c, turn, it, ok, a) {
    const more = a ? { parent_tool_use_id: a.id } : undefined, model = a?.model || c.model || c.now;
    if (it.type === 'userMessage') {
      if (ok || a) return; const id = it.clientId || ''; if (c.queued.has(id)) emit(c, { type: 'command_lifecycle', state: 'started', command_uuid: id });
      if (id && !/^(ban|giao)-/.test(id) || !id && c.reviewing) return; return emit(c, { type: 'user', uuid: id || `${turn}/${it.id}`, message: M.mine(it), ...M.from(it) });
    }
    if (it.type === 'agentMessage' && !it.questions?.length) {
      if (a) { if (ok && it.text?.trim()) { a.last = it.text.trim(); emit(c, { type: 'assistant', uuid: `${turn}/${it.id}`, message: { role: 'assistant', model, content: [{ type: 'text', text: it.text }] }, ...more }); } return; }
      return ok ? seal(c, turn, it.id, 'text', it.text || '') : c.texts.has(it.id) ? undefined : void block(c, it, 'text');
    }
    if (it.type === 'reasoning') { if (a) return; return ok ? seal(c, turn, it.id, 'thinking', M.thought(it)) : void block(c, it, 'thinking'); }
    if (it.type === 'contextCompaction') return a ? undefined : emit(c, ok ? { type: 'system', subtype: 'compact_boundary', uuid: `${turn}/${it.id}` } : { type: 'system', subtype: 'status', status: 'compacting' });
    if (it.type === 'enteredReviewMode') { if (!ok) { begin_(c, turn); c.reviewing = true; } return; }
    if (it.type === 'exitedReviewMode') { c.reviewing = false; for (const [id, b] of c.texts) if (b.kind === 'text') seal(c, turn, id, 'text', ''); return; }      // nhận xét đầy đủ tới ngay sau đó
    if (it.type === 'subAgentActivity' || it.type === 'collabAgentToolCall') { if (!ok || it.type === 'collabAgentToolCall') for (const x of M.agentsOf(it)) if (x.state === 'start') hire(c, turn, it, x, a); return; }
    const list = M.steps(it, ok, c.why.get(it.id));
    for (const s of list) {
      const uid = key(turn, it, s, list.length), was = c.open.get(s.id), sig = JSON.stringify(s.input); if (a && !was) a.steps++;
      if (was?.sig !== sig) { emit(c, { ...M.use(uid, s, model), ...more }); c.open.set(s.id, { sig, input: s.input, uid, of: a?.id }); }
      if (s.name === 'ExitPlanMode') { if (!a && MODE[c.at || c.mode].plan && !c.job) c.plan = { id: s.id, uid, plan: s.input.plan }; else { s.done = { content: '' }; if (!a) c.draft = s.input.plan; } }
      if (s.name === 'AskUserQuestion' && !a && ok) askSoft(c, s, uid);
      if (!s.done) continue; c.open.delete(s.id); if (ok && !s.done.error && /^(Write|Edit|Delete)$/.test(s.name)) c.files.add(s.input.file_path); emit(c, { ...M.result(uid, s), ...more });
      if (c.back.delete(s.id)) jobs(c);
    }
    if (ok) c.why.delete(it.id);
  }
  // thuê thêm agent phụ: việc của nó tới bằng mã hội thoại riêng, app gom lại dưới bước Agent
  function hire(c, turn, it, x, up) {
    if (c.agents.has(x.id)) return; const a = { id: 'agent:' + x.id, tid: x.id, name: x.name || 'Agent', model: x.model || c.model || c.now, steps: 0, tokens: 0, last: '', at: Date.now(), on: true, turnId: '' }, s = { id: a.id, name: 'Agent', input: { ...M.agentInput(x), model: nice(c, a.model) }, done: { content: '', data: { status: 'async_launched', resolvedModel: nice(c, a.model) } } }; c.agents.set(x.id, a);
    const more = up ? { parent_tool_use_id: up.id } : undefined, uid = `${turn}/${it.id}`; emit(c, { ...M.use(uid, s, a.model), ...more }); emit(c, { ...M.result(uid, s), ...more }); hired(c, a, up); jobs(c);
  }
  const hired = (c, a, up) => emit(c, { type: 'system', subtype: 'task_started', task_id: a.tid, task_type: 'local_agent', tool_use_id: a.id, description: a.name, is_backgrounded: true, ...(up ? { parent_task_id: up.tid } : {}) });

  function begin_(c, turn) { c.turnId = turn; c.up?.(); c.sid = sidOf(c.tid); c.last = ''; c.files.clear(); if (c.wish) { const name = c.wish; c.wish = ''; c.rpc.call('thread/name/set', { threadId: c.tid, name }).catch(() => {}); send('chat:title', c.id, c.title = name); } c.idx = 0; c.texts.clear(); c.plan = null; begun(c); emit(c, { type: 'system', subtype: 'init', session_id: c.sid, model: c.model || c.now }); emit(c, { type: 'stream_event', event: { type: 'message_start' } }); }
  function notice(c, method, p) {
    if (method === 'windowsSandbox/setupCompleted') return c.fenced?.(p);
    if (method === 'account/rateLimits/updated') { if (!p.rateLimits?.limitId || p.rateLimits.limitId === 'codex') usage(p.rateLimits, c.wsl?.distro || ''); return; }
    if (method === 'serverRequest/resolved') { const k = String(p.requestId); if (c.asks.delete(k)) { send('chat:askgone', c.id, k); settle(c); } return; }
    const a = p.threadId && p.threadId !== c.tid ? c.agents.get(p.threadId) : null; if (p.threadId && p.threadId !== c.tid && !a) return;      // hội thoại nội bộ của Codex, như phần tự duyệt
    switch (method) {
      case 'turn/started':
        if (a) { a.turnId = p.turn.id; if (!a.on) { a.on = true; a.at = Date.now(); hired(c, a); jobs(c); } return; }
        return c.reviewing ? undefined : begin_(c, p.turn.id);      // review mở thêm một lượt con bên trong
      case 'item/started': return item(c, p.turnId, p.item, false, a);
      case 'item/completed': return item(c, p.turnId, p.item, true, a);
      case 'item/agentMessage/delta': return a ? undefined : delta(c, p.itemId, 'text', p.delta);
      case 'item/reasoning/summaryTextDelta': return a ? undefined : delta(c, p.itemId, 'thinking', p.delta);
      case 'item/reasoning/summaryPartAdded': return !a && p.summaryIndex > 0 && c.texts.get(p.itemId)?.text ? delta(c, p.itemId, 'thinking', '\n\n') : undefined;
      case 'turn/plan/updated': { if (a) return; const s = { id: `viec:${p.turnId}:${++c.plans}`, name: 'TodoWrite', input: M.plan(p.plan), done: { content: '' } }, uid = `${p.turnId}/${s.id}`; emit(c, M.use(uid, s)); return emit(c, M.result(uid, s)); }
      case 'thread/tokenUsage/updated': {
        const u = p.tokenUsage; if (a) { a.tokens = u.total?.totalTokens || 0; return emit(c, { type: 'system', subtype: 'task_progress', task_id: a.tid, tool_use_id: a.id, usage: { total_tokens: a.tokens, tool_uses: a.steps, duration_ms: Date.now() - a.at } }); }
        if (u.modelContextWindow) send('chat:ctx', c.id, c.ctx = { used: u.last?.totalTokens || 0, max: u.modelContextWindow }); return;
      }
      case 'thread/name/updated': if (!a && p.threadName) send('chat:title', c.id, c.title = p.threadName); return;
      case 'item/autoApprovalReview/completed': if (p.targetItemId && p.review?.status === 'denied') c.why.set(p.targetItemId, T`Bước tự duyệt đã chặn: ${p.review.rationale || ''}`); return;
      case 'error': if (p.willRetry && !a) emit(c, { type: 'system', subtype: 'api_retry' }); return;
      case 'warning': return a ? undefined : emit(c, { type: 'system', subtype: 'informational', level: 'warning', content: p.message });
      case 'model/rerouted': return a ? undefined : emit(c, { type: 'system', subtype: 'informational', level: 'notice', content: T`OpenAI vừa chuyển lượt này sang ${p.toModel || p.model || ''}.` });
      case 'turn/completed': return a ? over(c, a, p.turn) : ended(c, p.turn);
    }
  }
  // một agent phụ xong lượt của nó
  function over(c, a, turn) {
    a.turnId = ''; a.on = false; const bad = turn.status === 'failed';
    emit(c, { type: 'system', subtype: 'task_notification', task_id: a.tid, tool_use_id: a.id, status: bad ? 'failed' : turn.status === 'interrupted' ? 'stopped' : 'completed', summary: bad ? M.tell(turn.error) : a.last, usage: { total_tokens: a.tokens, tool_uses: a.steps, duration_ms: Date.now() - a.at } }); jobs(c);
  }
  async function ended(c, turn) {
    if (c.turnId && turn.id !== c.turnId) return; c.turnId = ''; c.ended = turn.id; c.reviewing = false;
    for (const [id, b] of [...c.texts]) seal(c, turn.id, id, b.kind, turn.status === 'completed' ? '' : b.text);      // câu đang viết dở lúc bấm dừng thì giữ lại
    // lệnh chưa xong mà lượt đã xong là lệnh chạy nền
    let more = false; for (const [id, o] of [...c.open]) {
      if (o.of || c.back.has(id) || id === c.plan?.id || c.asks.has('hoi:' + id)) continue; const cmd = o.input.command; if (cmd === undefined) { c.open.delete(id); continue; }
      c.back.set(id, { id, text: cmd }); more = true; emit(c, M.result(o.uid, { id, done: { content: 'Command running in background', data: { backgroundTaskId: id } } }));
    }
    if (more) jobs(c);
    if (turn.status === 'interrupted') emit(c, { type: 'user', uuid: turn.id + '/ngat', message: { role: 'user', content: '[Request interrupted by user]' } });
    if (c.plan && turn.status === 'completed' && MODE[c.at || c.mode].plan) askPlan(c); else await finish(c, turn);
    const f = c.over; c.over = null; f?.();
  }
  async function finish(c, turn) {
    const e = turn.error; c.plan = null;
    if (e?.codexErrorInfo === 'unauthorized') emit(c, { type: 'assistant', error: 'authentication_failed', message: { role: 'assistant', model: '<synthetic>', content: [] } });
    else if (M.limited(e)) {
      const s = await limits(c.rpc, c.wsl?.distro || '').catch(() => null), hit = [s?.primary, s?.secondary].filter(x => x?.resetsAt && x.usedPercent >= 100).sort((x, y) => y.resetsAt - x.resetsAt)[0];      // cả hai cùng hết thì đợi cái lâu hơn
      if (hit) { emit(c, { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: hit.resetsAt, rateLimitType: hit.windowDurationMins === 300 ? 'five_hour' : hit.windowDurationMins === 10080 ? 'seven_day' : '' } }); emit(c, { type: 'assistant', uuid: turn.id + '/loi', message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: "You've hit your usage limit" }] } }); }
    }
    const out = { status: e ? 'failed' : turn.status === 'interrupted' ? 'stopped' : 'done', reply: [c.last, c.draft].filter(Boolean).join('\n\n'), files: [...c.files], error: e ? M.tell(e) : '' }, job = c.job; c.job = null; c.draft = '';
    emit(c, { type: 'result', ...(job ? { handed: true } : {}), is_error: !!e || turn.status === 'interrupted', result: c.last, errors: e ? [M.tell(e)] : [], ...(c.box.length || c.turnId ? { queued_turn_count: c.box.length || 1 } : {}) });
    c.end = out; job?.done(out); for (const f of c.watch.splice(0)) f(out);
  }

  // ---------- Claude giao việc sang (giao.js) ----------
  // Việc giao luôn là một lượt riêng, không chen vào lượt đang chạy. Quyền theo bên chặt hơn: Claude đang chỉ được đọc thì ChatGPT cũng vậy.
  const RANK = ['plan', 'default', 'acceptEdits', 'auto'], tighter = (a, b) => RANK[Math.min(...[a, b].map(x => Math.max(0, RANK.indexOf(x))))];
  // tab đang nghỉ hay chưa mở: model, effort và chế độ quyền bạn đã chọn cho nó nằm trong file trạng thái của app
  const tabOf = sid => { try { return JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8')).projects.flatMap(p => p.chats || []).find(x => x.sid === sid) || {}; } catch { return {}; } };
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
    } else { if (model) calls['chat:model'](c.id, model); if (effort) calls['chat:effort'](c.id, effort); }
    let done; const job = { done: null, over: new Promise(ok => { done = ok; }) }, x = { uuid: 'giao-' + require('crypto').randomUUID(), input: [{ type: 'text', text, text_elements: [] }], job, mode: tighter(c.mode, mode) }; job.done = o => { job.end = o; done(o); };
    if (!c.turn) c.tail = []; begun(c); c.box.push(x); pump(c);
    // Claude bị dừng thì việc này cũng dừng, còn việc khác trong phiên thì để yên
    job.cancel = () => { const i = c.box.indexOf(x); if (i >= 0) { c.box.splice(i, 1); job.done({ status: 'stopped' }); if (!c.turnId && !c.box.length) finish(c, {}); } else if (c.job === job) calls['chat:interrupt'](c.id); };
    return { job, id: c.id, sid: sidOf(c.tid), fresh, title: c.wish || c.title, mode: c.mode, state: () => stateOf(c) };
  }
  const stateOf = c => c.asks.size ? 'needs_user' : c.turn ? 'working' : 'idle';
  // những phiên đang mở của project, và chuyện gì đang diễn ra ở một phiên
  const open_ = cwd => [...chats.values()].filter(c => c.tid && same(c.cwd, cwd)).map(c => ({ sid: sidOf(c.tid), title: c.title || c.wish || '', state: stateOf(c), end: c.end, busy: c.turn, last: c.last, next: () => new Promise(ok => c.watch.push(ok)) }));

  // ---------- Codex hỏi bạn ----------
  function raise(c, show, resolve) { show = { always: [], defaultToNo: false, ...show }; c.asks.set(show.rid, { show, resolve }); begun(c); send('chat:ask', c.id, show); }
  handle('chat:answer', (id, rid, a) => { const c = chats.get(id), ask = c?.asks.get(rid); if (!ask) return; c.asks.delete(rid); setTimeout(settle, 0, c); ask.resolve(a); });
  const rule = (name, destination) => [{ type: 'addRules', destination, rules: [{ toolName: name }] }];
  function request(c, method, p, id) {
    const rid = String(id), reply = result => c.rpc.put({ id, result }), agent = !!p.threadId && p.threadId !== c.tid, base = { rid, toolUseID: p.itemId, agent }, told = a => { if (a.message) say(c, a.message); };
    if (method === 'item/commandExecution/requestApproval') {
      const net = p.networkApprovalContext, cmd = M.unwrap(p.commandActions?.length === 1 ? p.commandActions[0].command : p.command || ''), can = p.availableDecisions || ['accept', 'cancel'], save = can.find(d => d?.acceptWithExecpolicyAmendment || d?.applyNetworkPolicyAmendment), pre = save?.acceptWithExecpolicyAmendment?.execpolicy_amendment;
      const always = pre ? rule(M.unwrap(pre.length === 3 && /^-l?c$/i.test(pre[1]) ? `${pre[0]} ${pre[1]} ${JSON.stringify(pre[2])}` : pre.join(' ')), 'userSettings') : save ? rule(net?.host || '', 'userSettings') : can.includes('acceptForSession') ? rule(net?.host || cmd, 'session') : [];
      return raise(c, { ...base, always, name: net ? 'WebFetch' : /^[a-z]:[\\/]/i.test(p.cwd || '') ? 'PowerShell' : 'Bash', input: net ? { url: `${net.protocol || 'https'}://${net.host}` } : { command: cmd }, reason: /retry without sandbox/.test(p.reason || '') ? T('Lệnh bị vùng an toàn của Codex chặn. Đồng ý thì chạy lại, không giới hạn.') : p.reason || '' },
        a => { reply({ decision: a.allow ? (a.always ? save || 'acceptForSession' : 'accept') : a.message && can.includes('decline') ? 'decline' : a.message ? 'decline' : 'cancel' }); if (!a.allow) told(a); });
    }
    if (method === 'item/fileChange/requestApproval') {
      const own = [...c.open].filter(([k]) => k.startsWith(p.itemId + ':')).map(([, o]) => o.input), first = own[0] || {};
      const name = own.length > 1 ? 'Patch' : first.edits ? 'Edit' : 'Write', input = own.length > 1 ? { changes: own } : first;
      return raise(c, { ...base, toolUseID: p.itemId + ':0', more: own.slice(1).map((_, i) => `${p.itemId}:${i + 1}`), name, input, reason: p.reason || '', always: [{ type: 'addRules', say: T('các file này'), rules: [] }] }, a => { reply({ decision: a.allow ? (a.always ? 'acceptForSession' : 'accept') : a.message ? 'decline' : 'cancel' }); if (!a.allow) told(a); });
    }
    if (method === 'item/permissions/requestApproval') {
      const f = p.permissions?.fileSystem, want = [p.permissions?.network?.enabled && T('Dùng mạng'), f?.write?.length && T`Ghi vào ${f.write.join(', ')}`, f?.read?.length && T`Đọc ${f.read.join(', ')}`].filter(Boolean).join('\n'), given = Object.fromEntries(Object.entries(p.permissions || {}).filter(([, v]) => v));
      return raise(c, { ...base, name: 'Permissions', input: { want: want || T('Thêm quyền cho bước này') }, reason: p.reason || '', always: [{ type: 'addRules', say: T('các quyền này'), rules: [] }] }, a => { reply({ permissions: a.allow ? given : {}, scope: a.always ? 'session' : 'turn' }); if (!a.allow) told(a); });
    }
    if (method === 'item/tool/requestUserInput') {
      const s = { id: p.itemId, name: 'AskUserQuestion', input: M.spoken(p.questions) }, uid = `${p.turnId}/${p.itemId}`; emit(c, M.use(uid, s));
      return raise(c, { ...base, name: s.name, input: s.input }, a => { const got = Object.fromEntries((a.allow ? p.questions : []).map(q => [q.id, { answers: [a.answers?.[q.question] || ''].filter(Boolean) }])); reply({ answers: got }); emit(c, M.result(uid, { ...s, done: { content: '' } })); if (!a.allow) a.message ? told(a) : calls['chat:interrupt'](c.id); });
    }
    if (method === 'mcpServer/elicitation/request') return elicit(c, p, base, reply);
    c.rpc.put({ id, error: { code: -32601, message: 'unsupported' } });
  }
  // MCP server hỏi bạn: có/không, điền vài ô, hoặc mở một trang
  function elicit(c, p, base, reply) {
    const props = p.requestedSchema?.properties || {}, keys = Object.keys(props), no = a => reply({ action: a.message ? 'decline' : 'cancel', content: null, _meta: null });
    if (p.mode === 'url') return raise(c, { ...base, name: 'WebFetch', input: { url: p.url }, reason: `${p.serverName}: ${p.message}` }, a => { if (!a.allow) return no(a); send('gpt:open', p.url); reply({ action: 'accept', content: null, _meta: null }); });
    if (!keys.length) return raise(c, { ...base, name: 'Confirm', input: { server: p.serverName, message: p.message } }, a => a.allow ? reply({ action: 'accept', content: {}, _meta: null }) : no(a));
    const ask = k => props[k].title || props[k].description || k, opts = x => x.type === 'boolean' ? [{ label: T('Có') }, { label: T('Không') }] : (x.enum || (x.oneOf || []).map(o => o.const)).map((v, i) => ({ label: x.enumNames?.[i] || x.oneOf?.[i]?.title || String(v), value: v }));
    const val = (x, s) => x.type === 'boolean' ? s === T('Có') : /number|integer/.test(x.type) ? Number(s) : opts(x).find(o => o.label === s)?.value ?? s;
    raise(c, { ...base, name: 'AskUserQuestion', input: { questions: keys.map((k, i) => ({ question: (i ? '' : `${p.serverName}: ${p.message}\n`) + ask(k), options: (props[k].type === 'boolean' || props[k].enum || props[k].oneOf ? opts(props[k]) : []).map(({ label }) => ({ label })) })) } },
      a => a.allow ? reply({ action: 'accept', content: Object.fromEntries(keys.map((k, i) => [k, val(props[k], a.answers?.[(i ? '' : `${p.serverName}: ${p.message}\n`) + ask(k)] || '')])), _meta: null }) : no(a));
  }
  // câu hỏi không chặn: Codex hỏi rồi làm tiếp, câu trả lời gửi thành một tin mới
  function askSoft(c, s, uid) {
    raise(c, { rid: 'hoi:' + s.id, toolUseID: s.id, name: s.name, input: s.input }, a => { c.open.delete(s.id); emit(c, M.result(uid, { ...s, done: { content: '' } })); const qs = s.input.questions; if (a.allow) say(c, qs.length === 1 ? a.answers?.[qs[0].question] || '' : qs.map(q => `${q.question} ${a.answers?.[q.question] || ''}`).join('\n'), 'dap'); else if (a.message) say(c, a.message); else if (!c.turnId) finish(c, {}); });
  }
  function askPlan(c) {
    const { id, uid, plan } = c.plan, s = { id, name: 'ExitPlanMode' };
    raise(c, { rid: 'plan:' + id, toolUseID: id, name: s.name, input: { plan } }, async a => {
      c.open.delete(id); emit(c, M.result(uid, { ...s, done: { content: '' } })); c.plan = null;
      if (a.allow) { c.mode = MODE[a.mode] ? a.mode : 'default'; emit(c, { type: 'system', subtype: 'status', permissionMode: c.mode }); say(c, GO_PLAN, 'nah'); } else if (a.message) say(c, a.message); else finish(c, {});
    });
  }

  // ---------- đổi giữa chừng: có hiệu lực từ lượt kế tiếp ----------
  handle('chat:model', (id, model) => { const c = chats.get(id); if (c) { c.model = model === 'default' ? c.models?.[0]?.resolvedModel || '' : model; if (c.effort && !(rowOf(c)?.supportedEffortLevels || [c.effort]).includes(c.effort)) c.effort = ''; } return {}; });
  handle('chat:effort', (id, v) => { const c = chats.get(id); if (c) c.effort = v || ''; return {}; });
  handle('chat:mode', (id, v) => { const c = chats.get(id); if (c && MODE[v]) c.mode = v; return { mode: v }; });
  handle('chat:state', id => { const c = chats.get(id); return c ? { effort: c.effort || rowOf(c)?.effort || '', ultracodeAvailable: false } : { error: T('Phiên chưa chạy.') }; });
  handle('chat:stop', id => stop(id));
  handle('chat:stoptask', async (id, task) => { const c = chats.get(id), a = c?.agents.get(task); try { if (a?.turnId) await c.rpc.call('turn/interrupt', { threadId: a.tid, turnId: a.turnId }); return {}; } catch (e) { return { error: e.message }; } });
  handle('chat:rewind', () => ({ canRewind: false }));
  for (const [k, v] of [['remote', { state: 'off' }], ['flags', {}], ['style', {}], ['mcpset', {}], ['mcp', []]]) handle('chat:' + k, () => v);

  // ---------- lịch sử ----------
  async function turns(rpc, id, view = 'full') { const out = []; for (let cursor = null, i = 0; i < 200; i++) { const r = await rpc.call('thread/turns/list', { threadId: id, limit: 100, sortDirection: 'asc', itemsView: view, ...(cursor ? { cursor } : {}) }); out.push(...r.data); cursor = r.nextCursor; if (!cursor) break; } return out; }
  // mã tin thành mã lượt; tin của bạn thì phải tìm xem nó nằm ở lượt nào
  async function turnOf(rpc, id, uuid) { if (uuid.includes('/')) return uuid.split('/')[0]; return (await turns(rpc, id)).find(t => t.items.some(x => x.clientId === uuid))?.id; }
  const helper = async cwd => (await aide(place(cwd).distro).catch(() => null))?.rpc;
  handle('chat:sessions', async (cwd, all) => {
    try {
      const rpc = await helper(cwd); if (!rpc) return []; const out = [];
      for (let cursor = null, i = 0; i < (all ? 50 : 1); i++) { const r = await rpc.call('thread/list', { cwd: place(cwd).dir, limit: 60, ...(cursor ? { cursor } : {}) }); out.push(...r.data); cursor = r.nextCursor; if (!cursor) break; }
      return out.filter(t => !t.ephemeral && !t.parentThreadId && (t.name || t.preview)).map(t => ({ sid: sidOf(t.id), ai: 'gpt', title: (t.name || t.preview).trim().split('\n')[0].slice(0, 200), time: (t.recencyAt || t.updatedAt) * 1000 }));
    } catch { return []; }
  });
  handle('chat:history', async (sid, cwd, full, before) => {
    try {
      const rpc = await helper(cwd); if (!rpc) return { error: T('Chưa có Codex.'), messages: [] };
      const on = new Set([...chats.values()].map(c => c.turnId).filter(Boolean));      // lượt đang chạy ở tiến trình khác thì Codex đọc lại thành "bị ngắt"
      const p = page((await turns(rpc, idOf(sid))).flatMap(t => M.history(on.has(t.id) ? { ...t, status: 'inProgress' } : t)), full, before); if (!p) return { error: T('Không tìm thấy chỗ nối.'), messages: [] };
      return { cut: p.cut, messages: p.messages.map(m => ({ ...m, message: light(m.message) })) };
    } catch (e) { return { error: e.message, messages: [] }; }
  });
  // tìm trong nội dung: đọc lần lượt từng phiên của project, mới trước
  let asking = 0;
  handle('chat:search', async (cwd, q, key) => {
    const me = ++asking, S = require('./search'), m = q && S.matcher(q), rpc = m?.words.length && await helper(cwd); if (!rpc) return me === asking;
    try {
      const list = await calls['chat:sessions'](cwd, true);
      for (const s of list) {
        if (me !== asking) return false; const got = [];
        for (const t of await turns(rpc, idOf(s.sid)).catch(() => [])) for (const x of M.history(t)) { if (x.origin || !/^(user|assistant)$/.test(x.type) || x.message.model === '<synthetic>') continue; const c = x.message.content, text = typeof c === 'string' ? '' : c.filter(b => b.type === 'text').map(b => b.text).join('\n'), h = S.hit(text, m, { uuid: x.uuid, me: x.type === 'user', time: (t.startedAt || 0) * 1000 }); if (h) got.push(h); }
        if (got.length && me === asking) send('chat:found', key, { sid: s.sid, n: got.length, hits: S.best(got) });
      }
    } catch {} return me === asking;
  });
  handle('chat:pics', async (sid, cwd, tool) => { try { for (const t of await turns(await helper(cwd), idOf(sid))) for (const it of t.items) if (it.id === tool) return M.steps(it, true)[0].done.content.filter(x => x.type === 'image').map(x => ({ type: x.source.media_type, data: x.source.data })); } catch {} return []; });
  handle('chat:rename', async (sid, title, cwd) => { const id = idOf(sid), c = [...chats.values()].find(c => c.tid === id); try { await (c?.rpc || await helper(cwd)).call('thread/name/set', { threadId: id, name: title }); if (c) c.title = title; } catch {} });

  return { calls, chats, stop, busy, loose, live, hand, open: open_, has: async cwd => !!await bin.find(place(cwd).distro), warm: () => {}, stopAll: () => { for (const id of [...chats.keys()]) stop(id); for (const a of aides.values()) { clearTimeout(a.off); a.rpc.close(); } aides.clear(); } };
};
module.exports.TAG = TAG;
