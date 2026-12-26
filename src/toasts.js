'use strict';
// Thông báo của Windows: một phiên cần bạn, hoặc vừa xong, trong lúc bạn đang ở app khác.
const { app, Notification, shell } = require('electron');
const path = require('path'), fs = require('fs');
const { execFile } = require('child_process');
const WIN = process.platform === 'win32', APP_ID = 'com.nahcenter.app', CLSID = '{7C1E5B0A-3D52-4F0B-9B7E-2A6D4C81F3E9}';
const ROOT = path.join(__dirname, '..'), ICON = path.join(__dirname, 'icon.ico');
// mở từ lối tắt cũ (electron.exe) thì cũng chuyển lối tắt sang Nah Center.exe
const OWN = path.join(path.dirname(process.execPath), 'Nah Center.exe'), EXE = WIN && fs.existsSync(OWN) ? OWN : process.execPath;

// Icon đã ghim ở taskbar hay để ngoài Desktop từ hồi app còn chạy bằng electron.exe: chuyển sang Nah Center.exe, vì electron.exe không còn nữa
module.exports.fixPins = () => {
  if (!WIN || EXE !== OWN) return; const dir = path.dirname(OWN), old = path.join(dir, 'electron.exe').toLowerCase(), pins = path.join(app.getPath('appData'), 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned');
  for (const d of [path.join(pins, 'TaskBar'), path.join(pins, 'StartMenu'), app.getPath('desktop'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')]) {
    let files = []; try { files = fs.readdirSync(d).filter(f => /\.lnk$/i.test(f)); } catch {}
    for (const f of files) try { const l = path.join(d, f); if (shell.readShortcutLink(l).target.toLowerCase() === old) shell.writeShortcutLink(l, 'update', { target: OWN }); } catch {}
  }
  setTimeout(() => require('../bin/brand').sweep(dir), 10000).unref();
};

module.exports.setup = function setupToasts({ getWin, go, enabled }) {
  const live = new Map(), wait = new Map();      // giữ tham chiếu, nếu không thì bấm vào thông báo không có tác dụng
  let prepared = false;

  // Windows chỉ hiện thông báo của app có lối tắt trong Start Menu mang đúng mã app.
  // Electron tự tạo được lối tắt đó nhưng thiếu folder của Nah Center (bấm vào ra cửa sổ trống), nên tạo trước cho đủ.
  function prepare() {
    if (prepared) return; prepared = true;
    if (WIN) try {
      app.setToastActivatorCLSID(CLSID);
      const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${app.name}.lnk`);
      const want = { target: EXE, args: `"${ROOT}"`, cwd: path.dirname(process.execPath), description: 'Nah Center', icon: ICON, iconIndex: 0, appUserModelId: APP_ID, toastActivatorClsid: CLSID };
      let now = {}; try { now = shell.readShortcutLink(link); } catch {}
      const same = (a, b) => String(a || '').toLowerCase() === String(b).toLowerCase();
      if (['target', 'args', 'cwd', 'icon', 'appUserModelId', 'toastActivatorClsid'].some(k => !same(now[k], want[k]))) shell.writeShortcutLink(link, 'create', want);
      // bấm vào thông báo cũ khi Nah Center đã tắt (ví dụ sau khi khởi động lại máy) thì mở đúng Nah Center
      setTimeout(() => execFile('reg', ['add', `HKCU\\Software\\Classes\\CLSID\\${CLSID}\\LocalServer32`, '/ve', '/d', `"${EXE}" "${ROOT}"`, '/f'], { windowsHide: true }, () => {}), 8000).unref();
    } catch (e) { console.error('toast:', e.message); }
    Notification.isSupported();                  // Electron đăng ký với Windows ngay, không đợi thông báo đầu tiên
  }
  function clear(id) {
    clearTimeout(wait.get(id)); wait.delete(id);
    const n = live.get(id); live.delete(id); try { n?.close(); } catch {}
  }
  const clearAll = () => { for (const id of new Set([...wait.keys(), ...live.keys()])) clear(id); };
  // đợi một nhịp: agent nền vừa xong thì Claude thường chạy tiếp ngay, lúc đó chưa phải là xong
  function show({ id, title, body, need, test }) {
    clear(id); if (!enabled()) return;
    wait.set(id, setTimeout(() => {
      wait.delete(id); const w = getWin(); if (!w || (w.isFocused() && !test)) return;
      prepare();
      const n = new Notification({ id, title, body, silent: !need });
      n.on('click', () => { clear(id); go(id); });
      n.on('failed', (_e, err) => console.error('toast:', err));
      live.set(id, n); n.show();
    }, test ? 0 : need ? 400 : 1500));
  }
  return { prepare, show, clear, clearAll, APP_ID };
};
