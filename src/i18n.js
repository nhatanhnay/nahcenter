// Ngôn ngữ giao diện. Trong mã mọi câu viết bằng tiếng Việt và bọc bằng T(...) hoặc T`...`; en.js là bản tiếng Anh của từng câu đó.
// Trong bản dịch: {} là chỗ điền theo thứ tự, {1} là chỗ điền thứ hai, {0|file|files} chọn số ít hay số nhiều. Câu nào chưa dịch thì hiện tiếng Việt.
(function (all) {
  const node = typeof module !== 'undefined' && module.exports, dict = node ? require('./en') : EN;
  let lang = node ? 'vi' : window.nah?.lang || 'vi';
  function T(s, ...v) {
    const parts = typeof s === 'string' ? [s] : s, to = lang === 'vi' ? null : dict[parts.join('{}')];
    if (to == null) { if (lang !== 'vi') (T.missing ||= new Set()).add(parts.join('{}')); return parts.reduce((a, p, i) => a + p + (i < parts.length - 1 ? v[i] : ''), ''); }
    let n = 0; return to.replace(/\{(\d*)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, i, one, many) => { const x = v[i === '' ? n++ : i]; return one === undefined ? x : Number(x) === 1 ? one : many; });
  }
  T.lang = () => lang; T.set = l => { lang = l === 'en' ? 'en' : 'vi'; };
  if (node) module.exports = { T }; else { window.T = T; window.LOC = lang === 'vi' ? { num: 'vi-VN', time: 'vi-VN', dot: ',' } : { num: 'en-US', time: 'en-GB', dot: '.' }; document.documentElement.lang = lang; }
})();
