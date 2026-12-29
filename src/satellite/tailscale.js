// Đường từ điện thoại về máy: "tailscale serve" chuyển địa chỉ https riêng của máy này vào cổng của Satellite. Chỉ thiết bị trong mạng Tailscale của bạn vào được.
const { T } = require('../i18n');
const fs = require('fs'), path = require('path'), { execFile, spawn } = require('child_process');
// tìm lại mỗi lần, vì bạn có thể cài Tailscale trong lúc đang mở bảng
const exe = () => process.env.NAH_TAILSCALE || [process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Tailscale', 'tailscale.exe')].find(f => f && fs.existsSync(f)) || 'tailscale';
const ask = (...a) => new Promise(ok => execFile(exe(), [...a, '--json'], { timeout: 6000, windowsHide: true, maxBuffer: 8e6 }, (e, out) => { if (e?.code === 'ENOENT') return ok({ missing: true }); try { ok({ json: JSON.parse(out) || {} }); } catch { ok({}); } }));

module.exports = function tailscale(port) {
  let job = null, consent = '', failed = '';
  const ours = new RegExp(`^(https?://)?(localhost|127\\.0\\.0\\.1):${port}/?$|^${port}$`), served = async () => { const { json } = await ask('serve', 'status'); return json ? [json, ...Object.values(json.Foreground || {})] : []; };
  const mine = all => { for (const c of all) for (const [at, web] of Object.entries(c.Web || {})) if (ours.test(web?.Handlers?.['/']?.Proxy || '') && /^[a-z0-9.-]+:\d+$/i.test(at)) return at; };
  // missing: chưa cài. stopped: chưa đăng nhập hay chưa bật. off: chưa nối. on: xong. public: đang mở ra internet vì lệnh funnel
  async function route() {
    const [me, all] = await Promise.all([ask('status'), served()]); if (me.missing) return { state: 'missing' }; if (me.json && me.json.BackendState !== 'Running') return { state: 'stopped' };
    const at = mine(all); if (at) return { state: all.some(c => c.AllowFunnel?.[at]) ? 'public' : 'on', url: 'https://' + at.replace(/:443$/, '') };
    return { state: 'off', linking: !!job, consent, failed };
  }
  // Cổng 443 của máy này trong mạng riêng có khi đã dùng cho việc khác: không ghi đè, lấy cổng kế tiếp
  async function link() {
    if (job) return { ok: true }; consent = failed = ''; const all = await served(), at = mine(all), open = at && all.some(c => c.AllowFunnel?.[at]); if (at && !open) return { ok: true };
    // đang mở ra internet thì nối lại đúng cổng đó: lệnh serve bỏ funnel của cổng
    const taken = p => all.some(c => c.TCP?.[p]), out = open ? at.split(':').pop() : [443, 8443, 10000].find(p => !taken(p)); if (!out) { failed = T('Tailscale trên máy này đã dùng hết các cổng https cho việc khác.'); return { ok: false }; }
    const p = job = spawn(exe(), ['serve', '--bg', `--https=${out}`, `localhost:${port}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let said = '';
    // lần đầu Tailscale đưa một link để chủ mạng đồng ý bật https, rồi tự đợi
    const hear = d => { said = (said + d).slice(-4000); consent ||= /https:\/\/login\.tailscale\.com\/[\w\-./?=&%]+/.exec(said)?.[0] || ''; }; p.stdout.on('data', hear); p.stderr.on('data', hear);
    const late = setTimeout(() => p.kill(), 15 * 60e3), over = why => { if (job !== p) return; clearTimeout(late); job = null; consent = ''; if (why) failed = why; };
    p.on('error', e => over(e.message)); p.on('exit', c => over(c ? said.trim().split('\n').pop().slice(0, 200) || T('Tailscale chưa nối được.') : '')); return { ok: true };
  }
  // tắt thì gỡ đúng đường mình đã nối, không đụng cấu hình khác
  async function unlink() { job?.kill(); job = null; consent = failed = ''; const at = mine(await served()); if (at) await new Promise(ok => execFile(exe(), ['serve', `--https=${at.split(':').pop()}`, `localhost:${port}`, 'off'], { timeout: 8000, windowsHide: true }, () => ok())); }
  return { route, link, unlink };
};
