import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Đọc biến lúc chạy (server component), nên build không cần có biến.
// Web chỉ dùng anon key. Không bao giờ đưa service role key vào web.
const baseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL!;

let client: SupabaseClient | undefined;
export function getSupabase(): SupabaseClient {
  return (client ??= createClient(
    baseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY!,
  ));
}
export const imageUrl = (path: string) => `${baseUrl()}/storage/v1/object/public/screenshots/${path}`;
