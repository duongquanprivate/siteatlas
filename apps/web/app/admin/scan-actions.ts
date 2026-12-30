"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import type { ScanJob } from "../../lib/scan-jobs";
async function adminDb() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return db;
}
/**
 * Các lượt quét cần hiển thị: đang chạy, vừa kết thúc trong 10 phút (để thấy kết quả), và lượt bị dừng/lỗi trong 24 giờ
 * (để bấm "Quét tiếp"). Mỗi website chỉ hiện lượt mới nhất. Bảng chưa có thì trả mảng rỗng.
 */
export async function listScanJobs(siteId?: number): Promise<ScanJob[]> {
  try {
    const db = await adminDb();
    const day = new Date(Date.now() - 24 * 3600_000).toISOString();
    let q = db.from("scan_jobs").select("*, site:sites(url)")
      .or(`status.in.(running,paused,stopping),finished_at.gt.${day}`)
      .order("started_at", { ascending: false }).limit(30);
    if (Number.isInteger(siteId)) q = q.eq("site_id", siteId!);
    const { data, error } = await q;
    if (error) return [];
    const recent = Date.now() - 10 * 60_000;
    const seen = new Set<number | null>();
    const out: ScanJob[] = [];
    for (const r of (data ?? []) as (ScanJob & { site?: { url: string } | null })[]) {
      if (seen.has(r.site_id)) continue;     // chỉ lượt mới nhất của mỗi website
      seen.add(r.site_id);
      const active = ["running", "paused", "stopping"].includes(r.status);
      const finished = r.finished_at ? new Date(r.finished_at).getTime() : 0;
      const resumable = (r.status === "stopped" || r.status === "error") && finished > Date.now() - 24 * 3600_000;
      if (!active && !resumable && finished < recent) continue;
      const { site, ...job } = r;
      out.push({ ...job, site_url: site?.url ?? null });
      if (out.length >= 8) break;
    }
    return out;
  } catch { return []; }
}
export type ScanCommand = "pause" | "run" | "stop" | "dismiss";
/**
 * Gửi lệnh cho extension (nó đọc lệnh giữa hai bước quét).
 * pause = tạm dừng sau trang đang chụp, run = tiếp tục, stop = dừng hẳn (vẫn có thể "Quét tiếp" sau đó),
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
