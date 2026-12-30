// Cài đặt người dùng chỉnh trong popup, lưu ở chrome.storage.local.
export const DEFAULTS = {
  delayScale: 1,      // hệ số nhân mọi thời gian chờ khi chụp (0.5 nhanh … 3 rất chậm)
  pageDelayMs: 4000,  // nghỉ giữa hai trang khi crawl
  autoReview: true,   // AI kiểm tra section, chụp lại nếu trống/lỗi, tự phân tích và duyệt
  maxRetries: 2,      // số lần chụp lại tối đa cho một trang
  crawlers: 5,        // số crawler (tab/cửa sổ) chạy song song khi crawl một website (1-5)
  desktopWidth: 1920, // chiều rộng màn hình desktop khi chụp (px); cao = rộng × 9/16
};
const clamp = (v, lo, hi, def) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : def);
export async function getSettings() {
  const { settings = {} } = await chrome.storage.local.get("settings");
  return {
    delayScale: clamp(settings.delayScale, 0.25, 6, DEFAULTS.delayScale),
    pageDelayMs: clamp(settings.pageDelayMs, 500, 60000, DEFAULTS.pageDelayMs),
    autoReview: settings.autoReview ?? DEFAULTS.autoReview,
    maxRetries: clamp(settings.maxRetries, 0, 4, DEFAULTS.maxRetries),
    crawlers: Math.round(clamp(settings.crawlers, 1, 5, DEFAULTS.crawlers)),
    desktopWidth: Math.round(clamp(settings.desktopWidth, 1024, 3840, DEFAULTS.desktopWidth)),
  };
}
export async function setSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings: next });
  return getSettings();
}
