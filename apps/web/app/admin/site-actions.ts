"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import type { SiteAnalysis } from "../../lib/site-analysis";
import { syncSiteTags } from "../../lib/site-analysis-run";
export type DeleteSiteResult = { ok: true; pages: number; filesLeft: number } | { ok: false; error: string };
const BUCKET = "screenshots";
/** Xoá hẳn một website: dòng trong sites (kéo theo pages, screenshots, tag) rồi toàn bộ file ảnh trong Storage. Không hoàn tác được. */
export async function deleteSite(siteId: number): Promise<DeleteSiteResult> {
  try {
    if (!Number.isInteger(siteId)) throw new Error("Dữ liệu không hợp lệ");
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
    const { data: pages, error } = await db.from("pages").select("*").eq("site_id", siteId).range(0, 4999);
    if (error) throw new Error(error.message);
    const files = new Set<string>();
    for (const p of pages ?? []) {
      for (const f of [p.screenshot_path, p.mobile_path]) if (f) files.add(f);
      const sec = (p.sections ?? {}) as { desktop?: { path: string }[]; mobile?: { path: string }[] };
      for (const s of [...(sec.desktop ?? []), ...(sec.mobile ?? [])]) if (s.path) files.add(s.path);
    }
    // Xoá dòng trước: nếu lỗi thì chưa mất ảnh nào. File mồ côi (nếu có) không ảnh hưởng dữ liệu.
    const { error: dErr, count } = await db.from("sites").delete({ count: "exact" }).eq("id", siteId);
    if (dErr) throw new Error(/policy|permission/i.test(dErr.message) ? "Thiếu quyền xoá website: chạy migration 0015_delete_sites.sql." : dErr.message);
    if (!count) throw new Error("Không xoá được website (thiếu quyền? chạy migration 0015_delete_sites.sql).");
    const list = [...files];
    let left = 0;
    for (let i = 0; i < list.length; i += 100) {
      const { error: rErr } = await db.storage.from(BUCKET).remove(list.slice(i, i + 100));
      if (rErr) left += Math.min(100, list.length - i);
    }
    return { ok: true, pages: pages?.length ?? 0, filesLeft: left };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export interface SiteInfoInput {
  title: string; url: string; summary: string; industry: string; site_type: string; industry_tags: string[]; style: string; style_tags: string[];
}
export type SaveSiteResult = { ok: true; analysis: SiteAnalysis; title: string; url: string } | { ok: false; error: string };
const tags = (v: unknown, max: number) =>
  [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, max);
/** Người dùng nhập hoặc sửa tay thông tin website: tên, URL, nội dung, ngành nghề, loại website, style. Đánh dấu edited để AI không ghi đè âm thầm. */
export async function saveSiteInfo(siteId: number, f: SiteInfoInput): Promise<SaveSiteResult> {
  try {
    if (!Number.isInteger(siteId)) throw new Error("Dữ liệu không hợp lệ");
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
    const title = String(f.title ?? "").trim().slice(0, 200);
    if (!title) throw new Error("Tên website không được để trống.");
    let url: string;
    try {
      const u = new URL(/^https?:\/\//i.test(String(f.url).trim()) ? String(f.url).trim() : `https://${String(f.url).trim()}`);
      if (!u.hostname.includes(".")) throw new Error();
      url = u.href;
    } catch { throw new Error("URL không hợp lệ."); }
    const { data: site, error: rErr } = await db.from("sites").select("*").eq("id", siteId).maybeSingle();
    if (rErr) throw new Error(rErr.message);
    if (!site) throw new Error("Không tìm thấy website");
    const analysis: SiteAnalysis = {
      ...((site.ai_analysis ?? {}) as Partial<SiteAnalysis>),
      summary: String(f.summary ?? "").trim().slice(0, 600),
      industry: String(f.industry ?? "").trim().slice(0, 80),
      site_type: String(f.site_type ?? "").trim().slice(0, 60),
      industry_tags: tags(f.industry_tags, 4),
      style: String(f.style ?? "").trim().slice(0, 600),
      style_tags: tags(f.style_tags, 6),
      edited: true,
      at: new Date().toISOString(),
    };
    const { error } = await db.from("sites").update({ title, url, ai_analysis: analysis }).eq("id", siteId);
    if (error) throw new Error(/ai_analysis/.test(error.message) ? "Chưa có cột ai_analysis: chạy migration 0013_site_ai_analysis.sql." : error.message);
    await syncSiteTags(db, siteId, analysis).catch(() => {}); // gắn tag vào bộ lọc; lỗi quyền thì bỏ qua
    return { ok: true, analysis, title, url };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
