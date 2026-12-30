"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { isPageType } from "../../lib/page-types";

// "rejected" đã bỏ: ảnh không dùng thì xoá hẳn (deletePage)
const POOLS = ["unqualified", "qualified"] as const;
export type Pool = (typeof POOLS)[number];
export type ReviewResult = { ok: true; pool: Pool; pageType: string | null } | { ok: false; error: string };
const BUCKET = "screenshots";

async function adminClient() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
  return db;
}

/** Duyệt / loại / trả về pool một trang, kèm phân loại. Di chuyển file sang thư mục pool tương ứng. */
export async function reviewPage(id: number, pool: Pool, pageTypeRaw: string): Promise<ReviewResult> {
  try {
    if (!Number.isInteger(id) || !POOLS.includes(pool)) throw new Error("Dữ liệu không hợp lệ");
    const pageType = pageTypeRaw && isPageType(pageTypeRaw) ? pageTypeRaw : null;
    const db = await adminClient();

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
    return { ok: true, pool, pageType };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Chỉ đổi phân loại, không đổi pool. */
export async function setPageType(id: number, pageTypeRaw: string): Promise<ReviewResult> {
  try {
    const db = await adminClient();
    const pageType = isPageType(pageTypeRaw) ? pageTypeRaw : null;
    const { data, error } = await db.from("pages").update({ page_type: pageType }).eq("id", id).select("pool").single();
    if (error) throw new Error(error.message);
    return { ok: true, pool: data.pool as Pool, pageType };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type DeleteResult = { ok: true } | { ok: false; error: string };

/** Xoá hẳn một trang: file ảnh desktop/mobile trong Storage và dòng trong bảng pages. Không hoàn tác được. */
export async function deletePage(id: number): Promise<DeleteResult> {
  try {
    if (!Number.isInteger(id)) throw new Error("Dữ liệu không hợp lệ");
    const db = await adminClient();
    const { data: page, error } = await db.from("pages").select("*").eq("id", id).maybeSingle(); // "*" để vẫn chạy khi chưa có cột sections
    if (error) throw new Error(error.message);
    if (!page) return { ok: true }; // đã bị xoá trước đó
    const sec = (page.sections ?? {}) as { desktop?: { path: string }[]; mobile?: { path: string }[] };
    const files = [
      page.screenshot_path, page.mobile_path,
      ...(sec.desktop ?? []).map((s) => s.path), ...(sec.mobile ?? []).map((s) => s.path),
    ].filter(Boolean) as string[];
    if (files.length) {
      const { error: sErr } = await db.storage.from(BUCKET).remove(files);
      if (sErr) throw new Error(`Không xoá được file ảnh: ${sErr.message}`);
    }
    const { error: dErr, count } = await db.from("pages").delete({ count: "exact" }).eq("id", id);
    if (dErr) throw new Error(dErr.message);
    if (!count) throw new Error("Không xoá được trang (thiếu quyền?)");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
