// Thử file cài đặt trên Windows thật: cài, mở, chạy một phiên với máy chủ Claude giả, tắt app giữa chừng rồi mở lại, gỡ.
const fs = require('fs'), path = require('path'), http = require('http'), { spawn, spawnSync } = require('child_process');
const dist = path.resolve(process.argv[2] || 'dist'), shots = path.join(dist, 'anh'), dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Nah Center'), exe = path.join(dir, 'Nah Center.exe'), app = path.join(dir, 'resources', 'app'), W = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(shots, { recursive: true }); let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x ?? ''); };
const ps = c => spawnSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).stdout.trim(), procs = () => ps(`Get-CimInstance Win32_Process -Filter "Name='Nah Center.exe'" | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }`).split(/\r?\n/).filter(Boolean), hosts = () => procs().filter(l => /host\.js/.test(l)), mains = () => procs().filter(l => !/host\.js|--type=/.test(l));
const kill = (l, hard) => { for (const x of l) spawnSync('taskkill', [...(hard ? ['/F'] : []), '/PID', x.split(' ')[0]]); };      // không dùng /T: nó diệt luôn tiến trình nền
// ---------- máy chủ Claude giả ----------
const sse = (r, e) => r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; if (!q.url.startsWith('/v1/messages')) { r.writeHead(404); return r.end('{}'); } if (q.url.includes('count_tokens')) { r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{"input_tokens":100}'); }
  const j = JSON.parse(b), all = JSON.stringify(j.messages), long = j.tools?.length && /viết dài/.test(all), text = !j.tools?.length ? '{"title":"Thử"}' : long ? Array.from({ length: 40 }, (_, i) => `Đoạn ${i + 1}: chữ để thử.`).join('\n\n') : 'Chào bạn, tôi chạy được.';
  r.writeHead(200, { 'content-type': 'text/event-stream' }); sse(r, { type: 'message_start', message: { id: 'msg_' + Date.now(), type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 50, output_tokens: 1 } } }); sse(r, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (const t of text.match(/[\s\S]{1,12}/g)) { sse(r, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }); await W(long ? 120 : 5); }
  sse(r, { type: 'content_block_stop', index: 0 }); sse(r, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 40 } }); sse(r, { type: 'message_stop' }); r.end();
}).listen(9920);
const env = { ...process.env, ANTHROPIC_BASE_URL: 'http://127.0.0.1:9920', ANTHROPIC_API_KEY: 'sk-test', NAH_LANG: 'vi' };
// ---------- điều khiển app qua cổng gỡ lỗi ----------
let port = 9333;
async function open() {
  port++; spawn(exe, ['--remote-debugging-port=' + port], { env, detached: true, stdio: 'ignore', cwd: process.env.TEMP }).unref();
  let page; for (let i = 0; i < 80 && !page; i++) { await W(500); page = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()).then(l => l.find(x => x.type === 'page' && /index\.html/.test(x.url)), () => null); }
  if (!page) throw new Error('app không mở'); const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((y, no) => { ws.onopen = y; ws.onerror = no; }); ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); wait.delete(m.id); };
  const cmd = (method, params = {}) => new Promise(y => { wait.set(++n, y); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async f => { const r = await cmd('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'lỗi trong trang'); return r.result?.result?.value; };
  return { run, until: async (f, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await run(f).catch(() => false)) return true; await W(200); } return false; }, shot: async name => { const r = await cmd('Page.captureScreenshot'); if (r.result?.data) fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(r.result.data, 'base64')); }, close: () => ws.close() };
}
const log = 'document.querySelector(".pane .log").innerText';
(async () => {
  const setup = path.join(dist, 'Nah-Center-Setup.exe'), t0 = Date.now(), r = spawnSync(setup, ['/S'], { env }); ok('cài xong', r.status === 0 && fs.existsSync(exe), r.status); console.log('cài mất', Math.round((Date.now() - t0) / 1000), 'giây');
  ok('có Claude Code tải từ npm', fs.existsSync(path.join(app, 'node_modules', '@anthropic-ai', 'claude-agent-sdk-win32-x64', 'claude.exe'))); ok('có lối tắt Start Menu', fs.existsSync(path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Nah Center.lnk')));
  ok('có trong danh sách gỡ cài đặt', /Nah Center/.test(ps('(Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NahCenter).DisplayName'))); const user = ps("[Environment]::GetEnvironmentVariable('Path','User')"); ok('lệnh nah nằm trong PATH', user.toLowerCase().includes(path.join(dir, 'bin').toLowerCase()), user);
  ok('tên trong Task Manager', ps(`(Get-Item '${exe}').VersionInfo.FileDescription`) === 'Nah Center');
  const work = path.join(process.env.TEMP, 'du-an-thu'); fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(path.join(process.env.APPDATA, 'nahcenter'), { recursive: true }); fs.writeFileSync(path.join(process.env.APPDATA, 'nahcenter', 'state.json'), JSON.stringify({ projects: [{ id: 'p1', path: work, name: 'du-an-thu' }], layout: { slots: ['p1'], active: 0 }, startMode: 'default', autoUpdate: false }));
  let a = await open(); ok('mở được app', await a.until('!!document.querySelector(".proj")')); ok('phiên Claude chạy', await a.until('curTerm(activeProject())?.live', 90000), await a.run('document.body.innerText.slice(0,900)')); await a.shot('1-phien-moi');
  await a.run('submit(curTerm(activeProject()),"xin chào")'); ok('có trả lời', await a.until(`${log}.includes("tôi chạy được")`, 60000), await a.run(log));
  ok('biểu đồ CPU và ổ đĩa có số thật', await a.until('document.querySelectorAll(".pcell").length>=2', 25000), await a.run('JSON.stringify(beats.at(-1)||null)')); console.log('xung:', await a.run('JSON.stringify(beats.at(-1)||null)'));
  await a.run('sampleAll()'); await W(3000); await a.run('sampleAll()'); const ram = await a.run('JSON.stringify({app:Math.round(ram.app),may:Math.round(ram.machine),phien:Object.values(ram.chats).map(m=>[Math.round(chatMb(m)),chatCpu(m)])})'); console.log('RAM:', ram); ok('đo được RAM và CPU của phiên', JSON.parse(ram).app > 100 && JSON.parse(ram).phien[0]?.[0] > 30 && JSON.parse(ram).phien[0]?.[1] !== null, ram);
  await a.run('newTerm(activeProject())'); ok('terminal mở được', await a.until('(()=>{const t=curTerm(activeProject());return t.kind==="term"&&t.x&&[...Array(5)].some((_,i)=>/PS .*>/.test(t.x.buffer.active.getLine(i)?.translateToString()||""))})()', 40000)); await a.shot('2-terminal'); await a.run('closeTerm(curTerm(activeProject()))');
  // tắt đột ngột giữa lúc Claude đang viết
  await a.run('submit(curTerm(activeProject()),"viết dài")'); ok('đang viết', await a.until(`${log}.includes("Đoạn 4:")`)); await a.run('(()=>{const t=curTerm(activeProject());t.ta.value="chữ gõ dở";t.ta.dispatchEvent(new Event("input"))})()'); await W(900); const h0 = hosts(); ok('có đúng một tiến trình nền', h0.length === 1, procs()); a.close();
  kill(mains(), true); await W(2500); ok('app chết mà phiên vẫn sống', !mains().length && hosts().length === 1, procs());
  a = await open(); ok('mở lại thấy đang chạy tiếp', await a.until('curTerm(activeProject())?.live&&curTerm(activeProject()).working', 25000)); await a.shot('3-noi-lai'); ok('viết hết', await a.until(`!curTerm(activeProject()).working&&${log}.includes("Đoạn 40:")`, 90000)); const count = await a.run(`Array.from({length:40},(_,i)=>${log}.split("Đoạn "+(i+1)+":").length-1).join("")`); ok('không trùng, không thiếu', /^1{40}$/.test(count), count); ok('chữ gõ dở còn nguyên', await a.run('curTerm(activeProject()).ta.value') === 'chữ gõ dở');
  await a.run('nah.chatSearch(activeProject().path,"")'); await a.run('historyMenu(activeProject(),document.body)'); await a.until('!!document.querySelector("#menu .hq")'); await a.run('(()=>{const q=document.querySelector("#menu .hq");q.value="chay duoc";q.dispatchEvent(new Event("input"))})()'); ok('tìm trong nội dung', await a.until('!!document.querySelector("#menu .hit mark")', 15000)); await a.shot('4-tim'); await a.run('closeMenu()');
  a.run('setLang("en")').catch(() => {}); ok('đổi sang tiếng Anh', await a.until('T.lang()==="en"&&!!curTerm(activeProject())?.live', 30000)); await W(1500); await a.shot('5-tieng-anh');
  // tắt bình thường lúc rảnh thì không để lại gì
  a.close(); kill(mains(), false); for (let i = 0; i < 40 && procs().length; i++) await W(500); ok('tắt lúc rảnh thì không để lại tiến trình', !procs().length, procs());
  // cài đè lên bản đang có
  const r2 = spawnSync(setup, ['/S'], { env }); ok('cài đè được', r2.status === 0 && fs.existsSync(exe), r2.status);
  const un = path.join(process.env.TEMP, 'go-nah.exe'); fs.copyFileSync(path.join(dir, 'Uninstall.exe'), un); spawnSync(un, ['/S', `_?=${dir}`]); await W(1500); ok('gỡ sạch', !fs.existsSync(exe) && !ps("[Environment]::GetEnvironmentVariable('Path','User')").toLowerCase().includes(path.join(dir, 'bin').toLowerCase()), fs.existsSync(dir) && fs.readdirSync(dir));
  console.log(bad ? `${bad} chỗ chưa đạt` : 'đạt hết'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); try { console.log(fs.readFileSync(path.join(process.env.APPDATA, 'nahcenter', 'host.log'), 'utf8').slice(-2000)); } catch {} process.exit(1); });
