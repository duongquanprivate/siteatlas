"use server";
import { redirect } from "next/navigation";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { safeNext } from "../../lib/next-path";

export type LoginState = { error?: string; email?: string };

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Nhập email và mật khẩu.", email };

  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email hoặc mật khẩu không đúng.", email };
  if (!isAdmin(data.user)) {
    await supabase.auth.signOut();
    return { error: "Tài khoản này không có quyền admin.", email };
  }
  redirect(safeNext(form.get("next")));
}

export async function logout() {
  const supabase = await createSessionClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
