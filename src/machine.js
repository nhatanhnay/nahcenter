'use strict';
// CPU, ổ đĩa và card của cả máy, 2 giây một số. Chỉ đo khi cửa sổ đang hiện.
// CPU đọc thẳng từ hệ thống. Ổ đĩa và card mỗi thứ một tiến trình nhỏ in số liên tục, nhẹ hơn nhiều so với cứ 2 giây lại mở một cái mới.
const { T } = require('./i18n');
const os = require('os'), fs = require('fs'), { spawn } = require('child_process');
const WIN = process.platform === 'win32', EVERY = 2;
const kids = new Map(), again = new Map();      // tên: tiến trình đang chạy, và lúc được thử lại
let timer = null, cpuWas = null, diskWas = null, disk = null, cards = new Map();

function feed(name, exe, args, line) {
  if (kids.has(name) || Date.now() < (again.get(name) || 0)) return;
  let buf = '', got = false, p; again.set(name, Date.now() + 600000);
  try { p = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; }
  kids.set(name, p); p.exe = exe; p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { buf += d; const rows = buf.split(/\r?\n/); buf = rows.pop(); for (const r of rows) if (r.trim() && line(r)) got = true; });
  // chưa in ra được số nào tức là máy không có thứ này: 10 phút nữa mới thử lại
  const gone = () => { if (kids.get(name) !== p) return; kids.delete(name); again.set(name, Date.now() + (got ? 10000 : 600000)); };
  p.on('error', gone); p.on('exit', gone);
}

// typeperf: dòng đầu là tên cột, các dòng sau là số
const DISK = ['\\PhysicalDisk(*)\\% Idle Time', '\\PhysicalDisk(_Total)\\Disk Read Bytes/sec', '\\PhysicalDisk(_Total)\\Disk Write Bytes/sec'];
function perfReader() {
  let cols = null;
  return row => {
    if (!row.startsWith('"')) return null; const v = row.trim().replace(/^"|"$/g, '').split('","');
    if (/^\(PDH/.test(v[0])) { cols = v; return null; } if (!cols) return null;
    let top = null, all = null, read = 0, write = 0;
    cols.forEach((c, i) => {
      const x = parseFloat(v[i]), m = /PhysicalDisk\(([^)]*)\)\\(.+)$/i.exec(c); if (!m || !(x >= 0)) return;
      if (/read/i.test(m[2])) read = x; else if (/write/i.test(m[2])) write = x;
      else { const d = { name: m[1].replace(/^\d+\s*/, '') || T`ổ ${m[1]}`, busy: Math.max(0, Math.min(100, 100 - x)) }; if (/^_total$/i.test(m[1])) all = d; else if (!top || d.busy > top.busy) top = d; }
    });
    top ||= all && { ...all, name: '' }; return top && { ...top, read, write };      // ổ bận nhất, như Task Manager xếp từng ổ
  };
}
// Linux: /proc/diskstats, cột 13 là số mili giây ổ bận
function diskLinux() {
  let text = ''; try { text = fs.readFileSync('/proc/diskstats', 'utf8'); } catch { return null; }
  const now = { at: Date.now(), by: {} }, was = diskWas; diskWas = now;
  for (const l of text.split('\n')) { const f = l.trim().split(/\s+/); if (/^(sd[a-z]+|vd[a-z]+|nvme\d+n\d+|mmcblk\d+)$/.test(f[2])) now.by[f[2]] = [+f[12], +f[5] * 512, +f[9] * 512]; }
  if (!was) return null; const ms = now.at - was.at; let top = null, read = 0, write = 0;
  for (const [name, v] of Object.entries(now.by)) { const o = was.by[name]; if (!o) continue; const busy = Math.max(0, Math.min(100, 100 * (v[0] - o[0]) / ms)); read += (v[1] - o[1]) / ms * 1000; write += (v[2] - o[2]) / ms * 1000; if (!top || busy > top.busy) top = { name, busy }; }
  return top && { ...top, read, write };
}
const CARD = ['--query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits', '-l', String(EVERY)];
function readCard(row) {
  const v = row.split(',').map(x => x.trim()), use = parseFloat(v[2]); if (v.length < 6 || !(use >= 0)) return null;
  return { i: v[0], name: v[1].replace(/^(NVIDIA\s+)?(GeForce\s+)?/i, '').replace(/\s+GPU$/i, ''), use, mem: parseFloat(v[3]) || 0, total: parseFloat(v[4]) || 0, temp: parseFloat(v[5]) || 0 };
}
function cpuNow() {
  const t = { idle: 0, all: 0 }; for (const c of os.cpus()) { t.idle += c.times.idle; for (const x of Object.values(c.times)) t.all += x; }
  const o = cpuWas; cpuWas = t; return o && t.all > o.all ? Math.max(0, Math.min(100, 100 * (1 - (t.idle - o.idle) / (t.all - o.all)))) : null;
}
const fresh = x => x && Date.now() - x.at < EVERY * 4000 ? x : null;      // số cũ quá thì coi như không có
function tick(send) {
  if (WIN) { const read = perfReader(); feed('disk', 'typeperf', [...DISK, '-si', String(EVERY)], row => { const d = read(row); if (d) disk = { ...d, at: Date.now() }; return d; }); }
  else { const d = diskLinux(); disk = d && { ...d, at: Date.now() }; }
  feed('card', 'nvidia-smi', CARD, row => { const g = readCard(row); if (g) cards.set(g.i, { ...g, at: Date.now() }); return g; });
  const cpu = cpuNow(); if (cpu !== null) send('pulse', { cpu, cores: os.cpus().length, disk: fresh(disk), cards: [...cards.values()].filter(fresh) });
}
function watch(on, send) {
  if (on === !!timer) return;
  if (on) { cpuWas = diskWas = null; tick(send); timer = setInterval(tick, EVERY * 1000, send); }
  else { clearInterval(timer); timer = null; disk = null; cards.clear(); for (const [name, p] of [...kids]) { kids.delete(name); again.delete(name); try { p.kill(); } catch {} } }
}
module.exports = { watch, helpers: () => [...kids.values()].filter(p => p.pid).map(p => ({ pid: p.pid, exe: p.exe })), perfReader, readCard };
