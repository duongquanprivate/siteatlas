"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSessionClient } from "../../lib/supabase-server";
import { originFromHeaders } from "../../lib/origin";
import { safeNext } from "../../lib/next-path";
export type AuthState = { error?: string; notice?: string; email?: string; sent?: "signup" | "reset" };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v: FormDataEntryValue | null) => String(v ?? "").trim();
function friendly(message: string): string {
  if (/rate limit|too many|over_email_send_rate_limit/i.test(message)) return "Hệ thống gửi email đang quá tải. Đợi vài phút rồi thử lại.";
  if (/password/i.test(message)) return "Mật khẩu chưa đạt yêu cầu. Dùng ít nhất 8 ký tự.";
  if (/invalid.*email|email.*invalid/i.test(message)) return "Email không hợp lệ.";
  return "Không thực hiện được. Thử lại sau.";
}
export async function signup(_p: AuthState, form: FormData): Promise<AuthState> {
  const email = str(form.get("email")).toLowerCase();
  const name = str(form.get("name")).slice(0, 80);
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const next = safeNext(form.get("next"), "/account");
  if (!EMAIL.test(email)) return { error: "Nhập một email hợp lệ.", email };
  if (password.length < 8) return { error: "Mật khẩu cần ít nhất 8 ký tự.", email };
  if (password.length > 72) return { error: "Mật khẩu tối đa 72 ký tự.", email };
  if (password !== confirm) return { error: "Hai mật khẩu không khớp.", email };
  const db = await createSessionClient();
  const { data, error } = await db.auth.signUp({
    email, password,
    options: { data: name ? { full_name: name } : {}, emailRedirectTo: `${await originFromHeaders()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) return { error: friendly(error.message), email };
  if (data.session) redirect(next); // dự án tắt xác nhận email: vào luôn
  // Email đã đăng ký: Supabase không báo lỗi để không lộ ai đã có tài khoản, nên thông báo chung
  return { sent: "signup", email };
}
export async function login(_p: AuthState, form: FormData): Promise<AuthState> {
  const email = str(form.get("email")).toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Nhập email và mật khẩu.", email };
  const db = await createSessionClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: /not confirmed/i.test(error.message) ? "Email chưa được xác nhận. Mở email xác nhận mà Siteatlas đã gửi." : "Email hoặc mật khẩu không đúng.", email };
  }
  redirect(safeNext(form.get("next"), "/account"));
}
export async function forgot(_p: AuthState, form: FormData): Promise<AuthState> {
  const email = str(form.get("email")).toLowerCase();
  if (!EMAIL.test(email)) return { error: "Nhập một email hợp lệ.", email };
  const db = await createSessionClient();
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${await originFromHeaders()}/auth/callback?next=${encodeURIComponent("/account/security")}` });
  if (error && /rate limit|too many/i.test(error.message)) return { error: friendly(error.message), email };
  return { sent: "reset", email }; // luôn trả thành công để không lộ email nào đã đăng ký
}
export async function logoutUser() {
  const db = await createSessionClient();
  await db.auth.signOut();
  redirect("/login");
}
async function me() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error("Phiên đăng nhập đã hết hạn. Đăng nhập lại.");
  return db;
}
export async function updatePassword(_p: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8 || password.length > 72) return { error: "Mật khẩu cần từ 8 đến 72 ký tự." };
  if (password !== String(form.get("confirm") ?? "")) return { error: "Hai mật khẩu không khớp." };
  try {
    const db = await me();
    const { error } = await db.auth.updateUser({ password });
    if (error) return { error: friendly(error.message) };
    return { notice: "Đã đổi mật khẩu." };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
export type KeyResult = { ok: true; key: string; name: string } | { ok: false; error: string };
/** Tạo khoá MCP. Khoá đầy đủ chỉ trả về đúng lần này, trong cơ sở dữ liệu chỉ còn hash. */
export async function createKey(name: string): Promise<KeyResult> {
  try {
    const db = await me();
    const { data, error } = await db.rpc("api_key_create", { p_name: String(name ?? "").slice(0, 60) });
    if (error) {
      if (/too_many_keys/.test(error.message)) throw new Error("Bạn đã có 5 khoá đang dùng. Thu hồi một khoá trước khi tạo khoá mới.");
      if (/api_key_create/.test(error.message)) throw new Error("Chưa chạy migration 0026_user_accounts.sql.");
      throw new Error(error.message);
    }
    revalidatePath("/account");
    return { ok: true, key: (data as { key: string }).key, name: (data as { name: string }).name };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export async function revokeKey(id: number): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!Number.isInteger(id)) throw new Error("Dữ liệu không hợp lệ");
    const db = await me();
    const { error } = await db.rpc("api_key_revoke", { p_id: id });
    if (error) throw new Error(error.message);
    revalidatePath("/account");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export async function revokeConnection(id: number): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!Number.isInteger(id)) throw new Error("Dữ liệu không hợp lệ");
    const db = await me();
    const { error } = await db.rpc("my_mcp_connection_revoke", { p_id: id });
    if (error) throw new Error(error.message);
    revalidatePath("/account");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
