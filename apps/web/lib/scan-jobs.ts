export type ScanStatus = "running" | "paused" | "stopping" | "stopped" | "done" | "error";
export interface ScanJob {
  id: number; site_id: number | null; host: string; title: string | null;
  status: ScanStatus; command: "pause" | "run" | "stop" | null;
  done: number; max: number; errors: number; skipped: number; queued: number;
  current: string | null; error: string | null;
  activity?: string | null;   // bước bot đang làm
  steps?: [number, "info" | "ok" | "warn" | "error", string][] | null;   // 80 bước gần nhất
  reviewed?: number;          // số trang AI đã kiểm tra, phân tích và quyết định duyệt xong
  site_url?: string | null;   // để mở website khi bấm "Quét tiếp"
  started_at: string; updated_at: string; finished_at: string | null;
}
export const ACTIVE: ScanStatus[] = ["running", "paused", "stopping"];
