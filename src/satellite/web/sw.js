// Giữ sẵn khung trang để mở app lúc máy tính đang tắt vẫn thấy báo rõ là chưa nối được. Trạng thái project không bao giờ được lưu ở đây.
const NAME = 'nah-satellite-5', SHELL = ['/', '/en.js', '/i18n.js', '/app.js', '/chat.js', '/style.css', '/icon.svg'];
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(SHELL)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n !== NAME).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;
  // máy tính đang tắt thì yêu cầu có khi treo rất lâu, nên quá 4 giây là dùng khung đã giữ
  const net = fetch(e.request, { signal: AbortSignal.timeout(4000) });
  // trạm ở giữa còn mà máy tính tắt thì nó trả lỗi 5xx: cũng dùng khung đã giữ
  e.respondWith(net.then(r => { if (r.status >= 500) throw new Error(r.status); if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(NAME).then(c => c.put(u.pathname, copy))); } return r; }).catch(() => caches.match(u.pathname)));
});

// ---------- thông báo ----------
addEventListener('push', e => {
  let n = {}; try { n = e.data.json(); } catch {}
  e.waitUntil(registration.showNotification(String(n.title || 'Nah Satellite'), { body: String(n.body || ''), tag: String(n.tag || 'chung'), renotify: true, data: { id: /^[\w-]{16}$/.test(n.id) ? n.id : '' }, icon: '/icon-192.png', badge: '/icon-badge.png' }));
});
addEventListener('notificationclick', e => {
  e.notification.close(); const id = e.notification.data?.id;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? (id && l[0].postMessage({ go: id }), l[0].focus()) : clients.openWindow(id ? '/#/s/' + id : '/')));
});
