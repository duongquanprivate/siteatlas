"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import type { SiteAnalysis } from "../../lib/site-analysis";
import { runSiteAnalysis } from "../../lib/site-analysis-run";
export type SiteAnalysisResult = { ok: true; analysis: SiteAnalysis } | { ok: false; error: string };
/** AI phân tích một website (nội dung, ngành nghề, style), lưu vào sites.ai_analysis. */
export async function analyzeSite(siteId: number): Promise<SiteAnalysisResult> {
  try {
    if (!Number.isInteger(siteId)) throw new Error("Dữ liệu không hợp lệ");
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
    return { ok: true, analysis: await runSiteAnalysis(db, siteId) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
