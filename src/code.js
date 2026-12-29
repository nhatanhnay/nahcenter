// Dấu của bộ code trong src/, tính một lần lúc nạp. Tiến trình nền và app mỗi bên giữ dấu của mình: khác nhau nghĩa là app vừa cập nhật mà tiến trình nền còn là bản trước.
const fs = require('fs'), path = require('path'), h = require('crypto').createHash('sha1');
(function go(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const f = path.join(dir, e.name); if (e.isDirectory()) go(f); else { h.update(e.name + '\0'); h.update(fs.readFileSync(f)); }
  }
})(__dirname);
module.exports = h.digest('hex');
