"use server";
import { revalidatePath } from "next/cache";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { DEFAULT_AUTOMATION, cleanAutomation, type Automation } from "../../lib/automation";
import { discoverSiteinspire } from "../../lib/discover";
import { disconnect } from "../../lib/siteinspire";

async function admin() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return db;
}
export type SaveResult = { ok: true; automation: Automation } | { ok: false; error: string };
/** Lưu lịch và cấu hình tự động. Giữ nguyên last_run_at / last_result do extension ghi. */
export async function saveAutomation(input: Partial<Automation>): Promise<SaveResult> {
  try {
    const db = await admin();
    const clean = cleanAutomation(input);
    const { data: old, error: rErr } = await db.from("app_settings").select("value").eq("key", "automation").maybeSingle();
    if (rErr) throw new Error(/app_settings/.test(rErr.message) ? "Chưa có bảng app_settings: chạy migration 0018_automation.sql." : rErr.message);
    const value = { ...DEFAULT_AUTOMATION, ...(old?.value ?? {}), ...clean };
    const { error } = await db.from("app_settings").upsert({ key: "automation", value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    revalidatePath("/admin/sites");
    return { ok: true, automation: value };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export type DiscoverActionResult = { ok: true; seen: number; added: number; skipped: number; titles: string[] } | { ok: false; error: string };
/** Lấy website mới từ Siteinspire ngay bây giờ (chạy trên server, không cần extension). */
export async function discoverNow(max?: number, stopAfter?: number): Promise<DiscoverActionResult> {
  try {
    const db = await admin();
    const r = await discoverSiteinspire(db, { max, stopAfterKnown: stopAfter });
    revalidatePath("/admin/sites");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
/** Yêu cầu extension chạy cả quy trình (lấy danh sách rồi quét) ở lần kiểm tra tới, thường trong vòng 1 phút. */
export async function requestRunNow(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const db = await admin();
    const { data: old } = await db.from("app_settings").select("value").eq("key", "automation").maybeSingle();
    const value = { ...DEFAULT_AUTOMATION, ...(old?.value ?? {}), run_requested_at: new Date().toISOString() };
    const { error } = await db.from("app_settings").upsert({ key: "automation", value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export async function disconnectSiteinspire() {
  await disconnect(await admin());
  revalidatePath("/admin/integrations");
}
