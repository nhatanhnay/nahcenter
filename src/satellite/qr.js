// Mã QR cho địa chỉ ngắn (tới 106 ký tự), chuẩn ISO 18004: kiểu byte, mức sửa lỗi L, cỡ 1 tới 5. Trả về mảng hàng '0'/'1', dài quá thì null.
const DATA = [19, 34, 55, 80, 108], FIX = [7, 10, 15, 20, 26];
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function fix(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const h = [...g, 0]; for (let j = 0; j < g.length; j++) h[j + 1] ^= mul(g[j], EXP[i]); g = h; }
  const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], f); }
  return r.slice(data.length);
}
module.exports = function qr(text) {
  const bytes = [...Buffer.from(text)], v = DATA.findIndex(n => bytes.length <= n - 2); if (v < 0) return null;
  const bits = []; const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8)); put(0, Math.min(4, DATA[v] * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0xec; data.length < DATA[v]; p ^= 0xec ^ 0x11) data.push(p);
  const N = 21 + 4 * v, m = Array.from({ length: N }, () => Array(N).fill(null)), set = (y, x, d) => { if (y >= 0 && x >= 0 && y < N && x < N) m[y][x] = +d; };
  for (const [y0, x0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) { const r = Math.max(Math.abs(y - 3), Math.abs(x - 3)); set(y0 + y, x0 + x, r !== 2 && r < 4); }
  if (v) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(N - 7 + y, N - 7 + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  for (let i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // thông tin định dạng: mức L, mặt nạ 0
  let f = 0b01000 << 10; for (let i = 14; i >= 10; i--) if (f >> i & 1) f ^= 0x537 << (i - 10); f = (0b01000 << 10 | f) ^ 0x5412;
  for (let i = 0; i < 15; i++) { const b = f >> i & 1; if (i < 6) set(i, 8, b); else if (i < 8) set(i + 1, 8, b); else set(N - 15 + i, 8, b); if (i < 8) set(8, N - 1 - i, b); else set(8, i < 9 ? 7 : 14 - i, b); }
  set(N - 8, 8, 1);
  const all = [...data, ...fix(data, FIX[v])]; let k = 0;
  for (let x = N - 1, up = true; x > 0; x -= 2, up = !up) { if (x === 6) x--; for (let i = 0; i < N; i++) for (const c of [x, x - 1]) { const y = up ? N - 1 - i : i; if (m[y][c] !== null) continue; const bit = k < all.length * 8 ? all[k >> 3] >> (7 - k % 8) & 1 : 0; k++; m[y][c] = bit ^ ((y + c) % 2 === 0 ? 1 : 0); } }
  return m.map(r => r.join(''));
};
