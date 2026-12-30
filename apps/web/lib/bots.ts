export interface Bot {
  id: string; name: string; platform: string | null; browser: string | null; version: string | null; timezone: string | null; email: string | null;
  status: "idle" | "busy"; task: string | null; job_id: number | null; last_seen: string; created_at: string;
}
export type BotKind = "scan" | "queue" | "resume" | "recapture";
export interface BotCommand { id: number; bot_id: string; kind: BotKind; status: "pending" | "claimed" | "done" | "failed"; result: string | null }
/** Extension báo mặt mỗi ~25 giây: quá 90 giây không thấy thì coi như tắt. */
export const ONLINE_MS = 90_000;
export const isOnline = (b: Pick<Bot, "last_seen">, now = Date.now()) => now - new Date(b.last_seen).getTime() < ONLINE_MS;
/** Thời gian tương đối bằng tiếng Việt: "vừa xong", "2 phút trước"… */
export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 10) return "vừa xong";
  if (s < 60) return `${s} giây trước`;
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
}
