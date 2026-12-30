"use server";
import { revalidatePath } from "next/cache";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { invalidateAi, loadAiSettings, normalizeSettings, testProvider, type AiSettings } from "../../lib/ai";
import { AI_PROVIDERS, isProvider, type Provider } from "../../lib/ai-models";

async function admin() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return db;
}
export interface AiForm {
  provider: Provider;
  fallback: Provider | "";
  models: Record<Provider, string>;
  /** undefined hoặc "" = giữ key đang lưu; null = xoá; chuỗi = key mới */
  keys: Partial<Record<Provider, string | null>>;
}
const cleanKey = (k: string) => {
  const v = k.trim();
  if (v.length < 8 || v.length > 400 || /\s/.test(v)) throw new Error("API key không hợp lệ (có khoảng trắng hoặc quá ngắn).");
  return v;
};
/** Ghép form với cài đặt đang lưu thành cài đặt mới (key không gửi lên thì giữ nguyên). */
async function merge(db: Awaited<ReturnType<typeof admin>>, f: AiForm): Promise<AiSettings> {
  if (!isProvider(f.provider)) throw new Error("Nhà cung cấp không hợp lệ");
  const old = await loadAiSettings(db);
  const keys: AiSettings["keys"] = { ...old.keys };
  for (const p of AI_PROVIDERS) {
    const k = f.keys?.[p];
    if (k === null) delete keys[p];
    else if (typeof k === "string" && k.trim()) keys[p] = cleanKey(k);
  }
  const models = { ...old.models };
  for (const p of AI_PROVIDERS) {
    const m = String(f.models?.[p] ?? "").trim();
    if (m) {
      if (!/^[\w.:/-]{1,80}$/.test(m)) throw new Error(`Tên model ${p} không hợp lệ.`);
      models[p] = m;
    }
  }
  return normalizeSettings({ provider: f.provider, fallback: f.fallback || null, models, keys });
}
export type SaveAiResult = { ok: true } | { ok: false; error: string };
export async function saveAiSettings(f: AiForm): Promise<SaveAiResult> {
  try {
    const db = await admin();
    const s = await merge(db, f);
    const { error } = await db.from("app_settings").upsert({ key: "ai", value: s, updated_at: new Date().toISOString() });
    if (error) throw new Error(/app_settings/.test(error.message) ? "Chưa có bảng app_settings: chạy migration 0018_automation.sql." : error.message);
    invalidateAi();
    revalidatePath("/admin/ai");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export type TestAiResult = { ok: true; ms: number; model: string } | { ok: false; error: string };
/** Gọi thử một nhà cung cấp bằng model và key đang nhập (chưa cần lưu). */
export async function testAiProvider(f: AiForm, provider: Provider): Promise<TestAiResult> {
  try {
    const db = await admin();
    const s = await merge(db, f);
    if (!isProvider(provider)) throw new Error("Nhà cung cấp không hợp lệ");
    const r = await testProvider(provider, s);
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
