'use strict';
// Hội thoại dài: chỉ giữ ruột của những bước ở gần màn hình, phần còn lại là khung trống đúng chiều cao.
// Chữ và dữ liệu vẫn nằm trong bộ nhớ (rất nhẹ), cuộn tới thì dựng lại. Phiên đang ẩn thì chưa dựng gì.
const NEAR = 1500;
// holder: phần bị bỏ ruột, draw: dựng lại, guess: chiều cao ước lượng khi chưa dựng lần nào, busy: đang chạy thì để yên
function watch(t, s, o) {
  Object.assign(s, o);
  if (t.quiet || !t.host.isConnected) { s.cold = true; s.style.height = s.guess() + 'px'; }
  t.eye ||= new IntersectionObserver(list => look(t, list), { root: t.log, rootMargin: `${NEAR}px 0px` });
  t.eye.observe(s);
}
function warm(s) { if (!s.cold) return 0; s.cold = false; s.style.height = ''; s.draw(); return 1; }
function look(t, list) {
  if (!t.log.clientHeight) return;                    // phiên đang ẩn
  const pin = t.stick, sel = getSelection(), picked = !sel.isCollapsed && t.log.contains(sel.anchorNode); let n = 0;
  for (const e of list) {
    const s = e.target;
    if (e.isIntersecting) n += warm(s);
    else if (!s.cold && !s.keep && !picked && s.isConnected && !s.busy()) { const h = Math.round(e.boundingClientRect.height); s.cold = true; s.style.height = h ? h + 'px' : ''; s.holder.replaceChildren(); }
  }
  if (n && pin) scroll(t, true);
}
// dựng ngay những gì sắp thấy, khỏi chớp trắng lúc mở phiên
function wakeLog(t) {
  for (let k = 0; k < 4 && t.log.clientHeight; k++) {
    if (t.stick) scroll(t, true);
    const box = t.log.getBoundingClientRect();
    const near = [...t.col.querySelectorAll('.step')].filter(s => s.cold && s.offsetParent).filter(s => { const r = s.getBoundingClientRect(); return r.bottom > box.top - 200 && r.top < box.bottom + 200; });
    if (!near.length) return; near.forEach(warm);
  }
}
// cuộn tới một bước: dựng nó và hàng xóm trước để chỗ dừng không bị lệch
function bring(s, how = 'auto') {
  s.closest('.fold')?.classList.add('open'); const all = [...s.closest('.col').querySelectorAll('.step')], i = all.indexOf(s);
  for (const x of all.slice(Math.max(0, i - 8), i + 9)) warm(x);
  s.scrollIntoView({ block: 'center', behavior: how }); s.classList.remove('flash'); void s.offsetWidth; s.classList.add('flash');
}
const tall = text => 12 + 21 * text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 100)), 0);
