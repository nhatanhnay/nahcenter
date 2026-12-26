// Các file hướng dẫn Claude Code đọc: CLAUDE.md, rules, skills... Liệt kê, đọc và ghi.
// Quy tắc file nào được đọc lúc nào: https://code.claude.com/docs/en/memory
const { T } = require('./i18n');
const path = require('path');
const os = require('os');
const fsp = require('fs').promises;
const wsl = require('./wsl');

module.exports = function guides({ ipcMain, filesOf }) {
  const allowed = new Map();                          // cwd -> các đường dẫn ngoài project đã được liệt kê
  // một "thế giới" đường dẫn: Linux trong WSL, hoặc hệ thống hiện tại
  async function world(cwd) {
    const w = wsl.parse(cwd);
    if (w) {
      const p = await wsl.probe(w.distro), P = path.posix;
      return { P, root: w.dir, home: p?.home, claude: p?.home && P.join(p.home, '.claude'), fs: f => wsl.toUnc(w.distro, f) };
    }
    const home = os.homedir();
    return { P: path, root: path.resolve(cwd), home, claude: process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), fs: f => f };
  }
  const inside = (P, dir, f) => { const r = P.relative(dir, f); return r === '' || (!r.startsWith('..') && !P.isAbsolute(r)); };

  async function mdIn(W, dir, depth = 4) {
    const es = await fsp.readdir(W.fs(dir), { withFileTypes: true }).catch(() => []), out = [];
    for (const e of es) {
      const f = W.P.join(dir, e.name);
      if (e.name.toLowerCase().endsWith('.md') && !e.isDirectory()) out.push(f);
      else if (depth && (e.isDirectory() || e.isSymbolicLink())) out.push(...await mdIn(W, f, depth - 1));
    }
    return out;
  }
  const text = (W, f) => fsp.readFile(W.fs(f), 'utf8').catch(() => null);
  async function imports(W, file, seen, depth = 4) {
    const s = await text(W, file); if (!s || !depth) return;
    const clean = s.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
    for (const m of clean.matchAll(/(?:^|\s)@((?:\\ |[^\s\\])+)/g)) {
      let f = m[1].replace(/\\ /g, ' ').replace(/[.,;:)]+$/, '');
      f = f.startsWith('~/') ? W.P.join(W.home || '', f.slice(2)) : W.P.resolve(W.P.dirname(file), f);
      if (seen.has(f) || !await fsp.stat(W.fs(f)).then(x => x.isFile(), () => false)) continue;
      seen.set(f, file); await imports(W, f, seen, depth - 1);
    }
  }

  ipcMain.handle('guide:list', async (_, cwd) => {
    const W = await world(cwd), { P, root } = W, all = [], seen = new Set();
    const rel = f => inside(P, root, f) ? P.relative(root, f).replace(/\\/g, '/') : W.home && inside(P, W.home, f) ? '~/' + P.relative(W.home, f).replace(/\\/g, '/') : f;
    const has = f => fsp.stat(W.fs(f)).then(s => s.isFile(), () => false);
    const add = (group, f, note = '', missing) => { if (!seen.has(f)) { seen.add(f); all.push({ group, file: f, label: rel(f), note, missing }); } };
    // 1. đọc đầu mỗi phiên
    const main = [P.join(root, 'CLAUDE.md'), P.join(root, '.claude', 'CLAUDE.md'), P.join(root, 'CLAUDE.local.md')], start = [];
    // tên thật trên ổ đĩa: Linux phân biệt hoa thường nên "Claude.md" không được đọc
    const names = new Set(await fsp.readdir(W.fs(root)).catch(() => []));
    for (const f of main) if (P.dirname(f) === root ? names.has(P.basename(f)) : await has(f)) start.push(f);
    for (let d = P.dirname(root); d !== P.dirname(d); d = P.dirname(d)) for (const n of ['CLAUDE.md', 'CLAUDE.local.md']) { const f = P.join(d, n); if (await has(f)) start.push(f); }
    const agents = P.join(root, 'AGENTS.md'), hasAgents = names.has('AGENTS.md');
    if (!start.length && hasAgents) start.push(agents);
    if (!start.includes(main[0]) && !start.includes(main[1])) add('start', main[0], T('chưa có, bấm để tạo'), true);
    for (const f of start) add('start', f, f === main[2] ? T('chỉ mình bạn') : inside(P, root, f) ? '' : T('từ folder cha'));
    if (hasAgents && !start.includes(agents)) add('start', agents, T('phiên ChatGPT và Gemini đọc file này'));      // không có AGENTS.md thì phiên ChatGPT đọc CLAUDE.md, xem codex.js
    if (names.has('GEMINI.md')) add('start', P.join(root, 'GEMINI.md'), T('phiên Gemini đọc file này'));
    const user = W.claude ? P.join(W.claude, 'CLAUDE.md') : null, imp = new Map();
    for (const f of [...start, ...(user ? [user] : [])]) await imports(W, f, imp);
    for (const [f, by] of imp) if (!by.startsWith(W.claude || '\0')) add('start', f, T`gọi từ ${P.basename(by)}`);
    const scoped = async f => /^---[\s\S]*?^paths\s*:/m.test((await text(W, f) || '').slice(0, 3000));
    for (const f of await mdIn(W, P.join(root, '.claude', 'rules'))) await scoped(f) ? add('need', f, T('khi đụng tới đúng loại file')) : add('start', f);
    // 2. đọc khi cần
    const files = await filesOf(cwd);
    for (const f of files) if (/(^|\/)(CLAUDE(\.local)?|AGENTS)\.md$/.test(f) && f.includes('/') && !f.startsWith('.claude/')) add('need', P.join(root, f), T('khi làm việc trong folder này'));
    for (const [d, n] of [['skills', 'skill'], ['agents', 'agent'], ['commands', T('lệnh')]]) for (const f of await mdIn(W, P.join(root, '.claude', d))) if (d !== 'skills' || P.basename(f) === 'SKILL.md') add('need', f, n);
    // 3. dùng chung
    if (user) { const u = await has(user); add('user', user, u ? '' : T('chưa có, bấm để tạo'), !u); for (const [f, by] of imp) add('user', f, T`gọi từ ${P.basename(by)}`); }
    for (const [f, n] of W.home ? [['.codex/AGENTS.md', 'ChatGPT'], ['.gemini/GEMINI.md', 'Gemini'], ['.gemini/AGENTS.md', 'Gemini']] : []) { const both = P.join(W.home, ...f.split('/')); if (await has(both)) add('user', both, n); }
    if (W.claude) {
      for (const f of await mdIn(W, P.join(W.claude, 'rules'))) add('user', f);
      for (const f of await mdIn(W, P.join(W.claude, 'projects', root.replace(/[^a-zA-Z0-9]/g, '-'), 'memory'), 1)) add('user', f, T('Claude tự ghi nhớ cho project này'));
    }
    // cài đặt JSON: quyền, hook, MCP
    for (const [f, n] of [[P.join(root, '.claude', 'settings.local.json'), T('chỉ mình bạn')], [P.join(root, '.claude', 'settings.json'), T('chung cho project')], [P.join(root, '.mcp.json'), 'MCP server'], ...(W.claude ? [[P.join(W.claude, 'settings.json'), T('mọi project')]] : [])]) { const u = await has(f); add('conf', f, u ? n : T`${n}, chưa có`, !u); }
    // 4. .md khác
    for (const f of files.filter(f => /\.md$/i.test(f) && !f.startsWith('.claude/')).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)).slice(0, 60)) {
      const full = P.join(root, f), b = P.basename(f);
      add('other', full, /^claude(\.local)?\.md$/i.test(b) && !/^CLAUDE(\.local)?\.md$/.test(b) ? T('cần đổi tên thành CLAUDE.md để được đọc') : '');
    }
    allowed.set(cwd, new Set(all.filter(x => !inside(P, root, x.file)).map(x => x.file)));
    return all;
  });

  // chỉ đụng tới file trong project, hoặc file ngoài project đã có trong danh sách ở trên
  async function at(cwd, file) {
    const W = await world(cwd), f = W.P.resolve(W.root, file);
    return inside(W.P, W.root, f) || allowed.get(cwd)?.has(f) ? { f, disk: W.fs(f) } : null;
  }
  ipcMain.handle('guide:read', async (_, cwd, file) => {
    const a = await at(cwd, file); if (!a) return { error: T('File này nằm ngoài project.') };
    try {
      const st = await fsp.stat(a.disk); if (st.size > 2e6) return { error: T('File lớn hơn 2 MB, hãy mở bằng VS Code.') };
      const s = await fsp.readFile(a.disk, 'utf8'); if (s.includes('\0')) return { error: T('Đây không phải file chữ.') };
      return { text: s.replace(/^\ufeff/, '').replace(/\r\n/g, '\n'), crlf: /\r\n/.test(s), bom: s.startsWith('\ufeff'), mtime: st.mtimeMs };
    } catch (e) { return e.code === 'ENOENT' ? { missing: true, text: '', mtime: 0 } : { error: T`Không đọc được file: ${e.message}` }; }
  });
  ipcMain.handle('guide:stat', async (_, cwd, file) => { const a = await at(cwd, file); return a ? fsp.stat(a.disk).then(s => s.mtimeMs, () => 0) : 0; });
  ipcMain.handle('guide:write', async (_, cwd, file, { text: s, crlf, bom, mtime, force }) => {
    const a = await at(cwd, file); if (!a) return { error: T('File này nằm ngoài project.') };
    try {
      const now = await fsp.stat(a.disk).then(x => x.mtimeMs, () => 0);
      if (!force && now !== mtime) return { conflict: true };
      if (!now) await fsp.mkdir(path.dirname(a.disk), { recursive: true });
      await fsp.writeFile(a.disk, (bom ? '\ufeff' : '') + (crlf ? s.replace(/\n/g, '\r\n') : s));
      return { mtime: (await fsp.stat(a.disk)).mtimeMs };
    } catch (e) { return { error: T`Không lưu được: ${e.message}` }; }
  });
};
