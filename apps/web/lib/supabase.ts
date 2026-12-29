import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
// Web chỉ dùng anon key. Không bao giờ đưa service role key vào web.
export const supabase = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
export const imageUrl = (path: string) => `${url}/storage/v1/object/public/screenshots/${path}`;
