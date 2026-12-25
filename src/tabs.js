'use strict';
// Thanh tab dùng chung cho phiên và file: lăn chuột để xem tab bị khuất, kéo tab để xếp lại như VS Code.
let tabDrag = null;                                 // { group, key }: tab đang kéo. Thanh có thể được vẽ lại giữa chừng nên không giữ thẻ
addEventListener('pointerdown', () => { tabDrag = null; }, true);
// o: { group, zone, at: { left, free, on }, move(key, i) }. zone: vùng nhận tab đang kéo, rộng hơn thanh để kéo lố ra ngoài vẫn thả được. Thẻ kéo được là thẻ có data-k. at nhớ chỗ đang cuộn qua mỗi lần vẽ lại.
function tabBar(bar, o) {
  const items = () => [...bar.querySelectorAll(':scope > [data-k]')], clear = () => items().forEach(b => b.classList.remove('insl', 'insr'));
  const edge = () => { const more = bar.scrollWidth - bar.clientWidth - bar.scrollLeft; bar.classList.toggle('cutl', bar.scrollLeft > 1); bar.classList.toggle('cutr', more > 1); };
  // thẻ sẽ rơi vào đâu: trước thẻ đầu tiên có nửa bên phải con trỏ
  const place = x0 => { const v = bar.getBoundingClientRect(), x = Math.max(v.left, Math.min(v.right - 1, x0)), all = items(), i = all.findIndex(b => { const r = b.getBoundingClientRect(); return x < (r.left + r.right) / 2; }); return i < 0 ? all.length : i; };
  bar.addEventListener('wheel', e => { if (e.ctrlKey || bar.scrollWidth <= bar.clientWidth) return; e.preventDefault(); o.at.free = true; bar.scrollLeft += e.deltaY || e.deltaX; }, { passive: false });
  bar.addEventListener('dragstart', e => {
    const b = e.target.closest?.('[data-k]'); if (!b || bar.querySelector('input')) return e.preventDefault();      // đang đổi tên thì để bôi chữ
    tabDrag = { group: o.group, key: b.dataset.k }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.textContent); b.classList.add('moving'); e.stopPropagation();
  });
  const zone = o.zone || bar; zone.ondragover = e => {
    if (tabDrag?.group !== o.group) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
    const r = bar.getBoundingClientRect(); if (e.clientX < r.left + 36) bar.scrollLeft -= 14; else if (e.clientX > r.right - 36) bar.scrollLeft += 14;      // sát mép thì cuộn tiếp
    o.at.free = true; clear(); const all = items(), i = place(e.clientX), from = all.findIndex(b => b.dataset.k === tabDrag.key); if (i === from || i === from + 1) return;
    if (i < all.length) all[i].classList.add('insl'); else all.at(-1).classList.add('insr');
  };
  zone.ondragenter = e => { if (tabDrag?.group === o.group) e.preventDefault(); };      // thả đúng lúc vừa sang thẻ khác thì trình duyệt chỉ hỏi sự kiện này
  zone.ondragleave = e => { if (!zone.contains(e.relatedTarget)) clear(); };
  zone.ondrop = e => {
    if (tabDrag?.group !== o.group) return; e.preventDefault(); e.stopPropagation(); clear(); const { key } = tabDrag; tabDrag = null;
    const from = items().findIndex(b => b.dataset.k === key), i = place(e.clientX); if (from < 0) return; o.at.free = false; o.move(key, i > from ? i - 1 : i);
  };
  bar.addEventListener('dragend', () => { tabDrag = null; clear(); bar.querySelector('.moving')?.classList.remove('moving'); });
  bar.addEventListener('scroll', () => { if (bar.isConnected && ready) o.at.left = bar.scrollLeft; edge(); });
  // tab đang mở luôn nằm trong tầm nhìn, trừ khi bạn vừa tự lăn đi chỗ khác. Đổi tên tab hay kéo hẹp khung cũng tính lại.
  let ready = false;
  const show_ = () => {
    if (!bar.isConnected || !bar.clientWidth) return; if (o.zone && bar.scrollWidth > bar.clientWidth + 1) o.zone.classList.add('tight');      // chật thì nhường chỗ tên nhánh cho tab
    if (!ready) { bar.scrollLeft = o.at.left || 0; ready = true; }
    const on = bar.querySelector('.on'); if (on && !o.at.free) { const a = on.getBoundingClientRect(), b = bar.getBoundingClientRect(); if (a.right > b.right) bar.scrollLeft += Math.min(a.right - b.right, a.left - b.left); else if (a.left < b.left) bar.scrollLeft -= b.left - a.left; }
    edge();
  };
  const eye = new ResizeObserver(show_); eye.observe(bar);
  return { see: () => { eye.disconnect(); eye.observe(bar); for (const b of bar.children) eye.observe(b); }, show: show_ };
}
