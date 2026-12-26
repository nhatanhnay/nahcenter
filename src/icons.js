'use strict';
// Mọi icon của app. Hình và hiệu ứng rê chuột lấy từ It's Hover (https://www.itshover.com), giấy phép Apache 2.0, xem icons-LICENSE.txt.
// Đã sửa: bản gốc là React và Motion, ở đây là SVG thường và Web Animations; nét thống nhất đầu tròn; hiệu ứng chạy một lần rồi thôi.
// Riêng plus, minus, folder, stop, slash, left là vẽ thêm cho cùng kiểu, vì bộ đó không có.
// Mỗi icon: [khung vẽ, hình, hiệu ứng]. Hiệu ứng: [lớp, các mốc, mili giây, trễ].
const P = (d, c) => `<path${c ? ` class="${c}"` : ''} d="${d}"/>`, G = (c, ...s) => `<g class="${c}">${s.join('')}</g>`, L = (d, c) => `<path pathLength="1" class="${c}" d="${d}"/>`;
const mv = (...t) => ({ transform: t }), pen = { strokeDasharray: ['0 1.2', '1.2 0'] };
const ICONS = {
  moon: [24, P('M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z', 'a'), [['a', mv('none', 'rotate(-15deg) scale(1.1)', 'none'), 500]]],
  book: [48, P('M24 40.5V10.5') + P('M24 41C31.0005 36.9995 37.9995 36.9995 45 41V10.0003C37.9995 5.99989 31.0005 5.99989 24 10.0003C16.9995 5.99989 10.0005 5.99989 3 10.0003V41C10.0005 36.9995 16.9995 36.9995 24 41Z') + L('M31 18C33.6 17 36 17 38.5 17.8', 'a') + L('M31 26.5C33.6 25.5 36 25.5 38.5 26.3', 'b'), [['a', pen, 300, 60], ['b', pen, 300, 300]]],
  history: [24, P('M12 8l0 4l2 2', 'a') + P('M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5', 'b'), [['a', mv('none', 'rotate(-30deg)', 'none'), 550], ['b', mv('none', 'rotate(-45deg)', 'none'), 600]]],
  clock: [24, P('M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0') + P('M12 7v5l3 3', 'a'), [['a', mv('none', 'rotate(360deg)'), 1000]]],
  x: [24, P('M18 6l-12 12', 'a') + P('M6 6l12 12', 'b'), [['a', mv('none', 'rotate(15deg) scale(1.1)', 'none'), 350], ['b', mv('none', 'rotate(-15deg) scale(1.1)', 'none'), 350]]],
  dots: [24, P('M5 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'a') + P('M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'b') + P('M19 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'c'), [['a', mv('translateX(-2px)', 'none'), 300], ['b', mv('none', 'scale(1.3)', 'none'), 300, 100], ['c', mv('translateX(2px)', 'none'), 300, 200]]],
  terminal: [24, P('M5 7l5 5l-5 5', 'a') + P('M12 19l7 0', 'b'), [['a', mv('none', 'translateX(2px)', 'none'), 300], ['b', { opacity: [1, 0, 1, 0, 1] }, 800]]],
  up: [24, G('a', P('M12 5l0 14'), P('M16 9l-4 -4'), P('M8 9l4 -4')), [['a', mv('none', 'translateY(-4px)', 'none'), 500]]],
  down: [24, P('M6 9l6 6l6 -6', 'a'), [['a', mv('none', 'translateY(3px)', 'none'), 500]]],
  right: [24, P('M9 6l6 6l-6 6', 'a'), [['a', mv('none', 'translateX(4px)', 'none'), 600]]],
  left: [24, P('M15 6l-6 6l6 6', 'a'), [['a', mv('none', 'translateX(-4px)', 'none'), 600]]],
  back: [24, G('a', P('M5 12l14 0'), P('M5 12l4 4'), P('M5 12l4 -4')), [['a', mv('none', 'translateX(-4px)', 'none'), 500]]],
  forward: [24, G('a', P('M5 12l14 0'), P('M15 16l4 -4'), P('M15 8l4 4')), [['a', mv('none', 'translateX(4px)', 'none'), 500]]],
  rewind: [24, G('a', P('M9 14l-4 -4l4 -4'), P('M5 10h11a4 4 0 1 1 0 8h-1')), [['a', mv('none', 'translateX(-3px)', 'none'), 400]]],
  copy: [24, P('M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1') + P('M7 7m0 2.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z', 'a'), [['a', mv('none', 'translate(2px,2px)', 'none'), 300]]],
  check: [24, L('M5 12l5 5l10 -10', 'a'), [['a', pen, 400]]],
  remote: [24, G('b', P('M16.247 7.761a6 6 0 0 1 0 8.478'), P('M7.753 16.239a6 6 0 0 1 0-8.478')) + G('c', P('M19.075 4.933a10 10 0 0 1 0 14.134'), P('M4.925 19.067a10 10 0 0 1 0-14.134')) + P('M14 12a2 2 0 1 1 -4 0a2 2 0 0 1 4 0z', 'a'),
    [['a', mv('none', 'scale(1.3)', 'none'), 500], ['b', { transform: ['none', 'scale(1.15)', 'none'], opacity: [1, .6, 1] }, 600, 100], ['c', { transform: ['none', 'scale(1.15)', 'none'], opacity: [1, .4, 1] }, 700, 200]]],
  shield: [24, P('M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06') + L('M15 19l2 2l4 -4', 'a'), [['a', pen, 400]]],
  pen: [32, P('m10.5,27.5l-8,2 2-8L22.257,3.743c1.657-1.657,4.343-1.657,6,0s1.657,4.343,0,6L10.5,27.5Z', 'a'), [['a', mv('none', 'translate(1px,-2px) rotate(-6deg)', 'translate(-1px,-4px) rotate(-4deg)', 'translate(1px,-2px) rotate(-6deg)', 'none'), 700]]],
  list: [24, L('M9 6l11 0', 'a') + L('M9 12l11 0', 'b') + L('M9 18l11 0', 'c') + P('M5 6l0 .01M5 12l0 .01M5 18l0 .01'), [['a', pen, 250], ['b', pen, 250, 100], ['c', pen, 250, 200]]],
  sparkles: [24, P('M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2z', 'c') + P('M16 6a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2z', 'b') + P('M9 18a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z', 'a'), [['a', mv('none', 'scale(1.12)', 'none'), 600], ['b', { opacity: [1, .3, 1] }, 500, 100], ['c', { opacity: [1, .3, 1] }, 500, 250]]],
  file: [24, L('M14 3v4a1 1 0 0 0 1 1h4', 'a') + P('M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z') + L('M9 17h6', 'b') + L('M9 13h6', 'b'), [['a', pen, 300], ['b', pen, 400, 200]]],
  picture: [24, P('M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z') + P('M15 13a3 3 0 1 1 -6 0a3 3 0 0 1 6 0z', 'a'), [['a', mv('none', 'scale(1.2)', 'none'), 450]]],
  bookmark: [48, P('M24 34L41 44V8C41 5.23858 38.7614 3 36 3H12C9.23858 3 7 5.23858 7 8V44L24 34Z', 'a'), [['a', mv('none', 'translateY(3px) scaleY(.92)', 'none'), 360]]],
  expand: [24, G('a', P('m15 9 6-6'), P('M21 8V3h-5')) + G('b', P('m15 15 6 6'), P('M21 16v5h-5')) + G('c', P('m3 21 6-6'), P('M3 16v5h5')) + G('d', P('M9 9 3 3'), P('M3 8V3h5')), [['a', mv('none', 'translate(2px,-2px)', 'none'), 450], ['b', mv('none', 'translate(2px,2px)', 'none'), 450], ['c', mv('none', 'translate(-2px,2px)', 'none'), 450], ['d', mv('none', 'translate(-2px,-2px)', 'none'), 450]]],
  reload: [24, G('a', P('M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4'), P('M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4')), [['a', mv('none', 'rotate(180deg)'), 400]]],
  out: [24, P('M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6') + G('a', P('M11 13l9 -9'), P('M15 4h5v5')), [['a', mv('none', 'translate(2px,-2px)', 'none'), 450]]],
  side: [24, P('M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z') + P('M9 4l0 16', 'a'), [['a', mv('none', 'translateX(-2px)', 'none'), 450]]],
  download: [24, P('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4') + G('a', P('M12 15V3'), P('m7 10 5 5 5-5')), [['a', { transform: ['none', 'translateY(6px)', 'translateY(-6px)', 'none'], opacity: [1, 0, 0, 1], offset: [0, .45, .55, 1] }, 900]]],
  gear: [32, G('a', P('M21 16a5 5 0 1 1 -10 0a5 5 0 0 1 10 0z'), P('m30,17.5v-3l-3.388-1.355c-.25-.933-.617-1.815-1.089-2.633l1.436-3.351-2.121-2.121-3.351,1.436c-.817-.472-1.7-.838-2.633-1.089l-1.355-3.388h-3l-1.355,3.388c-.933.25-1.815.617-2.633,1.089l-3.351-1.436-2.121,2.121 1.436,3.351c-.472.817-.838,1.7-1.089,2.633l-3.388,1.355v3l3.388,1.355c.25.933.617,1.815,1.089,2.633l-1.436,3.351 2.121,2.121 3.351-1.436c.817.472 1.7.838 2.633,1.089l1.355,3.388h3l1.355-3.388c.933-.25 1.815-.617 2.633-1.089l3.351,1.436 2.121-2.121-1.436-3.351c.472-.817.838-1.7 1.089-2.633l3.388-1.355Z')), [['a', mv('none', 'rotate(180deg)'), 900]]],
  plus: [24, G('a', P('M12 5l0 14'), P('M5 12l14 0')), [['a', mv('none', 'rotate(90deg)'), 350]]],
  minus: [24, P('M5 12l14 0', 'a'), [['a', mv('none', 'scaleX(.7)', 'none'), 300]]],
  folder: [24, P('M4 5h5l3 3h8a1 1 0 0 1 1 1v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-12a1 1 0 0 1 1 -1z', 'a'), [['a', mv('none', 'translateY(-2px)', 'none'), 400]]],
  stop: [24, P('M8 7h8a1 1 0 0 1 1 1v8a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-8a1 1 0 0 1 1 -1z', 'a full'), [['a', mv('none', 'scale(.85)', 'none'), 350]]],
  slash: [24, P('M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z') + P('M14 8l-4 8', 'a'), [['a', mv('none', 'rotate(18deg)', 'none'), 400]]],
};
const svg = name => { const [box, shape] = ICONS[name], t = document.createElement('template'); t.innerHTML = `<svg class="ico" data-i="${name}" viewBox="0 0 ${box} ${box}" style="--k:${box / 24}" aria-hidden="true">${shape}</svg>`; return t.content.firstChild; };
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function lively(s) {
  if (calm.matches || s.getAnimations({ subtree: true }).length) return;
  for (const [c, frames, duration, delay = 0] of ICONS[s.dataset.i][2]) for (const e of s.querySelectorAll('.' + c)) e.animate(frames, { duration, delay, easing: 'ease-in-out', fill: 'backwards' });
}
// rê chuột vào nút thì icon trong nút đó động đậy một lần
document.addEventListener('pointerover', e => {
  const b = e.target.closest?.('button,[role=button]'); if (!b || b.disabled || e.pointerType === 'touch' || b.contains(e.relatedTarget)) return;
  for (const s of b.querySelectorAll('svg.ico')) if (s.closest('button,[role=button]') === b) lively(s);
});
for (const e of document.querySelectorAll('[data-icon]')) e.replaceWith(svg(e.dataset.icon));      // icon viết sẵn trong index.html
