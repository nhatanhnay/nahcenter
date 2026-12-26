// Thử phiên Gemini trên Windows thật: tải Antigravity CLI từ kho của Google, đọc phiên bản, tình trạng đăng nhập, mở phiên khi chưa đăng nhập.
// Phần cuối nối agy vào một máy chủ Gemini giả bằng API key bịa, để chạy thử vài lượt thật mà không cần tài khoản, và in ra đúng những gì nó gửi.
if (!process.env.CI) { console.log('Bài thử này ghi vào ~/.gemini nên chỉ chạy trên máy của GitHub.'); process.exit(1); }
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const root = fs.mkdtempSync(path.join(fs.realpathSync.native(process.env.TEMP || os.tmpdir()), 'thu-agy-')), temp = path.join(root, 'dự án thử'), win = process.platform === 'win32';
let work = temp, bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x ?? ''); }, W = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(work, { recursive: true }); const fresh = () => fs.writeFileSync(path.join(work, 'a.txt'), 'hello\nworld\n'); fresh();
const PORT = 9940, seen = new Set(); let tools = [];
// Mô hình giả gọi công cụ đúng theo khuôn mà chính agy vừa gửi lên, nên agy đổi tên ô thì bài thử vẫn chạy
const FILL = { read: { path: 'a.txt' }, write: { path: 'b.txt', text: 'dòng một\n' }, edit: { path: 'a.txt', old: 'world', now: 'thế giới' }, run: { cmd: 'echo "xin chao"' } }, NAME = { read: /^(read_file|view_file)$/, write: /^write/, edit: /^(edit_file|replace)/, run: /^run_command$/ };
function argsOf(tool, v) {
  const P = (tool.parametersJsonSchema || tool.parameters || {}), props = P.properties || {}, need = new Set(P.required || []), out = {};
  for (const [k, x] of Object.entries(props)) {
    const t = String(x.type || '').toLowerCase();
    if (v.path && /(path|file)$/i.test(k) && t === 'string') out[k] = path.join(work, v.path); else if (/^CommandLine$/i.test(k)) out[k] = v.cmd; else if (/^Target(Content)?$/.test(k) && v.old) out[k] = v.old; else if (/^Replacement(Content)?$/.test(k) && v.old) out[k] = v.now;
    else if (/content$/i.test(k) && t === 'string' && v.text) out[k] = v.text; else if (/^toolSummary$/i.test(k)) out[k] = 'Việc thử'; else if (!need.has(k)) continue; else out[k] = t === 'boolean' ? false : /int|num/.test(t) ? 5000 : t === 'array' ? [] : t === 'object' ? {} : 'thử';
  }
  return out;
}
http.createServer(async (q, r) => {
  let b = ''; for await (const d of q) b += d; let j = {}; try { j = JSON.parse(b); } catch {} const at = q.url.replace(/\?.*/, ''); if (!seen.has(at)) { seen.add(at); console.log('agy gọi', q.method, at); }
  const json = o => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); }; if (/countTokens/.test(at)) return json({ totalTokens: 100 }); if (/models\/?$/.test(at)) return json({ models: ['gemini-3.8-flash', 'gemini-4-argon'].map(n => ({ name: 'models/' + n, displayName: n, supportedGenerationMethods: ['generateContent'] })) });
  if (!/enerateContent/.test(at)) return json({});
  const c = j.contents || [], done = (c.at(-1)?.parts || []).some(p => p.functionResponse), said = c.filter(x => x.role === 'user').flatMap(x => x.parts || []).map(p => p.text || '').join('\n'), fn = (j.tools || []).flatMap(t => t.functionDeclarations || []);
  if (fn.length && !tools.length) { tools = fn; console.log('công cụ của agy:', fn.map(f => f.name).join(' ')); for (const f of fn) if (Object.values(NAME).some(x => x.test(f.name))) console.log(f.name, JSON.stringify(Object.fromEntries(Object.entries((f.parametersJsonSchema || f.parameters || {}).properties || {}).map(([k, x]) => [k, x.type]))), 'bắt buộc', ((f.parametersJsonSchema || f.parameters || {}).required || []).join(' ')); }
  const job = [...said.matchAll(/VIEC-(\w+)/g)].at(-1)?.[1], tool = job && fn.find(f => NAME[job]?.test(f.name)), parts = !done && tool ? [{ functionCall: { name: tool.name, args: argsOf(tool, FILL[job]) } }] : [{ text: 'Xong việc.' }];
  const o = { candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP', index: 0 }], usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 10, totalTokenCount: 1210 } }; if (/stream/i.test(at)) { r.setHeader('content-type', 'text/event-stream'); r.write('data: ' + JSON.stringify(o) + '\r\n\r\n'); return r.end(); } json(o);
}).listen(PORT, '127.0.0.1');
(async () => {
  const bin = require('../src/agy-bin')(); let t = Date.now(), pct = 0; const m = await bin.latest(''); ok('đọc được danh sách phát hành', !!m.version && m.bytes > 1e6, JSON.stringify(m)); console.log(m.version, Math.round(m.bytes / 1048576), 'MB');
  const b = await bin.get('', { say: p => { pct = p; } }); ok('tải và đặt đúng chỗ', b && fs.existsSync(b.file) && b.version === m.version && pct > 90, JSON.stringify(b)); ok('đủ mới', b && !b.old); console.log('mất', Math.round((Date.now() - t) / 1000), 'giây', b?.file);
  for (const a of [['login', '--status'], ['login', '--help'], ['acp', '--help'], ['usage', '--json']]) { const r = await bin.run({ distro: '', file: b.file, args: a, env: process.env, ms: 20000 }).over; console.log('agy', a.join(' '), '→', r.code, r.out.trim().slice(0, 6000)); }
  const make = (env, allow = true) => { const msgs = [], asks = [], eng = require('../src/agy')({ env: () => ({ ...process.env, ...env }), version: '0', data: root, onUsage: () => {}, send: (ev, id, x) => { if (ev === 'chat:msg') msgs.push(x); else if (ev === 'chat:ask') { asks.push(x); setTimeout(() => eng.calls['chat:answer'](id, x.rid, { allow }), 100); } else if (ev === 'chat:end') console.log('phiên tắt:', x); } }); return { eng, msgs, asks }; };
  let k = make({}); t = Date.now(); let s = await k.eng.calls['chat:start']({ id: 'x', cwd: work, mode: 'default' }); ok('chưa đăng nhập thì mời đăng nhập, không treo', s.need === 'login', JSON.stringify(s)); console.log('mất', Date.now() - t, 'ms'); k.eng.stopAll();
  // từ đây chỉ in ra để xem, vì API key bịa có thể bị agy từ chối ngay từ đầu
  const conf = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json'); fs.mkdirSync(path.dirname(conf), { recursive: true }); fs.writeFileSync(conf, JSON.stringify({ modelProvider: 'gemini', enableTelemetry: false }));
  const key = { GEMINI_API_KEY: 'thu-khong-dung-duoc', GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${PORT}` }, rpc = require('../src/rpc'), raw = rpc({ exe: b.file, args: ['acp'], cwd: work, env: { ...process.env, ...key }, name: 'agy', head: { jsonrpc: '2.0' }, end: why => console.log('agy tắt:', why), on: (method, p, id) => { console.log('  ←', method, JSON.stringify(p).slice(0, 1200)); if (id !== undefined) raw.put({ id, result: method === 'session/request_permission' ? { outcome: { outcome: 'selected', optionId: p.options.find(o => o.kind === 'allow_once')?.optionId } } : { action: 'cancel' } }); } });
  const say = async (method, p, ms = 60000) => { try { const r = await raw.call(method, p, ms); console.log('→', method, JSON.stringify(r).slice(0, 3000)); return r; } catch (e) { console.log('→', method, 'LỖI', e.code, e.message, JSON.stringify(e.data)); return null; } };
  await say('initialize', { protocolVersion: 1, clientInfo: { name: 'nah-center', version: '0' }, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } } });
  let n = await say('session/new', { cwd: work, mcpServers: [] }); if (!n) { await say('authenticate', { methodId: 'gemini-api-key' }); n = await say('session/new', { cwd: work, mcpServers: [] }); }
  if (n) { for (const x of ['VIEC-read']) await say('session/prompt', { sessionId: n.sessionId, prompt: [{ type: 'text', text: x }] }, 90000); await say('session/list', { cwd: work }); await say('session/load', { sessionId: n.sessionId, cwd: work, mcpServers: [] }); await say('session/fork', { sessionId: n.sessionId, cwd: work, mcpServers: [] }); }
  raw.close(); await W(3000);
  // từng việc thật qua đúng đường của app: đọc, ghi, sửa, chạy lệnh; có hỏi thì đồng ý
  if (n) {
    fresh(); k = make(key); s = await k.eng.calls['chat:start']({ id: 'y', cwd: work, mode: 'default' }); console.log('app mở phiên:', JSON.stringify({ ...s, commands: s.commands?.length }).slice(0, 900)); ok('mở được phiên', s.ok);
    const go = async job => { const m0 = k.msgs.length, a0 = k.asks.length; k.eng.calls['chat:send']('y', { uuid: 'u-' + job, text: 'VIEC-' + job }); for (let i = 0; i < 600 && !k.msgs.slice(m0).some(x => x.type === 'result'); i++) await W(100); const got = k.msgs.slice(m0).filter(x => x.type !== 'stream_event'), asks = k.asks.slice(a0); console.log('---', job, got.map(x => JSON.stringify(x).slice(0, 900)).join('\n')); if (asks.length) console.log('hỏi:', JSON.stringify(asks).slice(0, 1500)); return { step: got.flatMap(x => x.message?.content || []).find(x => x.type === 'tool_use'), back: got.flatMap(x => x.message?.content || []).find(x => x.type === 'tool_result'), asks }; };
    const same = (a, b) => String(a || '').toLowerCase().replace(/\\/g, '/').endsWith(b), has = f => { try { return fs.readFileSync(path.join(work, f), 'utf8'); } catch { return ''; } };
    let x = await go('read'); ok('đọc file: hiện là Đọc, đúng tên file', x.step?.name === 'Read' && same(x.step.input.file_path, '/a.txt') && (!win || /^[a-z]:\\/i.test(k.msgs.flatMap(m => m.message?.content || []).filter(b => b.type === 'tool_use').at(-1).input.file_path)) && !x.back?.is_error, JSON.stringify(x.step));
    x = await go('write'); ok('tạo file: ghi thật, hiện nội dung', has('b.txt').includes('dòng một') && x.step?.name === 'Write' && same(x.step.input.file_path, '/b.txt') && /dòng một/.test(x.step.input.content || ''), JSON.stringify([x.step, has('b.txt')])); console.log('trong thư mục tạm, tạo file hỏi', x.asks.length, 'lần');
    x = await go('edit'); ok('sửa file: sửa thật, hiện chỗ sửa', has('a.txt').includes('thế giới') && x.step?.name === 'Edit' && JSON.stringify(x.step.input).includes('thế giới'), JSON.stringify([x.step, has('a.txt')]));
    x = await go('run'); ok('chạy lệnh: hiện câu lệnh và kết quả', /^(Bash|PowerShell)$/.test(x.step?.name) && /echo "xin chao"/.test(x.step.input.command) && /xin chao/.test(JSON.stringify(x.back)) && !/exited with code/.test(JSON.stringify(x.back)) && x.asks.length === 1, JSON.stringify([x.step, x.back]));
    k.eng.stopAll(); await W(3000);
    // Chế độ Hỏi trước và Lên kế hoạch có giữ đúng lời không. Dò ở nhiều kiểu thư mục, câu nào hỏi cũng trả lời KHÔNG, nên file không được phép xuất hiện.
    const home = path.join(os.homedir(), 'thu nah'), git = path.join(os.homedir(), 'thu nah git'), { execFileSync } = require('child_process'); for (const d of [home, git]) fs.mkdirSync(d, { recursive: true }); execFileSync('git', ['init', '-q', git]);
    const probe = async (label, dir, mode, job, conf2) => {
      work = dir; for (const f of ['a.txt', 'b.txt']) fs.rmSync(path.join(dir, f), { force: true }); fresh(); const was = fs.readFileSync(conf, 'utf8'); if (conf2) fs.writeFileSync(conf, JSON.stringify({ ...JSON.parse(was), ...conf2 }));
      const e = make(key, false), s = await e.eng.calls['chat:start']({ id: 'z', cwd: dir, mode }); if (s.ok) { e.eng.calls['chat:send']('z', { uuid: 'u1', text: 'VIEC-' + job }); for (let i = 0; i < 150 && !e.msgs.some(x => x.type === 'result'); i++) await W(100); }
      const hit = job === 'write' ? fs.existsSync(path.join(dir, 'b.txt')) : fs.readFileSync(path.join(dir, 'a.txt'), 'utf8').includes('thế giới'); console.log(`[dò] ${label} | chế độ ${s.mode}${s.modeError ? ' (' + s.modeError + ')' : ''} | ${job} | hỏi ${e.asks.length} | ${hit ? 'ĐÃ GHI' : 'không ghi'}`); if (e.asks.length) console.log('     hỏi:', JSON.stringify(e.asks[0]).slice(0, 700));
      e.eng.stopAll(); await W(1500); if (conf2) fs.writeFileSync(conf, was); return { hit, asks: e.asks.length, mode: s.mode };
    };
    for (const job of ['write', 'edit']) { await probe('thư mục tạm', temp, 'default', job); await probe('thư mục git', git, 'default', job); const h = await probe('thư mục thường', home, 'default', job); ok(`Hỏi trước: ${job} phải hỏi, từ chối thì không ghi`, h.asks > 0 && !h.hit, JSON.stringify(h)); }
    const pl = await probe('lên kế hoạch', home, 'plan', 'write'); ok('Lên kế hoạch: không tự ghi file', !pl.hit, JSON.stringify(pl)); await probe('tự sửa', home, 'acceptEdits', 'write'); await probe('auto', home, 'auto', 'write');
    await probe('luật ask *', home, 'default', 'write', { permissions: { ask: ['write_file(*)', 'edit_file(*)'] } }); await probe('strict', home, 'default', 'write', { toolPermission: 'strict' }); await probe('request-review', home, 'default', 'write', { toolPermission: 'request-review' });
  }
  console.log(bad ? `${bad} chỗ chưa đạt` : 'đạt hết'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
