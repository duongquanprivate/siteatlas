// Kênh báo "bot đang làm gì" dùng chung cho mọi module. background.js gắn bộ nhận (sink) để đẩy từng bước lên scan_jobs.steps,
// trang admin nhận qua realtime. Chưa gắn thì bỏ qua, nên module nào cũng gọi step() được.
let sink = null;
export const setSink = (fn) => { sink = fn; };
/** level: info | ok | warn | error */
export const step = (text, level = "info") => { try { sink?.(text, level); } catch { /* báo tiến độ không được làm hỏng việc chụp */ } };
// Nhiều crawler chạy song song: gắn nhãn "[#2] " vào bước của tab tương ứng để nhật ký không bị lẫn.
const labels = new Map();
export const labelTab = (tabId, label) => { if (label) labels.set(tabId, label); else labels.delete(tabId); };
export const stepOf = (tabId, text, level = "info") => step(`${labels.get(tabId) ?? ""}${text}`, level);
