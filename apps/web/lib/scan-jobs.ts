export type ScanStatus = "running" | "paused" | "stopping" | "stopped" | "done" | "error";
export interface ScanJob {
  id: number; site_id: number | null; host: string; title: string | null;
  status: ScanStatus; command: "pause" | "run" | "stop" | null;
  done: number; max: number; errors: number; skipped: number; queued: number;
  current: string | null; error: string | null;
  site_url?: string | null;   // để mở website khi bấm "Quét tiếp"
  started_at: string; updated_at: string; finished_at: string | null;
}
export const ACTIVE: ScanStatus[] = ["running", "paused", "stopping"];
