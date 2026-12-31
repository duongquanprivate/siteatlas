"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { originFromHeaders } from "../../lib/origin";
async function admin() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return { db, user: user! };
}
const MSG: Record<string, string> = {
  access_denied: "Bạn không có quyền quản trị.",
  invalid_email: "Email không hợp lệ.",
  invalid_password: "Mật khẩu cần từ 8 đến 72 ký tự.",
  not_found: "Không tìm thấy tài khoản đã xác nhận email với địa chỉ này.",
  self: "Bạn không thể tự gỡ quyền của chính mình.",
};
function explain(message: string): Error {
  const key = Object.keys(MSG).find((k) => message.includes(k));
  if (key) return new Error(MSG[key]);
  if (/admin_(create|list|promote|demote)|is_admin_live/.test(message)) return new Error("Chưa chạy migration 0027_admin_users.sql.");
  return new Error(message);
}
/** Mật khẩu ngẫu nhiên 16 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/l/I). */
const generate = () => {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(16), (b) => alphabet[b % alphabet.length]).join("");
};
export type CreateAdminResult =
  | { ok: true; email: string; password: string; loginUrl: string }
  | { ok: false; error: string; exists?: boolean };
/** Tạo tài khoản admin mới, đã xác nhận email. Để trống mật khẩu thì tự sinh. Mật khẩu chỉ hiện đúng một lần. */
export async function createAdmin(f: { email: string; name?: string; password?: string }): Promise<CreateAdminResult> {
  try {
    const { db } = await admin();
    const password = (f.password ?? "").trim() || generate();
    const { data, error } = await db.rpc("admin_create", { p_email: f.email, p_password: password, p_name: f.name ?? null });
    if (error) {
      if (/exists/.test(error.message)) return { ok: false, exists: true, error: "Email này đã có tài khoản." };
      throw explain(error.message);
    }
    revalidatePath("/admin/admins");
    return { ok: true, email: (data as { email: string }).email, password, loginUrl: `${await originFromHeaders()}/admin/login` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export type SimpleResult = { ok: true } | { ok: false; error: string };
/** Cấp quyền admin cho tài khoản đã có (đã xác nhận email). Người đó cần đăng nhập lại để quyền có hiệu lực. */
export async function promoteAdmin(email: string): Promise<SimpleResult> {
  try {
    const { db } = await admin();
    const { error } = await db.rpc("admin_promote", { p_email: email });
    if (error) throw explain(error.message);
    revalidatePath("/admin/admins");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export async function removeAdmin(userId: string): Promise<SimpleResult> {
  try {
    const { db, user } = await admin();
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("Dữ liệu không hợp lệ");
    if (userId === user.id) throw explain("self");
    const { error } = await db.rpc("admin_demote", { p_user: userId });
    if (error) throw explain(error.message);
    revalidatePath("/admin/admins");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
