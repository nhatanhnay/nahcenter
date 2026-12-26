// Phần chạy Gemini: mỗi phiên là một tiến trình "agy acp", lệnh Antigravity CLI nguyên bản của Google, dùng gói Google AI bạn đang có và chung đăng nhập, lịch sử với lệnh agy.
// Điều khoản của Google cho một giao diện khác chạy agy theo đúng đường này, nhưng cấm app khác cầm mã đăng nhập, nên app không bao giờ đọc nó.
// Mở ra đúng những lệnh như engine.js và codex.js, nên giao diện, tiến trình nền và đo RAM dùng chung được.
const { T } = require('./i18n');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const wsl = require('./wsl'), rpc = require('./rpc'), M = require('./agy-msg'), { light, page, blank, keeper } = require('./live');
const isDir = p => fs.promises.stat(p).then(s => s.isDirectory(), () => false);
const TAG = 'gem-', sidOf = id => id && TAG + id, idOf = sid => String(sid || '').slice(TAG.length);      // mã phiên Gemini trong app luôn bắt đầu bằng gem-
const LOGIN = -32000, GONE = -32002, HIDE = /^(nah|dap)-/, HANDED = /^giao-/;      // tin app gửi thay bạn: nah- và dap- không hiện, ban- hiện như tin thường, giao- là việc Claude giao

module.exports = function agy({ send, env, version, data, onUsage, onIdle = () => {}, onStop = () => {} }) {
  const bin = require('./agy-bin')(data), chats = new Map(), calls = {}, handle = (name, fn) => { calls[name] = fn; };
  const { busy, begun, track, settle, loose, live, old, adopt } = keeper({ chats, stop, onIdle });
  // c.log: cả hội thoại, để đọc lại lúc phiên đang mở mà không phải hỏi agy (mở một phiên lần nữa là cắt ngang lượt đang chạy)
  const emit = (c, m) => { if (m.type === 'assistant' || m.type === 'user' || m.subtype === 'compact_boundary') c.log.push({ ...m, message: light(m.message) }); track(c, m); send('chat:msg', c.id, m); settle(c); };
  const place = cwd => { const w = wsl.parse(cwd); return { w, distro: w?.distro || '', dir: w ? w.dir : path.resolve(cwd) }; };

  function open(exe, w, cwd, on, end) {
    const r = rpc({ exe, args: ['acp'], w, cwd: w ? undefined : cwd, env: env(), name: 'Antigravity CLI', head: { jsonrpc: '2.0' }, on, end });
    r.ready = r.call('initialize', { protocolVersion: 1, clientInfo: { name: 'nah-center', title: 'Nah Center', version: version || '0' }, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } } });
    r.ready.catch(() => {}); return r;
  }
  const no = (r, id) => r.put({ id, error: { code: -32601, message: 'unsupported' } });
  // tiến trình phụ mỗi nơi một cái để đọc danh sách và nội dung phiên cũ. Một phút không ai hỏi thì tắt.
  const aides = new Map();
  async function aide(distro = '') {
    let a = aides.get(distro);
    if (!a) {
      const b = await bin.find(distro); if (!b || b.old) return null; if (aides.has(distro)) return aide(distro);
      a = { on: new Map(), rpc: open(b.file, distro ? { distro, dir: '/' } : null, undefined, (method, p, id) => { if (id !== undefined) return no(a.rpc, id); if (method === 'session/update') a.on.get(p.sessionId)?.(p.update); }, () => { clearTimeout(a.off); if (aides.get(distro) === a) aides.delete(distro); }) }; aides.set(distro, a);
    }
    clearTimeout(a.off); a.off = setTimeout(() => { if (a.on.size) return aide(distro); aides.delete(distro); a.rpc.close(); }, 60000); await a.rpc.ready; return a;
  }

  // ---------- tài khoản, limit ----------
  const run = (distro, file, args, more) => bin.run({ distro, file, args, env: env(), ...more });
  // { on, email }: agy tự trả lời đã đăng nhập hay chưa
  const who_ = new Map();
  function account(distro) { const w = who_.get(distro); if (w && Date.now() - w.at < 60000) return w.p; const p = check(distro); who_.set(distro, { at: Date.now(), p }); p.then(x => { if (!x.on) who_.delete(distro); }); return p; }
  async function check(distro) { const b = await bin.find(distro); if (!b) return { on: false }; const r = await run(distro, b.file, ['login', '--status']).over; return { on: r.code === 0, email: r.code === 0 ? /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(r.out)?.[0] || '' : '' }; }
  // limit của gói, hỏi bằng "agy usage". Gemini và nhóm Claude, GPT trong gói Google tính riêng, nên giữ hai bộ số.
  const last = new Map(), KEEP = 20000;
  function limits(distro, force) {
    const l = last.get(distro); if (l && (l.busy || !force && Date.now() - l.at < KEEP)) return l.p; const x = { at: Date.now(), busy: true }; last.set(distro, x);
    return x.p = (async () => {
      const b = await bin.find(distro); if (!b) return null; const r = await run(distro, b.file, ['usage', '--json']).over; let j = null; try { j = JSON.parse(r.out.slice(r.out.indexOf('{'))); } catch { return null; }
      const out = {}; for (const g of j?.command?.data?.groups || []) for (const k of g.buckets || []) {
        if (typeof k.remaining_fraction !== 'number') continue; const box = /gemini/i.test(`${k.id} ${g.name}`) ? 'gem' : 'gem3', slot = k.window === '5h' ? 'five' : /week/i.test(k.window || '') ? 'week' : ''; if (!slot) continue;
        const reset = Math.max(0, Math.floor(Date.parse(k.reset_time) / 1000) || 0), pct = Math.min(100, Math.max(0, (1 - k.remaining_fraction) * 100)); if (!(out[box] ||= {})[slot] || out[box][slot].pct < pct) out[box][slot] = { pct, reset, mins: slot === 'five' ? 300 : 10080, at: Date.now() };
      }
      for (const [k, v] of Object.entries(out)) onUsage(v, `${k}:${distro}|`); return out;
    })().catch(() => null).finally(() => { x.busy = false; });
  }
  handle('gem:status', async distro => {
    const b = await bin.find(distro, true); if (!b) return { have: false }; if (b.old) return { have: true, old: b.version, on: false };
    const who = await account(distro); if (who.on) limits(distro); return { have: true, ...who, models: models_.get(distro) || [] };
  });
  // Đăng nhập là việc của "agy login": nó tự mở trình duyệt trên Windows. Ở nơi không mở được trình duyệt (WSL), hay khi bạn chọn dùng mã,
  // nó đưa ra địa chỉ để bạn đăng nhập rồi chép mã ở trang cuối về; app chỉ chuyển mã đó cho nó.
  const logins = new Map();
  handle('gem:login', async (distro, code) => {
    const b = await bin.find(distro, true); if (!b) return { error: T('Chưa có Antigravity CLI.') }; logins.get(distro)?.kill(); const paste = !!code || !!distro;
    return new Promise(ok => {
      const l = run(distro, b.file, ['login', ...(paste ? ['--no-browser'] : [])], { hold: true, ms: 15 * 60000, line: s => { const u = /https:\/\/[^\s"'<>]+/.exec(s)?.[0]; if (u && paste) ok({ url: u, paste: true }); } }); logins.set(distro, l);
      if (!paste) setTimeout(ok, 1200, { url: '' }); const wait = setTimeout(ok, 25000, { error: T('agy chưa đưa ra địa chỉ đăng nhập'), stuck: true });
      l.over.then(async r => {
        clearTimeout(wait); const mine = logins.get(distro) === l; if (mine) logins.delete(distro); const why = r.out.trim().split('\n').filter(x => !/https?:\/\//.test(x)).at(-1) || ''; ok(r.code === 0 ? { url: '', done: true } : { error: why || T('agy đã tắt.'), stuck: true });
        if (mine) { last.delete(distro); who_.delete(distro); send('ai:signed', 'gem', distro, r.code === 0 ? { ok: true } : { ok: false, late: r.late, error: r.late ? '' : why }); }
      });
    });
  });
  handle('gem:code', (distro, code) => { const l = logins.get(distro); if (!l) return false; l.type(String(code).trim()); return true; });
  handle('gem:cancel', distro => { const l = logins.get(distro); logins.delete(distro); l?.kill(); return true; });
  handle('gem:logout', async distro => { const b = await bin.find(distro); const r = b && await run(distro, b.file, ['logout']).over; who_.delete(distro); last.delete(distro); return r?.code === 0 ? {} : { error: r?.out.trim() || '' }; });

  // ---------- model và các tùy chọn khác ----------
  // agy chỉ cho biết mức effort của model đang dùng, nên mức của từng model được nhớ lại dần
  const models_ = new Map(), levels = new Map();
  function learn(c, opts) {
    if (!opts) return; const o = c.opts = M.options(opts), k = c.wsl?.distro || ''; if (!o.model) return; if (!c.first) c.first = o.model.now;
    levels.set(o.model.now, { list: (o.level?.list || []).map(x => x.as), now: o.level?.list.find(x => x.value === o.level.now)?.as || '' });
    const row = m => ({ value: m.value, displayName: m.name || m.value, description: m.description || '', resolvedModel: m.value, supportedEffortLevels: levels.get(m.value)?.list || [], effort: levels.get(m.value)?.now || '' }), own = o.model.list.find(m => m.value === c.first) || o.model.list[0];
    c.models = own ? [{ ...row(own), value: 'default' }, ...o.model.list.map(row)] : []; models_.set(k, c.models); c.now = o.model.now;
  }
  const set = async (c, opt, value) => { if (!opt || opt.now === value) return; const r = await c.rpc.call('session/set_config_option', { sessionId: c.tid, configId: opt.id, value }); opt.now = value; learn(c, r?.configOptions); };
  const setModel = (c, v) => set(c, c.opts?.model, v || c.first);
  const setEffort = (c, v) => { const l = c.opts?.level, x = l?.list.find(x => x.as === v); return x ? set(c, l, x.value) : undefined; };
  // chế độ mà máy này không có (Auto cần vùng an toàn của hệ điều hành) thì về hỏi trước
  const can = (c, m) => !c.opts?.mode || c.opts.mode.list.includes(M.MODE[m]);
  const setMode = (c, m) => set(c, c.opts?.mode, M.MODE[can(c, m) ? m : 'default']);
  const effortNow = c => c.opts?.level?.list.find(x => x.value === c.opts.level.now)?.as || '';

  // ---------- mở phiên ----------
  const starting = new Map();
  handle('chat:start', o => { if (!starting.has(o.id)) starting.set(o.id, begin(o).finally(() => starting.delete(o.id))); return starting.get(o.id); });
  async function begin({ id, cwd, model, mode, effort, resume, forkAt, take }) {
    if (chats.has(id)) return { ok: true };
    const was = take && chats.get(take)?.init ? chats.get(take) : !forkAt && old(resume); if (was) return adopt(was, id);      // take: phiên Claude vừa mở để giao việc
    const twin = resume && !forkAt && [...chats.values()].find(c => c.sid === resume && !c.init); if (twin && await opened(twin)) return begin({ id, cwd, model, mode, effort, resume, forkAt });
    const { w, distro, dir } = place(cwd);
    if (w && !await wsl.probe(distro)) return { error: T`Không gọi được WSL (${distro}). Thử mở ${distro} trong terminal một lần rồi quay lại.` };
    if (!await isDir(cwd)) return { error: w ? T`Folder không còn ở đây: ${dir} (${distro})` : T`Folder không còn ở đây: ${cwd}` };
    const b = await bin.find(distro, true); if (!b) return { error: 'cli', need: 'cli' }; if (b.old) return { error: 'old', need: 'old', version: b.version };
    // phiên cũ thì đọc sẵn nội dung, vì mở xong là không đọc lại được nữa
    const had = resume ? await read(resume, cwd).catch(() => null) : null, signed = account(distro);
    const c = { ...blank(), id, cwd, wsl: w, ai: 'gem', sid: forkAt ? null : resume || null, tid: '', turnId: '', model: model && model !== 'default' ? model : '', effort: effort || '', mode: M.MODE[mode] ? mode : 'default', box: [], out: 0, back: new Map(), agents: new Map(), last: '', files: new Set(), job: null, watch: [], log: [], commands: [] };
    if (HANDED.test(id)) Object.assign(c, { seen: false, away: true });
    chats.set(id, c); let turn = had?.turn || 0;
    c.rpc = open(b.file, w, dir, (method, p, rid) => rid !== undefined ? request(c, method, p, rid) : notice(c, method, p), error => { drop(c, error); if (chats.get(c.id) !== c) return; clearTimeout(c.off); chats.delete(c.id); if (!c.init) return; if (c.away) onIdle({ sid: c.sid, cwd: c.cwd, at: Date.now(), bad: true, text: error }); send('chat:end', c.id, error); });
    try {
      const hi = await c.rpc.ready, base = { cwd: dir, mcpServers: [] }; let call = ['session/new', base];
      if (forkAt) {
        const i = had?.messages.findIndex(m => m.uuid === forkAt) ?? -1, key = forkAt.split('/')[0]; if (i < 0) throw new Error(T('Không tìm thấy chỗ nối.')); let end = i; while (had.messages[end + 1]?.uuid.split('/')[0] === key) end++;
        const mid = had.messages.slice(0, end + 1).filter(m => m.mid && m.uuid.split('/')[0] === key).at(-1)?.mid; if (!mid) throw new Error(T('agy không quay lại được tới đúng chỗ này.'));
        c.log = had.messages.slice(0, end + 1); turn = Number(key.slice(1)) || 0; call = ['session/fork', { sessionId: idOf(resume), ...base, _meta: { jetbrains: { air: { fork: { messageId: mid } } }, 'jetbrains.air.fork': { messageId: mid } } }];
      } else if (resume) { c.log = had?.messages || []; const can = hi?.agentCapabilities?.sessionCapabilities?.resume; c.mute = !can; call = [can ? 'session/resume' : 'session/load', { sessionId: idOf(resume), ...base }]; }
      const go = () => c.rpc.call(call[0], call[1], 120000); let r;
      try { r = await go(); } catch (e) {
        if (e.code === GONE) throw new Error(T('Phiên này không còn trong máy.')); if (e.code !== LOGIN) throw e;
        // có khi agy đã đăng nhập sẵn mà tiến trình này chưa nạp; chưa đăng nhập thì để bạn bấm, vì gọi tiếp là nó tự mở trình duyệt
        if (!(await signed).on) { stop(id); return { error: 'login', need: 'login' }; } await c.rpc.call('authenticate', { methodId: 'oauth-personal' }, 60000); r = await go();
      }
      c.mute = false; c.tid = r?.sessionId || idOf(resume); c.pid = c.rpc.pid; learn(c, r?.configOptions); let modeError = '';
      if (c.model) await setModel(c, c.model).catch(() => { c.model = ''; }); if (c.effort) await setEffort(c, c.effort)?.catch(() => { c.effort = ''; });
      if (!can(c, c.mode)) { modeError = T('máy này chưa dùng được'); c.mode = 'default'; } await setMode(c, c.mode).catch(e => { modeError = e.message; c.mode = 'default'; });
      c.rd = M.reader({ out: m => emit(c, m), flow: event => emit(c, { type: 'stream_event', event }), win: process.platform === 'win32' && !w, model: () => c.now }); c.rd.at(turn);
      const who = await signed; limits(distro); if (chats.get(c.id) !== c) return { error: T('agy đã tắt.') };
      settle(c); return c.init = { ok: true, ai: 'gem', mode: c.mode, modeAsked: mode, modeError, modelNow: c.now, effortNow: effortNow(c), ultraOk: false, account: { email: who.email, plan: '' }, models: c.models || [], commands: c.commands };
    } catch (e) { const err = M.tell(e); stop(id); return { error: err }; }
  }
  const { hand, open: open_, opened, drop } = require('./hand')({ chats, calls, data, place, sidOf, begin, pump, begun, finish });      // Claude giao việc sang
  function stop(id) { const c = chats.get(id); if (!c) return; c.closed = true; clearTimeout(c.off); clearTimeout(c.quiet); chats.delete(id); c.over?.(); drop(c); c.rpc?.close(); onStop(); }

  // ---------- gửi tin ----------
  // Đang chạy thì chen vào lượt đang chạy, rảnh thì mở lượt mới. Đi lần lượt từng tin để không lẫn thứ tự.
  const idle = c => c.turnId ? new Promise(ok => { c.over = ok; }) : null;
  async function pump(c) {
    if (c.pumping) return; c.pumping = true;
    while (c.box.length && !c.closed) {
      if (c.ending) await c.ending; const x = c.box[0]; if (!x) break; if (c.turnId && (x.job || c.stray)) { await idle(c); continue; } c.box.shift();
      if (!c.turnId) {
        c.job = x.job || null; const at = x.mode || c.mode;
        try { if (c.dirty) { if (c.model !== undefined) await setModel(c, c.model); if (c.effort) await setEffort(c, c.effort); c.dirty = false; } await setMode(c, at); } catch (e) { if (!c.closed) finish(c, { error: { message: M.tell(e) } }); continue; }
        if (c.closed) break; c.rd.mine(); begin_(c); if (x.uuid && c.queued.has(x.uuid)) emit(c, { type: 'command_lifecycle', state: 'started', command_uuid: x.uuid });
      } else { const said = c.rd.seal(); if (said) c.last = said; c.rd.mine(); if (c.queued.has(x.uuid)) emit(c, { type: 'command_lifecycle', state: 'started', command_uuid: x.uuid }); }
      if (!HIDE.test(x.uuid) && /^(ban|giao)-/.test(x.uuid)) emit(c, { type: 'user', uuid: x.uuid, message: { role: 'user', content: x.input.map(b => ({ type: 'text', text: b.text })) }, ...(HANDED.test(x.uuid) ? { origin: { kind: 'claude' } } : {}) });
      ask(c, x.input);
    }
    c.pumping = false;
  }
  const blocks = input => input.map(b => b.type === 'image' ? { type: 'image', mimeType: b.mime, data: b.data } : { type: 'text', text: b.text });
  function ask(c, input) {
    const turn = c.turnId, back = (r, e) => { if (c.turnId !== turn) return; c.out--; if (e) c.fail = e; else c.why = r?.stopReason; if (!c.out) ended(c); };
    c.out++; c.rpc.call('session/prompt', { sessionId: c.tid, prompt: blocks(input) }, 0).then(r => back(r), e => back(null, e));
  }
  handle('chat:send', (id, { uuid, text = '', images, auto }) => {
    const c = chats.get(id); if (!c) return false;
    const key = auto ? 'nah-tiep-' + uuid : uuid, input = [...(images || []).map(i => ({ type: 'image', mime: i.type, data: i.data })), ...(text ? [{ type: 'text', text }] : [])];
    if (c.turn) c.queued.add(key); else { c.tail = []; c.last = ''; } begun(c);
    const m = { type: 'user', uuid: key, message: { role: 'user', content: input.map(b => b.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: b.mime, data: b.data } } : b) }, ...(auto ? { origin: { kind: 'auto-continuation' } } : {}) }; c.tail.push(m); c.log.push(m);
    c.box.push({ uuid: key, input }); pump(c); return true;
  });
  function say(c, text, who = 'ban') { begun(c); c.box.push({ uuid: who + '-' + crypto.randomUUID(), input: [{ type: 'text', text }] }); pump(c); }
  handle('chat:interrupt', async id => {
    const c = chats.get(id); if (!c) return; for (const x of c.box.splice(0)) x.job?.done({ status: 'stopped' }); if (!c.turnId) { if (c.turn && !c.pumping) finish(c, {}); return; }
    c.cut = true; for (const a of [...c.asks.values()]) a.gone?.(); c.rpc.put({ method: 'session/cancel', params: { sessionId: c.tid } }); if (c.stray) return ended(c); const turn = c.turnId; setTimeout(() => { if (c.turnId === turn) ended(c); }, 8000);
  });

  // ---------- một lượt ----------
  function begin_(c, stray) {
    c.turnId = crypto.randomUUID(); c.stray = !!stray; c.sid = sidOf(c.tid); c.last = ''; c.files.clear(); c.fail = null; c.why = ''; c.cut = false; c.out = 0; if (c.wish) { send('chat:title', c.id, c.title = c.wish); c.wish = ''; }
    begun(c); emit(c, { type: 'system', subtype: 'init', session_id: c.sid, model: c.now }); c.rd.begin();
  }
  // việc nền xong là agy tự nói tiếp mà không cần tin nào: coi là một lượt, im một lúc thì coi như hết lượt
  function wake(c) { if (!c.turnId) begin_(c, true); if (!c.stray) return; clearTimeout(c.quiet); c.quiet = setTimeout(() => { if (!c.stray || !c.turnId) return; if (c.asks.size || [...c.rd.tools.values()].some(s => s.uid && !s.over && !c.back.has(s.toolCallId))) return wake(c); ended(c); }, 4000); }
  function jobs(c) { emit(c, { type: 'system', subtype: 'background_tasks_changed', tasks: [...c.back.values()].map(b => ({ task_id: b.id, task_type: 'local_bash', description: b.text })) }); }
  function notice(c, method, p) {
    if (method === '$/cancel_request') return void c.asks.get(String(p.requestId))?.gone(); if (method !== 'session/update' || c.mute) return; const u = p.update || {};
    // của agent phụ thì không vẽ lẫn vào hội thoại chính
    if (p.sessionId && c.tid && p.sessionId !== c.tid) return;
    switch (u.sessionUpdate) {
      case 'agent_message_chunk': if (!c.rd) return; wake(c); return c.rd.chunk('text', u);
      case 'agent_thought_chunk': if (!c.rd) return; wake(c); return c.rd.chunk('thinking', u);
      case 'tool_call': case 'tool_call_update': return c.rd ? tool(c, u) : undefined;
      case 'plan': if (!c.rd) return; wake(c); return c.rd.plan(u.entries);
      case 'usage_update': if (u.size) send('chat:ctx', c.id, c.ctx = { used: u.used || 0, max: u.size }); return;
      case 'session_info_update': if (u.title && !c.wish) send('chat:title', c.id, c.title = u.title); return;
      case 'available_commands_update': c.commands = (u.availableCommands || []).map(x => ({ name: x.name, description: x.description || '', argumentHint: x.input?.hint || '' })); if (c.init) { c.init.commands = c.commands; send('chat:msg', c.id, { type: 'system', subtype: 'commands', commands: c.commands }); } return;
      case 'config_option_update': learn(c, u.configOptions); return;
      case 'current_mode_update': { const m = M.BACK[u.currentModeId]; if (c.opts?.mode) c.opts.mode.now = u.currentModeId; if (m && !c.job && m !== c.mode && c.init) { c.mode = m; emit(c, { type: 'system', subtype: 'status', permissionMode: m }); } return; }
      case 'compaction_update': if (u.status === 'completed') c.rd?.note('compact_boundary'); else emit(c, { type: 'system', subtype: 'status', status: 'compacting' }); return;
      case 'notice': if (u.message || u.text) emit(c, { type: 'system', subtype: 'informational', level: 'notice', content: u.message || u.text }); return;
    }
  }
  function tool(c, u) {
    const known = c.back.has(u.toolCallId); if (!known) wake(c); const s = c.rd.tools.get(u.toolCallId), was = s?.over; if (known && s) s.over = false; const x = c.rd.tool(u); if (known && s && !x?.done) s.over = was;
    if (x?.done) { if (!x.done.error && /^(Write|Edit|Patch|Delete)$/.test(x.name)) for (const f of x.input.changes || [x.input]) if (f.file_path) c.files.add(f.file_path); if (c.back.delete(u.toolCallId)) jobs(c); }
  }
  const ended = c => c.ending ||= close_(c).finally(() => { c.ending = null; });
  async function close_(c) {
    const turn = c.turnId, cut = c.cut || c.why === 'cancelled'; clearTimeout(c.quiet); const said = c.rd.seal(); for (const m of c.log.slice(-40)) if (m.type === 'assistant' && !m.message.content.some(b => b.type !== 'text')) c.last = m.message.content.map(b => b.text).join('').trim(); if (said) c.last = said;
    const box = async () => { const got = await Promise.race([limits(c.wsl?.distro || '', true), new Promise(r => setTimeout(r, 6000))]); return Object.values((/gemini/i.test(c.now || '') ? got?.gem : got?.gem3) || {}).filter(x => x.pct >= 99.9 && x.reset).sort((a, b) => b.reset - a.reset)[0]; };
    let full; if (!cut && (c.fail ? M.limited(M.tell(c.fail)) : c.last.length < 600 && M.limited(c.last))) { full = await box(); if (full && !c.fail) c.fail = { message: c.last }; }      // hết limit có khi báo lỗi, có khi chỉ là một câu trả lời
    for (const a of [...c.asks.values()]) a.gone?.();
    // lệnh chưa xong mà lượt đã xong là lệnh chạy nền; bị dừng thì mọi thứ dừng theo
    let more = false; for (const s of c.rd.tools.values()) if (s.uid && !s.over) {
      s.over = true; const x = M.step({ ...s, status: 'failed' }, false); if (!x) continue; const cmd = !cut && !c.fail && x.input.command;
      if (cmd) { c.back.set(s.toolCallId, { id: s.toolCallId, text: cmd }); more = true; emit(c, { type: 'user', uuid: s.uid + '#n', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: s.toolCallId, content: 'Command running in background' }] }, tool_use_result: { backgroundTaskId: s.toolCallId } }); }
      else if (cut) emit(c, { type: 'user', uuid: s.uid + '#r', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: s.toolCallId, content: T('Đã dừng'), is_error: true }] } });
    }
    if (cut && c.back.size) { c.back.clear(); more = true; } if (more) jobs(c); c.turnId = ''; c.stray = false; c.out = 0;
    if (cut) emit(c, { type: 'user', uuid: turn + '/ngat', message: { role: 'user', content: '[Request interrupted by user]' } });
    await finish(c, { id: turn, status: cut ? 'interrupted' : '', full, error: cut ? null : c.fail || (c.why === 'refusal' ? { message: T('Gemini từ chối trả lời tin này.') } : c.why === 'max_tokens' ? { message: T('Câu trả lời quá dài nên bị cắt.') } : null) }); const f = c.over; c.over = null; f?.();
  }
  async function finish(c, turn) {
    const e = turn.error, distro = c.wsl?.distro || '', text = e ? M.tell(e) : '', hit = e ? M.limited(text) : null, full = turn.full; c.fail = null; if (!e) limits(distro);
    if (e?.code === LOGIN) emit(c, { type: 'assistant', error: 'authentication_failed', message: { role: 'assistant', model: '<synthetic>', content: [] } });
    else if (hit && (hit.reset || full)) {
      emit(c, { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: hit.reset || full.reset, rateLimitType: full?.mins === 300 ? 'five_hour' : full?.mins === 10080 ? 'seven_day' : '' } });
      emit(c, { type: 'assistant', uuid: (turn.id || crypto.randomUUID()) + '/loi', message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: "You've hit your usage limit" }] } });
    }
    const out = { status: e ? 'failed' : turn.status === 'interrupted' ? 'stopped' : 'done', reply: c.last || '', files: [...c.files], error: text }, job = c.job; c.job = null;
    emit(c, { type: 'result', ...(job ? { handed: true } : {}), is_error: !!e || turn.status === 'interrupted', result: c.last || '', errors: e ? [text] : [], ...(c.box.length || c.turnId ? { queued_turn_count: c.box.length || 1 } : {}) });
    c.end = out; job?.done(out); for (const f of c.watch.splice(0)) f(out); if (!c.title && c.sid) name(c);
  }
  // agy tự đặt tên phiên sau lượt đầu
  async function name(c) { const s = (await calls['chat:sessions'](c.cwd)).find(s => s.sid === c.sid); if (s && !c.title) send('chat:title', c.id, c.title = s.title); }

  // ---------- agy hỏi bạn ----------
  function raise(c, show, resolve, gone) {
    show = { always: [], defaultToNo: false, ...show }; const rid = show.rid, a = { show, resolve, gone: () => { if (!c.asks.delete(rid)) return; send('chat:askgone', c.id, rid); gone?.(); settle(c); } }; c.asks.set(rid, a); begun(c); send('chat:ask', c.id, show);
  }
  handle('chat:answer', (id, rid, a) => { const c = chats.get(id), ask = c?.asks.get(rid); if (!ask) return; c.asks.delete(rid); setTimeout(settle, 0, c); ask.resolve(a); });
  function request(c, method, p, id) {
    const rid = String(id), agent = !!p.sessionId && !!c.tid && p.sessionId !== c.tid, reply = result => c.rpc.put({ id, result }); if (!c.rd) return no(c.rpc, id); if (!agent && (method === 'session/request_permission' || method === 'elicitation/create')) wake(c);
    if (method === 'session/request_permission') {
      const t = p.toolCall || {}, opts = p.options || [], by = (...k) => opts.find(o => k.includes(o.kind)), pick = o => reply({ outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } }), lost = () => pick(null);
      const stopIt = a => { if (a.message) say(c, a.message); else calls['chat:interrupt'](c.id); };
      // câu hỏi trắc nghiệm của agy cũng đi đường này, mỗi lựa chọn là một câu trả lời
      if (/^interaction_/.test(t.toolCallId || '')) { const q = t.title || T('Chọn một'), s = c.rd.step('AskUserQuestion', { questions: [{ question: q, options: opts.map(o => ({ label: o.name })) }] }); return raise(c, { rid, agent, toolUseID: s.id, name: s.name, input: s.input }, a => { s.end(); const o = a.allow && opts.find(o => o.name === a.answers?.[q]); pick(o); if (!o) a.allow ? say(c, a.answers?.[q] || '') : stopIt(a); }, () => { s.end(); lost(); }); }
      if (!agent) tool(c, t); const s = c.rd.tools.get(t.toolCallId), x = M.step({ ...(agent ? t : s || t), status: '' }, process.platform === 'win32' && !c.wsl) || { name: 'Confirm', input: { server: 'Gemini', message: t.title || '' } }, always = by('allow_always'), risk = always?._meta?.['agy.security.warning'];
      return raise(c, { rid, agent, toolUseID: t.toolCallId, name: x.name, input: x.input, always: always ? [{ type: 'addRules', theirs: /^(always allow|allow always)$/i.test(always.name.trim()) ? '' : always.name, rules: [] }] : [], reason: risk?.message || '' }, a => {
        if (a.allow) return pick(a.always ? always : by('allow_once') || opts[0]); pick(by('reject_once', 'reject_always')); stopIt(a);
      }, lost);
    }
    if (method === 'elicitation/create') {
      const none = a => reply({ action: a?.message ? 'decline' : 'cancel' }), stopIt = a => { none(a); if (a.message) say(c, a.message); };
      if (p.mode === 'url') return raise(c, { rid, agent, name: 'WebFetch', input: { url: p.url }, reason: p.message || '' }, a => { if (!a.allow) return stopIt(a); send('open:url', p.url); reply({ action: 'accept' }); }, none);
      const f = M.form(p); if (!f.questions.length) return raise(c, { rid, agent, name: 'Confirm', input: { server: 'Gemini', message: p.message || '' } }, a => a.allow ? reply({ action: 'accept', content: {} }) : stopIt(a), none);
      const s = c.rd.step('AskUserQuestion', { questions: f.questions }); return raise(c, { rid, agent, toolUseID: s.id, name: s.name, input: s.input }, a => { s.end(); if (a.allow) reply({ action: 'accept', content: f.answer(a.answers) }); else stopIt(a); }, () => { s.end(); none(); });
    }
    no(c.rpc, id);
  }

  // ---------- đổi giữa chừng ----------
  handle('chat:model', async (id, model) => { const c = chats.get(id); if (!c) return {}; c.model = model === 'default' ? '' : model; if (c.turnId) { c.dirty = true; return {}; } try { await setModel(c, c.model); c.effort = ''; return { models: c.models, modelNow: c.now, effortNow: effortNow(c) }; } catch (e) { return { error: M.tell(e) }; } });
  handle('chat:effort', async (id, v) => { const c = chats.get(id); if (!c) return {}; c.effort = v || ''; if (c.turnId) { c.dirty = true; return {}; } try { await setEffort(c, v); return {}; } catch (e) { return { error: M.tell(e) }; } });
  handle('chat:mode', async (id, v) => { const c = chats.get(id); if (!c || !M.MODE[v]) return { mode: v }; if (!can(c, v)) return { mode: c.mode, error: T('máy này chưa dùng được') }; try { if (!c.job) await setMode(c, v); c.mode = v; return { mode: v }; } catch (e) { return { mode: c.mode, error: M.tell(e) }; } });
  handle('chat:state', id => { const c = chats.get(id); return c ? { effort: c.effort || effortNow(c), ultracodeAvailable: false } : { error: T('Phiên chưa chạy.') }; });
  handle('chat:stop', id => stop(id));
  handle('chat:rewind', () => ({ canRewind: false }));
  for (const [k, v] of [['remote', { state: 'off' }], ['flags', {}], ['style', {}], ['mcpset', {}], ['mcp', []], ['stoptask', {}]]) handle('chat:' + k, () => v);

  // ---------- lịch sử ----------
  handle('chat:sessions', async (cwd, all) => {
    try {
      const { distro, dir } = place(cwd), a = await aide(distro); if (!a) return []; const out = [];
      for (let cursor, i = 0; i < (all ? 50 : 1); i++) { const r = await a.rpc.call('session/list', { cwd: dir, ...(cursor ? { cursor } : {}) }); out.push(...(r.sessions || [])); cursor = r.nextCursor; if (!cursor) break; }
      return out.filter(s => s.title?.trim()).map(s => ({ sid: sidOf(s.sessionId), ai: 'gem', title: s.title.trim().split('\n')[0].slice(0, 200), time: Date.parse(s.updatedAt) || 0 })).sort((x, y) => y.time - x.time);
    } catch { return []; }
  });
  // Nội dung một phiên: agy phát lại cả phiên vào tiến trình phụ rồi đóng nó. Phiên đang mở thì app đã có sẵn.
  const reading = new Map();
  function read(sid, cwd, raw) {
    const on = !raw && [...chats.values()].find(c => c.init && c.sid === sid); if (on) return Promise.resolve({ messages: on.log, turn: on.rd.turn() }); const key = `${sid} ${!!raw}`, r = reading.get(key); if (r) return r;
    const p = (async () => {
      const { w, distro, dir } = place(cwd), a = await aide(distro); if (!a) throw new Error(T('Chưa có Antigravity CLI.')); const id = idOf(sid), got = []; a.on.set(id, u => got.push(u));
      try { await a.rpc.call('session/load', { sessionId: id, cwd: dir, mcpServers: [] }, 120000); } catch (e) { throw e.code === GONE ? new Error(T('Phiên này không còn trong máy.')) : e; } finally { a.on.delete(id); a.rpc.call('session/close', { sessionId: id }).catch(() => {}); }
      const h = M.replay(got, process.platform === 'win32' && !w); return raw ? h : { ...h, messages: h.messages.map(m => ({ ...m, message: light(m.message) })) };
    })(); reading.set(key, p); const off = () => setTimeout(() => reading.delete(key), 15000); p.then(off, () => reading.delete(key)); return p;      // mở tab là đọc hai lần liền nhau: để hiện, rồi để nối
  }
  handle('chat:history', async (sid, cwd, full, before) => {
    try { const p = page((await read(sid, cwd)).messages, full, before); return p || { error: T('Không tìm thấy chỗ nối.'), messages: [] }; } catch (e) { return { error: M.tell(e), messages: [] }; }
  });
  let asking = 0;
  handle('chat:search', async (cwd, q, key) => {
    const me = ++asking, S = require('./search'), m = q && S.matcher(q); if (!m?.words.length) return me === asking;
    for (const s of await calls['chat:sessions'](cwd, true)) {
      if (me !== asking) return false; const got = [], h = await read(s.sid, cwd).catch(() => null);
      for (const x of h?.messages || []) { if (x.origin || !/^(user|assistant)$/.test(x.type) || x.message.model === '<synthetic>') continue; const c = x.message.content, text = typeof c === 'string' ? '' : c.filter(b => b.type === 'text').map(b => b.text).join('\n'), f = S.hit(text, m, { uuid: x.uuid, me: x.type === 'user', time: s.time }); if (f) got.push(f); }
      if (got.length && me === asking) send('chat:found', key, { sid: s.sid, n: got.length, hits: S.best(got) });
    } return me === asking;
  });
  handle('chat:pics', async (sid, cwd, tool) => { try { for (const m of (await read(sid, cwd, true)).messages) for (const b of Array.isArray(m.message?.content) ? m.message.content : []) if (b.type === 'tool_result' && b.tool_use_id === tool && Array.isArray(b.content)) return b.content.filter(x => x.type === 'image').map(x => ({ type: x.source.media_type, data: x.source.data })); } catch {} return []; });
  handle('chat:rename', () => {});      // agy không cho đổi tên từ ngoài; tên bạn đặt thì tab giữ

  return { calls, chats, stop, busy, loose, live, hand, open: open_, has: async cwd => { const b = await bin.find(place(cwd).distro); return !!b && !b.old; }, warm: () => {}, stopAll: () => { for (const id of [...chats.keys()]) stop(id); for (const l of logins.values()) l.kill(); for (const a of aides.values()) { clearTimeout(a.off); a.rpc.close(); } aides.clear(); } };
};
module.exports.TAG = TAG;
