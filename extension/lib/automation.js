// Lịch tự động: mỗi phút kiểm tra cài đặt do admin đặt trên web (bảng app_settings) và chạy khi đến giờ.
// Chạy bù một lần nếu Chrome đang đóng lúc đến giờ. Cần đã đăng nhập extension.
import { rest, getSession } from "./supabase.js";
import { scanApi } from "./server.js";
const KEY = "automation";
const LOCK = "automationLock";
const STALE_LOCK_MS = 3 * 3600_000;
const now = () => new Date().toISOString();
export async function readAutomation() {
  const rows = await rest(`app_settings?select=value&key=eq.${KEY}`);
  return rows?.[0]?.value ?? null;
}
async function patchAutomation(patch) {
  const cur = (await readAutomation()) ?? {};
  await rest(`app_settings?key=eq.${KEY}`, { method: "PATCH", body: { value: { ...cur, ...patch }, updated_at: now() } });
}
/** Lần chạy theo lịch gần nhất (<= now), tính theo giờ máy. */
export function lastScheduled(times, at = new Date()) {
  let best = null;
  for (const day of [0, -1]) for (const t of times ?? []) {
    const m = String(t).match(/^(\d{1,2}):(\d{2})$/);
    if (!m) continue;
    const d = new Date(at); d.setDate(d.getDate() + day); d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (d <= at && (!best || d > best)) best = d;
  }
  return best;
}
/** Có đến lúc chạy chưa? */
export function isDue(cfg, at = new Date()) {
  if (!cfg) return false;
  const last = cfg.last_run_at ? new Date(cfg.last_run_at) : null;
  if (cfg.run_requested_at && (!last || new Date(cfg.run_requested_at) > last)) return true;
  if (!cfg.enabled) return false;
  const sched = lastScheduled(cfg.times, at);
  return !!sched && !!last && sched > last;
}
async function locked() {
  const { [LOCK]: at } = await chrome.storage.session.get(LOCK);
  return Boolean(at) && Date.now() - at < STALE_LOCK_MS;
}
/** deps: { log, runQueue(tabId, sites, pages) }. Trả về true nếu đã chạy. */
export async function tick({ log, runQueue }) {
  if (!(await getSession())) return false;
  if (await locked()) return false;
  let cfg;
  try { cfg = await readAutomation(); } catch { return false; } // chưa có bảng app_settings hoặc lỗi mạng
  if (!cfg) return false;
  // Lần đầu bật lịch: lấy mốc hiện tại, chỉ chạy từ lần theo lịch kế tiếp (không chạy bù những giờ đã qua)
  if (cfg.enabled && !cfg.last_run_at && !cfg.run_requested_at) { await patchAutomation({ last_run_at: now() }).catch(() => {}); return false; }
  if (!isDue(cfg)) return false;
  await chrome.storage.session.set({ [LOCK]: Date.now() });
  const parts = [];
  let ok = true;
  try {
    await patchAutomation({ last_run_at: now() }); // ghi trước để lỗi giữa chừng không lặp lại liên tục
    await log("Lịch tự động: bắt đầu lấy website mới từ Siteinspire");
    try {
      const r = await scanApi("discover", 0, { max: cfg.discover_max, stop_after: cfg.stop_after });
      parts.push(`lấy danh sách: duyệt ${r.seen}, thêm ${r.added} website mới${r.skipped ? `, bỏ qua ${r.skipped} trùng` : ""}`);
      await log(`Lịch tự động: thêm ${r.added} website mới vào hàng đợi`);
    } catch (e) {
      ok = false;
      parts.push(`lấy danh sách lỗi: ${e.message}`);
      await log(`Lịch tự động: lấy danh sách lỗi: ${e.message}`, false);
    }
    if (cfg.scan_sites > 0) {
      let tab;
      try {
        tab = await chrome.tabs.create({ url: "about:blank", active: false });
        const r = await runQueue(tab.id, cfg.scan_sites, cfg.scan_pages);
        parts.push(`quét ${r.ok}/${r.total} website`);
      } catch (e) {
        ok = false;
        parts.push(`quét lỗi: ${e.message}`);
        await log(`Lịch tự động: quét lỗi: ${e.message}`, false);
      } finally {
        if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
      }
    }
  } finally {
    await patchAutomation({ last_result: { at: now(), ok, message: parts.join("; ") || "xong" } }).catch(() => {});
    await chrome.storage.session.remove(LOCK);
  }
  return true;
}
