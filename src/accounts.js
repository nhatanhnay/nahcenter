// Tài khoản Claude: mỗi nơi một đăng nhập, chung với lệnh claude và VS Code ở đó. Nơi (place): '' là Windows, còn lại là tên bản WSL.
// Đăng nhập, đăng xuất đều do Claude Code gốc làm; Nah Center chỉ hỏi email và gói đang dùng, không đọc hay lưu token.
const { execFile } = require('child_process'), os = require('os'), path = require('path');
const wsl = require('./wsl');

module.exports = ({ bundledCli, env }) => {
  async function cli(place, args, more = {}) {
    if (place) { const p = await wsl.probe(place); return p?.bin ? wsl.claude({ distro: place, dir: '/' }, args, { NAH_BIN: p.bin, ...more }) : ''; }
    const file = bundledCli(); if (!file) return '';
    return new Promise(ok => execFile(file, args, { env: { ...env(), ...more }, windowsHide: true, timeout: 30000 }, (_e, out) => ok(String(out || ''))));
  }
  async function status(place) {
    const out = await cli(place, ['auth', 'status']).catch(() => '');
    try { const r = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); return { on: !!r.loggedIn, email: r.email || '', plan: r.subscriptionType || '', key: !r.email && r.loggedIn && r.authMethod !== 'claude.ai' }; } catch { return null; }
  }
  // Bản 1.7 cho thêm tài khoản phụ ở ~/.nahcenter/accounts/<mã>. Phần đó đã bỏ, nên đăng xuất chúng một lần, không để lại đăng nhập nào nằm quên.
  async function dropExtra(place, id) {
    if (!/^[a-z0-9]{4,16}$/.test(id || '')) return;
    const home = place ? (await wsl.probe(place))?.home : os.homedir(); if (!home) return;
    await cli(place, ['auth', 'logout'], { CLAUDE_CONFIG_DIR: (place ? path.posix : path).join(home, '.nahcenter', 'accounts', id) }).catch(() => '');
  }
  return { status, dropExtra };
};
