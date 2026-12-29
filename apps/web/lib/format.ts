export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : "—";

export const STATUS_LABEL: Record<string, string> = {
  pending: "Chờ", crawling: "Đang crawl", done: "Xong", failed: "Lỗi", blocked: "Bị chặn", running: "Đang chạy",
};
