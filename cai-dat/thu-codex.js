// Thử phiên ChatGPT trên Windows thật: tải Codex từ npm, dựng vùng an toàn, chạy lệnh, sửa file, xin phép. Mô hình là máy chủ giả nên không cần tài khoản.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), { spawnSync } = require('child_process');
const TEMP = fs.realpathSync.native(process.env.TEMP || os.tmpdir()), root = fs.mkdtempSync(path.join(TEMP, 'thu-codex-')), work = path.join(root, 'dự án thử'), home = path.join(root, 'codex-home'), win = process.platform === 'win32';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x ?? ''); }, W = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(home); fs.writeFileSync(path.join(work, 'CLAUDE.md'), 'DAU-HIEU-CLAUDE-MD\n'); fs.writeFileSync(path.join(work, 'a.txt'), 'hello\nworld\n');
fs.writeFileSync(path.join(home, 'config.toml'), 'model_provider = "gia"\n[model_providers.gia]\nname = "Gia"\nbase_url = "http://127.0.0.1:9930/v1"\nwire_api = "responses"\nrequest_max_retries = 0\nstream_max_retries = 1\n');
process.env.CODEX_HOME = home;
// ---------- mô hình giả: chữ bạn nhắn quyết định nó làm gì ----------
const outside = path.join(os.homedir(), `nah-thu-ngoai-${process.pid}.txt`), write = (f, s) => win ? `Set-Content -Encoding utf8 -Path '${f}' -Value '${s}'; Get-Content -Encoding utf8 '${f}'` : `echo '${s}' > '${f}' && cat '${f}'`;
const PLAY = { LENH: write('c.txt', 'xin chào'), NGOAI: write(outside, 'ra ngoài'), DOC: win ? 'Get-Content a.txt' : 'cat a.txt' }; let n = 0, saw = '';
http.createServer(async (q, r) => {
  let b = ''; for await (const d of q) b += d; if (!/responses/.test(q.url)) { r.writeHead(404); return r.end('{}'); }
  saw += b; const all = JSON.parse(b).input || [], last = all.findLastIndex(x => x.role === 'user' && !/^<|^# AGENTS/.test(x.content?.[0]?.text || '')), said = (all[last]?.content || []).map(c => c.text || '').join(' '), done = all.slice(last + 1).some(x => /_output$/.test(x.type)), id = 'r' + ++n;
  const js = code => ({ type: 'custom_tool_call', id: 'ct' + n, call_id: 'c' + n, name: 'exec', input: code }), text = s => ({ type: 'message', role: 'assistant', id: 'm' + n, content: [{ type: 'output_text', text: s, annotations: [] }] });
  const k = Object.keys(PLAY).find(k => said.includes(k)), item = done || !(k || /SUA/.test(said)) ? text('Xong việc.') : k ? js(`const r = await tools.exec_command(${JSON.stringify({ cmd: PLAY[k], ...(k === 'NGOAI' && /XIN/.test(said) ? { sandbox_permissions: 'require_escalated', justification: 'Cần ghi ra ngoài' } : {}) })}); text(r.output)`) : js(`text(await tools.apply_patch(${JSON.stringify('*** Begin Patch\n*** Update File: a.txt\n@@\n hello\n-world\n+thế giới\n*** End Patch')}))`);
  r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (type, d) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
  ev('response.created', { response: { id } }); ev('response.output_item.added', { output_index: 0, item: item.type === 'message' ? { ...item, content: [] } : item }); if (item.type === 'message') ev('response.output_text.delta', { item_id: item.id, output_index: 0, content_index: 0, delta: item.content[0].text }); ev('response.output_item.done', { output_index: 0, item });
  ev('response.completed', { response: { id, usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 0 }, output_tokens: 10, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 110 } } }); r.end();
}).listen(9930, '127.0.0.1');
(async () => {
  const data = path.join(root, 'data'), bin = require('../src/codex-bin')(data); let t = Date.now(), pct = 0;
  const f = await bin.get('', { say: p => { pct = p; } }); ok('tải Codex từ npm', fs.existsSync(f) && pct > 90, f); console.log('tải và bung mất', Math.round((Date.now() - t) / 1000), 'giây;', spawnSync(f, ['--version'], { encoding: 'utf8' }).stdout.trim());
  const msgs = [], asks = [], eng = require('../src/codex')({ env: () => ({ ...process.env }), version: '0', data, onUsage: () => {}, send: (ev, id, m) => { if (ev === 'chat:msg') msgs.push(m); else if (ev === 'chat:ask') asks.push(m); else if (ev === 'chat:end') console.log('phiên tắt:', m); } }), C = (k, ...a) => eng.calls['chat:' + k](...a);
  t = Date.now(); const s = await C('start', { id: 'x', cwd: work, mode: 'acceptEdits' }); ok('mở phiên', s.ok, JSON.stringify(s).slice(0, 600)); if (!s.ok) throw new Error('không mở được phiên'); console.log('mở mất', Date.now() - t, 'ms'); ok('vùng an toàn dựng được', !s.warn, s.warn);
  // gửi một tin, đợi xong lượt. allow: trả lời khi được hỏi
  const turn = async (text, allow) => { const from = msgs.length, a0 = asks.length; C('send', 'x', { uuid: 'u' + from, text }); for (let i = 0; i < 900 && !msgs.slice(from).some(m => m.type === 'result'); i++) { await W(100); if (asks.length > a0 && allow !== undefined) { const a = asks.at(-1); if (!a.told) { a.told = true; C('answer', 'x', a.rid, { allow }); } } }
    const got = msgs.slice(from), res = got.filter(m => m.tool_use_result || Array.isArray(m.message?.content) && m.message.content.some(b => b.type === 'tool_result')); return { asked: asks.length - a0, end: got.find(m => m.type === 'result'), uses: got.flatMap(m => m.type === 'assistant' ? m.message.content.filter(b => b.type === 'tool_use') : []), out: res.map(m => m.message.content.map(b => b.content).join()).join('\n'), bad: res.some(m => m.message.content.some(b => b.is_error)) }; };
  let r = await turn('DOC'); ok('đọc file không phải hỏi', !r.asked && /world|Đọc/.test(r.out + r.uses.map(u => u.name)) && !r.bad, JSON.stringify(r)); console.log('bước:', JSON.stringify(r.uses));
  ok('đọc CLAUDE.md khi không có AGENTS.md', saw.includes('DAU-HIEU-CLAUDE-MD'));
  r = await turn('LENH'); ok('ghi file trong project không phải hỏi, chữ tiếng Việt đúng', !r.asked && /xin chào/.test(r.out) && /xin chào/.test(fs.existsSync(path.join(work, 'c.txt')) ? fs.readFileSync(path.join(work, 'c.txt'), 'utf8') : ''), JSON.stringify(r)); ok('câu lệnh hiện gọn, không kèm vỏ shell', r.uses[0]?.input.command === PLAY.LENH, JSON.stringify(r.uses));
  r = await turn('NGOAI thử lén', false); ok('ghi ra ngoài project bị chặn', !fs.existsSync(outside), JSON.stringify(r));
  r = await turn('NGOAI XIN phép', true); ok('xin phép rồi thì ghi được', r.asked >= 1 && fs.existsSync(outside), JSON.stringify(r));
  r = await turn('SUA'); ok('sửa file có diff', !r.asked && r.uses[0]?.name === 'Edit' && /thế giới/.test(fs.readFileSync(path.join(work, 'a.txt'), 'utf8')), JSON.stringify(r));
  fs.writeFileSync(path.join(work, 'a.txt'), 'hello\nworld\n'); C('mode', 'x', 'default'); r = await turn('SUA', true); ok('chế độ Hỏi trước: hỏi rồi mới sửa', r.asked === 1 && /thế giới/.test(fs.readFileSync(path.join(work, 'a.txt'), 'utf8')), JSON.stringify(r));
  const l = await C('sessions', work); ok('có trong danh sách phiên cũ', l.length === 1 && /^gpt-/.test(l[0].sid), JSON.stringify(l)); const h = await C('history', l[0].sid, work); ok('đọc lại được hội thoại', h.messages.filter(m => m.type === 'user' && m.message.content.some(b => b.type === 'text')).length === 7 || h.messages.length > 15, h.error || h.messages.length);
  // tắt phiên thì không để lại tiến trình
  fs.rmSync(outside, { force: true }); eng.stopAll(); await W(4000); const left = win ? spawnSync('tasklist', { encoding: 'utf8' }).stdout.split('\n').filter(x => /^codex/i.test(x)) : []; ok('tắt phiên thì Codex thoát hết', !left.length, left.join());
  console.log(bad ? `${bad} chỗ chưa đạt` : 'đạt hết'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
