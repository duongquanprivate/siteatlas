import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { primeAi } from "./ai";
import { analyzeSiteImages, type SiteAnalysis } from "./site-analysis";
import { sliceImage } from "./mcp/images";
const MAX_PAGES = 3;
/** AI phân tích một website từ ảnh vài trang và dữ liệu sẵn có, lưu vào sites.ai_analysis. `db` phải là client của admin. */
export async function runSiteAnalysis(db: SupabaseClient, siteId: number): Promise<SiteAnalysis> {
  await primeAi(db);
  const { data: site, error: sErr } = await db.from("sites").select("*").eq("id", siteId).maybeSingle();
  if (sErr) throw new Error(sErr.message);
  if (!site) throw new Error("Không tìm thấy website");
  const { data: pages } = await db.from("pages").select("*").eq("site_id", siteId).not("screenshot_path", "is", null).order("depth").order("id").limit(40);
  const all = (pages ?? []).filter((p) => !new URL(p.url).hash.startsWith("#state-"));
  // Trang chủ trước, rồi vài trang khác
  const home = all.filter((p) => new URL(p.url).pathname === "/");
  const picked = [...home, ...all.filter((p) => !home.includes(p))].slice(0, MAX_PAGES);
  if (!picked.length) throw new Error("Website chưa có ảnh nào để phân tích. Hãy chụp một trang bằng extension trước.");
  const images: string[] = [];
  for (const p of picked) {
    try { images.push((await sliceImage(p.screenshot_path, "desktop", 0, { outWidth: 900, cssHeight: 1600 })).data); } catch { /* bỏ qua ảnh lỗi */ }
  }
  if (!images.length) throw new Error("Không tải được ảnh của website để phân tích.");
  const { data: tags } = await db.from("site_tags").select("tags(category, name)").eq("site_id", siteId);
  const tagText = (tags ?? []).map((t: any) => t.tags && `${t.tags.category}: ${t.tags.name}`).filter(Boolean).join("; ");
  const sectionNotes = all.flatMap((p) => ((p.sections?.desktop ?? []) as any[]).map((s) => s.analysis?.content).filter(Boolean)).slice(0, 12);
  const context = [
    `Tên website: ${site.title}`,
    `URL: ${site.url}`,
    tagText && `Tag có sẵn (từ nguồn tuyển chọn): ${tagText}`,
    `Tiêu đề các trang: ${all.map((p) => p.title).filter(Boolean).slice(0, 12).join(" | ")}`,
    `Ảnh đính kèm theo thứ tự: ${picked.slice(0, images.length).map((p) => new URL(p.url).pathname).join(", ")}`,
    sectionNotes.length && `Mô tả các section đã phân tích: ${sectionNotes.join(" / ")}`,
    site.profile?.fonts?.length && `Font chữ: ${site.profile.fonts.map((f: any) => f.family).join(", ")}`,
  ].filter(Boolean).join("\n");
  const analysis = await analyzeSiteImages(images, context);
  const { error } = await db.from("sites").update({ ai_analysis: analysis }).eq("id", siteId);
  if (error) throw new Error(/ai_analysis/.test(error.message) ? "Chưa có cột ai_analysis: chạy migration 0013_site_ai_analysis.sql." : error.message);
  return analysis;
}
/** Gắn kết quả AI vào tag của website (style / site_type / subject) để bộ lọc và MCP dùng được. Tag đã có thì giữ nguyên. */
export async function syncSiteTags(db: SupabaseClient, siteId: number, a: SiteAnalysis) {
  const wanted: { category: string; name: string }[] = [
    ...a.style_tags.map((name) => ({ category: "style", name })),
    ...(a.site_type ? [{ category: "site_type", name: a.site_type }] : []),
    ...[a.industry, ...a.industry_tags].filter(Boolean).map((name) => ({ category: "subject", name })),
  ];
  for (const t of wanted) {
    // So khớp không phân biệt hoa thường để không tạo tag trùng ("minimal" / "Minimal")
    const { data: found } = await db.from("tags").select("id").eq("category", t.category).ilike("name", t.name.replace(/[%_]/g, "\\$&")).limit(1);
    let id = found?.[0]?.id as number | undefined;
    if (!id) {
      const { data: ins } = await db.from("tags").upsert(t, { onConflict: "category,name", ignoreDuplicates: false }).select("id").single();
      id = ins?.id;
    }
    if (id) await db.from("site_tags").upsert({ site_id: siteId, tag_id: id }, { onConflict: "site_id,tag_id", ignoreDuplicates: true });
  }
}
