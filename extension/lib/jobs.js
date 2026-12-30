// Tiến độ và lệnh điều khiển của lượt quét, lưu ở bảng scan_jobs để trang admin hiển thị và gửi lệnh Tạm dừng / Dừng hẳn.
// Bảng chưa có (chưa chạy migration 0017) thì mọi hàm bỏ qua lỗi: vẫn quét bình thường, chỉ không hiện trên web.
import { rest } from "./supabase.js";
const now = () => new Date().toISOString();
/** Tạo một lượt quét mới. Lượt đang chạy dở của cùng website (treo vì extension bị tắt…) được đóng lại: quét lại luôn bắt đầu từ đầu. */
export async function createJob({ siteId, host, title, max }) {
  try {
    await rest(`scan_jobs?site_id=eq.${siteId}&status=in.(running,paused,stopping)`, {
      method: "PATCH", body: { status: "stopped", command: null, finished_at: now(), updated_at: now() },
    });
    const [row] = await rest("scan_jobs", {
      method: "POST", prefer: "return=representation",
      body: { site_id: siteId, host, title, max, status: "running", started_at: now(), updated_at: now() },
    });
    return row.id;
  } catch { return null; }
}
export const patchJob = (id, patch) =>
  id ? rest(`scan_jobs?id=eq.${id}`, { method: "PATCH", body: { ...patch, updated_at: now() } }).catch(() => {}) : Promise.resolve();
/** Lệnh mới nhất từ trang admin: { command, status } hoặc null. */
export async function readCommand(id) {
  if (!id) return null;
  try { return (await rest(`scan_jobs?select=command,status&id=eq.${id}`))?.[0] ?? null; } catch { return null; }
}
/** Đọc đầy đủ một lượt quét (gồm hàng đợi còn lại) để quét tiếp. */
export async function readJob(id) {
  try { return (await rest(`scan_jobs?select=*&id=eq.${Number(id)}`))?.[0] ?? null; } catch { return null; }
}
/** Lưu hàng đợi trang còn lại (bảng riêng để sự kiện realtime của scan_jobs luôn nhỏ). */
export async function saveQueue(jobId, queue) {
  if (!jobId) return;
  try {
    await rest("scan_job_queue?on_conflict=job_id", {
      method: "POST", prefer: "resolution=merge-duplicates",
      body: { job_id: jobId, queue, updated_at: new Date().toISOString() },
    });
  } catch { /* chưa có bảng (chưa chạy migration 0022): bỏ qua, quét tiếp sẽ duyệt lại để lấy link */ }
}
export async function readQueue(jobId) {
  try { return (await rest(`scan_job_queue?select=queue&job_id=eq.${Number(jobId)}`))?.[0]?.queue ?? null; } catch { return null; }
}
