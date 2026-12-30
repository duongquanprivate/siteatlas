"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { isPageType } from "../../lib/page-types";
import { applyReview } from "../../lib/review-core";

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

    await applyReview(db, id, pool, pageType);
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
