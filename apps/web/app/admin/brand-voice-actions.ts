"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import type { BrandVoice } from "../../lib/brand-voice";
import { runBrandVoice } from "../../lib/brand-voice-run";

export type VoiceResult = { ok: true; voice: BrandVoice } | { ok: false; error: string };
/** AI đọc chữ của website và đúc kết giọng văn, lưu vào sites.voice. */
export async function analyzeVoice(siteId: number): Promise<VoiceResult> {
  try {
    if (!Number.isInteger(siteId)) throw new Error("Dữ liệu không hợp lệ");
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
    return { ok: true, voice: await runBrandVoice(db, siteId) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
