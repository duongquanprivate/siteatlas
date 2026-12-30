// Kênh báo "bot đang làm gì" dùng chung cho mọi module. background.js gắn bộ nhận (sink) để đẩy từng bước lên scan_jobs.steps,
// trang admin nhận qua realtime. Chưa gắn thì bỏ qua, nên module nào cũng gọi step() được.
let sink = null;
export const setSink = (fn) => { sink = fn; };
/** level: info | ok | warn | error */
export const step = (text, level = "info") => { try { sink?.(text, level); } catch { /* báo tiến độ không được làm hỏng việc chụp */ } };
