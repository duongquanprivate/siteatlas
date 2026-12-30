import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
export type Pool = "unqualified" | "qualified";
const BUCKET = "screenshots";
/** Chuyển một trang sang pool: di chuyển file ảnh, cập nhật dòng pages và bảng screenshots. `db` phải là client của admin. */
export async function applyReview(db: SupabaseClient, id: number, pool: Pool, pageType: string | null) {
  const { data: page, error } = await db.from("pages")
    .select("id, site_id, pool, screenshot_path, mobile_path, width, height, mobile_height").eq("id", id).single();
  if (error || !page) throw new Error(error?.message ?? "Không tìm thấy trang");
  // unqualified/... <-> qualified/...
  const move = async (path: string | null) => {
    if (!path) return null;
    const next = path.replace(/^(unqualified|qualified|rejected)\//, `${pool}/`);
    if (next !== path) {
      const { error } = await db.storage.from(BUCKET).move(path, next);
      if (error) throw new Error(`Không di chuyển được ảnh: ${error.message}`);
    }
    return next;
  };
  const desktop = await move(page.screenshot_path);
  const mobile = await move(page.mobile_path);
  const { error: upErr } = await db.from("pages").update({
    pool, page_type: pageType, reviewed_at: new Date().toISOString(), screenshot_path: desktop, mobile_path: mobile,
  }).eq("id", id);
  if (upErr) throw new Error(upErr.message);
  // Bảng screenshots là thứ trang Khám phá, tagger và MCP dùng: chỉ giữ cho trang đã duyệt.
  await db.from("screenshots").delete().eq("page_id", id);
  if (pool === "qualified") {
    const rows: Record<string, unknown>[] = [];
    if (desktop) rows.push({ site_id: page.site_id, page_id: id, kind: "full", path: desktop, width: page.width ?? 1440, height: page.height ?? 0 });
    if (mobile) rows.push({ site_id: page.site_id, page_id: id, kind: "mobile", path: mobile, width: 390, height: page.mobile_height ?? 0 });
    if (rows.length) {
      const { error: sErr } = await db.from("screenshots").insert(rows);
      if (sErr) throw new Error(sErr.message);
    }
  }
}
