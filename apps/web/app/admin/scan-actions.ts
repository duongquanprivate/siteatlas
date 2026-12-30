"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import type { ScanJob } from "../../lib/scan-jobs";
async function adminDb() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return db;
}
/** Các lượt quét đang chạy và vừa kết thúc trong 10 phút (để thấy kết quả). Bảng chưa có thì trả mảng rỗng. */
export async function listScanJobs(siteId?: number): Promise<ScanJob[]> {
  try {
    const db = await adminDb();
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    let q = db.from("scan_jobs").select("*")
      .or(`status.in.(running,paused,stopping),finished_at.gt.${since}`)
      .order("started_at", { ascending: false }).limit(8);
    if (Number.isInteger(siteId)) q = q.eq("site_id", siteId!);
    const { data, error } = await q;
    return error ? [] : ((data ?? []) as ScanJob[]);
  } catch { return []; }
}
export type ScanCommand = "pause" | "run" | "stop" | "dismiss";
/**
 * Gửi lệnh cho extension (nó đọc lệnh giữa hai bước quét).
 * pause = tạm dừng sau trang đang chụp, run = tiếp tục, stop = dừng hẳn (không tiếp tục được, quét lại sẽ chạy từ đầu),
 * dismiss = đóng một lượt bị treo (extension đã tắt).
 */
export async function controlScan(id: number, command: ScanCommand): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (!Number.isInteger(id) || !["pause", "run", "stop", "dismiss"].includes(command)) throw new Error("Dữ liệu không hợp lệ");
    const db = await adminDb();
    const { data: job, error: rErr } = await db.from("scan_jobs").select("status").eq("id", id).maybeSingle();
    if (rErr) throw new Error(rErr.message);
    if (!job) throw new Error("Không tìm thấy lượt quét");
    if (!["running", "paused", "stopping"].includes(job.status)) return { ok: true }; // đã kết thúc
    const now = new Date().toISOString();
    const patch =
      command === "dismiss" ? { status: "stopped", command: null, finished_at: now }
      : command === "stop" ? { command: "stop", status: "stopping" }
      : { command };
    const { error } = await db.from("scan_jobs").update({ ...patch, updated_at: command === "dismiss" ? now : undefined }).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
