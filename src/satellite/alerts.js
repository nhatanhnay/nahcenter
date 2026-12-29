// Lúc nào thì báo. Đợi một chút trước khi báo: đang ngồi ở máy và trả lời ngay thì điện thoại không rung.
const { T } = require('../i18n');
const crypto = require('crypto');
const WAIT = 15e3, SHORT = 60e3;      // SHORT: lượt ngắn hơn thì xong không báo, vì bạn thường đang ngồi xem

module.exports = function alerts(fire) {
  const seen = new Map(); let first = true;      // key -> { state, at, told }
  step.pending = () => [...seen.values()].some(x => !x.told);
  return step;
  function step(list, now = Date.now()) {
    const on = new Set();
    for (const s of list) {
      on.add(s.key); let was = seen.get(s.key);
      // Satellite vừa mở thì những gì có sẵn không phải tin mới; phiên lần đầu thấy mà đã xong cũng vậy
      if (!was || was.state !== s.state) { const active = was?.state === 'run' || was?.state === 'need'; seen.set(s.key, was = { state: s.state, at: now, told: first || (s.state === 'need' ? false : s.state !== 'done' || !active) }); }
      if (was.told || now - was.at < WAIT) continue;
      was.told = true;
      if (s.state === 'done' && (s.term || (s.since && s.end - s.since < SHORT && !s.bad && !s.limit))) continue;
      const topic = crypto.createHash('sha256').update(s.key).digest('base64url').slice(0, 24);
      fire({ kind: s.state, topic, still: () => seen.get(s.key) === was, note: { tag: topic, id: s.id || '', title: s.state === 'need' ? T`${s.project} cần bạn` : s.limit ? T`${s.project} hết limit` : s.bad ? T`${s.project} dừng vì lỗi` : T`${s.project} vừa xong`, body: s.state === 'need' ? `${s.ai}: ${s.ask}` : T`Phiên ${s.ai}` } });
    }
    for (const k of seen.keys()) if (!on.has(k)) seen.delete(k);
    first = false;
  }
};
Object.assign(module.exports, { WAIT, SHORT });
