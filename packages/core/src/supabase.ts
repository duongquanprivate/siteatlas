import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SCREENSHOT_BUCKET = "screenshots";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu biến môi trường ${name}`);
  return v;
}

/** Quyền đọc (anon key). Dùng cho web và MCP server. */
export function createReadClient(): SupabaseClient {
  return createClient(need("SUPABASE_URL"), need("SUPABASE_ANON_KEY"));
}

/** Quyền ghi (service role). CHỈ dùng phía server: crawler, tagger. Không đưa vào web. */
export function createAdminClient(): SupabaseClient {
  return createClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
}

export function screenshotUrl(path: string, baseUrl = need("SUPABASE_URL")): string {
  return `${baseUrl}/storage/v1/object/public/${SCREENSHOT_BUCKET}/${path}`;
}
