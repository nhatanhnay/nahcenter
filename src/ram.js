// Đo RAM của từng phiên: tiến trình Claude Code và mọi tiến trình con của nó.
// Mỗi môi trường (Windows, từng distro WSL) giữ một script chờ sẵn; mỗi lần hỏi thì nó in ra một lượt đo.
const { spawn, execFile } = require('child_process');
const wsl = require('./wsl');
const WIN = process.platform === 'win32';

// Linux: dùng PSS, tức phần bộ nhớ dùng chung được chia đều, nên cộng các tiến trình lại không bị đếm trùng.
const SH = `while IFS= read -r roots; do
awk '/^MemTotal/{t=$2}/^MemAvailable/{a=$2}END{print "@M",t,a}' /proc/meminfo
out=$(ps -ww -eo pid=,ppid=,rss=,args= | awk -v roots="$roots" 'BEGIN{n=split(roots,r," ");for(i=1;i<=n;i++)k[r[i]]=1}{p[NR]=$1;q[NR]=$2;l[NR]=substr($0,1,6000)}END{do{c=0;for(i=1;i<=NR;i++)if(!(p[i] in k)&&(q[i] in k)){k[p[i]]=1;c=1}}while(c);for(i=1;i<=NR;i++)if(p[i] in k)print "P",l[i]}')
printf '%s\\n' "$out"
for p in $(printf '%s\\n' "$out" | awk '{print $2}'); do awk -v p="$p" '/^Pss:/{print "S",p,$2}' "/proc/$p/smaps_rollup" 2>/dev/null; done
echo "@E"
done`;
const PS = `[Console]::OutputEncoding=[Text.Encoding]::UTF8
while ($null -ne ($l=[Console]::In.ReadLine())) {
$o=Get-CimInstance Win32_OperatingSystem
"@M $($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)"
Get-CimInstance Win32_Process | ForEach-Object { $c=[string]$_.CommandLine; if ($c.Length -gt 6000) {$c=$c.Substring(0,6000)}; "P $($_.ProcessId) $($_.ParentProcessId) $([math]::Round($_.WorkingSetSize/1KB)) $($c -replace '\\s+',' ')" }
"@E"
}`;

const probes = new Map();
function open(distro) {
  const key = distro || '';
  let s = probes.get(key); if (s) return s;
  const p = distro ? wsl.shell(distro, SH)
    : WIN ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
      : spawn('bash', ['-c', SH], { stdio: ['pipe', 'pipe', 'ignore'] });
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
function ask(distro, pids) {
  const s = open(distro);
  clearTimeout(s.timer); s.timer = setTimeout(() => { try { s.p.kill(); } catch {} }, 90000);      // không ai hỏi nữa thì tắt
  return new Promise(ok => { const t = setTimeout(ok, 8000, null); s.wait.push(o => { clearTimeout(t); ok(o); }); s.p.stdin.write(pids.join(' ') + '\n'); });
}
// kết quả cho một phiên: { total, free, procs: [{ pid, ppid, kb, cmd }] }, tiến trình gốc đứng đầu
const measure = async (distro, pid) => (await measureAll(distro, [pid])).get(pid) || null;
// nhiều phiên cùng một nơi thì chỉ hỏi một lượt
async function measureAll(distro, pids) {
  pids = pids.filter(Boolean); const got = new Map(), out = pids.length ? await ask(distro, pids) : null; if (!out) return got;
  const mem = /^@M (\d+) (\d+)/m.exec(out), all = new Map(), kids = new Map();
  for (const m of out.matchAll(/^P\s+(\d+)\s+(\d+)\s+(\d+) ?(.*)$/gm)) { const x = { pid: +m[1], ppid: +m[2], kb: +m[3], cmd: m[4].trim() }; all.set(x.pid, x); if (!kids.has(x.ppid)) kids.set(x.ppid, []); kids.get(x.ppid).push(x); }
  for (const m of out.matchAll(/^S (\d+) (\d+)/gm)) if (all.has(+m[1])) all.get(+m[1]).kb = +m[2];
  for (const pid of pids) {
    if (!all.has(pid)) continue;
    const procs = [], seen = new Set(), go = x => { if (seen.has(x.pid)) return; seen.add(x.pid); procs.push(x); (kids.get(x.pid) || []).forEach(go); }; go(all.get(pid));
    got.set(pid, { total: mem ? +mem[1] : 0, free: mem ? +mem[2] : 0, procs });
  }
  return got;
}
// Windows: đúng con số ở cột Memory của Task Manager (private working set), theo từng pid, tính bằng KB.
// Dùng typeperf có sẵn của Windows vì nhẹ hơn mở PowerShell; Windows không phải tiếng Anh có thể không đọc được, khi đó trả về rỗng.
function privateWs(exe) {
  const n = exe.replace(/\.exe$/i, ''), of = c => `\\Process(${n}*)\\${c}`;
  return new Promise(ok => execFile('typeperf', [of('ID Process'), of('Working Set - Private'), '-sc', '1'], { windowsHide: true, timeout: 9000 }, (_e, out) => ok(readPerf(String(out || '')))));
}
function readPerf(out) {
  const rows = out.split(/\r?\n/).filter(l => l.startsWith('"')).map(l => l.slice(1).replace(/"\s*$/, '').split('","')), [head, vals] = rows, by = {}, got = new Map(); if (!vals) return got;
  head.forEach((h, i) => { const m = /Process(?: V2)?\(([^)]*)\)\\(.+)$/i.exec(h); if (m) (by[m[1]] ||= {})[/^ID/i.test(m[2]) ? 'pid' : 'b'] = parseFloat(vals[i]); });
  for (const x of Object.values(by)) if (x.pid && x.b >= 0) got.set(x.pid, x.b / 1024);
  return got;
}
const stop = () => { for (const s of probes.values()) { clearTimeout(s.timer); try { s.p.kill(); } catch {} } probes.clear(); };
module.exports = { measure, measureAll, privateWs, readPerf, stop };
