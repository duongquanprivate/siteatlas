// Cài đặt tự động hoá (app_settings.key = 'automation'). Admin chỉnh trên web, extension đọc để chạy đúng giờ.
export interface Automation {
  enabled: boolean;
  times: string[];          // "HH:MM" theo giờ của trình duyệt chạy extension
  discover_max: number;     // duyệt tối đa bấy nhiêu website mỗi lần lấy danh sách
  stop_after: number;       // gặp liên tiếp bấy nhiêu website đã có thì dừng
  scan_sites: number;       // sau khi lấy danh sách, quét luôn bấy nhiêu website (0 = chỉ lấy danh sách)
  scan_pages: number;       // số trang tối đa mỗi website
  last_run_at?: string | null;
  run_requested_at?: string | null;
  last_result?: { at: string; ok: boolean; message: string } | null;
}
export const DEFAULT_AUTOMATION: Automation = { enabled: false, times: ["08:00"], discover_max: 60, stop_after: 10, scan_sites: 0, scan_pages: 20 };
const clamp = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
/** Chuẩn hoá dữ liệu người dùng nhập. Ném lỗi nếu giờ sai. */
export function cleanAutomation(v: Partial<Automation>): Automation {
  const times = [...new Set((v.times ?? []).map((t) => String(t).trim()).filter(Boolean))];
  for (const t of times) if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error(`Giờ không hợp lệ: "${t}". Dùng dạng HH:MM, ví dụ 08:00.`);
  if (v.enabled && !times.length) throw new Error("Hãy nhập ít nhất một giờ chạy.");
  return {
    enabled: !!v.enabled,
    times: times.map((t) => t.padStart(5, "0")).sort(),
    discover_max: clamp(v.discover_max, 5, 300, DEFAULT_AUTOMATION.discover_max),
    stop_after: clamp(v.stop_after, 1, 100, DEFAULT_AUTOMATION.stop_after),
    scan_sites: clamp(v.scan_sites, 0, 50, 0),
    scan_pages: clamp(v.scan_pages, 1, 100, DEFAULT_AUTOMATION.scan_pages),
  };
}
