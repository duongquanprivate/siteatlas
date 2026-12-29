import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./env";

/** Client gắn với cookie phiên đăng nhập (dùng trong server component / server action). */
export async function createSessionClient() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* gọi từ server component: middleware đã làm mới cookie */ }
      },
    },
  });
}

/** Admin = app_metadata.role === "admin". Chỉ service role mới đặt được app_metadata. */
export const isAdmin = (user: User | null | undefined) => user?.app_metadata?.role === "admin";
