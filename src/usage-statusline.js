// Claude Code gọi file này làm status line và đưa JSON của phiên qua stdin.
// Việc duy nhất: ghi lại mức usage cho Nah Center, rồi chạy tiếp status line riêng của bạn nếu có.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const out = process.argv[2];
const raw = fs.readFileSync(0, 'utf8');
const now = Date.now();

function newer(old, cur) {
  if (!cur || typeof cur.used_percentage !== 'number') return old;
  const next = { pct: cur.used_percentage, reset: cur.resets_at || 0, at: now };
  if (!old || old.reset * 1000 <= now || now - old.at > 30 * 60e3) return next;
  // nhiều phiên cùng ghi: phiên nằm im lâu mang số cũ, không để nó đè số mới
  if (next.reset > old.reset + 60) return next;
  if (next.reset < old.reset - 60 || next.pct < old.pct) return old;
  return next;
}
try {
  const r = JSON.parse(raw).rate_limits;
  if (r && out) {
    let old = {}; try { old = JSON.parse(fs.readFileSync(out, 'utf8')); } catch {}
    const next = JSON.stringify({ five: newer(old.five, r.five_hour), week: newer(old.week, r.seven_day) });
    const tmp = `${out}.${process.pid}`;
    fs.writeFileSync(tmp, next); fs.renameSync(tmp, out);
  }
} catch {}
try {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const own = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).statusLine;
  if (own && own.command) {
    const [sh, a] = process.platform !== 'win32' ? ['sh', ['-c']] : process.env.MSYSTEM ? ['bash', ['-c']] : ['powershell', ['-NoProfile', '-Command']];
    const r = spawnSync(sh, [...a, own.command], { input: raw, encoding: 'utf8', timeout: 5000, windowsHide: true });
    process.stdout.write(r.stdout || '');
  }
} catch {}
