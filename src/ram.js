// Đo RAM của từng phiên: tiến trình Claude Code và mọi tiến trình con của nó.
// Mỗi môi trường (Windows, từng distro WSL) giữ một script chờ sẵn; mỗi lần hỏi thì nó in ra một lượt đo.
const os = require('os'), { spawn, execFile } = require('child_process');
const wsl = require('./wsl');
const WIN = process.platform === 'win32';

// Dòng C là tổng giây CPU tiến trình đã dùng (kể cả con đã xong), dòng G là tiến trình đang mở card: trong WSL card là /dev/dxg.
// Linux: dùng PSS, tức phần bộ nhớ dùng chung được chia đều, nên cộng các tiến trình lại không bị đếm trùng.
const SH = `while IFS= read -r roots; do
awk '/^MemTotal/{t=$2}/^MemAvailable/{a=$2}/^MemFree/{f=$2}/^SwapTotal/{s=$2}/^SwapFree/{w=$2}END{print "@M",t,a,f,s,w}' /proc/meminfo
read -r up _ </proc/uptime; echo "@C $up $(getconf CLK_TCK)"
out=$(ps -ww -eo pid=,ppid=,rss=,args= | awk -v roots="$roots" 'BEGIN{n=split(roots,r," ");for(i=1;i<=n;i++)k[r[i]]=1}{p[NR]=$1;q[NR]=$2;l[NR]=substr($0,1,6000)}END{do{c=0;for(i=1;i<=NR;i++)if(!(p[i] in k)&&(q[i] in k)){k[p[i]]=1;c=1}}while(c);for(i=1;i<=NR;i++)if(p[i] in k)print "P",l[i]}')
printf '%s\\n' "$out"
fds=
for p in $(printf '%s\\n' "$out" | awk '{print $2}'); do fds="$fds /proc/$p/fd"; awk -v p="$p" 'FILENAME~/stat$/{sub(/^.*\\) /,"");print "C",p,$12+$13+$14+$15;next}/^Pss:/{print "S",p,$2}' "/proc/$p/stat" "/proc/$p/smaps_rollup" 2>/dev/null; done
[ -n "$fds" ] && find $fds -maxdepth 1 '(' -lname /dev/dxg -o -lname '/dev/nvidia[0-9]*' ')' 2>/dev/null | awk -F/ '!k[$3]++{print "G",$3}'
echo "@E"
done`;
// /tmp của một distro: đang chiếm bao nhiêu, nằm trên ổ hay trong RAM (tmpfs), và những thứ to nhất trong đó
const TMP = `while IFS= read -r _; do
echo "@F $(stat -f -c %T /tmp)"; df -kP /tmp | awk 'END{print "@D",$3,$4}'
nice timeout 20 du -xak -d1 /tmp 2>&1 | awk '/^[0-9]/{print;next}{n++}END{print "0\\t!" n+0}' | sort -rn | awk 'NR<=9||/^0\\t!/' | sed 's/^/@U /'
echo "@E"
done`;
const PS = `[Console]::OutputEncoding=[Text.Encoding]::UTF8
while ($null -ne ($l=[Console]::In.ReadLine())) {
$o=Get-CimInstance Win32_OperatingSystem
"@M $($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)"
"@C $([Diagnostics.Stopwatch]::GetTimestamp()/[Diagnostics.Stopwatch]::Frequency) 100"
Get-CimInstance Win32_Process | ForEach-Object { "C $($_.ProcessId) $([math]::Round(($_.KernelModeTime+$_.UserModeTime)/1e5))"; $c=[string]$_.CommandLine; if ($c.Length -gt 6000) {$c=$c.Substring(0,6000)}; "P $($_.ProcessId) $($_.ParentProcessId) $([math]::Round($_.WorkingSetSize/1KB)) $($c -replace '\\s+',' ')" }
"@E"
}`;

const probes = new Map();
function open(distro, script = SH) {
  const key = (distro || '') + (script === SH ? '' : '|tmp');
  let s = probes.get(key); if (s) return s;
  const p = distro ? wsl.shell(distro, script)
    : WIN ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
      : spawn('bash', ['-c', script], { stdio: ['pipe', 'pipe', 'ignore'] });
  s = { p, buf: '', wait: [], timer: null };
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => {
    s.buf += d;
    for (let i; (i = s.buf.search(/^@E\r?$/m)) >= 0;) { const one = s.buf.slice(0, i); s.buf = s.buf.slice(s.buf.indexOf('\n', i) + 1 || s.buf.length); s.wait.shift()?.(one); }
  });
  const gone = () => { if (probes.get(key) === s) probes.delete(key); for (const w of s.wait.splice(0)) w(null); };
  p.on('error', gone); p.on('exit', gone); p.stdin.on('error', () => {});
  probes.set(key, s); return s;
}
function ask(distro, line, script, ms = 8000) {
  const s = open(distro, script);
  clearTimeout(s.timer); s.timer = setTimeout(() => { try { s.p.kill(); } catch {} }, 90000);      // không ai hỏi nữa thì tắt
  return new Promise(ok => { const t = setTimeout(ok, ms, null); s.wait.push(o => { clearTimeout(t); ok(o); }); s.p.stdin.write(line + '\n'); });
}
// kết quả cho một phiên: { total, free, procs: [{ pid, ppid, kb, cmd }] }, tiến trình gốc đứng đầu
const measure = async (distro, pid) => (await measureAll(distro, [pid])).get(pid) || null;
// nhiều phiên cùng một nơi thì chỉ hỏi một lượt
async function measureAll(distro, pids) {
  pids = pids.filter(Boolean); const got = new Map(), out = pids.length || distro ? await ask(distro, pids.join(' ')) : null; if (!out) return got;
  const mem = /^@M (\d+) (\d+)(?: (\d+) (\d+) (\d+))?/m.exec(out), all = new Map(), kids = new Map();
  if (mem?.[4]) got.sys = { total: +mem[1], left: +mem[2], idle: +mem[3], swap: +mem[4], swapLeft: +mem[5] };      // cả máy ảo WSL, không riêng Claude
  for (const m of out.matchAll(/^P\s+(\d+)\s+(\d+)\s+(\d+) ?(.*)$/gm)) { const x = { pid: +m[1], ppid: +m[2], kb: +m[3], cmd: m[4].trim() }; all.set(x.pid, x); if (!kids.has(x.ppid)) kids.set(x.ppid, []); kids.get(x.ppid).push(x); }
  for (const m of out.matchAll(/^S (\d+) (\d+)/gm)) if (all.has(+m[1])) all.get(+m[1]).kb = +m[2];
  for (const m of out.matchAll(/^C (\d+) (\d+)/gm)) if (all.has(+m[1])) all.get(+m[1]).ticks = +m[2];
  for (const m of out.matchAll(/^G (\d+)/gm)) if (all.has(+m[1])) all.get(+m[1]).card = true;
  const clock = /^@C ([\d.]+) (\d+)/m.exec(out);
  for (const pid of pids) {
    if (!all.has(pid)) continue;
    const procs = [], seen = new Set(), go = x => { if (seen.has(x.pid)) return; seen.add(x.pid); procs.push(x); (kids.get(x.pid) || []).forEach(go); }; go(all.get(pid));
    if (clock) cpuOf(`${distro || ''}|${pid}`, +clock[1], +clock[2], procs, distro || !WIN);
    got.set(pid, { total: mem ? +mem[1] : 0, free: mem ? +mem[2] : 0, procs });
  }
  return got;
}
// %CPU của từng tiến trình từ lần đo trước tới giờ, tính trên toàn bộ nhân của máy như Task Manager.
// Linux: con chạy xong thì cả thời gian nó đã dùng được cộng vào mẹ, nên phải trừ lại phần đã tính từ lần trước (passed).
const loads = new Map(), CORES = os.cpus().length;
function cpuOf(key, at, hz, procs, passed) {
  const old = loads.get(key), now = new Set(procs.map(x => x.pid));
  if (old && at >= old.at && at - old.at < 0.9) { for (const x of procs) x.cpu = old.pct.get(x.pid) ?? null; return; }      // hai nơi cùng hỏi sát nhau thì dùng lại số vừa có
  const by = new Map(procs.map(x => [x.pid, { ppid: x.ppid, ticks: x.ticks || 0 }])), pct = new Map(), ok = old && at > old.at && at - old.at < 45; loads.set(key, { at, by, pct });
  if (loads.size > 60) for (const [k, v] of loads) if (at - v.at > 300) loads.delete(k);
  const used = new Map(procs.map(x => [x.pid, (x.ticks || 0) - (old?.by.get(x.pid)?.ticks || 0)]));
  if (ok && passed) for (const [pid, o] of old.by) if (!now.has(pid)) { let up = o.ppid; while (old.by.has(up) && !now.has(up)) up = old.by.get(up).ppid; if (used.has(up)) used.set(up, used.get(up) - o.ticks); }
  for (const x of procs) { x.cpu = ok ? Math.min(100, Math.max(0, used.get(x.pid)) / hz / (at - old.at) / CORES * 100) : null; pct.set(x.pid, x.cpu); }
}
// Đọc hết /tmp thì lâu hơn nên mỗi phút một lần, chạy nền: trả ngay số lần trước, lần đầu thì đợi một chút.
const tmps = new Map();
async function tmpOf(distro) {
  const x = tmps.get(distro) || { at: 0, last: null, run: null }; tmps.set(distro, x);
  if (!x.run && Date.now() - x.at > 60000) { x.at = Date.now(); x.run = ask(distro, '', TMP, 25000).then(o => { x.run = null; x.last = o && readTmp(o) || x.last; }); }
  if (!x.last && x.run) await Promise.race([x.run, new Promise(ok => setTimeout(ok, 1500))]);
  return x.last;
}
function readTmp(out) {
  const d = /^@D (\d+) (\d+)/m.exec(out), inRam = /^@F (tmpfs|ramfs)/m.test(out), top = []; let sum = null, skip = 0; if (!d) return null;
  for (const m of out.matchAll(/^@U (\d+)\t(.+)$/gm)) { if (m[2] === '/tmp') sum = +m[1]; else if (/^!\d+$/.test(m[2])) skip = +m[2].slice(1); else top.push([m[2].slice(5), +m[1]]); }
  const used = inRam ? +d[1] : sum;      // tmpfs thì df cho số chính xác; trên ổ thì df là của cả ổ nên phải cộng trong /tmp
  return used === null ? null : { used, left: +d[2], inRam, skip, top: top.slice(0, 8) };
}
// Windows: đúng con số ở cột Memory của Task Manager (private working set), theo từng pid, tính bằng KB.
// Dùng typeperf có sẵn của Windows vì nhẹ hơn mở PowerShell; Windows không phải tiếng Anh có thể không đọc được, khi đó trả về rỗng.
function privateWs(exes) {
  const of = [...new Set(exes.map(e => e.replace(/\.exe$/i, '').toLowerCase()))].flatMap(n => ['ID Process', 'Working Set - Private'].map(c => `\\Process(${n}*)\\${c}`));
  return new Promise(ok => execFile('typeperf', [...of, '-sc', '1'], { windowsHide: true, timeout: 9000 }, (_e, out) => ok(readPerf(String(out || '')))));
}
function readPerf(out) {
  const rows = out.split(/\r?\n/).filter(l => l.startsWith('"')).map(l => l.slice(1).replace(/"\s*$/, '').split('","')), [head, vals] = rows, by = {}, got = new Map(); if (!vals) return got;
  head.forEach((h, i) => { const m = /Process(?: V2)?\(([^)]*)\)\\(.+)$/i.exec(h); if (m) (by[m[1]] ||= {})[/^ID/i.test(m[2]) ? 'pid' : 'b'] = parseFloat(vals[i]); });
  for (const x of Object.values(by)) if (x.pid && x.b >= 0) got.set(x.pid, x.b / 1024);
  return got;
}
const stop = () => { for (const s of probes.values()) { clearTimeout(s.timer); try { s.p.kill(); } catch {} } probes.clear(); };
// các tiến trình đo đang chờ sẵn, để cộng vào phần của app
const helpers = () => [...probes.values()].filter(s => s.p.pid).map(s => ({ pid: s.p.pid, exe: s.p.spawnfile || '' }));
module.exports = { cpuOf, measure, measureAll, tmpOf, readTmp, privateWs, readPerf, helpers, stop };
