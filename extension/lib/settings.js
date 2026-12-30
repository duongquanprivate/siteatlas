// Cài đặt người dùng chỉnh trong popup, lưu ở chrome.storage.local.
export const DEFAULTS = {
  delayScale: 1,      // hệ số nhân mọi thời gian chờ khi chụp (0.5 nhanh … 3 rất chậm)
  pageDelayMs: 4000,  // nghỉ giữa hai trang khi crawl
  autoReview: true,   // AI kiểm tra section, chụp lại nếu trống/lỗi, tự phân tích và duyệt
  maxRetries: 2,      // số lần chụp lại tối đa cho một trang
};
const clamp = (v, lo, hi, def) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : def);
export async function getSettings() {
  const { settings = {} } = await chrome.storage.local.get("settings");
  return {
    delayScale: clamp(settings.delayScale, 0.25, 6, DEFAULTS.delayScale),
    pageDelayMs: clamp(settings.pageDelayMs, 500, 60000, DEFAULTS.pageDelayMs),
    autoReview: settings.autoReview ?? DEFAULTS.autoReview,
    maxRetries: clamp(settings.maxRetries, 0, 4, DEFAULTS.maxRetries),
  };
}
export async function setSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings: next });
  return getSettings();
}
