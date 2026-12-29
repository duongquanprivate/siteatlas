"use server";
import { revalidatePath } from "next/cache";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { isPageType } from "../../lib/page-types";

const POOLS = ["unqualified", "qualified", "rejected"] as const;
type Pool = (typeof POOLS)[number];
const BUCKET = "screenshots";

/** Duyệt / loại / trả về pool một trang, kèm phân loại. Di chuyển file sang thư mục pool tương ứng. */
export async function reviewPage(pool: Pool, form: FormData) {
  const id = Number(form.get("id"));
  const typeRaw = String(form.get("page_type") ?? "");
  if (!Number.isInteger(id) || !POOLS.includes(pool)) throw new Error("Dữ liệu không hợp lệ");
  const pageType = typeRaw && isPageType(typeRaw) ? typeRaw : null;

  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Không có quyền");

  const { data: page, error } = await db.from("pages")
    .select("id, site_id, pool, screenshot_path, mobile_path, width, height, mobile_height").eq("id", id).single();
  if (error || !page) throw new Error(error?.message ?? "Không tìm thấy trang");

  // unqualified/... -> qualified/... (hoặc rejected/...)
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

  // Ảnh trong bảng screenshots là thứ trang Khám phá, tagger và MCP dùng: chỉ giữ cho trang đã duyệt.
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

  revalidatePath("/admin", "layout");
}

/** Chỉ đổi phân loại, không đổi pool. */
export async function setPageType(form: FormData) {
  const id = Number(form.get("id"));
  const typeRaw = String(form.get("page_type") ?? "");
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Không có quyền");
  const { error } = await db.from("pages").update({ page_type: isPageType(typeRaw) ? typeRaw : null }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin", "layout");
}
