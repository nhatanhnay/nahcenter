'use strict';
// Bảng "Hoạt động": RAM, CPU, card phiên đang dùng, sơ đồ agent, và các file phiên đó làm ra (outs.js).
// Agent phụ chạy chung một tiến trình với phiên, nên không có con số RAM hay CPU riêng cho từng agent.
// Thứ đo được riêng là các lệnh mỗi agent đang chạy; phần còn lại là phần dùng chung của Claude Code.
let mapShare = 0.5, mapTop = 0;                    // bảng rộng bằng nửa khung; mapTop là phần cao của RAM và agent khi bạn kéo vạch chia
const fmtMB = kb => kb >= 1048576 * 0.95 ? `${(kb / 1048576).toLocaleString(LOC.num, { maximumFractionDigits: kb >= 10485760 ? 0 : 1 })} GB` : `${Math.round(kb / 1024).toLocaleString(LOC.num)} MB`;
const fmtTok = n => n >= 1000 ? T`${(n / 1000).toLocaleString(LOC.num, { maximumFractionDigits: n >= 100000 ? 0 : 1 })}k token` : T`${n || 0} token`;
const fmtMs = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? T`${s} giây` : s < 3600 ? T`${Math.floor(s / 60)} phút ${s % 60 ? s % 60 + T(' giây') : ''}`.trim() : T`${Math.floor(s / 3600)} giờ ${Math.floor(s % 3600 / 60)} phút`; };
const isAgent = n => n === 'Agent' || n === 'Task';
const running = t => [...t.agents.values()].filter(a => a.state === 'run'), busyAgents = t => running(t).length + helpers(t).filter(a => a.state === 'run').length;      // cả ChatGPT, Gemini đang làm việc Claude giao

// ================= theo dõi agent và lệnh =================
function agentSeen(t, id, input = {}, o = {}) {
  let a = t.agents.get(id);
  if (!a) { a = { id, name: '', state: o.old ? 'old' : 'run', start: Date.now(), steps: 0, tokens: 0, act: '', parent: o.parent || null }; t.agents.set(id, a); }
  a.name = input.description || a.name; a.type = input.subagent_type || a.type; if (input.model) a.model = a.model || pretty(input.model) || input.model;
  return a;
}
function agentEnd(t, a, state, u = {}) {
  if (u.total_tokens || u.totalTokens) a.tokens = u.total_tokens || u.totalTokens;
  if (u.tool_uses || u.totalToolUseCount) a.steps = u.tool_uses || u.totalToolUseCount;
  a.ms = u.duration_ms || u.totalDurationMs || a.ms || (a.start ? Date.now() - a.start : 0);
  a.state = state; a.act = '';
  for (const c of t.cmds.values()) if (c.owner === a.id && !c.bg) c.on = false;
}
const byTask = (t, id) => id && [...t.agents.values()].find(a => a.taskId === id);
function cmdSeen(t, id, input, owner) { if (!t.cmds.has(id)) t.cmds.set(id, { id, text: '', on: true }); const c = t.cmds.get(id); c.text = input.command || c.text; c.desc = input.description || c.desc; if (owner !== undefined) c.owner = owner; return c; }
function trackResult(t, id, data, text, error, old) {
  outsChanged(t);
  const c = t.cmds.get(id); if (c) { if (data?.backgroundTaskId || (!data && /^Command running in background/.test(text || ''))) { c.bg = true; c.taskId ||= data?.backgroundTaskId; if (old) c.on = false; } else c.on = false; }
  const a = t.agents.get(id); if (!a) return false; a.taskId ||= /agentId:\s*([\w-]+)/.exec(text || '')?.[1];
  if (data?.status === 'async_launched' || /^Async agent launched/.test(text || '')) { a.bg = true; if (old) a.state = 'stop'; if (data?.resolvedModel) a.model = pretty(data.resolvedModel); return true; }
  const n = k => +(new RegExp(`${k}(?::|>) *(\\d+)`).exec(text || '')?.[1] || 0);
  agentEnd(t, a, error ? 'bad' : 'ok', data?.totalTokens ? data : { total_tokens: n('total_tokens') || n('subagent_tokens'), tool_uses: n('tool_uses'), duration_ms: n('duration_ms') || (old ? 1 : 0) });
  if (data?.resolvedModel) a.model = pretty(data.resolvedModel);
  return false;
}
// kết quả của agent chạy nền tới sau, qua thông báo riêng
function agentReport(t, id, status, text) { const x = t.tools.get(id); if (x) { x.result = { error: status === 'failed', text: text || '', data: {} }; x.denied = false; drawTool(t, x); } }
function trackTask(t, m) {
  if (m.subtype === 'background_tasks_changed') {
    const live = new Set((m.tasks || []).map(x => x.task_id));
    for (const c of t.cmds.values()) if (c.bg && c.on && c.taskId && !live.has(c.taskId)) c.on = false;
  } else if (m.subtype === 'task_started') {
    const owner = byTask(t, m.parent_task_id)?.id ?? null;
    if (m.task_type === 'local_agent' && m.tool_use_id) { const a = agentSeen(t, m.tool_use_id, { description: m.description, subagent_type: m.subagent_type }, { parent: owner }); a.taskId = m.task_id; a.bg = m.is_backgrounded; if (a.state !== 'run') { a.state = 'run'; a.start = Date.now(); a.ms = 0; } }
    else if (m.task_type === 'local_bash' && m.tool_use_id) { const c = cmdSeen(t, m.tool_use_id, { description: m.description }, owner || t.cmds.get(m.tool_use_id)?.owner || null); c.taskId = m.task_id; if (m.is_backgrounded) c.bg = true; }
  } else if (m.subtype === 'task_progress') { const a = byTask(t, m.task_id); if (a && m.usage) { a.tokens = m.usage.total_tokens; a.steps = m.usage.tool_uses; } }
  else if (m.subtype === 'task_updated') {
    const a = byTask(t, m.task_id), c = [...t.cmds.values()].find(c => c.taskId === m.task_id), s = m.patch?.status;
    if (m.patch?.is_backgrounded) { if (a) a.bg = true; if (c) c.bg = true; }
    if (['completed', 'failed', 'killed'].includes(s)) { if (a) agentEnd(t, a, { completed: 'ok', failed: 'bad', killed: 'stop' }[s]); if (c) c.on = false; }
  } else if (m.subtype === 'task_notification') {
    const a = t.agents.get(m.tool_use_id) || byTask(t, m.task_id), c = t.cmds.get(m.tool_use_id); if (c) c.on = false;
    if (a) { agentEnd(t, a, { completed: 'ok', failed: 'bad', stopped: 'stop' }[m.status] || 'ok', m.usage); if (a.bg) agentReport(t, a.id, m.status, m.summary); }
  }
  mapChanged(t);
}
function trackSub(t, m) {
  const a = t.agents.get(m.parent_tool_use_id); if (!a) return;
  if (m.type === 'assistant') {
    const model = m.message?.model; if (model && model !== '<synthetic>') a.model = pretty(model);
    for (const c of m.message?.content || []) if (c.type === 'tool_use') {
      a.steps++; a.act = brief(byId(t.pid), { name: c.name, input: c.input || {} });
      if (c.name === 'Bash' || c.name === 'PowerShell') cmdSeen(t, c.id, c.input || {}, a.id);
      if (isAgent(c.name)) agentSeen(t, c.id, c.input, { parent: a.id });
    } else if (c.type === 'text' && c.text.trim()) a.act = T('Đang viết kết quả');
  } else for (const c of Array.isArray(m.message?.content) ? m.message.content : []) if (c.type === 'tool_result') trackResult(t, c.tool_use_id, m.tool_use_result, textOf(c.content), c.is_error);
  mapChanged(t);
}
// lượt chính dừng: agent không chạy nền thì cũng dừng theo
function agentsHalt(t, all) { for (const a of t.agents.values()) if (a.state === 'run' && (all || (!a.bg && t.agents.get(a.parent)?.state !== 'run'))) agentEnd(t, a, 'stop'); for (const c of t.cmds.values()) if (all || (!c.bg && t.agents.get(c.owner)?.state !== 'run')) c.on = false; mapChanged(t); }

// ================= RAM =================
const bare = s => s.replace(/[\s'"\\]+/g, '');
function split(t, m) {
  const root = m.procs[0], kids = m.procs.filter(p => p.ppid === root.pid), add = (a, b) => ({ kb: a.kb + b.kb, cpu: a.cpu + (b.cpu || 0), card: a.card || !!b.card }), none = { kb: 0, cpu: 0, card: false };
  const sum = pid => m.procs.filter(x => x.ppid === pid).reduce((n, x) => add(n, sum(x.pid)), add(none, m.procs.find(x => x.pid === pid)));
  const on = [...t.cmds.values()].filter(c => c.on), cmds = on.filter(c => c.text).sort((a, b) => b.text.length - a.text.length), blind = on.filter(c => !c.text), use = new Map(), other = [], shells = [];
  for (const k of kids) { const line = bare(k.cmd), c = cmds.find(c => line.includes(bare(c.text))), n = sum(k.pid); if (c) use.set(c.id, add(use.get(c.id) || none, n)); else if (/shell-snapshots|snapshot-(bash|zsh)/.test(k.cmd)) shells.push(n); else other.push({ kb: n.kb, name: procName(k.cmd) }); }
  // agent lồng sâu chỉ báo tên việc, không báo câu lệnh: chỉ gán khi chắc chắn là một đối một
  let loose = shells.reduce(add, none); if (shells.length === 1 && blind.length === 1) { use.set(blind[0].id, loose); loose = none; }
  const cmd = [...use.values()].reduce((a, b) => a + b.kb, loose.kb), rest = other.reduce((a, b) => a + b.kb, 0), all = m.procs.reduce(add, none);
  return { total: root.kb + cmd + rest, core: root.kb, cmd, rest, other, use, cpu: m.procs.some(x => x.cpu != null) ? all.cpu : null, card: all.card, mem: m.total, free: m.free };
}
// "120 MB · 12% · card" của một lệnh
const usageOf = n => n?.kb ? [fmtMB(n.kb), n.cpu >= 0.05 ? pctOf(n.cpu) : '', n.card ? T('card') : ''].filter(Boolean).join(' · ') : '…';
function procName(cmd) {
  const w = cmd.split(/\s+/).filter(x => x && !x.startsWith('-')).map(x => x.replace(/\\/g, '/').split('/').pop().replace(/\.(exe|cmd|js|mjs|cjs)$/i, ''));
  return (/^(node|python3?|bash|sh|npx|npm|uvx?|bun|deno|cmd|powershell|pwsh)$/i.test(w[0] || '') ? w.find((x, i) => i && !/^(exec|run|c|index|main|cli|server)$/i.test(x)) || w[0] : w[0] || T('tiến trình')).slice(0, 40);
}
let sampling = false;
async function sample(t) {
  if (sampling || !t?.live) return; sampling = true;
  try { const m = await nah.chatRam(t.id); t.ram = m ? split(t, m) : t.live ? { none: true } : null; } finally { sampling = false; }
  if (terms.has(t.id)) { drawMapButton(t); if (t.map) drawMap(t); }
}
setInterval(() => {
  const t = curTerm(activeProject()); if (document.hidden || t?.kind !== 'chat' || !t.live) return;
  if (t.map) sample(t);                             // không mở sơ đồ thì sampleAll đo chung mỗi 10 giây
}, 2000);

// nút trên đầu khung: số agent đang chạy và tổng RAM
function drawMapButton(t) {
  const b = t.bMap; if (!b) return;
  const n = busyAgents(t), s = [n ? T`${n} agent` : 'Agent', t.ram?.total ? fmtMB(t.ram.total) : ''].filter(Boolean).join(' · ');
  if (b.lastChild.textContent !== s) b.lastChild.textContent = s; b.classList.toggle('live', n > 0); b.setAttribute('aria-pressed', !!t.map);
}
let mapTick = 0;
function mapChanged(t) { if (mapTick) return; mapTick = setTimeout(() => { mapTick = 0; reportUsed(); for (const x of terms.values()) if (x.kind === 'chat') { drawMapButton(x); if (x.map) drawMap(x); } }, 120); }

// ================= bảng =================
function toggleMap(t) { if (t.map) { const v = t.map.out.view; if (outsOf(t).cur) outsOf(t).cur.pos = v.stage.scrollTop; putIn(v, el('i')); t.map.el.remove(); t.map.watch.disconnect(); t.map = null; drawMapButton(t); scroll(t); return t.focus(); } buildMap(t); drawMap(t); drawOuts(t); outsChanged(t); if (outsOf(t).cur) pickSide(t, outsOf(t).cur); sample(t); drawMapButton(t); scroll(t); }
function buildMap(t) {
  const e = el('aside', 'map'); e.setAttribute('aria-label', T('Hoạt động')); e.style.width = `calc(${mapShare * 100}% - 4px)`;
  const top = el('div', 'maphead'), grip = el('div', 'grip'), sum = el('div', 'msum'), wrap = el('div', 'mwrap'), cv = el('div', 'mcv'), left = el('div', 'mleft'), right = el('div', 'mright');
  top.append(el('h3', '', T('Hoạt động')), el('span', 'grow'), iconBtn('x', T('Đóng'), () => toggleMap(t)));
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lines.setAttribute('class', 'medges'); lines.setAttribute('aria-hidden', 'true');
  const upper = el('div', 'mupper'), bar = el('div', 'hgrip'); if (mapTop) upper.style.height = mapTop * 100 + '%';
  cv.append(lines, left, right); wrap.append(cv); upper.append(top, sum, wrap);
  grip.onpointerdown = d => {
    grip.setPointerCapture(d.pointerId); const x0 = d.clientX, w0 = e.offsetWidth;
    grip.onpointermove = m => { const all = e.parentNode.clientWidth; mapShare = (Math.max(360, Math.min(all - 388, w0 + x0 - m.clientX)) + 4) / all; e.style.width = `calc(${mapShare * 100}% - 4px)`; };
    grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; nah.save({ mapShare }); };
  };
  bar.onpointerdown = d => {
    bar.setPointerCapture(d.pointerId); const y0 = d.clientY, h0 = upper.offsetHeight;
    bar.onpointermove = m => { mapTop = Math.max(0.12, Math.min(0.8, (h0 + m.clientY - y0) / e.clientHeight)); upper.style.height = mapTop * 100 + '%'; };
    bar.onpointerup = () => { bar.onpointermove = bar.onpointerup = null; nah.save({ mapTop }); };
  };
  const watch = new ResizeObserver(() => edges(t)); wrap.onscroll = () => edges(t);
  t.map = { el: e, sum, left, right, lines, wrap, nodes: new Map(), watch, old: false }; const low = buildOuts(t); low.prepend(bar); e.append(grip, upper, low); t.host.closest('.pane')?.append(e); watch.observe(cv); watch.observe(left); watch.observe(right);
}
// biểu tượng trạng thái nằm ở đầu nhánh
const AICON = { ok: 'check', old: 'check', bad: 'x', stop: 'stop', proc: 'terminal' };
function stateIcon(state) { const i = el('span', 'mico'); if (AICON[state]) i.append(svg(AICON[state])); i.title = STATE[state] || ''; return i; }
const STATE = { run: T('Đang chạy'), ok: T('Xong'), bad: T('Lỗi'), stop: T('Đã dừng'), old: T('Xong') };
function drawMap(t) {
  const M = t.map, r = t.ram, all = [...helpers(t), ...t.agents.values()], run = all.filter(a => a.state === 'run');
  // tổng quan
  const live = run.length, done = all.length - live;
  const inWsl = !!byId(t.pid).wsl, stats = el('div', 'mstats');
  const stat = (name, v, more, title) => { const e = el('div', 'mstat'), n = el('div'); n.append(el('b', '', v)); if (more) n.append(el('span', 'dim', more)); e.append(el('span', 'dim', name), n); e.title = title || ''; stats.append(e); };
  M.sum.className = 'msum ' + (inWsl ? 'wsl' : 'win'); M.sum.replaceChildren(stats);
  if (!r?.total) stat('RAM', '–', !t.live ? T('phiên chưa chạy') : r?.none ? T('không đo được phiên này') : T('đang đo'));
  else {
    stat('RAM', fmtMB(r.total), '', T`${inWsl ? 'WSL' : 'Windows'} còn trống ${fmtMB(r.free)} trong ${fmtMB(r.mem)}`);
    stat('CPU', r.cpu === null ? '–' : pctOf(r.cpu), '', T('Phần của phiên này trong toàn bộ CPU của máy, tính cả các lệnh phiên đang chạy'));
    // Card là của cả máy, Windows cũng dùng, nên chỉ hiện khi chính phiên này có lệnh đang mở card.
    // Driver không cho biết riêng từng tiến trình trong WSL chiếm bao nhiêu, nên VRAM vẫn là của cả card và ghi rõ như vậy.
    if (r.card) for (const c of cards_) stat(T`Card - ${c.name}`, c.total ? heavy(c.mem) : pctOf(c.use), c.total ? T`/ ${roomy(c.total)} VRAM, tính cả card` : T('tính cả card'), T`Phiên này có lệnh đang dùng card. VRAM là của cả card, gồm cả phần Windows đang dùng.\nCard đang chạy ${pctOf(c.use)}${c.temp ? `, ${c.temp}°C` : ''}`);
    const parts = [['core', inWsl ? 'WSL' : 'Windows', r.core], ['cmd', 'Code', r.cmd], ['rest', T('MCP và khác'), r.rest]].filter(x => x[2] > 0), bar = el('div', 'mbar'), key = el('div', 'mkey');
    for (const [c, name, kb] of parts) { const s = el('i', c); s.style.flexGrow = kb; s.title = `${name}: ${fmtMB(kb)}`; bar.append(s); const k = keyDot(c, name, fmtMB(kb)); if (c === 'core') k.title = T`${kin(t)?.cli || 'Claude Code'} chạy trong ${inWsl ? 'WSL' : 'Windows'}, dùng chung cho phiên chính và mọi agent`; if (c === 'cmd') k.title = T('Các lệnh và code phiên đang chạy'); if (c === 'rest') k.title = r.other.map(o => `${o.name}: ${fmtMB(o.kb)}`).join('\n'); key.append(k); }
    M.sum.append(bar, key);
  }
  // thẻ phiên chính
  const pct = t.window && t.used0 ? Math.min(100, Math.round(100 * t.used0 / t.window)) : 0;
  node(M, M.left, 'main', [t.working, label(t), t.model, t.effort || t.effortNow, t.used0, t.window], n => {
    n.className = 'mn main' + (t.working ? ' run' : '');
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.setAttribute('viewBox', '0 0 48 48'); g.setAttribute('class', 'gauge');
    g.innerHTML = `<circle cx="24" cy="24" r="21"/><circle class="v" cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="${pct} 100"/><text x="24" y="28">${pct}%</text>`;
    const w = el('div', 'mwho'); w.append(el('div', 'mname', label(t)), el('div', 'dim', [modelName(t.model, t), effortName(t.effort || t.effortNow), t.used0 ? T`ngữ cảnh ${fmtTok(t.used0)}` : T('ngữ cảnh còn trống')].join(' · '))); n.append(g, w);
    n.title = T('Vòng tròn là phần ngữ cảnh đã dùng');
  });
  // nhánh bên phải: agent, rồi các lệnh của phiên chính
  const want = [], put_ = (key, sig, fill) => want.push([key, sig, fill]);
  const count_ = el('div', 'mcount', all.length ? [live ? T`${live} agent đang chạy` : '', done ? T`${done} đã xong` : ''].filter(Boolean).join(', ') : '');
  const kidsOf = id => all.filter(a => (t.agents.has(a.parent) ? a.parent : null) === id);
  const finished = kidsOf(null).filter(a => a.state !== 'run'), hide = !M.old && finished.length > 5 ? new Set(finished.slice(0, -3).map(a => a.id)) : new Set();
  if (hide.size) put_('more', [hide.size], n => { n.className = 'mn more'; n.append(btn('more', T`Xem ${hide.size} agent đã xong trước đó`, () => { M.old = true; drawMap(t); })); });
  const addAgent = (a, depth) => {
    if (a.sid) {                                      // phiên ChatGPT hay Gemini Claude giao việc: tiến trình riêng nên có RAM riêng
      const use = a.q?.live && a.q.ram?.total ? { kb: a.q.ram.total, cpu: a.q.ram.cpu || 0 } : null;
      return put_(a.id, [a.state, a.name, a.act, a.model, Math.round((use?.kb || 0) / 2048), Math.round(use?.cpu || 0), !!a.q?.working], n => {
        n.className = `mn agent ${a.state}`; n.style.setProperty('--d', 0); n.dataset.parent = 'main'; const h = el('div', 'mtop'), open = () => resume(byId(t.pid), { sid: a.sid, title: '' });
        h.append(stateIcon(a.state), aiTag(a.ai), btn('mname', a.name, open, T`Mở tab của phiên ${AI[a.ai].name} này`), el('span', 'mt dim')); if (a.state === 'run' && a.q?.working) h.append(iconBtn('stop', T('Dừng việc này'), () => nah.chatInterrupt(a.q.id))); n.append(h);
        if (a.state !== 'ok') n.append(el('div', 'mact', a.state === 'run' ? a.act || T('Đang nghĩ') : STATE[a.state])); n.append(el('div', 'mmeta dim', [a.model || AI[a.ai].name, use ? usageOf(use) : ''].filter(Boolean).join(' · ')));
      });
    }
    const cmds = [...t.cmds.values()].filter(c => c.owner === a.id && c.on && (c.text || c.desc)), use = cmds.map(c => r?.use?.get(c.id)).filter(Boolean).reduce((a, b) => ({ kb: a.kb + b.kb, cpu: a.cpu + b.cpu, card: a.card || b.card }), { kb: 0, cpu: 0, card: false }), kb = use.kb;
    put_(a.id, [a.state, a.name, a.act, a.tokens, a.steps, a.model, depth, Math.round(kb / 2048), Math.round(use.cpu), use.card, cmds.map(c => c.id).join()], n => {
      n.className = `mn agent ${a.state === 'old' ? 'ok' : a.state}`; n.style.setProperty('--d', depth); n.dataset.parent = a.parent || 'main';
      const h = el('div', 'mtop'); h.append(stateIcon(a.state), btn('mname', a.name || a.type || 'Agent', () => jump(t, a.id), T('Tới chỗ này trong hội thoại')), el('span', 'mt dim'));
      if (a.state === 'run' && a.taskId) { const x = iconBtn('stop', T('Dừng agent này'), async () => { const e = await nah.chatStopTask(t.id, a.taskId); if (e.error) toast(e.error); }); h.append(x); }
      n.append(h); if (['run', 'bad', 'stop'].includes(a.state)) n.append(el('div', 'mact', a.state === 'run' ? a.act || T('Đang nghĩ') : STATE[a.state]));
      if (kb || cmds.length) { const c = el('div', 'mcmd'); c.append(el('code', '', (cmds.at(-1)?.text || cmds.at(-1)?.desc || '').split('\n')[0]), el('b', '', usageOf(use))); c.title = T`RAM và CPU của lệnh agent này đang chạy\n${cmds.map(c => c.text || c.desc).join('\n')}`; n.append(c); }
      const about = [a.type && a.type !== 'general-purpose' ? a.type : '', a.model, a.steps ? T`${a.steps} bước` : '', a.tokens ? fmtTok(a.tokens) : ''].filter(Boolean).join(' · '); if (about) n.append(el('div', 'mmeta dim', about));
    });
    kidsOf(a.id).forEach(k => addAgent(k, depth + 1));
  };
  // đang chạy lên trên; một agent đã xong mà con nó còn chạy thì vẫn tính là đang chạy
  const busy = a => a.state === 'run' || kidsOf(a.id).some(busy);
  kidsOf(null).filter(a => !hide.has(a.id)).sort((a, b) => busy(b) - busy(a)).forEach(a => addAgent(a, 0));
  for (const c of [...t.cmds.values()].filter(c => !c.owner && c.on && c.text && (c.bg || r?.use?.has(c.id)))) {
    const n_ = r?.use?.get(c.id), kb = n_?.kb || 0;
    put_(c.id, [Math.round(kb / 2048), Math.round(n_?.cpu || 0), n_?.card, c.bg], n => { n.className = 'mn proc'; n.dataset.parent = 'main'; const h = el('div', 'mtop'); h.append(stateIcon('proc'), el('code', '', c.text.split('\n')[0]), el('b', '', usageOf(n_))); n.append(h, el('div', 'mmeta dim', c.bg ? T('Lệnh chạy nền') : T('Lệnh phiên chính đang chạy'))); n.title = c.text; });
  }
  for (const [k, n] of M.nodes) if (k !== 'main' && !want.some(w => w[0] === k)) { n.remove(); M.nodes.delete(k); }
  let at = M.right.firstChild?.classList.contains('mcount') ? M.right.firstChild : M.right.insertBefore(el('div', 'mcount'), M.right.firstChild);
  at.textContent = count_.textContent; at.hidden = !count_.textContent;
  for (const [k, sig, fill] of want) { const n = node(M, M.right, k, sig, fill); if (at.nextSibling !== n) M.right.insertBefore(n, at.nextSibling); at = n; }
  times(t); requestAnimationFrame(() => edges(t));
}
// chỉ dựng lại thẻ nào có thay đổi, để không mất focus và không nháy
function node(M, box, key, sig, fill) {
  let n = M.nodes.get(key); if (!n) { n = el('div'); n.dataset.key = key; M.nodes.set(key, n); box.append(n); }
  const s = JSON.stringify(sig); if (n.dataset.sig !== s) { n.dataset.sig = s; n.replaceChildren(); fill(n); } return n;
}
function times(t) { if (t.map) for (const a of [...helpers(t), ...t.agents.values()]) { const s = t.map.nodes.get(a.id)?.querySelector('.mt'), v = a.state === 'run' ? a.start ? fmtMs(Date.now() - a.start) : '' : a.ms > 1 ? fmtMs(a.ms) : ''; if (s && s.textContent !== v) s.textContent = v; } }
setInterval(() => { const t = curTerm(activeProject()); if (t?.map) times(t); }, 1000);
// các nhánh: một thân dọc đi từ phiên chính xuống, rẽ vào biểu tượng của từng agent; agent con rẽ từ agent mẹ
function edges(t) {
  const M = t.map; if (!M || !M.el.isConnected) return;
  const cv = M.lines.parentNode.getBoundingClientRect(), at = n => { const r = n.getBoundingClientRect(); return { l: r.left - cv.left, r: r.right - cv.left, b: r.bottom - cv.top, x: (r.left + r.right) / 2 - cv.left, y: (r.top + r.bottom) / 2 - cv.top }; };
  const root = at(M.nodes.get('main')), gauge = at(M.nodes.get('main').querySelector('.gauge')), out = [], RANK = { '': 0, bad: 1, run: 2 };
  M.lines.setAttribute('width', cv.width); M.lines.setAttribute('height', cv.height);
  for (const [k, n] of M.nodes) {
    if (k === 'main' || !n.dataset.parent) continue;
    const c = n.classList, cls = c.contains('run') ? 'run' : c.contains('bad') ? 'bad' : '', i = at(n.querySelector('.mico')), up = n.dataset.parent !== 'main' && M.nodes.get(n.dataset.parent);
    const x = up ? at(up.querySelector('.mico')).x : gauge.x, y0 = up ? at(up.querySelector('.mico')).b + 3 : root.b, end = c.contains('run') ? at(n).l : i.l - 4;
    out.push([RANK[cls], `<path class="${cls}" d="M${x} ${y0}V${i.y - 9}Q${x} ${i.y} ${x + 9} ${i.y}H${end}"/>`]);
  }
  M.lines.innerHTML = out.sort((a, b) => a[0] - b[0]).map(o => o[1]).join('');
}
function jump(t, id) {
  const s = t.tools.get(id)?.step; if (!s?.isConnected) return;
  bring(s, matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth');
}
