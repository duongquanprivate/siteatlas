"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { isOnline, type Bot, type BotCommand, type BotKind } from "../../lib/bots";
async function adminDb() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return db;
}
/** Các trình duyệt (bot) đã từng kết nối, mới thấy gần nhất trước. */
export async function listBots(): Promise<Bot[]> {
  try {
    const db = await adminDb();
    const { data, error } = await db.from("bots").select("*").order("last_seen", { ascending: false }).limit(50);
    return error ? [] : ((data ?? []) as Bot[]);
  } catch { return []; }
}
const int = (v: unknown, lo: number, hi: number, def: number) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
function cleanUrl(v: unknown) {
  const u = new URL(String(v ?? ""));
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("URL phải là http hoặc https");
  u.hash = "";
  return u.href;
}
export type SendResult = { ok: true; id: number; botName: string } | { ok: false; error: string };
/** Gửi lệnh chạy cho một trình duyệt cụ thể. Extension trên máy đó nhận qua realtime và tự mở tab quét. */
export async function sendBotCommand(botId: string, kind: BotKind, payload: Record<string, unknown>): Promise<SendResult> {
  try {
    if (!["scan", "queue", "resume", "recapture"].includes(kind)) throw new Error("Lệnh không hợp lệ");
    const db = await adminDb();
    const { data: bot } = await db.from("bots").select("*").eq("id", botId).maybeSingle();
    if (!bot) throw new Error("Không tìm thấy trình duyệt này (có thể đã bị quên).");
    if (!isOnline(bot as Bot)) throw new Error(`“${bot.name}” đang offline. Mở Chrome trên máy đó (extension đã đăng nhập) rồi thử lại.`);
    if ((bot as Bot).status === "busy") throw new Error(`“${bot.name}” đang bận quét ${bot.task ?? "một website khác"}. Chờ xong hoặc chọn trình duyệt khác.`);
    const body: Record<string, unknown> =
      kind === "scan" ? { url: cleanUrl(payload.url), pages: int(payload.pages, 1, 100, 1) }
      : kind === "resume" ? { url: cleanUrl(payload.url), jobId: int(payload.jobId, 1, 2 ** 31, 0) }
      : kind === "recapture" ? { url: cleanUrl(payload.url), pageId: int(payload.pageId, 1, 2 ** 31, 0) }
      : { count: int(payload.count, 1, 50, 5), pages: int(payload.pages, 1, 100, 20) };
    const { data, error } = await db.from("bot_commands").insert({ bot_id: botId, kind, payload: body }).select("id").single();
    if (error) throw new Error(error.message);
    return { ok: true, id: data.id as number, botName: bot.name as string };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
/** Trạng thái một lệnh đã gửi: pending → claimed (đã nhận) → done / failed. */
export async function getBotCommand(id: number): Promise<Pick<BotCommand, "status" | "result"> | null> {
  try {
    const db = await adminDb();
    const { data } = await db.from("bot_commands").select("status, result").eq("id", id).maybeSingle();
    return (data as Pick<BotCommand, "status" | "result">) ?? null;
  } catch { return null; }
}
export async function renameBot(id: string, name: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const clean = name.trim().slice(0, 60);
    if (!clean) throw new Error("Tên không được để trống");
    const db = await adminDb();
    const { error } = await db.from("bots").update({ name: clean }).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
/** Quên một trình duyệt (xoá khỏi danh sách). Nếu máy đó còn mở, nó tự đăng ký lại ở lần báo mặt kế tiếp. */
export async function removeBot(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = await adminDb();
    const { error } = await db.from("bots").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
