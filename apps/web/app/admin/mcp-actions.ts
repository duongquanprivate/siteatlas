"use server";
import { revalidatePath } from "next/cache";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";

/** Ngắt một kết nối MCP: token hết hiệu lực ngay, ứng dụng phải đăng nhập lại. */
export async function revokeConnection(form: FormData) {
  const id = Number(form.get("id"));
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user) || !Number.isInteger(id)) throw new Error("Không có quyền");
  const { error } = await db.from("oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/mcp");
}
